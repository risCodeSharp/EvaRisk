"""Tests for Phase 1 & Phase 8: deterministic Fact Pack, PII anonymization, spam exclusion, and hashing."""
from app.models import Competitor, OperatingExpense, PlanItem, PricingPlan, Test, TestAnswer, TestQuestion, TestResponse
from app.services.fact_pack import compute_idea_data_hash, prepare_report_fact_pack
from tests.conftest import signup
from tests.test_summary_and_compare import _create_full_demo_idea


def test_fact_pack_full_data_traceability_and_bounds(client):
    h = signup(client, "fp_full@example.com")
    idea_id = _create_full_demo_idea(client, h, title="FreshBasket Guwahati")

    # Add Step 6 expenses & Step 4 feature
    client.put(
        f"/api/ideas/{idea_id}/expenses",
        headers=h,
        json={
            "items": [
                {"category": "rent", "name": "Hub space", "quantity": 1, "unit_cost": 12000, "requirement": "200 sq ft"},
                {"category": "team", "name": "Delivery rider", "quantity": 2, "unit_cost": 11000, "requirement": "Two-wheeler"},
                {"category": "server", "name": "Cloud & WhatsApp API", "quantity": 1, "unit_cost": 2500, "requirement": "Automated alerts"},
            ],
            "sync_to_pricing": False,
        },
    )

    from app.database import Base
    from app.main import app
    from app.database import get_db

    db_gen = app.dependency_overrides[get_db]()
    db = next(db_gen)
    try:
        pack = prepare_report_fact_pack(idea_id, db, {"depth": "standard", "language": "English"})
    finally:
        db.close()

    assert pack["idea_id"] == idea_id
    assert pack["verdict"]["label"] == "Go"  # 78% success rate, low/no high-severity risks, payback 12m
    assert pack["verdict"]["success_rate"] == 78
    assert pack["pricing"]["cash_needed"] == 210000
    assert pack["pricing"]["first_profit_month"] == 6
    assert pack["pricing"]["payback_month"] == 12
    assert len(pack["pricing"]["sensitivity"]) == 5

    # Expenses aggregated faithfully
    assert pack["expenses"]["has_saved"] is True
    assert pack["expenses"]["rent_total"] == 12000
    assert pack["expenses"]["team_total"] == 22000
    assert pack["expenses"]["team_headcount"] == 2
    assert pack["expenses"]["server_total"] == 2500

    # Unique fact IDs & source traceability
    facts = pack["facts"]
    assert "F_SUCCESS_RATE" in facts
    assert "F_PRICE_FINAL" in facts
    assert "F_EXP_TEAM_HEADCOUNT" in facts
    assert "F_VERDICT" in facts
    assert facts["F_SUCCESS_RATE"]["value"] == 78
    assert facts["F_EXP_TEAM_HEADCOUNT"]["value"] == 2
    assert facts["F_PRICE_FINAL"]["source_step"] == "Step 5"
    assert pack["estimated_tokens"] <= 7500


def test_fact_pack_distinguishes_missing_vs_zero_and_anonymizes_quotes(client):
    h = signup(client, "fp_quotes@example.com")
    r = client.post("/api/ideas", headers=h, json={"title": "GamerZone", "business_type": "Other", "rough_price": 0})
    idea_id = r.json()["id"]

    # Create live test + responses with spam, screened_out, friend, and stranger PII quote
    res_t = client.post(
        f"/api/ideas/{idea_id}/tests",
        headers=h,
        json={
            "title": "Test gamer survey",
            "questions": [
                {"position": 1, "text": "Student?", "question_type": "yes_or_no", "options": ["Yes", "No"], "purpose": "screening", "screen_out": True},
                {"position": 2, "text": "Your feedback?", "question_type": "short_text", "options": [], "purpose": "extra", "required": False},
            ],
            "action": "publish",
        },
    )
    assert res_t.status_code == 200

    from app.database import get_db
    from app.main import app

    db = next(app.dependency_overrides[get_db]())
    try:
        test_row = db.query(Test).filter(Test.idea_id == idea_id).one()
        q2 = db.query(TestQuestion).filter(TestQuestion.test_id == test_row.id, TestQuestion.position == 2).one()

        # 1. Valid stranger with phone & email leaked inside open answer (must scrub)
        r_valid = TestResponse(test_id=test_row.id, device_hash="dev1", consent=True, source="whatsapp", is_friend=False, screened_out=False, is_spam=False, email="secret@buyer.com", contact="9876543210")
        # 2. Spam response (must exclude)
        r_spam = TestResponse(test_id=test_row.id, device_hash="dev2", consent=True, source="direct", is_friend=False, screened_out=False, is_spam=True)
        # 3. Screened out response (must exclude)
        r_scr = TestResponse(test_id=test_row.id, device_hash="dev3", consent=True, source="instagram", is_friend=False, screened_out=True, is_spam=False)
        # 4. Valid friend response
        r_friend = TestResponse(test_id=test_row.id, device_hash="dev4", consent=True, source="direct", is_friend=True, screened_out=False, is_spam=False)

        db.add_all([r_valid, r_spam, r_scr, r_friend])
        db.flush()

        db.add_all([
            TestAnswer(response_id=r_valid.id, question_id=q2.id, answer_text="Call me at 9876543210 or mail secret@buyer.com, great price"),
            TestAnswer(response_id=r_spam.id, question_id=q2.id, answer_text="Spam junk answer"),
            TestAnswer(response_id=r_scr.id, question_id=q2.id, answer_text="Screened out user"),
            TestAnswer(response_id=r_friend.id, question_id=q2.id, answer_text="Nice concept bro"),
        ])
        db.commit()

        pack = prepare_report_fact_pack(idea_id, db)
        # Zero rough_price != missing
        assert pack["facts"]["F_IDEA_ROUGH_PRICE"]["value"] == 0
        assert pack["facts"]["F_IDEA_ROUGH_PRICE"]["status"] == "verified"
        # Missing Step 6 expenses
        assert pack["expenses"]["has_saved"] is False
        assert pack["facts"]["F_EXP_RENT_TOTAL"]["value"] is None
        assert pack["facts"]["F_EXP_RENT_TOTAL"]["status"] == "missing"

        # Validation excludes spam + screened_out
        v = pack["validation"]
        assert v["raw_responses"] == 4
        assert v["valid_responses"] == 2
        assert v["spam_excluded"] == 1
        assert v["screened_out_excluded"] == 1
        assert v["strangers_count"] == 1
        assert v["friends_count"] == 1
        assert v["friend_share_percent"] == 50.0

        # Quotes strictly exclude spam/screened_out and scrub PII
        texts = [q["text"] for q in v["verbatim_quotes"]]
        assert len(texts) == 2
        assert "Spam junk answer" not in texts
        assert "9876543210" not in texts[0]
        assert "secret@buyer.com" not in texts[0]
        assert "[redacted-phone]" in texts[0]
        assert "[redacted-email]" in texts[0]

        # Stable hash test (unchanged when Idea.updated_at or current_step changes)
        h1 = compute_idea_data_hash(db.get(Idea, idea_id) if hasattr(db, "Idea") else __import__("app.models", fromlist=["Idea"]).Idea, db) if False else pack["data_hash"]
        from app.models import Idea as IdeaModel
        idea_obj = db.get(IdeaModel, idea_id)
        idea_obj.current_step = 8
        db.commit()
        h2 = compute_idea_data_hash(idea_obj, db)
        assert h1 == h2

        # Changing Idea city changes hash
        idea_obj.city = "Pune"
        db.commit()
        h3 = compute_idea_data_hash(idea_obj, db)
        assert h3 != h2

        # Impossible pricing verdict triggers Pivot
        db.add(PricingPlan(idea_id=idea_id, final_price=50, cost_per_unit=100, fixed_monthly_cost=5000, monthly_growth=10))
        db.commit()
        pack_pivot = prepare_report_fact_pack(idea_id, db)
        assert pack_pivot["verdict"]["label"] == "Pivot"
    finally:
        db.close()


def test_fact_pack_billing_unit_reconciliation_lean_burn_and_risk_rules(client):
    from app.models import Assessment, Offer, StartupCost

    h = signup(client, "fp_cohort@example.com")
    r = client.post(
        "/api/ideas",
        headers=h,
        json={
            "title": "SpeakWell Cohort",
            "business_type": "Education",
            "revenue_model": "Per cohort seat",
            "rough_price": 2500,
            "experience": "None",
            "team": "Alone",
            "hours_band": "10 to 20",
            "budget_band": "Under 50,000",
        },
    )
    idea_id = r.json()["id"]

    from app.database import get_db
    from app.main import app

    db = next(app.dependency_overrides[get_db]())
    try:
        db.add(Assessment(idea_id=idea_id, price=2500, cost_per_unit=500, budget=50000, customers_per_month=35, buy_share=2, competition="few", proof="idea", market_price=2350, total_score=62, band="Worth testing", confidence="Medium"))
        db.add(Competitor(idea_id=idea_id, name="Bafel", price=2500, features_json='["Mock tests"]'))
        db.add(Offer(idea_id=idea_id, price=2500))
        pp = PricingPlan(idea_id=idea_id, pricing_model="services", quality_option="standard", final_price=2500, cost_per_unit=500, fixed_monthly_cost=29500, monthly_growth=5, break_even_units=15, payback_month=9, cash_needed=159000)
        db.add(pp)
        db.flush()
        db.add_all([
            StartupCost(pricing_plan_id=pp.id, item="Equipment", amount=40000, source="Owner"),
            StartupCost(pricing_plan_id=pp.id, item="Packaging", amount=15000, source="Owner"),
            StartupCost(pricing_plan_id=pp.id, item="Website", amount=20000, source="Owner"),
            StartupCost(pricing_plan_id=pp.id, item="First stock", amount=25000, source="Owner"),
            StartupCost(pricing_plan_id=pp.id, item="Marketing", amount=30000, source="Owner"),
        ])
        db.add_all([
            OperatingExpense(idea_id=idea_id, category="rent", name="Home fiber internet", quantity=1, unit_cost=2000, requirement="Dual ISP"),
            OperatingExpense(idea_id=idea_id, category="team", name="Part-time Growth Associate", quantity=1, unit_cost=15000, requirement="CRM seat"),
            OperatingExpense(idea_id=idea_id, category="server", name="Cloud & API usage", quantity=1, unit_cost=4500, requirement="Managed DB"),
            OperatingExpense(idea_id=idea_id, category="other", name="Ads & bookkeeping", quantity=1, unit_cost=8000, requirement="Launch ads"),
        ])
        db.commit()

        pack = prepare_report_fact_pack(idea_id, db)
        facts = pack["facts"]
        dc = pack["derived_cross_checks"]

        assert "Service session or cohort seat" in facts["F_PRICE_BILLING_UNIT"]["value"]
        assert "F_STARTUP_ITEM_1" in facts
        assert "F_STARTUP_ITEM_5" in facts
        assert dc["lean_burn_monthly"] == 6500
        assert dc["lean_runway_months"] == 7.7
        assert dc["presale_10_revenue"] == 25000
        assert dc["buyers_if_reach_pool"] == 0.7
        assert dc["prospects_for_target"] == 1750
        assert dc["people_to_reach_per_month"] == 750
        assert "Only 1 rival recorded" in facts["F_COMP_COUNT"]["display"]
        assert "F_TEST_ENABLED_METHODS" in facts
        assert pack["sources"][0]["code"] == "S1"

        risk_by_code = {rk["code"]: rk for rk in pack["risks"]}
        assert "NO_INDUSTRY_EXPERIENCE" in risk_by_code
        assert "SOLO_FOUNDER_CAPACITY" in risk_by_code
        assert "NOTHING_PICKED" in risk_by_code
        assert "standout budget" not in risk_by_code["NOTHING_PICKED"]["trigger"].lower()
    finally:
        db.close()

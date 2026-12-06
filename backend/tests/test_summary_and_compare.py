from app.services.success import calculate_success_rate
from tests.conftest import signup

REALISTIC_STEP2 = dict(
    price=250, cost_per_unit=150, budget=130000, customers_per_month=400,
    buy_share=20, competition="few", proof="talked",
)
VERY_CHEAP_STEP2 = dict(
    price=80, cost_per_unit=150, budget=20000, customers_per_month=1500,
    buy_share=80, competition="giant", proof="idea",
)
WORKED_STARTUP = [
    {"item": "Equipment", "amount": 40000, "source": "Owner"},
    {"item": "Packaging", "amount": 15000, "source": "Owner"},
    {"item": "Website", "amount": 20000, "source": "Owner"},
    {"item": "First stock", "amount": 25000, "source": "Owner"},
    {"item": "Marketing", "amount": 30000, "source": "Owner"},
]


def _create_full_demo_idea(client, h, title="Veg Box"):
    i = client.post("/api/ideas", headers=h, json={"title": title, "business_type": "Food and grocery"}).json()["id"]
    client.post(f"/api/ideas/{i}/assess", headers=h, json=REALISTIC_STEP2)
    client.put(
        f"/api/ideas/{i}/competitors",
        headers=h,
        json={
            "competitors": [
                {"name": "Market stalls", "price": 120, "freshness_level": 2, "delivery_level": 1, "local_sourcing": True},
                {"name": "Grocery apps", "price": 200, "freshness_level": 1, "delivery_level": 3, "local_sourcing": False},
                {"name": "Farm vendors", "price": 180, "freshness_level": 2, "delivery_level": 1, "local_sourcing": True},
            ],
            "offer": {"price": 250, "freshness_level": 3, "delivery_level": 2, "local_sourcing": True},
        },
    )
    client.post(
        f"/api/ideas/{i}/pricing",
        headers=h,
        json={
            "quality_option": "standard",
            "final_price": 250,
            "cost_per_unit": 150,
            "fixed_monthly_cost": 40000,
            "monthly_growth": 80,
            "startup_items": WORKED_STARTUP,
        },
    )
    client.post(
        f"/api/ideas/{i}/tests",
        headers=h,
        json={
            "test_types": ["interviews", "survey", "waitlist", "price_test"],
            "interviews_people": 10,
            "interviews_yes": 8,
            "survey_answers": 34,
            "survey_would_pay": 16,
            "waitlist_signups": 9,
            "waitlist_target": 20,
            "price_test_accepted_percent": 47,
        },
    )
    return i


def test_success_rate_formula():
    assert calculate_success_rate(76, 82, has_tests=True) == 78
    assert calculate_success_rate(76, None, has_tests=False) == 61
    assert calculate_success_rate(100, 100, has_tests=True) == 95


def test_summary_sources_pdf_and_public_share(client):
    h = signup(client)
    i = _create_full_demo_idea(client, h)

    res = client.get(f"/api/ideas/{i}/summary", headers=h)
    assert res.status_code == 200
    body = res.json()
    assert body["headline"]["success_rate"] == 78
    assert body["headline"]["cost_to_start"] == 130000
    assert body["headline"]["cash_needed"] == 210000
    assert body["headline"]["first_profit_month"] == 6
    assert body["headline"]["payback_month"] == 12
    assert len(body["sections"]) == 6
    assert all(s["source_label"].startswith("Source ") for s in body["sections"])
    assert len(body["sources"]) >= 6
    assert "estimate" in body["disclaimer"].lower()
    assert body["ml_insights"] is not None
    assert body["ml_insights"]["monte_carlo"]["trials"] == 1000
    assert body["ml_insights"]["standout_ml"] is not None
    assert body["ml_insights"]["bayesian_proof"]["effective_sample"] > 0

    from app.database import get_db
    from app.main import app
    from app.models import FinalSummary
    db_gen = app.dependency_overrides[get_db]()
    db = next(db_gen)
    try:
        saved = db.query(FinalSummary).filter(FinalSummary.idea_id == i).order_by(FinalSummary.id.desc()).first()
        assert saved is not None
        assert saved.ml_insights_json is not None
        assert "monte_carlo" in saved.ml_insights_json
        assert "bayesian_proof" in saved.ml_insights_json
    finally:
        db.close()

    idea = client.get(f"/api/ideas/{i}", headers=h).json()
    assert idea["current_step"] == 7
    assert idea["status"] == "finished"

    sources = client.get(f"/api/ideas/{i}/sources", headers=h)
    assert sources.status_code == 200
    assert len(sources.json()) == len(body["sources"])

    pub = client.get(f"/api/public/summary/{body['share_token']}")
    assert pub.status_code == 200
    assert pub.json()["headline"]["success_rate"] == 78

    pdf = client.get(f"/api/ideas/{i}/summary.pdf", headers=h)
    assert pdf.status_code == 200
    assert pdf.headers["content-type"] == "application/pdf"
    assert pdf.content.startswith(b"%PDF-1.4")
    assert pdf.content.rstrip().endswith(b"%%EOF")


def test_assessment_and_summary_iteration_history(client):
    h = signup(client, "hist@example.com")
    i = client.post("/api/ideas", headers=h, json={"title": "History Idea"}).json()["id"]

    client.post(f"/api/ideas/{i}/assess", headers=h, json=VERY_CHEAP_STEP2)
    client.post(f"/api/ideas/{i}/assess", headers=h, json=REALISTIC_STEP2)

    hist = client.get(f"/api/ideas/{i}/assess/history", headers=h).json()
    assert len(hist) == 2
    assert hist[0]["total_score"] == 76
    assert hist[0]["delta"] > 0
    assert hist[1]["delta"] is None

    s1 = client.get(f"/api/ideas/{i}/summary", headers=h).json()
    assert len(s1["score_history"]) == 3  # 2 potential + 1 summary

    # Calling summary again without changes does not duplicate summary history
    s2 = client.get(f"/api/ideas/{i}/summary", headers=h).json()
    assert len(s2["score_history"]) == 3

    # Adding tests changes success rate and adds a new summary history entry
    client.post(
        f"/api/ideas/{i}/tests",
        headers=h,
        json={
            "test_types": ["interviews", "survey", "waitlist", "price_test"],
            "interviews_people": 10,
            "interviews_yes": 8,
            "survey_answers": 34,
            "survey_would_pay": 16,
            "waitlist_signups": 9,
            "waitlist_target": 20,
            "price_test_accepted_percent": 47,
        },
    )
    s3 = client.get(f"/api/ideas/{i}/summary", headers=h).json()
    sum_entries = [e for e in s3["score_history"] if e["kind"] == "summary"]
    assert len(sum_entries) == 2
    assert sum_entries[0]["score"] == 78
    assert sum_entries[0]["delta"] == 78 - 61


def test_dashboard_extras_duplicate_and_compare_two_ideas(client):
    h = signup(client)
    a = _create_full_demo_idea(client, h, title="Veg Box")
    client.get(f"/api/ideas/{a}/summary", headers=h)

    b = client.post("/api/ideas", headers=h, json={"title": "Cheap Box", "business_type": "Food and grocery"}).json()["id"]
    client.post(f"/api/ideas/{b}/assess", headers=h, json=VERY_CHEAP_STEP2)
    client.post(f"/api/ideas/{b}/assess", headers=h, json=REALISTIC_STEP2)
    # Run one more low assessment so score_change is negative and distinct
    client.post(f"/api/ideas/{b}/assess", headers=h, json=VERY_CHEAP_STEP2)
    client.get(f"/api/ideas/{b}/summary", headers=h)

    rows = {r["id"]: r for r in client.get("/api/ideas", headers=h).json()}
    assert rows[a]["latest_score"] == 76
    assert rows[a]["score_change"] is None
    assert rows[a]["success_rate"] == 78
    assert rows[b]["score_change"] < 0

    dup = client.post(f"/api/ideas/{a}/duplicate", headers=h)
    assert dup.status_code == 201
    assert "Copy" in dup.json()["title"]

    cmp_res = client.get(f"/api/compare?a={a}&b={b}", headers=h)
    assert cmp_res.status_code == 200
    cmp_body = cmp_res.json()
    assert len(cmp_body["areas"]) == 6
    assert cmp_body["idea_a"]["success_rate"] == 78
    assert "Veg Box" in cmp_body["gap_sentence"]


def test_summary_and_compare_isolation_and_delete(client):
    h1 = signup(client, "one@example.com")
    h2 = signup(client, "two@example.com")
    a = _create_full_demo_idea(client, h1, title="One")
    b = _create_full_demo_idea(client, h1, title="Two")

    assert client.get(f"/api/ideas/{a}/summary", headers=h2).status_code == 404
    assert client.get(f"/api/ideas/{a}/sources", headers=h2).status_code == 404
    assert client.get(f"/api/compare?a={a}&b={b}", headers=h2).status_code == 404
    assert client.delete(f"/api/ideas/{a}", headers=h1).status_code == 204

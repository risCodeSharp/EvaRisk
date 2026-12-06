from app.services.evidence import EvidenceInput, evaluate_evidence
from tests.conftest import signup

REALISTIC_STEP2 = dict(
    price=250, cost_per_unit=150, budget=130000, customers_per_month=400,
    buy_share=20, competition="few", proof="talked",
)


def new_idea(client, h):
    return client.post("/api/ideas", headers=h, json={"business_type": "Food and grocery"}).json()["id"]


def test_section_20_6_realistic_gives_evidence_82():
    res = evaluate_evidence(
        EvidenceInput(
            interviews_people=10,
            interviews_yes=8,
            survey_answers=34,
            survey_would_pay=16,
            waitlist_signups=9,
            waitlist_target=20,
            price_test_accepted_percent=47,
        ),
        old_proof_score=55,
    )
    assert res.has_results is True
    assert res.evidence_score == 82
    assert res.band == "Strong proof"
    assert res.confidence == "High"
    assert res.unreliable is False
    assert res.flags == []
    assert res.new_validation_score == 71  # 0.4*55 + 0.6*82 = 22 + 49.2 = 71.2 -> 71


def test_section_13_friends_only_unreliable():
    res = evaluate_evidence(
        EvidenceInput(
            selected_types=["interviews", "survey", "price_test"],
            interviews_people=5,
            interviews_yes=5,
            survey_answers=12,
            survey_would_pay=12,
            price_test_accepted_percent=90,
        )
    )
    codes = {f.code for f in res.flags}
    assert codes == {"SMALL_SAMPLE", "POSSIBLE_BIAS", "PRICE_TOO_LOW"}
    assert res.unreliable is True
    assert res.confidence == "Low"


def test_more_yes_than_people_ignored():
    res = evaluate_evidence(
        EvidenceInput(
            selected_types=["interviews"],
            interviews_people=10,
            interviews_yes=12,
        )
    )
    assert [f.code for f in res.flags] == ["MORE_YES_THAN_PEOPLE"]
    assert res.has_results is False
    assert res.statuses[0].has_results is False


def test_create_test_public_submit_and_automatic_counting(client):
    h = signup(client)
    i = new_idea(client, h)
    client.post(f"/api/ideas/{i}/assess", headers=h, json=REALISTIC_STEP2)

    created = client.post(
        f"/api/ideas/{i}/tests",
        headers=h,
        json={
            "title": "Weekly veggie box test",
            "test_types": ["interviews", "survey", "waitlist", "price_test"],
            "waitlist_target": 20,
        },
    )
    assert created.status_code == 200
    body = created.json()
    token = body["share_token"]
    assert token
    assert len(body["questions"]) == 3
    assert client.get(f"/api/ideas/{i}", headers=h).json()["current_step"] == 6

    # Public form loads without auth
    pub = client.get(f"/api/public/tests/{token}")
    assert pub.status_code == 200
    pub_data = pub.json()
    assert pub_data["title"] == "Weekly veggie box test"
    yes_q_id = pub_data["questions"][0]["id"]

    # Trap field rejected
    assert client.post(
        f"/api/public/tests/{token}",
        json={"answers": [{"question_id": yes_q_id, "answer_text": "Yes"}], "consent": True, "trap": "bot"},
    ).status_code == 400

    # Consent required
    assert client.post(
        f"/api/public/tests/{token}",
        json={"answers": [{"question_id": yes_q_id, "answer_text": "Yes"}], "consent": False},
    ).status_code == 422

    # Valid submission with Yes + email
    sub = client.post(
        f"/api/public/tests/{token}",
        headers={"X-Device-Id": "phone-1"},
        json={
            "answers": [{"question_id": yes_q_id, "answer_text": "Yes"}],
            "consent": True,
            "email": "tester@example.com",
        },
    )
    assert sub.status_code == 200
    assert sub.json()["submitted"] is True

    # Duplicate from same device rejected
    dup = client.post(
        f"/api/public/tests/{token}",
        headers={"X-Device-Id": "phone-1"},
        json={"answers": [{"question_id": yes_q_id, "answer_text": "No"}], "consent": True},
    )
    assert dup.status_code == 409

    # Owner counts updated automatically
    res = client.get(f"/api/ideas/{i}/tests/results", headers=h).json()
    assert res["public_responses_count"] == 1
    assert res["public_would_pay_count"] == 1
    assert res["public_waitlist_count"] == 1
    assert res["survey_answers"] == 1
    assert res["survey_would_pay"] == 1
    assert res["waitlist_signups"] == 1
    assert res["has_results"] is True


def test_tests_realistic_save_auth_and_delete(client):
    h1 = signup(client, "one@example.com")
    h2 = signup(client, "two@example.com")
    i = new_idea(client, h1)
    client.post(f"/api/ideas/{i}/assess", headers=h1, json=REALISTIC_STEP2)

    saved = client.post(
        f"/api/ideas/{i}/tests",
        headers=h1,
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
    ).json()
    assert saved["evidence_score"] == 82
    assert saved["new_validation_score"] == 71

    assert client.get(f"/api/ideas/{i}/tests/results", headers=h2).status_code == 404
    assert client.post(f"/api/ideas/{i}/tests", headers=h2, json={}).status_code == 404
    assert client.delete(f"/api/ideas/{i}", headers=h1).status_code == 204


def test_ai_questions_and_custom_multi_test_analytics(client, monkeypatch):
    h1 = signup(client, "owner_ai@example.com")
    h2 = signup(client, "other_ai@example.com")
    i = new_idea(client, h1)
    client.post(f"/api/ideas/{i}/assess", headers=h1, json=REALISTIC_STEP2)

    # Other user denied
    assert client.post(f"/api/ideas/{i}/tests/ai-questions", headers=h2, json={}).status_code == 404

    # Missing key graceful response
    monkeypatch.setattr(
        "app.services.gemini_ranges._call_gemini_json",
        lambda *a, **kw: {
            "ok": False,
            "model": "none",
            "message": "GEMINI_API_KEY is not set in backend/.env.",
            "parsed": None,
        },
    )
    missing = client.post(f"/api/ideas/{i}/tests/ai-questions", headers=h1, json={"test_types": ["interviews", "price_test"]})
    assert missing.status_code == 200
    assert missing.json()["available"] is False

    # Mocked Gemini custom test generation across all 4 modes
    monkeypatch.setattr(
        "app.routers.tests.suggest_test_questions",
        lambda idea, **kwargs: {
            "available": True,
            "model": "gemini-test",
            "message": "Generated 4 custom validation questions.",
            "suggested_title": "Quick check on fresh grocery box",
            "pitch_summary": "Weekly farm-fresh organic veggie box delivered for INR 250.",
            "questions": [
                {
                    "position": 1,
                    "test_type": "interviews",
                    "text": "Have you struggled to find pesticide-free veggies this month?",
                    "question_type": "yes_or_no",
                    "options": ["Yes", "No"],
                    "positive_option": "Yes",
                },
                {
                    "position": 2,
                    "test_type": "survey",
                    "text": "Would you order a weekly fresh box?",
                    "question_type": "yes_or_no",
                    "options": ["Yes", "No"],
                    "positive_option": "Yes",
                },
                {
                    "position": 3,
                    "test_type": "price_test",
                    "text": "Does INR 250 per weekly box feel fair?",
                    "question_type": "choice",
                    "options": ["Yes, INR 250 feels fair", "Too expensive", "Not interested"],
                    "positive_option": "Yes, INR 250 feels fair",
                },
                {
                    "position": 4,
                    "test_type": "waitlist",
                    "text": "Want early pilot access?",
                    "question_type": "yes_or_no",
                    "options": ["Yes", "No"],
                    "positive_option": "Yes",
                },
            ],
        },
    )
    ai_res = client.post(
        f"/api/ideas/{i}/tests/ai-questions",
        headers=h1,
        json={"test_types": ["interviews", "survey", "waitlist", "price_test"]},
    )
    assert ai_res.status_code == 200
    ai_data = ai_res.json()
    assert ai_data["available"] is True
    assert len(ai_data["questions"]) == 4

    # Save custom questions and verify share link returns pitch_summary & tags
    saved = client.post(
        f"/api/ideas/{i}/tests",
        headers=h1,
        json={
            "title": ai_data["suggested_title"],
            "pitch_summary": ai_data["pitch_summary"],
            "test_types": ["interviews", "survey", "waitlist", "price_test"],
            "questions": ai_data["questions"],
        },
    )
    assert saved.status_code == 200
    token = saved.json()["share_token"]
    pub = client.get(f"/api/public/tests/{token}").json()
    assert pub["pitch_summary"] == "Weekly farm-fresh organic veggie box delivered for INR 250."
    assert len(pub["questions"]) == 4
    q_by_type = {q["test_type"]: q["id"] for q in pub["questions"]}

    # Submit two public responses covering all 4 tests
    r1 = client.post(
        f"/api/public/tests/{token}",
        headers={"X-Device-Id": "dev-a"},
        json={
            "consent": True,
            "email": "a@example.com",
            "answers": [
                {"question_id": q_by_type["interviews"], "answer_text": "Yes"},
                {"question_id": q_by_type["survey"], "answer_text": "Yes"},
                {"question_id": q_by_type["price_test"], "answer_text": "Yes, INR 250 feels fair"},
                {"question_id": q_by_type["waitlist"], "answer_text": "Yes"},
            ],
        },
    )
    assert r1.status_code == 200

    r2 = client.post(
        f"/api/public/tests/{token}",
        headers={"X-Device-Id": "dev-b"},
        json={
            "consent": True,
            "answers": [
                {"question_id": q_by_type["interviews"], "answer_text": "No"},
                {"question_id": q_by_type["survey"], "answer_text": "No"},
                {"question_id": q_by_type["price_test"], "answer_text": "Too expensive"},
                {"question_id": q_by_type["waitlist"], "answer_text": "No"},
            ],
        },
    )
    assert r2.status_code == 200

    state = client.get(f"/api/ideas/{i}/tests/results", headers=h1).json()
    assert state["public_responses_count"] == 2
    assert state["public_derived"]["interviews_people"] == 2
    assert state["public_derived"]["interviews_yes"] == 1
    assert state["public_derived"]["price_test_accepted_percent"] == 50.0
    assert state["price_test_accepted_percent"] == 50.0
    assert state["interviews_people"] == 2
    assert state["interviews_yes"] == 1
    assert len(state["question_stats"]) == 4


def test_five_states_screening_filters_csv_and_skip(client):
    h = signup(client, "lifecycle@example.com")
    i = new_idea(client, h)
    client.post(f"/api/ideas/{i}/assess", headers=h, json=REALISTIC_STEP2)

    # Save Step 5 marketplace model to verify seller_token dual links
    client.post(
        f"/api/ideas/{i}/pricing",
        headers=h,
        json={
            "pricing_model": "commission",
            "final_price": 250,
            "cost_per_unit": 20,
            "fixed_monthly_cost": 5000,
            "monthly_growth": 50,
            "startup_items": [],
        },
    )

    # 1. Draft state
    draft = client.post(
        f"/api/ideas/{i}/tests",
        headers=h,
        json={
            "action": "draft",
            "title": "Campus gaming check",
            "pitch_summary": "Testing weekend gaming lounge.",
            "language": "Hinglish",
            "target_responses": 10,
            "contact_mode": "whatsapp",
            "questions": [
                {"position": 1, "text": "Do you game on PC or PS5?", "question_type": "yes_or_no", "purpose": "screening", "screen_out": True, "positive_options": ["Yes"]},
                {"position": 2, "text": "How bad is lag at cafes today?", "question_type": "rating_1_5", "purpose": "pain", "positive_options": ["4", "5"]},
                {"position": 3, "text": "Would ₹250 per session feel fair?", "question_type": "single_choice", "purpose": "price", "options": ["Yes, fair", "Too high"], "positive_options": ["Yes, fair"]},
                {"position": 4, "text": "Any feature wishlist?", "question_type": "short_text", "purpose": "extra", "required": False},
            ],
        },
    ).json()
    assert draft["lifecycle_state"] == "draft"
    assert draft["seller_token"]

    # 2. Publish state
    pub_state = client.post(
        f"/api/ideas/{i}/tests",
        headers=h,
        json={
            "action": "publish",
            "title": "Campus gaming check",
            "pitch_summary": "Testing weekend gaming lounge.",
            "target_responses": 10,
            "questions": [
                {"id": draft["questions"][0]["id"], "position": 1, "text": "Do you game on PC or PS5?", "question_type": "yes_or_no", "purpose": "screening", "screen_out": True, "positive_options": ["Yes"]},
                {"id": draft["questions"][1]["id"], "position": 2, "text": "How bad is lag at cafes today?", "question_type": "rating_1_5", "purpose": "pain", "positive_options": ["4", "5"]},
                {"id": draft["questions"][2]["id"], "position": 3, "text": "Would ₹250 per session feel fair?", "question_type": "single_choice", "purpose": "price", "options": ["Yes, fair", "Too high"], "positive_options": ["Yes, fair"]},
                {"id": draft["questions"][3]["id"], "position": 4, "text": "Any feature wishlist?", "question_type": "short_text", "purpose": "extra", "required": False},
            ],
        },
    ).json()
    assert pub_state["lifecycle_state"] == "published"
    token = pub_state["share_token"]
    seller_token = pub_state["seller_token"]

    # Verify seller link serves seller side
    assert client.get(f"/api/public/tests/{seller_token}").json()["side"] == "seller"

    q_ids = [q["id"] for q in pub_state["questions"]]

    # Screened-out response ("No" on Q1) does not count toward valid responses
    so = client.post(
        f"/api/public/tests/{token}",
        headers={"X-Device-Id": "d-so"},
        json={"consent": True, "answers": [{"question_id": q_ids[0], "answer_text": "No"}]},
    ).json()
    assert so["screened_out"] is True

    # Valid stranger from whatsapp
    client.post(
        f"/api/public/tests/{token}",
        headers={"X-Device-Id": "d-wa"},
        json={
            "consent": True,
            "source": "whatsapp",
            "contact": "9876543210",
            "is_friend": False,
            "duration_seconds": 45,
            "booking_requested": True,
            "booking_slot": "Weekend evening",
            "answers": [
                {"question_id": q_ids[0], "answer_text": "Yes"},
                {"question_id": q_ids[1], "answer_text": "5"},
                {"question_id": q_ids[2], "answer_text": "Yes, fair"},
                {"question_id": q_ids[3], "answer_text": "Faster fiber internet and AC booths"},
            ],
        },
    )

    # Duplicate contact rejected
    dup_c = client.post(
        f"/api/public/tests/{token}",
        headers={"X-Device-Id": "d-other-dev"},
        json={"consent": True, "contact": "9876543210", "answers": [{"question_id": q_ids[0], "answer_text": "Yes"}]},
    )
    assert dup_c.status_code == 409

    # Friend response from college
    client.post(
        f"/api/public/tests/{token}",
        headers={"X-Device-Id": "d-fr"},
        json={
            "consent": True,
            "source": "college",
            "is_friend": True,
            "answers": [
                {"question_id": q_ids[0], "answer_text": "Yes"},
                {"question_id": q_ids[1], "answer_text": "3"},
                {"question_id": q_ids[2], "answer_text": "Too high"},
                {"question_id": q_ids[3], "answer_text": "Lower price for students"},
            ],
        },
    )

    # 3. Collecting state + friend filter + rating average
    col = client.get(f"/api/ideas/{i}/tests/results", headers=h).json()
    assert col["lifecycle_state"] == "collecting"
    assert col["valid_responses_count"] == 2
    assert col["screened_out_count"] == 1
    assert col["friends_count"] == 1
    assert col["slot_bookings_count"] == 1
    assert col["question_stats"][1]["rating_average"] == 4.0

    no_friends = client.get(f"/api/ideas/{i}/tests/results?exclude_friends=true", headers=h).json()
    assert no_friends["valid_responses_count"] == 1
    assert no_friends["question_stats"][1]["rating_average"] == 5.0

    # AI summarize deterministic fallback + CSV export + close
    summ = client.post(f"/api/ideas/{i}/tests/ai-summarize", headers=h).json()
    assert summ["total_answers"] == 2
    assert len(summ["themes"]) >= 1

    csv_res = client.get(f"/api/ideas/{i}/tests/export.csv", headers=h)
    assert csv_res.status_code == 200
    assert "9876543210" in csv_res.text

    # 4. Close + 5. Skip/Save
    closed = client.post(f"/api/ideas/{i}/tests/close", headers=h).json()
    assert closed["lifecycle_state"] == "closed"

    skipped = client.post(f"/api/ideas/{i}/tests/skip", headers=h).json()
    assert skipped["skipped"] is True


def test_bayesian_proof_and_open_text_clustering():
    from app.services.evidence import cluster_open_text_responses, compute_bayesian_proof

    # 2/2 all friends should be heavily shrunk toward cautious prior vs raw 100%
    small_friends = compute_bayesian_proof(2, 2, friend_positive=2, friend_total=2)
    assert small_friends["raw_rate_pct"] == 100.0
    assert small_friends["posterior_mean_pct"] < 65.0
    assert small_friends["certainty_label"] == "Low sample — noisy"

    solid = compute_bayesian_proof(24, 30, friend_positive=0, friend_total=0)
    assert solid["certainty_label"] == "Statistically solid"
    assert solid["ci_low_pct"] < solid["posterior_mean_pct"] < solid["ci_high_pct"]

    clusters = cluster_open_text_responses([
        "The ₹180 price feels too expensive for daily lunch",
        "Make the price more affordable per week",
        "Delivery speed in morning traffic must be fast",
        "Love the fresh hygienic millet menu!",
    ])
    names = {c["theme"] for c in clusters}
    assert "Price & Value" in names
    assert "Delivery & Speed" in names
    assert "Trust & Quality" in names

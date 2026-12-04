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
    assert client.get(f"/api/ideas/{i}", headers=h).json()["current_step"] == 5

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

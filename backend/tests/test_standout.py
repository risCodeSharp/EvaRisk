from app.services.standout import FOOD_GROCERY_SEED, StandoutItem, evaluate_standout
from tests.conftest import signup

REALISTIC = dict(
    price=250, cost_per_unit=150, budget=130000, customers_per_month=400,
    buy_share=20, competition="few", proof="talked",
)

DEMO_COMPETITORS = [
    {"name": "Market stalls", "price": 120, "freshness_level": 2, "delivery_level": 1, "local_sourcing": True},
    {"name": "Grocery apps", "price": 200, "freshness_level": 1, "delivery_level": 3, "local_sourcing": False},
    {"name": "Farm vendors", "price": 180, "freshness_level": 2, "delivery_level": 1, "local_sourcing": True},
]
DEMO_OFFER = {"price": 250, "freshness_level": 3, "delivery_level": 2, "local_sourcing": True}


def _item_from_seed(title: str, proven: bool = False) -> StandoutItem:
    row = next(r for r in FOOD_GROCERY_SEED if r["title"] == title)
    return StandoutItem(
        title=row["title"],
        points=row["points"],
        one_time_cost=row["one_time_cost"],
        monthly_cost=row["monthly_cost"],
        needs_proof=row["needs_proof"],
        hard_to_copy=row["hard_to_copy"],
        proven=proven,
    )


def new_idea(client, h):
    return client.post("/api/ideas", headers=h, json={"business_type": "Food and grocery"}).json()["id"]


def test_section_19_7_defaults():
    items = [
        _item_from_seed("Harvest-to-door promise", proven=False),
        _item_from_seed("Apartment society partnerships"),
    ]
    res = evaluate_standout(items, current_score=76)
    assert res.points_counted == 4
    assert res.new_score == 78
    assert res.uniqueness == 53
    assert res.one_time_cost == 5000
    assert res.monthly_cost == 0
    assert [w.code for w in res.warnings] == ["UNPROVEN_PROMISES"]


def test_section_19_7_promise_proven():
    items = [
        _item_from_seed("Harvest-to-door promise", proven=True),
        _item_from_seed("Apartment society partnerships"),
    ]
    res = evaluate_standout(items, current_score=76)
    assert res.points_counted == 8
    assert res.new_score == 80
    assert res.uniqueness == 71
    assert res.warnings == []


def test_section_19_7_too_many_ideas():
    items = [
        _item_from_seed("Harvest-to-door promise", proven=True),
        _item_from_seed("Skip or pause any week"),
        _item_from_seed("Name the farm", proven=True),
        _item_from_seed("Starter price"),
        _item_from_seed("Apartment society partnerships"),
    ]
    res = evaluate_standout(items, current_score=76)
    codes = {w.code for w in res.warnings}
    assert "TOO_MANY_IDEAS" in codes
    assert res.points_counted == 15  # capped at 15 (4+3+3+3+4=17 -> 15)


def test_section_19_7_over_budget():
    items = [_item_from_seed("Harvest-to-door promise", proven=True)]
    res = evaluate_standout(items, current_score=76, one_time_budget=2000)
    msgs = [w.message for w in res.warnings]
    assert any("3,000" in m for m in msgs)


def test_section_19_7_empty_plan():
    res = evaluate_standout([], current_score=76)
    assert res.new_score == 76
    assert [w.code for w in res.warnings] == ["NOTHING_PICKED"]


def test_standout_endpoints_ordering_filtering_and_handoff(client):
    h = signup(client)
    i = new_idea(client, h)

    # Set Step 2 Realistic (76) and Step 3 Demo (loses on price)
    client.post(f"/api/ideas/{i}/assess", headers=h, json=REALISTIC)
    client.put(
        f"/api/ideas/{i}/competitors",
        headers=h,
        json={"competitors": DEMO_COMPETITORS, "offer": DEMO_OFFER},
    )

    suggestions = client.get(f"/api/ideas/{i}/standout/suggestions", headers=h).json()
    assert len(suggestions) == 10
    # Demo loses on price -> Price ideas ("Starter price") ordered first
    assert suggestions[0]["goal"] == "Price"
    assert suggestions[0]["matches_weak_point"] is True

    # Filter by goal and lowEffort
    quality_low = client.get(
        f"/api/ideas/{i}/standout/suggestions?goal=Quality&lowEffort=true",
        headers=h,
    ).json()
    assert [s["title"] for s in quality_low] == ["Weekly recipe card"]

    # Save Defaults plan + an own idea -> verify scores, costs, and Step 4 handoff
    by_title = {s["title"]: s for s in suggestions}
    put_res = client.put(
        f"/api/ideas/{i}/standout/plan",
        headers=h,
        json={
            "one_time_budget": 30000,
            "monthly_budget": 5000,
            "library_items": [
                {"library_idea_id": by_title["Harvest-to-door promise"]["id"], "proven": False},
                {"library_idea_id": by_title["Apartment society partnerships"]["id"], "proven": False},
            ],
            "custom_items": [{"name": "Local festival flyer", "one_time_cost": 1500}],
        },
    )
    assert put_res.status_code == 200
    body = put_res.json()
    assert body["current_score"] == 76
    assert body["points_counted"] == 4
    assert body["new_score"] == 78
    assert body["uniqueness"] == 53
    assert body["one_time_cost"] == 6500
    assert client.get(f"/api/ideas/{i}", headers=h).json()["current_step"] == 4
    assert body["step4_startup_items"] == [
        {"item": "Harvest-to-door promise", "amount": 5000, "source": "Stand out"},
        {"item": "Local festival flyer", "amount": 1500, "source": "Stand out"},
    ]
    assert body["where_you_stand"]["price"] == "loss"
    assert body["where_you_stand"]["quality"] == "win"

    # GET /standout/result returns the same saved state
    get_res = client.get(f"/api/ideas/{i}/standout/result", headers=h).json()
    assert get_res["new_score"] == 78
    assert len(get_res["items"]) == 3


def test_standout_auth_isolation_and_delete(client):
    h1 = signup(client, "one@example.com")
    h2 = signup(client, "two@example.com")
    i = new_idea(client, h1)

    assert client.get(f"/api/ideas/{i}/standout/suggestions", headers=h2).status_code == 404
    assert client.get(f"/api/ideas/{i}/standout/result", headers=h2).status_code == 404
    assert client.put(f"/api/ideas/{i}/standout/plan", headers=h2, json={}).status_code == 404
    assert client.post(f"/api/ideas/{i}/standout/ai-suggest", headers=h2).status_code == 404
    assert client.post(f"/api/ideas/{i}/standout/ai-judge", headers=h2, json={}).status_code == 404
    assert client.delete(f"/api/ideas/{i}", headers=h1).status_code == 204


def test_standout_ml_tfidf_judge_ai_suggest_and_monthly_cascade(client, monkeypatch):
    import json
    from app import config
    from app.services import gemini_ranges

    h = signup(client)
    i = new_idea(client, h)

    # Save Step 3 competitor with features
    client.put(
        f"/api/ideas/{i}/competitors",
        headers=h,
        json={
            "competitors": [
                {
                    "name": "Cambly",
                    "price": 1999,
                    "features": ["24/7 native English tutors", "Recorded video lessons"],
                }
            ],
            "offer": {"price": 499},
        },
    )

    # Custom proposed feature with monthly cost cascades to Step 5 Pricing
    put_res = client.put(
        f"/api/ideas/{i}/standout/plan",
        headers=h,
        json={
            "library_items": [],
            "custom_items": [{"name": "AI pronunciation drill club", "one_time_cost": 4000, "monthly_cost": 2500}],
        },
    )
    assert put_res.status_code == 200
    assert put_res.json()["step4_monthly_cost"] == 2500
    assert client.get(f"/api/ideas/{i}/pricing", headers=h).json()["step3b_monthly_cost"] == 2500

    # ML TF-IDF overlap judge runs cleanly even when GEMINI_API_KEY is missing
    monkeypatch.delenv("GEMINI_API_KEY", raising=False)
    monkeypatch.setattr(config, "GEMINI_API_KEY", "")
    ml_only = client.post(
        f"/api/ideas/{i}/standout/ai-judge",
        headers=h,
        json={
            "current_score": 74,
            "new_score": 74,
            "uniqueness": 35,
            "one_time_cost": 4000,
            "monthly_cost": 2500,
            "items": [
                {"title": "24/7 native English tutors", "one_time_cost": 0, "monthly_cost": 0, "is_custom": True},
                {"title": "Hinglish campus interview drills", "one_time_cost": 4000, "monthly_cost": 2500, "is_custom": True},
            ],
        },
    )
    assert ml_only.status_code == 200
    body = ml_only.json()
    assert body["ai_available"] is False
    assert body["competitor_features_analyzed"] == 2
    assert body["ml_items"][0]["max_overlap_pct"] >= 60
    assert body["ml_items"][1]["max_overlap_pct"] < 25

    # Mock Gemini AI for ai-suggest and ai-judge
    class FakeResp:
        status_code = 200

        def __init__(self, payload):
            self.payload = payload

        def json(self):
            return {"candidates": [{"content": {"parts": [{"text": json.dumps(self.payload)}]}}]}

    def fake_post(url, params=None, json=None, timeout=None):
        p = json["contents"][0]["parts"][0]["text"]
        if "Suggest 4 practical, distinct product/service features" in p:
            return FakeResp({
                "suggestions": [
                    {
                        "title": "Hinglish peer debate clubs",
                        "goal": "Quality",
                        "what_to_do": "Run daily 15-min moderated student groups",
                        "why_text": "Builds speaking confidence without tutor cost",
                        "one_time_cost": 3000,
                        "monthly_cost": 1500,
                        "hard_to_copy": True,
                    }
                ]
            })
        return FakeResp({
            "ai_verdict": "Realistic differentiation",
            "realism_score": 82,
            "estimate_critique": "Costs are reasonable if peer clubs stay community-moderated.",
            "item_judgments": [
                {
                    "title": "Hinglish campus interview drills",
                    "verdict": "Strong edge",
                    "reason": "Direct fit for Tier-2 freshers.",
                    "suggested_one_time_cost": 5000,
                    "suggested_monthly_cost": 2000,
                }
            ],
            "next_actions": ["Run a 20-student pilot before Step 5 pricing."],
        })

    monkeypatch.setattr(config, "GEMINI_API_KEY", "test-key")
    monkeypatch.setattr(gemini_ranges.requests, "post", fake_post)

    sug = client.post(f"/api/ideas/{i}/standout/ai-suggest", headers=h).json()
    assert sug["available"] is True
    assert sug["suggestions"][0]["title"] == "Hinglish peer debate clubs"

    judged = client.post(
        f"/api/ideas/{i}/standout/ai-judge",
        headers=h,
        json={"current_score": 74, "new_score": 78, "uniqueness": 55, "items": [{"title": "Hinglish campus interview drills", "one_time_cost": 4000, "monthly_cost": 2500}]},
    ).json()
    assert judged["ai_available"] is True
    assert judged["ai_verdict"] == "Realistic differentiation"
    assert judged["realism_score"] == 82


def test_education_idea_gets_category_checklist_not_farming(client):
    h = signup(client, "ed@example.com")
    i = client.post(
        "/api/ideas",
        headers=h,
        json={"title": "SpeakSkill", "business_type": "Education"},
    ).json()["id"]
    sugs = client.get(f"/api/ideas/{i}/standout/suggestions", headers=h).json()
    titles = [s["title"] for s in sugs]
    assert len(titles) >= 4
    assert all("harvest" not in t.lower() and "farm" not in t.lower() for t in titles)
    assert any("trial" in t.lower() or "cohort" in t.lower() or "hinglish" in t.lower() for t in titles)


def test_semantic_concept_embeddings_detect_synonym_overlap():
    from app.services.ml_standout import analyze_feature_portfolio

    comps = [{"name": "QuickMart", "features": ["Same-day express delivery across city"], "notes": ""}]
    props = [
        {"title": "30-min doorstep dispatch", "what_to_do": "Instant local delivery rider fleet", "one_time_cost": 10000, "monthly_cost": 3000},
        {"title": "Exclusive farmer harvest subscription", "what_to_do": "Zero plastic glass jar deposit club", "one_time_cost": 8000, "monthly_cost": 2000, "hard_to_copy": True},
    ]
    res = analyze_feature_portfolio(
        comps, props,
        current_score=70, new_score=76, uniqueness=60,
        one_time_cost=18000, monthly_cost=5000,
        one_time_budget=30000, monthly_budget=10000,
    )
    assert "Semantic Concept" in res["embedding_mode"]
    assert res["per_item"][0]["max_overlap_pct"] > res["per_item"][1]["max_overlap_pct"]
    assert "Fast delivery" in res["per_item"][0]["matched_concepts"]

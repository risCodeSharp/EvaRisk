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
    assert client.delete(f"/api/ideas/{i}", headers=h1).status_code == 204

from app.services.pricing import DEFAULT_STARTUP_ITEMS, calculate_pricing
from tests.conftest import signup

WORKED_STARTUP = [
    {"item": "Equipment", "amount": 40000, "source": "Owner"},
    {"item": "Packaging", "amount": 15000, "source": "Owner"},
    {"item": "Website", "amount": 20000, "source": "Owner"},
    {"item": "First stock", "amount": 25000, "source": "Owner"},
    {"item": "Marketing", "amount": 30000, "source": "Owner"},
]


def new_idea(client, h):
    return client.post("/api/ideas", headers=h, json={"business_type": "Food and grocery"}).json()["id"]


def test_worked_example_matches_section_6_6():
    res = calculate_pricing(
        final_price=250,
        cost_per_unit=150,
        fixed_monthly_cost=40_000,
        monthly_growth=80,
        startup_total=130_000,
    )
    assert res.impossible is False
    assert res.profit_per_unit == 100
    assert res.break_even_units == 400
    assert res.first_profit_month == 6
    assert res.cash_needed == 210_000
    assert res.payback_month == 12
    assert len(res.timeline) == 36


def test_break_even_impossible():
    res = calculate_pricing(
        final_price=100,
        cost_per_unit=120,
        fixed_monthly_cost=40_000,
        monthly_growth=80,
        startup_total=130_000,
    )
    assert res.impossible is True
    assert res.break_even_units is None
    assert res.first_profit_month is None
    assert res.payback_month is None
    assert res.cash_needed is None
    assert res.timeline == []


def test_not_within_three_years():
    res = calculate_pricing(
        final_price=110,
        cost_per_unit=100,
        fixed_monthly_cost=20_000,
        monthly_growth=50,
        startup_total=5_000_000,
    )
    assert res.impossible is False
    assert res.payback_month is None


def test_pricing_endpoints_and_step3b_handoff(client):
    h = signup(client)
    i = new_idea(client, h)

    suggestions = client.get(f"/api/ideas/{i}/standout/suggestions", headers=h).json()
    by_title = {s["title"]: s for s in suggestions}
    client.put(
        f"/api/ideas/{i}/standout/plan",
        headers=h,
        json={
            "library_items": [
                {"library_idea_id": by_title["Harvest-to-door promise"]["id"], "proven": True},
                {"library_idea_id": by_title["Starter price"]["id"], "proven": False},
            ],
            "custom_items": [],
        },
    )

    pre = client.get(f"/api/ideas/{i}/pricing", headers=h).json()
    assert pre["has_saved_plan"] is False
    assert pre["step3b_monthly_cost"] == 4000
    assert any(it["source"] == "Stand out" and it["item"] == "Harvest-to-door promise" for it in pre["startup_items"])
    assert pre["fixed_monthly_cost"] == 44000

    saved = client.post(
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
    assert saved.status_code == 200
    body = saved.json()
    assert body["has_saved_plan"] is True
    assert body["break_even_units"] == 400
    assert body["first_profit_month"] == 6
    assert body["payback_month"] == 12
    assert body["cash_needed"] == 210000
    assert client.get(f"/api/ideas/{i}", headers=h).json()["current_step"] == 4

    reloaded = client.get(f"/api/ideas/{i}/pricing", headers=h).json()
    assert reloaded["has_saved_plan"] is True
    assert reloaded["payback_month"] == 12
    assert len(reloaded["startup_items"]) == len(DEFAULT_STARTUP_ITEMS)


def test_pricing_validation_auth_and_delete(client):
    h1 = signup(client, "one@example.com")
    h2 = signup(client, "two@example.com")
    i = new_idea(client, h1)

    assert client.post(
        f"/api/ideas/{i}/pricing",
        headers=h1,
        json={"final_price": 0, "cost_per_unit": 100, "fixed_monthly_cost": 0, "monthly_growth": 10},
    ).status_code == 422
    assert client.post(
        f"/api/ideas/{i}/pricing",
        headers=h1,
        json={"final_price": 200, "cost_per_unit": 100, "fixed_monthly_cost": 0, "monthly_growth": 0},
    ).status_code == 422

    assert client.get(f"/api/ideas/{i}/pricing", headers=h2).status_code == 404
    assert client.post(
        f"/api/ideas/{i}/pricing",
        headers=h2,
        json={"final_price": 250, "cost_per_unit": 150, "fixed_monthly_cost": 40000, "monthly_growth": 80},
    ).status_code == 404
    assert client.delete(f"/api/ideas/{i}", headers=h1).status_code == 204

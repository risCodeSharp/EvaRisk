from app.services.pricing import DEFAULT_STARTUP_ITEMS, calculate_pricing, calculate_sensitivity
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
    assert client.get(f"/api/ideas/{i}", headers=h).json()["current_step"] == 5

    reloaded = client.get(f"/api/ideas/{i}/pricing", headers=h).json()
    assert reloaded["has_saved_plan"] is True
    assert reloaded["payback_month"] == 12
    assert len(reloaded["startup_items"]) == len(DEFAULT_STARTUP_ITEMS)
    assert len(reloaded["sensitivity"]) == 5


def test_sensitivity_cases_stress_test_runway():
    cases = {
        c["key"]: c
        for c in calculate_sensitivity(250, 150, 40_000, 80, 130_000)
    }
    assert cases["best"]["payback_month"] < cases["realistic"]["payback_month"]
    assert cases["best"]["cash_needed"] < cases["realistic"]["cash_needed"]
    assert cases["slow_growth"]["payback_month"] == 22
    assert cases["slow_growth"]["cash_needed"] == 310_000
    assert cases["higher_cost"]["payback_month"] == 14
    assert cases["higher_cost"]["cash_needed"] == 250_000
    assert cases["worst"]["payback_month"] == 26
    assert cases["worst"]["cash_needed"] == 394_000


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


def test_pricing_ai_suggest_fallback_and_mocked(client, monkeypatch):
    from app import config
    from app.services import gemini_ranges

    h1 = signup(client, "ai1@example.com")
    h2 = signup(client, "ai2@example.com")
    i = new_idea(client, h1)

    assert client.post(f"/api/ideas/{i}/pricing/ai-suggest", headers=h2).status_code == 404

    monkeypatch.delenv("GEMINI_API_KEY", raising=False)
    monkeypatch.setattr(config, "GEMINI_API_KEY", "")
    r_missing = client.post(f"/api/ideas/{i}/pricing/ai-suggest", headers=h1)
    assert r_missing.status_code == 200
    assert r_missing.json()["available"] is False

    monkeypatch.setattr(
        gemini_ranges,
        "_call_gemini_json",
        lambda prompt, schema, missing_key_msg="": {
            "ok": True,
            "model": "gemini-flash-lite-latest",
            "message": "",
            "parsed": {
                "model_kind": "tiers",
                "offers": [
                    {"name": "Free", "price": 0, "cost_per_unit": 15, "billing": "per month", "summary": "Starter access"},
                    {"name": "Pro", "price": 499, "cost_per_unit": 60, "billing": "per month", "summary": "Full features"},
                    {"name": "Pro Max", "price": 1299, "cost_per_unit": 140, "billing": "per month", "summary": "Team analytics"},
                ],
                "quality_options": [
                    {"key": "budget", "label": "Budget", "desc": "Lean starter tier", "price": 299, "cost": 45},
                    {"key": "standard", "label": "Standard", "desc": "Balanced SaaS plan", "price": 499, "cost": 60},
                    {"key": "premium", "label": "Premium", "desc": "Pro Max concierge", "price": 1299, "cost": 140},
                ],
                "startup_items": [
                    {"item": "Cloud & database setup", "amount": 8000},
                    {"item": "Domain & payment gateway", "amount": 5000},
                ],
                "suggested_fixed_monthly_cost": 18000,
                "suggested_monthly_growth": 45,
            },
        },
    )
    r_ok = client.post(f"/api/ideas/{i}/pricing/ai-suggest", headers=h1)
    assert r_ok.status_code == 200
    data = r_ok.json()
    assert data["available"] is True
    assert data["model_kind"] == "tiers"
    assert [o["name"] for o in data["offers"]] == ["Free", "Pro", "Pro Max"]
    assert data["offers"][0]["price"] == 0
    assert len(data["quality_options"]) == 3
    assert data["startup_items"][0]["item"] == "Cloud & database setup"
    assert data["suggested_fixed_monthly_cost"] == 18000
    assert data["suggested_monthly_growth"] == 45


def test_pricing_seeds_from_step2_potential_when_unsaved(client):
    h = signup(client, "step2sync@example.com")
    i = new_idea(client, h)

    r_assess = client.post(
        f"/api/ideas/{i}/assess",
        headers=h,
        json={
            "price": 499,
            "cost_per_unit": 95,
            "budget": 80000,
            "customers_per_month": 300,
            "buy_share": 14,
            "competition": "many",
            "proof": "prototype",
            "market_price": 1099.5,
        },
    )
    assert r_assess.status_code == 200

    p = client.get(f"/api/ideas/{i}/pricing", headers=h).json()
    assert p["has_saved_plan"] is False
    assert p["final_price"] == 499
    assert p["cost_per_unit"] == 95
    assert p["monthly_growth"] == 42
    assert p["step2_price"] == 499
    assert p["step2_cost_per_unit"] == 95
    assert p["step2_budget"] == 80000

    c = client.get(f"/api/ideas/{i}/competitors", headers=h).json()
    assert c["offer"]["price"] == 499


def test_pricing_ai_suggest_license_mode(client, monkeypatch):
    from app.services import gemini_ranges

    h = signup(client, "lic@example.com")
    i = new_idea(client, h)

    monkeypatch.setattr(
        gemini_ranges,
        "_call_gemini_json",
        lambda prompt, schema, missing_key_msg="": {
            "ok": True,
            "model": "gemini-flash-lite-latest",
            "message": "",
            "parsed": {
                "model_kind": "license",
                "offers": [
                    {"name": "Personal License", "price": 499, "cost_per_unit": 15, "billing": "Monthly", "summary": "Single user download"},
                    {"name": "Commercial Rights", "price": 2499, "cost_per_unit": 20, "billing": "Commercial rights", "summary": "Client & ad usage"},
                ],
                "quality_options": [
                    {"key": "budget", "label": "Single Copy", "desc": "Personal download", "price": 499, "cost": 15},
                    {"key": "standard", "label": "Commercial", "desc": "Creator & studio use", "price": 1499, "cost": 20},
                    {"key": "premium", "label": "Unlimited", "desc": "Full buyout rights", "price": 4999, "cost": 25},
                ],
                "startup_items": [
                    {"item": "Upfront song production & mastering", "amount": 100000},
                    {"item": "Cloud CDN & licensing delivery setup", "amount": 10000},
                ],
                "suggested_fixed_monthly_cost": 8000,
                "suggested_monthly_growth": 40,
            },
        },
    )
    res = client.post(
        f"/api/ideas/{i}/pricing/ai-suggest",
        headers=h,
        json={"preferred_kind": "license"},
    )
    assert res.status_code == 200
    body = res.json()
    assert body["model_kind"] == "license"
    assert body["offers"][0]["billing"] == "Digital download"  # duration sanitized cleanly
    assert body["offers"][1]["billing"] == "Commercial rights"
    assert body["startup_items"][0]["amount"] == 100000
    assert body["offers"][0]["cost_per_unit"] == 15


def test_pricing_models_clamping_and_plan_extras(client):
    from app.services.pricing_models import clamp_response

    # Clamping checks: license copy cost capped at 10%, commission 5..30%, losing non-commission fixed
    clamped_lic = clamp_response(
        "license",
        {
            "offers": [{"name": "Song key", "price": 1000, "cost_per_unit": 450}],
            "recommended_models": [
                {"kind": "license", "reason": "Great fit"},
                {"kind": "invalid_kind", "reason": "Skip"},
                {"kind": "tiers", "reason": "Alt"},
                {"kind": "services", "reason": "Over cap"},
            ],
            "capacity_per_month": 0,
        },
    )
    assert clamped_lic["offers"][0]["cost_per_unit"] == 100.0
    assert [r["kind"] for r in clamped_lic["recommended_models"]] == ["license", "tiers"]
    assert clamped_lic["capacity_per_month"] is None

    clamped_comm = clamp_response(
        "commission",
        {"offers": [{"name": "Small order", "price": 500, "cost_per_unit": 15, "take_rate_pct": 2}]},
    )
    assert clamped_comm["offers"][0]["take_rate_pct"] == 5.0

    clamped_svc = clamp_response(
        "services",
        {
            "offers": [{"name": "Consult", "price": 1000, "cost_per_unit": 1200}],
            "capacity_per_month": 35,
        },
    )
    assert clamped_svc["offers"][0]["cost_per_unit"] == 800.0
    assert clamped_svc["capacity_per_month"] == 35

    h = signup(client, "extras@example.com")
    i = new_idea(client, h)
    r = client.post(
        f"/api/ideas/{i}/pricing",
        headers=h,
        json={
            "final_price": 75,
            "cost_per_unit": 15,
            "fixed_monthly_cost": 10000,
            "monthly_growth": 40,
            "pricing_model": "commission",
            "model_extras": {"avgOrderValue": 500, "takeRatePct": 15, "monthlyCapacity": 120},
        },
    )
    assert r.status_code == 200
    body = r.json()
    assert body["pricing_model"] == "commission"
    assert body["model_extras"] == {"avgOrderValue": 500, "takeRatePct": 15, "monthlyCapacity": 120}

    reloaded = client.get(f"/api/ideas/{i}/pricing", headers=h).json()
    assert reloaded["pricing_model"] == "commission"
    assert reloaded["model_extras"]["takeRatePct"] == 15


def test_operating_expenses_crud_sync_and_ai(client, monkeypatch):
    from app import config
    from app.services import gemini_ranges

    h1 = signup(client, "exp1@example.com")
    h2 = signup(client, "exp2@example.com")
    i = new_idea(client, h1)

    assert client.get(f"/api/ideas/{i}/expenses", headers=h2).status_code == 404

    init_state = client.get(f"/api/ideas/{i}/expenses", headers=h1)
    assert init_state.status_code == 200
    assert init_state.json()["has_saved_expenses"] is False

    saved = client.put(
        f"/api/ideas/{i}/expenses",
        headers=h1,
        json={
            "sync_to_pricing": True,
            "items": [
                {"category": "rent", "name": "Co-working studio", "quantity": 1, "unit_cost": 15000, "requirement": "Fiber + AC"},
                {"category": "team", "name": "Support Executive", "quantity": 2, "unit_cost": 18000, "requirement": "2 laptops & headsets"},
                {"category": "server", "name": "Cloud VPS + DB", "quantity": 1, "unit_cost": 4500, "requirement": "Backups & SSL"},
                {"category": "other", "name": "Meta ads", "quantity": 1, "unit_cost": 8000, "requirement": "Monthly promo"},
            ],
        },
    )
    assert saved.status_code == 200
    data = saved.json()
    assert data["has_saved_expenses"] is True
    assert data["rent_total"] == 15000
    assert data["team_total"] == 36000
    assert data["team_headcount"] == 2
    assert data["server_total"] == 4500
    assert data["other_total"] == 8000
    assert data["operating_total"] == 63500
    assert data["total_monthly_cost"] == 63500
    assert data["pricing_summary"]["synced"] is True
    assert data["pricing_summary"]["fixed_monthly_cost"] == 63500

    p = client.get(f"/api/ideas/{i}/pricing", headers=h1).json()
    assert p["fixed_monthly_cost"] == 63500

    monkeypatch.delenv("GEMINI_API_KEY", raising=False)
    monkeypatch.setattr(config, "GEMINI_API_KEY", "")
    r_missing = client.post(f"/api/ideas/{i}/expenses/ai-suggest", headers=h1)
    assert r_missing.status_code == 200
    assert r_missing.json()["available"] is False

    monkeypatch.setattr(
        gemini_ranges,
        "_call_gemini_json",
        lambda prompt, schema, missing_key_msg="": {
            "ok": True,
            "model": "gemini-flash-lite-latest",
            "message": "",
            "parsed": {
                "items": [
                    {"category": "rent", "name": "Shared desk", "quantity": 2, "unit_cost": 5000, "requirement": "Wi-Fi & desk"},
                    {"category": "team", "name": "Full-stack Dev", "quantity": 1, "unit_cost": 40000, "requirement": "Laptop + IDE"},
                ]
            },
        },
    )
    r_ai = client.post(f"/api/ideas/{i}/expenses/ai-suggest", headers=h1)
    assert r_ai.status_code == 200
    assert r_ai.json()["available"] is True
    assert r_ai.json()["items"][1]["requirement"] == "Laptop + IDE"


def test_monte_carlo_simulation_and_price_seed(client):
    from app.services.pricing import run_monte_carlo_simulation

    mc_ok = run_monte_carlo_simulation(500, 150, 20000, 40, 100000, trials=500)
    assert mc_ok["impossible"] is False
    assert 0.0 <= mc_ok["break_even_prob_12m"] <= 100.0
    assert 0.0 <= mc_ok["payback_prob_24m"] <= 100.0
    assert mc_ok["p10_cash_24m"] <= mc_ok["p50_cash_24m"] <= mc_ok["p90_cash_24m"]
    assert mc_ok["recommended_cash_buffer"] >= 100000

    mc_bad = run_monte_carlo_simulation(100, 120, 10000, 20, 50000, trials=200)
    assert mc_bad["impossible"] is True
    assert mc_bad["runway_risk_pct"] == 100.0

    # Verify Step 1 rough_price seeds Step 5 when Step 2 isn't saved, and Monte Carlo attaches to /pricing
    h = signup(client, "mc_seed@example.com")
    idea_id = client.post(
        "/api/ideas",
        headers=h,
        json={"title": "SalonCRM", "business_type": "App or software", "rough_price": 799},
    ).json()["id"]
    p_res = client.get(f"/api/ideas/{idea_id}/pricing", headers=h).json()
    assert p_res["final_price"] == 799
    assert p_res["monte_carlo"] is not None
    assert p_res["monte_carlo"]["trials"] == 1000

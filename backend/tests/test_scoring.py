from app.services.scoring import PotentialInput, is_lean_digital_idea, score_potential


def test_is_lean_digital_idea_distinguishes_food_subscription_from_saas():
    assert is_lean_digital_idea("Food and grocery", "One city or town", "Weekly subscription") is False
    assert is_lean_digital_idea("Retail and shops", "Online anywhere", "Sell per item") is False
    assert is_lean_digital_idea("App or software", "Online anywhere", "Subscription") is True
    assert is_lean_digital_idea("Services", "Online anywhere", "Monthly retainer") is True


def test_realistic_gives_76_strong_no_flags():
    r = score_potential(PotentialInput(
        price=250, cost_per_unit=150, budget=130_000, customers_per_month=400,
        buy_share=20, competition="few", proof="talked"))
    assert r.total_score == 76
    assert r.band == "Strong"
    assert r.flags == []


def test_very_cheap_is_impossible_with_many_flags():
    r = score_potential(PotentialInput(
        price=80, cost_per_unit=150, budget=20_000, customers_per_month=1500,
        buy_share=80, competition="giant", proof="idea"))
    assert r.band in ("Impossible", "Unlikely")
    assert len(r.flags) >= 4
    assert r.confidence == "Low"


def test_max_success_is_strong_or_max():
    r = score_potential(PotentialInput(
        price=250, cost_per_unit=110, budget=500_000, customers_per_month=800,
        buy_share=25, competition="few", proof="paying"))
    assert r.band in ("Strong", "Max success")


def test_nothing_filled_uses_defaults():
    r = score_potential(PotentialInput())
    assert r.total_score == 38
    assert r.confidence == "Low"
    assert len(r.unfilled) == 7


def test_price_below_cost_gives_zero_margin_and_flag():
    r = score_potential(PotentialInput(price=100, cost_per_unit=120))
    assert r.dimensions["margin"] == 0
    assert any(f.code == "PRICE_BELOW_COST" for f in r.flags)


def test_lean_digital_high_margin_calibrated_fairly():
    r = score_potential(
        PotentialInput(
            price=499,
            cost_per_unit=95,
            budget=80_000,
            customers_per_month=300,
            buy_share=14,
            competition="many",
            proof="prototype",
            is_lean_digital=True,
        ),
        market_price=1099.5,
    )
    assert r.total_score >= 75
    assert r.band == "Strong"
    assert r.dimensions["affordability"] == 90
    assert r.flags == []
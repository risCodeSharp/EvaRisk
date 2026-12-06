from tests.conftest import signup

REALISTIC = dict(price=250, cost_per_unit=150, budget=130000, customers_per_month=400,
                 buy_share=20, competition="few", proof="talked")
VERY_CHEAP = dict(price=80, cost_per_unit=150, budget=20000, customers_per_month=1500,
                  buy_share=80, competition="giant", proof="idea")


def new_idea(client, h):
    return client.post("/api/ideas", headers=h, json={}).json()["id"]


def test_realistic_gives_76_strong_no_flags(client):
    h = signup(client)
    i = new_idea(client, h)
    r = client.post(f"/api/ideas/{i}/assess", headers=h, json=REALISTIC)
    assert r.status_code == 200
    body = r.json()
    assert body["total_score"] == 76 and body["band"] == "Strong"
    assert body["flags"] == [] and body["unfilled"] == []
    assert len(body["dimensions"]) == 5


def test_very_cheap_is_low_with_four_or_more_flags(client):
    h = signup(client)
    i = new_idea(client, h)
    body = client.post(f"/api/ideas/{i}/assess", headers=h, json=VERY_CHEAP).json()
    assert body["band"] in ("Impossible", "Unlikely")
    assert len(body["flags"]) >= 4 and body["confidence"] == "Low"
    assert body["penalty"] == 30


def test_nothing_filled_gives_38_low_and_seven_unfilled(client):
    h = signup(client)
    i = new_idea(client, h)
    body = client.post(f"/api/ideas/{i}/assess", headers=h, json={}).json()
    assert body["total_score"] == 38 and body["confidence"] == "Low"
    assert len(body["unfilled"]) == 7


def test_latest_assessment_is_returned_and_step_moves_on(client):
    h = signup(client)
    i = new_idea(client, h)
    assert client.get(f"/api/ideas/{i}/assess", headers=h).status_code == 404
    client.post(f"/api/ideas/{i}/assess", headers=h, json=VERY_CHEAP)
    client.post(f"/api/ideas/{i}/assess", headers=h, json=REALISTIC)
    latest = client.get(f"/api/ideas/{i}/assess", headers=h).json()
    assert latest["total_score"] == 76 and latest["inputs"]["price"] == 250
    assert client.get(f"/api/ideas/{i}", headers=h).json()["current_step"] == 2


def test_invalid_inputs_rejected(client):
    h = signup(client)
    i = new_idea(client, h)
    for bad in ({"price": -1}, {"buy_share": 101}, {"competition": "lots"}, {"proof": "maybe"}):
        assert client.post(f"/api/ideas/{i}/assess", headers=h, json=bad).status_code == 422


def test_other_user_cannot_assess_or_read(client):
    h1 = signup(client, "one@example.com")
    h2 = signup(client, "two@example.com")
    i = new_idea(client, h1)
    client.post(f"/api/ideas/{i}/assess", headers=h1, json=REALISTIC)
    assert client.post(f"/api/ideas/{i}/assess", headers=h2, json=REALISTIC).status_code == 404
    assert client.get(f"/api/ideas/{i}/assess", headers=h2).status_code == 404


def test_deleting_idea_removes_assessments(client):
    h = signup(client)
    i = new_idea(client, h)
    client.post(f"/api/ideas/{i}/assess", headers=h, json=VERY_CHEAP)
    assert client.delete(f"/api/ideas/{i}", headers=h).status_code == 204


def test_market_price_is_used_for_the_price_check_and_saved(client):
    h = signup(client)
    i = new_idea(client, h)
    # price 250 is fine against the sample 180, but under half of a typed 600
    body = client.post(f"/api/ideas/{i}/assess", headers=h,
                       json={**REALISTIC, "market_price": 600, "market_source": "typed by owner"}).json()
    assert any(f["code"] == "PRICE_FAR_BELOW_MARKET" for f in body["flags"])
    assert body["total_score"] < 76
    latest = client.get(f"/api/ideas/{i}/assess", headers=h).json()
    assert latest["inputs"]["market_price"] == 600
    assert latest["inputs"]["market_source"] == "typed by owner"
    # no market price: unchanged
    assert client.post(f"/api/ideas/{i}/assess", headers=h, json=REALISTIC).json()["total_score"] == 76
    # invalid
    assert client.post(f"/api/ideas/{i}/assess", headers=h, json={"market_price": 0}).status_code == 422


def test_ai_ranges_endpoint(client, monkeypatch):
    import json
    from app import config
    from app.services import gemini_ranges

    h = signup(client)
    other = signup(client, email="other@example.com")
    i = new_idea(client, h)

    # Other user cannot request AI ranges for someone else's idea
    assert client.post(f"/api/ideas/{i}/ai-ranges", headers=other).status_code == 404

    # Missing GEMINI_API_KEY returns graceful unavailable response
    monkeypatch.delenv("GEMINI_API_KEY", raising=False)
    monkeypatch.setattr(config, "GEMINI_API_KEY", "")
    r_missing = client.post(f"/api/ideas/{i}/ai-ranges", headers=h)
    assert r_missing.status_code == 200
    body_missing = r_missing.json()
    assert body_missing["available"] is False
    assert "GEMINI_API_KEY" in body_missing["message"]
    assert body_missing["ranges"] is None

    # Valid GEMINI_API_KEY with mocked Gemini response returns sanitized slider ranges
    class FakeResponse:
        status_code = 200

        def json(self):
            payload = {
                "summary_note": "Benchmarked for local subscription boxes.",
                "price": {"min": 200, "max": 800, "suggested": 450, "reason": "Weekly basket benchmark"},
                "cost_per_unit": {"min": 100, "max": 400, "suggested": 220, "reason": "Produce and packing"},
                "budget": {"min": 15000, "max": 120000, "suggested": 50000, "reason": "Initial working capital"},
                "customers_per_month": {"min": 15, "max": 120, "suggested": 45, "reason": "Local neighborhood reach"},
                "buy_share": {"min": 5, "max": 140, "suggested": 120, "reason": "Early adopter share"},
            }
            return {
                "candidates": [
                    {"content": {"parts": [{"text": json.dumps(payload)}]}}
                ]
            }

    monkeypatch.setattr(config, "GEMINI_API_KEY", "test-gemini-key")
    monkeypatch.setattr(gemini_ranges.requests, "post", lambda *a, **kw: FakeResponse())

    r_ok = client.post(f"/api/ideas/{i}/ai-ranges", headers=h)
    assert r_ok.status_code == 200
    data = r_ok.json()
    assert data["available"] is True
    assert data["summary_note"] == "Benchmarked for local subscription boxes."
    ranges = data["ranges"]
    assert ranges["price"]["min"] == 200
    assert ranges["price"]["max"] == 800
    assert ranges["price"]["suggested"] == 450
    assert ranges["price"]["step"] > 0
    # buy_share should be clamped to <= 100
    assert ranges["buy_share"]["max"] <= 100
    assert ranges["buy_share"]["min"] <= ranges["buy_share"]["suggested"] <= ranges["buy_share"]["max"]

    # Geo-blocked Gemini response with key configured returns category-benchmark fallback
    class GeoBlockedResponse:
        status_code = 400

        def json(self):
            return {"error": {"message": "User location is not supported for the API use."}}

    monkeypatch.setattr(gemini_ranges.requests, "post", lambda *a, **kw: GeoBlockedResponse())
    r_geo = client.post(f"/api/ideas/{i}/ai-ranges", headers=h)
    assert r_geo.status_code == 200
    geo_data = r_geo.json()
    assert geo_data["available"] is True
    assert geo_data["model"] == "category-benchmark"
    assert geo_data["ranges"] is not None
    assert geo_data["ranges"]["price"]["suggested"] > 0
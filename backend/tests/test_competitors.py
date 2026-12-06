from app.services.compare import CompetitorItem, OfferItem, compare_competitors
from tests.conftest import signup

DEMO_COMPETITORS = [
    {"name": "Market stalls", "price": 120, "freshness_level": 2, "delivery_level": 1, "local_sourcing": True},
    {"name": "Grocery apps", "price": 200, "freshness_level": 1, "delivery_level": 3, "local_sourcing": False},
    {"name": "Farm vendors", "price": 180, "freshness_level": 2, "delivery_level": 1, "local_sourcing": True},
]
DEMO_OFFER = {"price": 250, "freshness_level": 3, "delivery_level": 2, "local_sourcing": True}


def new_idea(client, h):
    return client.post("/api/ideas", headers=h, json={}).json()["id"]


def test_demo_data_wins_freshness_delivery_local_loses_price():
    res = compare_competitors(
        [CompetitorItem(**c) for c in DEMO_COMPETITORS],
        OfferItem(**DEMO_OFFER),
    )
    by_key = {p.key: p.status for p in res.points}
    assert by_key == {
        "price": "loss",
        "freshness": "win",
        "delivery": "win",
        "local": "win",
    }
    assert res.wins == 3
    assert res.comparable == 4
    assert res.verdict == "Strong edge"
    assert res.flags == []
    assert res.typical_market_price == 180


def test_price_30_percent_below_cheapest_flags_and_changes_verdict():
    res = compare_competitors(
        [CompetitorItem(**c) for c in DEMO_COMPETITORS],
        OfferItem(price=80, freshness_level=3, delivery_level=2, local_sourcing=True),
    )
    codes = {f.code for f in res.flags}
    assert "PRICE_BELOW_CHEAPEST_30" in codes
    assert "WINS_ALL_FOUR" in codes
    assert res.verdict == "Check your claims"


def test_all_local_competitors_gives_equal_not_win():
    comps = [
        CompetitorItem(name="A", price=200, freshness_level=2, delivery_level=1, local_sourcing=True),
        CompetitorItem(name="B", price=220, freshness_level=2, delivery_level=1, local_sourcing=True),
    ]
    res = compare_competitors(comps, OfferItem(price=210, freshness_level=3, delivery_level=2, local_sourcing=True))
    by_key = {p.key: p.status for p in res.points}
    assert by_key["price"] == "equal"
    assert by_key["local"] == "equal"
    assert res.wins == 2
    assert res.verdict == "Even match"


def test_blank_rows_ignored_and_not_enough_data():
    res = compare_competitors(
        [CompetitorItem(), CompetitorItem(name="Shop", price=100)],
        OfferItem(price=120),
    )
    assert res.ignored_blank_rows == 1
    assert res.comparable == 1
    assert res.verdict == "Not enough data"


def test_save_restore_and_compare_endpoints(client):
    h = signup(client)
    i = new_idea(client, h)

    payload = {"competitors": [*DEMO_COMPETITORS, {}], "offer": DEMO_OFFER}
    put_res = client.put(f"/api/ideas/{i}/competitors", headers=h, json=payload)
    assert put_res.status_code == 200
    body = put_res.json()
    assert len(body["competitors"]) == 3  # blank row stripped on save
    assert body["comparison"]["ignored_blank_rows"] == 1
    assert body["comparison"]["verdict"] == "Strong edge"
    assert client.get(f"/api/ideas/{i}", headers=h).json()["current_step"] == 3

    get_res = client.get(f"/api/ideas/{i}/competitors", headers=h).json()
    assert len(get_res["competitors"]) == 3
    assert get_res["offer"]["price"] == 250

    cmp_res = client.post(f"/api/ideas/{i}/compare", headers=h).json()
    assert cmp_res["verdict"] == "Strong edge"
    assert cmp_res["typical_market_price"] == 180


def test_step3_competitor_prices_feed_step2_market_check(client):
    h = signup(client)
    i = new_idea(client, h)

    client.put(
        f"/api/ideas/{i}/competitors",
        headers=h,
        json={
            "competitors": [
                {"name": "C1", "price": 500},
                {"name": "C2", "price": 600},
                {"name": "C3", "price": 700},
            ],
            "offer": {"price": 250},
        },
    )
    assess = client.post(
        f"/api/ideas/{i}/assess",
        headers=h,
        json={
            "price": 250,
            "cost_per_unit": 150,
            "budget": 130000,
            "customers_per_month": 400,
            "buy_share": 20,
            "competition": "few",
            "proof": "talked",
        },
    ).json()
    assert assess["step3_market_price"] == 600
    assert any(f["code"] == "PRICE_FAR_BELOW_MARKET" for f in assess["flags"])
    assert assess["total_score"] < 76


def test_competitors_validation_isolation_and_delete(client):
    h1 = signup(client, "one@example.com")
    h2 = signup(client, "two@example.com")
    i = new_idea(client, h1)

    assert client.put(
        f"/api/ideas/{i}/competitors",
        headers=h1,
        json={"competitors": [{"name": f"C{n}"} for n in range(6)], "offer": {}},
    ).status_code == 422

    assert client.put(
        f"/api/ideas/{i}/competitors",
        headers=h1,
        json={"competitors": [{"website_url": "ftp://bad.example"}], "offer": {}},
    ).status_code == 422

    assert client.get(f"/api/ideas/{i}/competitors", headers=h2).status_code == 404
    assert client.put(f"/api/ideas/{i}/competitors", headers=h2, json={"competitors": [], "offer": {}}).status_code == 404
    assert client.post(f"/api/ideas/{i}/compare", headers=h2).status_code == 404

    assert client.delete(f"/api/ideas/{i}", headers=h1).status_code == 204


def test_competitor_features_crud_and_ai_endpoints(client, monkeypatch):
    import json
    from app import config
    from app.services import gemini_ranges

    h = signup(client)
    other = signup(client, email="other_comp@example.com")
    i = new_idea(client, h)

    # Save competitor with edited features & notes, reload, edit, delete
    save1 = client.put(
        f"/api/ideas/{i}/competitors",
        headers=h,
        json={
            "competitors": [
                {
                    "name": "SpeakAce",
                    "website_url": "https://speakace.example",
                    "price": 499,
                    "freshness_level": 2,
                    "delivery_level": 3,
                    "local_sourcing": False,
                    "features": ["Daily audio room", "AI feedback"],
                    "notes": "Popular mobile app, limited live mentoring",
                }
            ],
            "offer": DEMO_OFFER,
        },
    )
    assert save1.status_code == 200
    loaded = client.get(f"/api/ideas/{i}/competitors", headers=h).json()
    assert loaded["competitors"][0]["features"] == ["Daily audio room", "AI feedback"]
    assert loaded["competitors"][0]["notes"] == "Popular mobile app, limited live mentoring"

    # Other user isolated
    assert client.post(f"/api/ideas/{i}/competitors/ai-discover", headers=other).status_code == 404
    assert client.post(
        f"/api/ideas/{i}/competitors/ai-features",
        headers=other,
        json={"name": "SpeakAce"},
    ).status_code == 404

    # Missing key graceful response
    monkeypatch.delenv("GEMINI_API_KEY", raising=False)
    monkeypatch.setattr(config, "GEMINI_API_KEY", "")
    r_miss = client.post(f"/api/ideas/{i}/competitors/ai-discover", headers=h)
    assert r_miss.status_code == 200
    assert r_miss.json()["available"] is False

    class FakeResp:
        status_code = 200

        def __init__(self, payload):
            self.payload = payload

        def json(self):
            return {"candidates": [{"content": {"parts": [{"text": json.dumps(self.payload)}]}}]}

    def fake_post(url, params=None, json=None, timeout=None):
        prompt = json["contents"][0]["parts"][0]["text"]
        if "Competitor to analyze:" in prompt:
            return FakeResp({
                "name": "SpeakAce",
                "website_url": "https://speakace.example",
                "price": 499,
                "freshness_level": 3,
                "delivery_level": 3,
                "local_sourcing": False,
                "serving_area": "Pan-India online",
                "features": ["Mock HR calls", "Fluency tracker", "Daily club"],
                "notes": "Strong app UX; pricey annual lock-in.",
            })
        return FakeResp({
            "competitors": [
                {
                    "name": "Cambly",
                    "website_url": "https://www.cambly.com",
                    "price": 1999,
                    "freshness_level": 3,
                    "delivery_level": 3,
                    "local_sourcing": False,
                    "serving_area": "Global / India online",
                    "features": ["Native tutors 24/7", "Lesson transcripts"],
                    "notes": "High tutor quality; expensive for students.",
                }
            ]
        })

    monkeypatch.setattr(config, "GEMINI_API_KEY", "test-key")
    monkeypatch.setattr(gemini_ranges.requests, "post", fake_post)

    disc = client.post(f"/api/ideas/{i}/competitors/ai-discover", headers=h, json={"area": "Online"}).json()
    assert disc["available"] is True
    assert disc["competitors"][0]["name"] == "Cambly"
    assert "Native tutors 24/7" in disc["competitors"][0]["features"]

    feat = client.post(
        f"/api/ideas/{i}/competitors/ai-features",
        headers=h,
        json={"name": "SpeakAce"},
    ).json()
    assert feat["available"] is True
    assert "Mock HR calls" in feat["competitors"][0]["features"]


def test_ai_competitor_criteria_endpoint(client, monkeypatch):
    import json
    from app import config
    from app.services import gemini_ranges

    h = signup(client)
    other = signup(client, email="other_crit@example.com")
    i = client.post(
        "/api/ideas",
        headers=h,
        json={"title": "SpeakSkill", "business_type": "Education", "rough_price": 499},
    ).json()["id"]

    assert client.post(f"/api/ideas/{i}/competitors/ai-criteria", headers=other).status_code == 404

    monkeypatch.delenv("GEMINI_API_KEY", raising=False)
    monkeypatch.setattr(config, "GEMINI_API_KEY", "")
    assert client.post(f"/api/ideas/{i}/competitors/ai-criteria", headers=h).json()["available"] is False

    class FakeResp:
        status_code = 200

        def json(self):
            payload = {
                "quality": {
                    "label": "Speaking practice depth",
                    "level_3": "Live clubs + AI feedback",
                    "level_2": "Recorded + quizzes",
                    "level_1": "Static PDFs / videos",
                },
                "speed": {
                    "label": "Session access",
                    "level_3": "Daily on-demand",
                    "level_2": "Fixed weekly slot",
                    "level_1": "Batch waitlist",
                },
                "local": {
                    "label": "Regional language support",
                    "yes_label": "Yes",
                    "no_label": "No",
                },
                "suggested_offer": {
                    "price": 499,
                    "freshness_level": 5,
                    "delivery_level": 3,
                    "local_sourcing": True,
                },
            }
            return {"candidates": [{"content": {"parts": [{"text": json.dumps(payload)}]}}]}

    monkeypatch.setattr(config, "GEMINI_API_KEY", "test-key")
    monkeypatch.setattr(gemini_ranges.requests, "post", lambda *a, **kw: FakeResp())

    res = client.post(f"/api/ideas/{i}/competitors/ai-criteria", headers=h)
    assert res.status_code == 200
    body = res.json()
    assert body["available"] is True
    assert body["quality"]["label"] == "Speaking practice depth"
    assert body["speed"]["label"] == "Session access"
    assert body["local"]["label"] == "Regional language support"
    assert body["suggested_offer"]["freshness_level"] == 3  # clamped cleanly to 1..3
    assert body["suggested_offer"]["price"] == 499


def test_offer_price_range_saves_and_compares(client):
    h = signup(client, "range@example.com")
    i = new_idea(client, h)

    saved = client.put(
        f"/api/ideas/{i}/competitors",
        headers=h,
        json={
            "competitors": [
                {"name": "C1", "price": 499},
                {"name": "C2", "price": 2499},
            ],
            "offer": {"price": 499, "price_max": 1499},
        },
    )
    assert saved.status_code == 200
    body = saved.json()
    assert body["offer"]["price"] == 499
    assert body["offer"]["price_max"] == 1499
    price_pt = next(p for p in body["comparison"]["points"] if p["key"] == "price")
    assert price_pt["own_display"] == "₹499–₹1499"
    assert price_pt["status"] == "equal"

    reloaded = client.get(f"/api/ideas/{i}/competitors", headers=h).json()
    assert reloaded["offer"]["price"] == 499
    assert reloaded["offer"]["price_max"] == 1499

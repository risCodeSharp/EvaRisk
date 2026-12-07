from app import config
from app.services import gemini_ranges
from tests.conftest import signup


class _GeoBlockedResp:
    status_code = 400

    def json(self):
        return {"error": {"message": "User location is not supported for the API use."}}


def test_all_wizard_ai_endpoints_fallback_when_geo_blocked(client, monkeypatch):
    h = signup(client, email="geo_all@example.com")
    i = client.post(
        "/api/ideas",
        headers=h,
        json={
            "title": "SaaS Clinic Desk",
            "business_type": "App or software",
            "city": "Guwahati",
            "rough_price": 999,
        },
    ).json()["id"]

    monkeypatch.setattr(config, "GEMINI_API_KEY", "test-key")
    monkeypatch.setattr(gemini_ranges.requests, "post", lambda *a, **kw: _GeoBlockedResp())

    r_disc = client.post(f"/api/ideas/{i}/competitors/ai-discover", headers=h, json={"area": "Guwahati"})
    assert r_disc.status_code == 200
    assert r_disc.json()["available"] is True
    assert r_disc.json()["model"] == "category-benchmark"
    assert len(r_disc.json()["competitors"]) >= 3

    r_feat = client.post(
        f"/api/ideas/{i}/competitors/ai-features",
        headers=h,
        json={"name": "Practo", "website_url": "https://practo.com"},
    )
    assert r_feat.status_code == 200
    assert r_feat.json()["available"] is True
    assert len(r_feat.json()["competitors"]) == 1

    r_crit = client.post(f"/api/ideas/{i}/competitors/ai-criteria", headers=h)
    assert r_crit.status_code == 200
    assert r_crit.json()["available"] is True
    assert r_crit.json()["suggested_offer"]["price"] > 0

    r_sug = client.post(f"/api/ideas/{i}/standout/ai-suggest", headers=h)
    assert r_sug.status_code == 200
    assert r_sug.json()["available"] is True
    assert len(r_sug.json()["suggestions"]) >= 3

    r_judge = client.post(
        f"/api/ideas/{i}/standout/ai-judge",
        headers=h,
        json={
            "current_score": 68,
            "new_score": 74,
            "uniqueness": 55,
            "items": [{"title": "WhatsApp reminders", "one_time_cost": 4000, "monthly_cost": 800}],
        },
    )
    assert r_judge.status_code == 200
    assert r_judge.json()["ai_available"] is True
    assert r_judge.json()["realism_score"] is not None

    r_price = client.post(f"/api/ideas/{i}/pricing/ai-suggest", headers=h)
    assert r_price.status_code == 200
    assert r_price.json()["available"] is True
    assert len(r_price.json()["offers"]) >= 2

    r_exp = client.post(f"/api/ideas/{i}/expenses/ai-suggest", headers=h)
    assert r_exp.status_code == 200
    assert r_exp.json()["available"] is True
    assert len(r_exp.json()["items"]) >= 3

from datetime import datetime, timezone

from sqlalchemy import select

from app.database import get_db
from app.main import app
from app.models import User
from tests.conftest import signup


def _make_admin(email="admin@example.com"):
    gen = app.dependency_overrides[get_db]()
    db = next(gen)
    try:
        user = db.scalar(select(User).where(User.email == email))
        user.role = "admin"
        db.commit()
    finally:
        try:
            next(gen)
        except StopIteration:
            pass


def test_competitor_website_read_blocked_and_readable(client, monkeypatch):
    h = signup(client)
    i = client.post("/api/ideas", headers=h, json={}).json()["id"]

    # Private/loopback address blocked cleanly
    blocked = client.post(
        f"/api/ideas/{i}/competitors/read",
        headers=h,
        json={"url": "http://127.0.0.1:8000/secret"},
    )
    assert blocked.status_code == 200
    assert blocked.json()["readable"] is False
    assert "not allowed" in blocked.json()["message"].lower()

    # Mocked readable page records a Source and returns prices
    monkeypatch.setattr(
        "app.routers.competitors.read_prices",
        lambda url: {
            "readable": True,
            "message": "",
            "url": url,
            "title": "Local Farm Shop",
            "retrieved_at": datetime.now(timezone.utc),
            "prices": [{"value": 210.0, "label": "Page text: Weekly basket ₹210"}],
        },
    )
    ok = client.post(
        f"/api/ideas/{i}/competitors/read",
        headers=h,
        json={"url": "https://smallfarm.example.com/box"},
    )
    assert ok.status_code == 200
    body = ok.json()
    assert body["readable"] is True
    assert body["source_id"] is not None
    assert body["prices"][0]["value"] == 210.0

    sources = client.get(f"/api/ideas/{i}/sources", headers=h).json()
    assert any(s["url"] == "https://smallfarm.example.com/box" for s in sources)


def test_admin_rules_versioning_and_scoring_uses_active_version(client):
    owner_h = signup(client, "owner@example.com")
    admin_h = signup(client, "admin@example.com")
    _make_admin("admin@example.com")

    # Non-admin blocked
    assert client.get("/api/admin/rules", headers=owner_h).status_code == 403
    assert client.put("/api/admin/rules", headers=owner_h, json={"name": "hack", "parameters": {}}).status_code == 403

    # Admin reads starting-values
    res = client.get("/api/admin/rules", headers=admin_h)
    assert res.status_code == 200
    data = res.json()
    assert data["active"]["name"] == "starting-values"
    assert len(data["history"]) == 1

    # Admin updates flag_penalty_each to 20 -> creates new active version
    upd = client.put(
        "/api/admin/rules",
        headers=admin_h,
        json={"name": "strict-penalty-v2", "parameters": {"potential": {"flag_penalty_each": 20}}},
    )
    assert upd.status_code == 200
    upd_data = upd.json()
    assert upd_data["active"]["name"] == "strict-penalty-v2"
    assert upd_data["active"]["parameters"]["potential"]["flag_penalty_each"] == 20
    assert len(upd_data["history"]) == 2
    assert sum(1 for h in upd_data["history"] if h["is_active"]) == 1

    # New assessment uses active rule version and new penalty
    i = client.post("/api/ideas", headers=owner_h, json={}).json()["id"]
    assess = client.post(
        f"/api/ideas/{i}/assess",
        headers=owner_h,
        json={"price": 250, "cost_per_unit": 150, "budget": 130000, "customers_per_month": 400, "buy_share": 20, "competition": "few", "proof": "talked", "market_price": 600},
    ).json()
    assert assess["rule_version"] == "strict-penalty-v2"
    assert assess["penalty"] == 20
    assert assess["total_score"] == 56  # 76 - 20 instead of 76 - 8 = 68


def test_admin_delete_spam_response(client):
    owner_h = signup(client, "owner2@example.com")
    admin_h = signup(client, "admin2@example.com")
    _make_admin("admin2@example.com")

    i = client.post("/api/ideas", headers=owner_h, json={}).json()["id"]
    created = client.post(f"/api/ideas/{i}/tests", headers=owner_h, json={"title": "Spam test"}).json()
    token = created["share_token"]
    yes_q = created["questions"][0]["id"]

    client.post(
        f"/api/public/tests/{token}",
        headers={"X-Device-Id": "spam-dev"},
        json={"answers": [{"question_id": yes_q, "answer_text": "Yes"}], "consent": True, "email": "spam@bot.test"},
    )
    assert client.get(f"/api/ideas/{i}/tests/results", headers=owner_h).json()["survey_answers"] == 1

    admin_state = client.get("/api/admin/rules", headers=admin_h).json()
    resp_id = admin_state["recent_responses"][0]["id"]
    assert client.delete(f"/api/admin/responses/{resp_id}", headers=admin_h).status_code == 204
    assert client.get(f"/api/ideas/{i}/tests/results", headers=owner_h).json()["survey_answers"] == 0

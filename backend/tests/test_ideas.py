from tests.conftest import signup


def test_register_login_and_duplicate_email(client):
    signup(client)
    assert client.post("/api/auth/register", json={
        "name": "Asha", "email": "a@example.com", "password": "password123"}).status_code == 409
    ok = client.post("/api/auth/login", json={"email": "a@example.com", "password": "password123"})
    assert ok.status_code == 200
    bad = client.post("/api/auth/login", json={"email": "a@example.com", "password": "wrongpass1"})
    assert bad.status_code == 401


def test_short_password_rejected(client):
    r = client.post("/api/auth/register",
                    json={"name": "Asha", "email": "b@example.com", "password": "short"})
    assert r.status_code == 422


def test_save_and_reopen_idea(client):
    h = signup(client)
    created = client.post("/api/ideas", headers=h, json={
        "title": "Veg box", "business_type": "Food and grocery", "city": "Pune"}).json()
    got = client.get(f"/api/ideas/{created['id']}", headers=h).json()
    assert got["title"] == "Veg box" and got["city"] == "Pune"
    assert len(client.get("/api/ideas", headers=h).json()) == 1


def test_draft_save_and_restore(client):
    h = signup(client)
    idea_id = client.post("/api/ideas", headers=h, json={}).json()["id"]
    client.put(f"/api/ideas/{idea_id}/draft", headers=h, json={"snapshot": {"idea_text": "hello"}})
    draft = client.get(f"/api/ideas/{idea_id}/draft", headers=h).json()
    assert draft["snapshot"]["idea_text"] == "hello"


def test_other_user_cannot_read_idea(client):
    h1 = signup(client, "one@example.com")
    h2 = signup(client, "two@example.com")
    idea_id = client.post("/api/ideas", headers=h1, json={"title": "Private"}).json()["id"]
    assert client.get(f"/api/ideas/{idea_id}", headers=h2).status_code == 404


def test_no_token_is_rejected(client):
    assert client.get("/api/ideas").status_code in (401, 403)
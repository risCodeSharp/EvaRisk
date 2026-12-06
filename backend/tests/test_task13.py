from tests.conftest import signup


def test_settings_password_verification_and_reset_flow(client):
    h = signup(client, "user@example.com")

    me = client.get("/api/auth/me", headers=h).json()
    assert me["email_verified"] is False
    assert me["language"] == "en"

    # Update profile (English only)
    upd = client.put("/api/auth/settings", headers=h, json={"name": "Asha Updated", "language": "en"})
    assert upd.status_code == 200
    assert upd.json()["name"] == "Asha Updated"
    assert upd.json()["language"] == "en"
    assert client.put("/api/auth/settings", headers=h, json={"name": "Asha", "language": "hi"}).status_code == 422

    # Email verification
    req_v = client.post("/api/auth/request-verification", headers=h)
    v_token = req_v.json()["dev_token"]
    assert v_token
    assert client.post("/api/auth/verify-email", headers=h, json={"token": v_token}).status_code == 200
    assert client.get("/api/auth/me", headers=h).json()["email_verified"] is True

    # Change password
    assert client.post(
        "/api/auth/change-password",
        headers=h,
        json={"current_password": "wrong", "new_password": "newpassword123"},
    ).status_code == 400
    assert client.post(
        "/api/auth/change-password",
        headers=h,
        json={"current_password": "password123", "new_password": "newpassword123"},
    ).status_code == 200
    assert client.post("/api/auth/login", json={"email": "user@example.com", "password": "newpassword123"}).status_code == 200

    # Forgot & reset password
    fp = client.post("/api/auth/forgot-password", json={"email": "user@example.com"})
    r_token = fp.json()["dev_token"]
    assert r_token
    assert client.post("/api/auth/reset-password", json={"token": r_token, "new_password": "resetpassword123"}).status_code == 200
    assert client.post("/api/auth/login", json={"email": "user@example.com", "password": "resetpassword123"}).status_code == 200


def test_data_export_and_account_deletion(client):
    h = signup(client, "del@example.com")
    client.post("/api/ideas", headers=h, json={"title": "My Export Idea"})

    exp = client.get("/api/auth/export", headers=h)
    assert exp.status_code == 200
    assert exp.json()["user"]["email"] == "del@example.com"
    assert exp.json()["ideas"][0]["title"] == "My Export Idea"

    assert client.request("DELETE", "/api/auth/account", headers=h, json={"password": "wrong"}).status_code == 400
    assert client.request("DELETE", "/api/auth/account", headers=h, json={"password": "password123"}).status_code == 204
    assert client.get("/api/auth/me", headers=h).status_code == 401


def test_public_form_rate_limit(client):
    h = signup(client, "rl@example.com")
    i = client.post("/api/ideas", headers=h, json={}).json()["id"]
    t = client.post(f"/api/ideas/{i}/tests", headers=h, json={"title": "RL test"}).json()
    token = t["share_token"]
    q_id = t["questions"][0]["id"]

    statuses = []
    for n in range(12):
        r = client.post(
            f"/api/public/tests/{token}",
            headers={"X-Device-Id": f"dev-{n}"},
            json={"answers": [{"question_id": q_id, "answer_text": "Yes"}], "consent": True},
        )
        statuses.append(r.status_code)
    assert 429 in statuses

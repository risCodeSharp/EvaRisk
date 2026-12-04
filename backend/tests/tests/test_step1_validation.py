from tests.conftest import signup

GOOD = {
    "title": "Veg box",
    "business_type": "Food and grocery",
    "idea_text": "Deliver fresh vegetables from local farms every week.",
    "who_for": "Working families",
    "problem": "No time to shop for fresh produce",
    "revenue_model": "Weekly subscription",
    "city": "Pune",
    "area_type": "City",
    "reach": "One city or town",
}


def new_idea(client, h):
    return client.post("/api/ideas", headers=h, json={}).json()["id"]


def test_empty_idea_can_still_be_created(client):
    h = signup(client)
    assert client.post("/api/ideas", headers=h, json={}).status_code == 201


def test_full_valid_step1_saves(client):
    h = signup(client)
    i = new_idea(client, h)
    r = client.put(f"/api/ideas/{i}", headers=h, json=GOOD)
    assert r.status_code == 200
    assert r.json()["city"] == "Pune" and "updated_at" in r.json()


def test_idea_text_length_rules(client):
    h = signup(client)
    i = new_idea(client, h)
    assert client.put(f"/api/ideas/{i}", headers=h, json={"idea_text": "too short"}).status_code == 422
    assert client.put(f"/api/ideas/{i}", headers=h, json={"idea_text": "x" * 1001}).status_code == 422
    assert client.put(f"/api/ideas/{i}", headers=h, json={"idea_text": "x" * 15}).status_code == 200


def test_other_minimum_lengths(client):
    h = signup(client)
    i = new_idea(client, h)
    for body in ({"who_for": "ab"}, {"problem": "too short"}, {"city": "P"}):
        assert client.put(f"/api/ideas/{i}", headers=h, json=body).status_code == 422


def test_unknown_business_type_and_choices_rejected(client):
    h = signup(client)
    i = new_idea(client, h)
    assert client.put(f"/api/ideas/{i}", headers=h, json={"business_type": "Spaceships"}).status_code == 422
    assert client.put(f"/api/ideas/{i}", headers=h, json={"area_type": "Moon"}).status_code == 422
    assert client.put(f"/api/ideas/{i}", headers=h, json={"stage": "Just an idea"}).status_code == 200


def test_blank_text_is_stored_as_empty_and_title_survives(client):
    h = signup(client)
    i = new_idea(client, h)
    client.put(f"/api/ideas/{i}", headers=h, json=GOOD)
    r = client.put(f"/api/ideas/{i}", headers=h, json={"city": "   ", "title": ""})
    assert r.status_code == 200
    assert r.json()["city"] is None and r.json()["title"] == "Veg box"


def test_negative_price_rejected(client):
    h = signup(client)
    i = new_idea(client, h)
    assert client.put(f"/api/ideas/{i}", headers=h, json={"rough_price": -5}).status_code == 422
import pytest
from app import config
from tests.conftest import signup


@pytest.fixture(autouse=True)
def upload_dir(tmp_path, monkeypatch):
    monkeypatch.setattr(config, "UPLOAD_DIR", str(tmp_path))


def make_idea(client, h):
    return client.post("/api/ideas", headers=h, json={}).json()["id"]


def up(client, h, i, name="photo.png", data=b"x" * 100):
    return client.post(f"/api/ideas/{i}/files", headers=h, files={"file": (name, data)})


def test_upload_list_and_delete(client):
    h = signup(client)
    i = make_idea(client, h)
    r = up(client, h, i)
    assert r.status_code == 201 and r.json()["file_name"] == "photo.png"
    listed = client.get(f"/api/ideas/{i}/files", headers=h).json()
    assert len(listed) == 1 and listed[0]["size_bytes"] == 100
    assert client.delete(f"/api/ideas/{i}/files/{listed[0]['id']}", headers=h).status_code == 204
    assert client.get(f"/api/ideas/{i}/files", headers=h).json() == []


def test_file_over_5mb_rejected(client):
    h = signup(client)
    i = make_idea(client, h)
    assert up(client, h, i, data=b"x" * (5 * 1024 * 1024 + 1)).status_code == 413
    assert up(client, h, i, data=b"x" * (5 * 1024 * 1024)).status_code == 201


def test_bad_file_type_rejected(client):
    h = signup(client)
    i = make_idea(client, h)
    assert up(client, h, i, name="virus.exe").status_code == 415
    assert up(client, h, i, name="notes").status_code == 415


def test_empty_file_rejected(client):
    h = signup(client)
    i = make_idea(client, h)
    assert up(client, h, i, data=b"").status_code == 400


def test_other_user_cannot_use_files(client):
    h1 = signup(client, "one@example.com")
    h2 = signup(client, "two@example.com")
    i = make_idea(client, h1)
    assert up(client, h2, i).status_code == 404
    assert client.get(f"/api/ideas/{i}/files", headers=h2).status_code == 404


def test_deleting_idea_removes_its_files(client):
    h = signup(client)
    i = make_idea(client, h)
    up(client, h, i)
    assert client.delete(f"/api/ideas/{i}", headers=h).status_code == 204
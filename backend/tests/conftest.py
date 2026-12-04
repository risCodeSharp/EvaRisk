import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.database import Base, get_db
from app.limiter import limiter
from app.main import app
from app import models  # noqa: F401  (registers the tables, does not overwrite `app`)

@pytest.fixture()
def client():
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False},
                           poolclass=StaticPool)
    Base.metadata.create_all(engine)
    Session = sessionmaker(bind=engine)

    def override():
        db = Session()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = override
    limiter._storage.reset()
    yield TestClient(app)
    app.dependency_overrides.clear()


def signup(client, email="a@example.com"):
    r = client.post("/api/auth/register",
                    json={"name": "Asha", "email": email, "password": "password123"})
    return {"Authorization": f"Bearer {r.json()['token']}"}
from fastapi import APIRouter
from fastapi.testclient import TestClient
from app.main import app


def test_workers_origin_gets_cors_even_on_500():
    router = APIRouter()

    @router.get("/api/_test_boom_cors")
    def _boom():
        raise RuntimeError("simulated crash")

    app.include_router(router)
    try:
        client = TestClient(app, raise_server_exceptions=False)
        res = client.get(
            "/api/_test_boom_cors",
            headers={"Origin": "https://evarisk.waify.workers.dev"},
        )
        assert res.status_code == 500
        assert res.json() == {"detail": "Internal server error"}
        assert res.headers.get("access-control-allow-origin") == "https://evarisk.waify.workers.dev"
        assert res.headers.get("access-control-allow-credentials") == "true"

        disallowed = client.get(
            "/api/_test_boom_cors",
            headers={"Origin": "https://evil.example.com"},
        )
        assert disallowed.status_code == 500
        assert "access-control-allow-origin" not in disallowed.headers
    finally:
        app.router.routes = [r for r in app.router.routes if getattr(r, "path", None) != "/api/_test_boom_cors"]

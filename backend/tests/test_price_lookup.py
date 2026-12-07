import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

import pytest

from app import config
from app.routers import prices as prices_router
from app.services.competitor_reader import extract_prices
from tests.conftest import signup

PRODUCT = """<html><head><title>Fresh Veg Box</title>
<script type="application/ld+json">{"@type":"Product","offers":{"@type":"Offer","price":"249.00","priceCurrency":"INR"}}</script>
</head><body><h1>Weekly box</h1><p>Only ₹ 199 for a small box. Large box Rs. 1,299.00. Delivery INR 40.</p>
<p>Price in dollars: $15</p></body></html>"""


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def do_GET(self):
        routes = {
            "/robots.txt": ("text/plain", "User-agent: *\nDisallow: /blocked/\n"),
            "/product": ("text/html", PRODUCT),
            "/blocked/page": ("text/html", PRODUCT),
            "/empty": ("text/html", "<html><body>No money words here.</body></html>"),
            "/data.json": ("application/json", "{}"),
        }
        if self.path in routes:
            ctype, body = routes[self.path]
            self.send_response(200)
            self.send_header("Content-Type", ctype)
            self.end_headers()
            self.wfile.write(body.encode())
        else:
            self.send_response(404)
            self.end_headers()


@pytest.fixture(scope="module")
def site():
    server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    yield f"http://127.0.0.1:{server.server_port}"
    server.shutdown()


@pytest.fixture(autouse=True)
def reset_limit():
    prices_router._recent.clear()


def lookup(client, h, idea, url):
    return client.post(f"/api/ideas/{idea}/price-lookup", headers=h, json={"url": url})


def make_idea(client, h):
    return client.post("/api/ideas", headers=h, json={}).json()["id"]


def test_extractor_finds_structured_and_text_prices_only_in_rupees():
    title, found = extract_prices(PRODUCT)
    values = [v for v, _ in found]
    assert title == "Fresh Veg Box"
    assert values[0] == 249.0                      # product data comes first
    assert 199.0 in values and 1299.0 in values and 40.0 in values
    assert 15.0 not in values                      # dollars are ignored


def test_reads_a_public_page(client, site, monkeypatch):
    monkeypatch.setattr(config, "ALLOW_PRIVATE_URLS", True)
    h = signup(client)
    r = lookup(client, h, make_idea(client, h), f"{site}/product").json()
    assert r["readable"] is True and r["title"] == "Fresh Veg Box"
    assert r["retrieved_at"] is not None
    assert [p["value"] for p in r["prices"]][:2] == [249.0, 199.0]


def test_robots_txt_is_respected(client, site, monkeypatch):
    monkeypatch.setattr(config, "ALLOW_PRIVATE_URLS", True)
    h = signup(client)
    r = lookup(client, h, make_idea(client, h), f"{site}/blocked/page").json()
    assert r["readable"] is False and "does not allow" in r["message"] and r["prices"] == []


def test_page_without_prices_says_so(client, site, monkeypatch):
    monkeypatch.setattr(config, "ALLOW_PRIVATE_URLS", True)
    h = signup(client)
    r = lookup(client, h, make_idea(client, h), f"{site}/empty").json()
    assert r["readable"] is False and "No rupee prices" in r["message"]


def test_missing_page_and_non_html(client, site, monkeypatch):
    monkeypatch.setattr(config, "ALLOW_PRIVATE_URLS", True)
    h = signup(client)
    i = make_idea(client, h)
    assert "error 404" in lookup(client, h, i, f"{site}/nope").json()["message"]
    assert "not a normal web page" in lookup(client, h, i, f"{site}/data.json").json()["message"]


def test_private_addresses_are_blocked_by_default(client, site):
    h = signup(client)
    i = make_idea(client, h)
    r = lookup(client, h, i, f"{site}/product").json()
    assert r["readable"] is False and "not allowed" in r["message"]
    r = lookup(client, h, i, "http://localhost:8000/api/health").json()
    assert r["readable"] is False and "not allowed" in r["message"]


def test_bad_addresses(client):
    h = signup(client)
    i = make_idea(client, h)
    assert "http://" in lookup(client, h, i, "ftp://example.com/x").json()["message"]
    assert lookup(client, h, i, "abc").status_code == 422  # too short


def test_other_user_cannot_use_my_idea(client):
    h1 = signup(client, "one@example.com")
    h2 = signup(client, "two@example.com")
    i = make_idea(client, h1)
    assert lookup(client, h2, i, "http://example.com").status_code == 404


def test_lookup_limit(client, monkeypatch):
    monkeypatch.setattr(prices_router, "LOOKUPS_PER_HOUR", 2)
    h = signup(client)
    i = make_idea(client, h)
    assert lookup(client, h, i, "ftp://x.test/a").status_code == 200
    assert lookup(client, h, i, "ftp://x.test/a").status_code == 200
    assert lookup(client, h, i, "ftp://x.test/a").status_code == 429


def test_ai_market_prices_endpoint(client, monkeypatch):
    import json
    from app.services import gemini_ranges

    h = signup(client)
    other = signup(client, email="other_mp@example.com")
    i = client.post(
        "/api/ideas",
        headers=h,
        json={"title": "Weekly veggie box", "city": "Pune", "state": "Maharashtra"},
    ).json()["id"]

    assert client.post(f"/api/ideas/{i}/ai-market-prices", headers=other).status_code == 404

    monkeypatch.delenv("GEMINI_API_KEY", raising=False)
    monkeypatch.setattr(config, "GEMINI_API_KEY", "")
    r_missing = client.post(f"/api/ideas/{i}/ai-market-prices", headers=h)
    assert r_missing.status_code == 200
    assert r_missing.json()["available"] is False
    assert r_missing.json()["items"] == []

    captured = {}

    class FakeResponse:
        status_code = 200

        def json(self):
            payload = {
                "summary": "Mix of Pune local mandi vendors and online D2C boxes.",
                "typical_price": 260,
                "items": [
                    {
                        "name": "KisanKonnect",
                        "price": 299,
                        "unit": "weekly box",
                        "channel": "Online App",
                        "location": "Online (Pune & Mumbai)",
                        "serving_area": "Baner, Kothrud, Wakad & Pune citywide",
                        "website": "https://www.kisankonnect.in",
                    },
                    {
                        "name": "Local Mandi Basket",
                        "price": 200,
                        "unit": "weekly box",
                        "channel": "Local store",
                        "location": "Kothrud, Pune",
                        "serving_area": "Kothrud & Karve Nagar neighborhood",
                        "website": "javascript:alert(1)",
                    },
                    {
                        "name": "FarmFresh Direct",
                        "price": 250,
                        "unit": "weekly box",
                        "channel": "Local & Online",
                        "location": "Baner, Pune",
                        "serving_area": "Pune West & PCMC",
                    },
                    {
                        "name": "Invalid Zero",
                        "price": 0,
                        "unit": "box",
                        "channel": "Online",
                        "location": "India",
                        "serving_area": "All",
                    },
                ],
            }
            return {"candidates": [{"content": {"parts": [{"text": json.dumps(payload)}]}}]}

    def fake_post(url, params=None, json=None, timeout=None):
        captured["prompt"] = json["contents"][0]["parts"][0]["text"]
        return FakeResponse()

    monkeypatch.setattr(config, "GEMINI_API_KEY", "test-key")
    monkeypatch.setattr(gemini_ranges.requests, "post", fake_post)

    r_ok = client.post(f"/api/ideas/{i}/ai-market-prices", headers=h, json={"area": "Kothrud, Pune"})
    assert r_ok.status_code == 200
    body = r_ok.json()
    assert "Kothrud, Pune" in captured["prompt"]
    assert body["available"] is True
    assert len(body["items"]) == 3
    assert body["items"][0]["channel"] == "Online"
    assert body["items"][0]["website"] == "https://www.kisankonnect.in"
    assert body["items"][1]["channel"] == "Local"
    assert body["items"][1]["website"] == ""
    assert body["items"][2]["channel"] == "Local & Online"
    assert body["typical_price"] == 250.0


def test_ai_market_prices_geo_blocked_fallback(client, monkeypatch):
    from app.services import gemini_ranges

    h = signup(client, email="geo_mp@example.com")
    i = client.post(
        "/api/ideas",
        headers=h,
        json={"title": "Guwahati Kitchen", "business_type": "Food and grocery", "city": "Guwahati", "rough_price": 200},
    ).json()["id"]

    class GeoBlockedResp:
        status_code = 400

        def json(self):
            return {"error": {"message": "User location is not supported for the API use."}}

    monkeypatch.setattr(config, "GEMINI_API_KEY", "test-key")
    monkeypatch.setattr(gemini_ranges.requests, "post", lambda *a, **kw: GeoBlockedResp())

    r = client.post(f"/api/ideas/{i}/ai-market-prices", headers=h, json={"area": "Guwhati"})
    assert r.status_code == 200
    body = r.json()
    assert body["available"] is True
    assert body["model"] == "category-benchmark"
    assert body["typical_price"] and body["typical_price"] > 0
    assert len(body["items"]) >= 3
    assert any("Guwhati" in item["location"] or "Guwhati" in item["serving_area"] for item in body["items"])
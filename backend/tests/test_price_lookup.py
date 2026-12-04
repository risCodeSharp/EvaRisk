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
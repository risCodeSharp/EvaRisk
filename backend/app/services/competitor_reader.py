"""Reads ONE public web page and lists the rupee prices on it (requirements sections 8 and 11).

Rules: public pages only, robots.txt is checked, slow and short time limit, never logs in,
never guesses. Addresses on private networks are blocked so the server cannot be used to
reach internal services. The owner always chooses which found prices to use.
"""
import ipaddress
import json
import re
import socket
from datetime import datetime, timezone
from urllib.parse import urljoin, urlparse
from urllib.robotparser import RobotFileParser

import requests
from bs4 import BeautifulSoup

from app import config

USER_AGENT = "IdeaEvaluatorBot/1.0 (student project; reads public pages only)"
TIMEOUT = 8
MAX_BYTES = 1_500_000
MAX_REDIRECTS = 3
MAX_RESULTS = 8
MIN_PRICE, MAX_PRICE = 1, 10_000_000

PRICE_RE = re.compile(r"(?:₹|\brs\.?|\binr)\s*([0-9][0-9,]*(?:\.[0-9]{1,2})?)", re.IGNORECASE)


class ReadError(Exception):
    """A problem that can be shown to the owner as is."""


def _check_url(url: str):
    parts = urlparse(url)
    if parts.scheme not in ("http", "https") or not parts.hostname:
        raise ReadError("Enter a full web address that starts with http:// or https://")
    if config.ALLOW_PRIVATE_URLS:
        return
    port = parts.port or (443 if parts.scheme == "https" else 80)
    try:
        infos = socket.getaddrinfo(parts.hostname, port, proto=socket.IPPROTO_TCP)
    except socket.gaierror:
        raise ReadError("That web address could not be found.")
    for info in infos:
        ip = ipaddress.ip_address(info[4][0])
        if (ip.is_private or ip.is_loopback or ip.is_link_local or ip.is_reserved
                or ip.is_multicast or ip.is_unspecified):
            raise ReadError("That web address is not allowed.")


def _get(url: str):
    """GET with a time limit, a size limit and checked redirects. Returns (status, text, content_type)."""
    for _ in range(MAX_REDIRECTS + 1):
        _check_url(url)
        resp = requests.get(url, headers={"User-Agent": USER_AGENT}, timeout=TIMEOUT,
                            stream=True, allow_redirects=False)
        if resp.status_code in (301, 302, 303, 307, 308) and resp.headers.get("Location"):
            url = urljoin(url, resp.headers["Location"])
            resp.close()
            continue
        data = b""
        for chunk in resp.iter_content(16384):
            data += chunk
            if len(data) > MAX_BYTES:
                break
        resp.close()
        ctype = resp.headers.get("Content-Type", "")
        return resp.status_code, _decode(data[:MAX_BYTES], ctype), ctype
    raise ReadError("That page sends you around too many times.")


def _decode(data: bytes, content_type: str) -> str:
    """Use the charset the server states; otherwise try UTF-8 (needed for the rupee sign)."""
    m = re.search(r"charset=([\w-]+)", content_type or "", re.IGNORECASE)
    if m:
        try:
            return data.decode(m.group(1), errors="replace")
        except LookupError:
            pass
    try:
        return data.decode("utf-8")
    except UnicodeDecodeError:
        return data.decode("latin-1", errors="replace")


def _robots_allow(url: str) -> bool:
    parts = urlparse(url)
    robots_url = f"{parts.scheme}://{parts.netloc}/robots.txt"
    try:
        status, text, _ = _get(robots_url)
    except ReadError:
        raise
    except requests.RequestException:
        return False  # cannot check, so do not read
    if status >= 500 or status == 429:
        return False
    if status >= 400:
        return True  # no robots.txt means no limits
    rp = RobotFileParser()
    rp.parse(text.splitlines())
    return rp.can_fetch(USER_AGENT, url)


def _amount(value):
    try:
        n = float(str(value).replace(",", "").strip())
    except (TypeError, ValueError):
        return None
    return n if MIN_PRICE <= n <= MAX_PRICE else None


def _walk(node, out):
    """Collect schema.org prices from JSON-LD (INR or no currency given)."""
    if isinstance(node, list):
        for x in node:
            _walk(x, out)
    elif isinstance(node, dict):
        currency = str(node.get("priceCurrency", "INR")).upper()
        if currency == "INR":
            for key in ("price", "lowPrice"):
                if key in node and (v := _amount(node[key])) is not None:
                    out.append(v)
        for v in node.values():
            if isinstance(v, (dict, list)):
                _walk(v, out)


def extract_prices(html: str):
    """Return (title, [(value, label)]). Structured product data first, then page text."""
    soup = BeautifulSoup(html, "html.parser")
    title = (soup.title.string or "").strip()[:150] if soup.title and soup.title.string else ""
    found, seen = [], set()

    def add(v, label):
        if v is not None and v not in seen and len(found) < MAX_RESULTS:
            seen.add(v)
            found.append((v, label))

    structured = []
    for tag in soup.find_all("script", type="application/ld+json"):
        try:
            _walk(json.loads(tag.string or ""), structured)
        except (ValueError, TypeError):
            pass
    for meta in soup.find_all("meta"):
        prop = meta.get("property") or meta.get("itemprop") or meta.get("name") or ""
        if prop in ("product:price:amount", "og:price:amount", "price"):
            if (v := _amount(meta.get("content"))) is not None:
                structured.append(v)
    for el in soup.find_all(attrs={"itemprop": "price"}):
        v = _amount(el.get("content") or el.get_text())
        if v is not None:
            structured.append(v)
    for v in structured:
        add(v, "Product data on the page")

    for tag in soup(["script", "style", "noscript"]):
        tag.decompose()
    text = soup.get_text(" ", strip=True)
    for m in PRICE_RE.finditer(text):
        context = text[max(0, m.start() - 45): m.end() + 15].strip()
        add(_amount(m.group(1)), f"Page text: ...{context}...")
    return title, found


def read_prices(url: str) -> dict:
    """Never raises for problems the owner can understand. Returns a plain dict."""
    url = url.strip()
    result = {"readable": False, "message": "", "url": url, "title": "",
              "retrieved_at": None, "prices": []}
    try:
        _check_url(url)
        if not _robots_allow(url):
            result["message"] = "This site does not allow automatic reading. Please type the price yourself."
            return result
        status, text, ctype = _get(url)
        if status >= 400:
            result["message"] = f"The page could not be opened (error {status}). Check the address or type the price yourself."
            return result
        if "html" not in ctype.lower() and "xml" not in ctype.lower():
            result["message"] = "That address is not a normal web page."
            return result
    except ReadError as e:
        result["message"] = str(e)
        return result
    except requests.RequestException:
        result["message"] = "The page could not be opened. Check the address or type the price yourself."
        return result

    title, found = extract_prices(text)
    result.update(title=title, retrieved_at=datetime.now(timezone.utc),
                  prices=[{"value": v, "label": label} for v, label in found])
    if not found:
        result["message"] = "No rupee prices were found on that page. Try another page or type the price yourself."
        return result
    result["readable"] = True
    return result
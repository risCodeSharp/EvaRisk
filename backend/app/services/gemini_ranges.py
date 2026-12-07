"""Gemini-powered advisory input ranges for Step 2 Potential (never alters scores)."""
import json
import os
from typing import Any

import requests

from app import config
from app.models.idea import Idea
from app.services.pricing_models import KNOWN_KINDS, MODEL_GUIDE, build_model_instructions, clamp_response

RANGE_FIELDS = ("price", "cost_per_unit", "budget", "customers_per_month", "buy_share")

_RANGE_ITEM_SCHEMA = {
    "type": "OBJECT",
    "properties": {
        "min": {"type": "NUMBER"},
        "max": {"type": "NUMBER"},
        "suggested": {"type": "NUMBER"},
        "reason": {"type": "STRING"},
    },
    "required": ["min", "max", "suggested", "reason"],
}

_RESPONSE_SCHEMA = {
    "type": "OBJECT",
    "properties": {
        "price": _RANGE_ITEM_SCHEMA,
        "cost_per_unit": _RANGE_ITEM_SCHEMA,
        "budget": _RANGE_ITEM_SCHEMA,
        "customers_per_month": _RANGE_ITEM_SCHEMA,
        "buy_share": _RANGE_ITEM_SCHEMA,
        "summary_note": {"type": "STRING"},
    },
    "required": [*RANGE_FIELDS, "summary_note"],
}


_MARKET_PRICE_ITEM_SCHEMA = {
    "type": "OBJECT",
    "properties": {
        "name": {"type": "STRING"},
        "price": {"type": "NUMBER"},
        "unit": {"type": "STRING"},
        "channel": {"type": "STRING"},
        "location": {"type": "STRING"},
        "serving_area": {"type": "STRING"},
        "website": {"type": "STRING"},
    },
    "required": ["name", "price", "unit", "channel", "location", "serving_area", "website"],
}

_MARKET_PRICE_SCHEMA = {
    "type": "OBJECT",
    "properties": {
        "summary": {"type": "STRING"},
        "typical_price": {"type": "NUMBER"},
        "items": {"type": "ARRAY", "items": _MARKET_PRICE_ITEM_SCHEMA},
    },
    "required": ["summary", "typical_price", "items"],
}


_COMPETITOR_ITEM_SCHEMA = {
    "type": "OBJECT",
    "properties": {
        "name": {"type": "STRING"},
        "website_url": {"type": "STRING"},
        "price": {"type": "NUMBER"},
        "freshness_level": {"type": "INTEGER"},
        "delivery_level": {"type": "INTEGER"},
        "local_sourcing": {"type": "BOOLEAN"},
        "serving_area": {"type": "STRING"},
        "features": {"type": "ARRAY", "items": {"type": "STRING"}},
        "notes": {"type": "STRING"},
    },
    "required": [
        "name",
        "website_url",
        "price",
        "freshness_level",
        "delivery_level",
        "local_sourcing",
        "serving_area",
        "features",
        "notes",
    ],
}

_COMPETITOR_DISCOVER_SCHEMA = {
    "type": "OBJECT",
    "properties": {
        "competitors": {"type": "ARRAY", "items": _COMPETITOR_ITEM_SCHEMA},
    },
    "required": ["competitors"],
}

_CRITERION_DIM_SCHEMA = {
    "type": "OBJECT",
    "properties": {
        "label": {"type": "STRING"},
        "level_3": {"type": "STRING"},
        "level_2": {"type": "STRING"},
        "level_1": {"type": "STRING"},
    },
    "required": ["label", "level_3", "level_2", "level_1"],
}

_COMPETITOR_CRITERIA_SCHEMA = {
    "type": "OBJECT",
    "properties": {
        "quality": _CRITERION_DIM_SCHEMA,
        "speed": _CRITERION_DIM_SCHEMA,
        "local": {
            "type": "OBJECT",
            "properties": {
                "label": {"type": "STRING"},
                "yes_label": {"type": "STRING"},
                "no_label": {"type": "STRING"},
            },
            "required": ["label", "yes_label", "no_label"],
        },
        "suggested_offer": {
            "type": "OBJECT",
            "properties": {
                "price": {"type": "NUMBER"},
                "freshness_level": {"type": "INTEGER"},
                "delivery_level": {"type": "INTEGER"},
                "local_sourcing": {"type": "BOOLEAN"},
            },
            "required": ["price", "freshness_level", "delivery_level", "local_sourcing"],
        },
    },
    "required": ["quality", "speed", "local", "suggested_offer"],
}


def _idea_context_lines(idea: Idea) -> str:
    return (
        f"Title: {idea.title or 'Business idea'}\n"
        f"Business type: {idea.business_type or 'General'}\n"
        f"Idea: {idea.idea_text or 'Not specified'}\n"
        f"Target customer: {idea.who_for or 'Not specified'}\n"
        f"Problem: {idea.problem or 'Not specified'}\n"
        f"Revenue model: {idea.revenue_model or 'Not specified'}\n"
        f"Product description: {idea.product_description or 'Not specified'}\n"
        f"Rough price hint: {idea.rough_price if idea.rough_price is not None else 'Not set'}\n"
        f"Location: {idea.city or 'India'}, {idea.state or ''} ({idea.area_type or 'City'}, reach: {idea.reach or 'One city'})\n"
        f"Owner budget band: {idea.budget_band or 'Not specified'}\n"
        f"Stage: {idea.stage or 'Just an idea'}\n"
    )


def _build_prompt(idea: Idea) -> str:
    return (
        "You are helping an early-stage Indian entrepreneur estimate realistic Step 2 numeric ranges "
        "for their business idea. Suggest realistic min, max, and recommended (suggested) numbers in "
        "Indian Rupees (INR) and percentages based on the idea context below. Keep reasons concise (under 14 words).\n\n"
        f"{_idea_context_lines(idea)}\n"
        "Rules:\n"
        "- price and cost_per_unit are in INR per unit (cost_per_unit should normally be lower than price).\n"
        "- budget is total starting money in INR.\n"
        "- customers_per_month is realistic monthly paying customers.\n"
        "- buy_share is expected conversion percentage between 1 and 60 (realistic early-stage conversion).\n"
        "- Always set min < suggested < max."
    )


def _build_market_price_prompt(idea: Idea, area: str = "") -> str:
    focus = area.strip() or f"{idea.city or 'India'}, {idea.state or ''} ({idea.reach or 'Local & Online'})".strip(", ")
    return (
        "You are helping an Indian founder benchmark typical market prices for a comparable offering.\n"
        "Provide 5 to 6 realistic competitor or market benchmark offerings matching the product/service unit below, "
        "explicitly covering BOTH local/offline players AND online platforms/brands where applicable.\n\n"
        f"{_idea_context_lines(idea)}"
        f"Requested area or channel focus: {focus}\n\n"
        "Rules:\n"
        "- Return prices in INR matching the unit in the idea (e.g. per box, per order, per month).\n"
        "- Set channel strictly to 'Local', 'Online', or 'Local & Online'.\n"
        "- Set location to the neighborhood/city (e.g. 'Kothrud, Pune') or online platform/type (e.g. 'Online App / D2C').\n"
        "- Set serving_area clearly to what geographic neighborhoods, cities, or delivery radius they serve.\n"
        "- Set website to the official https:// URL for well-known online brands/platforms (e.g. https://blinkit.com), or empty string '' for local neighborhood vendors without a verified website.\n"
        "- Include real well-known market benchmarks or realistic neighborhood equivalents accurately labeled, and keep summary concise."
    )


def _sanitize_range(field: str, raw: dict[str, Any]) -> dict[str, Any]:
    lo = float(raw.get("min", 0))
    hi = float(raw.get("max", lo + 10))
    sug = float(raw.get("suggested", (lo + hi) / 2))
    reason = str(raw.get("reason", "")).strip()[:200]

    lo = max(0.0, lo)
    if field == "buy_share":
        lo = min(lo, 95.0)
        hi = min(100.0, max(lo + 1.0, hi))
    else:
        if hi <= lo:
            hi = lo + max(10.0, round(lo * 0.5))

    sug = max(lo, min(hi, sug))

    if field == "budget":
        step = 5000
    elif field == "customers_per_month":
        step = 10
    elif field == "buy_share":
        step = 1
    else:
        span = hi - lo
        step = 10 if span >= 200 else 5 if span >= 50 else 1

    return {
        "min": round(lo),
        "max": round(hi),
        "suggested": round(sug),
        "step": step,
        "reason": reason or "Suggested from your idea details.",
    }


FALLBACK_MODELS = (
    "gemini-flash-lite-latest",
    "gemini-3.1-flash-lite",
    "gemini-flash-latest",
    "gemini-3.5-flash-lite",
)


def _candidate_models(primary: str) -> list[str]:
    seen = set()
    ordered = []
    for m in (primary, *FALLBACK_MODELS):
        if m and m not in seen:
            seen.add(m)
            ordered.append(m)
    return ordered


def _should_try_next(status_code: int, detail: str) -> bool:
    low = (detail or "").lower()
    if status_code in (404, 429, 500, 503):
        return True
    return any(p in low for p in ("high demand", "no longer available", "not found", "overloaded"))


def _call_gemini_json(prompt: str, schema: dict[str, Any], *, missing_key_msg: str) -> dict[str, Any]:
    """Invoke Gemini structured JSON endpoint with automatic model fallback."""
    api_key = (os.getenv("GEMINI_API_KEY") or config.GEMINI_API_KEY or "").strip()
    primary_model = (os.getenv("GEMINI_MODEL") or config.GEMINI_MODEL or "gemini-flash-lite-latest").strip()

    if not api_key:
        return {"ok": False, "geo_blocked": False, "model": primary_model, "message": missing_key_msg, "parsed": None}

    payload = {
        "contents": [{"parts": [{"text": prompt}]}],
        "generationConfig": {
            "temperature": 0.2,
            "responseMimeType": "application/json",
            "responseSchema": schema,
        },
    }

    last_model = primary_model
    last_err = "Gemini API returned an error."
    geo_blocked = False

    for model in _candidate_models(primary_model):
        last_model = model
        url = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"
        try:
            resp = requests.post(url, params={"key": api_key}, json=payload, timeout=20)
            if resp.status_code >= 400:
                detail = ""
                try:
                    detail = resp.json().get("error", {}).get("message") or ""
                except ValueError:
                    pass
                low_detail = detail.lower()
                if "location is not supported" in low_detail or "not available in your country" in low_detail:
                    geo_blocked = True
                last_err = f"Gemini API error: {detail}" if detail else "Gemini API returned an error."
                if _should_try_next(resp.status_code, detail):
                    continue
                return {"ok": False, "geo_blocked": geo_blocked, "model": model, "message": last_err, "parsed": None}

            data = resp.json()
            text = data["candidates"][0]["content"]["parts"][0]["text"]
            parsed = json.loads(text)
            return {"ok": True, "geo_blocked": False, "model": model, "message": "", "parsed": parsed}
        except (requests.RequestException, KeyError, IndexError, ValueError, TypeError) as exc:
            last_err = f"Could not reach Gemini API ({type(exc).__name__})."

    return {"ok": False, "geo_blocked": geo_blocked, "model": last_model, "message": last_err, "parsed": None}


_DEFAULT_CATEGORY_PRICES = {
    "food and grocery": 180.0,
    "services": 800.0,
    "retail and shops": 450.0,
    "education": 1200.0,
    "app or software": 799.0,
    "health and wellness": 600.0,
    "travel and tourism": 2500.0,
    "fashion and clothing": 1200.0,
}

_GEO_BENCHMARK_MODEL = "category-benchmark"


def _round_price(val: float) -> float:
    return round(val) if val >= 10 else round(val, 2)


def _category_base_price(idea: Idea) -> float:
    if idea.rough_price and idea.rough_price > 0:
        return float(idea.rough_price)
    bt = (idea.business_type or "").strip().lower()
    return float(_DEFAULT_CATEGORY_PRICES.get(bt, 500.0))


def _infer_unit_label(idea: Idea) -> str:
    rm = (idea.revenue_model or "").strip().lower()
    if "monthly" in rm or "subscription" in rm or "retainer" in rm or "membership" in rm:
        return "per month"
    if "weekly" in rm:
        return "per week"
    if "hourly" in rm:
        return "per hour"
    if "session" in rm:
        return "per session"
    if "course" in rm:
        return "per course"
    if "project" in rm or "job" in rm:
        return "per project"
    if "order" in rm or "transaction" in rm:
        return "per order"
    return "per unit"


def _geo_focus(idea: Idea, area: str = "") -> str:
    clean = area.strip()
    if clean:
        return clean
    if (idea.reach or "").strip().lower() == "online anywhere":
        return "Online / Pan-India"
    return ", ".join(p for p in ((idea.city or "").strip(), (idea.state or "").strip()) if p) or "India"


def _budget_band_midpoint(band: str | None, is_digital: bool) -> int:
    b = (band or "").lower()
    if "under 50" in b:
        return 35_000
    if "50,000 to 5" in b:
        return 150_000
    if "5 to 25" in b:
        return 800_000
    if "above 25" in b:
        return 2_500_000
    return 60_000 if is_digital else 150_000


def _fallback_potential_ranges(idea: Idea) -> dict[str, Any]:
    from app.services.scoring import is_lean_digital_idea

    bt = (idea.business_type or "").strip().lower()
    is_digital = is_lean_digital_idea(idea.business_type, idea.reach, idea.revenue_model)
    base_price = _category_base_price(idea)
    p_min = max(10, round(base_price * 0.5))
    p_max = max(p_min + 50, round(base_price * 2.2))
    cost_ratio = 0.25 if is_digital else (0.35 if bt == "services" else 0.55)
    c_sug = max(5, round(base_price * cost_ratio))
    b_sug = _budget_band_midpoint(idea.budget_band, is_digital)
    b_min = max(10_000, round(b_sug * 0.35))
    b_max = max(b_min + 50_000, round(b_sug * 2.5))
    cust_sug = 120 if is_digital else 350
    raw = {
        "price": {"min": p_min, "max": p_max, "suggested": round(base_price), "reason": "Calibrated from your Step 1 price and category benchmark."},
        "cost_per_unit": {"min": max(1, round(c_sug * 0.4)), "max": max(10, round(base_price * 0.85)), "suggested": c_sug, "reason": "Typical variable cost share for this business type."},
        "budget": {"min": b_min, "max": b_max, "suggested": b_sug, "reason": "Aligned with your Step 1 budget band and launch scale."},
        "customers_per_month": {"min": 20, "max": 1500, "suggested": cust_sug, "reason": "Typical early-stage monthly customer volume."},
        "buy_share": {"min": 5, "max": 60, "suggested": 20, "reason": "Conservative early-adopter conversion range."},
    }
    return {f: _sanitize_range(f, raw[f]) for f in RANGE_FIELDS}


def suggest_potential_ranges(idea: Idea) -> dict[str, Any]:
    """Call Gemini API to suggest min/max/recommended Step 2 slider ranges."""
    res = _call_gemini_json(
        _build_prompt(idea),
        _RESPONSE_SCHEMA,
        missing_key_msg=(
            "GEMINI_API_KEY is not set in backend/.env. Add GEMINI_API_KEY=your_key and restart "
            "uvicorn to load Gemini AI slider ranges, or fill the numbers manually below."
        ),
    )
    if not res["ok"]:
        if res.get("geo_blocked"):
            return {
                "available": True,
                "model": "category-benchmark",
                "message": "Live Gemini AI is blocked in this server region; showing category-calibrated benchmark ranges instead.",
                "summary_note": "Category benchmark fallback (switch Render region to Oregon/Ohio for live Gemini AI).",
                "ranges": _fallback_potential_ranges(idea),
            }
        return {"available": False, "model": res["model"], "message": res["message"], "summary_note": "", "ranges": None}

    parsed = res["parsed"]
    ranges = {f: _sanitize_range(f, parsed[f]) for f in RANGE_FIELDS}
    model = res["model"]
    return {
        "available": True,
        "model": model,
        "message": f"Suggested ranges loaded from Gemini ({model}). Advisory only — your score still comes from written rules.",
        "summary_note": str(parsed.get("summary_note", "")).strip()[:300],
        "ranges": ranges,
    }


def _clean_channel(raw: str) -> str:
    low = (raw or "").strip().lower()
    has_online = "online" in low or "app" in low or "web" in low or "d2c" in low
    has_local = "local" in low or "offline" in low or "store" in low or "mandi" in low
    if has_online and has_local:
        return "Local & Online"
    if has_online:
        return "Online"
    return "Local"


def _clean_website(raw: str) -> str:
    url = (raw or "").strip()[:300]
    if not url:
        return ""
    if not url.startswith(("https://", "http://")):
        return ""
    host = url.split("://", 1)[1].split("/", 1)[0].split(":", 1)[0].lower()
    if not host or "." not in host or host in ("localhost", "127.0.0.1"):
        return ""
    return url


def _fallback_market_prices(idea: Idea, area: str = "") -> dict[str, Any]:
    focus = _geo_focus(idea, area)
    base = _category_base_price(idea)
    unit = _infer_unit_label(idea)
    bt = (idea.business_type or "Business").strip()
    tiers = [
        (f"Local Value {bt} Provider", 0.80, "Local", focus, f"{focus} & nearby areas"),
        (f"{focus} Neighborhood Specialist", 1.00, "Local & Online", focus, f"{focus} citywide"),
        (f"Regional Online {bt} Brand", 1.20, "Online", "Online / India", "Pan-India & metro delivery"),
        (f"Premium Direct {bt} Platform", 1.40, "Local & Online", f"{focus} & Online", f"{focus} + major cities"),
    ]
    items = [
        {
            "name": name,
            "price": _round_price(max(1.0, base * mult)),
            "unit": unit,
            "channel": channel,
            "location": loc,
            "serving_area": srv,
            "website": "",
        }
        for name, mult, channel, loc, srv in tiers
    ]
    typical = _round_price((items[1]["price"] + items[2]["price"]) / 2)
    return {
        "available": True,
        "model": _GEO_BENCHMARK_MODEL,
        "message": (
            f"Live Gemini AI is unavailable in this server region; showing category-calibrated "
            f"local and online price benchmarks around {focus}."
        ),
        "summary": (
            f"Estimated {bt.lower()} benchmarks ({unit}) for {focus} spanning value local sellers "
            "to online direct-to-consumer options."
        ),
        "typical_price": typical,
        "items": items,
    }


def suggest_market_prices(idea: Idea, area: str = "") -> dict[str, Any]:
    """Use Gemini AI to find comparable competitor pricing with location/online channel and serving area."""
    res = _call_gemini_json(
        _build_market_price_prompt(idea, area),
        _MARKET_PRICE_SCHEMA,
        missing_key_msg=(
            "GEMINI_API_KEY is not set in backend/.env. Add GEMINI_API_KEY=your_key to look up market "
            "prices with AI, or type/read a page manually."
        ),
    )
    if not res["ok"]:
        if res.get("geo_blocked"):
            return _fallback_market_prices(idea, area)
        return {
            "available": False,
            "model": res["model"],
            "message": res["message"],
            "summary": "",
            "typical_price": None,
            "items": [],
        }

    parsed = res["parsed"]
    items = []
    for raw in (parsed.get("items") or [])[:8]:
        try:
            price = float(raw.get("price", 0))
        except (TypeError, ValueError):
            continue
        if price <= 0:
            continue
        clean_price = round(price) if price >= 10 else round(price, 2)
        name = str(raw.get("name", "")).strip()[:120]
        if not name:
            continue
        items.append({
            "name": name,
            "price": clean_price,
            "unit": str(raw.get("unit", "")).strip()[:50] or "unit",
            "channel": _clean_channel(str(raw.get("channel", ""))),
            "location": str(raw.get("location", "")).strip()[:120] or "India",
            "serving_area": str(raw.get("serving_area", "")).strip()[:160] or "Local city / online",
            "website": _clean_website(str(raw.get("website", ""))),
        })

    prices_sorted = sorted(item["price"] for item in items)
    if prices_sorted:
        mid = len(prices_sorted) // 2
        typical = (
            prices_sorted[mid]
            if len(prices_sorted) % 2
            else round((prices_sorted[mid - 1] + prices_sorted[mid]) / 2, 2)
        )
    else:
        try:
            raw_typ = float(parsed.get("typical_price", 0))
            typical = round(raw_typ) if raw_typ > 0 else None
        except (TypeError, ValueError):
            typical = None

    model = res["model"]
    return {
        "available": True,
        "model": model,
        "message": f"Market pricing benchmarks found by Gemini ({model}). Verify exact live quotes when needed.",
        "summary": str(parsed.get("summary", "")).strip()[:300],
        "typical_price": typical,
        "items": items,
    }


def _sanitize_ai_competitor(raw: dict[str, Any], *, fallback_name: str = "") -> dict[str, Any] | None:
    name = str(raw.get("name", "") or fallback_name).strip()[:120]
    if not name:
        return None
    try:
        price_val = float(raw.get("price", 0) or 0)
        price = round(price_val) if price_val >= 10 else round(price_val, 2) if price_val > 0 else None
    except (TypeError, ValueError):
        price = None

    def _level(key: str) -> int | None:
        try:
            v = int(raw.get(key))
            return max(1, min(3, v))
        except (TypeError, ValueError):
            return None

    feats = []
    for f in (raw.get("features") or [])[:10]:
        s = str(f).strip()[:160]
        if s and s not in feats:
            feats.append(s)

    return {
        "name": name,
        "website_url": _clean_website(str(raw.get("website_url", ""))),
        "price": price,
        "freshness_level": _level("freshness_level"),
        "delivery_level": _level("delivery_level"),
        "local_sourcing": bool(raw.get("local_sourcing")) if raw.get("local_sourcing") is not None else None,
        "serving_area": str(raw.get("serving_area", "")).strip()[:160],
        "features": feats,
        "notes": str(raw.get("notes", "")).strip()[:450],
    }


def _fallback_competitors(idea: Idea, area: str = "", single_name: str = "") -> dict[str, Any]:
    from app.services.scoring import is_lean_digital_idea

    focus = _geo_focus(idea, area)
    base = _category_base_price(idea)
    bt = (idea.business_type or "Business").strip()
    is_digital = is_lean_digital_idea(idea.business_type, idea.reach, idea.revenue_model)
    feat_sets = (
        [
            ["Self-serve web portal", "Automated WhatsApp alerts", "Standard templates"],
            ["Mobile-friendly booking", "UPI checkout & invoicing", "Email support"],
            ["Custom team workspace", "Priority onboarding", "Analytics dashboard"],
        ]
        if is_digital
        else [
            ["Neighborhood storefront", "Walk-in / phone orders", "Low introductory pricing"],
            ["Same-city delivery slots", "WhatsApp order updates", "Bundle discounts"],
            ["Branded packaging", "App & web ordering", "Loyalty membership"],
        ]
    )
    if single_name:
        return {
            "available": True,
            "model": _GEO_BENCHMARK_MODEL,
            "message": f"Live Gemini AI is unavailable in this server region; showing benchmark profile for {single_name}.",
            "competitors": [{
                "name": single_name.strip()[:120],
                "website_url": "",
                "price": _round_price(base),
                "freshness_level": 2,
                "delivery_level": 2,
                "local_sourcing": not is_digital,
                "serving_area": focus,
                "features": feat_sets[1],
                "notes": f"Typical {bt.lower()} benchmark in {focus}; verify exact pricing directly on their page.",
            }],
        }

    templates = [
        (f"Value {bt} ({focus})", 0.80, 1, 2, not is_digital, focus, feat_sets[0], "Lower cost with basic features and limited customization."),
        (f"Established Local {bt}", 1.05, 2, 2, True, focus, feat_sets[1], "Balanced local trust and steady service delivery."),
        (f"National Online {bt} Leader", 1.30, 3, 3, is_digital, "Online / Pan-India", feat_sets[2], "Strong digital UX and scale, less personalized locally."),
    ]
    comps = [
        {
            "name": name[:120],
            "website_url": "",
            "price": _round_price(max(1.0, base * mult)),
            "freshness_level": q,
            "delivery_level": d,
            "local_sourcing": loc,
            "serving_area": srv,
            "features": feats,
            "notes": notes,
        }
        for name, mult, q, d, loc, srv, feats, notes in templates
    ]
    return {
        "available": True,
        "model": _GEO_BENCHMARK_MODEL,
        "message": f"Live Gemini AI is unavailable in this server region; showing {len(comps)} category benchmark competitors.",
        "competitors": comps,
    }


def discover_competitors_with_features(idea: Idea, area: str = "") -> dict[str, Any]:
    """Use Gemini AI to find real competitors and their key product features for Step 3."""
    focus = area.strip() or (
        "Online / Pan-India"
        if idea.reach == "Online anywhere"
        else f"{idea.city or 'India'}, {idea.state or ''}".strip(", ")
    )
    prompt = (
        "You are helping a founder analyze real competitors for Step 3.\n"
        "Find 4 to 5 realistic direct or close competitors for this business idea and summarize their features.\n\n"
        f"{_idea_context_lines(idea)}"
        f"Area / market focus: {focus}\n\n"
        "Rules:\n"
        "- price: typical INR price per comparable unit/month (positive number).\n"
        "- freshness_level: integer 1 (Basic/Lower), 2 (Medium), or 3 (High quality/Fresh).\n"
        "- delivery_level: integer 1 (Slow/Pickup only), 2 (Same day / regular), or 3 (Very fast / instant digital).\n"
        "- local_sourcing: boolean.\n"
        "- features: 3 to 5 short, concrete product/service feature bullets (under 10 words each).\n"
        "- notes: concise 1-sentence summary of their main strength and main gap.\n"
        "- website_url: official https:// URL for known brands/apps, or empty string '' if none."
    )
    res = _call_gemini_json(
        prompt,
        _COMPETITOR_DISCOVER_SCHEMA,
        missing_key_msg="GEMINI_API_KEY is not set in backend/.env. Add your key to fetch AI competitor features.",
    )
    if not res["ok"]:
        if res.get("geo_blocked"):
            return _fallback_competitors(idea, area=area)
        return {"available": False, "model": res["model"], "message": res["message"], "competitors": []}

    parsed = res["parsed"]
    items = []
    for raw in (parsed.get("competitors") or [])[:5]:
        clean = _sanitize_ai_competitor(raw)
        if clean:
            items.append(clean)

    return {
        "available": True,
        "model": res["model"],
        "message": f"Found {len(items)} competitors with feature details.",
        "competitors": items,
    }


def analyze_competitor_features(idea: Idea, name: str, website_url: str = "") -> dict[str, Any]:
    """Use Gemini AI to look up features, strengths/gaps, and comparison metrics for one competitor."""
    prompt = (
        "Analyze one specific competitor for a founder comparing options in Step 3.\n\n"
        f"Founder's business:\n{_idea_context_lines(idea)}\n"
        f"Competitor to analyze: {name.strip()}\n"
        f"Competitor website (if known): {website_url.strip() or 'Not provided'}\n\n"
        "Rules:\n"
        "- Extract 4 to 6 key features/capabilities this competitor offers (concise phrases).\n"
        "- Summarize strengths and gaps/weaknesses in 'notes' (1-2 sentences).\n"
        "- Estimate typical INR price, freshness_level (1-3), delivery_level (1-3), local_sourcing (bool), and serving_area.\n"
        "- Provide official https:// website_url if known, else ''."
    )
    res = _call_gemini_json(
        prompt,
        _COMPETITOR_ITEM_SCHEMA,
        missing_key_msg="GEMINI_API_KEY is not set in backend/.env. Add your key to analyze competitor features with AI.",
    )
    if not res["ok"]:
        if res.get("geo_blocked"):
            return _fallback_competitors(idea, single_name=name)
        return {"available": False, "model": res["model"], "message": res["message"], "competitors": []}

    clean = _sanitize_ai_competitor(res["parsed"], fallback_name=name)
    items = [clean] if clean else []
    return {
        "available": True,
        "model": res["model"],
        "message": f"Loaded feature details for {name.strip()}.",
        "competitors": items,
    }


def suggest_competitor_criteria(idea: Idea) -> dict[str, Any]:
    """Tailor the 3 non-price comparison field labels/options and suggested offer to the idea's category."""
    prompt = (
        "Design category-relevant Step 3 competitor comparison fields and realistic 'Your offer' starter values "
        "for the Indian startup idea below.\n\n"
        f"{_idea_context_lines(idea)}\n"
        "We compare competitors against the founder's offer on 3 dimensions besides Price (₹):\n"
        "1. 'quality' (ranked 3 = best, 2 = medium, 1 = basic): rename 'label' (max 32 chars) and provide short clear options for level_3, level_2, level_1 fitting this exact industry (NOT food freshness unless it's food!).\n"
        "2. 'speed' (ranked 3 = fastest/most convenient, 2 = regular/scheduled, 1 = slowest/limited): rename 'label' (max 32 chars) and provide level_3, level_2, level_1 options (e.g. onboarding speed, live access, turnaround).\n"
        "3. 'local' (Yes/No edge): rename 'label' (max 36 chars) to a relevant Yes/No differentiator for this business (e.g. 'Regional language / local support' for software/edtech, or 'Locally sourced' for physical food/goods) and give short yes_label / no_label.\n"
        "4. 'suggested_offer': realistic starter values matching this founder's idea description and rough price (price in INR, freshness_level 1-3, delivery_level 1-3, local_sourcing bool)."
    )
    res = _call_gemini_json(
        prompt,
        _COMPETITOR_CRITERIA_SCHEMA,
        missing_key_msg="GEMINI_API_KEY is not set in backend/.env.",
    )
    if not res["ok"]:
        if res.get("geo_blocked"):
            from app.services.scoring import is_lean_digital_idea

            is_digital = is_lean_digital_idea(idea.business_type, idea.reach, idea.revenue_model)
            return {
                "available": True,
                "model": _GEO_BENCHMARK_MODEL,
                "message": "Live Gemini AI is unavailable in this server region; using category-tailored comparison criteria.",
                "quality": (
                    {"label": "Product experience", "level_3": "Complete & polished", "level_2": "Solid core tool", "level_1": "Basic / MVP"}
                    if is_digital
                    else {"label": "Quality / build", "level_3": "Premium / fresh", "level_2": "Consistent standard", "level_1": "Entry grade"}
                ),
                "speed": (
                    {"label": "Setup & access", "level_3": "Instant self-serve", "level_2": "Guided same-day", "level_1": "Manual onboarding"}
                    if is_digital
                    else {"label": "Delivery / turnaround", "level_3": "Same-day / instant", "level_2": "Scheduled slot", "level_1": "Pickup / slow"}
                ),
                "local": (
                    {"label": "Regional language / local support", "yes_label": "Yes (local support)", "no_label": "No (generic)"}
                    if is_digital
                    else {"label": "Local sourcing / presence", "yes_label": "Yes (local)", "no_label": "No (outsourced)"}
                ),
                "suggested_offer": {
                    "price": _round_price(_category_base_price(idea)),
                    "freshness_level": 2,
                    "delivery_level": 2,
                    "local_sourcing": True,
                },
            }
        return {"available": False, "model": res["model"], "message": res["message"]}

    p = res["parsed"]

    def _clean_dim(d: dict[str, Any], default_label: str) -> dict[str, str]:
        return {
            "label": str(d.get("label", "")).strip()[:40] or default_label,
            "level_3": str(d.get("level_3", "")).strip()[:48] or "High",
            "level_2": str(d.get("level_2", "")).strip()[:48] or "Medium",
            "level_1": str(d.get("level_1", "")).strip()[:48] or "Basic",
        }

    loc = p.get("local") or {}
    so = p.get("suggested_offer") or {}
    try:
        raw_p = float(so.get("price", 0) or 0)
        offer_price = round(raw_p) if raw_p >= 10 else round(raw_p, 2) if raw_p > 0 else None
    except (TypeError, ValueError):
        offer_price = None

    def _lvl(k: str) -> int:
        try:
            return max(1, min(3, int(so.get(k, 2))))
        except (TypeError, ValueError):
            return 2

    return {
        "available": True,
        "model": res["model"],
        "message": "Comparison fields tailored to your business idea.",
        "quality": _clean_dim(p.get("quality") or {}, "Quality"),
        "speed": _clean_dim(p.get("speed") or {}, "Access / speed"),
        "local": {
            "label": str(loc.get("label", "")).strip()[:48] or "Local fit",
            "yes_label": str(loc.get("yes_label", "")).strip()[:48] or "Yes",
            "no_label": str(loc.get("no_label", "")).strip()[:48] or "No",
        },
        "suggested_offer": {
            "price": offer_price,
            "freshness_level": _lvl("freshness_level"),
            "delivery_level": _lvl("delivery_level"),
            "local_sourcing": bool(so.get("local_sourcing")) if so.get("local_sourcing") is not None else True,
        },
    }


_STANDOUT_SUGGEST_SCHEMA = {
    "type": "OBJECT",
    "properties": {
        "suggestions": {
            "type": "ARRAY",
            "items": {
                "type": "OBJECT",
                "properties": {
                    "title": {"type": "STRING"},
                    "goal": {"type": "STRING"},
                    "what_to_do": {"type": "STRING"},
                    "why_text": {"type": "STRING"},
                    "one_time_cost": {"type": "NUMBER"},
                    "monthly_cost": {"type": "NUMBER"},
                    "hard_to_copy": {"type": "BOOLEAN"},
                },
                "required": [
                    "title",
                    "goal",
                    "what_to_do",
                    "why_text",
                    "one_time_cost",
                    "monthly_cost",
                    "hard_to_copy",
                ],
            },
        },
    },
    "required": ["suggestions"],
}

_STANDOUT_JUDGE_SCHEMA = {
    "type": "OBJECT",
    "properties": {
        "ai_verdict": {"type": "STRING"},
        "realism_score": {"type": "INTEGER"},
        "estimate_critique": {"type": "STRING"},
        "item_judgments": {
            "type": "ARRAY",
            "items": {
                "type": "OBJECT",
                "properties": {
                    "title": {"type": "STRING"},
                    "verdict": {"type": "STRING"},
                    "reason": {"type": "STRING"},
                    "suggested_one_time_cost": {"type": "NUMBER"},
                    "suggested_monthly_cost": {"type": "NUMBER"},
                },
                "required": [
                    "title",
                    "verdict",
                    "reason",
                    "suggested_one_time_cost",
                    "suggested_monthly_cost",
                ],
            },
        },
        "next_actions": {"type": "ARRAY", "items": {"type": "STRING"}},
    },
    "required": ["ai_verdict", "realism_score", "estimate_critique", "item_judgments", "next_actions"],
}


def _competitor_feature_summary(competitors: list[dict[str, Any]]) -> str:
    if not competitors:
        return "None recorded yet."
    lines = []
    for c in competitors[:5]:
        name = c.get("name") or "Competitor"
        price = f"₹{c['price']}" if c.get("price") is not None else "price n/a"
        feats = ", ".join(c.get("features") or []) or (c.get("notes") or "no feature notes")
        lines.append(f"- {name} ({price}): {feats}")
    return "\n".join(lines)


def suggest_standout_features(idea: Idea, competitors: list[dict[str, Any]]) -> dict[str, Any]:
    """Generate category-specific differentiating features tailored against Step 3 competitor features."""
    prompt = (
        "Suggest 4 practical, distinct product/service features (or 5 if clearly needed) that will help THIS exact startup stand out against "
        "its collected Step 3 competitors.\n\n"
        f"{_idea_context_lines(idea)}\n"
        f"Collected Step 3 competitors & their features:\n{_competitor_feature_summary(competitors)}\n\n"
        "Rules:\n"
        "- Tailor strictly to THIS business, physical/online setup, target buyers, and competitor gaps. "
        "For example, if it is a physical venue (gaming cafe, salon, gym, clinic), suggest in-venue/booking/community features — "
        "NEVER invent unrelated doorstep technician or delivery van features.\n"
        "- goal must be one of: Quality, Convenience, Price, Trust, Growth.\n"
        "- Provide realistic Indian startup one_time_cost and monthly_cost in INR (can be 0 if workflow/software).\n"
        "- Keep title <= 60 chars and what_to_do / why_text concise and actionable."
    )
    res = _call_gemini_json(
        prompt,
        _STANDOUT_SUGGEST_SCHEMA,
        missing_key_msg="GEMINI_API_KEY is not set in backend/.env.",
    )
    if not res["ok"]:
        if res.get("geo_blocked"):
            from app.services.scoring import is_lean_digital_idea

            is_digital = is_lean_digital_idea(idea.business_type, idea.reach, idea.revenue_model)
            suggestions = (
                [
                    {"title": "1-tap WhatsApp workflow integration", "goal": "Convenience", "what_to_do": "Send automatic status updates, reminders, and receipts directly on WhatsApp.", "why_text": "Customers respond 3x faster on WhatsApp than email dashboards.", "one_time_cost": 4000, "monthly_cost": 800, "hard_to_copy": True},
                    {"title": "Regional-language onboarding & templates", "goal": "Trust", "what_to_do": "Offer ready-to-use templates and UI prompts tailored to local buyers.", "why_text": "Reduces drop-off during first-time setup vs English-only tools.", "one_time_cost": 6000, "monthly_cost": 0, "hard_to_copy": True},
                    {"title": "7-day risk-free pilot guarantee", "goal": "Price", "what_to_do": "Let first-time customers run a low-friction trial before committing.", "why_text": "Lowers buyer hesitation when switching from familiar habits.", "one_time_cost": 0, "monthly_cost": 500, "hard_to_copy": False},
                    {"title": "Weekly customer usage & ROI digest", "goal": "Growth", "what_to_do": "Auto-share a concise weekly summary showing time or money saved.", "why_text": "Makes ongoing value visible and improves monthly retention.", "one_time_cost": 3000, "monthly_cost": 300, "hard_to_copy": False},
                ]
                if is_digital
                else [
                    {"title": "Transparent sourcing & quality badge", "goal": "Trust", "what_to_do": "Show origin, prep date, or quality checklist on every order.", "why_text": "Builds repeat confidence compared with unverified local sellers.", "one_time_cost": 3500, "monthly_cost": 600, "hard_to_copy": True},
                    {"title": "Fixed predictable neighborhood time-slots", "goal": "Convenience", "what_to_do": "Guarantee narrow delivery/service windows routed by locality.", "why_text": "Beats irregular unscheduled service while keeping logistics lean.", "one_time_cost": 2000, "monthly_cost": 1200, "hard_to_copy": True},
                    {"title": "Starter trial bundle / sample pack", "goal": "Price", "what_to_do": "Offer a smaller low-risk first order with easy UPI reorder.", "why_text": "Converts skeptical buyers without cutting your core margin.", "one_time_cost": 1500, "monthly_cost": 800, "hard_to_copy": False},
                    {"title": "WhatsApp priority support & feedback loop", "goal": "Quality", "what_to_do": "Resolve issues within 2 hours and collect weekly product ratings.", "why_text": "Turns first-time buyers into word-of-mouth referrals.", "one_time_cost": 0, "monthly_cost": 500, "hard_to_copy": False},
                ]
            )
            return {
                "available": True,
                "model": _GEO_BENCHMARK_MODEL,
                "message": "Live Gemini AI is unavailable in this server region; showing category-calibrated standout proposals.",
                "suggestions": suggestions,
            }
        return {"available": False, "model": res["model"], "message": res["message"], "suggestions": []}

    valid_goals = {"Quality", "Convenience", "Price", "Trust", "Growth"}
    out = []
    for raw in (res["parsed"].get("suggestions") or [])[:5]:
        title = str(raw.get("title", "")).strip()[:120]
        if not title:
            continue
        goal = str(raw.get("goal", "Quality")).strip()
        if goal not in valid_goals:
            goal = "Quality"
        try:
            otc = max(0, round(float(raw.get("one_time_cost", 0) or 0)))
        except (TypeError, ValueError):
            otc = 0
        try:
            mc = max(0, round(float(raw.get("monthly_cost", 0) or 0)))
        except (TypeError, ValueError):
            mc = 0
        out.append({
            "title": title,
            "goal": goal,
            "what_to_do": str(raw.get("what_to_do", "")).strip()[:220],
            "why_text": str(raw.get("why_text", "")).strip()[:220],
            "one_time_cost": otc,
            "monthly_cost": mc,
            "hard_to_copy": bool(raw.get("hard_to_copy")),
        })

    return {
        "available": True,
        "model": res["model"],
        "message": f"Generated {len(out)} tailored feature proposals.",
        "suggestions": out,
    }


def judge_standout_estimates(
    idea: Idea,
    competitors: list[dict[str, Any]],
    *,
    current_score: int,
    new_score: int,
    uniqueness: int,
    one_time_cost: float,
    monthly_cost: float,
    one_time_budget: float | None,
    monthly_budget: float | None,
    items: list[dict[str, Any]],
    ml_novelty_score: int,
) -> dict[str, Any]:
    """Use Gemini AI to judge whether Step 4 projected score, uniqueness, and cost estimates are realistic."""
    item_lines = "\n".join(
        f"- {it.get('title')} (one-time ₹{it.get('one_time_cost', 0)}, monthly ₹{it.get('monthly_cost', 0)})"
        for it in items
    ) or "- None proposed yet"
    prompt = (
        "Act as a pragmatic startup analyst judging the founder's current Step 4 estimates.\n\n"
        f"{_idea_context_lines(idea)}\n"
        f"Collected competitor features (Step 3):\n{_competitor_feature_summary(competitors)}\n\n"
        f"Founder's proposed features:\n{item_lines}\n\n"
        "Current estimates displayed on this page:\n"
        f"- Base potential score: {current_score} -> Projected score: {new_score}\n"
        f"- Rule uniqueness score: {uniqueness}/95\n"
        f"- ML TF-IDF feature distinctness vs competitors: {ml_novelty_score}%\n"
        f"- Estimated one-time cost: ₹{one_time_cost} (Budget: ₹{one_time_budget})\n"
        f"- Estimated monthly cost: ₹{monthly_cost} (Budget: ₹{monthly_budget})\n\n"
        "Rules:\n"
        "- Keep ai_verdict to a short 2–5 word label (e.g. 'Realistic differentiation', 'Optimistic — costs underestimated', 'Needs stronger proof').\n"
        "- Judge whether those projected scores, uniqueness, and INR costs look realistic or optimistic.\n"
        "- For each proposed feature, set verdict to 'Strong edge', 'Table stakes', or 'Cost/execution risk' and suggest realistic INR one-time & monthly costs.\n"
        "- Keep next_actions concrete (2-3 items under 16 words each)."
    )
    res = _call_gemini_json(
        prompt,
        _STANDOUT_JUDGE_SCHEMA,
        missing_key_msg="GEMINI_API_KEY is not set in backend/.env. Quantitative ML analysis ran above.",
    )
    if not res["ok"]:
        if res.get("geo_blocked"):
            ot_budget = float(one_time_budget or 0)
            mo_budget = float(monthly_budget or 0)
            over_ot = ot_budget > 0 and one_time_cost > ot_budget
            over_mo = mo_budget > 0 and monthly_cost > mo_budget
            realism = 76
            if over_ot or over_mo:
                realism -= 18
            if ml_novelty_score < 35:
                realism -= 12
            if not items:
                realism = 45
            realism = max(25, min(95, realism))
            verdict = (
                "Costs exceed set budget"
                if (over_ot or over_mo)
                else ("Needs stronger distinctness" if ml_novelty_score < 40 else "Balanced differentiation")
            )
            item_judgments = [
                {
                    "title": str(it.get("title") or "Feature")[:120],
                    "verdict": "Cost/execution risk" if (float(it.get("one_time_cost") or 0) > (ot_budget or 1e9)) else "Strong edge",
                    "reason": "Benchmark review: check vendor quotes and test buyer demand before heavy upfront build.",
                    "suggested_one_time_cost": max(0, round(float(it.get("one_time_cost") or 0))),
                    "suggested_monthly_cost": max(0, round(float(it.get("monthly_cost") or 0))),
                }
                for it in items[:12]
            ]
            return {
                "ai_available": True,
                "model": _GEO_BENCHMARK_MODEL,
                "ai_message": "Live Gemini AI is unavailable in this server region; showing benchmark feasibility review alongside TF-IDF ML analysis.",
                "ai_verdict": verdict,
                "realism_score": realism,
                "estimate_critique": (
                    f"Estimated ₹{round(one_time_cost)} one-time and ₹{round(monthly_cost)}/mo with {ml_novelty_score}% ML novelty. "
                    + ("Trim upfront build cost to stay inside your Step 4 budget." if (over_ot or over_mo) else "Scope fits within your stated budget; verify willingness-to-pay in Step 7.")
                ),
                "item_judgments": item_judgments,
                "next_actions": [
                    "Launch the highest-differentiation low-cost feature first before building extras.",
                    "Test whether target buyers value these features enough to pay your Step 5 price.",
                ],
            }
        return {
            "ai_available": False,
            "model": res["model"],
            "ai_message": res["message"],
            "ai_verdict": "",
            "realism_score": None,
            "estimate_critique": "",
            "item_judgments": [],
            "next_actions": [],
        }

    p = res["parsed"]
    try:
        realism = max(0, min(100, int(p.get("realism_score", 70))))
    except (TypeError, ValueError):
        realism = 70

    judgments = []
    for raw in (p.get("item_judgments") or [])[:12]:
        try:
            s_otc = max(0, round(float(raw.get("suggested_one_time_cost", 0) or 0)))
        except (TypeError, ValueError):
            s_otc = 0
        try:
            s_mc = max(0, round(float(raw.get("suggested_monthly_cost", 0) or 0)))
        except (TypeError, ValueError):
            s_mc = 0
        judgments.append({
            "title": str(raw.get("title", "")).strip()[:120],
            "verdict": str(raw.get("verdict", "Table stakes")).strip()[:50],
            "reason": str(raw.get("reason", "")).strip()[:220],
            "suggested_one_time_cost": s_otc,
            "suggested_monthly_cost": s_mc,
        })

    return {
        "ai_available": True,
        "model": res["model"],
        "ai_message": "AI estimate verdict loaded.",
        "ai_verdict": str(p.get("ai_verdict", "Reviewed")).strip()[:100],
        "realism_score": realism,
        "estimate_critique": str(p.get("estimate_critique", "")).strip()[:450],
        "item_judgments": judgments,
        "next_actions": [str(x).strip()[:160] for x in (p.get("next_actions") or [])[:4] if str(x).strip()],
    }


_PRICING_SETUP_SCHEMA = {
    "type": "OBJECT",
    "properties": {
        "model_kind": {"type": "STRING", "enum": list(KNOWN_KINDS)},
        "offers": {
            "type": "ARRAY",
            "items": {
                "type": "OBJECT",
                "properties": {
                    "name": {"type": "STRING"},
                    "price": {"type": "NUMBER"},
                    "cost_per_unit": {"type": "NUMBER"},
                    "billing": {"type": "STRING"},
                    "summary": {"type": "STRING"},
                    "units_per_pack": {"type": "INTEGER", "nullable": True},
                    "take_rate_pct": {"type": "NUMBER", "nullable": True},
                },
                "required": ["name", "price", "cost_per_unit", "billing", "summary"],
            },
        },
        "quality_options": {
            "type": "ARRAY",
            "items": {
                "type": "OBJECT",
                "properties": {
                    "key": {"type": "STRING"},
                    "label": {"type": "STRING"},
                    "desc": {"type": "STRING"},
                    "price": {"type": "NUMBER"},
                    "cost": {"type": "NUMBER"},
                },
                "required": ["key", "label", "desc", "price", "cost"],
            },
        },
        "startup_items": {
            "type": "ARRAY",
            "items": {
                "type": "OBJECT",
                "properties": {
                    "item": {"type": "STRING"},
                    "amount": {"type": "NUMBER"},
                },
                "required": ["item", "amount"],
            },
        },
        "suggested_fixed_monthly_cost": {"type": "NUMBER"},
        "suggested_monthly_growth": {"type": "INTEGER"},
        "capacity_per_month": {"type": "INTEGER", "nullable": True},
        "recommended_models": {
            "type": "ARRAY",
            "items": {
                "type": "OBJECT",
                "properties": {
                    "kind": {"type": "STRING", "enum": list(KNOWN_KINDS)},
                    "reason": {"type": "STRING"},
                },
                "required": ["kind", "reason"],
            },
        },
    },
    "required": [
        "model_kind",
        "offers",
        "quality_options",
        "startup_items",
        "suggested_fixed_monthly_cost",
        "suggested_monthly_growth",
        "recommended_models",
    ],
}


def suggest_pricing_setup(
    idea: Idea,
    improvements: list[str] | None = None,
    step2_context: dict[str, Any] | None = None,
    competitor_prices: list[float] | None = None,
    preferred_kind: str | None = None,
) -> dict[str, Any]:
    """Generate startup-specific tiers or 5 main products, quality levels, and tailored startup costs."""
    imp_text = ", ".join(x for x in (improvements or [])[:6] if x) or "none yet"
    s2 = step2_context or {}
    s2_parts = []
    if s2.get("price") is not None:
        s2_parts.append(f"Target price ₹{s2['price']:.0f}")
    if s2.get("cost_per_unit") is not None:
        s2_parts.append(f"Cost/unit ₹{s2['cost_per_unit']:.0f}")
    if s2.get("budget") is not None:
        s2_parts.append(f"Founder launch budget ₹{s2['budget']:.0f}")
    if s2.get("customers_per_month") is not None:
        s2_parts.append(f"Est. reach {s2['customers_per_month']:.0f} people/mo")
    if s2.get("buy_share") is not None:
        s2_parts.append(f"Buy rate {s2['buy_share']:.0f}%")
    if s2.get("market_price") is not None:
        s2_parts.append(f"Typical market price ₹{s2['market_price']:.0f}")
    s2_line = ", ".join(s2_parts) or "not filled yet"
    comp_line = (
        ", ".join(f"₹{p:.0f}" for p in (competitor_prices or [])[:6])
        if competitor_prices
        else "none collected"
    )
    if preferred_kind in MODEL_GUIDE:
        offer_rules = build_model_instructions(preferred_kind)
    else:
        guide_lines = "\n".join(f"- {k}: {v['rules']}" for k, v in MODEL_GUIDE.items())
        offer_rules = (
            "Pick the best-fitting model_kind from: "
            + ", ".join(KNOWN_KINDS)
            + ".\n"
            + guide_lines
            + "\nUse the idea's own industry and customer. Do not reuse examples from other industries. "
            "All money is in Indian rupees (INR) for the city and budget band given. "
            "Also return recommended_models: the 2 pricing models that best fit this idea, each with a one-line reason."
        )

    prompt = (
        "Design a realistic Indian pricing & startup launch cost setup tailored specifically to this startup.\n\n"
        f"{_idea_context_lines(idea)}\n"
        f"Founder's Step 2 validated estimates: {s2_line}\n"
        f"Step 3 competitor prices: {comp_line}\n"
        f"Planned standout improvements: {imp_text}\n\n"
        "Model instructions:\n"
        f"{offer_rules}\n\n"
        "Also include:\n"
        "- Anchor pricing closely to the founder's Step 2 target price & cost per unit if provided (make Standard align well with it!).\n"
        "- Return exactly 3 quality_options with keys 'budget', 'standard', and 'premium' adapted to this startup's actual unit economics "
        "(all 3 quality prices MUST be > 0 and higher than their cost).\n"
        "- Return 4-6 startup_items: realistic one-time launch expenses in INR tailored to this pricing model and industry.\n"
        "- Estimate realistic suggested_fixed_monthly_cost (INR/month) and suggested_monthly_growth (integer new paid customers, rentals, orders, or units/month > 0)."
    )
    res = _call_gemini_json(
        prompt,
        _PRICING_SETUP_SCHEMA,
        missing_key_msg="GEMINI_API_KEY is not set in backend/.env.",
    )
    if not res["ok"]:
        if res.get("geo_blocked"):
            from app.services.scoring import is_lean_digital_idea

            is_digital = is_lean_digital_idea(idea.business_type, idea.reach, idea.revenue_model)
            bt = (idea.business_type or "").strip().lower()
            default_kind = "tiers" if is_digital else ("services" if bt == "services" else "products")
            model_kind = preferred_kind if preferred_kind in MODEL_GUIDE else default_kind
            base_p = float(s2.get("price") or _category_base_price(idea) or 250.0)
            base_c = float(s2.get("cost_per_unit")) if s2.get("cost_per_unit") is not None else round(base_p * (0.25 if is_digital else 0.45), 2)
            base_c = min(base_c, max(0.0, base_p * 0.85))
            raw_fb = {
                "offers": [
                    {"name": "Starter", "price": _round_price(base_p * 0.8), "cost_per_unit": _round_price(base_c * 0.85), "billing": "Monthly" if model_kind == "tiers" else "per unit", "summary": "Entry option for first-time buyers"},
                    {"name": "Standard", "price": _round_price(base_p), "cost_per_unit": _round_price(base_c), "billing": "Monthly" if model_kind == "tiers" else "per unit", "summary": "Core offer matched to your Step 2 rate"},
                    {"name": "Premium", "price": _round_price(base_p * 1.35), "cost_per_unit": _round_price(base_c * 1.15), "billing": "Monthly" if model_kind == "tiers" else "per unit", "summary": "Full-service / priority tier"},
                ],
                "quality_options": [
                    {"key": "budget", "label": "Budget", "desc": "Lean entry offer", "price": _round_price(base_p * 0.8), "cost": _round_price(base_c * 0.85)},
                    {"key": "standard", "label": "Standard", "desc": "Balanced Step 2 baseline", "price": _round_price(base_p), "cost": _round_price(base_c)},
                    {"key": "premium", "label": "Premium", "desc": "Value-added flagship", "price": _round_price(base_p * 1.35), "cost": _round_price(base_c * 1.15)},
                ],
                "startup_items": (
                    [{"item": "Cloud & domain setup", "amount": 8000}, {"item": "MVP UI & branding", "amount": 15000}, {"item": "Initial launch marketing", "amount": 12000}]
                    if is_digital
                    else [{"item": "Initial equipment & setup", "amount": 35000}, {"item": "Opening inventory / packaging", "amount": 25000}, {"item": "Local launch marketing", "amount": 15000}]
                ),
                "suggested_fixed_monthly_cost": 12000 if is_digital else 35000,
                "suggested_monthly_growth": 25,
                "recommended_models": [
                    {"kind": default_kind, "reason": "Matches your Step 1 business model and buyer cadence."},
                    {"kind": "projects" if is_digital else "tiers", "reason": "Alternative recurring or bundled package structure."},
                ],
            }
            p_fb = clamp_response(model_kind, raw_fb)
            return {
                "available": True,
                "model": _GEO_BENCHMARK_MODEL,
                "message": "Live Gemini AI is unavailable in this server region; showing category-calibrated pricing benchmarks.",
                "model_kind": model_kind,
                "offers": p_fb.get("offers") or raw_fb["offers"],
                "quality_options": p_fb.get("quality_options") or raw_fb["quality_options"],
                "startup_items": raw_fb["startup_items"],
                "suggested_fixed_monthly_cost": raw_fb["suggested_fixed_monthly_cost"],
                "suggested_monthly_growth": raw_fb["suggested_monthly_growth"],
                "capacity_per_month": p_fb.get("capacity_per_month"),
                "recommended_models": raw_fb["recommended_models"],
            }
        return {
            "available": False,
            "model": res["model"],
            "message": res["message"],
            "model_kind": preferred_kind if preferred_kind in MODEL_GUIDE else "tiers",
            "offers": [],
            "quality_options": [],
            "startup_items": [],
            "suggested_fixed_monthly_cost": None,
            "suggested_monthly_growth": None,
            "capacity_per_month": None,
            "recommended_models": [],
        }

    raw_parsed = res["parsed"]
    raw_kind = str(raw_parsed.get("model_kind", "tiers")).strip().lower()
    if preferred_kind in MODEL_GUIDE:
        model_kind = preferred_kind
    elif raw_kind in MODEL_GUIDE:
        model_kind = raw_kind
    else:
        model_kind = "tiers"

    p = clamp_response(model_kind, raw_parsed)

    default_units = {
        "tiers": "Monthly",
        "products": "per item",
        "license": "Digital download",
        "projects": "Fixed project",
        "services": "per session",
        "usage": "Prepaid pack",
        "rental": "per day",
        "commission": "per order",
    }

    offers = []
    for raw in (p.get("offers") or [])[:6]:
        name = str(raw.get("name", "")).strip()[:80]
        if not name:
            continue
        raw_billing = str(raw.get("billing", default_units[model_kind])).strip()[:40]
        if model_kind in ("products", "license"):
            low_b = raw_billing.lower()
            if not raw_billing or any(tok in low_b for tok in ("day", "week", "month", "quarter", "year", "trial")):
                raw_billing = default_units[model_kind]
        offers.append({
            "name": name,
            "price": raw["price"],
            "cost_per_unit": raw["cost_per_unit"],
            "billing": raw_billing or default_units[model_kind],
            "summary": str(raw.get("summary", "")).strip()[:160],
            "units_per_pack": raw.get("units_per_pack"),
            "take_rate_pct": raw.get("take_rate_pct"),
        })

    valid_keys = ("budget", "standard", "premium")
    q_by_key: dict[str, dict[str, Any]] = {}
    for idx, raw in enumerate((p.get("quality_options") or [])[:3]):
        key = str(raw.get("key", "")).strip().lower()
        if key not in valid_keys:
            key = valid_keys[min(idx, 2)]
        try:
            q_price = max(1.0, round(float(raw.get("price", 250) or 250), 2))
        except (TypeError, ValueError):
            q_price = 250.0
        try:
            q_cost = max(0.0, round(float(raw.get("cost", 100) or 100), 2))
        except (TypeError, ValueError):
            q_cost = 100.0
        q_by_key[key] = {
            "key": key,
            "label": str(raw.get("label", key.title())).strip()[:40] or key.title(),
            "desc": str(raw.get("desc", "")).strip()[:120] or f"{key.title()} positioning",
            "price": q_price,
            "cost": min(q_cost, q_price),
        }
    quality_options = [q_by_key[k] for k in valid_keys if k in q_by_key]

    startup_items = []
    for raw in (p.get("startup_items") or [])[:8]:
        item = str(raw.get("item", "")).strip()[:80]
        if not item:
            continue
        try:
            amount = max(0.0, round(float(raw.get("amount", 0) or 0), 2))
        except (TypeError, ValueError):
            amount = 0.0
        startup_items.append({"item": item, "amount": amount})

    try:
        fixed_monthly = max(0.0, round(float(p.get("suggested_fixed_monthly_cost", 0) or 0), 2))
    except (TypeError, ValueError):
        fixed_monthly = None
    try:
        monthly_growth = max(1, int(round(float(p.get("suggested_monthly_growth", 20) or 20))))
    except (TypeError, ValueError):
        monthly_growth = None

    return {
        "available": True,
        "model": res["model"],
        "message": f"Generated tailored {model_kind} pricing and category startup costs.",
        "model_kind": model_kind,
        "offers": offers,
        "quality_options": quality_options,
        "startup_items": startup_items,
        "suggested_fixed_monthly_cost": fixed_monthly,
        "suggested_monthly_growth": monthly_growth,
        "capacity_per_month": p.get("capacity_per_month"),
        "recommended_models": p.get("recommended_models") or [],
    }


_OPERATING_EXPENSES_SCHEMA = {
    "type": "OBJECT",
    "properties": {
        "items": {
            "type": "ARRAY",
            "items": {
                "type": "OBJECT",
                "properties": {
                    "category": {"type": "STRING", "enum": ["rent", "team", "server", "other"]},
                    "name": {"type": "STRING"},
                    "quantity": {"type": "INTEGER"},
                    "unit_cost": {"type": "NUMBER"},
                    "requirement": {"type": "STRING"},
                },
                "required": ["category", "name", "quantity", "unit_cost", "requirement"],
            },
        },
    },
    "required": ["items"],
}


def suggest_operating_expenses(idea: Idea, pricing_model: str | None = None) -> dict[str, Any]:
    """Generate startup-specific monthly office rent, employee roles & requirements, server, and other expenses."""
    model_line = f"Chosen pricing model: {pricing_model}" if pricing_model else ""
    prompt = (
        "Suggest realistic monthly Indian startup operating expenses before launch/testing across four categories: "
        "'rent', 'team', 'server', and 'other'.\n\n"
        f"{_idea_context_lines(idea)}\n"
        f"{model_line}\n\n"
        "Rules:\n"
        "1. Return 6-10 items in INR/month tailored specifically to THIS business and city/budget band.\n"
        "2. 'rent': office/studio/coworking rent and internet/electricity (can be small or coworking if digital).\n"
        "3. 'team': employee or part-time roles needed (name = role title, quantity = number of people, unit_cost = monthly INR salary per person, "
        "requirement = exact tools, workspace, device, or skill this role needs).\n"
        "4. 'server': cloud hosting, database, AI/messaging APIs, domain/SaaS tools.\n"
        "5. 'other': initial monthly marketing, legal/accounting retainer, transport, or misc expenses.\n"
        "6. Keep estimates realistic for an early-stage Indian startup — avoid bloated corporate salaries."
    )
    res = _call_gemini_json(
        prompt,
        _OPERATING_EXPENSES_SCHEMA,
        missing_key_msg="GEMINI_API_KEY is not set in backend/.env.",
    )
    if not res["ok"]:
        if res.get("geo_blocked"):
            from app.services.scoring import is_lean_digital_idea

            is_digital = is_lean_digital_idea(idea.business_type, idea.reach, idea.revenue_model)
            items = (
                [
                    {"category": "rent", "name": "Coworking / home workspace + internet", "quantity": 1, "unit_cost": 4500.0, "requirement": "Broadband & desk"},
                    {"category": "team", "name": "Part-time customer & ops support", "quantity": 1, "unit_cost": 10000.0, "requirement": "Laptop & WhatsApp Business"},
                    {"category": "server", "name": "Cloud hosting, DB & transactional APIs", "quantity": 1, "unit_cost": 2500.0, "requirement": "Render/Workers & storage"},
                    {"category": "other", "name": "Digital ads & accounting software", "quantity": 1, "unit_cost": 5000.0, "requirement": "Performance tracking"},
                ]
                if is_digital
                else [
                    {"category": "rent", "name": "Local workspace / shop rent & utilities", "quantity": 1, "unit_cost": 18000.0, "requirement": "Commercial space & power"},
                    {"category": "team", "name": "Operations / counter assistant", "quantity": 1, "unit_cost": 14000.0, "requirement": "POS / order handling"},
                    {"category": "team", "name": "Local delivery / fulfillment helper", "quantity": 1, "unit_cost": 12000.0, "requirement": "Two-wheeler & phone"},
                    {"category": "server", "name": "Website, billing & WhatsApp tools", "quantity": 1, "unit_cost": 1500.0, "requirement": "Billing & order tracking"},
                    {"category": "other", "name": "Local flyers & miscellaneous", "quantity": 1, "unit_cost": 4000.0, "requirement": "Neighborhood outreach"},
                ]
            )
            return {
                "available": True,
                "model": _GEO_BENCHMARK_MODEL,
                "message": "Live Gemini AI is unavailable in this server region; showing category-calibrated monthly expenses.",
                "items": items,
            }
        return {
            "available": False,
            "model": res["model"],
            "message": res["message"],
            "items": [],
        }

    valid_cats = {"rent", "team", "server", "other"}
    out = []
    for raw in (res["parsed"].get("items") or [])[:16]:
        name = str(raw.get("name", "")).strip()[:120]
        if not name:
            continue
        cat = str(raw.get("category", "other")).strip().lower()
        if cat not in valid_cats:
            cat = "other"
        try:
            qty = max(1, min(1000, int(raw.get("quantity", 1) or 1)))
        except (TypeError, ValueError):
            qty = 1
        try:
            ucost = max(0.0, round(float(raw.get("unit_cost", 0) or 0), 2))
        except (TypeError, ValueError):
            ucost = 0.0
        out.append({
            "category": cat,
            "name": name,
            "quantity": qty,
            "unit_cost": ucost,
            "requirement": str(raw.get("requirement", "")).strip()[:240],
        })

    return {
        "available": True,
        "model": res["model"],
        "message": f"Generated {len(out)} monthly expense and team rows.",
        "items": out,
    }


_TEST_QUESTIONS_SCHEMA = {
    "type": "OBJECT",
    "properties": {
        "suggested_title": {"type": "STRING"},
        "pitch_summary": {"type": "STRING"},
        "questions": {
            "type": "ARRAY",
            "items": {
                "type": "OBJECT",
                "properties": {
                    "purpose": {
                        "type": "STRING",
                        "enum": ["screening", "current_solution", "pain", "price", "commitment", "extra"],
                    },
                    "test_type": {
                        "type": "STRING",
                        "enum": ["interviews", "survey", "waitlist", "price_test"],
                    },
                    "text": {"type": "STRING"},
                    "question_type": {
                        "type": "STRING",
                        "enum": [
                            "yes_or_no",
                            "single_choice",
                            "multiple_choice",
                            "rating_1_5",
                            "short_text",
                            "number_price",
                            "contact",
                        ],
                    },
                    "options": {"type": "ARRAY", "items": {"type": "STRING"}},
                    "positive_options": {"type": "ARRAY", "items": {"type": "STRING"}},
                    "required": {"type": "BOOLEAN"},
                    "screen_out": {"type": "BOOLEAN"},
                    "allow_other": {"type": "BOOLEAN"},
                    "helper_text": {"type": "STRING", "nullable": True},
                },
                "required": ["purpose", "test_type", "text", "question_type", "options", "positive_options", "required"],
            },
        },
    },
    "required": ["suggested_title", "pitch_summary", "questions"],
}

_SINGLE_Q_SCHEMA = {
    "type": "OBJECT",
    "properties": {
        "text": {"type": "STRING"},
        "options": {"type": "ARRAY", "items": {"type": "STRING"}},
        "positive_options": {"type": "ARRAY", "items": {"type": "STRING"}},
        "helper_text": {"type": "STRING", "nullable": True},
    },
    "required": ["text", "options", "positive_options"],
}

_OPEN_SUMMARY_SCHEMA = {
    "type": "OBJECT",
    "properties": {
        "themes": {
            "type": "ARRAY",
            "items": {
                "type": "OBJECT",
                "properties": {
                    "theme": {"type": "STRING"},
                    "count": {"type": "INTEGER"},
                    "example_quote": {"type": "STRING"},
                },
                "required": ["theme", "count", "example_quote"],
            },
        },
    },
    "required": ["themes"],
}


_PURPOSE_TO_TEST_TYPE = {
    "screening": "interviews",
    "current_solution": "interviews",
    "pain": "survey",
    "price": "price_test",
    "commitment": "waitlist",
    "extra": "survey",
}


def build_starter_questions_for_idea(
    idea: Idea,
    pricing_context: dict[str, Any] | None = None,
    standout_titles: list[str] | None = None,
    language: str = "English",
    contact_mode: str = "either",
) -> dict[str, Any]:
    """Deterministic starter pack built from Steps 1, 4 & 5 so offline / missing-key mode always works."""
    who = (idea.who_for or "customers like you").strip()
    title = (idea.title or "this offer").strip()
    prob = (idea.problem or "this everyday problem").strip()
    price_val = (pricing_context or {}).get("price")
    offer_name = (pricing_context or {}).get("offer_name") or title
    billing = (pricing_context or {}).get("billing") or ""
    unit = f"/{billing.replace('per ', '')}" if billing else ""

    contact_label = (
        "WhatsApp number" if contact_mode == "whatsapp"
        else ("email address" if contact_mode == "email" else "WhatsApp number or email")
    )
    qs = [
        {
            "position": 1,
            "purpose": "screening",
            "test_type": "interviews",
            "text": f"Are you {who} who deals with {prob[:60]}?"[:140],
            "question_type": "yes_or_no",
            "options": ["Yes", "No"],
            "positive_option": "Yes",
            "positive_options": ["Yes"],
            "required": True,
            "screen_out": True,
            "allow_other": False,
            "helper_text": "If you answer No, we will wrap up right away.",
        },
        {
            "position": 2,
            "purpose": "current_solution",
            "test_type": "interviews",
            "text": f"How do you handle {prob[:60]} today?"[:140],
            "question_type": "single_choice",
            "options": ["Existing local option", "Do it myself", "Using a free tool", "Don't solve it yet"],
            "positive_option": "Existing local option",
            "positive_options": ["Existing local option", "Do it myself"],
            "required": True,
            "screen_out": False,
            "allow_other": True,
            "helper_text": "Pick the closest match or write under Other.",
        },
        {
            "position": 3,
            "purpose": "pain",
            "test_type": "survey",
            "text": "How annoying or urgent is this problem for you right now?"[:140],
            "question_type": "rating_1_5",
            "options": ["1", "2", "3", "4", "5"],
            "positive_option": "4",
            "positive_options": ["4", "5"],
            "required": True,
            "screen_out": False,
            "allow_other": False,
            "helper_text": "1 = minor inconvenience, 5 = urgent weekly headache.",
        },
    ]

    if price_val and float(price_val) > 0:
        p_int = int(round(float(price_val)))
        qs.append({
            "position": 4,
            "purpose": "price",
            "test_type": "price_test",
            "text": f"If {offer_name[:40]} cost ₹{p_int}{unit}, would you pay that price?"[:140],
            "question_type": "single_choice",
            "options": [
                f"Yes, ₹{p_int}{unit} feels fair",
                f"Maybe at ₹{max(1, int(round(p_int * 0.7)))}{unit}",
                "Too expensive right now",
                "Not interested",
            ],
            "positive_option": f"Yes, ₹{p_int}{unit} feels fair",
            "positive_options": [f"Yes, ₹{p_int}{unit} feels fair"],
            "required": True,
            "screen_out": False,
            "allow_other": False,
            "helper_text": "Be completely honest — this decides our launch price.",
        })

    qs.append({
        "position": len(qs) + 1,
        "purpose": "commitment",
        "test_type": "waitlist",
        "text": f"Want early access when we launch? Leave your {contact_label}."[:140],
        "question_type": "contact",
        "options": [],
        "positive_option": None,
        "positive_options": [],
        "required": False,
        "screen_out": False,
        "allow_other": False,
        "helper_text": f"Used only to invite you to {offer_name[:35]}. Kept up to 90 days.",
    })

    standout_str = f" with {standout_titles[0]}" if standout_titles else ""
    pitch = (
        f"We're testing {offer_name}{standout_str} for {who} in {idea.city or 'your city'}. "
        "Your honest 1-minute answers help decide whether we launch it."
    )[:450]
    return {
        "suggested_title": f"Quick feedback on {title}"[:80],
        "pitch_summary": pitch,
        "questions": qs,
    }


def _normalize_and_verify_questions(
    raw_qs: list[dict[str, Any]],
    *,
    idea: Idea,
    pricing_context: dict[str, Any] | None,
    standout_titles: list[str] | None,
    mode: str = "full",
) -> list[dict[str, Any]]:
    valid_purposes = {"screening", "current_solution", "pain", "price", "commitment", "extra"}
    valid_qtypes = {
        "yes_or_no", "choice", "single_choice", "multiple_choice",
        "rating_1_5", "short_text", "number_price", "contact",
    }
    starter = build_starter_questions_for_idea(idea, pricing_context, standout_titles)["questions"]
    price_val = (pricing_context or {}).get("price")
    price_str = str(int(round(float(price_val)))) if (price_val and float(price_val) > 0) else ""

    seen_texts: set[str] = set()
    cleaned: list[dict[str, Any]] = []
    for raw in raw_qs[:10]:
        text = " ".join(str(raw.get("text") or "").split()).strip()[:140]
        if len(text) < 4:
            continue
        key = text.lower()[:70]
        if key in seen_texts:
            continue
        seen_texts.add(key)

        purpose = str(raw.get("purpose") or "extra").strip().lower()
        if purpose not in valid_purposes:
            purpose = "extra"

        q_type = str(raw.get("question_type") or "single_choice").strip().lower()
        if q_type == "choice":
            q_type = "single_choice"
        if q_type not in valid_qtypes:
            q_type = "single_choice"

        raw_opts = [str(o).strip()[:100] for o in (raw.get("options") or []) if str(o).strip()]
        if q_type == "yes_or_no":
            opts = ["Yes", "No"]
        elif q_type == "rating_1_5":
            opts = ["1", "2", "3", "4", "5"]
        elif q_type in {"short_text", "number_price", "contact"}:
            opts = []
        else:
            opts = raw_opts[:6] if len(raw_opts) >= 2 else ["Yes, definitely", "Maybe later", "Not needed"]

        # If price question exists but omitted the real ₹ price while Step 5 has one, anchor it
        if purpose == "price" and price_str and price_str not in text and not any(price_str in o for o in opts):
            text = f"{text.rstrip('?')} (at ₹{price_str})?"[:140]

        pos_list = [str(p).strip()[:100] for p in (raw.get("positive_options") or []) if str(p).strip()]
        if q_type == "yes_or_no":
            pos_list = ["Yes"]
        elif q_type == "rating_1_5":
            pos_list = [p for p in pos_list if p in {"1", "2", "3", "4", "5"}] or ["4", "5"]
        elif q_type in {"short_text", "number_price", "contact"}:
            pos_list = []
        else:
            pos_list = [p for p in pos_list if p in opts] or ([opts[0]] if opts else [])

        # Infer screen_out only on screening yes_or_no
        screen_out = bool(raw.get("screen_out")) if purpose == "screening" and q_type == "yes_or_no" else False
        allow_other = bool(raw.get("allow_other")) if q_type in {"single_choice", "multiple_choice"} else False
        t_type = str(raw.get("test_type") or _PURPOSE_TO_TEST_TYPE.get(purpose, "survey")).strip().lower()
        if t_type not in {"interviews", "survey", "waitlist", "price_test"}:
            t_type = _PURPOSE_TO_TEST_TYPE.get(purpose, "survey")

        cleaned.append({
            "position": len(cleaned) + 1,
            "purpose": purpose,
            "test_type": t_type,
            "text": text,
            "question_type": q_type,
            "options": opts,
            "positive_option": pos_list[0] if pos_list else None,
            "positive_options": pos_list,
            "required": bool(raw.get("required", True)),
            "screen_out": screen_out,
            "allow_other": allow_other,
            "helper_text": str(raw.get("helper_text") or "").strip()[:180] or None,
        })

    if mode == "full":
        present_purposes = {q["purpose"] for q in cleaned}
        required_purposes = ["screening", "pain"]
        if price_str:
            required_purposes.append("price")
        required_purposes.append("commitment")
        for req_p in required_purposes:
            if req_p not in present_purposes:
                fallback_q = next((sq for sq in starter if sq["purpose"] == req_p), None)
                if fallback_q:
                    if req_p == "screening":
                        cleaned.insert(0, dict(fallback_q))
                    else:
                        cleaned.append(dict(fallback_q))

        # Ensure commitment stays at the end (before built-in friend check)
        cleaned.sort(key=lambda q: (0 if q["purpose"] == "screening" else (2 if q["purpose"] == "commitment" else 1)))

    for idx, q in enumerate(cleaned[:10], start=1):
        q["position"] = idx
    return cleaned[:10]


def suggest_test_questions(
    idea: Idea,
    test_types: list[str] | None = None,
    pricing_context: dict[str, Any] | None = None,
    standout_titles: list[str] | None = None,
    competitors: list[dict[str, Any]] | None = None,
    language: str = "English",
    learning_focus: str | None = None,
    mode: str = "full",
    existing_questions: list[str] | None = None,
) -> dict[str, Any]:
    """Generate tailored online validation survey questions with server-side signal verification."""
    price_val = (pricing_context or {}).get("price")
    offer_name = (pricing_context or {}).get("offer_name") or idea.title or "Main offer"
    billing = (pricing_context or {}).get("billing") or ""
    p_model = (pricing_context or {}).get("pricing_model") or ""
    price_line = (
        f"Step 5 offer: {offer_name}, model={p_model or 'standard'}, price=₹{int(round(float(price_val)))} ({billing or 'per sale'})"
        if (price_val and float(price_val) > 0)
        else "Step 5 price: Not set yet (DO NOT invent a price; omit price questions if missing)"
    )
    comp_line = _competitor_feature_summary(competitors or [])
    standout_line = (
        f"Step 4 stand-out features: {', '.join(standout_titles[:5])}"
        if standout_titles
        else "Step 4 stand-out features: None chosen yet"
    )
    focus_line = f"Founder priority question ('What do you most want to learn?'): {learning_focus}" if learning_focus else ""
    existing_line = (
        "Already present questions (DO NOT duplicate; propose 3 complementary questions instead):\n- "
        + "\n- ".join(existing_questions[:8])
        if mode == "suggest_more" and existing_questions
        else ""
    )

    count_rule = "Return exactly 3 fresh complementary questions." if mode == "suggest_more" else "Return 5 to 8 questions covering Screening, Current solution, Pain strength, Price (if price exists), and Commitment (contact)."

    prompt = (
        f"Design a short, unbiased customer validation survey in {language or 'English'} for an Indian startup.\n\n"
        f"{_idea_context_lines(idea)}\n"
        f"{standout_line}\n"
        f"Step 3 competitors:\n{comp_line}\n"
        f"{price_line}\n"
        f"{focus_line}\n"
        f"{existing_line}\n\n"
        "Strict prompt rules:\n"
        "1. Neutral wording ONLY — zero leading or hype questions.\n"
        "2. Ask ONE idea per question, <= 120 characters, plain everyday words.\n"
        "3. Show the real price in ₹ with exact unit whenever asking about price.\n"
        "4. Make multiple/single choice options mutually exclusive, 2-5 options, with allow_other=true where helpful.\n"
        "5. Never mention features not present in Step 4 or Step 5.\n"
        f"6. {count_rule}\n"
        "7. For pain questions, prefer rating_1_5 (positive_options ['4', '5']) or yes_or_no. For commitment, use question_type='contact' (required=false).\n"
        "8. suggested_title <= 70 chars; pitch_summary = exact 2 short buyer-facing sentences."
    )
    res = _call_gemini_json(
        prompt,
        _TEST_QUESTIONS_SCHEMA,
        missing_key_msg="GEMINI_API_KEY is not set in backend/.env.",
    )
    if not res["ok"]:
        if res.get("geo_blocked"):
            starter = build_starter_questions_for_idea(idea, pricing_context, standout_titles)
            qs = starter["questions"]
            if mode == "suggest_more" and existing_questions:
                existing_low = {q.strip().lower()[:60] for q in existing_questions}
                qs = [q for q in qs if q["text"].strip().lower()[:60] not in existing_low][:3]
            for idx, q in enumerate(qs, start=1):
                q["position"] = idx
            return {
                "available": True,
                "model": "template-fallback",
                "message": f"Live Gemini AI is unavailable in this server region; generated {len(qs)} tailored validation questions from your idea context.",
                "suggested_title": starter["suggested_title"],
                "pitch_summary": starter["pitch_summary"],
                "questions": qs,
            }
        return {
            "available": False,
            "model": res["model"],
            "message": res["message"],
            "suggested_title": "",
            "pitch_summary": "",
            "questions": [],
        }

    parsed = res["parsed"] or {}
    verified = _normalize_and_verify_questions(
        parsed.get("questions") or [],
        idea=idea,
        pricing_context=pricing_context,
        standout_titles=standout_titles,
        mode=mode,
    )
    return {
        "available": True,
        "model": res["model"],
        "message": f"Generated {len(verified)} custom validation questions.",
        "suggested_title": str(parsed.get("suggested_title") or f"Quick feedback on {idea.title}")[:80],
        "pitch_summary": str(parsed.get("pitch_summary") or "")[:450],
        "questions": verified,
    }


def regenerate_single_question(
    idea: Idea,
    *,
    text: str,
    question_type: str,
    purpose: str,
    options: list[str],
    instruction: str,
    language: str = "English",
    pricing_context: dict[str, Any] | None = None,
) -> dict[str, Any]:
    """Rewrite a single survey question with an optional user instruction (Shorter, Simpler, Hindi, etc.)."""
    price_val = (pricing_context or {}).get("price")
    price_note = f"Real offer price: ₹{int(round(float(price_val)))}" if price_val else ""
    prompt = (
        f"Rewrite ONE customer survey question in {language or 'English'} for:\n"
        f"{_idea_context_lines(idea)}\n{price_note}\n\n"
        f"Current question ({question_type}, purpose={purpose}): {text}\n"
        f"Current options: {options}\n"
        f"Instruction: {instruction or 'Make it clearer, neutral, and under 120 characters.'}\n\n"
        "Keep the exact same purpose and question_type. Return neutral, plain phrasing <= 130 characters."
    )
    res = _call_gemini_json(
        prompt,
        _SINGLE_Q_SCHEMA,
        missing_key_msg="GEMINI_API_KEY is not set in backend/.env.",
    )
    if not res["ok"]:
        if res.get("geo_blocked"):
            clean_text = " ".join(str(text or "").split()).strip()
            if clean_text and not clean_text.endswith("?"):
                clean_text += "?"
            pos = ["Yes"] if question_type == "yes_or_no" else (["4", "5"] if question_type == "rating_1_5" else (options[:1] if options else []))
            return {
                "available": True,
                "message": "Live Gemini AI is unavailable in this server region; kept clean verified question formatting.",
                "question": {
                    "position": 1,
                    "test_type": _PURPOSE_TO_TEST_TYPE.get(purpose, "survey"),
                    "purpose": purpose,
                    "text": clean_text[:130] or "Would you pay for this solution if launched this month?",
                    "question_type": question_type,
                    "options": options,
                    "positive_option": pos[0] if pos else None,
                    "positive_options": pos,
                    "required": True,
                    "screen_out": purpose == "screening" and question_type == "yes_or_no",
                    "allow_other": False,
                    "helper_text": None,
                },
            }
        return {"available": False, "message": res["message"], "question": None}
    p = res["parsed"] or {}
    new_text = " ".join(str(p.get("text") or text).split()).strip()[:140]
    new_opts = (
        ["Yes", "No"] if question_type == "yes_or_no"
        else (["1", "2", "3", "4", "5"] if question_type == "rating_1_5"
              else ([str(o).strip()[:100] for o in (p.get("options") or options) if str(o).strip()][:6] or options))
    )
    pos = [str(o).strip()[:100] for o in (p.get("positive_options") or []) if str(o).strip()]
    if question_type == "yes_or_no":
        pos = ["Yes"]
    elif question_type == "rating_1_5":
        pos = ["4", "5"]
    elif new_opts:
        pos = [x for x in pos if x in new_opts] or [new_opts[0]]
    else:
        pos = []
    return {
        "available": True,
        "message": "Rewrote question.",
        "question": {
            "position": 1,
            "test_type": _PURPOSE_TO_TEST_TYPE.get(purpose, "survey"),
            "purpose": purpose,
            "text": new_text,
            "question_type": question_type,
            "options": new_opts,
            "positive_option": pos[0] if pos else None,
            "positive_options": pos,
            "required": True,
            "screen_out": purpose == "screening" and question_type == "yes_or_no",
            "allow_other": False,
            "helper_text": str(p.get("helper_text") or "").strip()[:180] or None,
        },
    }


def summarize_open_answers(idea: Idea, answers: list[str]) -> dict[str, Any]:
    """Group open-ended answers into top 5 themes with counts."""
    clean = [a.strip() for a in answers if a and a.strip()]
    if not clean:
        return {"available": True, "message": "No open answers collected yet.", "total_answers": 0, "themes": []}

    prompt = (
        f"Group these {len(clean)} real customer survey answers for '{idea.title}' into at most 5 distinct themes.\n"
        "For each theme, count how many responses mention it and quote one short actual phrase.\n\n"
        + "\n".join(f"- {a[:200]}" for a in clean[:60])
    )
    res = _call_gemini_json(
        prompt,
        _OPEN_SUMMARY_SCHEMA,
        missing_key_msg="GEMINI_API_KEY is not set in backend/.env.",
    )
    if not res["ok"]:
        # Clean deterministic fallback grouping by frequent meaningful words
        counts: dict[str, list[str]] = {}
        for ans in clean:
            low = ans.lower()
            if any(w in low for w in ("price", "cost", "expensive", "cheap", "rs", "₹")):
                k = "Pricing & affordability"
            elif any(w in low for w in ("time", "wait", "fast", "slow", "night", "evening", "slot")):
                k = "Timing, speed & slots"
            elif any(w in low for w in ("quality", "good", "lag", "setup", "spec")):
                k = "Quality & experience"
            else:
                k = "General feedback & feature requests"
            counts.setdefault(k, []).append(ans)
        themes = [
            {"theme": k, "count": len(v), "example_quote": v[0][:120]}
            for k, v in sorted(counts.items(), key=lambda x: -len(x[1]))[:5]
        ]
        return {
            "available": False,
            "message": res["message"] + " Showing grouped summary instead.",
            "total_answers": len(clean),
            "themes": themes,
        }

    themes_out = []
    for t in (res["parsed"].get("themes") or [])[:5]:
        name = str(t.get("theme") or "").strip()[:80]
        if not name:
            continue
        themes_out.append({
            "theme": name,
            "count": max(1, int(t.get("count", 1) or 1)),
            "example_quote": str(t.get("example_quote") or "").strip()[:140],
        })
    return {
        "available": True,
        "message": f"Grouped {len(clean)} answers into {len(themes_out)} themes.",
        "total_answers": len(clean),
        "themes": themes_out,
    }

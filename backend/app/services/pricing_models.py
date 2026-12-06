# Per-model guidance for suggest_pricing_setup(), plus server-side clamping so a
# bad Gemini answer can never put nonsense into the forecast.
#
# Kinds 'tiers', 'products' and 'license' are unchanged. New kinds:
# 'projects', 'services', 'usage', 'rental', 'commission'.

from typing import Any

# How each model should be filled. Appended to the Gemini prompt after the
# idea context (Step 1 to 4 lines from _idea_context_lines).
MODEL_GUIDE: dict[str, dict[str, Any]] = {
    "tiers": {
        "offers": (3, 4),
        "rules": (
            "Recurring plans. First offer may be a Free tier at price 0 with a small cost. "
            "price is what the customer pays per billing cycle. cost_per_unit is the cost to serve ONE "
            "subscriber for that cycle. Put build costs in startup_items, not in cost_per_unit."
        ),
    },
    "products": {
        "offers": (3, 5),
        "rules": (
            "Physical or catalog items. price is the selling price per unit. cost_per_unit is the make or buy "
            "cost per unit including packaging. Use units like per pack, per kg, per box. "
            "Put first stock, licences and moulds in startup_items."
        ),
    },
    "license": {
        "offers": (3, 4),
        "rules": (
            "Make once, sell digital copies, courses, templates, downloads, or access editions. Heavy creation cost "
            "(filming, production, development, writing) goes in startup_items. cost_per_unit per copy must stay below "
            "10% of price: only video/file hosting, payment gateway, and bandwidth. billing is the edition or access tier "
            "(e.g. Digital download, Single seat, Team pack, Commercial use, Unlimited access)."
        ),
    },
    "projects": {
        "offers": (3, 4),
        "rules": (
            "Client work quoted per project, milestone, month (retainer) or year (AMC). price is the fee. "
            "cost_per_unit is freelancer, labour and tool cost to deliver ONE project or ONE month. "
            "Return capacity_per_month as projects the owner can finish in a month. "
            "startup_items are equipment, software and portfolio."
        ),
    },
    "services": {
        "offers": (3, 4),
        "rules": (
            "Priced per session, hour, visit or package. price is per unit charged. cost_per_unit is the "
            "provider payout, travel and consumables for ONE unit. Return capacity_per_month as "
            "(people delivering x sessions per week x 4.3). A package counts as one unit but cost must "
            "cover every session inside it."
        ),
    },
    "usage": {
        "offers": (3, 4),
        "rules": (
            "Prepaid packs of credits or units. price is the pack price. units_per_pack is how many credits "
            "are in the pack. cost_per_unit is the cost of ONE credit (not the pack). Bigger packs get a "
            "lower price per credit. startup_items are machines, infrastructure and metering."
        ),
    },
    "rental": {
        "offers": (3, 4),
        "rules": (
            "Items rented repeatedly. price is the rent per rental (hour, day or weekend). cost_per_unit is "
            "cleaning, wear and handling per rental, NOT the item price. The items themselves go in "
            "startup_items. Return capacity_per_month as items owned x rentals per item per month "
            "(25 to 40 percent busy is realistic)."
        ),
    },
    "commission": {
        "offers": (3, 3),
        "rules": (
            "Marketplace taking a cut. price is the average order value (what the buyer pays the seller). "
            "take_rate_pct is the platform's commission, normally 5 to 30. cost_per_unit is payment fee plus "
            "support per order. Do not put the seller's cost anywhere."
        ),
    },
}

KNOWN_KINDS = tuple(MODEL_GUIDE)


def build_model_instructions(kind: str) -> str:
    """Text block to append to the Gemini prompt for the selected model."""
    g = MODEL_GUIDE.get(kind) or MODEL_GUIDE["tiers"]
    lo, hi = g["offers"]
    return (
        f"Pricing model: {kind}. Return {lo} to {hi} offers.\n"
        f"{g['rules']}\n"
        "Use the idea's own industry and customer. Do not reuse examples from other industries. "
        "All money is in Indian rupees (INR) for the city and budget band given. "
        "Also return recommended_models: the 2 pricing models that best fit this idea, each with a one-line reason."
    )


def clamp_offer(kind: str, o: dict[str, Any]) -> dict[str, Any]:
    """Fix obviously wrong model output before it reaches the browser."""
    price = max(round(float(o.get("price") or 0), 2), 0.0)
    cost = max(round(float(o.get("cost_per_unit") or 0), 2), 0.0)

    if kind == "license" and price > 0:
        cost = round(min(cost, price * 0.10), 2)  # copies must be nearly free
    if kind == "commission":
        rate = float(o.get("take_rate_pct") or 15)
        o["take_rate_pct"] = round(min(max(rate, 5.0), 30.0), 2)
    if kind == "usage":
        o["units_per_pack"] = max(int(o.get("units_per_pack") or 1), 1)
    if kind != "commission" and price > 0 and cost >= price:
        cost = round(price * 0.8, 2)  # never show a loss on every sale from AI output

    o["price"], o["cost_per_unit"] = price, cost
    return o


def clamp_response(kind: str, data: dict[str, Any]) -> dict[str, Any]:
    """Run after json.loads on Gemini's reply."""
    data["offers"] = [clamp_offer(kind, dict(o)) for o in (data.get("offers") or [])]
    data["recommended_models"] = [
        {
            "kind": str(r.get("kind")),
            "reason": str(r.get("reason") or "").strip()[:160],
        }
        for r in (data.get("recommended_models") or [])
        if r.get("kind") in KNOWN_KINDS
    ][:2]
    cap = data.get("capacity_per_month")
    data["capacity_per_month"] = int(cap) if isinstance(cap, (int, float)) and cap > 0 else None
    return data

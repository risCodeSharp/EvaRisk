"""Step 2 potential score. Pure functions, no database access (sections 6.1-6.4, 20.5)."""
from dataclasses import dataclass, field
from math import ceil, floor
from typing import Optional

RULES = {
    "weights": {"margin": 0.30, "demand": 0.15, "competition": 0.15,
                "affordability": 0.20, "proof": 0.20},
    "defaults": {"margin": 40, "demand": 40, "competition": 40,
                 "affordability": 40, "proof": 30},
    "competition_scores": {"none": 55, "few": 75, "many": 45, "giant": 25},
    "proof_scores": {"idea": 20, "talked": 55, "prototype": 80, "paying": 95},
    "base_needed": 100_000,
    "per_customer": 60,
    "digital_base_needed": 35_000,
    "digital_per_customer": 25,
    "flag_penalty_each": 8,
    "flag_penalty_max": 30,
    "market_price_sample": 180,
    "bands": [20, 40, 60, 75, 90],
}

DIGITAL_TYPES = {"app or software", "education", "media", "saas"}
PHYSICAL_TYPES = {
    "food and grocery",
    "retail and shops",
    "travel and tourism",
    "fashion and clothing",
    "health and wellness",
}


def is_lean_digital_idea(
    business_type: Optional[str] = None,
    reach: Optional[str] = None,
    revenue_model: Optional[str] = None,
) -> bool:
    bt = (business_type or "").strip().lower()
    rc = (reach or "").strip().lower()
    rm = (revenue_model or "").strip().lower()
    if bt in DIGITAL_TYPES or "software" in rm or "free with ads" in rm:
        return True
    if bt in PHYSICAL_TYPES:
        return False
    return "online" in rc or "subscription" in rm

BAND_NAMES = ["Impossible", "Unlikely", "Possible", "Promising", "Strong", "Max success"]


@dataclass
class PotentialInput:
    price: Optional[float] = None
    cost_per_unit: Optional[float] = None
    budget: Optional[float] = None
    customers_per_month: Optional[float] = None
    buy_share: Optional[float] = None      # percent 0-100
    competition: Optional[str] = None      # none | few | many | giant | None (not sure)
    proof: Optional[str] = None            # idea | talked | prototype | paying | None
    is_lean_digital: bool = False


@dataclass
class Flag:
    code: str
    message: str


@dataclass
class PotentialResult:
    total_score: int
    band: str
    confidence: str
    dimensions: dict
    flags: list = field(default_factory=list)
    unfilled: list = field(default_factory=list)
    penalty: int = 0


def _clamp(x, lo, hi):
    return max(lo, min(hi, x))


def _round(x):
    return int(floor(x + 0.5))  # round half up, not banker's rounding


def margin_score(price, cost, rules=RULES):
    if price is None or cost is None or price <= 0:
        return rules["defaults"]["margin"]
    if price <= cost:
        return 0
    return min(100, (price - cost) / price * 200)


def demand_score(buy_share, rules=RULES):
    if buy_share is None:
        return rules["defaults"]["demand"]
    if buy_share <= 25:
        return 40 + 2 * buy_share
    return 90 - 1.2 * (buy_share - 25)


def competition_score(competition, rules=RULES):
    return rules["competition_scores"].get(competition, rules["defaults"]["competition"])


def money_needed(customers, rules=RULES, is_lean_digital=False):
    if is_lean_digital:
        base = rules.get("digital_base_needed", 35_000)
        per = rules.get("digital_per_customer", 25)
    else:
        base = rules["base_needed"]
        per = rules["per_customer"]
    return base + per * (customers or 0)


def affordability_score(budget, customers, rules=RULES, is_lean_digital=False):
    if budget is None or customers is None:
        return rules["defaults"]["affordability"]
    needed = money_needed(customers, rules, is_lean_digital=is_lean_digital)
    if budget >= needed:
        return 90
    return max(5, 90 * budget / needed)


def proof_score(proof, rules=RULES):
    return rules["proof_scores"].get(proof, rules["defaults"]["proof"])


def band_for(score, rules=RULES):
    index = sum(1 for edge in rules["bands"] if score >= edge)
    return BAND_NAMES[index]


def reality_flags(inp, market_price=None, rules=RULES):
    flags = []
    market = market_price if market_price is not None else rules["market_price_sample"]
    gross_margin = (
        (inp.price - inp.cost_per_unit) / inp.price
        if inp.price is not None and inp.cost_per_unit is not None and inp.price > 0
        else None
    )
    sustainable_discount = (
        gross_margin is not None
        and gross_margin >= 0.65
        and inp.price >= market * 0.35
    )

    if inp.price is not None and inp.cost_per_unit is not None and inp.price <= inp.cost_per_unit:
        flags.append(Flag("PRICE_BELOW_COST", "Price is at or below cost."))
    if inp.price is not None and inp.price < market / 2 and not sustainable_discount:
        flags.append(Flag("PRICE_FAR_BELOW_MARKET", "Price is under half the typical market price."))
    if inp.buy_share is not None and inp.buy_share > 60:
        flags.append(Flag("BUY_SHARE_TOO_HIGH",
                          "More than 60% expected to buy. First tests usually show 5% to 20%."))
    if inp.budget is not None and inp.customers_per_month is not None:
        if money_needed(inp.customers_per_month, rules, is_lean_digital=inp.is_lean_digital) > 2 * inp.budget:
            flags.append(Flag("BUDGET_TOO_LOW", "Money needed is more than double the budget."))
    if inp.competition == "none":
        flags.append(Flag("NO_COMPETITION", "No competitors often means no proven demand."))
    return flags


def unfilled_inputs(inp):
    names = {
        "price": inp.price, "cost per unit": inp.cost_per_unit, "budget": inp.budget,
        "customers per month": inp.customers_per_month, "buy share": inp.buy_share,
        "competition": inp.competition, "proof": inp.proof,
    }
    return [name for name, value in names.items() if value is None]


def confidence_level(filled_count, flag_count):
    if flag_count >= 2 or filled_count < 4:
        return "Low"
    if filled_count >= 6 and flag_count == 0:
        return "High"
    return "Medium"


def score_potential(inp, market_price=None, rules=RULES):
    dims = {
        "margin": margin_score(inp.price, inp.cost_per_unit, rules),
        "demand": demand_score(inp.buy_share, rules),
        "competition": competition_score(inp.competition, rules),
        "affordability": affordability_score(
            inp.budget,
            inp.customers_per_month,
            rules,
            is_lean_digital=inp.is_lean_digital,
        ),
        "proof": proof_score(inp.proof, rules),
    }
    weighted = sum(dims[name] * rules["weights"][name] for name in dims)

    flags = reality_flags(inp, market_price, rules)
    penalty = min(rules["flag_penalty_max"], rules["flag_penalty_each"] * len(flags))
    total = _round(_clamp(weighted - penalty, 0, 100))

    unfilled = unfilled_inputs(inp)
    return PotentialResult(
        total_score=total,
        band=band_for(total, rules),
        confidence=confidence_level(7 - len(unfilled), len(flags)),
        dimensions={k: round(v, 1) for k, v in dims.items()},
        flags=flags,
        unfilled=unfilled,
        penalty=penalty,
    )
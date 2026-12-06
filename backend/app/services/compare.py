"""Step 3 competitor comparison. Pure functions, no database access (sections 6.3, 6.5, 20.6)."""
from dataclasses import dataclass, field
from typing import Optional

FRESHNESS_LABELS = {
    1: "3 or more days",
    2: "Within 2 days",
    3: "Harvested today",
}
DELIVERY_LABELS = {
    1: "None",
    2: "Fixed weekly slot",
    3: "On demand",
}
LOCAL_LABELS = {
    True: "Yes",
    False: "No",
}

MAX_COMPETITORS = 5
EPS = 1e-9


@dataclass
class CompetitorItem:
    name: Optional[str] = None
    website_url: Optional[str] = None
    price: Optional[float] = None
    freshness_level: Optional[int] = None   # 1..3 or None
    delivery_level: Optional[int] = None    # 1..3 or None
    local_sourcing: Optional[bool] = None   # True/False or None

    def is_blank(self) -> bool:
        return (
            not (self.name or "").strip()
            and not (self.website_url or "").strip()
            and self.price is None
            and self.freshness_level is None
            and self.delivery_level is None
            and self.local_sourcing is None
        )


@dataclass
class OfferItem:
    price: Optional[float] = None
    price_max: Optional[float] = None
    freshness_level: Optional[int] = None
    delivery_level: Optional[int] = None
    local_sourcing: Optional[bool] = None


@dataclass
class ComparisonPoint:
    key: str            # price | freshness | delivery | local
    label: str
    status: str         # win | equal | loss | not_filled
    own_display: str
    competitor_display: str


@dataclass
class CompareFlag:
    code: str
    message: str


@dataclass
class CompareResult:
    points: list[ComparisonPoint] = field(default_factory=list)
    wins: int = 0
    comparable: int = 0
    verdict: str = "Not enough data"
    flags: list[CompareFlag] = field(default_factory=list)
    ignored_blank_rows: int = 0
    typical_market_price: Optional[float] = None


def median_price(prices: list[float]) -> Optional[float]:
    valid = sorted(p for p in prices if p is not None and p > 0)
    if not valid:
        return None
    mid = len(valid) // 2
    if len(valid) % 2 == 1:
        return round(valid[mid], 2)
    return round((valid[mid - 1] + valid[mid]) / 2, 2)


def _fmt_price(value: Optional[float]) -> str:
    if value is None:
        return "Not filled"
    if float(value).is_integer():
        return f"₹{int(value)}"
    return f"₹{value:.2f}"


def _compare_avg(own_val: Optional[float], comp_vals: list[float]) -> str:
    if own_val is None or not comp_vals:
        return "not_filled"
    avg = sum(comp_vals) / len(comp_vals)
    if own_val > avg + EPS:
        return "win"
    if own_val < avg - EPS:
        return "loss"
    return "equal"


def compare_competitors(
    competitors: list[CompetitorItem],
    offer: OfferItem,
) -> CompareResult:
    active = [c for c in competitors if not c.is_blank()]
    ignored_blank = len(competitors) - len(active)

    comp_prices = [c.price for c in active if c.price is not None]
    comp_fresh = [c.freshness_level for c in active if c.freshness_level is not None]
    comp_deliv = [c.delivery_level for c in active if c.delivery_level is not None]
    comp_local = [1.0 if c.local_sourcing else 0.0 for c in active if c.local_sourcing is not None]

    # Price: supports single price or [price..price_max] range
    has_range = (
        offer.price is not None
        and offer.price_max is not None
        and offer.price_max > offer.price
    )
    if offer.price is None or not comp_prices:
        price_status = "not_filled"
    elif has_range:
        if offer.price_max < min(comp_prices):
            price_status = "win"
        elif offer.price <= max(comp_prices):
            price_status = "equal"
        else:
            price_status = "loss"
    elif offer.price < min(comp_prices):
        price_status = "win"
    elif offer.price <= max(comp_prices):
        price_status = "equal"
    else:
        price_status = "loss"

    own_price_display = (
        f"{_fmt_price(offer.price)}–{_fmt_price(offer.price_max)}"
        if has_range
        else _fmt_price(offer.price)
    )

    price_range_str = (
        "Not filled"
        if not comp_prices
        else (_fmt_price(min(comp_prices)) if min(comp_prices) == max(comp_prices)
              else f"{_fmt_price(min(comp_prices))}–{_fmt_price(max(comp_prices))}")
    )

    fresh_status = _compare_avg(offer.freshness_level, comp_fresh)
    deliv_status = _compare_avg(offer.delivery_level, comp_deliv)
    local_val = None if offer.local_sourcing is None else (1.0 if offer.local_sourcing else 0.0)
    local_status = _compare_avg(local_val, comp_local)

    fresh_comp_str = (
        "Not filled" if not comp_fresh
        else f"Avg {round(sum(comp_fresh) / len(comp_fresh), 1)}/3"
    )
    deliv_comp_str = (
        "Not filled" if not comp_deliv
        else f"Avg {round(sum(comp_deliv) / len(comp_deliv), 1)}/3"
    )
    local_comp_str = (
        "Not filled" if not comp_local
        else f"{int(sum(comp_local))} of {len(comp_local)} local"
    )

    points = [
        ComparisonPoint(
            key="price",
            label="Price",
            status=price_status,
            own_display=own_price_display,
            competitor_display=price_range_str,
        ),
        ComparisonPoint(
            key="freshness",
            label="Freshness / quality",
            status=fresh_status,
            own_display=FRESHNESS_LABELS.get(offer.freshness_level, "Not filled"),
            competitor_display=fresh_comp_str,
        ),
        ComparisonPoint(
            key="delivery",
            label="Delivery",
            status=deliv_status,
            own_display=DELIVERY_LABELS.get(offer.delivery_level, "Not filled"),
            competitor_display=deliv_comp_str,
        ),
        ComparisonPoint(
            key="local",
            label="Local sourcing",
            status=local_status,
            own_display=LOCAL_LABELS.get(offer.local_sourcing, "Not filled"),
            competitor_display=local_comp_str,
        ),
    ]

    comparable = sum(1 for p in points if p.status != "not_filled")
    wins = sum(1 for p in points if p.status == "win")

    if comparable < 2:
        verdict = "Not enough data"
    elif wins >= 3:
        verdict = "Strong edge"
    elif wins == 2:
        verdict = "Even match"
    else:
        verdict = "Hard to compete"

    flags: list[CompareFlag] = []
    rep_price = (
        (offer.price + offer.price_max) / 2
        if has_range
        else offer.price
    )
    if rep_price is not None and comp_prices and rep_price < 0.70 * min(comp_prices):
        flags.append(CompareFlag(
            code="PRICE_BELOW_CHEAPEST_30",
            message="Price is more than 30% below the cheapest competitor.",
        ))
    if wins == 4:
        flags.append(CompareFlag(
            code="WINS_ALL_FOUR",
            message="Idea wins on all four comparison points.",
        ))

    if flags:
        verdict = "Check your claims"

    return CompareResult(
        points=points,
        wins=wins,
        comparable=comparable,
        verdict=verdict,
        flags=flags,
        ignored_blank_rows=ignored_blank,
        typical_market_price=median_price(comp_prices),
    )

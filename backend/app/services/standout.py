"""Step 3b Stand out service and seed library (sections 19, 20.5)."""
import threading
from dataclasses import dataclass, field
from math import floor
from typing import Optional

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.standout import ImprovementIdea

STANDOUT_RULES = {
    "points_cap": 15,
    "score_factor": 0.5,
    "score_cap": 95,
    "uniqueness_base": 35,
    "uniqueness_per_point": 4,
    "hard_to_copy_bonus": 2,
    "default_one_time_budget": 30_000,
    "default_monthly_budget": 5_000,
}

# Ten food-and-grocery improvement ideas from requirements section 19.4
FOOD_GROCERY_SEED = [
    {
        "business_type": "Food and grocery",
        "goal": "Quality",
        "title": "Harvest-to-door promise",
        "what_to_do": "Deliver within 12 hours of harvest and print the harvest date on every box",
        "why_text": "Competitors deliver produce 2 to 3 days old (Step 3 source).",
        "effort": 2,
        "one_time_cost": 5000,
        "monthly_cost": 0,
        "points": 4,
        "needs_proof": True,
        "hard_to_copy": True,
    },
    {
        "business_type": "Food and grocery",
        "goal": "Convenience",
        "title": "Skip or pause any week",
        "what_to_do": "Customers skip a week in two taps, no penalty",
        "why_text": "Busy families hesitate to subscribe when they cannot pause deliveries.",
        "effort": 1,
        "one_time_cost": 0,
        "monthly_cost": 0,
        "points": 3,
        "needs_proof": False,
        "hard_to_copy": False,
    },
    {
        "business_type": "Food and grocery",
        "goal": "Trust",
        "title": "Name the farm",
        "what_to_do": "Farmer name and a QR story page on every box",
        "why_text": "Real farm names build trust that anonymous app listings cannot match.",
        "effort": 1,
        "one_time_cost": 3000,
        "monthly_cost": 0,
        "points": 3,
        "needs_proof": True,
        "hard_to_copy": True,
    },
    {
        "business_type": "Food and grocery",
        "goal": "Convenience",
        "title": "Pick your own box",
        "what_to_do": "Customers choose 8 of 12 vegetables each week",
        "why_text": "Reducing unwanted vegetables cuts waste and boosts repeat orders.",
        "effort": 3,
        "one_time_cost": 10000,
        "monthly_cost": 0,
        "points": 4,
        "needs_proof": False,
        "hard_to_copy": False,
    },
    {
        "business_type": "Food and grocery",
        "goal": "Price",
        "title": "Starter price",
        "what_to_do": "First month at 200 rupees, then 250",
        "why_text": "Helps price-sensitive buyers try your box when cheaper stalls exist (Step 3 source).",
        "effort": 1,
        "one_time_cost": 0,
        "monthly_cost": 4000,
        "points": 3,
        "needs_proof": False,
        "hard_to_copy": False,
    },
    {
        "business_type": "Food and grocery",
        "goal": "Growth",
        "title": "Referral reward",
        "what_to_do": "A free box after three friends subscribe",
        "why_text": "Word-of-mouth referrals lower customer acquisition cost.",
        "effort": 1,
        "one_time_cost": 0,
        "monthly_cost": 2000,
        "points": 2,
        "needs_proof": False,
        "hard_to_copy": False,
    },
    {
        "business_type": "Food and grocery",
        "goal": "Growth",
        "title": "Apartment society partnerships",
        "what_to_do": "One delivery day per housing society with a society contact",
        "why_text": "Drop-off by apartment complex cuts delivery cost and builds local word of mouth.",
        "effort": 2,
        "one_time_cost": 0,
        "monthly_cost": 0,
        "points": 4,
        "needs_proof": False,
        "hard_to_copy": True,
    },
    {
        "business_type": "Food and grocery",
        "goal": "Trust",
        "title": "Money-back freshness guarantee",
        "what_to_do": "Refund any box that is not fresh",
        "why_text": "Removes first-order risk when buyers compare you with familiar stalls.",
        "effort": 2,
        "one_time_cost": 0,
        "monthly_cost": 3000,
        "points": 4,
        "needs_proof": True,
        "hard_to_copy": False,
    },
    {
        "business_type": "Food and grocery",
        "goal": "Quality",
        "title": "Weekly recipe card",
        "what_to_do": "A simple recipe using that week's vegetables",
        "why_text": "Turns unfamiliar local vegetables into an easy dinner.",
        "effort": 1,
        "one_time_cost": 0,
        "monthly_cost": 2000,
        "points": 2,
        "needs_proof": False,
        "hard_to_copy": False,
    },
    {
        "business_type": "Food and grocery",
        "goal": "Trust",
        "title": "Return-and-reuse crates",
        "what_to_do": "Collect the crate on the next delivery",
        "why_text": "Cuts packaging waste and locks in repeat weekly deliveries.",
        "effort": 3,
        "one_time_cost": 20000,
        "monthly_cost": 0,
        "points": 2,
        "needs_proof": True,
        "hard_to_copy": True,
    },
]

# Step 3 comparison keys that map to Step 3b goals
STEP3_POINT_TO_GOAL = {
    "price": "Price",
    "freshness": "Quality",
    "delivery": "Convenience",
    "local": "Trust",
}


@dataclass
class StandoutItem:
    title: str
    points: int = 0
    one_time_cost: float = 0
    monthly_cost: float = 0
    needs_proof: bool = False
    hard_to_copy: bool = False
    proven: bool = False
    is_custom: bool = False


@dataclass
class StandoutWarning:
    code: str
    message: str


@dataclass
class StandoutResult:
    points_counted: int
    current_score: int
    new_score: int
    uniqueness: int
    one_time_cost: float
    monthly_cost: float
    warnings: list[StandoutWarning] = field(default_factory=list)


def format_inr(amount: float) -> str:
    """Format a rupee number using Indian grouping (e.g. 2,10,000)."""
    n = int(round(amount))
    sign = "-" if n < 0 else ""
    s = str(abs(n))
    if len(s) <= 3:
        return f"{sign}{s}"
    last3 = s[-3:]
    rest = s[:-3]
    groups = []
    while len(rest) > 2:
        groups.append(rest[-2:])
        rest = rest[:-2]
    if rest:
        groups.append(rest)
    return f"{sign}{','.join(reversed(groups))},{last3}"


_SEED_LOCK = threading.Lock()


def ensure_seeded(db: Session) -> None:
    """Insert the 10 food-and-grocery library ideas if missing (thread-safe)."""
    if db.scalar(select(ImprovementIdea.id).limit(1)) is not None:
        return
    with _SEED_LOCK:
        existing = set(
            db.execute(
                select(ImprovementIdea.business_type, ImprovementIdea.title)
            ).all()
        )
        added = False
        for row in FOOD_GROCERY_SEED:
            if (row["business_type"], row["title"]) not in existing:
                db.add(ImprovementIdea(**row))
                added = True
        if added:
            db.commit()


def weak_goals_from_compare(points: list) -> set[str]:
    """Return Step 3b goals where Step 3 says loss or equal."""
    weak = set()
    for p in points:
        key = p.key if hasattr(p, "key") else p["key"]
        status = p.status if hasattr(p, "status") else p["status"]
        if status in ("loss", "equal") and key in STEP3_POINT_TO_GOAL:
            weak.add(STEP3_POINT_TO_GOAL[key])
    return weak


def order_suggestions(ideas: list[ImprovementIdea], weak_goals: set[str]) -> list[ImprovementIdea]:
    """Show first the ideas whose goal matches where Step 3 says loss or equal."""
    return sorted(ideas, key=lambda idea: (0 if idea.goal in weak_goals else 1, idea.id))


def where_you_stand(compare_points: list) -> dict:
    """Build the 'Where you stand' summary from Step 3 comparison points."""
    by_key = {p.key: p.status for p in compare_points}
    return {
        "quality": by_key.get("freshness", "not_filled"),
        "convenience": by_key.get("delivery", "not_filled"),
        "price": by_key.get("price", "not_filled"),
        "local": by_key.get("local", "not_filled"),
    }


def evaluate_standout(
    items: list[StandoutItem],
    current_score: int = 76,
    one_time_budget: Optional[float] = 30_000,
    monthly_budget: Optional[float] = 5_000,
    rules: dict = STANDOUT_RULES,
) -> StandoutResult:
    library_items = [it for it in items if not it.is_custom]

    raw_points = sum(
        it.points for it in library_items if (not it.needs_proof or it.proven)
    )
    points_counted = min(rules["points_cap"], raw_points)

    boost = int(floor(points_counted * rules["score_factor"] + 0.5))
    new_score = min(rules["score_cap"], current_score + boost)

    counted_hard_to_copy = sum(
        1 for it in library_items
        if it.hard_to_copy and (not it.needs_proof or it.proven)
    )
    uniqueness = min(
        rules["score_cap"],
        rules["uniqueness_base"]
        + rules["uniqueness_per_point"] * points_counted
        + rules["hard_to_copy_bonus"] * counted_hard_to_copy,
    )

    one_time_cost = sum(it.one_time_cost for it in items)
    monthly_cost = sum(it.monthly_cost for it in items)

    warnings: list[StandoutWarning] = []
    if len(items) == 0:
        warnings.append(StandoutWarning(
            "NOTHING_PICKED",
            "Nothing picked yet. Add at least one way to stand out.",
        ))
    if len(items) > 4:
        warnings.append(StandoutWarning(
            "TOO_MANY_IDEAS",
            "More than 4 ideas chosen. Pick your top three first so your plan stays focused.",
        ))
    if one_time_budget is not None and one_time_cost > one_time_budget:
        diff = format_inr(one_time_cost - one_time_budget)
        warnings.append(StandoutWarning(
            "OVER_ONE_TIME_BUDGET",
            f"Over one-time budget by ₹{diff}.",
        ))
    if monthly_budget is not None and monthly_cost > monthly_budget:
        diff = format_inr(monthly_cost - monthly_budget)
        warnings.append(StandoutWarning(
            "OVER_MONTHLY_BUDGET",
            f"Over monthly budget by ₹{diff}.",
        ))
    if any(it.needs_proof and not it.proven for it in library_items):
        warnings.append(StandoutWarning(
            "UNPROVEN_PROMISES",
            "Some promises are not proven yet. Tick \"I can prove this\" or they add no points.",
        ))
    if len(library_items) > 0 and not any(it.hard_to_copy for it in library_items):
        warnings.append(StandoutWarning(
            "NO_HARD_TO_COPY",
            "None of your chosen ideas is hard to copy.",
        ))

    return StandoutResult(
        points_counted=points_counted,
        current_score=current_score,
        new_score=new_score,
        uniqueness=uniqueness,
        one_time_cost=one_time_cost,
        monthly_cost=monthly_cost,
        warnings=warnings,
    )

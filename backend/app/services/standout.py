"""Step 3b Stand out service and seed library (sections 19, 20.5)."""
import threading
from dataclasses import dataclass, field
from math import floor
from typing import Optional

from sqlalchemy import func, select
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

CATEGORY_STANDOUT_SEEDS = [
    # App or software
    {"business_type": "App or software", "goal": "Convenience", "title": "60-second self-serve onboarding", "what_to_do": "Let users connect WhatsApp/data and test live in under a minute", "why_text": "Most SMB software requires slow sales demos before users see value.", "effort": 2, "one_time_cost": 12000, "monthly_cost": 1000, "points": 4, "needs_proof": True, "hard_to_copy": False},
    {"business_type": "App or software", "goal": "Quality", "title": "WhatsApp-first daily alerts", "what_to_do": "Send automated updates and payment links directly inside WhatsApp", "why_text": "Customers and staff open WhatsApp daily without learning another app.", "effort": 2, "one_time_cost": 8000, "monthly_cost": 1500, "points": 4, "needs_proof": False, "hard_to_copy": True},
    {"business_type": "App or software", "goal": "Price", "title": "No per-seat pricing tier", "what_to_do": "Include whole clinic or team under one flat monthly fee", "why_text": "Removes hesitation when adding receptionists or partners.", "effort": 1, "one_time_cost": 0, "monthly_cost": 1000, "points": 3, "needs_proof": False, "hard_to_copy": False},
    {"business_type": "App or software", "goal": "Trust", "title": "Instant data export & uptime SLA", "what_to_do": "One-click CSV/PDF backup plus 99.9% uptime status badge", "why_text": "Reassures small businesses that they never get locked into a new tool.", "effort": 1, "one_time_cost": 3000, "monthly_cost": 500, "points": 3, "needs_proof": True, "hard_to_copy": False},
    {"business_type": "App or software", "goal": "Growth", "title": "Powered-by referral link", "what_to_do": "Add a subtle 'Book via ...' link on customer notifications", "why_text": "Turns every end-user notification into free word-of-mouth acquisition.", "effort": 1, "one_time_cost": 1000, "monthly_cost": 0, "points": 3, "needs_proof": False, "hard_to_copy": True},
    # Education
    {"business_type": "Education", "goal": "Quality", "title": "Live micro-cohort practice rooms", "what_to_do": "Daily 15-minute small-group speaking or problem drills with instant feedback", "why_text": "Active practice outperforms passive video lectures where learners drop out.", "effort": 2, "one_time_cost": 6000, "monthly_cost": 2500, "points": 4, "needs_proof": True, "hard_to_copy": True},
    {"business_type": "Education", "goal": "Trust", "title": "Regional & Hinglish bridge support", "what_to_do": "Explain tricky concepts using Hindi/regional examples before English drills", "why_text": "Helps Tier-2 learners overcome hesitation much faster than English-only apps.", "effort": 1, "one_time_cost": 3000, "monthly_cost": 1000, "points": 4, "needs_proof": False, "hard_to_copy": True},
    {"business_type": "Education", "goal": "Convenience", "title": "Flexible evening & weekend slots", "what_to_do": "Run short 15-minute slots from 7 AM to 10 PM so students never miss", "why_text": "Fixed batch timings clash with college classes and part-time work.", "effort": 2, "one_time_cost": 0, "monthly_cost": 2000, "points": 3, "needs_proof": False, "hard_to_copy": False},
    {"business_type": "Education", "goal": "Price", "title": "7-day free trial pass", "what_to_do": "Let students try 3 live sessions free before paying monthly", "why_text": "Lowers upfront skepticism around online courses.", "effort": 1, "one_time_cost": 0, "monthly_cost": 1500, "points": 3, "needs_proof": False, "hard_to_copy": False},
    {"business_type": "Education", "goal": "Growth", "title": "Campus ambassador & referral credit", "what_to_do": "Give 1 free month for every 3 college classmates who join", "why_text": "Peers study together and lower customer acquisition cost inside colleges.", "effort": 1, "one_time_cost": 1500, "monthly_cost": 1000, "points": 3, "needs_proof": False, "hard_to_copy": True},
    # Services (works smoothly for venues, studios, clinics, arenas, and local services)
    {"business_type": "Services", "goal": "Convenience", "title": "Zero-wait online slot booking", "what_to_do": "Let customers reserve an exact time slot or station in 2 taps on WhatsApp", "why_text": "Eliminates walk-in waiting and queues during peak evening/weekend hours.", "effort": 2, "one_time_cost": 4000, "monthly_cost": 1000, "points": 4, "needs_proof": True, "hard_to_copy": True},
    {"business_type": "Services", "goal": "Trust", "title": "Transparent service & quality scorecard", "what_to_do": "Publish clear specs, hygiene/maintenance checks, and upfront pricing with zero hidden fees", "why_text": "Builds immediate trust over informal local operators.", "effort": 1, "one_time_cost": 2000, "monthly_cost": 500, "points": 3, "needs_proof": False, "hard_to_copy": False},
    {"business_type": "Services", "goal": "Quality", "title": "Signature Pro Experience standard", "what_to_do": "Standardize every station/visit with a 12-point setup and quality checklist", "why_text": "Delivers consistently premium quality that justifies above-average pricing.", "effort": 2, "one_time_cost": 8000, "monthly_cost": 1500, "points": 4, "needs_proof": True, "hard_to_copy": True},
    {"business_type": "Services", "goal": "Price", "title": "Multi-session prepaid member pass", "what_to_do": "Bundle monthly hours or visits at 20% off walk-in rates", "why_text": "Locks in upfront cash flow and keeps regular buyers coming back.", "effort": 1, "one_time_cost": 0, "monthly_cost": 1000, "points": 3, "needs_proof": False, "hard_to_copy": False},
    {"business_type": "Services", "goal": "Growth", "title": "Campus, club & local group tie-up", "what_to_do": "Run group bookings, college events, or recurring passes for local communities", "why_text": "Fills off-peak weekday hours and drives low-cost group word of mouth.", "effort": 2, "one_time_cost": 2000, "monthly_cost": 1000, "points": 4, "needs_proof": False, "hard_to_copy": True},
    # Retail and shops
    {"business_type": "Retail and shops", "goal": "Quality", "title": "Clean-label & batch quality seal", "what_to_do": "Print ingredient sourcing and batch date clearly on every pack", "why_text": "Builds buyer trust over unbranded or filler-heavy alternatives.", "effort": 2, "one_time_cost": 6000, "monthly_cost": 1000, "points": 4, "needs_proof": True, "hard_to_copy": True},
    {"business_type": "Retail and shops", "goal": "Convenience", "title": "Same-day local dispatch + auto-reorder", "what_to_do": "Deliver within 24 hours locally with 1-tap WhatsApp repeat ordering", "why_text": "Makes replenishment effortless once customers finish a pack.", "effort": 2, "one_time_cost": 3000, "monthly_cost": 2000, "points": 3, "needs_proof": False, "hard_to_copy": False},
    {"business_type": "Retail and shops", "goal": "Price", "title": "Starter trial pack", "what_to_do": "Offer a low-cost ₹99 mini pack so buyers test before buying full size", "why_text": "Overcomes first-time brand hesitation online and in stores.", "effort": 1, "one_time_cost": 4000, "monthly_cost": 1500, "points": 3, "needs_proof": False, "hard_to_copy": False},
    {"business_type": "Retail and shops", "goal": "Trust", "title": "Free sample-to-refund guarantee", "what_to_do": "Full refund if the product isn't liked within 7 days", "why_text": "Removes buyer risk compared to established retail brands.", "effort": 1, "one_time_cost": 0, "monthly_cost": 2000, "points": 3, "needs_proof": True, "hard_to_copy": False},
    {"business_type": "Retail and shops", "goal": "Growth", "title": "Boutique & specialty partner shelf", "what_to_do": "Place counter display stands in 10 neighborhood specialty shops", "why_text": "Physical discovery builds credibility alongside D2C orders.", "effort": 2, "one_time_cost": 8000, "monthly_cost": 1500, "points": 4, "needs_proof": False, "hard_to_copy": True},
    # Health and wellness
    {"business_type": "Health and wellness", "goal": "Quality", "title": "Personal baseline & progress tracking", "what_to_do": "Record weekly wellness/fitness milestones for every member", "why_text": "Visible progress keeps members renewing month after month.", "effort": 2, "one_time_cost": 4000, "monthly_cost": 1000, "points": 4, "needs_proof": True, "hard_to_copy": True},
    {"business_type": "Health and wellness", "goal": "Convenience", "title": "Hybrid offline + online backup", "what_to_do": "Let members join live online whenever they miss an in-person session", "why_text": "Eliminates missed sessions due to rain, traffic, or work travel.", "effort": 1, "one_time_cost": 2000, "monthly_cost": 500, "points": 3, "needs_proof": False, "hard_to_copy": False},
    {"business_type": "Health and wellness", "goal": "Trust", "title": "Certified coach & first-week trial", "what_to_do": "Show verified trainer credentials and offer 3-day paid trial credit", "why_text": "Health buyers want proven safety and coaching credibility first.", "effort": 1, "one_time_cost": 1500, "monthly_cost": 1000, "points": 4, "needs_proof": True, "hard_to_copy": True},
    {"business_type": "Health and wellness", "goal": "Growth", "title": "Buddy pass monthly invite", "what_to_do": "Each member can bring 1 friend free every Saturday", "why_text": "People stick to wellness habits with friends, driving warm referrals.", "effort": 1, "one_time_cost": 0, "monthly_cost": 1000, "points": 3, "needs_proof": False, "hard_to_copy": False},
    # Travel and tourism
    {"business_type": "Travel and tourism", "goal": "Quality", "title": "Verified local host curation", "what_to_do": "Train 5 local hosts on cleanliness, food hygiene, and storytelling", "why_text": "Authentic curated hosts cannot be replicated by generic aggregator listings.", "effort": 2, "one_time_cost": 8000, "monthly_cost": 1500, "points": 4, "needs_proof": True, "hard_to_copy": True},
    {"business_type": "Travel and tourism", "goal": "Convenience", "title": "All-inclusive door-to-door itinerary", "what_to_do": "Include pickup, meals, and activities in one single WhatsApp pass", "why_text": "Busy city groups prefer zero planning overhead.", "effort": 2, "one_time_cost": 3000, "monthly_cost": 1000, "points": 3, "needs_proof": False, "hard_to_copy": False},
    {"business_type": "Travel and tourism", "goal": "Trust", "title": "Flexible reschedule & transparent safety", "what_to_do": "Free date change up to 48 hours prior plus emergency contact card", "why_text": "Reduces booking hesitation for weekend trips.", "effort": 1, "one_time_cost": 1000, "monthly_cost": 500, "points": 3, "needs_proof": False, "hard_to_copy": False},
    # Fashion and clothing
    {"business_type": "Fashion and clothing", "goal": "Quality", "title": "Custom fit guarantee", "what_to_do": "Include free doorstep/local alteration on first order within 7 days", "why_text": "Fixes sizing returns that hurt online apparel sellers.", "effort": 2, "one_time_cost": 5000, "monthly_cost": 2000, "points": 4, "needs_proof": True, "hard_to_copy": True},
    {"business_type": "Fashion and clothing", "goal": "Trust", "title": "Artisan & fabric origin tag", "what_to_do": "Include fabric care card + weaver/tailor story in every parcel", "why_text": "Justifies premium pricing over mass-market fast fashion.", "effort": 1, "one_time_cost": 2500, "monthly_cost": 500, "points": 3, "needs_proof": False, "hard_to_copy": True},
    {"business_type": "Fashion and clothing", "goal": "Convenience", "title": "Try-two-sizes delivery option", "what_to_do": "Deliver two adjacent sizes locally and take one back on the spot", "why_text": "Eliminates sizing anxiety for made-to-order or boutique pieces.", "effort": 2, "one_time_cost": 2000, "monthly_cost": 1500, "points": 3, "needs_proof": False, "hard_to_copy": False},
    # Other
    {"business_type": "Other", "goal": "Quality", "title": "Signature quality checklist", "what_to_do": "Standardize a documented 5-step quality check for every order", "why_text": "Consistent quality builds repeat buyers in any niche.", "effort": 1, "one_time_cost": 2000, "monthly_cost": 500, "points": 3, "needs_proof": False, "hard_to_copy": False},
    {"business_type": "Other", "goal": "Convenience", "title": "WhatsApp quick-booking & support", "what_to_do": "Let customers book, track, or reorder in 2 WhatsApp taps", "why_text": "Lowers friction without building a complex custom app first.", "effort": 1, "one_time_cost": 3000, "monthly_cost": 500, "points": 3, "needs_proof": False, "hard_to_copy": False},
    {"business_type": "Other", "goal": "Price", "title": "Starter intro offer", "what_to_do": "Offer a discounted first month or starter bundle for early adopters", "why_text": "Helps win the first 25 paying customers quickly.", "effort": 1, "one_time_cost": 0, "monthly_cost": 1500, "points": 3, "needs_proof": False, "hard_to_copy": False},
    {"business_type": "Other", "goal": "Trust", "title": "First-order satisfaction promise", "what_to_do": "Refund or redo any first order that misses the promised standard", "why_text": "Removes buyer risk when testing an unfamiliar brand.", "effort": 1, "one_time_cost": 0, "monthly_cost": 1500, "points": 4, "needs_proof": True, "hard_to_copy": False},
    {"business_type": "Other", "goal": "Growth", "title": "Partner & referral loop", "what_to_do": "Reward existing buyers with credit for each referred paying customer", "why_text": "Lowers marketing spend as satisfied customers spread the word.", "effort": 1, "one_time_cost": 1000, "monthly_cost": 1000, "points": 3, "needs_proof": False, "hard_to_copy": True},
]

ALL_STANDOUT_SEEDS = FOOD_GROCERY_SEED + CATEGORY_STANDOUT_SEEDS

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


_STALE_SERVICE_TITLES = {
    "Doorstep 30-min arrival window",
    "Before/after digital checklist",
    "Certified standard toolkit",
    "Multi-visit monthly bundle",
    "Tech park & society bulk tie-up",
}


def ensure_seeded(db: Session) -> None:
    """Insert built-in standout library ideas per category if missing (thread-safe)."""
    with _SEED_LOCK:
        existing = set(
            db.execute(
                select(ImprovementIdea.business_type, ImprovementIdea.title)
            ).all()
        )
        changed = False
        # Deactivate legacy doorstep-specific Services titles so venue/general services aren't cluttered
        stale_rows = db.scalars(
            select(ImprovementIdea).where(
                ImprovementIdea.business_type == "Services",
                ImprovementIdea.title.in_(_STALE_SERVICE_TITLES),
                ImprovementIdea.active == True,  # noqa: E712
            )
        ).all()
        for r in stale_rows:
            r.active = False
            changed = True

        for row in ALL_STANDOUT_SEEDS:
            if (row["business_type"], row["title"]) not in existing:
                db.add(ImprovementIdea(**row))
                changed = True
        if changed:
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

from typing import Optional

from fastapi import APIRouter, Body, Depends
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.database import get_db
from app.deps import current_user
from app.models import User, PricingPlan, StartupCost, PlanItem, ImprovementIdea, Assessment, Competitor
from app.routers.ideas import own_idea
from app.schemas.pricing import (
    AiPricingSuggestIn,
    AiPricingSuggestOut,
    PricingIn,
    PricingOut,
    StartupCostItemIn,
)
from app.services.gemini_ranges import suggest_pricing_setup
from app.services.pricing import (
    DEFAULT_STARTUP_ITEMS,
    calculate_pricing,
    calculate_sensitivity,
    run_monte_carlo_simulation,
)

router = APIRouter(prefix="/api/ideas", tags=["pricing"])


def _step3b_handoff(idea_id: int, db: Session) -> tuple[list[StartupCostItemIn], float]:
    rows = db.scalars(
        select(PlanItem).where(PlanItem.idea_id == idea_id).order_by(PlanItem.id)
    ).all()
    if not rows:
        return [], 0.0

    lib_ids = [r.library_idea_id for r in rows if r.library_idea_id is not None]
    lib_titles = {}
    if lib_ids:
        for lib in db.scalars(select(ImprovementIdea).where(ImprovementIdea.id.in_(lib_ids))).all():
            lib_titles[lib.id] = lib.title

    items: list[StartupCostItemIn] = []
    monthly_total = 0.0
    for r in rows:
        monthly_total += float(r.monthly_cost or 0)
        if r.one_time_cost and r.one_time_cost > 0:
            name = r.custom_name if r.library_idea_id is None else lib_titles.get(r.library_idea_id, "Stand out")
            items.append(StartupCostItemIn(
                item=name or "Stand out",
                amount=float(r.one_time_cost),
                source="Stand out",
            ))
    return items, round(monthly_total, 2)


def _to_out(
    *,
    has_saved_plan: bool,
    plan_id: int | None,
    quality_option: str,
    pricing_model: str | None = None,
    model_extras: dict | None = None,
    final_price: float,
    cost_per_unit: float,
    fixed_monthly_cost: float,
    monthly_growth: float,
    startup_items: list[StartupCostItemIn],
    step3b_items: list[StartupCostItemIn],
    step3b_monthly: float,
    step2: Assessment | None = None,
    created_at=None,
) -> PricingOut:
    startup_total = sum(it.amount for it in startup_items)
    res = calculate_pricing(
        final_price=final_price,
        cost_per_unit=cost_per_unit,
        fixed_monthly_cost=fixed_monthly_cost,
        monthly_growth=monthly_growth,
        startup_total=startup_total,
    )
    return PricingOut(
        has_saved_plan=has_saved_plan,
        id=plan_id,
        quality_option=quality_option,
        pricing_model=pricing_model,
        model_extras=model_extras,
        final_price=final_price,
        cost_per_unit=cost_per_unit,
        fixed_monthly_cost=fixed_monthly_cost,
        monthly_growth=monthly_growth,
        startup_items=startup_items,
        startup_total=res.startup_total,
        profit_per_unit=res.profit_per_unit,
        impossible=res.impossible,
        message=res.message,
        break_even_units=res.break_even_units,
        first_profit_month=res.first_profit_month,
        payback_month=res.payback_month,
        cash_needed=res.cash_needed,
        timeline=[
            {
                "month": pt.month,
                "units": pt.units,
                "monthly_profit": pt.monthly_profit,
                "cumulative_net": pt.cumulative_net,
            }
            for pt in res.timeline
        ],
        sensitivity=calculate_sensitivity(
            final_price=final_price,
            cost_per_unit=cost_per_unit,
            fixed_monthly_cost=fixed_monthly_cost,
            monthly_growth=monthly_growth,
            startup_total=startup_total,
        ),
        monte_carlo=run_monte_carlo_simulation(
            final_price=final_price,
            cost_per_unit=cost_per_unit,
            fixed_monthly_cost=fixed_monthly_cost,
            monthly_growth=monthly_growth,
            startup_total=startup_total,
        ),
        step3b_startup_items=step3b_items,
        step3b_monthly_cost=step3b_monthly,
        step2_price=step2.price if step2 else None,
        step2_cost_per_unit=step2.cost_per_unit if step2 else None,
        step2_budget=step2.budget if step2 else None,
        step2_customers_per_month=step2.customers_per_month if step2 else None,
        step2_buy_share=step2.buy_share if step2 else None,
        step2_market_price=step2.market_price if step2 else None,
        created_at=created_at,
    )


@router.get("/{idea_id}/pricing", response_model=PricingOut)
def get_pricing(
    idea_id: int,
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
):
    idea = own_idea(idea_id, user, db)
    step3b_items, step3b_monthly = _step3b_handoff(idea_id, db)
    step2 = db.scalars(
        select(Assessment).where(Assessment.idea_id == idea_id).order_by(Assessment.id.desc())
    ).first()

    latest = db.scalars(
        select(PricingPlan).where(PricingPlan.idea_id == idea_id).order_by(PricingPlan.id.desc())
    ).first()

    if latest:
        cost_rows = db.scalars(
            select(StartupCost).where(StartupCost.pricing_plan_id == latest.id).order_by(StartupCost.id)
        ).all()
        items = [StartupCostItemIn(item=c.item, amount=c.amount, source=c.source) for c in cost_rows]
        return _to_out(
            has_saved_plan=True,
            plan_id=latest.id,
            quality_option=latest.quality_option,
            pricing_model=latest.pricing_model,
            model_extras=latest.model_extras,
            final_price=latest.final_price,
            cost_per_unit=latest.cost_per_unit,
            fixed_monthly_cost=latest.fixed_monthly_cost,
            monthly_growth=latest.monthly_growth,
            startup_items=items,
            step3b_items=step3b_items,
            step3b_monthly=step3b_monthly,
            step2=step2,
            created_at=latest.created_at,
        )

    seed_price = (
        float(step2.price)
        if step2 and step2.price and step2.price > 0
        else (float(idea.rough_price) if idea.rough_price and idea.rough_price > 0 else 250.0)
    )
    seed_cost = (
        float(step2.cost_per_unit)
        if step2 and step2.cost_per_unit is not None and step2.cost_per_unit >= 0
        else (round(seed_price * 0.4, 2) if seed_price != 250.0 or (step2 and step2.price) else 150.0)
    )
    seed_growth = (
        float(max(1, round(step2.customers_per_month * step2.buy_share / 100.0)))
        if step2 and step2.customers_per_month and step2.buy_share
        else 80.0
    )

    default_items = [StartupCostItemIn(**row) for row in DEFAULT_STARTUP_ITEMS] + step3b_items
    return _to_out(
        has_saved_plan=False,
        plan_id=None,
        quality_option="standard",
        final_price=seed_price,
        cost_per_unit=seed_cost,
        fixed_monthly_cost=40000.0 + step3b_monthly,
        monthly_growth=seed_growth,
        startup_items=default_items,
        step3b_items=step3b_items,
        step3b_monthly=step3b_monthly,
        step2=step2,
    )


@router.post("/{idea_id}/pricing", response_model=PricingOut)
def save_pricing(
    idea_id: int,
    data: PricingIn,
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
):
    idea = own_idea(idea_id, user, db)
    step3b_items, step3b_monthly = _step3b_handoff(idea_id, db)

    startup_total = sum(it.amount for it in data.startup_items)
    res = calculate_pricing(
        final_price=data.final_price,
        cost_per_unit=data.cost_per_unit,
        fixed_monthly_cost=data.fixed_monthly_cost,
        monthly_growth=data.monthly_growth,
        startup_total=startup_total,
    )

    plan = PricingPlan(
        idea_id=idea.id,
        quality_option=data.quality_option,
        pricing_model=data.pricing_model,
        model_extras=data.model_extras,
        final_price=data.final_price,
        cost_per_unit=data.cost_per_unit,
        fixed_monthly_cost=data.fixed_monthly_cost,
        monthly_growth=data.monthly_growth,
        break_even_units=res.break_even_units,
        first_profit_month=res.first_profit_month,
        payback_month=res.payback_month,
        cash_needed=res.cash_needed,
    )
    db.add(plan)
    db.flush()

    for it in data.startup_items:
        db.add(StartupCost(
            pricing_plan_id=plan.id,
            item=it.item,
            amount=it.amount,
            source=it.source,
        ))

    idea.current_step = max(idea.current_step or 1, 5)
    db.commit()
    db.refresh(plan)

    return _to_out(
        has_saved_plan=True,
        plan_id=plan.id,
        quality_option=plan.quality_option,
        pricing_model=plan.pricing_model,
        model_extras=plan.model_extras,
        final_price=plan.final_price,
        cost_per_unit=plan.cost_per_unit,
        fixed_monthly_cost=plan.fixed_monthly_cost,
        monthly_growth=plan.monthly_growth,
        startup_items=data.startup_items,
        step3b_items=step3b_items,
        step3b_monthly=step3b_monthly,
        created_at=plan.created_at,
    )


@router.post("/{idea_id}/pricing/ai-suggest", response_model=AiPricingSuggestOut)
def ai_suggest_pricing(
    idea_id: int,
    data: Optional[AiPricingSuggestIn] = Body(default=None),
    db: Session = Depends(get_db),
    user: User = Depends(current_user),
):
    idea = own_idea(idea_id, user, db)
    rows = db.scalars(select(PlanItem).where(PlanItem.idea_id == idea.id)).all()
    lib_ids = [r.library_idea_id for r in rows if r.library_idea_id is not None]
    lib_titles = (
        {
            lib.id: lib.title
            for lib in db.scalars(select(ImprovementIdea).where(ImprovementIdea.id.in_(lib_ids))).all()
        }
        if lib_ids
        else {}
    )
    imps = [
        (r.custom_name if r.library_idea_id is None else lib_titles.get(r.library_idea_id, ""))
        for r in rows
    ]
    imps = [t for t in imps if t]
    step2 = db.scalars(
        select(Assessment).where(Assessment.idea_id == idea.id).order_by(Assessment.id.desc())
    ).first()
    step2_ctx = (
        {
            "price": step2.price,
            "cost_per_unit": step2.cost_per_unit,
            "budget": step2.budget,
            "customers_per_month": step2.customers_per_month,
            "buy_share": step2.buy_share,
            "market_price": step2.market_price,
        }
        if step2
        else None
    )
    comp_prices = [
        float(p)
        for p in db.scalars(select(Competitor.price).where(Competitor.idea_id == idea.id)).all()
        if p is not None and p > 0
    ]
    return suggest_pricing_setup(
        idea,
        improvements=imps,
        step2_context=step2_ctx,
        competitor_prices=comp_prices,
        preferred_kind=data.preferred_kind if data else None,
    )

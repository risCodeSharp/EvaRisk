from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.database import get_db
from app.deps import current_user
from app.models import User, PricingPlan, StartupCost, PlanItem, ImprovementIdea
from app.routers.ideas import own_idea
from app.schemas.pricing import PricingIn, PricingOut, StartupCostItemIn
from app.services.pricing import DEFAULT_STARTUP_ITEMS, calculate_pricing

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
    final_price: float,
    cost_per_unit: float,
    fixed_monthly_cost: float,
    monthly_growth: float,
    startup_items: list[StartupCostItemIn],
    step3b_items: list[StartupCostItemIn],
    step3b_monthly: float,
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
        step3b_startup_items=step3b_items,
        step3b_monthly_cost=step3b_monthly,
        created_at=created_at,
    )


@router.get("/{idea_id}/pricing", response_model=PricingOut)
def get_pricing(
    idea_id: int,
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
):
    own_idea(idea_id, user, db)
    step3b_items, step3b_monthly = _step3b_handoff(idea_id, db)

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
            final_price=latest.final_price,
            cost_per_unit=latest.cost_per_unit,
            fixed_monthly_cost=latest.fixed_monthly_cost,
            monthly_growth=latest.monthly_growth,
            startup_items=items,
            step3b_items=step3b_items,
            step3b_monthly=step3b_monthly,
            created_at=latest.created_at,
        )

    default_items = [StartupCostItemIn(**row) for row in DEFAULT_STARTUP_ITEMS] + step3b_items
    return _to_out(
        has_saved_plan=False,
        plan_id=None,
        quality_option="standard",
        final_price=250.0,
        cost_per_unit=150.0,
        fixed_monthly_cost=40000.0 + step3b_monthly,
        monthly_growth=80.0,
        startup_items=default_items,
        step3b_items=step3b_items,
        step3b_monthly=step3b_monthly,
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

    idea.current_step = max(idea.current_step or 1, 4)
    db.commit()
    db.refresh(plan)

    return _to_out(
        has_saved_plan=True,
        plan_id=plan.id,
        quality_option=plan.quality_option,
        final_price=plan.final_price,
        cost_per_unit=plan.cost_per_unit,
        fixed_monthly_cost=plan.fixed_monthly_cost,
        monthly_growth=plan.monthly_growth,
        startup_items=data.startup_items,
        step3b_items=step3b_items,
        step3b_monthly=step3b_monthly,
        created_at=plan.created_at,
    )

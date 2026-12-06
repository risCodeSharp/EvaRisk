from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.database import get_db
from app.deps import current_user
from app.models import Assessment, OperatingExpense, PricingPlan, StartupCost, User
from app.routers.ideas import own_idea
from app.routers.pricing import _step3b_handoff
from app.schemas.expenses import (
    AiExpensesSuggestOut,
    ExpenseItemOut,
    ExpensePricingSummaryOut,
    ExpensesSaveIn,
    ExpensesStateOut,
)
from app.services.gemini_ranges import suggest_operating_expenses
from app.services.pricing import DEFAULT_STARTUP_ITEMS, calculate_pricing

router = APIRouter(prefix="/api/ideas", tags=["expenses"])


def _pricing_context(idea_id: int, db: Session, synced: bool = False) -> tuple[ExpensePricingSummaryOut, float]:
    _, step3b_monthly = _step3b_handoff(idea_id, db)
    latest_plan = db.scalars(
        select(PricingPlan).where(PricingPlan.idea_id == idea_id).order_by(PricingPlan.id.desc())
    ).first()
    if latest_plan:
        costs = db.scalars(
            select(StartupCost).where(StartupCost.pricing_plan_id == latest_plan.id)
        ).all()
        startup_total = round(sum(float(c.amount or 0) for c in costs), 2)
        return (
            ExpensePricingSummaryOut(
                has_saved_plan=True,
                final_price=latest_plan.final_price,
                cost_per_unit=latest_plan.cost_per_unit,
                monthly_growth=latest_plan.monthly_growth,
                startup_total=startup_total,
                fixed_monthly_cost=latest_plan.fixed_monthly_cost,
                synced=synced,
            ),
            step3b_monthly,
        )

    step2 = db.scalars(
        select(Assessment).where(Assessment.idea_id == idea_id).order_by(Assessment.id.desc())
    ).first()
    seed_price = float(step2.price) if step2 and step2.price and step2.price > 0 else 250.0
    seed_cost = (
        float(step2.cost_per_unit)
        if step2 and step2.cost_per_unit is not None and step2.cost_per_unit >= 0
        else (round(seed_price * 0.4, 2) if step2 and step2.price else 150.0)
    )
    seed_growth = (
        float(max(1, round(step2.customers_per_month * step2.buy_share / 100.0)))
        if step2 and step2.customers_per_month and step2.buy_share
        else 80.0
    )
    step3b_items, _ = _step3b_handoff(idea_id, db)
    startup_total = round(
        sum(float(r["amount"]) for r in DEFAULT_STARTUP_ITEMS)
        + sum(float(it.amount) for it in step3b_items),
        2,
    )
    return (
        ExpensePricingSummaryOut(
            has_saved_plan=False,
            final_price=seed_price,
            cost_per_unit=seed_cost,
            monthly_growth=seed_growth,
            startup_total=startup_total,
            fixed_monthly_cost=40000.0 + step3b_monthly,
            synced=synced,
        ),
        step3b_monthly,
    )


def _build_state(
    idea_id: int,
    db: Session,
    *,
    has_saved: bool,
    synced: bool = False,
) -> ExpensesStateOut:
    rows = db.scalars(
        select(OperatingExpense).where(OperatingExpense.idea_id == idea_id).order_by(OperatingExpense.id)
    ).all()
    out_items: list[ExpenseItemOut] = []
    totals = {"rent": 0.0, "team": 0.0, "server": 0.0, "other": 0.0}
    headcount = 0

    for r in rows:
        line_total = round(max(1, r.quantity) * max(0.0, float(r.unit_cost or 0)), 2)
        out_items.append(
            ExpenseItemOut(
                category=r.category if r.category in totals else "other",
                name=r.name,
                quantity=r.quantity,
                unit_cost=r.unit_cost,
                requirement=r.requirement or "",
                line_total=line_total,
            )
        )
        key = r.category if r.category in totals else "other"
        totals[key] = round(totals[key] + line_total, 2)
        if key == "team":
            headcount += max(1, int(r.quantity or 1))

    summary, step3b_monthly = _pricing_context(idea_id, db, synced=synced)
    operating_total = round(sum(totals.values()), 2)
    total_monthly = round(operating_total + step3b_monthly, 2)

    return ExpensesStateOut(
        has_saved_expenses=has_saved,
        items=out_items,
        rent_total=totals["rent"],
        team_total=totals["team"],
        team_headcount=headcount,
        server_total=totals["server"],
        other_total=totals["other"],
        step3b_monthly_cost=step3b_monthly,
        operating_total=operating_total,
        total_monthly_cost=total_monthly,
        pricing_summary=summary,
    )


@router.get("/{idea_id}/expenses", response_model=ExpensesStateOut)
def get_expenses(
    idea_id: int,
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
):
    own_idea(idea_id, user, db)
    any_row = db.scalar(select(OperatingExpense.id).where(OperatingExpense.idea_id == idea_id))
    return _build_state(idea_id, db, has_saved=any_row is not None)


@router.put("/{idea_id}/expenses", response_model=ExpensesStateOut)
def save_expenses(
    idea_id: int,
    data: ExpensesSaveIn,
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
):
    idea = own_idea(idea_id, user, db)
    db.query(OperatingExpense).filter(OperatingExpense.idea_id == idea.id).delete(synchronize_session=False)

    op_total = 0.0
    for it in data.items:
        line_total = round(it.quantity * it.unit_cost, 2)
        op_total += line_total
        db.add(
            OperatingExpense(
                idea_id=idea.id,
                category=it.category,
                name=it.name,
                quantity=it.quantity,
                unit_cost=it.unit_cost,
                requirement=it.requirement,
            )
        )

    synced = False
    if data.sync_to_pricing:
        summary, step3b_monthly = _pricing_context(idea.id, db)
        new_fixed = round(op_total + step3b_monthly, 2)
        latest_plan = db.scalars(
            select(PricingPlan).where(PricingPlan.idea_id == idea.id).order_by(PricingPlan.id.desc())
        ).first()
        if latest_plan:
            latest_plan.fixed_monthly_cost = new_fixed
            res = calculate_pricing(
                final_price=latest_plan.final_price,
                cost_per_unit=latest_plan.cost_per_unit,
                fixed_monthly_cost=new_fixed,
                monthly_growth=latest_plan.monthly_growth,
                startup_total=summary.startup_total,
            )
            latest_plan.break_even_units = res.break_even_units
            latest_plan.first_profit_month = res.first_profit_month
            latest_plan.payback_month = res.payback_month
            latest_plan.cash_needed = res.cash_needed
        else:
            step3b_items, _ = _step3b_handoff(idea.id, db)
            res = calculate_pricing(
                final_price=summary.final_price,
                cost_per_unit=summary.cost_per_unit,
                fixed_monthly_cost=new_fixed,
                monthly_growth=summary.monthly_growth,
                startup_total=summary.startup_total,
            )
            plan = PricingPlan(
                idea_id=idea.id,
                quality_option="standard",
                final_price=summary.final_price,
                cost_per_unit=summary.cost_per_unit,
                fixed_monthly_cost=new_fixed,
                monthly_growth=summary.monthly_growth,
                break_even_units=res.break_even_units,
                first_profit_month=res.first_profit_month,
                payback_month=res.payback_month,
                cash_needed=res.cash_needed,
            )
            db.add(plan)
            db.flush()
            for row in DEFAULT_STARTUP_ITEMS:
                db.add(StartupCost(pricing_plan_id=plan.id, item=row["item"], amount=row["amount"], source=row["source"]))
            for row in step3b_items:
                db.add(StartupCost(pricing_plan_id=plan.id, item=row.item, amount=row.amount, source=row.source))
        synced = True

    idea.current_step = max(idea.current_step or 1, 5)
    db.commit()
    return _build_state(idea.id, db, has_saved=True, synced=synced)


@router.post("/{idea_id}/expenses/ai-suggest", response_model=AiExpensesSuggestOut)
def ai_suggest_expenses(
    idea_id: int,
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
):
    idea = own_idea(idea_id, user, db)
    latest_plan = db.scalars(
        select(PricingPlan).where(PricingPlan.idea_id == idea.id).order_by(PricingPlan.id.desc())
    ).first()
    return suggest_operating_expenses(
        idea,
        pricing_model=latest_plan.pricing_model if latest_plan else None,
    )

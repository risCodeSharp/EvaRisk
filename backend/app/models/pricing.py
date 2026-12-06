from datetime import datetime, timezone
from typing import Any, Optional

from sqlalchemy import String, Integer, Float, ForeignKey, DateTime, JSON
from sqlalchemy.orm import Mapped, mapped_column

from app.database import Base


def now():
    return datetime.now(timezone.utc)


class PricingPlan(Base):
    """One Step 4 pricing and profit timeline calculation."""
    __tablename__ = "pricing_plans"

    id: Mapped[int] = mapped_column(primary_key=True)
    idea_id: Mapped[int] = mapped_column(
        ForeignKey("ideas.id", ondelete="CASCADE"), index=True
    )
    quality_option: Mapped[str] = mapped_column(String(20), default="standard")
    pricing_model: Mapped[Optional[str]] = mapped_column(String(32))
    model_extras: Mapped[Optional[dict[str, Any]]] = mapped_column(JSON)
    final_price: Mapped[float] = mapped_column(Float)
    cost_per_unit: Mapped[float] = mapped_column(Float)
    fixed_monthly_cost: Mapped[float] = mapped_column(Float, default=0)
    monthly_growth: Mapped[float] = mapped_column(Float, default=1)
    break_even_units: Mapped[Optional[int]] = mapped_column(Integer)
    first_profit_month: Mapped[Optional[int]] = mapped_column(Integer)
    payback_month: Mapped[Optional[int]] = mapped_column(Integer)
    cash_needed: Mapped[Optional[float]] = mapped_column(Float)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=now
    )


class StartupCost(Base):
    """One start-up cost row belonging to a PricingPlan."""
    __tablename__ = "startup_costs"

    id: Mapped[int] = mapped_column(primary_key=True)
    pricing_plan_id: Mapped[int] = mapped_column(
        ForeignKey("pricing_plans.id", ondelete="CASCADE"), index=True
    )
    item: Mapped[str] = mapped_column(String(120))
    amount: Mapped[float] = mapped_column(Float, default=0)
    source: Mapped[str] = mapped_column(String(40), default="Owner")


class OperatingExpense(Base):
    """Monthly office rent, team salary & requirements, server, and other costs before Test."""
    __tablename__ = "operating_expenses"

    id: Mapped[int] = mapped_column(primary_key=True)
    idea_id: Mapped[int] = mapped_column(
        ForeignKey("ideas.id", ondelete="CASCADE"), index=True
    )
    category: Mapped[str] = mapped_column(String(32))  # rent | team | server | other
    name: Mapped[str] = mapped_column(String(120))
    quantity: Mapped[int] = mapped_column(Integer, default=1)
    unit_cost: Mapped[float] = mapped_column(Float, default=0)
    requirement: Mapped[Optional[str]] = mapped_column(String(240))

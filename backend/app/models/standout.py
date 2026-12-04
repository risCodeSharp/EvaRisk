from datetime import datetime, timezone
from typing import Optional

from sqlalchemy import String, Integer, Float, Boolean, ForeignKey, DateTime
from sqlalchemy.orm import Mapped, mapped_column

from app.database import Base


def now():
    return datetime.now(timezone.utc)


class ImprovementIdea(Base):
    """Library of improvement ideas for Step 3b (seeded per business type)."""
    __tablename__ = "improvement_ideas"

    id: Mapped[int] = mapped_column(primary_key=True)
    business_type: Mapped[str] = mapped_column(String(60), index=True)
    goal: Mapped[str] = mapped_column(String(30))
    title: Mapped[str] = mapped_column(String(120))
    what_to_do: Mapped[str] = mapped_column(String(300))
    why_text: Mapped[str] = mapped_column(String(400))
    source_id: Mapped[Optional[int]] = mapped_column(Integer)
    effort: Mapped[int] = mapped_column(Integer, default=1)
    one_time_cost: Mapped[float] = mapped_column(Float, default=0)
    monthly_cost: Mapped[float] = mapped_column(Float, default=0)
    points: Mapped[int] = mapped_column(Integer, default=0)
    needs_proof: Mapped[bool] = mapped_column(Boolean, default=False)
    hard_to_copy: Mapped[bool] = mapped_column(Boolean, default=False)
    active: Mapped[bool] = mapped_column(Boolean, default=True)


class PlanItem(Base):
    """One item chosen in an idea's Step 3b Stand out plan (library or own idea)."""
    __tablename__ = "plan_items"

    id: Mapped[int] = mapped_column(primary_key=True)
    idea_id: Mapped[int] = mapped_column(
        ForeignKey("ideas.id", ondelete="CASCADE"), index=True
    )
    library_idea_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("improvement_ideas.id", ondelete="SET NULL"), nullable=True
    )
    custom_name: Mapped[Optional[str]] = mapped_column(String(120))
    one_time_cost: Mapped[float] = mapped_column(Float, default=0)
    monthly_cost: Mapped[float] = mapped_column(Float, default=0)
    proven: Mapped[bool] = mapped_column(Boolean, default=False)
    points_counted: Mapped[int] = mapped_column(Integer, default=0)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=now
    )


class StandoutConfig(Base):
    """Saved Step 3b budgets and whether the user has explicitly saved a plan."""
    __tablename__ = "standout_configs"

    id: Mapped[int] = mapped_column(primary_key=True)
    idea_id: Mapped[int] = mapped_column(
        ForeignKey("ideas.id", ondelete="CASCADE"), unique=True, index=True
    )
    one_time_budget: Mapped[float] = mapped_column(Float, default=30000)
    monthly_budget: Mapped[float] = mapped_column(Float, default=5000)

from datetime import datetime, timezone
from typing import Optional

from sqlalchemy import String, Integer, Float, ForeignKey, DateTime, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.database import Base


def now():
    return datetime.now(timezone.utc)


class Source(Base):
    """One recorded source backing a number or insight for an idea."""
    __tablename__ = "sources"

    id: Mapped[int] = mapped_column(primary_key=True)
    idea_id: Mapped[int] = mapped_column(
        ForeignKey("ideas.id", ondelete="CASCADE"), index=True
    )
    kind: Mapped[str] = mapped_column(String(40))  # your input | rule | competitor website | test
    title: Mapped[str] = mapped_column(String(200))
    url: Mapped[Optional[str]] = mapped_column(String(500))
    retrieved_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=now
    )
    used_for: Mapped[str] = mapped_column(String(250), default="")


class Insight(Base):
    """One recorded insight linked to its rule code or source."""
    __tablename__ = "insights"

    id: Mapped[int] = mapped_column(primary_key=True)
    idea_id: Mapped[int] = mapped_column(
        ForeignKey("ideas.id", ondelete="CASCADE"), index=True
    )
    step: Mapped[int] = mapped_column(Integer, default=6)
    text: Mapped[str] = mapped_column(Text)
    rule_code: Mapped[Optional[str]] = mapped_column(String(50))
    source_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("sources.id", ondelete="SET NULL"), nullable=True
    )


class FinalSummary(Base):
    """Saved Step 6 summary snapshot for dashboard, compare, PDF, and sharing."""
    __tablename__ = "final_summaries"

    id: Mapped[int] = mapped_column(primary_key=True)
    idea_id: Mapped[int] = mapped_column(
        ForeignKey("ideas.id", ondelete="CASCADE"), index=True
    )
    success_rate: Mapped[int] = mapped_column(Integer)
    cost_to_start: Mapped[float] = mapped_column(Float, default=0)
    cash_needed: Mapped[Optional[float]] = mapped_column(Float)
    first_profit_month: Mapped[Optional[int]] = mapped_column(Integer)
    payback_month: Mapped[Optional[int]] = mapped_column(Integer)
    confidence: Mapped[str] = mapped_column(String(20), default="Low")
    share_token: Mapped[Optional[str]] = mapped_column(String(64), unique=True, index=True)
    ml_insights_json: Mapped[Optional[str]] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=now
    )

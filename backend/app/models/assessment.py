from datetime import datetime, timezone
from typing import Optional

from sqlalchemy import String, DateTime, ForeignKey, Integer, Float
from sqlalchemy.orm import Mapped, mapped_column

from app.database import Base


def now():
    return datetime.now(timezone.utc)


class Assessment(Base):
    """One run of the Step 2 scoring. Every run is kept so old results stay explainable."""
    __tablename__ = "assessments"

    id: Mapped[int] = mapped_column(primary_key=True)
    idea_id: Mapped[int] = mapped_column(
        ForeignKey("ideas.id", ondelete="CASCADE"), index=True
    )
    # Becomes a real rule_versions id in Task 12
    rule_version: Mapped[str] = mapped_column(String(40), default="starting-values")

    price: Mapped[Optional[float]] = mapped_column(Float)
    cost_per_unit: Mapped[Optional[float]] = mapped_column(Float)
    budget: Mapped[Optional[float]] = mapped_column(Float)
    customers_per_month: Mapped[Optional[float]] = mapped_column(Float)
    buy_share: Mapped[Optional[float]] = mapped_column(Float)
    competition: Mapped[Optional[str]] = mapped_column(String(10))
    proof: Mapped[Optional[str]] = mapped_column(String(10))
    # Typical market price used for the "price under half the market" check,
    # and where it came from (web page links or "typed by owner")
    market_price: Mapped[Optional[float]] = mapped_column(Float)
    market_source: Mapped[Optional[str]] = mapped_column(String(500))

    total_score: Mapped[int] = mapped_column(Integer)
    band: Mapped[str] = mapped_column(String(20))
    confidence: Mapped[str] = mapped_column(String(10))
    penalty: Mapped[int] = mapped_column(Integer, default=0)
    unfilled_csv: Mapped[str] = mapped_column(String(200), default="")

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=now
    )


class AssessmentDimension(Base):
    __tablename__ = "assessment_dimensions"

    id: Mapped[int] = mapped_column(primary_key=True)
    assessment_id: Mapped[int] = mapped_column(
        ForeignKey("assessments.id", ondelete="CASCADE"), index=True
    )
    name: Mapped[str] = mapped_column(String(30))
    value: Mapped[float] = mapped_column(Float)
    weight: Mapped[float] = mapped_column(Float)


class RealityFlag(Base):
    __tablename__ = "reality_flags"

    id: Mapped[int] = mapped_column(primary_key=True)
    idea_id: Mapped[int] = mapped_column(
        ForeignKey("ideas.id", ondelete="CASCADE"), index=True
    )
    assessment_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("assessments.id", ondelete="CASCADE"), index=True
    )
    step: Mapped[int] = mapped_column(Integer, default=2)
    code: Mapped[str] = mapped_column(String(40))
    message: Mapped[str] = mapped_column(String(255))
    penalty: Mapped[int] = mapped_column(Integer, default=8)
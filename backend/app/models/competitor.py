from typing import Optional

from sqlalchemy import String, Integer, Float, Boolean, ForeignKey, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.database import Base


class Competitor(Base):
    """One competitor row saved in Step 3 for an idea (up to 5 active rows)."""
    __tablename__ = "competitors"

    id: Mapped[int] = mapped_column(primary_key=True)
    idea_id: Mapped[int] = mapped_column(
        ForeignKey("ideas.id", ondelete="CASCADE"), index=True
    )
    name: Mapped[Optional[str]] = mapped_column(String(120))
    website_url: Mapped[Optional[str]] = mapped_column(String(500))
    price: Mapped[Optional[float]] = mapped_column(Float)
    freshness_level: Mapped[Optional[int]] = mapped_column(Integer)
    delivery_level: Mapped[Optional[int]] = mapped_column(Integer)
    local_sourcing: Mapped[Optional[bool]] = mapped_column(Boolean)
    source_id: Mapped[Optional[int]] = mapped_column(Integer)
    features_json: Mapped[Optional[str]] = mapped_column(Text)
    notes: Mapped[Optional[str]] = mapped_column(String(500))


class Offer(Base):
    """The idea owner's own offer saved in Step 3 (one per idea)."""
    __tablename__ = "offers"

    id: Mapped[int] = mapped_column(primary_key=True)
    idea_id: Mapped[int] = mapped_column(
        ForeignKey("ideas.id", ondelete="CASCADE"), unique=True, index=True
    )
    price: Mapped[Optional[float]] = mapped_column(Float)
    price_max: Mapped[Optional[float]] = mapped_column(Float)
    freshness_level: Mapped[Optional[int]] = mapped_column(Integer)
    delivery_level: Mapped[Optional[int]] = mapped_column(Integer)
    local_sourcing: Mapped[Optional[bool]] = mapped_column(Boolean)

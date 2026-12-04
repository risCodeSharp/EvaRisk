from datetime import datetime, timezone
from typing import Optional

from sqlalchemy import String, Text, DateTime, ForeignKey, Integer, Float
from sqlalchemy.orm import Mapped, mapped_column

from app.database import Base


def now():
    return datetime.now(timezone.utc)


class Idea(Base):
    __tablename__ = "ideas"

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    title: Mapped[str] = mapped_column(String(120), default="Untitled idea")
    business_type: Mapped[Optional[str]] = mapped_column(String(40))
    idea_text: Mapped[Optional[str]] = mapped_column(Text)
    who_for: Mapped[Optional[str]] = mapped_column(Text)
    problem: Mapped[Optional[str]] = mapped_column(Text)
    revenue_model: Mapped[Optional[str]] = mapped_column(String(60))
    product_description: Mapped[Optional[str]] = mapped_column(Text)
    rough_price: Mapped[Optional[float]] = mapped_column(Float)
    city: Mapped[Optional[str]] = mapped_column(String(80))
    state: Mapped[Optional[str]] = mapped_column(String(80))
    area_type: Mapped[Optional[str]] = mapped_column(String(20))
    reach: Mapped[Optional[str]] = mapped_column(String(40))
    experience: Mapped[Optional[str]] = mapped_column(String(20))
    team: Mapped[Optional[str]] = mapped_column(String(20))
    budget_band: Mapped[Optional[str]] = mapped_column(String(40))
    hours_band: Mapped[Optional[str]] = mapped_column(String(20))
    stage: Mapped[Optional[str]] = mapped_column(String(20))
    report_language: Mapped[Optional[str]] = mapped_column(String(10))

    current_step: Mapped[int] = mapped_column(Integer, default=1)
    status: Mapped[str] = mapped_column(String(20), default="draft")

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=now
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=now, onupdate=now
    )


class Draft(Base):
    __tablename__ = "drafts"

    id: Mapped[int] = mapped_column(primary_key=True)
    idea_id: Mapped[int] = mapped_column(
        ForeignKey("ideas.id", ondelete="CASCADE"), index=True
    )
    snapshot_json: Mapped[str] = mapped_column(Text)
    saved_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=now
    )


class IdeaFile(Base):
    __tablename__ = "idea_files"

    id: Mapped[int] = mapped_column(primary_key=True)
    idea_id: Mapped[int] = mapped_column(
        ForeignKey("ideas.id", ondelete="CASCADE"), index=True
    )
    file_name: Mapped[str] = mapped_column(String(255))
    file_path: Mapped[str] = mapped_column(String(500))
    mime_type: Mapped[str] = mapped_column(String(100))
    size_bytes: Mapped[int] = mapped_column(Integer)
"""SQLAlchemy models for persisted AI Business Validation Reports & Section Runs (Phase 7)."""
from datetime import datetime, timezone
from typing import Optional

from sqlalchemy import Boolean, DateTime, Float, ForeignKey, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.database import Base


def now() -> datetime:
    return datetime.now(timezone.utc)


class AiReport(Base):
    """Saved multi-page AI Business Validation Report snapshot."""
    __tablename__ = "ai_reports"

    id: Mapped[int] = mapped_column(primary_key=True)
    idea_id: Mapped[int] = mapped_column(
        ForeignKey("ideas.id", ondelete="CASCADE"), index=True
    )
    user_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), index=True
    )
    report_version: Mapped[int] = mapped_column(Integer, default=1)
    prompt_version: Mapped[str] = mapped_column(String(40), default="v1.0")
    model_name: Mapped[str] = mapped_column(String(80), default="gemini-2.5-flash")
    language: Mapped[str] = mapped_column(String(40), default="English")
    depth: Mapped[str] = mapped_column(String(20), default="standard")
    data_hash: Mapped[str] = mapped_column(String(128), index=True)
    fact_pack_json: Mapped[str] = mapped_column(Text, default="{}")
    report_json: Mapped[str] = mapped_column(Text, default="{}")
    status: Mapped[str] = mapped_column(String(32), default="pending", index=True)

    input_tokens: Mapped[int] = mapped_column(Integer, default=0)
    output_tokens: Mapped[int] = mapped_column(Integer, default=0)
    thinking_tokens: Mapped[int] = mapped_column(Integer, default=0)
    estimated_cost_usd: Mapped[float] = mapped_column(Float, default=0.0)
    estimated_cost_inr: Mapped[float] = mapped_column(Float, default=0.0)
    duration_ms: Mapped[int] = mapped_column(Integer, default=0)
    retries: Mapped[int] = mapped_column(Integer, default=0)

    pdf_path: Mapped[Optional[str]] = mapped_column(String(500), nullable=True)
    error: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    share_token: Mapped[Optional[str]] = mapped_column(
        String(64), unique=True, index=True, nullable=True
    )
    is_shared: Mapped[bool] = mapped_column(Boolean, default=False)

    generated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=now
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=now, onupdate=now
    )


class AiReportSection(Base):
    """Per-chapter persisted output and telemetry for independent call & selective regen."""
    __tablename__ = "ai_report_sections"

    id: Mapped[int] = mapped_column(primary_key=True)
    ai_report_id: Mapped[int] = mapped_column(
        ForeignKey("ai_reports.id", ondelete="CASCADE"), index=True
    )
    section_id: Mapped[str] = mapped_column(String(64), index=True)
    chapter_number: Mapped[int] = mapped_column(Integer, default=1)
    call_index: Mapped[int] = mapped_column(Integer, default=1)
    status: Mapped[str] = mapped_column(String(32), default="pending")

    section_json: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    validation_errors_json: Mapped[str] = mapped_column(Text, default="[]")
    is_fallback: Mapped[bool] = mapped_column(Boolean, default=False)

    model_name: Mapped[Optional[str]] = mapped_column(String(80), nullable=True)
    input_tokens: Mapped[int] = mapped_column(Integer, default=0)
    output_tokens: Mapped[int] = mapped_column(Integer, default=0)
    thinking_tokens: Mapped[int] = mapped_column(Integer, default=0)
    estimated_cost_usd: Mapped[float] = mapped_column(Float, default=0.0)
    estimated_cost_inr: Mapped[float] = mapped_column(Float, default=0.0)
    duration_ms: Mapped[int] = mapped_column(Integer, default=0)
    retries: Mapped[int] = mapped_column(Integer, default=0)
    fact_deps_json: Mapped[str] = mapped_column(Text, default="[]")

    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=now, onupdate=now
    )

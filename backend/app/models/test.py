from datetime import datetime, timezone
from typing import Optional

from sqlalchemy import String, Integer, Float, Boolean, ForeignKey, DateTime, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.database import Base


def now():
    return datetime.now(timezone.utc)


class Test(Base):
    """A shareable validation test created in Step 7 for an idea."""
    __tablename__ = "tests"

    id: Mapped[int] = mapped_column(primary_key=True)
    idea_id: Mapped[int] = mapped_column(
        ForeignKey("ideas.id", ondelete="CASCADE"), index=True
    )
    version: Mapped[int] = mapped_column(Integer, default=1)
    type: Mapped[str] = mapped_column(String(40), default="survey")
    title: Mapped[str] = mapped_column(String(200))
    share_token: Mapped[str] = mapped_column(String(64), unique=True, index=True)
    seller_token: Mapped[Optional[str]] = mapped_column(String(64), unique=True, nullable=True)
    language: Mapped[str] = mapped_column(String(40), default="English")
    target_responses: Mapped[int] = mapped_column(Integer, default=30)
    status: Mapped[str] = mapped_column(String(20), default="draft")
    closes_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True))
    target_json: Mapped[str] = mapped_column(Text, default="{}")
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=now
    )


class TestQuestion(Base):
    """One question on a shareable public test form."""
    __tablename__ = "test_questions"

    id: Mapped[int] = mapped_column(primary_key=True)
    test_id: Mapped[int] = mapped_column(
        ForeignKey("tests.id", ondelete="CASCADE"), index=True
    )
    position: Mapped[int] = mapped_column(Integer, default=1)
    text: Mapped[str] = mapped_column(String(300))
    question_type: Mapped[str] = mapped_column(String(30), default="yes_or_no")
    options_json: Mapped[str] = mapped_column(Text, default="[]")
    required: Mapped[bool] = mapped_column(Boolean, default=True)
    purpose: Mapped[str] = mapped_column(String(30), default="survey")
    positive_options_json: Mapped[str] = mapped_column(Text, default="[]")
    screen_out: Mapped[bool] = mapped_column(Boolean, default=False)
    allow_other: Mapped[bool] = mapped_column(Boolean, default=False)
    helper_text: Mapped[Optional[str]] = mapped_column(String(240))


class TestResponse(Base):
    """One public tester submission (anonymous unless contact is provided)."""
    __tablename__ = "test_responses"

    id: Mapped[int] = mapped_column(primary_key=True)
    test_id: Mapped[int] = mapped_column(
        ForeignKey("tests.id", ondelete="CASCADE"), index=True
    )
    submitted_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=now
    )
    device_hash: Mapped[str] = mapped_column(String(64), index=True)
    consent: Mapped[bool] = mapped_column(Boolean, default=True)
    email: Mapped[Optional[str]] = mapped_column(String(200))
    contact: Mapped[Optional[str]] = mapped_column(String(200))
    source: Mapped[str] = mapped_column(String(40), default="direct")
    side: Mapped[str] = mapped_column(String(20), default="buyer")
    is_friend: Mapped[bool] = mapped_column(Boolean, default=False)
    screened_out: Mapped[bool] = mapped_column(Boolean, default=False)
    duration_seconds: Mapped[Optional[int]] = mapped_column(Integer)
    is_spam: Mapped[bool] = mapped_column(Boolean, default=False)


class TestAnswer(Base):
    """One answer within a public TestResponse."""
    __tablename__ = "test_answers"

    id: Mapped[int] = mapped_column(primary_key=True)
    response_id: Mapped[int] = mapped_column(
        ForeignKey("test_responses.id", ondelete="CASCADE"), index=True
    )
    question_id: Mapped[int] = mapped_column(
        ForeignKey("test_questions.id", ondelete="CASCADE"), index=True
    )
    answer_text: Mapped[str] = mapped_column(String(1000), default="")


class TestResult(Base):
    """Stored or counted results per test type for Step 5 evidence scoring."""
    __tablename__ = "test_results"

    id: Mapped[int] = mapped_column(primary_key=True)
    idea_id: Mapped[int] = mapped_column(
        ForeignKey("ideas.id", ondelete="CASCADE"), index=True
    )
    test_type: Mapped[str] = mapped_column(String(30))  # interviews | survey | waitlist | price_test
    sample_size: Mapped[int] = mapped_column(Integer, default=0)
    positive_count: Mapped[int] = mapped_column(Integer, default=0)
    target_met: Mapped[bool] = mapped_column(Boolean, default=False)
    notes: Mapped[Optional[str]] = mapped_column(String(300))
    evidence_credit: Mapped[float] = mapped_column(Float, default=0.0)

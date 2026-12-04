from datetime import date, datetime
from typing import Literal, Optional

from pydantic import BaseModel, Field, field_validator

TestType = Literal["interviews", "survey", "waitlist", "price_test"]
QuestionType = Literal["choice", "yes_or_no", "short_text"]


class QuestionIn(BaseModel):
    position: int = Field(1, ge=1)
    text: str = Field(min_length=2, max_length=300)
    question_type: QuestionType = "yes_or_no"
    options: list[str] = Field(default_factory=list)

    @field_validator("text", mode="before")
    @classmethod
    def strip_text(cls, v):
        return v.strip() if isinstance(v, str) else v


class QuestionOut(BaseModel):
    id: int
    position: int
    text: str
    question_type: str
    options: list[str]


class TestSaveIn(BaseModel):
    test_types: list[TestType] = Field(
        default_factory=lambda: ["interviews", "survey", "waitlist", "price_test"]
    )
    title: str = Field("Quick customer test", min_length=2, max_length=200)
    closes_at: Optional[date] = None
    questions: list[QuestionIn] = Field(default_factory=list)
    interviews_people: Optional[int] = Field(None, ge=0, le=1_000_000)
    interviews_yes: Optional[int] = Field(None, ge=0, le=1_000_000)
    survey_answers: Optional[int] = Field(None, ge=0, le=1_000_000)
    survey_would_pay: Optional[int] = Field(None, ge=0, le=1_000_000)
    waitlist_signups: Optional[int] = Field(None, ge=0, le=1_000_000)
    waitlist_target: Optional[int] = Field(20, ge=1, le=1_000_000)
    price_test_accepted_percent: Optional[float] = Field(None, ge=0, le=100)


class TestStatusSchema(BaseModel):
    test_type: str
    has_results: bool
    passed: Optional[bool]
    credit: float
    summary: str


class EvidenceFlagSchema(BaseModel):
    code: str
    message: str


class TestsStateOut(BaseModel):
    has_test: bool
    share_token: Optional[str] = None
    title: str
    closes_at: Optional[date] = None
    test_types: list[str]
    questions: list[QuestionOut]
    public_responses_count: int
    public_would_pay_count: int
    public_waitlist_count: int
    interviews_people: Optional[int] = None
    interviews_yes: Optional[int] = None
    survey_answers: Optional[int] = None
    survey_would_pay: Optional[int] = None
    waitlist_signups: Optional[int] = None
    waitlist_target: Optional[int] = 20
    price_test_accepted_percent: Optional[float] = None
    has_results: bool
    evidence_score: int
    band: str
    confidence: str
    unreliable: bool
    old_validation_score: int
    new_validation_score: int
    validation_change: int
    statuses: list[TestStatusSchema]
    flags: list[EvidenceFlagSchema]


class PublicTestOut(BaseModel):
    title: str
    idea_title: str
    closes_at: Optional[date] = None
    is_closed: bool
    consent_text: str
    questions: list[QuestionOut]


class PublicAnswerIn(BaseModel):
    question_id: int
    answer_text: str = Field("", max_length=1000)


class PublicSubmitIn(BaseModel):
    answers: list[PublicAnswerIn]
    consent: bool
    email: Optional[str] = Field(None, max_length=200)
    trap: str = ""

    @field_validator("email", mode="before")
    @classmethod
    def clean_email(cls, v):
        if v is None:
            return None
        s = v.strip()
        return s or None


class PublicSubmitOut(BaseModel):
    submitted: bool
    message: str
    submitted_at: datetime

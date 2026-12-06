from datetime import date, datetime
from typing import Literal, Optional

from pydantic import BaseModel, Field, field_validator

TestType = Literal["interviews", "survey", "waitlist", "price_test"]
QuestionType = Literal[
    "choice",
    "single_choice",
    "multiple_choice",
    "yes_or_no",
    "rating_1_5",
    "short_text",
    "number_price",
    "contact",
]
PurposeType = Literal[
    "screening",
    "current_solution",
    "pain",
    "price",
    "commitment",
    "extra",
    "interviews",
    "survey",
    "waitlist",
    "price_test",
]
LifecycleState = Literal["draft", "published", "collecting", "closed", "saved"]
ContactMode = Literal["whatsapp", "email", "either"]


class QuestionIn(BaseModel):
    id: Optional[int] = None
    position: int = Field(1, ge=1)
    text: str = Field(min_length=2, max_length=300)
    question_type: QuestionType = "yes_or_no"
    options: list[str] = Field(default_factory=list)
    test_type: TestType = "survey"
    purpose: PurposeType = "pain"
    positive_option: Optional[str] = Field(None, max_length=120)
    positive_options: list[str] = Field(default_factory=list)
    required: bool = True
    screen_out: bool = False
    allow_other: bool = False
    helper_text: Optional[str] = Field(None, max_length=240)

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
    test_type: str = "survey"
    purpose: str = "pain"
    positive_option: Optional[str] = None
    positive_options: list[str] = Field(default_factory=list)
    required: bool = True
    screen_out: bool = False
    allow_other: bool = False
    helper_text: Optional[str] = None


class TestSaveIn(BaseModel):
    test_types: list[TestType] = Field(
        default_factory=lambda: ["interviews", "survey", "waitlist", "price_test"]
    )
    title: str = Field("Quick customer test", min_length=2, max_length=200)
    pitch_summary: Optional[str] = Field(None, max_length=500)
    language: str = Field("English", max_length=40)
    target_responses: int = Field(30, ge=1, le=100_000)
    contact_mode: ContactMode = "either"
    learning_focus: Optional[str] = Field(None, max_length=300)
    closes_at: Optional[date] = None
    action: Optional[Literal["draft", "publish", "save_proof", "new_version", "typo_fix"]] = None
    questions: list[QuestionIn] = Field(default_factory=list)
    interviews_people: Optional[int] = Field(None, ge=0, le=1_000_000)
    interviews_yes: Optional[int] = Field(None, ge=0, le=1_000_000)
    survey_answers: Optional[int] = Field(None, ge=0, le=1_000_000)
    survey_would_pay: Optional[int] = Field(None, ge=0, le=1_000_000)
    waitlist_signups: Optional[int] = Field(None, ge=0, le=1_000_000)
    waitlist_target: Optional[int] = Field(20, ge=1, le=1_000_000)
    price_test_accepted_percent: Optional[float] = Field(None, ge=0, le=100)
    offline_surprise: Optional[str] = Field(None, max_length=400)
    enabled_methods: list[str] = Field(
        default_factory=lambda: [
            "pain_price_survey",
            "waitlist_form",
            "slot_booking",
            "interview_calls",
            "trial_delivery",
            "paid_pilot",
        ]
    )
    booking_label: Optional[str] = Field(None, max_length=160)
    offline_logs: Optional[dict] = None


class TestStatusSchema(BaseModel):
    test_type: str
    has_results: bool
    passed: Optional[bool]
    credit: float
    summary: str


class EvidenceFlagSchema(BaseModel):
    code: str
    message: str


class OptionCountOut(BaseModel):
    option: str
    count: int
    percent: int


class QuestionStatOut(BaseModel):
    question_id: int
    position: int
    text: str
    test_type: str
    purpose: str = "pain"
    question_type: str
    response_count: int
    positive_count: int
    positive_percent: int
    rating_average: Optional[float] = None
    option_counts: list[OptionCountOut] = Field(default_factory=list)
    text_answers: list[str] = Field(default_factory=list)


class PublicDerivedCountsOut(BaseModel):
    interviews_people: int = 0
    interviews_yes: int = 0
    survey_answers: int = 0
    survey_would_pay: int = 0
    waitlist_signups: int = 0
    price_test_responses: int = 0
    price_test_accepted_percent: Optional[float] = None


class ResponseAnswerOut(BaseModel):
    question_id: int
    question_text: str
    answer_text: str


class ResponseItemOut(BaseModel):
    id: int
    submitted_at: datetime
    source: str = "direct"
    side: str = "buyer"
    is_friend: bool = False
    screened_out: bool = False
    is_spam: bool = False
    duration_seconds: Optional[int] = None
    contact: Optional[str] = None
    email: Optional[str] = None
    answers: list[ResponseAnswerOut] = Field(default_factory=list)


class ArchivedVersionOut(BaseModel):
    id: int
    version: int
    title: str
    status: str
    responses_count: int
    created_at: datetime


class BayesianProofOut(BaseModel):
    effective_sample: float = 0.0
    raw_rate_pct: float = 0.0
    posterior_mean_pct: float = 40.0
    ci_low_pct: float = 0.0
    ci_high_pct: float = 100.0
    certainty_label: str = "Low sample — noisy"


class TestsStateOut(BaseModel):
    test_id: Optional[int] = None
    version: int = 1
    lifecycle_state: str = "draft"
    status: str = "draft"
    skipped: bool = False
    has_test: bool
    share_token: Optional[str] = None
    seller_token: Optional[str] = None
    title: str
    pitch_summary: str = ""
    language: str = "English"
    target_responses: int = 30
    contact_mode: str = "either"
    learning_focus: str = ""
    closes_at: Optional[date] = None
    created_at: Optional[datetime] = None
    days_since_published: int = 0
    test_types: list[str]
    questions: list[QuestionOut]
    public_responses_count: int
    valid_responses_count: int = 0
    screened_out_count: int = 0
    friends_count: int = 0
    spam_count: int = 0
    positive_rate_percent: Optional[int] = None
    would_pay_rate_percent: Optional[int] = None
    signup_rate_percent: Optional[int] = None
    public_would_pay_count: int
    public_waitlist_count: int
    slot_bookings_count: int = 0
    enabled_methods: list[str] = Field(
        default_factory=lambda: [
            "pain_price_survey",
            "waitlist_form",
            "slot_booking",
            "interview_calls",
            "trial_delivery",
            "paid_pilot",
        ]
    )
    booking_label: str = ""
    offline_logs: dict = Field(default_factory=dict)
    # Context from Steps 1, 4, 5
    idea_title: str = ""
    who_for: str = ""
    offer_name: str = ""
    offer_promise: str = ""
    offer_price: Optional[float] = None
    offer_billing: Optional[str] = None
    pricing_model: Optional[str] = None
    has_pricing_plan: bool = False
    price_changed_since_publish: bool = False
    sources_breakdown: dict[str, int] = Field(default_factory=dict)
    question_stats: list[QuestionStatOut] = Field(default_factory=list)
    responses: list[ResponseItemOut] = Field(default_factory=list)
    archived_versions: list[ArchivedVersionOut] = Field(default_factory=list)
    public_derived: PublicDerivedCountsOut = Field(default_factory=PublicDerivedCountsOut)
    interviews_people: Optional[int] = None
    interviews_yes: Optional[int] = None
    survey_answers: Optional[int] = None
    survey_would_pay: Optional[int] = None
    waitlist_signups: Optional[int] = None
    waitlist_target: Optional[int] = 20
    price_test_accepted_percent: Optional[float] = None
    offline_surprise: Optional[str] = None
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
    bayesian_proof: Optional[BayesianProofOut] = None
    text_clusters: list["ThemeSummaryOut"] = Field(default_factory=list)


class PublicTestOut(BaseModel):
    title: str
    idea_title: str
    pitch_summary: str = ""
    offer_name: str = ""
    offer_promise: str = ""
    offer_price: Optional[float] = None
    offer_billing: Optional[str] = None
    contact_mode: str = "either"
    side: str = "buyer"
    language: str = "English"
    booking_enabled: bool = False
    booking_label: str = ""
    test_types: list[str] = Field(default_factory=list)
    closes_at: Optional[date] = None
    is_closed: bool
    consent_text: str
    questions: list[QuestionOut]


class AiQuestionsIn(BaseModel):
    test_types: list[TestType] = Field(
        default_factory=lambda: ["interviews", "survey", "waitlist", "price_test"]
    )
    language: str = Field("English", max_length=40)
    learning_focus: Optional[str] = Field(None, max_length=300)
    mode: Literal["full", "suggest_more"] = "full"
    existing_questions: list[str] = Field(default_factory=list)


class AiQuestionOut(BaseModel):
    position: int
    test_type: TestType
    purpose: PurposeType = "pain"
    text: str
    question_type: QuestionType
    options: list[str] = Field(default_factory=list)
    positive_option: Optional[str] = None
    positive_options: list[str] = Field(default_factory=list)
    required: bool = True
    screen_out: bool = False
    allow_other: bool = False
    helper_text: Optional[str] = None


class AiQuestionsOut(BaseModel):
    available: bool
    message: str
    suggested_title: str = ""
    pitch_summary: str = ""
    questions: list[AiQuestionOut] = Field(default_factory=list)


class AiRegenerateQuestionIn(BaseModel):
    text: str = Field(min_length=2, max_length=300)
    question_type: QuestionType = "single_choice"
    purpose: PurposeType = "pain"
    options: list[str] = Field(default_factory=list)
    instruction: str = Field("", max_length=200)
    language: str = Field("English", max_length=40)


class AiRegenerateQuestionOut(BaseModel):
    available: bool
    message: str
    question: Optional[AiQuestionOut] = None


class ThemeSummaryOut(BaseModel):
    theme: str
    count: int
    sentiment: str = "Neutral"
    example_quote: str = ""


class AiSummarizeOut(BaseModel):
    available: bool
    message: str
    total_answers: int = 0
    themes: list[ThemeSummaryOut] = Field(default_factory=list)


class PublicAnswerIn(BaseModel):
    question_id: int
    answer_text: str = Field("", max_length=1000)


class PublicSubmitIn(BaseModel):
    answers: list[PublicAnswerIn]
    consent: bool
    email: Optional[str] = Field(None, max_length=200)
    contact: Optional[str] = Field(None, max_length=200)
    is_friend: bool = False
    source: Optional[str] = Field(None, max_length=40)
    duration_seconds: Optional[int] = Field(None, ge=0, le=86400)
    booking_requested: bool = False
    booking_slot: Optional[str] = Field(None, max_length=80)
    trap: str = ""

    @field_validator("email", "contact", mode="before")
    @classmethod
    def clean_contact(cls, v):
        if v is None:
            return None
        s = v.strip()
        return s or None


class PublicSubmitOut(BaseModel):
    submitted: bool
    screened_out: bool = False
    message: str
    submitted_at: datetime

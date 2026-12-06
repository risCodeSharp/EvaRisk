"""Pydantic schemas for the AI Business Validation Report system (Phases 5–16)."""
from datetime import datetime
from typing import Annotated, Any, Literal, Optional, Union

from pydantic import BaseModel, Field, field_validator, model_validator

DepthOption = Literal["brief", "standard", "detailed"]
ModelTier = Literal["flash", "pro"]
BlockTone = Literal["info", "positive", "warning", "critical"]


def _clean_str_list(vals: list[str], *, max_len: int = 120) -> list[str]:
    out: list[str] = []
    for item in vals:
        s = str(item or "").strip()
        if s:
            out.append(s[:max_len])
    return out


class ReportBlockParagraph(BaseModel):
    type: Literal["paragraph"] = "paragraph"
    text: str = Field(..., min_length=4, max_length=2500)
    fact_ids: list[str] = Field(default_factory=list, max_length=25)

    @field_validator("text", mode="before")
    @classmethod
    def strip_text(cls, v: Any) -> str:
        return str(v or "").strip()

    @field_validator("fact_ids", mode="before")
    @classmethod
    def clean_fids(cls, v: Any) -> list[str]:
        return _clean_str_list(v or [], max_len=64)[:25]


class ReportBlockBullets(BaseModel):
    type: Literal["bullets"] = "bullets"
    items: list[str] = Field(..., min_length=1, max_length=12)
    fact_ids: list[str] = Field(default_factory=list, max_length=25)

    @field_validator("items", mode="before")
    @classmethod
    def clean_items(cls, v: Any) -> list[str]:
        return _clean_str_list(v or [], max_len=450)

    @field_validator("fact_ids", mode="before")
    @classmethod
    def clean_fids(cls, v: Any) -> list[str]:
        return _clean_str_list(v or [], max_len=64)[:25]


class ReportBlockTable(BaseModel):
    type: Literal["table"] = "table"
    title: Optional[str] = Field(default=None, max_length=160)
    headers: list[str] = Field(..., min_length=1, max_length=8)
    rows: list[list[str]] = Field(..., min_length=1, max_length=20)
    note: Optional[str] = Field(default=None, max_length=280)
    takeaway: Optional[str] = Field(default=None, max_length=280)
    takeaway_fact_ids: list[str] = Field(default_factory=list, max_length=5)
    fact_ids: list[str] = Field(default_factory=list, max_length=25)

    @field_validator("headers", mode="before")
    @classmethod
    def clean_headers(cls, v: Any) -> list[str]:
        return _clean_str_list(v or [], max_len=80)

    @field_validator("rows", mode="before")
    @classmethod
    def clean_rows(cls, v: Any) -> list[list[str]]:
        out: list[list[str]] = []
        for row in v or []:
            if isinstance(row, (list, tuple)):
                out.append([str(cell if cell is not None else "—").strip()[:240] for cell in row])
        return out

    @field_validator("fact_ids", mode="before")
    @classmethod
    def clean_fids(cls, v: Any) -> list[str]:
        return _clean_str_list(v or [], max_len=64)[:25]

    @model_validator(mode="after")
    def validate_row_widths(self) -> "ReportBlockTable":
        col_n = len(self.headers)
        for idx, row in enumerate(self.rows):
            if len(row) != col_n:
                raise ValueError(
                    f"Table row {idx + 1} has {len(row)} columns, expected {col_n} to match headers."
                )
        return self


class ReportBlockCallout(BaseModel):
    type: Literal["callout"] = "callout"
    tone: BlockTone = "info"
    title: str = Field(..., min_length=2, max_length=120)
    text: str = Field(..., min_length=4, max_length=1000)
    fact_ids: list[str] = Field(default_factory=list, max_length=25)

    @field_validator("title", "text", mode="before")
    @classmethod
    def strip_fields(cls, v: Any) -> str:
        return str(v or "").strip()

    @field_validator("fact_ids", mode="before")
    @classmethod
    def clean_fids(cls, v: Any) -> list[str]:
        return _clean_str_list(v or [], max_len=64)[:25]


ReportBlock = Annotated[
    Union[ReportBlockParagraph, ReportBlockBullets, ReportBlockTable, ReportBlockCallout],
    Field(discriminator="type"),
]


class GeminiSectionItem(BaseModel):
    """Exact schema returned by Gemini for one chapter/section."""
    section_id: str = Field(..., min_length=3, max_length=64)
    headline: str = Field(..., min_length=4, max_length=200)
    blocks: list[ReportBlock] = Field(..., min_length=1, max_length=14)
    data_gaps: list[str] = Field(default_factory=list, max_length=12)
    next_action: Optional[str] = Field(None, max_length=400)

    @field_validator("headline", mode="before")
    @classmethod
    def check_headline_words(cls, v: Any) -> str:
        s = str(v or "").strip()
        words = s.split()
        if len(words) > 20:
            raise ValueError(f"Headline exceeds 20 words ({len(words)} words).")
        return s

    @field_validator("data_gaps", mode="before")
    @classmethod
    def clean_gaps(cls, v: Any) -> list[str]:
        return _clean_str_list(v or [], max_len=240)[:12]

    @field_validator("next_action", mode="before")
    @classmethod
    def clean_action(cls, v: Any) -> Optional[str]:
        s = str(v or "").strip()
        return s[:400] if s else None


class GeminiCallEnvelope(BaseModel):
    sections: list[GeminiSectionItem] = Field(..., min_length=1, max_length=4)


class AiSectionStored(GeminiSectionItem):
    """Persisted structured chapter enriched with deterministic server metadata."""
    chapter_number: int = Field(..., ge=1, le=10)
    title: str = Field(..., min_length=2, max_length=120)
    is_fallback: bool = False
    validation_notes: list[str] = Field(default_factory=list)
    word_count: int = 0


class ReportGenerateIn(BaseModel):
    depth: DepthOption = "standard"
    language: str = Field("English", min_length=2, max_length=40)
    model_tier: ModelTier = "flash"
    force: bool = False
    sync: bool = False

    @field_validator("language", mode="before")
    @classmethod
    def normalize_language(cls, v: Any) -> str:
        # Phase 2 & user scope: keep clean default "English"
        s = str(v or "English").strip()
        return s or "English"


class ReportRegenerateIn(BaseModel):
    scope: Literal["full", "affected", "failed"] = "affected"
    depth: Optional[DepthOption] = None
    model_tier: Optional[ModelTier] = None
    sync: bool = False


class SectionRegenerateIn(BaseModel):
    model_tier: Optional[ModelTier] = None
    sync: bool = True


class ShareToggleIn(BaseModel):
    regenerate_token: bool = False


class AiReportSectionStatusOut(BaseModel):
    section_id: str
    chapter_number: int
    call_index: int
    status: str
    is_fallback: bool = False
    model_name: Optional[str] = None
    input_tokens: int = 0
    output_tokens: int = 0
    thinking_tokens: int = 0
    estimated_cost_usd: float = 0.0
    estimated_cost_inr: float = 0.0
    duration_ms: int = 0
    retries: int = 0
    validation_errors: list[str] = Field(default_factory=list)
    updated_at: datetime


class AiReportStatusOut(BaseModel):
    id: int
    idea_id: int
    report_version: int
    status: str
    depth: str
    language: str
    model_name: str
    is_stale: bool = False
    completed_calls: int = 0
    total_calls: int = 5
    completed_sections: int = 0
    total_sections: int = 10
    input_tokens: int = 0
    output_tokens: int = 0
    thinking_tokens: int = 0
    estimated_cost_usd: float = 0.0
    estimated_cost_inr: float = 0.0
    duration_ms: int = 0
    retries: int = 0
    error: Optional[str] = None
    sections: list[AiReportSectionStatusOut] = Field(default_factory=list)
    generated_at: datetime
    updated_at: datetime


class AiReportVersionItemOut(BaseModel):
    id: int
    report_version: int
    status: str
    depth: str
    language: str
    model_name: str
    is_stale: bool = False
    estimated_cost_inr: float = 0.0
    duration_ms: int = 0
    generated_at: datetime


class AiReportDetailOut(BaseModel):
    id: int
    idea_id: int
    report_version: int
    prompt_version: str
    model_name: str
    language: str
    depth: str
    data_hash: str
    is_stale: bool = False
    stale_reason: Optional[str] = None
    status: str
    reused_from_cache: bool = False
    report: dict[str, Any] = Field(default_factory=dict)
    fact_pack: dict[str, Any] = Field(default_factory=dict)
    section_statuses: list[AiReportSectionStatusOut] = Field(default_factory=list)
    input_tokens: int = 0
    output_tokens: int = 0
    thinking_tokens: int = 0
    estimated_cost_usd: float = 0.0
    estimated_cost_inr: float = 0.0
    duration_ms: int = 0
    retries: int = 0
    error: Optional[str] = None
    is_shared: bool = False
    share_token: Optional[str] = None
    generated_at: datetime
    updated_at: datetime


class PublicAiReportOut(BaseModel):
    idea_title: str
    city: Optional[str] = None
    business_type: str
    report_version: int
    language: str
    depth: str
    generated_at: datetime
    verdict: dict[str, Any] = Field(default_factory=dict)
    report: dict[str, Any] = Field(default_factory=dict)
    facts: dict[str, Any] = Field(default_factory=dict)
    sources: list[dict[str, Any]] = Field(default_factory=list)


class AiModelCostBreakdown(BaseModel):
    model_name: str
    reports_count: int
    input_tokens: int
    output_tokens: int
    thinking_tokens: int
    cost_usd: float
    cost_inr: float


class AiUserCostBreakdown(BaseModel):
    user_id: int
    email: str
    reports_count: int
    cost_usd: float
    cost_inr: float


class AiCostStatsOut(BaseModel):
    total_reports: int
    completed_reports: int
    partial_reports: int
    failed_reports: int
    fallback_sections: int
    total_input_tokens: int
    total_output_tokens: int
    total_thinking_tokens: int
    total_cost_usd: float
    total_cost_inr: float
    today_cost_inr: float
    daily_budget_inr: float
    budget_alert_inr: float
    budget_alert_triggered: bool
    daily_limit_reached: bool
    avg_duration_ms: int
    by_model: list[AiModelCostBreakdown] = Field(default_factory=list)
    by_user: list[AiUserCostBreakdown] = Field(default_factory=list)

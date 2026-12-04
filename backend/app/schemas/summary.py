from typing import Optional

from pydantic import BaseModel


class HeadlineOut(BaseModel):
    success_rate: int
    confidence: str
    potential_score: int
    evidence_score: Optional[int] = None
    has_tests: bool
    cost_to_start: float
    cash_needed: float
    first_profit_month: Optional[int] = None
    payback_month: Optional[int] = None
    success_source: str
    cost_source: str


class SummarySectionOut(BaseModel):
    key: str
    title: str
    body: str
    source_label: str


class SourceItemOut(BaseModel):
    number: int
    kind: str
    title: str
    url: Optional[str] = None
    retrieved_at: str
    used_for: str


class FinalSummaryOut(BaseModel):
    idea_id: int
    idea_title: str
    business_type: str
    rule_version: str
    generated_at: str
    share_token: Optional[str] = None
    disclaimer: str
    headline: HeadlineOut
    sections: list[SummarySectionOut]
    sources: list[SourceItemOut]


class CompareAreaOut(BaseModel):
    key: str
    label: str
    score_a: float
    score_b: float


class CompareIdeaMetaOut(BaseModel):
    id: int
    title: str
    business_type: Optional[str] = None
    potential_score: Optional[int] = None
    success_rate: Optional[int] = None
    is_finished: bool


class CompareIdeasOut(BaseModel):
    idea_a: CompareIdeaMetaOut
    idea_b: CompareIdeaMetaOut
    areas: list[CompareAreaOut]
    gap_sentence: str

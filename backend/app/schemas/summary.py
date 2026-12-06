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


class HistoryEntryOut(BaseModel):
    kind: str  # potential | summary
    label: str
    score: int
    delta: Optional[int] = None
    confidence: str
    detail: str
    created_at: str


class SummaryMonteCarloOut(BaseModel):
    trials: int = 1000
    impossible: bool = False
    break_even_prob_12m: float = 0.0
    payback_prob_24m: float = 0.0
    payback_prob_36m: float = 0.0
    runway_risk_pct: float = 0.0
    p10_cash_24m: float = 0.0
    p50_cash_24m: float = 0.0
    p90_cash_24m: float = 0.0
    recommended_cash_buffer: float = 0.0
    risk_label: str = "Moderate execution risk"


class SummaryStandoutMlItemOut(BaseModel):
    title: str
    max_overlap_pct: int
    matched_competitor: str = ""
    matched_concepts: list[str] = []
    novelty_label: str
    copy_risk: str


class SummaryStandoutMlOut(BaseModel):
    ml_novelty_score: int = 0
    competitor_features_analyzed: int = 0
    embedding_mode: str = "Hybrid Semantic Concept + TF-IDF"
    per_item: list[SummaryStandoutMlItemOut] = []
    estimate_checks: list[str] = []


class SummaryBayesianProofOut(BaseModel):
    effective_sample: float = 0.0
    raw_rate_pct: float = 0.0
    posterior_mean_pct: float = 40.0
    ci_low_pct: float = 0.0
    ci_high_pct: float = 100.0
    certainty_label: str = "Low sample — noisy"


class SummaryThemeClusterOut(BaseModel):
    theme: str
    count: int
    sentiment: str = "Neutral"
    example_quote: str = ""


class SummaryAiReportMetaOut(BaseModel):
    report_id: int
    status: str
    depth: str
    model_name: str
    generated_at: Optional[str] = None
    share_token: Optional[str] = None


class MlInsightsOut(BaseModel):
    monte_carlo: Optional[SummaryMonteCarloOut] = None
    standout_ml: Optional[SummaryStandoutMlOut] = None
    bayesian_proof: Optional[SummaryBayesianProofOut] = None
    text_clusters: list[SummaryThemeClusterOut] = []
    ai_report: Optional[SummaryAiReportMetaOut] = None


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
    score_history: list[HistoryEntryOut] = []
    ml_insights: Optional[MlInsightsOut] = None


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

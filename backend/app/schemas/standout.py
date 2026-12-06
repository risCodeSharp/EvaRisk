from typing import Optional

from pydantic import BaseModel, ConfigDict, Field, field_validator


class ImprovementIdeaOut(BaseModel):
    id: int
    business_type: str
    goal: str
    title: str
    what_to_do: str
    why_text: str
    effort: int
    one_time_cost: float
    monthly_cost: float
    points: int
    needs_proof: bool
    hard_to_copy: bool
    matches_weak_point: bool = False

    model_config = ConfigDict(from_attributes=True)


class PlanLibraryItemIn(BaseModel):
    library_idea_id: int
    proven: bool = False


class PlanCustomItemIn(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    one_time_cost: float = Field(0, ge=0, le=100_000_000)
    monthly_cost: float = Field(0, ge=0, le=100_000_000)
    proven: bool = False

    @field_validator("name", mode="before")
    @classmethod
    def strip_name(cls, v):
        if isinstance(v, str):
            return v.strip()
        return v


class StandoutPlanIn(BaseModel):
    one_time_budget: Optional[float] = Field(30_000, ge=0, le=100_000_000)
    monthly_budget: Optional[float] = Field(5_000, ge=0, le=100_000_000)
    library_items: list[PlanLibraryItemIn] = Field(default_factory=list)
    custom_items: list[PlanCustomItemIn] = Field(default_factory=list)


class PlanItemOut(BaseModel):
    id: int
    library_idea_id: Optional[int] = None
    title: str
    goal: Optional[str] = None
    one_time_cost: float
    monthly_cost: float
    points: int
    points_counted: int
    needs_proof: bool
    hard_to_copy: bool
    proven: bool
    is_custom: bool


class StandoutWarningOut(BaseModel):
    code: str
    message: str


class CostHandoffItemOut(BaseModel):
    item: str
    amount: float
    source: str = "Stand out"


class StandoutResultOut(BaseModel):
    has_saved_plan: bool
    current_score: int
    points_counted: int
    new_score: int
    uniqueness: int
    one_time_cost: float
    monthly_cost: float
    one_time_budget: Optional[float] = 30_000
    monthly_budget: Optional[float] = 5_000
    where_you_stand: dict[str, str]
    items: list[PlanItemOut]
    warnings: list[StandoutWarningOut]
    step4_startup_items: list[CostHandoffItemOut]
    step4_monthly_cost: float


class AiStandoutSuggestionOut(BaseModel):
    title: str
    goal: str = "Quality"
    what_to_do: str = ""
    why_text: str = ""
    one_time_cost: float = 0
    monthly_cost: float = 0
    hard_to_copy: bool = False


class AiStandoutSuggestOut(BaseModel):
    available: bool
    model: str
    message: str
    suggestions: list[AiStandoutSuggestionOut] = []


class StandoutJudgeItemIn(BaseModel):
    title: str
    what_to_do: str = ""
    one_time_cost: float = 0
    monthly_cost: float = 0
    hard_to_copy: bool = False
    is_custom: bool = True


class AiStandoutJudgeIn(BaseModel):
    current_score: int = 76
    new_score: int = 76
    uniqueness: int = 35
    one_time_cost: float = 0
    monthly_cost: float = 0
    one_time_budget: Optional[float] = 30_000
    monthly_budget: Optional[float] = 5_000
    items: list[StandoutJudgeItemIn] = Field(default_factory=list)


class MlItemAnalysisOut(BaseModel):
    title: str
    max_overlap_pct: int
    matched_competitor: str = ""
    matched_concepts: list[str] = []
    novelty_label: str
    copy_risk: str


class AiItemVerdictOut(BaseModel):
    title: str
    verdict: str
    reason: str
    suggested_one_time_cost: float = 0
    suggested_monthly_cost: float = 0


class AiStandoutJudgeOut(BaseModel):
    ml_novelty_score: int
    competitor_features_analyzed: int
    embedding_mode: str = "Hybrid Semantic Concept + TF-IDF"
    ml_items: list[MlItemAnalysisOut] = []
    ml_checks: list[str] = []
    ai_available: bool
    model: str
    ai_message: str
    ai_verdict: str = ""
    realism_score: Optional[int] = None
    estimate_critique: str = ""
    item_judgments: list[AiItemVerdictOut] = []
    next_actions: list[str] = []

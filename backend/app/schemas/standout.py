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

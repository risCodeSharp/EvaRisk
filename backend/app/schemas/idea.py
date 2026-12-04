from typing import Optional
from pydantic import BaseModel, Field, ConfigDict


class IdeaIn(BaseModel):
    title: Optional[str] = Field(None, max_length=120)
    business_type: Optional[str] = None
    idea_text: Optional[str] = Field(None, max_length=1000)
    who_for: Optional[str] = None
    problem: Optional[str] = None
    revenue_model: Optional[str] = None
    product_description: Optional[str] = None
    rough_price: Optional[float] = Field(None, ge=0)
    city: Optional[str] = None
    state: Optional[str] = None
    area_type: Optional[str] = None
    reach: Optional[str] = None
    experience: Optional[str] = None
    team: Optional[str] = None
    budget_band: Optional[str] = None
    hours_band: Optional[str] = None
    stage: Optional[str] = None
    report_language: Optional[str] = None


class IdeaOut(IdeaIn):
    id: int
    current_step: int
    status: str

    model_config = ConfigDict(from_attributes=True)


class DraftIn(BaseModel):
    snapshot: dict
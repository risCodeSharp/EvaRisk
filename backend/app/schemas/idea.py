from datetime import datetime
from typing import Optional
from pydantic import BaseModel, Field, ConfigDict, field_validator

# Allowed values (requirements section 5.3 and 5.4)
BUSINESS_TYPES = [
    "Food and grocery", "Services", "Retail and shops", "Education",
    "App or software", "Health and wellness", "Travel and tourism",
    "Fashion and clothing", "Other",
]
CHOICES = {
    "area_type": ["City", "Town", "Village"],
    "reach": ["One city or town", "A few cities", "Online anywhere"],
    "experience": ["None", "Some", "Strong"],
    "team": ["Alone", "With a partner", "Small team"],
    "budget_band": ["Under 50,000", "50,000 to 5 lakh", "5 to 25 lakh", "Above 25 lakh"],
    "hours_band": ["Under 10", "10 to 20", "20 to 40", "Full time"],
    "stage": ["Just an idea", "Planning", "Already selling"],
    "report_language": ["English", "Hindi", "Marathi"],
}


class IdeaBase(BaseModel):
    title: Optional[str] = Field(None, max_length=120)
    business_type: Optional[str] = None
    idea_text: Optional[str] = Field(None, max_length=1000)
    who_for: Optional[str] = Field(None, max_length=500)
    problem: Optional[str] = Field(None, max_length=1000)
    revenue_model: Optional[str] = Field(None, max_length=60)
    product_description: Optional[str] = Field(None, max_length=1000)
    rough_price: Optional[float] = Field(None, ge=0)
    city: Optional[str] = Field(None, max_length=80)
    state: Optional[str] = Field(None, max_length=80)
    area_type: Optional[str] = None
    reach: Optional[str] = None
    experience: Optional[str] = None
    team: Optional[str] = None
    budget_band: Optional[str] = None
    hours_band: Optional[str] = None
    stage: Optional[str] = None
    report_language: Optional[str] = None


class IdeaIn(IdeaBase):
    """Input rules. Blank text counts as empty. Text that is filled must be long enough."""

    @field_validator("*", mode="before")
    @classmethod
    def blank_to_none(cls, v):
        if isinstance(v, str):
            v = v.strip()
            return v or None
        return v

    @staticmethod
    def _min(v, n, label):
        if v is not None and len(v) < n:
            raise ValueError(f"{label} must be at least {n} characters")
        return v

    @field_validator("idea_text")
    @classmethod
    def check_idea(cls, v):
        return cls._min(v, 15, "Your idea")

    @field_validator("who_for")
    @classmethod
    def check_who(cls, v):
        return cls._min(v, 3, "Who it is for")

    @field_validator("problem")
    @classmethod
    def check_problem(cls, v):
        return cls._min(v, 10, "The problem")

    @field_validator("city")
    @classmethod
    def check_city(cls, v):
        return cls._min(v, 2, "City")

    @field_validator("business_type")
    @classmethod
    def check_type(cls, v):
        if v is not None and v not in BUSINESS_TYPES:
            raise ValueError("Choose one of the listed business types")
        return v

    @field_validator(*CHOICES.keys())
    @classmethod
    def check_choice(cls, v, info):
        if v is not None and v not in CHOICES[info.field_name]:
            raise ValueError(f"Choose one of the listed options for {info.field_name.replace('_', ' ')}")
        return v


class IdeaOut(IdeaBase):
    id: int
    current_step: int
    status: str
    updated_at: datetime
    latest_score: Optional[int] = None
    score_change: Optional[int] = None
    success_rate: Optional[int] = None

    model_config = ConfigDict(from_attributes=True)


class DraftIn(BaseModel):
    snapshot: dict


class IdeaFileOut(BaseModel):
    id: int
    file_name: str
    mime_type: str
    size_bytes: int

    model_config = ConfigDict(from_attributes=True)
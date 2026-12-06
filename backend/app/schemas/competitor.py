from typing import Optional
from urllib.parse import urlparse

from pydantic import BaseModel, Field, field_validator


def _clean_optional_str(v: Optional[str]) -> Optional[str]:
    if v is None:
        return None
    s = v.strip()
    return s or None


class CompetitorIn(BaseModel):
    name: Optional[str] = Field(None, max_length=120)
    website_url: Optional[str] = Field(None, max_length=500)
    price: Optional[float] = Field(None, ge=0, le=100_000_000)
    freshness_level: Optional[int] = Field(None, ge=1, le=3)
    delivery_level: Optional[int] = Field(None, ge=1, le=3)
    local_sourcing: Optional[bool] = None
    features: list[str] = Field(default_factory=list, max_length=12)
    notes: Optional[str] = Field(None, max_length=500)

    @field_validator("name", "notes", mode="before")
    @classmethod
    def clean_name(cls, v):
        return _clean_optional_str(v)

    @field_validator("features", mode="before")
    @classmethod
    def clean_features(cls, v):
        if not v:
            return []
        cleaned = []
        for item in v:
            s = str(item).strip()[:160]
            if s:
                cleaned.append(s)
        return cleaned[:12]

    @field_validator("website_url", mode="before")
    @classmethod
    def check_url(cls, v):
        s = _clean_optional_str(v)
        if s is None:
            return None
        parts = urlparse(s)
        if parts.scheme not in ("http", "https") or not parts.netloc:
            raise ValueError("Website URL must start with http:// or https://")
        return s


class OfferIn(BaseModel):
    price: Optional[float] = Field(None, ge=0, le=100_000_000)
    price_max: Optional[float] = Field(None, ge=0, le=100_000_000)
    freshness_level: Optional[int] = Field(None, ge=1, le=3)
    delivery_level: Optional[int] = Field(None, ge=1, le=3)
    local_sourcing: Optional[bool] = None


class CompetitorsSaveIn(BaseModel):
    competitors: list[CompetitorIn] = Field(default_factory=list, max_length=5)
    offer: OfferIn = Field(default_factory=OfferIn)


class ComparisonPointOut(BaseModel):
    key: str
    label: str
    status: str
    own_display: str
    competitor_display: str


class CompareFlagOut(BaseModel):
    code: str
    message: str


class CompareOut(BaseModel):
    points: list[ComparisonPointOut]
    wins: int
    comparable: int
    verdict: str
    flags: list[CompareFlagOut]
    ignored_blank_rows: int
    typical_market_price: Optional[float] = None


class CompetitorsStateOut(BaseModel):
    competitors: list[CompetitorIn]
    offer: OfferIn
    comparison: CompareOut


class CompetitorReadIn(BaseModel):
    url: str = Field(min_length=4, max_length=500)


class FoundPriceOut(BaseModel):
    value: float
    label: str


class CompetitorReadOut(BaseModel):
    readable: bool
    message: str = ""
    url: str
    title: str = ""
    retrieved_at: Optional[str] = None
    source_id: Optional[int] = None
    prices: list[FoundPriceOut] = []


class AiCompetitorDiscoverIn(BaseModel):
    area: str = ""


class AiCompetitorFeatureIn(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    website_url: Optional[str] = Field(None, max_length=500)


class AiCompetitorItemOut(BaseModel):
    name: str
    website_url: str = ""
    price: Optional[float] = None
    freshness_level: Optional[int] = None
    delivery_level: Optional[int] = None
    local_sourcing: Optional[bool] = None
    serving_area: str = ""
    features: list[str] = []
    notes: str = ""


class AiCompetitorOut(BaseModel):
    available: bool
    model: str
    message: str
    competitors: list[AiCompetitorItemOut] = []


class AiCriterionDimOut(BaseModel):
    label: str
    level_3: str
    level_2: str
    level_1: str


class AiCriterionBoolOut(BaseModel):
    label: str
    yes_label: str = "Yes"
    no_label: str = "No"


class AiOfferSuggestionOut(BaseModel):
    price: Optional[float] = None
    freshness_level: Optional[int] = None
    delivery_level: Optional[int] = None
    local_sourcing: Optional[bool] = None


class AiCompetitorCriteriaOut(BaseModel):
    available: bool
    model: str
    message: str
    quality: Optional[AiCriterionDimOut] = None
    speed: Optional[AiCriterionDimOut] = None
    local: Optional[AiCriterionBoolOut] = None
    suggested_offer: Optional[AiOfferSuggestionOut] = None

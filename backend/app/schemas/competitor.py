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

    @field_validator("name", mode="before")
    @classmethod
    def clean_name(cls, v):
        return _clean_optional_str(v)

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

from datetime import datetime
from typing import Literal, Optional

from pydantic import BaseModel, ConfigDict, Field


class AssessIn(BaseModel):
    """Step 2 inputs. Every input may be empty (null); empty inputs use cautious defaults."""
    price: Optional[float] = Field(None, ge=0, le=100_000_000)
    cost_per_unit: Optional[float] = Field(None, ge=0, le=100_000_000)
    budget: Optional[float] = Field(None, ge=0, le=10_000_000_000)
    customers_per_month: Optional[float] = Field(None, ge=0, le=100_000_000)
    buy_share: Optional[float] = Field(None, ge=0, le=100)
    competition: Optional[Literal["none", "few", "many", "giant"]] = None
    proof: Optional[Literal["idea", "talked", "prototype", "paying"]] = None
    # Typical market price (typed, or read from a web page). Empty uses the sample 180.
    market_price: Optional[float] = Field(None, gt=0, le=100_000_000)
    market_source: Optional[str] = Field(None, max_length=500)


class DimensionOut(BaseModel):
    name: str
    value: float
    weight: float


class FlagOut(BaseModel):
    code: str
    message: str
    penalty: int


class AssessOut(BaseModel):
    id: int
    total_score: int
    band: str
    confidence: str
    penalty: int
    dimensions: list[DimensionOut]
    flags: list[FlagOut]
    unfilled: list[str]
    inputs: AssessIn
    step3_market_price: Optional[float] = None
    rule_version: str
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)


class AssessHistoryItemOut(BaseModel):
    id: int
    total_score: int
    delta: Optional[int] = None
    band: str
    confidence: str
    penalty: int
    price: Optional[float] = None
    market_price: Optional[float] = None
    rule_version: str
    created_at: datetime


class PriceLookupIn(BaseModel):
    url: str = Field(min_length=4, max_length=500)


class FoundPrice(BaseModel):
    value: float
    label: str


class PriceLookupOut(BaseModel):
    readable: bool
    message: str = ""
    url: str
    title: str = ""
    retrieved_at: Optional[datetime] = None
    prices: list[FoundPrice] = []


class AiRangeItemOut(BaseModel):
    min: float
    max: float
    suggested: float
    step: float
    reason: str = ""


class AiRangeSetOut(BaseModel):
    price: AiRangeItemOut
    cost_per_unit: AiRangeItemOut
    budget: AiRangeItemOut
    customers_per_month: AiRangeItemOut
    buy_share: AiRangeItemOut


class AiRangesOut(BaseModel):
    available: bool
    model: str
    message: str
    summary_note: str = ""
    ranges: Optional[AiRangeSetOut] = None


class AiMarketPriceLookupIn(BaseModel):
    area: str = ""


class AiMarketPriceItemOut(BaseModel):
    name: str
    price: float
    unit: str = ""
    channel: str
    location: str = ""
    serving_area: str = ""
    website: str = ""


class AiMarketPricesOut(BaseModel):
    available: bool
    model: str
    message: str
    summary: str = ""
    typical_price: Optional[float] = None
    items: list[AiMarketPriceItemOut] = []
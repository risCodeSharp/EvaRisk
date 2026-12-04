from datetime import datetime
from typing import Literal, Optional

from pydantic import BaseModel, Field, field_validator


class StartupCostItemIn(BaseModel):
    item: str = Field(min_length=1, max_length=120)
    amount: float = Field(0, ge=0, le=100_000_000)
    source: str = Field("Owner", max_length=40)

    @field_validator("item", mode="before")
    @classmethod
    def strip_item(cls, v):
        return v.strip() if isinstance(v, str) else v


class PricingIn(BaseModel):
    quality_option: Literal["budget", "standard", "premium"] = "standard"
    final_price: float = Field(..., gt=0, le=100_000_000)
    cost_per_unit: float = Field(..., ge=0, le=100_000_000)
    fixed_monthly_cost: float = Field(0, ge=0, le=100_000_000)
    monthly_growth: float = Field(..., ge=1, le=100_000_000)
    startup_items: list[StartupCostItemIn] = Field(default_factory=list)


class MonthPointOut(BaseModel):
    month: int
    units: float
    monthly_profit: float
    cumulative_net: float


class PricingOut(BaseModel):
    has_saved_plan: bool
    id: Optional[int] = None
    quality_option: str
    final_price: float
    cost_per_unit: float
    fixed_monthly_cost: float
    monthly_growth: float
    startup_items: list[StartupCostItemIn]
    startup_total: float
    profit_per_unit: float
    impossible: bool
    message: str = ""
    break_even_units: Optional[int] = None
    first_profit_month: Optional[int] = None
    payback_month: Optional[int] = None
    cash_needed: Optional[float] = None
    timeline: list[MonthPointOut] = []
    step3b_startup_items: list[StartupCostItemIn] = []
    step3b_monthly_cost: float = 0
    created_at: Optional[datetime] = None

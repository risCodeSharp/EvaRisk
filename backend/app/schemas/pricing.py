from datetime import datetime
from typing import Any, Literal, Optional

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
    pricing_model: Optional[str] = Field(None, max_length=32)
    model_extras: Optional[dict[str, Any]] = None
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


class SensitivityCaseOut(BaseModel):
    key: str
    label: str
    note: str
    impossible: bool
    break_even_units: Optional[int] = None
    first_profit_month: Optional[int] = None
    payback_month: Optional[int] = None
    cash_needed: Optional[float] = None


class MonteCarloRiskOut(BaseModel):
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


class PricingOut(BaseModel):
    has_saved_plan: bool
    id: Optional[int] = None
    quality_option: str
    pricing_model: Optional[str] = None
    model_extras: Optional[dict[str, Any]] = None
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
    sensitivity: list[SensitivityCaseOut] = []
    monte_carlo: Optional[MonteCarloRiskOut] = None
    step3b_startup_items: list[StartupCostItemIn] = []
    step3b_monthly_cost: float = 0
    step2_price: Optional[float] = None
    step2_cost_per_unit: Optional[float] = None
    step2_budget: Optional[float] = None
    step2_customers_per_month: Optional[float] = None
    step2_buy_share: Optional[float] = None
    step2_market_price: Optional[float] = None
    created_at: Optional[datetime] = None


class AiPriceOfferItemOut(BaseModel):
    name: str
    price: float
    cost_per_unit: float
    billing: str = ""
    summary: str = ""
    units_per_pack: Optional[int] = None
    take_rate_pct: Optional[float] = None


class AiRecommendedModelOut(BaseModel):
    kind: Literal[
        "tiers",
        "products",
        "license",
        "projects",
        "services",
        "usage",
        "rental",
        "commission",
    ]
    reason: str = ""


class AiQualityTierOut(BaseModel):
    key: Literal["budget", "standard", "premium"]
    label: str
    desc: str
    price: float
    cost: float


class AiStartupCostItemOut(BaseModel):
    item: str
    amount: float


class AiPricingSuggestIn(BaseModel):
    preferred_kind: Optional[
        Literal[
            "tiers",
            "products",
            "license",
            "projects",
            "services",
            "usage",
            "rental",
            "commission",
        ]
    ] = None


class AiPricingSuggestOut(BaseModel):
    available: bool
    model: str = ""
    message: str = ""
    model_kind: Literal[
        "tiers",
        "products",
        "license",
        "projects",
        "services",
        "usage",
        "rental",
        "commission",
    ] = "tiers"
    offers: list[AiPriceOfferItemOut] = []
    quality_options: list[AiQualityTierOut] = []
    startup_items: list[AiStartupCostItemOut] = []
    suggested_fixed_monthly_cost: Optional[float] = None
    suggested_monthly_growth: Optional[int] = None
    capacity_per_month: Optional[int] = None
    recommended_models: list[AiRecommendedModelOut] = []

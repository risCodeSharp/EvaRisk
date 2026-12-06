from typing import Literal, Optional

from pydantic import BaseModel, Field, field_validator


class ExpenseItemIn(BaseModel):
    category: Literal["rent", "team", "server", "other"]
    name: str = Field(min_length=1, max_length=120)
    quantity: int = Field(1, ge=1, le=1000)
    unit_cost: float = Field(0, ge=0, le=100_000_000)
    requirement: str = Field("", max_length=240)

    @field_validator("name", "requirement", mode="before")
    @classmethod
    def strip_text(cls, v):
        return v.strip() if isinstance(v, str) else ("" if v is None else v)


class ExpenseItemOut(ExpenseItemIn):
    line_total: float = 0


class ExpensesSaveIn(BaseModel):
    items: list[ExpenseItemIn] = Field(default_factory=list)
    sync_to_pricing: bool = True


class ExpensePricingSummaryOut(BaseModel):
    has_saved_plan: bool
    final_price: float
    cost_per_unit: float
    monthly_growth: float
    startup_total: float
    fixed_monthly_cost: float
    synced: bool = False


class ExpensesStateOut(BaseModel):
    has_saved_expenses: bool
    items: list[ExpenseItemOut] = []
    rent_total: float = 0
    team_total: float = 0
    team_headcount: int = 0
    server_total: float = 0
    other_total: float = 0
    step3b_monthly_cost: float = 0
    operating_total: float = 0
    total_monthly_cost: float = 0
    pricing_summary: ExpensePricingSummaryOut


class AiExpensesSuggestOut(BaseModel):
    available: bool
    model: str = ""
    message: str = ""
    items: list[ExpenseItemIn] = []

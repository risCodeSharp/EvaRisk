"""Step 4 break-even and profit timeline. Pure functions, no database access (sections 5.6, 6.6, 20.1, 20.6)."""
from dataclasses import dataclass, field
from math import ceil
from typing import Optional

QUALITY_DEFAULTS = {
    "budget": {"label": "Budget", "price": 200.0, "cost_per_unit": 130.0},
    "standard": {"label": "Fresh daily (Standard)", "price": 250.0, "cost_per_unit": 150.0},
    "premium": {"label": "Premium", "price": 320.0, "cost_per_unit": 200.0},
}

DEFAULT_STARTUP_ITEMS = [
    {"item": "Equipment", "amount": 40000.0, "source": "Owner"},
    {"item": "Packaging", "amount": 15000.0, "source": "Owner"},
    {"item": "Website", "amount": 20000.0, "source": "Owner"},
    {"item": "First stock", "amount": 25000.0, "source": "Owner"},
    {"item": "Marketing", "amount": 30000.0, "source": "Owner"},
]

MAX_MONTHS = 36


@dataclass
class MonthPoint:
    month: int
    units: float
    monthly_profit: float
    cumulative_net: float


@dataclass
class PricingResult:
    profit_per_unit: float
    impossible: bool
    message: str
    startup_total: float
    break_even_units: Optional[int] = None
    first_profit_month: Optional[int] = None
    payback_month: Optional[int] = None
    cash_needed: Optional[float] = None
    timeline: list[MonthPoint] = field(default_factory=list)


def calculate_pricing(
    final_price: float,
    cost_per_unit: float,
    fixed_monthly_cost: float,
    monthly_growth: float,
    startup_total: float,
) -> PricingResult:
    profit_per_unit = round(final_price - cost_per_unit, 2)
    if profit_per_unit <= 0:
        return PricingResult(
            profit_per_unit=profit_per_unit,
            impossible=True,
            message="Break-even is impossible when price is at or below cost per unit.",
            startup_total=round(startup_total, 2),
        )

    break_even_units = 0 if fixed_monthly_cost <= 0 else ceil(fixed_monthly_cost / profit_per_unit)

    first_profit_month: Optional[int] = None
    losses_before_profit = 0.0
    total_profit_from_first = 0.0
    payback_month: Optional[int] = None
    cash_needed: Optional[float] = None
    timeline: list[MonthPoint] = []
    cumulative_net = -startup_total

    for month in range(1, MAX_MONTHS + 1):
        units = monthly_growth * month
        monthly_profit = units * profit_per_unit - fixed_monthly_cost
        cumulative_net += monthly_profit

        if first_profit_month is None:
            if monthly_profit > 0:
                first_profit_month = month
                cash_needed = round(startup_total + losses_before_profit, 2)
                total_profit_from_first = monthly_profit
                if total_profit_from_first >= cash_needed:
                    payback_month = month
            else:
                losses_before_profit += abs(monthly_profit)
        else:
            total_profit_from_first += monthly_profit
            if payback_month is None and cash_needed is not None and total_profit_from_first >= cash_needed:
                payback_month = month

        timeline.append(MonthPoint(
            month=month,
            units=round(units, 2),
            monthly_profit=round(monthly_profit, 2),
            cumulative_net=round(cumulative_net, 2),
        ))

    if first_profit_month is None:
        # Still unprofitable at month 36
        cash_needed = round(startup_total + losses_before_profit, 2)

    return PricingResult(
        profit_per_unit=profit_per_unit,
        impossible=False,
        message="",
        startup_total=round(startup_total, 2),
        break_even_units=break_even_units,
        first_profit_month=first_profit_month,
        payback_month=payback_month,
        cash_needed=cash_needed,
        timeline=timeline,
    )


def calculate_sensitivity(
    final_price: float,
    cost_per_unit: float,
    fixed_monthly_cost: float,
    monthly_growth: float,
    startup_total: float,
) -> list[dict]:
    """Compute Best, Realistic, -50% growth, +20% fixed cost, and Worst-case runway scenarios."""
    scenarios = [
        ("best", "Best case", "+25% growth, -10% fixed cost", monthly_growth * 1.25, fixed_monthly_cost * 0.90),
        ("realistic", "Realistic (yours)", "Your current numbers", monthly_growth, fixed_monthly_cost),
        ("slow_growth", "50% lower growth", "Customer growth halved", max(0.1, monthly_growth * 0.50), fixed_monthly_cost),
        ("higher_cost", "20% higher fixed cost", "Fixed monthly cost +20%", monthly_growth, fixed_monthly_cost * 1.20),
        ("worst", "Worst case", "-50% growth & +20% fixed cost", max(0.1, monthly_growth * 0.50), fixed_monthly_cost * 1.20),
    ]
    out = []
    for key, label, note, growth_val, fixed_val in scenarios:
        res = calculate_pricing(
            final_price=final_price,
            cost_per_unit=cost_per_unit,
            fixed_monthly_cost=fixed_val,
            monthly_growth=growth_val,
            startup_total=startup_total,
        )
        out.append({
            "key": key,
            "label": label,
            "note": note,
            "impossible": res.impossible,
            "break_even_units": res.break_even_units,
            "first_profit_month": res.first_profit_month,
            "payback_month": res.payback_month,
            "cash_needed": res.cash_needed,
        })
    return out

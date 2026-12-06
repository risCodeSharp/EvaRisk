"""Step 4 break-even and profit timeline. Pure functions, no database access (sections 5.6, 6.6, 20.1, 20.6)."""
from dataclasses import dataclass, field
from math import ceil
import random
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


def _percentile(sorted_vals: list[float], pct: float) -> float:
    if not sorted_vals:
        return 0.0
    pos = (len(sorted_vals) - 1) * (pct / 100.0)
    lo = int(pos)
    hi = min(len(sorted_vals) - 1, lo + 1)
    frac = pos - lo
    return round(sorted_vals[lo] * (1.0 - frac) + sorted_vals[hi] * frac, 2)


def run_monte_carlo_simulation(
    final_price: float,
    cost_per_unit: float,
    fixed_monthly_cost: float,
    monthly_growth: float,
    startup_total: float,
    trials: int = 1000,
    seed: int = 42,
) -> dict:
    """Simulate stochastic 36-month cash flows across demand, cost, and overhead uncertainty."""
    margin = final_price - cost_per_unit
    if final_price <= 0 or margin <= 0:
        return {
            "trials": trials,
            "impossible": True,
            "break_even_prob_12m": 0.0,
            "payback_prob_24m": 0.0,
            "payback_prob_36m": 0.0,
            "runway_risk_pct": 100.0,
            "p10_cash_24m": round(-startup_total, 2),
            "p50_cash_24m": round(-startup_total, 2),
            "p90_cash_24m": round(-startup_total, 2),
            "recommended_cash_buffer": round(max(0.0, startup_total), 2),
            "risk_label": "Unit economics negative",
        }

    det = calculate_pricing(
        final_price=final_price,
        cost_per_unit=cost_per_unit,
        fixed_monthly_cost=fixed_monthly_cost,
        monthly_growth=monthly_growth,
        startup_total=startup_total,
    )
    planned_cash = det.cash_needed if (not det.impossible and det.cash_needed) else startup_total

    rng = random.Random(seed)
    be_12m = 0
    pb_24m = 0
    pb_36m = 0
    overrun_count = 0
    cash_24m: list[float] = []
    peak_drawdowns: list[float] = []
    safe_cap = max(1.0, planned_cash * 1.25)

    for _ in range(trials):
        # Trial-level regime drift + month-to-month execution noise
        demand_mult = max(0.35, min(1.85, rng.gauss(1.0, 0.25)))
        cost_mult = max(0.75, min(1.35, rng.gauss(1.0, 0.08)))
        fixed_mult = max(0.80, min(1.35, rng.gauss(1.0, 0.08)))

        cum_cash = -startup_total
        min_cash = cum_cash
        hit_be_12 = False
        hit_pb_24 = False
        hit_pb_36 = False
        m24_val = cum_cash

        for month in range(1, MAX_MONTHS + 1):
            noise = max(0.55, min(1.55, rng.gauss(1.0, 0.14)))
            units = max(0.0, monthly_growth * month * demand_mult * noise)
            unit_margin = final_price - (cost_per_unit * cost_mult)
            monthly_profit = units * unit_margin - (fixed_monthly_cost * fixed_mult)
            cum_cash += monthly_profit
            if cum_cash < min_cash:
                min_cash = cum_cash
            if month <= 12 and monthly_profit > 0:
                hit_be_12 = True
            if month <= 24 and cum_cash >= 0:
                hit_pb_24 = True
            if cum_cash >= 0:
                hit_pb_36 = True
            if month == 24:
                m24_val = cum_cash

        if hit_be_12:
            be_12m += 1
        if hit_pb_24:
            pb_24m += 1
        if hit_pb_36:
            pb_36m += 1
        drawdown = max(0.0, -min_cash)
        if startup_total > 0 and drawdown > safe_cap:
            overrun_count += 1
        cash_24m.append(m24_val)
        peak_drawdowns.append(drawdown)

    cash_24m.sort()
    peak_drawdowns.sort()
    pb24_pct = round(pb_24m * 100.0 / trials, 1)
    be12_pct = round(be_12m * 100.0 / trials, 1)
    runway_pct = round(overrun_count * 100.0 / trials, 1)

    if pb24_pct >= 70.0 and runway_pct <= 25.0:
        risk_label = "Low financial risk"
    elif pb24_pct >= 40.0:
        risk_label = "Moderate execution risk"
    else:
        risk_label = "High runway risk"

    return {
        "trials": trials,
        "impossible": False,
        "break_even_prob_12m": be12_pct,
        "payback_prob_24m": pb24_pct,
        "payback_prob_36m": round(pb_36m * 100.0 / trials, 1),
        "runway_risk_pct": runway_pct,
        "p10_cash_24m": _percentile(cash_24m, 10),
        "p50_cash_24m": _percentile(cash_24m, 50),
        "p90_cash_24m": _percentile(cash_24m, 90),
        "recommended_cash_buffer": _percentile(peak_drawdowns, 90),
        "risk_label": risk_label,
    }

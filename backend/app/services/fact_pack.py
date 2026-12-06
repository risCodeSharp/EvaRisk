"""Phase 1 & 8: Deterministic, bounded JSON Fact Pack & stable input hash builder."""
from __future__ import annotations

import hashlib
import json
import re
from datetime import datetime, timezone
from typing import Any, Optional

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import (
    Assessment,
    AssessmentDimension,
    Competitor,
    FinalSummary,
    Idea,
    IdeaFile,
    ImprovementIdea,
    Offer,
    OperatingExpense,
    PlanItem,
    PricingPlan,
    RealityFlag,
    Source,
    StandoutConfig,
    StartupCost,
    Test,
    TestAnswer,
    TestQuestion,
    TestResponse,
    TestResult,
)
from app.services.compare import CompetitorItem, OfferItem, compare_competitors
from app.services.evidence import EVIDENCE_RULES, EvidenceInput, evaluate_evidence
from app.services.pricing import DEFAULT_STARTUP_ITEMS, calculate_pricing, calculate_sensitivity
from app.services.rules import get_active_rule_version
from app.services.scoring import PotentialInput, is_lean_digital_idea, score_potential
from app.services.standout import STANDOUT_RULES, StandoutItem, evaluate_standout, format_inr, where_you_stand
from app.services.success import calculate_success_rate, overall_confidence

FACT_PACK_VERSION = "2026-12-05.v1"

# PII scrub patterns for open-text respondent quotes (Phase 1 & 15)
_EMAIL_RE = re.compile(r"\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b")
_PHONE_RE = re.compile(r"(?:\+?\d[\d\s\-()]{6,}\d)")


def _fmt_num(val: float) -> str:
    """Format float cleanly without noisy .0 suffixes."""
    r = round(float(val), 1)
    return str(int(r)) if r == int(r) else str(r)


def _parse_budget_cap(budget_band: Optional[str], step2_budget: Optional[float]) -> Optional[float]:
    """Extract upper rupee budget cap from Step 1 budget_band or Step 2 budget input."""
    if budget_band:
        nums = [float(m.replace(",", "")) for m in re.findall(r"[\d,]{3,}", budget_band)]
        if nums:
            return max(nums)
    if step2_budget is not None and float(step2_budget) > 0:
        return float(step2_budget)
    return None


def _sanitize_quote(text: str, max_len: int = 180) -> str:
    clean = " ".join((text or "").split()).strip()
    clean = _EMAIL_RE.sub("[redacted-email]", clean)
    clean = _PHONE_RE.sub("[redacted-phone]", clean)
    return clean[:max_len]


def _parse_json_list(raw: Optional[str]) -> list[str]:
    if not raw:
        return []
    try:
        parsed = json.loads(raw)
        if isinstance(parsed, list):
            return [str(x).strip() for x in parsed if str(x).strip()]
    except (TypeError, ValueError):
        pass
    return []


def _parse_json_dict(raw: Optional[str]) -> dict[str, Any]:
    if not raw:
        return {}
    try:
        parsed = json.loads(raw)
        return parsed if isinstance(parsed, dict) else {}
    except (TypeError, ValueError):
        return {}


def _deterministic_verdict(
    *,
    success_rate: int,
    has_tests: bool,
    evidence_conf: str,
    pricing_impossible: bool,
    high_risk_count: int,
    payback_month: Optional[int],
) -> tuple[str, str]:
    """Deterministic Go / Conditional Go / Pivot verdict derived strictly from written rules."""
    if pricing_impossible:
        return (
            "Pivot",
            "Unit selling price is at or below unit cost, making break-even impossible until unit economics change.",
        )
    if success_rate < 40:
        return (
            "Pivot",
            f"Success rate is {success_rate}% (<40%), signaling fundamental feasibility or market weaknesses to address before launch.",
        )
    if has_tests and success_rate >= 70 and evidence_conf != "Low" and high_risk_count == 0 and payback_month is not None:
        return (
            "Go",
            f"Success rate is {success_rate}% backed by verified customer tests, healthy payback (Month {payback_month}), and no critical flags.",
        )
    reasons: list[str] = []
    if not has_tests:
        reasons.append("customer validation tests are not yet recorded")
    elif evidence_conf == "Low":
        reasons.append("customer test confidence is still Low")
    if payback_month is None:
        reasons.append("payback falls outside 36 months")
    if high_risk_count > 0:
        reasons.append(f"{high_risk_count} reality-check warning(s) remain active")
    if not reasons:
        reasons.append(f"success rate of {success_rate}% warrants staged proof before full scale")
    return ("Conditional Go", f"Promising baseline ({success_rate}%), but proceed in stages because " + " and ".join(reasons) + ".")


def compute_idea_data_hash(
    idea: Idea,
    db: Session,
    *,
    depth: str = "standard",
    language: str = "English",
    active_rule_version: Optional[str] = None,
) -> str:
    """Stable SHA-256 hash of Steps 1–7 inputs + rule version + depth + language.

    Excludes volatile timestamps (`created_at`, `updated_at`), unrelated view state (`current_step`),
    and spam/screened-out metadata except normalized valid inputs.
    """
    rule_row, _ = get_active_rule_version(db)
    rule_name = active_rule_version or rule_row.name

    latest_assess = db.scalars(
        select(Assessment).where(Assessment.idea_id == idea.id).order_by(Assessment.id.desc())
    ).first()
    comp_rows = db.scalars(select(Competitor).where(Competitor.idea_id == idea.id).order_by(Competitor.id)).all()
    offer_row = db.scalar(select(Offer).where(Offer.idea_id == idea.id))
    plan_rows = db.scalars(select(PlanItem).where(PlanItem.idea_id == idea.id).order_by(PlanItem.id)).all()
    cfg = db.scalar(select(StandoutConfig).where(StandoutConfig.idea_id == idea.id))
    latest_pricing = db.scalars(
        select(PricingPlan).where(PricingPlan.idea_id == idea.id).order_by(PricingPlan.id.desc())
    ).first()
    startup_rows = (
        db.scalars(select(StartupCost).where(StartupCost.pricing_plan_id == latest_pricing.id).order_by(StartupCost.id)).all()
        if latest_pricing
        else []
    )
    expense_rows = db.scalars(
        select(OperatingExpense).where(OperatingExpense.idea_id == idea.id).order_by(OperatingExpense.id)
    ).all()
    latest_test = db.scalars(select(Test).where(Test.idea_id == idea.id).order_by(Test.id.desc())).first()
    q_rows = (
        db.scalars(select(TestQuestion).where(TestQuestion.test_id == latest_test.id).order_by(TestQuestion.position, TestQuestion.id)).all()
        if latest_test
        else []
    )
    result_rows = db.scalars(select(TestResult).where(TestResult.idea_id == idea.id).order_by(TestResult.test_type)).all()
    resp_rows = (
        db.scalars(
            select(TestResponse).where(
                TestResponse.test_id == latest_test.id,
                TestResponse.is_spam == False,  # noqa: E712
                TestResponse.screened_out == False,  # noqa: E712
            ).order_by(TestResponse.id)
        ).all()
        if latest_test
        else []
    )

    canonical = {
        "fact_pack_version": FACT_PACK_VERSION,
        "depth": (depth or "standard").strip().lower(),
        "language": (language or "English").strip(),
        "rule_version": rule_name,
        "idea": {
            "title": idea.title,
            "business_type": idea.business_type,
            "idea_text": idea.idea_text,
            "who_for": idea.who_for,
            "problem": idea.problem,
            "revenue_model": idea.revenue_model,
            "product_description": idea.product_description,
            "rough_price": idea.rough_price,
            "city": idea.city,
            "state": idea.state,
            "area_type": idea.area_type,
            "reach": idea.reach,
            "experience": idea.experience,
            "team": idea.team,
            "budget_band": idea.budget_band,
            "hours_band": idea.hours_band,
            "stage": idea.stage,
        },
        "assessment": {
            "rule_version": latest_assess.rule_version,
            "price": latest_assess.price,
            "cost_per_unit": latest_assess.cost_per_unit,
            "budget": latest_assess.budget,
            "customers_per_month": latest_assess.customers_per_month,
            "buy_share": latest_assess.buy_share,
            "competition": latest_assess.competition,
            "proof": latest_assess.proof,
            "market_price": latest_assess.market_price,
            "market_source": latest_assess.market_source,
            "total_score": latest_assess.total_score,
        }
        if latest_assess
        else None,
        "competitors": [
            {
                "name": c.name,
                "website_url": c.website_url,
                "price": c.price,
                "freshness_level": c.freshness_level,
                "delivery_level": c.delivery_level,
                "local_sourcing": c.local_sourcing,
                "features": _parse_json_list(c.features_json),
                "notes": c.notes,
            }
            for c in comp_rows
        ],
        "offer": {
            "price": offer_row.price,
            "price_max": offer_row.price_max,
            "freshness_level": offer_row.freshness_level,
            "delivery_level": offer_row.delivery_level,
            "local_sourcing": offer_row.local_sourcing,
        }
        if offer_row
        else None,
        "standout": {
            "one_time_budget": cfg.one_time_budget if cfg else None,
            "monthly_budget": cfg.monthly_budget if cfg else None,
            "items": [
                {
                    "library_idea_id": p.library_idea_id,
                    "custom_name": p.custom_name,
                    "one_time_cost": p.one_time_cost,
                    "monthly_cost": p.monthly_cost,
                    "proven": p.proven,
                }
                for p in plan_rows
            ],
        },
        "pricing": {
            "quality_option": latest_pricing.quality_option,
            "pricing_model": latest_pricing.pricing_model,
            "model_extras": latest_pricing.model_extras,
            "final_price": latest_pricing.final_price,
            "cost_per_unit": latest_pricing.cost_per_unit,
            "fixed_monthly_cost": latest_pricing.fixed_monthly_cost,
            "monthly_growth": latest_pricing.monthly_growth,
            "startup_costs": [{"item": s.item, "amount": s.amount, "source": s.source} for s in startup_rows],
        }
        if latest_pricing
        else None,
        "expenses": [
            {
                "category": e.category,
                "name": e.name,
                "quantity": e.quantity,
                "unit_cost": e.unit_cost,
                "requirement": e.requirement,
            }
            for e in expense_rows
        ],
        "tests": {
            "test_id": latest_test.id if latest_test else None,
            "version": latest_test.version if latest_test else None,
            "title": latest_test.title if latest_test else None,
            "status": latest_test.status if latest_test else None,
            "questions": [
                {"position": q.position, "text": q.text, "type": q.question_type, "purpose": q.purpose}
                for q in q_rows
            ],
            "results": [
                {"type": r.test_type, "sample": r.sample_size, "pos": r.positive_count, "met": r.target_met}
                for r in result_rows
            ],
            "valid_response_count": len(resp_rows),
            "last_valid_response_id": resp_rows[-1].id if resp_rows else None,
        },
    }
    encoded = json.dumps(canonical, sort_keys=True, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    return hashlib.sha256(encoded).hexdigest()


def prepare_report_fact_pack(
    idea_id: int,
    db: Session,
    report_options: Optional[dict[str, Any]] = None,
) -> dict[str, Any]:
    """Build the complete, bounded, source-traced Fact Pack from Steps 1–8."""
    opts = report_options or {}
    depth = str(opts.get("depth") or "standard").strip().lower()
    if depth not in {"brief", "standard", "detailed"}:
        depth = "standard"
    language = str(opts.get("language") or "English").strip() or "English"

    idea = db.get(Idea, idea_id)
    if not idea:
        raise ValueError(f"Idea {idea_id} not found")

    rule_row, active_params = get_active_rule_version(db)
    pot_rules = active_params.get("potential", {})
    lean_digital = is_lean_digital_idea(idea.business_type, idea.reach, idea.revenue_model)

    facts: dict[str, dict[str, Any]] = {}
    unavailable_gaps: list[dict[str, str]] = []

    def add_fact(
        fid: str,
        label: str,
        value: Any,
        *,
        display: Optional[str] = None,
        step: str,
        record: str,
        status: Optional[str] = None,
        chapters: list[int],
    ) -> str:
        eff_status = status or ("missing" if value is None or value == "" else "verified")
        eff_display = display if display is not None else ("Unavailable" if value is None or value == "" else str(value))
        facts[fid] = {
            "label": label,
            "value": value,
            "display": eff_display,
            "source_step": step,
            "source_record": record,
            "status": eff_status,
            "chapters": chapters,
        }
        return fid

    # ---------------- STEP 1: IDEA PROFILE ----------------
    uploaded_files = db.scalars(select(IdeaFile).where(IdeaFile.idea_id == idea.id)).all()
    add_fact("F_IDEA_TITLE", "Startup idea name", idea.title, step="Step 1", record=f"ideas:{idea.id}", chapters=[1, 2, 10])
    add_fact("F_IDEA_TYPE", "Business category", idea.business_type, step="Step 1", record=f"ideas:{idea.id}", chapters=[1, 2, 3, 4])
    add_fact("F_IDEA_DESC", "Idea description", idea.idea_text, step="Step 1", record=f"ideas:{idea.id}", chapters=[1, 2, 5])
    add_fact("F_IDEA_WHO", "Target customers", idea.who_for, step="Step 1", record=f"ideas:{idea.id}", chapters=[1, 2, 4, 8])
    add_fact("F_IDEA_PROBLEM", "Problem solved", idea.problem, step="Step 1", record=f"ideas:{idea.id}", chapters=[1, 2, 8])
    add_fact("F_IDEA_REVENUE", "Revenue model label", idea.revenue_model, step="Step 1", record=f"ideas:{idea.id}", chapters=[1, 2, 6])
    online_only = str(idea.reach or "").strip().lower() == "online anywhere"
    add_fact(
        "F_IDEA_CITY",
        "Target city / hubs",
        idea.city if not online_only else (idea.city or "Online anywhere"),
        display="Not restricted to a single city (Online anywhere)" if online_only and not idea.city else (idea.city or "Unavailable (Step 1 city missing)"),
        step="Step 1",
        record=f"ideas:{idea.id}",
        status="verified" if (online_only or idea.city) else "missing",
        chapters=[1, 2, 4, 10],
    )
    add_fact(
        "F_IDEA_STATE",
        "Target state / region",
        idea.state if not online_only else (idea.state or "Pan-India / Online"),
        display="Pan-India / Online" if online_only and not idea.state else (idea.state or "Unavailable"),
        step="Step 1",
        record=f"ideas:{idea.id}",
        status="verified" if (online_only or idea.state) else "missing",
        chapters=[2],
    )
    add_fact("F_IDEA_REACH", "Customer reach", idea.reach, step="Step 1", record=f"ideas:{idea.id}", chapters=[2, 3, 10])
    add_fact(
        "F_IDEA_AREA",
        "Area type",
        idea.area_type if not online_only else (idea.area_type or "Online"),
        display="Online" if online_only and not idea.area_type else (idea.area_type or "Unavailable"),
        step="Step 1",
        record=f"ideas:{idea.id}",
        status="verified" if (online_only or idea.area_type) else "missing",
        chapters=[2, 10],
    )
    add_fact(
        "F_IDEA_ROUGH_PRICE",
        "Rough price from Step 1",
        idea.rough_price,
        display=f"₹{format_inr(idea.rough_price)}" if idea.rough_price is not None else "Not provided in Step 1",
        step="Step 1",
        record=f"ideas:{idea.id}",
        chapters=[2, 6],
    )
    add_fact("F_FOUNDER_EXP", "Founder industry experience", idea.experience, step="Step 1", record=f"ideas:{idea.id}", chapters=[2, 9, 10])
    add_fact("F_FOUNDER_TEAM", "Founder initial team size", idea.team, step="Step 1", record=f"ideas:{idea.id}", chapters=[2, 7, 10])
    add_fact("F_FOUNDER_BUDGET_BAND", "Founder stated budget band", idea.budget_band, step="Step 1", record=f"ideas:{idea.id}", chapters=[2, 6, 9])
    add_fact("F_FOUNDER_HOURS", "Founder weekly hours available", idea.hours_band, step="Step 1", record=f"ideas:{idea.id}", chapters=[2, 7, 10])
    add_fact("F_FOUNDER_STAGE", "Current stage", idea.stage, step="Step 1", record=f"ideas:{idea.id}", chapters=[1, 2, 10])
    add_fact("F_FOUNDER_FILES_COUNT", "Uploaded supporting files", len(uploaded_files), step="Step 1", record="idea_files", chapters=[2])

    # ---------------- STEP 2: POTENTIAL ASSESSMENT ----------------
    latest_assess = db.scalars(
        select(Assessment).where(Assessment.idea_id == idea.id).order_by(Assessment.id.desc())
    ).first()
    if latest_assess:
        assess_rec = f"assessments:{latest_assess.id}"
        pot_score = latest_assess.total_score
        pot_band = latest_assess.band
        pot_conf = latest_assess.confidence
        pot_penalty = latest_assess.penalty
        rule_ver = latest_assess.rule_version
        market_src = latest_assess.market_source
        market_px = latest_assess.market_price
        dims = db.scalars(
            select(AssessmentDimension).where(AssessmentDimension.assessment_id == latest_assess.id).order_by(AssessmentDimension.id)
        ).all()
        dim_list = [{"name": d.name, "value": round(float(d.value), 1), "weight": round(float(d.weight), 2)} for d in dims]
        dim_map = {d["name"]: d["value"] for d in dim_list}
        step2_flags = db.scalars(
            select(RealityFlag).where(RealityFlag.assessment_id == latest_assess.id).order_by(RealityFlag.id)
        ).all()
        step2_unfilled = [x for x in (latest_assess.unfilled_csv or "").split(",") if x]
        s2_inputs = {
            "price": latest_assess.price,
            "cost_per_unit": latest_assess.cost_per_unit,
            "budget": latest_assess.budget,
            "customers_per_month": latest_assess.customers_per_month,
            "buy_share": latest_assess.buy_share,
            "competition": latest_assess.competition,
            "proof": latest_assess.proof,
        }
    else:
        assess_rec = "assessments:default"
        fallback_pot = score_potential(PotentialInput(is_lean_digital=lean_digital), rules=pot_rules or None)
        pot_score = fallback_pot.total_score
        pot_band = fallback_pot.band
        pot_conf = fallback_pot.confidence
        pot_penalty = fallback_pot.penalty
        rule_ver = rule_row.name
        market_src = None
        market_px = None
        dim_map = fallback_pot.dimensions
        weights = (pot_rules or {}).get("weights") or {"margin": 0.3, "demand": 0.15, "competition": 0.15, "affordability": 0.2, "proof": 0.2}
        dim_list = [{"name": k, "value": round(float(v), 1), "weight": float(weights.get(k, 0.2))} for k, v in dim_map.items()]
        step2_flags = []
        step2_unfilled = fallback_pot.unfilled
        s2_inputs = {"price": None, "cost_per_unit": None, "budget": None, "customers_per_month": None, "buy_share": None, "competition": None, "proof": None}
        unavailable_gaps.append({"step": "Step 2", "field": "potential_assessment", "reason": "No saved Step 2 assessment; cautious defaults were used."})

    add_fact("F_SCORE_POTENTIAL", "Potential score (0-100)", pot_score, display=f"{pot_score}/100 ({pot_band})", step="Step 2", record=assess_rec, status="verified" if latest_assess else "missing", chapters=[1, 3])
    add_fact("F_SCORE_POTENTIAL_BAND", "Potential score band", pot_band, step="Step 2", record=assess_rec, chapters=[1, 3])
    add_fact("F_SCORE_POTENTIAL_CONF", "Step 2 input completeness", pot_conf, step="Step 2", record=assess_rec, chapters=[1, 3])
    add_fact("F_SCORE_PENALTY", "Reality check penalty", pot_penalty, display="0 pts penalty" if not pot_penalty else f"-{pot_penalty} pts", step="Step 2", record=assess_rec, chapters=[3, 9])
    add_fact("F_RULE_VERSION", "Scoring model version", rule_ver, step="Step 2", record=assess_rec, chapters=[1, 3, 10])
    add_fact("F_STEP2_EST_CUSTOMERS", "Step 2 monthly customer target", s2_inputs["customers_per_month"], step="Step 2", record=assess_rec, chapters=[3, 6])
    add_fact("F_STEP2_BUY_SHARE", "Step 2 expected buy share (%)", s2_inputs["buy_share"], display=f"{_fmt_num(s2_inputs['buy_share'])}%" if s2_inputs["buy_share"] is not None else "Not filled", step="Step 2", record=assess_rec, chapters=[3, 6])
    add_fact(
        "F_STEP2_MARKET_PRICE",
        "Benchmark market price",
        market_px,
        display=f"₹{format_inr(market_px)}" if market_px is not None else "Not provided (₹180 baseline benchmark)",
        step="Step 2",
        record=assess_rec,
        chapters=[3, 4],
    )
    for dim in dim_list:
        add_fact(
            f"F_DIM_{dim['name'].upper()}",
            f"Dimension: {dim['name'].capitalize()}",
            dim["value"],
            display=f"{_fmt_num(dim['value'])}/100 (weight {int(round(dim['weight'] * 100))}%)",
            step="Step 2",
            record=assess_rec,
            chapters=[3, 9],
        )

    # ---------------- STEP 3: COMPETITORS & OFFER ----------------
    comp_rows = db.scalars(select(Competitor).where(Competitor.idea_id == idea.id).order_by(Competitor.id)).all()
    offer_row = db.scalar(select(Offer).where(Offer.idea_id == idea.id))
    cmp_res = compare_competitors(
        [
            CompetitorItem(
                name=c.name,
                website_url=c.website_url,
                price=c.price,
                freshness_level=c.freshness_level,
                delivery_level=c.delivery_level,
                local_sourcing=c.local_sourcing,
            )
            for c in comp_rows
        ],
        OfferItem(
            price=offer_row.price,
            price_max=offer_row.price_max,
            freshness_level=offer_row.freshness_level,
            delivery_level=offer_row.delivery_level,
            local_sourcing=offer_row.local_sourcing,
        )
        if offer_row
        else OfferItem(),
    )
    competitor_profiles = []
    for idx, c in enumerate(comp_rows, start=1):
        feats = _parse_json_list(c.features_json)[:10]
        if c.name:
            add_fact(f"F_COMP_{idx}_NAME", f"Competitor {idx} name", c.name, step="Step 3", record=f"competitors:{c.id}", chapters=[4, 5])
        if c.price is not None:
            add_fact(f"F_COMP_{idx}_PRICE", f"Competitor {idx} price", c.price, display=f"₹{format_inr(c.price)}", step="Step 3", record=f"competitors:{c.id}", chapters=[4, 6])
        competitor_profiles.append({
            "fact_id_name": f"F_COMP_{idx}_NAME" if c.name else None,
            "fact_id_price": f"F_COMP_{idx}_PRICE" if c.price is not None else None,
            "name": c.name or f"Competitor {idx}",
            "price": c.price,
            "website_url": c.website_url,
            "features": feats,
            "notes": (c.notes or "")[:240] or None,
        })
    if not comp_rows:
        unavailable_gaps.append({"step": "Step 3", "field": "competitors", "reason": "No competitors entered yet in Step 3."})

    comp_count = len(comp_rows)
    comp_count_display = (
        f"Only {comp_count} rival recorded — benchmark is thin (audit at least 3 rivals before launch)"
        if comp_count == 1
        else ("0 competitors recorded" if comp_count == 0 else f"{comp_count} competitors analyzed")
    )
    add_fact("F_COMP_COUNT", "Competitors analyzed", comp_count, display=comp_count_display, step="Step 3", record="competitors", chapters=[4])
    add_fact("F_COMP_VERDICT", "Competitor comparison verdict", cmp_res.verdict, step="Step 3", record="offers", chapters=[1, 4, 5])
    add_fact("F_COMP_WINS", "Comparable wins vs competitors", f"{cmp_res.wins} of {cmp_res.comparable}", step="Step 3", record="offers", chapters=[4])
    add_fact(
        "F_COMP_MEDIAN_PRICE",
        "Typical competitor market price",
        cmp_res.typical_market_price,
        display=(
            f"₹{format_inr(cmp_res.typical_market_price)} (1 rival recorded — single-rival reference, not a multi-rival median)"
            if cmp_res.typical_market_price is not None and comp_count == 1
            else (f"₹{format_inr(cmp_res.typical_market_price)}" if cmp_res.typical_market_price is not None else "Unavailable (no competitor prices added)")
        ),
        step="Step 3",
        record="competitors",
        chapters=[4, 6],
    )

    # ---------------- STEP 4: STAND OUT & DIFFERENTIATION ----------------
    plan_rows = db.scalars(select(PlanItem).where(PlanItem.idea_id == idea.id).order_by(PlanItem.id)).all()
    lib_ids = [p.library_idea_id for p in plan_rows if p.library_idea_id is not None]
    lib_by_id = (
        {row.id: row for row in db.scalars(select(ImprovementIdea).where(ImprovementIdea.id.in_(lib_ids))).all()}
        if lib_ids
        else {}
    )
    cfg = db.scalar(select(StandoutConfig).where(StandoutConfig.idea_id == idea.id))
    standout_items: list[StandoutItem] = []
    plan_payload: list[dict[str, Any]] = []
    for idx, p in enumerate(plan_rows, start=1):
        lib = lib_by_id.get(p.library_idea_id) if p.library_idea_id else None
        item_title = (p.custom_name if p.library_idea_id is None else (lib.title if lib else "Stand out")) or "Stand out feature"
        si = StandoutItem(
            title=item_title,
            points=lib.points if lib else 0,
            one_time_cost=p.one_time_cost,
            monthly_cost=p.monthly_cost,
            needs_proof=lib.needs_proof if lib else False,
            hard_to_copy=lib.hard_to_copy if lib else False,
            proven=p.proven,
            is_custom=p.library_idea_id is None,
        )
        standout_items.append(si)
        fid = f"F_PLAN_{idx}"
        add_fact(
            fid,
            f"Differentiator {idx}",
            item_title,
            display=f"{item_title} (One-time ₹{format_inr(p.one_time_cost)}, Monthly ₹{format_inr(p.monthly_cost)})",
            step="Step 4",
            record=f"plan_items:{p.id}",
            chapters=[5, 6],
        )
        plan_payload.append({
            "fact_id": fid,
            "title": item_title,
            "goal": lib.goal if lib else "Proposed",
            "what_to_do": lib.what_to_do if lib else None,
            "one_time_cost": p.one_time_cost,
            "monthly_cost": p.monthly_cost,
            "points": lib.points if lib else 0,
            "hard_to_copy": si.hard_to_copy,
            "needs_proof": si.needs_proof,
            "proven": p.proven,
            "is_custom": si.is_custom,
        })

    standout_ot_budget = float(cfg.one_time_budget) if cfg else float(STANDOUT_RULES["default_one_time_budget"])
    standout_m_budget = float(cfg.monthly_budget) if cfg else float(STANDOUT_RULES["default_monthly_budget"])
    standout_res = evaluate_standout(
        standout_items,
        current_score=pot_score,
        one_time_budget=standout_ot_budget,
        monthly_budget=standout_m_budget,
    )
    if not plan_rows:
        unavailable_gaps.append({"step": "Step 4", "field": "standout_plan", "reason": "No product differentiation features selected yet."})

    add_fact("F_STAND_SELECTED_COUNT", "Selected differentiators count", len(plan_rows), display=f"{len(plan_rows)} selected" if plan_rows else "0 selected (no differentiation chosen)", step="Step 4", record="plan_items", chapters=[1, 4, 5])
    add_fact("F_STAND_NEW_SCORE", "Projected score after improvements", standout_res.new_score if plan_rows else None, display=f"{standout_res.new_score}/95" if plan_rows else "No change (nothing selected)", step="Step 4", record="standout_configs", status="verified" if plan_rows else "not_applicable", chapters=[1, 3, 5])
    add_fact("F_STAND_UNIQUENESS", "Uniqueness score (out of 95)", standout_res.uniqueness if plan_rows else None, display=f"{standout_res.uniqueness}/95" if plan_rows else "Unchanged (no features selected)", step="Step 4", record="standout_configs", status="verified" if plan_rows else "not_applicable", chapters=[4, 5])
    add_fact("F_STAND_ONE_TIME_COST", "Stand out one-time cost", standout_res.one_time_cost, display=f"₹{format_inr(standout_res.one_time_cost)}", step="Step 4", record="plan_items", chapters=[5, 6])
    add_fact("F_STAND_MONTHLY_COST", "Stand out monthly cost", standout_res.monthly_cost, display=f"₹{format_inr(standout_res.monthly_cost)}", step="Step 4", record="plan_items", chapters=[5, 6, 7])

    # ---------------- STEP 5: PRICING, STARTUP COSTS & SENSITIVITY ----------------
    latest_pricing = db.scalars(
        select(PricingPlan).where(PricingPlan.idea_id == idea.id).order_by(PricingPlan.id.desc())
    ).first()
    if latest_pricing:
        p_rec = f"pricing_plans:{latest_pricing.id}"
        startup_rows = db.scalars(select(StartupCost).where(StartupCost.pricing_plan_id == latest_pricing.id).order_by(StartupCost.id)).all()
        startup_list = [{"item": s.item, "amount": float(s.amount or 0), "source": s.source} for s in startup_rows]
        cost_to_start = round(sum(s["amount"] for s in startup_list), 2)
        final_price = float(latest_pricing.final_price)
        unit_cost = float(latest_pricing.cost_per_unit)
        fixed_monthly = float(latest_pricing.fixed_monthly_cost)
        monthly_growth = float(latest_pricing.monthly_growth)
        pricing_model = latest_pricing.pricing_model
        quality_option = latest_pricing.quality_option
        model_extras = latest_pricing.model_extras or {}
    else:
        p_rec = "pricing_plans:default"
        startup_list = [dict(x) for x in DEFAULT_STARTUP_ITEMS]
        cost_to_start = round(sum(s["amount"] for s in startup_list), 2)
        final_price = 250.0
        unit_cost = 150.0
        fixed_monthly = 40000.0
        monthly_growth = 80.0
        pricing_model = None
        quality_option = "standard"
        model_extras = {}
        unavailable_gaps.append({"step": "Step 5", "field": "pricing_plan", "reason": "No Step 5 pricing plan saved; default starter benchmark assumptions applied."})

    pricing_res = calculate_pricing(
        final_price=final_price,
        cost_per_unit=unit_cost,
        fixed_monthly_cost=fixed_monthly,
        monthly_growth=monthly_growth,
        startup_total=cost_to_start,
    )
    sensitivity = calculate_sensitivity(
        final_price=final_price,
        cost_per_unit=unit_cost,
        fixed_monthly_cost=fixed_monthly,
        monthly_growth=monthly_growth,
        startup_total=cost_to_start,
    )
    gross_margin_pct = round(((final_price - unit_cost) / final_price) * 100.0, 1) if final_price > 0 else 0.0

    _unit_map = {
        "tiers": "Plan tier / recurring cycle",
        "projects": "Project or retainer engagement",
        "products": "Product unit sold",
        "license": "Digital copy / enrollment",
        "services": "Service session or cohort seat",
        "usage": "Prepaid credit pack",
        "rental": "Rental booking period",
        "commission": "Marketplace order",
    }
    _raw_pm = str(pricing_model or "").strip().lower()
    _extras_billing = None
    if isinstance(model_extras, dict):
        for _opt_list_key in ("options", "offers"):
            _opts = model_extras.get(_opt_list_key)
            if isinstance(_opts, list) and _opts:
                _matched = next(
                    (o for o in _opts if isinstance(o, dict) and o.get("billing") and float(o.get("price") or 0) == float(final_price or 0)),
                    None,
                ) or next((o for o in _opts if isinstance(o, dict) and o.get("billing")), None)
                if _matched:
                    _extras_billing = str(_matched.get("billing")).strip()
                    break
    billing_unit_short = _extras_billing or _unit_map.get(_raw_pm) or "Billed sales unit"
    billing_unit_display = (
        f"{billing_unit_short} (1 unit = 1 sale at ₹{format_inr(final_price)}; recorded pricing_model={pricing_model or 'not set'})"
    )

    add_fact("F_PRICE_MODEL", "Chosen pricing model", pricing_model or idea.revenue_model, step="Step 5", record=p_rec, chapters=[5, 6])
    add_fact("F_PRICE_BILLING_UNIT", "Billing unit (what 1 unit means)", billing_unit_short, display=billing_unit_display, step="Step 5", record=p_rec, chapters=[1, 3, 5, 6])
    add_fact("F_PRICE_QUALITY", "Offer quality tier", quality_option, step="Step 5", record=p_rec, chapters=[5, 6])
    add_fact("F_PRICE_FINAL", "Selling price per unit", final_price, display=f"₹{format_inr(final_price)} per unit ({billing_unit_short})", step="Step 5", record=p_rec, status="verified" if latest_pricing else "missing", chapters=[1, 4, 6])
    add_fact("F_PRICE_UNIT_COST", "Direct cost per unit", unit_cost, display=f"₹{format_inr(unit_cost)}", step="Step 5", record=p_rec, status="verified" if latest_pricing else "missing", chapters=[6])
    add_fact("F_PRICE_PROFIT_UNIT", "Profit contribution per unit", pricing_res.profit_per_unit, display=f"₹{format_inr(pricing_res.profit_per_unit)}", step="Step 5", record=p_rec, chapters=[1, 6])
    add_fact("F_PRICE_MARGIN_PCT", "Unit gross margin percentage", gross_margin_pct, display=f"{gross_margin_pct}%", step="Step 5", record=p_rec, chapters=[3, 6])
    add_fact("F_PRICE_FIXED_MONTHLY", "Fixed monthly cost used in forecast", fixed_monthly, display=f"₹{format_inr(fixed_monthly)}", step="Step 5", record=p_rec, chapters=[6, 7])
    add_fact("F_PRICE_GROWTH", "Planned new customers per month", monthly_growth, display=f"{format_inr(monthly_growth)}/month", step="Step 5", record=p_rec, chapters=[6, 7, 10])
    add_fact("F_COST_TO_START", "Total upfront start-up cost", cost_to_start, display=f"₹{format_inr(cost_to_start)}", step="Step 5", record=p_rec, chapters=[1, 6])
    enriched_startup_list: list[dict[str, Any]] = []
    for sc_idx, sc_row in enumerate(startup_list[:15], start=1):
        sc_name = str(sc_row.get("item") or f"Start-up item {sc_idx}").strip()
        sc_amt = float(sc_row.get("amount") or 0)
        sc_src = str(sc_row.get("source") or "Owner").strip()
        is_deferrable = any(kw in sc_name.lower() for kw in ("packaging", "stock", "inventory", "marketing", "ads", "website"))
        lean_note = "Deferrable / trimmable for lean pilot" if is_deferrable else "Core launch item"
        sc_fid = f"F_STARTUP_ITEM_{sc_idx}"
        add_fact(
            sc_fid,
            f"Start-up cost: {sc_name}",
            sc_amt,
            display=f"{sc_name}: ₹{format_inr(sc_amt)} ({sc_src}; {lean_note})",
            step="Step 5",
            record=p_rec,
            chapters=[5, 6, 7],
        )
        enriched_startup_list.append({**sc_row, "fact_id": sc_fid, "lean_note": lean_note})
    add_fact(
        "F_CASH_NEEDED",
        "Total capital needed (start-up + losses before profit)",
        pricing_res.cash_needed if pricing_res.cash_needed is not None else cost_to_start,
        display=f"₹{format_inr(pricing_res.cash_needed if pricing_res.cash_needed is not None else cost_to_start)}",
        step="Step 5",
        record=p_rec,
        chapters=[1, 6, 9],
    )
    add_fact(
        "F_BREAK_EVEN_UNITS",
        "Monthly break-even sales units",
        pricing_res.break_even_units,
        display="Impossible" if pricing_res.impossible else f"{format_inr(pricing_res.break_even_units)} units/month",
        step="Step 5",
        record=p_rec,
        chapters=[1, 6, 9],
    )
    add_fact(
        "F_FIRST_PROFIT_MONTH",
        "First profitable month",
        pricing_res.first_profit_month,
        display=f"Month {pricing_res.first_profit_month}" if pricing_res.first_profit_month else "Not within 36 months",
        step="Step 5",
        record=p_rec,
        chapters=[1, 6],
    )
    add_fact(
        "F_PAYBACK_MONTH",
        "Full capital payback month",
        pricing_res.payback_month,
        display=f"Month {pricing_res.payback_month}" if pricing_res.payback_month else "Not within 36 months",
        step="Step 5",
        record=p_rec,
        chapters=[1, 6, 9],
    )
    for sc in sensitivity:
        k = sc["key"].upper()
        add_fact(
            f"F_SENS_{k}_CASH",
            f"Sensitivity ({sc['label']}) cash needed",
            sc["cash_needed"],
            display=f"₹{format_inr(sc['cash_needed'])}" if sc["cash_needed"] is not None else "Impossible",
            step="Step 5",
            record=p_rec,
            chapters=[6, 9],
        )
        add_fact(
            f"F_SENS_{k}_PAYBACK",
            f"Sensitivity ({sc['label']}) payback",
            sc["payback_month"],
            display=f"Month {sc['payback_month']}" if sc["payback_month"] else "Not within 36 months",
            step="Step 5",
            record=p_rec,
            chapters=[6, 9],
        )

    # Key timeline milestones (bounded rather than 36 full rows)
    milestones = []
    cash_curve_36 = []
    if pricing_res.timeline:
        picked_months = {1, 3, 6, 12, 18, 24, 36}
        if pricing_res.first_profit_month:
            picked_months.add(pricing_res.first_profit_month)
        if pricing_res.payback_month:
            picked_months.add(pricing_res.payback_month)
        for pt in pricing_res.timeline:
            if depth == "detailed":
                cash_curve_36.append({
                    "month": pt.month,
                    "units": round(pt.units, 1),
                    "monthly_profit": round(pt.monthly_profit, 2),
                    "cumulative_net": round(pt.cumulative_net, 2),
                })
            if pt.month in picked_months:
                milestones.append({
                    "month": pt.month,
                    "units": pt.units,
                    "monthly_profit": pt.monthly_profit,
                    "cumulative_net": pt.cumulative_net,
                })

    price_sensitivity = []
    if depth == "detailed" and final_price and final_price > 0:
        for delta_pct in (-20, -10, 0, 10, 20):
            p_cand = round(final_price * (1.0 + delta_pct / 100.0), 2)
            ps_res = calculate_pricing(
                final_price=p_cand,
                cost_per_unit=unit_cost,
                fixed_monthly_cost=fixed_monthly,
                monthly_growth=monthly_growth,
                startup_total=cost_to_start,
            )
            m_pct = round(((p_cand - unit_cost) / p_cand) * 100.0, 1) if p_cand > 0 else 0.0
            row_ps = {
                "delta_pct": delta_pct,
                "label": "Current (0%)" if delta_pct == 0 else f"{delta_pct:+d}%",
                "price": p_cand,
                "margin_percent": m_pct,
                "impossible": ps_res.impossible,
                "break_even_units": ps_res.break_even_units,
                "first_profit_month": ps_res.first_profit_month,
                "payback_month": ps_res.payback_month,
                "cash_needed": ps_res.cash_needed,
            }
            price_sensitivity.append(row_ps)
            if delta_pct != 0:
                tag = f"MINUS_{abs(delta_pct)}" if delta_pct < 0 else f"PLUS_{delta_pct}"
                add_fact(
                    f"F_PSENS_{tag}",
                    f"Price sensitivity ({delta_pct:+d}% = ₹{format_inr(p_cand)})",
                    ps_res.cash_needed if not ps_res.impossible else None,
                    display=(
                        f"Impossible (price ₹{format_inr(p_cand)} <= cost ₹{format_inr(unit_cost)})"
                        if ps_res.impossible
                        else f"Margin {m_pct}%, Break-even {format_inr(ps_res.break_even_units)} units, Cash ₹{format_inr(ps_res.cash_needed or 0)}, Payback M{ps_res.payback_month or '>36'}"
                    ),
                    step="Step 5",
                    record=p_rec,
                    chapters=[6],
                )

    # ---------------- STEP 6: OPERATING EXPENSES (RENT, TEAM, SERVERS, OTHER) ----------------
    expense_rows = db.scalars(
        select(OperatingExpense).where(OperatingExpense.idea_id == idea.id).order_by(OperatingExpense.id)
    ).all()
    exp_totals = {"rent": 0.0, "team": 0.0, "server": 0.0, "other": 0.0}
    headcount = 0
    expense_items = []
    for idx, ex in enumerate(expense_rows, start=1):
        cat = ex.category if ex.category in exp_totals else "other"
        qty = max(1, int(ex.quantity or 1))
        uc = max(0.0, float(ex.unit_cost or 0.0))
        line_total = round(qty * uc, 2)
        exp_totals[cat] = round(exp_totals[cat] + line_total, 2)
        if cat == "team":
            headcount += qty
        fid = f"F_EXP_ITEM_{idx}"
        add_fact(
            fid,
            f"Expense: {ex.name} ({cat})",
            line_total,
            display=f"₹{format_inr(line_total)}/mo (qty {qty} x ₹{format_inr(uc)}; req: {ex.requirement or 'none'})",
            step="Step 6",
            record=f"operating_expenses:{ex.id}",
            chapters=[7],
        )
        expense_items.append({
            "fact_id": fid,
            "category": cat,
            "name": ex.name,
            "quantity": qty,
            "unit_cost": uc,
            "line_total": line_total,
            "requirement": ex.requirement or "",
        })

    operating_monthly = round(sum(exp_totals.values()), 2)
    grand_burn = round(operating_monthly + float(standout_res.monthly_cost or 0), 2)
    if not expense_rows:
        unavailable_gaps.append({"step": "Step 6", "field": "operating_expenses", "reason": "Office rent, team salaries, and servers were not itemized in Step 6."})

    add_fact("F_EXP_RENT_TOTAL", "Monthly office rent & utilities", exp_totals["rent"] if expense_rows else None, display=f"₹{format_inr(exp_totals['rent'])}/mo" if expense_rows else "Unavailable (Step 6 not filled)", step="Step 6", record="operating_expenses", chapters=[7])
    add_fact("F_EXP_TEAM_TOTAL", "Monthly team payroll", exp_totals["team"] if expense_rows else None, display=f"₹{format_inr(exp_totals['team'])}/mo" if expense_rows else "Unavailable (Step 6 not filled)", step="Step 6", record="operating_expenses", chapters=[7])
    add_fact("F_EXP_TEAM_HEADCOUNT", "Planned staff headcount", headcount if expense_rows else None, display=(f"{headcount} person" if headcount == 1 else f"{headcount} people") if expense_rows else "Unavailable (Step 6 not filled)", step="Step 6", record="operating_expenses", chapters=[7, 10])
    add_fact("F_EXP_SERVER_TOTAL", "Monthly server, cloud & tools cost", exp_totals["server"] if expense_rows else None, display=f"₹{format_inr(exp_totals['server'])}/mo" if expense_rows else "Unavailable (Step 6 not filled)", step="Step 6", record="operating_expenses", chapters=[7])
    lean_burn_monthly = (
        round(float(exp_totals["rent"]) + float(exp_totals["server"]) + float(standout_res.monthly_cost), 2)
        if expense_rows
        else None
    )
    add_fact("F_EXP_OTHER_TOTAL", "Monthly other recurring expenses", exp_totals["other"] if expense_rows else None, display=f"₹{format_inr(exp_totals['other'])}/mo" if expense_rows else "Unavailable (Step 6 not filled)", step="Step 6", record="operating_expenses", chapters=[7])
    add_fact("F_EXP_GRAND_MONTHLY_BURN", "Total monthly operating burn (expenses + stand out)", grand_burn if expense_rows else None, display=f"₹{format_inr(grand_burn)}/mo" if expense_rows else "Unavailable (Step 6 not filled)", step="Step 6", record="operating_expenses", chapters=[6, 7, 9])
    if lean_burn_monthly is not None:
        add_fact(
            "F_EXP_LEAN_BURN",
            "Lean monthly burn (rent + servers + standout, pausing hire & other/ads)",
            lean_burn_monthly,
            display=f"₹{format_inr(lean_burn_monthly)}/mo (pauses ₹{format_inr(exp_totals['team'])}/mo hire & ₹{format_inr(exp_totals['other'])}/mo other/ads)",
            step="Step 6",
            record="operating_expenses",
            chapters=[6, 7, 10],
        )

    # ---------------- STEP 7: VALIDATION TESTS, QUOTES & CHANNELS ----------------
    result_rows = {r.test_type: r for r in db.scalars(select(TestResult).where(TestResult.idea_id == idea.id)).all()}
    test_row = db.scalars(select(Test).where(Test.idea_id == idea.id).order_by(Test.id.desc())).first()
    target_cfg = _parse_json_dict(test_row.target_json if test_row else None)
    offline_logs = target_cfg.get("offline_logs") if isinstance(target_cfg.get("offline_logs"), dict) else {}
    offline_surprise = str(target_cfg.get("offline_surprise") or "").strip() or None

    old_proof = int(round(float(dim_map.get("proof", 30))))
    ev_res = evaluate_evidence(
        EvidenceInput(
            selected_types=target_cfg.get("test_types", ["interviews", "survey", "waitlist", "price_test"]),
            interviews_people=result_rows["interviews"].sample_size if "interviews" in result_rows else None,
            interviews_yes=result_rows["interviews"].positive_count if "interviews" in result_rows else None,
            survey_answers=result_rows["survey"].sample_size if "survey" in result_rows else None,
            survey_would_pay=result_rows["survey"].positive_count if "survey" in result_rows else None,
            waitlist_signups=result_rows["waitlist"].positive_count if "waitlist" in result_rows else None,
            waitlist_target=result_rows["waitlist"].sample_size if "waitlist" in result_rows else 20,
            price_test_accepted_percent=float(result_rows["price_test"].positive_count) if "price_test" in result_rows else None,
        ),
        old_proof_score=old_proof,
    )

    total_raw_resp = 0
    spam_excluded = 0
    screened_out_excluded = 0
    valid_resp_count = 0
    stranger_count = 0
    friend_count = 0
    channel_counts: dict[str, int] = {}
    slot_booking_ids = set(target_cfg.get("booking_ids") or [])
    slot_bookings_count = 0
    verbatim_quotes: list[dict[str, Any]] = []
    q_summaries: list[dict[str, Any]] = []

    if test_row:
        q_rows = db.scalars(
            select(TestQuestion).where(TestQuestion.test_id == test_row.id).order_by(TestQuestion.position, TestQuestion.id)
        ).all()
        resp_rows = db.scalars(
            select(TestResponse).where(TestResponse.test_id == test_row.id).order_by(TestResponse.id)
        ).all()
        total_raw_resp = len(resp_rows)
        valid_resps: list[TestResponse] = []
        for r in resp_rows:
            if getattr(r, "is_spam", False):
                spam_excluded += 1
                continue
            if getattr(r, "screened_out", False):
                screened_out_excluded += 1
                continue
            valid_resps.append(r)
            if getattr(r, "is_friend", False):
                friend_count += 1
            else:
                stranger_count += 1
            ch = (getattr(r, "source", None) or "direct").strip().lower()
            channel_counts[ch] = channel_counts.get(ch, 0) + 1
            if r.id in slot_booking_ids:
                slot_bookings_count += 1

        valid_resp_count = len(valid_resps)
        valid_resp_map = {r.id: r for r in valid_resps}
        valid_ids = list(valid_resp_map.keys())
        valid_answers = (
            db.scalars(select(TestAnswer).where(TestAnswer.response_id.in_(valid_ids)).order_by(TestAnswer.id)).all()
            if valid_ids
            else []
        )
        ans_by_qid: dict[int, list[TestAnswer]] = {}
        for a in valid_answers:
            ans_by_qid.setdefault(a.question_id, []).append(a)

        for q in q_rows:
            q_ans = [a for a in ans_by_qid.get(q.id, []) if (a.answer_text or "").strip()]
            pos_opts = {x.strip().lower() for x in _parse_json_list(getattr(q, "positive_options_json", None))}
            pos_hits = sum(1 for a in q_ans if a.answer_text.strip().lower() in pos_opts) if pos_opts else 0
            pos_pct = round((pos_hits * 100.0) / len(q_ans), 1) if q_ans else None
            q_summaries.append({
                "position": q.position,
                "purpose": getattr(q, "purpose", "survey"),
                "question_type": q.question_type,
                "text": q.text,
                "valid_answers": len(q_ans),
                "positive_percent": pos_pct,
            })
            if q.question_type == "short_text":
                for a in q_ans:
                    if len(verbatim_quotes) >= 25:
                        break
                    sanitized = _sanitize_quote(a.answer_text)
                    if not sanitized:
                        continue
                    resp = valid_resp_map.get(a.response_id)
                    is_fr = bool(resp and getattr(resp, "is_friend", False))
                    ch_src = (getattr(resp, "source", None) or "direct") if resp else "direct"
                    idx_q = len(verbatim_quotes) + 1
                    q_fid = f"F_QUOTE_{idx_q}"
                    attribution = f"{'Friend/family' if is_fr else 'Unbiased buyer'} respondent via {ch_src}"
                    add_fact(
                        q_fid,
                        f"Customer quote {idx_q}",
                        sanitized,
                        display=f'"{sanitized}" ({attribution})',
                        step="Step 7",
                        record=f"test_answers:{a.id}",
                        chapters=[8, 9],
                    )
                    verbatim_quotes.append({
                        "fact_id": q_fid,
                        "quote_id": f"Q{idx_q}",
                        "question": q.text,
                        "text": sanitized,
                        "attribution": attribution,
                        "is_friend": is_fr,
                        "channel": ch_src,
                    })

    friend_share_pct = round((friend_count * 100.0) / valid_resp_count, 1) if valid_resp_count > 0 else None
    if not ev_res.has_results and valid_resp_count == 0:
        unavailable_gaps.append({"step": "Step 7", "field": "customer_tests", "reason": "No real-world customer tests recorded yet."})

    add_fact(
        "F_TEST_EVIDENCE_SCORE",
        "Customer Evidence score (0-100)",
        ev_res.evidence_score if ev_res.has_results else None,
        display=f"{ev_res.evidence_score}/100 ({ev_res.band})" if ev_res.has_results else "Not tested yet",
        step="Step 7",
        record=f"tests:{test_row.id}" if test_row else "test_results",
        status="verified" if ev_res.has_results else "missing",
        chapters=[1, 8],
    )
    add_fact("F_TEST_CONF", "Step 7 evidence confidence", ev_res.confidence, step="Step 7", record="test_results", chapters=[1, 8])
    add_fact("F_TEST_VALID_RESPONSES", "Valid non-spam online survey responses", valid_resp_count, step="Step 7", record="test_responses", chapters=[8])
    add_fact("F_TEST_EXCLUDED_SPAM", "Spam responses excluded", spam_excluded, step="Step 7", record="test_responses", chapters=[8])
    add_fact("F_TEST_EXCLUDED_SCREENED", "Screened-out responses excluded", screened_out_excluded, step="Step 7", record="test_responses", chapters=[8])
    add_fact("F_TEST_STRANGERS", "Unbiased stranger respondents", stranger_count, step="Step 7", record="test_responses", chapters=[8])
    add_fact("F_TEST_FRIENDS", "Friends/family respondents", friend_count, step="Step 7", record="test_responses", chapters=[8, 9])
    add_fact(
        "F_TEST_FRIEND_PCT",
        "Friend respondent percentage",
        friend_share_pct,
        display=f"{friend_share_pct}%" if friend_share_pct is not None else "No online responses yet",
        step="Step 7",
        record="test_responses",
        chapters=[8, 9],
    )
    add_fact("F_TEST_SLOT_BOOKINGS", "Launch slot reservations", slot_bookings_count, step="Step 7", record="test_responses", chapters=[8])
    _method_labels_map = {
        "pain_price_survey": "Pain and price survey",
        "waitlist_form": "Waitlist signup form",
        "slot_booking": "Launch slot / trial booking",
        "interview_calls": "Customer interview calls",
        "trial_delivery": "Trial or sample delivery",
        "paid_pilot": "Small paid pilot",
    }
    raw_enabled_methods = target_cfg.get("enabled_methods") if isinstance(target_cfg, dict) else None
    if not raw_enabled_methods:
        raw_enabled_methods = ["pain_price_survey", "waitlist_form", "slot_booking", "interview_calls", "trial_delivery", "paid_pilot"]
    enabled_methods_labels = [_method_labels_map.get(str(m), str(m).replace("_", " ").title()) for m in raw_enabled_methods]
    pass_marks = {
        "min_interviews": int(EVIDENCE_RULES["min_interviews"]),
        "min_interview_yes_pct": int(round(EVIDENCE_RULES["min_interview_yes_pct"] * 100)),
        "min_survey_answers": int(EVIDENCE_RULES["min_survey_answers"]),
        "min_survey_pay_pct": int(round(EVIDENCE_RULES["min_survey_pay_pct"] * 100)),
        "waitlist_target": int(target_cfg.get("waitlist_target") or 20),
        "price_test_min_pct": int(EVIDENCE_RULES["price_test_min_pct"]),
        "price_test_max_pct": int(EVIDENCE_RULES["price_test_max_pct"]),
    }
    add_fact(
        "F_TEST_PASS_MARKS",
        "Step 7 validation pass marks",
        f"Interviews >={pass_marks['min_interviews']} (>={pass_marks['min_interview_yes_pct']}% yes), Survey >={pass_marks['min_survey_answers']} (>={pass_marks['min_survey_pay_pct']}% would pay), Waitlist >={pass_marks['waitlist_target']}, Price test {pass_marks['price_test_min_pct']}-{pass_marks['price_test_max_pct']}%",
        step="Step 7",
        record="evidence_rules",
        chapters=[8, 10],
    )
    add_fact(
        "F_TEST_ENABLED_METHODS",
        "Enabled Step 7 validation methods",
        ", ".join(enabled_methods_labels),
        step="Step 7",
        record=f"tests:{test_row.id}" if test_row else "tests",
        status="verified" if test_row else "estimated",
        chapters=[8, 10],
    )
    for ts in ev_res.statuses:
        add_fact(
            f"F_TEST_TYPE_{ts.test_type.upper()}",
            f"Test method: {ts.test_type}",
            ts.summary,
            step="Step 7",
            record="test_results",
            status="verified" if ts.has_results else "missing",
            chapters=[8],
        )

    # ---------------- DERIVED CROSS-CHAPTER CHECKS (EXACT ARITHMETIC) ----------------
    eff_cash_needed = pricing_res.cash_needed if pricing_res.cash_needed is not None else cost_to_start
    budget_cap = _parse_budget_cap(idea.budget_band, s2_inputs.get("budget"))
    funding_gap = round(max(0.0, float(eff_cash_needed) - budget_cap), 2) if budget_cap is not None else None
    startup_vs_budget_x = round(cost_to_start / budget_cap, 1) if (budget_cap and budget_cap > 0) else None
    cash_vs_budget_x = round(float(eff_cash_needed) / budget_cap, 1) if (budget_cap and budget_cap > 0) else None
    eff_burn = grand_burn if expense_rows and grand_burn > 0 else fixed_monthly
    budget_runway_mo = round(budget_cap / eff_burn, 1) if (budget_cap and eff_burn and eff_burn > 0) else None

    price_vs_bench_pct = round(((final_price - market_px) / market_px) * 100.0, 1) if (market_px and market_px > 0) else None
    price_vs_rival_pct = round(((final_price - cmp_res.typical_market_price) / cmp_res.typical_market_price) * 100.0, 1) if (cmp_res.typical_market_price and cmp_res.typical_market_price > 0) else None

    be_units = pricing_res.break_even_units if not pricing_res.impossible else None
    buy_share_v = s2_inputs.get("buy_share")
    cust_target_v = s2_inputs.get("customers_per_month")
    people_to_reach = round((be_units * 100.0) / buy_share_v) if (be_units and buy_share_v and buy_share_v > 0) else None
    be_share_of_target_pct = round((be_units * 100.0) / cust_target_v) if (be_units and cust_target_v and cust_target_v > 0) else None
    buyers_if_reach_pool = round((cust_target_v * buy_share_v) / 100.0, 2) if (cust_target_v and buy_share_v and buy_share_v > 0) else None
    shortfall_vs_breakeven_x = round(be_units / buyers_if_reach_pool, 1) if (be_units and buyers_if_reach_pool and buyers_if_reach_pool > 0) else None
    prospects_for_target = round((cust_target_v * 100.0) / buy_share_v) if (cust_target_v and buy_share_v and buy_share_v > 0) else None
    payroll_share_pct = round((exp_totals["team"] * 100.0) / grand_burn) if (expense_rows and grand_burn > 0) else None
    lean_runway_mo = round(budget_cap / lean_burn_monthly, 1) if (budget_cap and lean_burn_monthly and lean_burn_monthly > 0) else None
    presale_10_rev = round(final_price * 10, 2) if (final_price and final_price > 0) else None
    presale_10_gap_pct = round((presale_10_rev * 100.0) / funding_gap, 1) if (presale_10_rev and funding_gap and funding_gap > 0) else None
    presale_10_runway_mo = round(presale_10_rev / grand_burn, 2) if (presale_10_rev and expense_rows and grand_burn > 0) else None

    worst_row = next((s for s in sensitivity if s.get("key") == "worst"), None)
    worst_cash = worst_row.get("cash_needed") if worst_row else None
    worst_payback = worst_row.get("payback_month") if worst_row else None

    if budget_cap is not None:
        add_fact("F_DERIVED_BUDGET_CAP", "Founder budget cap", budget_cap, display=f"₹{format_inr(budget_cap)}", step="Step 1/2", record="derived", chapters=[1, 2, 6, 9])
    if funding_gap is not None:
        add_fact("F_DERIVED_FUNDING_GAP", "Cash shortfall vs budget", funding_gap, display=f"₹{format_inr(funding_gap)}" if funding_gap > 0 else "₹0 (covered by budget)", step="Cross-check", record="derived", chapters=[1, 2, 6, 9])
    if startup_vs_budget_x is not None:
        add_fact("F_DERIVED_STARTUP_VS_BUDGET", "Start-up cost vs budget multiple", startup_vs_budget_x, display=f"{_fmt_num(startup_vs_budget_x)}x stated budget", step="Cross-check", record="derived", chapters=[1, 6, 9])
    if cash_vs_budget_x is not None:
        add_fact("F_DERIVED_CASH_VS_BUDGET", "Cash needed vs budget multiple", cash_vs_budget_x, display=f"{_fmt_num(cash_vs_budget_x)}x stated budget", step="Cross-check", record="derived", chapters=[1, 6, 9])
    if budget_runway_mo is not None:
        add_fact("F_DERIVED_RUNWAY_MONTHS", "Months of full burn covered by budget", budget_runway_mo, display=f"{_fmt_num(budget_runway_mo)} months at full ₹{format_inr(eff_burn)}/mo burn", step="Cross-check", record="derived", chapters=[1, 6, 7, 9])
    if lean_runway_mo is not None:
        add_fact("F_DERIVED_LEAN_RUNWAY_MO", "Months of lean burn covered by budget", lean_runway_mo, display=f"{_fmt_num(lean_runway_mo)} months on ₹{format_inr(budget_cap)} cap at ₹{format_inr(lean_burn_monthly)}/mo lean burn", step="Cross-check", record="derived", chapters=[1, 6, 7, 10])
    if presale_10_rev is not None:
        presale_disp = f"₹{format_inr(presale_10_rev)} gross revenue (10 × ₹{format_inr(final_price)})"
        if presale_10_gap_pct is not None:
            presale_disp += f" — covers {_fmt_num(presale_10_gap_pct)}% of ₹{format_inr(funding_gap)} funding gap"
        if presale_10_runway_mo is not None:
            presale_disp += f" and {_fmt_num(presale_10_runway_mo)} months of full burn"
        add_fact("F_DERIVED_PRESALE_10_SEATS", "Pre-selling 10 units reality check", presale_10_rev, display=presale_disp, step="Cross-check", record="derived", chapters=[1, 6, 8, 10])
    deferrable_startup_total = round(
        sum(
            float(sc.get("amount") or 0)
            for sc in enriched_startup_list
            if "deferrable" in str(sc.get("lean_note") or "").lower()
        ),
        2,
    )
    add_fact(
        "F_DERIVED_DEFERRABLE_STARTUP",
        "Deferrable / trimmable start-up costs for lean pilot",
        deferrable_startup_total,
        display=f"₹{format_inr(deferrable_startup_total)} trimmable before launch",
        step="Cross-check",
        record="derived",
        chapters=[6, 10],
    )
    if price_vs_bench_pct is not None:
        sign_b = "+" if price_vs_bench_pct > 0 else ""
        add_fact("F_DERIVED_PRICE_VS_BENCH_PCT", "Price difference vs market benchmark", price_vs_bench_pct, display=f"{sign_b}{_fmt_num(price_vs_bench_pct)}%", step="Cross-check", record="derived", chapters=[1, 4, 6])
    if price_vs_rival_pct is not None:
        sign_r = "+" if price_vs_rival_pct > 0 else ""
        add_fact("F_DERIVED_PRICE_VS_RIVAL_PCT", "Price difference vs competitor median", price_vs_rival_pct, display=f"{sign_r}{_fmt_num(price_vs_rival_pct)}%", step="Cross-check", record="derived", chapters=[1, 4, 6])
    if people_to_reach is not None:
        add_fact("F_DERIVED_PEOPLE_TO_REACH", "Monthly prospects needed for break-even at buy share", people_to_reach, display=f"{format_inr(people_to_reach)} prospects/mo (for {format_inr(be_units)} sales at {_fmt_num(buy_share_v)}% buy share)", step="Cross-check", record="derived", chapters=[1, 3, 6, 10])
    if be_share_of_target_pct is not None:
        add_fact("F_DERIVED_BE_SHARE_TARGET_PCT", "Break-even share if Step 2 customers/mo = buyer target", be_share_of_target_pct, display=f"{_fmt_num(be_share_of_target_pct)}% of {_fmt_num(cust_target_v)} target buyers/mo (requiring {format_inr(prospects_for_target)} prospects/mo at {_fmt_num(buy_share_v)}% buy share)", step="Cross-check", record="derived", chapters=[3, 6])
    if buyers_if_reach_pool is not None and shortfall_vs_breakeven_x is not None:
        add_fact("F_DERIVED_BUYERS_IF_REACH_POOL", "Implied buyers if Step 2 customers/mo = total reach", buyers_if_reach_pool, display=f"{_fmt_num(buyers_if_reach_pool)} buyers/mo ({_fmt_num(shortfall_vs_breakeven_x)}x short of {format_inr(be_units)} break-even units)", step="Cross-check", record="derived", chapters=[3, 6, 9])
    if payroll_share_pct is not None:
        add_fact("F_DERIVED_PAYROLL_SHARE_PCT", "Payroll share of monthly burn", payroll_share_pct, display=f"{_fmt_num(payroll_share_pct)}%", step="Cross-check", record="derived", chapters=[7, 9])

    # ---------------- OVERALL SUCCESS, RISKS & DETERMINISTIC VERDICT ----------------
    success_rate = calculate_success_rate(
        potential_score=pot_score,
        evidence_score=ev_res.evidence_score if ev_res.has_results else None,
        has_tests=ev_res.has_results,
        rules=active_params.get("success", None),
    )
    confidence = overall_confidence(pot_conf, ev_res.confidence, ev_res.has_results)

    risk_items: list[dict[str, Any]] = []
    seen_codes: set[str] = set()

    def push_risk(code: str, severity: str, likelihood: str, step: str, message: str, trigger: str, mitigation: str) -> None:
        if code in seen_codes:
            return
        seen_codes.add(code)
        risk_items.append({
            "code": code,
            "severity": severity,
            "likelihood": likelihood,
            "step": step,
            "message": message,
            "trigger": trigger,
            "mitigation": mitigation,
        })

    if funding_gap is not None and budget_cap and funding_gap > 0 and (cash_vs_budget_x or 0) >= 1.8:
        push_risk(
            "FUNDING_GAP",
            "High" if bool(idea.budget_band) or (cash_vs_budget_x or 0) >= 2.0 else "Medium",
            "High",
            "Step 1/5",
            f"Cash needed (₹{format_inr(eff_cash_needed)}) exceeds stated ₹{format_inr(budget_cap)} cap by ₹{format_inr(funding_gap)} ({_fmt_num(cash_vs_budget_x)}x budget).",
            "Cash balance drops below 2 months burn before first profit",
            "Cut launch setup costs or pre-sell pilot seats before spending fixed overhead.",
        )

    for f in step2_flags:
        push_risk(f.code, "High", "High", "Step 2", f.message, "Core unit/budget check breached", "Re-calibrate price, budget, or expected buy share in Step 2.")
    for f in cmp_res.flags:
        push_risk(f.code, "Medium", "Medium", "Step 3", f.message, "Competitor pricing or offer parity lost", "Pick 1 sharp differentiator or adjust positioning before launch.")
    for w in standout_res.warnings:
        w_code_u = str(w.code or "").upper()
        if w_code_u == "NOTHING_PICKED":
            w_trig = "Zero differentiators chosen before launching paid customer outreach"
            w_mit = "Select 1–2 low-cost differentiators from Step 4 and verify preference in interviews."
        else:
            w_trig = "Feature cost exceeds standout budget"
            w_mit = "Trim lowest-impact differentiator costs."
        push_risk(w.code, "Medium", "Medium", "Step 4", w.message, w_trig, w_mit)

    if not plan_rows and cmp_res.typical_market_price and final_price >= cmp_res.typical_market_price and not ev_res.has_results:
        push_risk(
            "UNDIFFERENTIATED_PRICING",
            "Medium",
            "High",
            "Step 3/4",
            f"Priced at ₹{format_inr(final_price)} vs rival median ₹{format_inr(cmp_res.typical_market_price)} with zero chosen differentiators or buyer proof.",
            "Buyers pick incumbent rivals during pilot outreach",
            "Validate one clear differentiator via 10 customer calls before launching.",
        )

    if pricing_res.impossible:
        push_risk("PRICING_IMPOSSIBLE", "High", "High", "Step 5", pricing_res.message, "Unit contribution <= ₹0", "Raise price or reduce per-unit cost immediately.")
    if expense_rows and latest_pricing and grand_burn > fixed_monthly * 1.1:
        push_risk(
            "BURN_EXCEEDS_FORECAST",
            "High",
            "High",
            "Step 6",
            f"Step 6 monthly burn (₹{format_inr(grand_burn)}) exceeds Step 5 fixed monthly cost (₹{format_inr(fixed_monthly)}).",
            "Actual bills overrun financial forecast",
            "Sync Step 6 expenses back to Step 5 before committing leases or salaries.",
        )
    if str(idea.experience or "").strip().lower() in ("none", "no experience"):
        push_risk(
            "NO_INDUSTRY_EXPERIENCE",
            "Medium",
            "High",
            "Step 1",
            f"Founder reports '{idea.experience}' prior industry experience in {idea.business_type or 'this sector'}.",
            "Operational blind spots or unaddressed buyer objections slow early sales",
            "Run 10 buyer interviews and shadow an incumbent operator before committing setup capital.",
        )

    if str(idea.team or "").strip().lower() in ("alone", "just me", "solo") and not ev_res.has_results:
        push_risk(
            "SOLO_FOUNDER_CAPACITY",
            "Medium",
            "High" if str(idea.hours_band or "") in ("Under 10", "10 to 20") else "Medium",
            "Step 1/6",
            f"Solo founder ({idea.hours_band or 'limited'} hrs/wk) delivering product and running outreach before buyer proof.",
            "Weekly delivery + outreach workload exceeds available founder hours",
            "Focus the first 30 days on 10 customer calls and 1 narrow channel before hiring.",
        )
    if people_to_reach is not None and people_to_reach >= 500:
        push_risk(
            "HIGH_OUTREACH_REQUIRED",
            "Medium",
            "High",
            "Step 2/5",
            f"Break-even ({be_units} sales/mo) at {_fmt_num(buy_share_v)}% buy share requires reaching {format_inr(people_to_reach)} prospects every month.",
            "Monthly prospect outreach falls below target volume",
            "Measure true conversion rate in Step 7 survey before scaling ad spend.",
        )
    if worst_payback is None or worst_payback >= 15:
        push_risk(
            "WORST_CASE_SLOW_PAYBACK",
            "Medium",
            "Medium",
            "Step 5",
            f"Worst-case sensitivity (-50% growth, +20% cost) requires ₹{format_inr(worst_cash or eff_cash_needed)} and pays back in {f'Month {worst_payback}' if worst_payback else '>36 months'}.",
            "Growth slows to 50% of base projection",
            "Keep variable costs lean until break-even customer pace is proven.",
        )

    for f in ev_res.flags:
        push_risk(f.code, "High", "High", "Step 7", f.message, "Validation sample missing or weak", "Complete 10 unbiased interviews + 30 survey responses + paid pilot.")
    if not ev_res.has_results:
        push_risk(
            "NO_BUYER_PROOF",
            "Medium",
            "High",
            "Step 7",
            "No real customers tested yet; feasibility relies on 80% of unvalidated potential score.",
            "<40% would-pay rate in initial customer tests",
            "Run Step 7 interviews and survey before spending start-up capital.",
        )
    if friend_share_pct is not None and friend_share_pct > 35:
        push_risk(
            "FRIEND_BIAS",
            "High",
            "High",
            "Step 7",
            f"{friend_share_pct}% of valid online respondents know the founder personally (>35%).",
            "Survey positivity driven by friends instead of strangers",
            "Collect 20+ independent stranger responses outside personal contacts.",
        )

    for idx, rk in enumerate(risk_items, start=1):
        fid = f"F_RISK_{idx}"
        rk["fact_id"] = fid
        add_fact(fid, f"Risk {idx}: {rk['code']}", rk["message"], step=rk["step"], record="reality_flags", status="unreliable", chapters=[1, 9, 10])

    high_risk_count = sum(1 for r in risk_items if r["severity"] == "High")
    verdict_label, verdict_reason = _deterministic_verdict(
        success_rate=success_rate,
        has_tests=ev_res.has_results,
        evidence_conf=ev_res.confidence,
        pricing_impossible=pricing_res.impossible,
        high_risk_count=high_risk_count,
        payback_month=pricing_res.payback_month,
    )

    add_fact("F_SUCCESS_RATE", "Estimated success rate (%)", success_rate, display=f"{success_rate}%", step="Step 8", record="final_summaries", chapters=[1, 3, 8, 9])
    add_fact("F_OVERALL_CONFIDENCE", "Overall decision confidence", confidence, step="Step 8", record="final_summaries", chapters=[1, 8, 9])
    add_fact("F_VERDICT", "Deterministic business verdict", verdict_label, step="Step 8", record="final_summaries", chapters=[1, 9, 10])
    add_fact("F_VERDICT_REASON", "Verdict explanation", verdict_reason, step="Step 8", record="final_summaries", chapters=[1])

    # Numbered source trail (S1..S6 + competitor/web sources)
    sources_trail = [
        {"fact_id": "F_SRC_1", "number": 1, "code": "S1", "kind": "your input", "title": f"Step 1 profile for {idea.title}", "url": None},
        {"fact_id": "F_SRC_2", "number": 2, "code": "S2", "kind": "rule", "title": f"Potential score formula ({rule_ver})", "url": None},
        {"fact_id": "F_SRC_3", "number": 3, "code": "S3", "kind": "your input" if not (market_src and str(market_src).startswith("http")) else "competitor website", "title": market_src or "Step 3 competitors & Step 2 market check", "url": market_src if market_src and str(market_src).startswith("http") else None},
        {"fact_id": "F_SRC_4", "number": 4, "code": "S4", "kind": "rule", "title": "Break-even, sensitivity & payback model", "url": None},
        {"fact_id": "F_SRC_5", "number": 5, "code": "S5", "kind": "your input", "title": f"Step 6 operating expenses ({len(expense_rows)} rows)", "url": None},
        {"fact_id": "F_SRC_6", "number": 6, "code": "S6", "kind": "test", "title": test_row.title if test_row else "Step 7 customer tests", "url": None},
    ]
    for s in sources_trail:
        add_fact(s["fact_id"], f"Source {s['code']}", s["title"], step="Step 8", record="sources", chapters=[10])

    # Saved web sources if any
    saved_web = db.scalars(
        select(Source).where(Source.idea_id == idea.id, Source.kind == "competitor website").order_by(Source.id)
    ).all()
    for ws in saved_web[:5]:
        num = len(sources_trail) + 1
        fid = f"F_SRC_{num}"
        scode = f"S{num}"
        sources_trail.append({"fact_id": fid, "number": num, "code": scode, "kind": ws.kind, "title": ws.title, "url": ws.url})
        add_fact(fid, f"Source {scode}", f"{ws.title} ({ws.url})", step="Step 8", record=f"sources:{ws.id}", chapters=[4, 10])

    # Assessment & summary evolution history
    prev_assess = db.scalars(select(Assessment).where(Assessment.idea_id == idea.id).order_by(Assessment.id.asc())).all()
    prev_sums = db.scalars(select(FinalSummary).where(FinalSummary.idea_id == idea.id).order_by(FinalSummary.id.asc())).all()

    data_hash = compute_idea_data_hash(
        idea,
        db,
        depth=depth,
        language=language,
        active_rule_version=rule_ver,
    )

    pack = {
        "fact_pack_version": FACT_PACK_VERSION,
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "options": {"depth": depth, "language": language},
        "data_hash": data_hash,
        "idea_id": idea.id,
        "verdict": {
            "label": verdict_label,
            "reason": verdict_reason,
            "success_rate": success_rate,
            "confidence": confidence,
            "input_completeness": pot_conf,
            "evidence_strength": ev_res.confidence,
            "has_tests": ev_res.has_results,
            "potential_score": pot_score,
            "potential_band": pot_band,
            "standout_projected_score": standout_res.new_score if plan_rows else pot_score,
            "uniqueness_score": standout_res.uniqueness if plan_rows else None,
            "selected_differentiators": len(plan_rows),
            "evidence_score": ev_res.evidence_score if ev_res.has_results else None,
        },
        "derived_cross_checks": {
            "budget_cap": budget_cap,
            "funding_gap": funding_gap,
            "startup_vs_budget_x": startup_vs_budget_x,
            "cash_vs_budget_x": cash_vs_budget_x,
            "budget_runway_months": budget_runway_mo,
            "lean_burn_monthly": lean_burn_monthly,
            "lean_runway_months": lean_runway_mo,
            "presale_10_revenue": presale_10_rev,
            "presale_10_gap_pct": presale_10_gap_pct,
            "presale_10_runway_months": presale_10_runway_mo,
            "deferrable_startup_total": deferrable_startup_total,
            "price_vs_benchmark_pct": price_vs_bench_pct,
            "price_vs_rival_pct": price_vs_rival_pct,
            "people_to_reach_per_month": people_to_reach,
            "breakeven_share_of_target_pct": be_share_of_target_pct,
            "buyers_if_reach_pool": buyers_if_reach_pool,
            "shortfall_vs_breakeven_x": shortfall_vs_breakeven_x,
            "prospects_for_target": prospects_for_target,
            "payroll_share_of_burn_pct": payroll_share_pct,
            "worst_case_cash": worst_cash,
            "worst_case_payback_month": worst_payback,
        },
        "idea_profile": {
            k: v
            for k, v in {
                "title": idea.title,
                "business_type": idea.business_type,
                "idea_text": idea.idea_text,
                "who_for": idea.who_for,
                "problem": idea.problem,
                "revenue_model": idea.revenue_model,
                "product_description": idea.product_description,
                "rough_price": idea.rough_price,
                "city": idea.city,
                "state": idea.state,
                "area_type": idea.area_type,
                "reach": idea.reach,
                "experience": idea.experience,
                "team": idea.team,
                "budget_band": idea.budget_band,
                "hours_band": idea.hours_band,
                "stage": idea.stage,
                "is_lean_digital": lean_digital,
                "uploaded_files_count": len(uploaded_files),
            }.items()
            if v is not None
        },
        "assessment": {
            "has_saved": latest_assess is not None,
            "rule_version": rule_ver,
            "total_score": pot_score,
            "band": pot_band,
            "confidence": pot_conf,
            "penalty": pot_penalty,
            "unfilled": step2_unfilled,
            "dimensions": dim_list,
            "inputs": s2_inputs,
            "market_price": market_px,
            "market_source": market_src,
            "assessment_runs": len(prev_assess),
            "summary_runs": len(prev_sums),
        },
        "competitors": {
            "count": len(competitor_profiles),
            "items": competitor_profiles,
            "comparison_verdict": cmp_res.verdict,
            "wins": cmp_res.wins,
            "comparable": cmp_res.comparable,
            "typical_market_price": cmp_res.typical_market_price,
            "points": [
                {
                    "key": p.key,
                    "label": p.label,
                    "status": p.status,
                    "own_display": p.own_display,
                    "competitor_display": p.competitor_display,
                }
                for p in cmp_res.points
            ],
        },
        "standout": {
            "one_time_budget": standout_ot_budget,
            "monthly_budget": standout_m_budget,
            "one_time_cost": standout_res.one_time_cost,
            "monthly_cost": standout_res.monthly_cost,
            "projected_score": standout_res.new_score,
            "uniqueness": standout_res.uniqueness,
            "items": plan_payload,
            "warnings": [{"code": w.code, "message": w.message} for w in standout_res.warnings],
        },
        "pricing": {
            "has_saved_plan": latest_pricing is not None,
            "pricing_model": pricing_model,
            "billing_unit": billing_unit_short,
            "quality_option": quality_option,
            "model_extras": model_extras,
            "final_price": final_price,
            "cost_per_unit": unit_cost,
            "profit_per_unit": pricing_res.profit_per_unit,
            "gross_margin_percent": gross_margin_pct,
            "fixed_monthly_cost": fixed_monthly,
            "monthly_growth": monthly_growth,
            "startup_total": cost_to_start,
            "cash_needed": pricing_res.cash_needed if pricing_res.cash_needed is not None else cost_to_start,
            "impossible": pricing_res.impossible,
            "impossible_message": pricing_res.message or None,
            "break_even_units": pricing_res.break_even_units,
            "first_profit_month": pricing_res.first_profit_month,
            "payback_month": pricing_res.payback_month,
            "startup_items": enriched_startup_list[:20],
            "sensitivity": sensitivity,
            "price_sensitivity": price_sensitivity,
            "timeline_milestones": milestones,
            "cash_curve_36": cash_curve_36,
        },
        "expenses": {
            "has_saved": len(expense_rows) > 0,
            "rent_total": exp_totals["rent"],
            "team_total": exp_totals["team"],
            "team_headcount": headcount,
            "server_total": exp_totals["server"],
            "other_total": exp_totals["other"],
            "operating_monthly_total": operating_monthly,
            "standout_monthly_total": standout_res.monthly_cost,
            "grand_monthly_burn": grand_burn,
            "lean_monthly_total": lean_burn_monthly,
            "items": expense_items[:25],
        },
        "validation": {
            "has_tests": ev_res.has_results,
            "evidence_score": ev_res.evidence_score if ev_res.has_results else None,
            "band": ev_res.band if ev_res.has_results else "Not tested yet",
            "confidence": ev_res.confidence,
            "test_title": test_row.title if test_row else None,
            "test_status": test_row.status if test_row else None,
            "test_language": getattr(test_row, "language", "English") if test_row else None,
            "enabled_methods": [str(m) for m in raw_enabled_methods],
            "enabled_methods_labels": enabled_methods_labels,
            "pass_marks": pass_marks,
            "raw_responses": total_raw_resp,
            "valid_responses": valid_resp_count,
            "spam_excluded": spam_excluded,
            "screened_out_excluded": screened_out_excluded,
            "strangers_count": stranger_count,
            "friends_count": friend_count,
            "friend_share_percent": friend_share_pct,
            "slot_bookings_count": slot_bookings_count,
            "channels_breakdown": channel_counts,
            "question_stats": q_summaries,
            "offline_surprise": offline_surprise,
            "offline_logs": {
                "trial_delivery": offline_logs.get("trial_delivery"),
                "paid_pilot": offline_logs.get("paid_pilot"),
            },
            "method_statuses": [
                {
                    "test_type": s.test_type,
                    "has_results": s.has_results,
                    "passed": s.passed,
                    "summary": s.summary,
                }
                for s in ev_res.statuses
            ],
            "verbatim_quotes": verbatim_quotes,
        },
        "risks": risk_items,
        "unavailable_gaps": unavailable_gaps,
        "sources": sources_trail,
        "facts": facts,
    }
    prompt_sample = compact_fact_pack_for_prompt(
        {
            "verdict": pack["verdict"],
            "derived_cross_checks": pack["derived_cross_checks"],
            "idea_profile": pack["idea_profile"],
            "assessment": pack["assessment"],
            "competitors": pack["competitors"],
            "standout": pack["standout"],
            "pricing": pack["pricing"],
            "expenses": pack["expenses"],
            "validation": pack["validation"],
            "risks": pack["risks"],
            "unavailable_gaps": pack["unavailable_gaps"],
            "sources": pack["sources"],
            "facts": facts,
        }
    )
    pack["estimated_tokens"] = round(len(prompt_sample) / 4)
    return pack


def compact_fact_pack_for_prompt(
    pack: dict[str, Any],
    chapters: Optional[list[int]] = None,
) -> str:
    """Serialize a token-bounded, compact JSON Fact Pack for Gemini prompts (~4k–6k tokens)."""
    target_ch = set(chapters or [])
    all_facts = pack.get("facts") or {}
    if target_ch:
        scoped_facts = {
            fid: {
                "l": meta.get("label"),
                "d": meta.get("display"),
                "s": meta.get("source_step"),
                "st": meta.get("status"),
            }
            for fid, meta in all_facts.items()
            if not meta.get("chapters") or (target_ch & set(meta.get("chapters") or []))
        }
    else:
        scoped_facts = {
            fid: {
                "l": meta.get("label"),
                "d": meta.get("display"),
                "s": meta.get("source_step"),
                "st": meta.get("status"),
            }
            for fid, meta in all_facts.items()
        }

    compact = {
        "verdict": pack.get("verdict"),
        "derived_cross_checks": pack.get("derived_cross_checks"),
        "idea_profile": {k: v for k, v in (pack.get("idea_profile") or {}).items() if v is not None},
        "assessment": pack.get("assessment"),
        "competitors": pack.get("competitors"),
        "standout": pack.get("standout"),
        "pricing": {
            k: v
            for k, v in (pack.get("pricing") or {}).items()
            if k != "cash_curve_36"
        },
        "expenses": pack.get("expenses"),
        "validation": pack.get("validation"),
        "risks": pack.get("risks"),
        "unavailable_gaps": pack.get("unavailable_gaps"),
        "sources": pack.get("sources"),
        "facts": scoped_facts,
    }
    raw = json.dumps(compact, separators=(",", ":"), ensure_ascii=False)
    # Hard safety bound: if an extreme idea with 25 custom expenses + quotes pushes > 26,000 chars (~6,500 tokens),
    # trim secondary arrays while preserving ALL fact IDs, verdict, financials, and risks.
    if len(raw) > 26000 and isinstance(compact.get("validation"), dict):
        compact["validation"] = {
            **compact["validation"],
            "question_stats": (compact["validation"].get("question_stats") or [])[:8],
            "verbatim_quotes": (compact["validation"].get("verbatim_quotes") or [])[:6],
        }
        raw = json.dumps(compact, separators=(",", ":"), ensure_ascii=False)
    return raw

import json
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.database import get_db
from app.deps import current_user
from app.models import (
    User, Idea, Assessment, Competitor, Offer, ImprovementIdea, PlanItem, StandoutConfig,
)
from app.routers.ideas import own_idea
from app.schemas.standout import (
    AiStandoutJudgeIn,
    AiStandoutJudgeOut,
    AiStandoutSuggestOut,
    ImprovementIdeaOut,
    StandoutPlanIn,
    StandoutResultOut,
)
from app.services.compare import CompetitorItem, OfferItem, compare_competitors
from app.services.gemini_ranges import judge_standout_estimates, suggest_standout_features
from app.services.ml_standout import analyze_feature_portfolio
from app.services.scoring import PotentialInput, score_potential
from app.services.standout import (
    STANDOUT_RULES,
    StandoutItem,
    ensure_seeded,
    evaluate_standout,
    order_suggestions,
    weak_goals_from_compare,
    where_you_stand,
)

router = APIRouter(prefix="/api/ideas", tags=["standout"])


def _step3_comparison(idea_id: int, db: Session):
    comps = db.scalars(
        select(Competitor).where(Competitor.idea_id == idea_id).order_by(Competitor.id)
    ).all()
    offer_row = db.scalar(select(Offer).where(Offer.idea_id == idea_id))
    comp_items = [
        CompetitorItem(
            name=c.name, website_url=c.website_url, price=c.price,
            freshness_level=c.freshness_level, delivery_level=c.delivery_level,
            local_sourcing=c.local_sourcing,
        )
        for c in comps
    ]
    offer_item = (
        OfferItem(
            price=offer_row.price,
            freshness_level=offer_row.freshness_level,
            delivery_level=offer_row.delivery_level,
            local_sourcing=offer_row.local_sourcing,
        )
        if offer_row
        else OfferItem()
    )
    return compare_competitors(comp_items, offer_item)


def _current_potential_score(idea_id: int, db: Session) -> int:
    latest = db.scalars(
        select(Assessment).where(Assessment.idea_id == idea_id).order_by(Assessment.id.desc())
    ).first()
    if latest is not None:
        return latest.total_score
    return score_potential(PotentialInput()).total_score


def _build_result(idea: Idea, db: Session) -> StandoutResultOut:
    cmp_res = _step3_comparison(idea.id, db)
    stand = where_you_stand(cmp_res.points)
    current_score = _current_potential_score(idea.id, db)

    cfg = db.scalar(select(StandoutConfig).where(StandoutConfig.idea_id == idea.id))
    one_time_budget = cfg.one_time_budget if cfg else STANDOUT_RULES["default_one_time_budget"]
    monthly_budget = cfg.monthly_budget if cfg else STANDOUT_RULES["default_monthly_budget"]

    plan_rows = db.scalars(
        select(PlanItem).where(PlanItem.idea_id == idea.id).order_by(PlanItem.id)
    ).all()
    lib_ids = [p.library_idea_id for p in plan_rows if p.library_idea_id is not None]
    lib_by_id = {}
    if lib_ids:
        for row in db.scalars(select(ImprovementIdea).where(ImprovementIdea.id.in_(lib_ids))).all():
            lib_by_id[row.id] = row

    eval_items: list[StandoutItem] = []
    out_items = []
    startup_handoff = []

    for row in plan_rows:
        is_custom = row.library_idea_id is None
        lib = lib_by_id.get(row.library_idea_id) if not is_custom else None
        title = row.custom_name if is_custom else (lib.title if lib else "Removed idea")
        goal = None if is_custom else (lib.goal if lib else None)
        points = 0 if is_custom else (lib.points if lib else 0)
        needs_proof = False if is_custom else (lib.needs_proof if lib else False)
        hard_to_copy = False if is_custom else (lib.hard_to_copy if lib else False)
        pts_counted = 0 if is_custom else (points if (not needs_proof or row.proven) else 0)

        eval_items.append(StandoutItem(
            title=title or "Own idea",
            points=points,
            one_time_cost=row.one_time_cost,
            monthly_cost=row.monthly_cost,
            needs_proof=needs_proof,
            hard_to_copy=hard_to_copy,
            proven=row.proven,
            is_custom=is_custom,
        ))
        out_items.append({
            "id": row.id,
            "library_idea_id": row.library_idea_id,
            "title": title or "Own idea",
            "goal": goal,
            "one_time_cost": row.one_time_cost,
            "monthly_cost": row.monthly_cost,
            "points": points,
            "points_counted": pts_counted,
            "needs_proof": needs_proof,
            "hard_to_copy": hard_to_copy,
            "proven": row.proven,
            "is_custom": is_custom,
        })
        if row.one_time_cost > 0:
            startup_handoff.append({
                "item": title or "Own idea",
                "amount": row.one_time_cost,
                "source": "Stand out",
            })

    res = evaluate_standout(
        eval_items,
        current_score=current_score,
        one_time_budget=one_time_budget,
        monthly_budget=monthly_budget,
    )

    return StandoutResultOut(
        has_saved_plan=cfg is not None or len(plan_rows) > 0,
        current_score=res.current_score,
        points_counted=res.points_counted,
        new_score=res.new_score,
        uniqueness=res.uniqueness,
        one_time_cost=res.one_time_cost,
        monthly_cost=res.monthly_cost,
        one_time_budget=one_time_budget,
        monthly_budget=monthly_budget,
        where_you_stand=stand,
        items=out_items,
        warnings=[{"code": w.code, "message": w.message} for w in res.warnings],
        step4_startup_items=startup_handoff,
        step4_monthly_cost=res.monthly_cost,
    )


@router.get("/{idea_id}/standout/suggestions", response_model=list[ImprovementIdeaOut])
def get_suggestions(
    idea_id: int,
    goal: Optional[str] = Query(default=None),
    lowEffort: bool = Query(default=False),
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
):
    idea = own_idea(idea_id, user, db)
    ensure_seeded(db)

    btype = idea.business_type or "Food and grocery"
    rows = db.scalars(
        select(ImprovementIdea).where(
            ImprovementIdea.active == True,  # noqa: E712
            ImprovementIdea.business_type == btype,
        )
    ).all()
    if not rows:
        rows = db.scalars(
            select(ImprovementIdea).where(
                ImprovementIdea.active == True,  # noqa: E712
                ImprovementIdea.business_type == "Food and grocery",
            )
        ).all()

    if goal and goal != "All":
        rows = [r for r in rows if r.goal == goal]
    if lowEffort:
        rows = [r for r in rows if r.effort == 1]

    cmp_res = _step3_comparison(idea.id, db)
    weak_goals = weak_goals_from_compare(cmp_res.points)
    ordered = order_suggestions(rows, weak_goals)

    return [
        ImprovementIdeaOut(
            id=r.id,
            business_type=r.business_type,
            goal=r.goal,
            title=r.title,
            what_to_do=r.what_to_do,
            why_text=r.why_text,
            effort=r.effort,
            one_time_cost=r.one_time_cost,
            monthly_cost=r.monthly_cost,
            points=r.points,
            needs_proof=r.needs_proof,
            hard_to_copy=r.hard_to_copy,
            matches_weak_point=r.goal in weak_goals,
        )
        for r in ordered
    ]


@router.put("/{idea_id}/standout/plan", response_model=StandoutResultOut)
def save_plan(
    idea_id: int,
    data: StandoutPlanIn,
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
):
    idea = own_idea(idea_id, user, db)
    ensure_seeded(db)

    # Deduplicate library items while preserving order
    seen_ids = set()
    unique_lib_items = []
    for item in data.library_items:
        if item.library_idea_id not in seen_ids:
            seen_ids.add(item.library_idea_id)
            unique_lib_items.append(item)

    lib_map = {}
    if seen_ids:
        found = db.scalars(
            select(ImprovementIdea).where(
                ImprovementIdea.id.in_(seen_ids),
                ImprovementIdea.active == True,  # noqa: E712
            )
        ).all()
        lib_map = {r.id: r for r in found}
        missing = seen_ids - set(lib_map.keys())
        if missing:
            raise HTTPException(404, "Improvement idea not found")

    db.query(PlanItem).filter(PlanItem.idea_id == idea.id).delete(synchronize_session=False)

    for item in unique_lib_items:
        lib = lib_map[item.library_idea_id]
        pts = lib.points if (not lib.needs_proof or item.proven) else 0
        db.add(PlanItem(
            idea_id=idea.id,
            library_idea_id=lib.id,
            custom_name=None,
            one_time_cost=lib.one_time_cost,
            monthly_cost=lib.monthly_cost,
            proven=item.proven if lib.needs_proof else False,
            points_counted=pts,
        ))

    for custom in data.custom_items:
        db.add(PlanItem(
            idea_id=idea.id,
            library_idea_id=None,
            custom_name=custom.name,
            one_time_cost=custom.one_time_cost,
            monthly_cost=custom.monthly_cost,
            proven=custom.proven,
            points_counted=0,
        ))

    cfg = db.scalar(select(StandoutConfig).where(StandoutConfig.idea_id == idea.id))
    if not cfg:
        cfg = StandoutConfig(idea_id=idea.id)
        db.add(cfg)
    cfg.one_time_budget = (
        data.one_time_budget
        if data.one_time_budget is not None
        else STANDOUT_RULES["default_one_time_budget"]
    )
    cfg.monthly_budget = (
        data.monthly_budget
        if data.monthly_budget is not None
        else STANDOUT_RULES["default_monthly_budget"]
    )
    idea.current_step = max(idea.current_step or 1, 4)

    db.commit()
    return _build_result(idea, db)


@router.get("/{idea_id}/standout/result", response_model=StandoutResultOut)
def get_result(
    idea_id: int,
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
):
    idea = own_idea(idea_id, user, db)
    ensure_seeded(db)
    return _build_result(idea, db)


def _collected_competitors(idea_id: int, db: Session) -> list[dict]:
    rows = db.scalars(
        select(Competitor).where(Competitor.idea_id == idea_id).order_by(Competitor.id)
    ).all()
    out = []
    for r in rows:
        feats = []
        if r.features_json:
            try:
                parsed = json.loads(r.features_json)
                if isinstance(parsed, list):
                    feats = [str(x).strip() for x in parsed if str(x).strip()]
            except (TypeError, ValueError):
                pass
        out.append({
            "name": r.name or "Competitor",
            "price": r.price,
            "features": feats,
            "notes": r.notes or "",
        })
    return out


@router.post("/{idea_id}/standout/ai-suggest", response_model=AiStandoutSuggestOut)
def ai_suggest_features(
    idea_id: int,
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
):
    idea = own_idea(idea_id, user, db)
    comps = _collected_competitors(idea.id, db)
    return suggest_standout_features(idea, comps)


@router.post("/{idea_id}/standout/ai-judge", response_model=AiStandoutJudgeOut)
def ai_judge_estimates(
    idea_id: int,
    data: AiStandoutJudgeIn,
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
):
    idea = own_idea(idea_id, user, db)
    comps = _collected_competitors(idea.id, db)
    prop_items = [it.model_dump() for it in data.items]

    ml = analyze_feature_portfolio(
        comps,
        prop_items,
        current_score=data.current_score,
        new_score=data.new_score,
        uniqueness=data.uniqueness,
        one_time_cost=data.one_time_cost,
        monthly_cost=data.monthly_cost,
        one_time_budget=data.one_time_budget,
        monthly_budget=data.monthly_budget,
    )
    ai = judge_standout_estimates(
        idea,
        comps,
        current_score=data.current_score,
        new_score=data.new_score,
        uniqueness=data.uniqueness,
        one_time_cost=data.one_time_cost,
        monthly_cost=data.monthly_cost,
        one_time_budget=data.one_time_budget,
        monthly_budget=data.monthly_budget,
        items=prop_items,
        ml_novelty_score=ml["ml_novelty_score"],
    )
    return AiStandoutJudgeOut(
        ml_novelty_score=ml["ml_novelty_score"],
        competitor_features_analyzed=ml["competitor_features_analyzed"],
        embedding_mode=ml.get("embedding_mode", "Hybrid Semantic Concept + TF-IDF"),
        ml_items=ml["per_item"],
        ml_checks=ml["estimate_checks"],
        **ai,
    )

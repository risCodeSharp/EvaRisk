from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.database import get_db
from app.deps import current_user
from app.models import User, Idea, Assessment, AssessmentDimension, RealityFlag, Competitor
from app.schemas.assessment import AiRangesOut, AssessHistoryItemOut, AssessIn, AssessOut
from app.services.compare import median_price
from app.services.gemini_ranges import suggest_potential_ranges
from app.services.rules import get_active_rule_version
from app.services.scoring import RULES, PotentialInput, is_lean_digital_idea, score_potential

router = APIRouter(prefix="/api/ideas", tags=["assess"])


def own_idea(idea_id: int, user: User, db: Session) -> Idea:
    idea = db.get(Idea, idea_id)
    if not idea or idea.user_id != user.id:
        raise HTTPException(404, "Idea not found")
    return idea


def _step3_market_price(idea_id: int, db: Session):
    prices = [
        p for p in db.scalars(
            select(Competitor.price).where(Competitor.idea_id == idea_id)
        ).all()
        if p is not None
    ]
    return median_price(prices)


def to_out(a: Assessment, db: Session) -> AssessOut:
    dims = db.scalars(
        select(AssessmentDimension).where(AssessmentDimension.assessment_id == a.id)
        .order_by(AssessmentDimension.id)
    ).all()
    flags = db.scalars(
        select(RealityFlag).where(RealityFlag.assessment_id == a.id).order_by(RealityFlag.id)
    ).all()
    return AssessOut(
        id=a.id, total_score=a.total_score, band=a.band, confidence=a.confidence,
        penalty=a.penalty, rule_version=a.rule_version, created_at=a.created_at,
        dimensions=[{"name": d.name, "value": d.value, "weight": d.weight} for d in dims],
        flags=[{"code": f.code, "message": f.message, "penalty": f.penalty} for f in flags],
        unfilled=[x for x in a.unfilled_csv.split(",") if x],
        inputs=AssessIn(
            price=a.price, cost_per_unit=a.cost_per_unit, budget=a.budget,
            customers_per_month=a.customers_per_month, buy_share=a.buy_share,
            competition=a.competition, proof=a.proof,
            market_price=a.market_price, market_source=a.market_source,
        ),
        step3_market_price=_step3_market_price(a.idea_id, db),
    )


@router.post("/{idea_id}/assess", response_model=AssessOut)
def assess(
    idea_id: int,
    data: AssessIn,
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
):
    idea = own_idea(idea_id, user, db)

    rule_row, active_params = get_active_rule_version(db)
    pot_rules = active_params.get("potential", RULES)

    step3_price = _step3_market_price(idea.id, db)
    effective_market = data.market_price if data.market_price is not None else step3_price
    result = score_potential(
        PotentialInput(
            **data.model_dump(exclude={"market_price", "market_source"}),
            is_lean_digital=is_lean_digital_idea(
                idea.business_type,
                idea.reach,
                idea.revenue_model,
            ),
        ),
        market_price=effective_market,
        rules=pot_rules,
    )

    row = Assessment(
        idea_id=idea.id,
        rule_version=rule_row.name,
        price=data.price, cost_per_unit=data.cost_per_unit, budget=data.budget,
        customers_per_month=data.customers_per_month, buy_share=data.buy_share,
        competition=data.competition, proof=data.proof,
        market_price=data.market_price, market_source=data.market_source,
        total_score=result.total_score, band=result.band,
        confidence=result.confidence, penalty=result.penalty,
        unfilled_csv=",".join(result.unfilled),
    )
    db.add(row)
    db.flush()

    for name, value in result.dimensions.items():
        db.add(AssessmentDimension(
            assessment_id=row.id, name=name, value=value,
            weight=pot_rules["weights"][name],
        ))
    for f in result.flags:
        db.add(RealityFlag(
            idea_id=idea.id, assessment_id=row.id, step=2, code=f.code,
            message=f.message, penalty=pot_rules["flag_penalty_each"],
        ))

    idea.current_step = max(idea.current_step or 1, 2)
    db.commit()
    db.refresh(row)
    return to_out(row, db)


@router.get("/{idea_id}/assess", response_model=AssessOut)
def latest_assessment(
    idea_id: int,
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
):
    own_idea(idea_id, user, db)
    row = db.scalars(
        select(Assessment).where(Assessment.idea_id == idea_id)
        .order_by(Assessment.id.desc())
    ).first()
    if not row:
        raise HTTPException(404, "No assessment yet")
    return to_out(row, db)


@router.get("/{idea_id}/assess/history", response_model=list[AssessHistoryItemOut])
def assessment_history(
    idea_id: int,
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
):
    own_idea(idea_id, user, db)
    rows = db.scalars(
        select(Assessment).where(Assessment.idea_id == idea_id).order_by(Assessment.id.asc())
    ).all()
    history = []
    prev_score = None
    for a in rows:
        history.append(AssessHistoryItemOut(
            id=a.id,
            total_score=a.total_score,
            delta=(a.total_score - prev_score) if prev_score is not None else None,
            band=a.band,
            confidence=a.confidence,
            penalty=a.penalty,
            price=a.price,
            market_price=a.market_price,
            rule_version=a.rule_version,
            created_at=a.created_at,
        ))
        prev_score = a.total_score
    return list(reversed(history))


@router.post("/{idea_id}/ai-ranges", response_model=AiRangesOut)
def ai_potential_ranges(
    idea_id: int,
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
):
    idea = own_idea(idea_id, user, db)
    return suggest_potential_ranges(idea)
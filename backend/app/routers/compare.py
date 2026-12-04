from fastapi import APIRouter, Depends, Query
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.database import get_db
from app.deps import current_user
from app.models import Assessment, AssessmentDimension, FinalSummary, Idea, TestResult, User
from app.routers.ideas import own_idea
from app.schemas.summary import CompareAreaOut, CompareIdeaMetaOut, CompareIdeasOut
from app.services.evidence import EvidenceInput, evaluate_evidence
from app.services.scoring import PotentialInput, score_potential

router = APIRouter(prefix="/api", tags=["compare"])

AREA_LABELS = [
    ("margin", "Profit margin"),
    ("demand", "Demand"),
    ("competition", "Competition"),
    ("affordability", "Affordability"),
    ("proof", "Proof so far"),
    ("evidence", "Real evidence"),
]


def _idea_scores(idea: Idea, db: Session) -> tuple[CompareIdeaMetaOut, dict[str, float]]:
    latest_assess = db.scalars(
        select(Assessment).where(Assessment.idea_id == idea.id).order_by(Assessment.id.desc())
    ).first()
    if latest_assess:
        dims = {
            d.name: float(d.value)
            for d in db.scalars(
                select(AssessmentDimension).where(AssessmentDimension.assessment_id == latest_assess.id)
            ).all()
        }
        pot_score = latest_assess.total_score
    else:
        default_pot = score_potential(PotentialInput())
        dims = {k: float(v) for k, v in default_pot.dimensions.items()}
        pot_score = default_pot.total_score

    result_rows = {
        r.test_type: r
        for r in db.scalars(select(TestResult).where(TestResult.idea_id == idea.id)).all()
    }
    ev = evaluate_evidence(
        EvidenceInput(
            interviews_people=result_rows["interviews"].sample_size if "interviews" in result_rows else None,
            interviews_yes=result_rows["interviews"].positive_count if "interviews" in result_rows else None,
            survey_answers=result_rows["survey"].sample_size if "survey" in result_rows else None,
            survey_would_pay=result_rows["survey"].positive_count if "survey" in result_rows else None,
            waitlist_signups=result_rows["waitlist"].positive_count if "waitlist" in result_rows else None,
            waitlist_target=result_rows["waitlist"].sample_size if "waitlist" in result_rows else 20,
            price_test_accepted_percent=float(result_rows["price_test"].positive_count) if "price_test" in result_rows else None,
        )
    )
    dims["evidence"] = float(ev.evidence_score) if ev.has_results else 0.0

    latest_summary = db.scalars(
        select(FinalSummary).where(FinalSummary.idea_id == idea.id).order_by(FinalSummary.id.desc())
    ).first()

    meta = CompareIdeaMetaOut(
        id=idea.id,
        title=idea.title,
        business_type=idea.business_type,
        potential_score=pot_score,
        success_rate=latest_summary.success_rate if latest_summary else None,
        is_finished=latest_summary is not None or idea.status == "finished",
    )
    return meta, dims


@router.get("/compare", response_model=CompareIdeasOut)
def compare_ideas(
    a: int = Query(..., ge=1),
    b: int = Query(..., ge=1),
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
):
    idea_a = own_idea(a, user, db)
    idea_b = own_idea(b, user, db)

    meta_a, dims_a = _idea_scores(idea_a, db)
    meta_b, dims_b = _idea_scores(idea_b, db)

    areas = [
        CompareAreaOut(
            key=k,
            label=label,
            score_a=round(dims_a.get(k, 0.0), 1),
            score_b=round(dims_b.get(k, 0.0), 1),
        )
        for k, label in AREA_LABELS
    ]

    both_finished = meta_a.success_rate is not None and meta_b.success_rate is not None
    metric_name = "success rate" if both_finished else "potential score"
    val_a = meta_a.success_rate if both_finished else (meta_a.potential_score or 0)
    val_b = meta_b.success_rate if both_finished else (meta_b.potential_score or 0)
    diff = abs(val_a - val_b)

    biggest = max(areas, key=lambda ar: abs(ar.score_a - ar.score_b))
    if val_a == val_b:
        gap_sentence = (
            f"{meta_a.title} and {meta_b.title} are tied on {metric_name} ({val_a}). "
            f"The largest area difference is {biggest.label} ({biggest.score_a:.0f} vs {biggest.score_b:.0f})."
        )
    else:
        leader = meta_a.title if val_a > val_b else meta_b.title
        gap_sentence = (
            f"{leader} leads by {diff} points on {metric_name} ({val_a} vs {val_b}), "
            f"mainly because of {biggest.label} ({biggest.score_a:.0f} vs {biggest.score_b:.0f})."
        )

    return CompareIdeasOut(
        idea_a=meta_a,
        idea_b=meta_b,
        areas=areas,
        gap_sentence=gap_sentence,
    )

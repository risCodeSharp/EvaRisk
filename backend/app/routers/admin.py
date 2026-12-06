import json
from typing import Any

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.database import get_db
from app.deps import admin_user
from app.models import Assessment, Idea, RuleVersion, Test, TestAnswer, TestQuestion, TestResponse, TestResult, User
from app.schemas.ai_report import AiCostStatsOut
from app.services.ai_report import get_admin_ai_cost_stats
from app.services.rules import get_active_rule_version, merge_parameters

router = APIRouter(prefix="/api/admin", tags=["admin"])


class RuleUpdateIn(BaseModel):
    name: str = Field(min_length=2, max_length=80)
    parameters: dict[str, Any]


def _admin_state(db: Session) -> dict:
    active_row, active_params = get_active_rule_version(db)
    history = db.scalars(select(RuleVersion).order_by(RuleVersion.id.desc())).all()
    recent_resps = db.scalars(
        select(TestResponse).order_by(TestResponse.id.desc()).limit(20)
    ).all()

    return {
        "active": {
            "id": active_row.id,
            "name": active_row.name,
            "parameters": active_params,
            "created_at": active_row.created_at.isoformat(),
        },
        "history": [
            {
                "id": h.id,
                "name": h.name,
                "is_active": h.is_active,
                "created_at": h.created_at.isoformat(),
            }
            for h in history
        ],
        "stats": {
            "users": db.scalar(select(func.count(User.id))) or 0,
            "ideas": db.scalar(select(func.count(Idea.id))) or 0,
            "assessments": db.scalar(select(func.count(Assessment.id))) or 0,
            "public_responses": db.scalar(select(func.count(TestResponse.id))) or 0,
        },
        "recent_responses": [
            {
                "id": r.id,
                "test_id": r.test_id,
                "submitted_at": r.submitted_at.isoformat(),
                "email": r.email,
            }
            for r in recent_resps
        ],
    }


@router.get("/rules")
def get_rules(
    _: User = Depends(admin_user),
    db: Session = Depends(get_db),
):
    return _admin_state(db)


@router.put("/rules")
def update_rules(
    data: RuleUpdateIn,
    _: User = Depends(admin_user),
    db: Session = Depends(get_db),
):
    _, current_params = get_active_rule_version(db)
    merged = merge_parameters(current_params, data.parameters)

    # Sanity-check potential weights are numeric and non-negative
    weights = merged.get("potential", {}).get("weights", {})
    if any(not isinstance(v, (int, float)) or v < 0 for v in weights.values()):
        raise HTTPException(422, "Weights must be non-negative numbers")

    db.query(RuleVersion).update({RuleVersion.is_active: False})
    db.add(RuleVersion(
        name=data.name.strip(),
        parameters_json=json.dumps(merged),
        is_active=True,
    ))
    db.commit()
    return _admin_state(db)


@router.delete("/responses/{response_id}", status_code=204)
def delete_spam_response(
    response_id: int,
    _: User = Depends(admin_user),
    db: Session = Depends(get_db),
):
    resp = db.get(TestResponse, response_id)
    if not resp:
        raise HTTPException(404, "Response not found")

    test = db.get(Test, resp.test_id)
    if test:
        first_yes_q = db.scalars(
            select(TestQuestion)
            .where(TestQuestion.test_id == test.id, TestQuestion.question_type == "yes_or_no")
            .order_by(TestQuestion.position, TestQuestion.id)
        ).first()
        said_yes = False
        if first_yes_q:
            ans = db.scalar(
                select(TestAnswer).where(
                    TestAnswer.response_id == resp.id,
                    TestAnswer.question_id == first_yes_q.id,
                )
            )
            if ans and ans.answer_text.strip().lower() == "yes":
                said_yes = True

        survey_row = db.scalar(
            select(TestResult).where(TestResult.idea_id == test.idea_id, TestResult.test_type == "survey")
        )
        if survey_row:
            survey_row.sample_size = max(0, survey_row.sample_size - 1)
            if said_yes:
                survey_row.positive_count = max(0, survey_row.positive_count - 1)

        if resp.email:
            wait_row = db.scalar(
                select(TestResult).where(TestResult.idea_id == test.idea_id, TestResult.test_type == "waitlist")
            )
            if wait_row:
                wait_row.positive_count = max(0, wait_row.positive_count - 1)

    db.query(TestAnswer).filter(TestAnswer.response_id == resp.id).delete(synchronize_session=False)
    db.delete(resp)
    db.commit()


@router.get("/ai-costs", response_model=AiCostStatsOut)
def get_ai_cost_telemetry(
    _: User = Depends(admin_user),
    db: Session = Depends(get_db),
):
    return get_admin_ai_cost_stats(db)

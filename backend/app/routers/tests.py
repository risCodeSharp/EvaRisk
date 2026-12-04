import json
import secrets
from datetime import datetime, timezone

from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.database import get_db
from app.deps import current_user
from app.models import (
    User, Idea, Assessment, AssessmentDimension, RealityFlag,
    Test, TestQuestion, TestResponse, TestAnswer, TestResult,
)
from app.routers.ideas import own_idea
from app.schemas.test import QuestionIn, QuestionOut, TestSaveIn, TestsStateOut
from app.services.evidence import EvidenceInput, evaluate_evidence

router = APIRouter(prefix="/api/ideas", tags=["tests"])

DEFAULT_QUESTIONS = [
    QuestionIn(
        position=1,
        text="Would you pay for this offer?",
        question_type="yes_or_no",
        options=["Yes", "No"],
    ),
    QuestionIn(
        position=2,
        text="How often would you buy or use it?",
        question_type="choice",
        options=["Every week", "Every month", "Once in a while", "Not interested"],
    ),
    QuestionIn(
        position=3,
        text="What is the main thing you would want improved?",
        question_type="short_text",
        options=[],
    ),
]


def _old_proof_score(idea_id: int, db: Session) -> int:
    latest = db.scalars(
        select(Assessment).where(Assessment.idea_id == idea_id).order_by(Assessment.id.desc())
    ).first()
    if latest:
        dim = db.scalar(
            select(AssessmentDimension).where(
                AssessmentDimension.assessment_id == latest.id,
                AssessmentDimension.name == "proof",
            )
        )
        if dim is not None:
            return int(round(dim.value))
    return 30


def _public_counts(test_id: int, questions: list[TestQuestion], db: Session) -> tuple[int, int, int]:
    responses = db.scalars(
        select(TestResponse).where(TestResponse.test_id == test_id)
    ).all()
    if not responses:
        return 0, 0, 0

    yes_q = next((q for q in questions if q.question_type == "yes_or_no"), None)
    would_pay = 0
    if yes_q:
        answers = db.scalars(
            select(TestAnswer).where(TestAnswer.question_id == yes_q.id)
        ).all()
        would_pay = sum(1 for a in answers if a.answer_text.strip().lower() == "yes")

    waitlist_emails = sum(1 for r in responses if r.email and r.email.strip())
    return len(responses), would_pay, waitlist_emails


def _build_state(idea: Idea, db: Session) -> TestsStateOut:
    test = db.scalars(
        select(Test).where(Test.idea_id == idea.id).order_by(Test.id.desc())
    ).first()

    questions_rows: list[TestQuestion] = []
    target_cfg: dict = {}
    if test:
        questions_rows = db.scalars(
            select(TestQuestion).where(TestQuestion.test_id == test.id).order_by(TestQuestion.position, TestQuestion.id)
        ).all()
        try:
            target_cfg = json.loads(test.target_json or "{}")
        except json.JSONDecodeError:
            target_cfg = {}

    pub_total, pub_pay, pub_wait = (
        _public_counts(test.id, questions_rows, db) if test else (0, 0, 0)
    )

    result_rows = {
        r.test_type: r
        for r in db.scalars(select(TestResult).where(TestResult.idea_id == idea.id)).all()
    }

    selected_types = target_cfg.get("test_types", ["interviews", "survey", "waitlist", "price_test"])
    waitlist_target = target_cfg.get("waitlist_target", 20)

    interviews_row = result_rows.get("interviews")
    survey_row = result_rows.get("survey")
    waitlist_row = result_rows.get("waitlist")
    price_row = result_rows.get("price_test")

    interviews_people = interviews_row.sample_size if interviews_row else None
    interviews_yes = interviews_row.positive_count if interviews_row else None
    survey_answers = survey_row.sample_size if survey_row else None
    survey_would_pay = survey_row.positive_count if survey_row else None
    waitlist_signups = waitlist_row.positive_count if waitlist_row else None
    price_pct = float(price_row.positive_count) if price_row else None

    old_proof = _old_proof_score(idea.id, db)
    ev = evaluate_evidence(
        EvidenceInput(
            selected_types=selected_types,
            interviews_people=interviews_people,
            interviews_yes=interviews_yes,
            survey_answers=survey_answers,
            survey_would_pay=survey_would_pay,
            waitlist_signups=waitlist_signups,
            waitlist_target=waitlist_target,
            price_test_accepted_percent=price_pct,
        ),
        old_proof_score=old_proof,
    )

    questions_out = [
        QuestionOut(
            id=q.id,
            position=q.position,
            text=q.text,
            question_type=q.question_type,
            options=json.loads(q.options_json or "[]"),
        )
        for q in questions_rows
    ]

    return TestsStateOut(
        has_test=test is not None,
        share_token=test.share_token if test else None,
        title=test.title if test else f"Feedback on {idea.title}",
        closes_at=test.closes_at.date() if (test and test.closes_at) else None,
        test_types=selected_types,
        questions=questions_out,
        public_responses_count=pub_total,
        public_would_pay_count=pub_pay,
        public_waitlist_count=pub_wait,
        interviews_people=interviews_people,
        interviews_yes=interviews_yes,
        survey_answers=survey_answers,
        survey_would_pay=survey_would_pay,
        waitlist_signups=waitlist_signups,
        waitlist_target=waitlist_target,
        price_test_accepted_percent=price_pct,
        has_results=ev.has_results,
        evidence_score=ev.evidence_score,
        band=ev.band,
        confidence=ev.confidence,
        unreliable=ev.unreliable,
        old_validation_score=ev.old_validation_score,
        new_validation_score=ev.new_validation_score,
        validation_change=ev.validation_change,
        statuses=[
            {
                "test_type": s.test_type,
                "has_results": s.has_results,
                "passed": s.passed,
                "credit": s.credit,
                "summary": s.summary,
            }
            for s in ev.statuses
        ],
        flags=[{"code": f.code, "message": f.message} for f in ev.flags],
    )


def _upsert_result(db: Session, idea_id: int, test_type: str, sample_size: int | None, positive_count: int | None, passed: bool | None, credit: float):
    existing = db.scalar(
        select(TestResult).where(TestResult.idea_id == idea_id, TestResult.test_type == test_type)
    )
    if sample_size is None and positive_count is None:
        if existing:
            db.delete(existing)
        return
    if not existing:
        existing = TestResult(idea_id=idea_id, test_type=test_type)
        db.add(existing)
    existing.sample_size = sample_size or 0
    existing.positive_count = positive_count or 0
    existing.target_met = bool(passed)
    existing.evidence_credit = credit


@router.get("/{idea_id}/tests/results", response_model=TestsStateOut)
def get_test_results(
    idea_id: int,
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
):
    idea = own_idea(idea_id, user, db)
    return _build_state(idea, db)


@router.post("/{idea_id}/tests", response_model=TestsStateOut)
def save_test_and_results(
    idea_id: int,
    data: TestSaveIn,
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
):
    idea = own_idea(idea_id, user, db)

    test = db.scalars(
        select(Test).where(Test.idea_id == idea.id).order_by(Test.id.desc())
    ).first()
    closes_dt = (
        datetime(data.closes_at.year, data.closes_at.month, data.closes_at.day, 23, 59, 59, tzinfo=timezone.utc)
        if data.closes_at
        else None
    )
    target_payload = json.dumps({
        "test_types": list(data.test_types),
        "waitlist_target": data.waitlist_target or 20,
    })

    if not test:
        test = Test(
            idea_id=idea.id,
            type=",".join(data.test_types) or "survey",
            title=data.title,
            share_token=secrets.token_urlsafe(12),
            status="open",
            closes_at=closes_dt,
            target_json=target_payload,
        )
        db.add(test)
        db.flush()
    else:
        test.type = ",".join(data.test_types) or "survey"
        test.title = data.title
        test.closes_at = closes_dt
        test.target_json = target_payload

    questions_in = data.questions if data.questions else DEFAULT_QUESTIONS
    existing_qs = db.scalars(
        select(TestQuestion).where(TestQuestion.test_id == test.id).order_by(TestQuestion.position, TestQuestion.id)
    ).all()
    has_responses = db.scalar(select(TestResponse.id).where(TestResponse.test_id == test.id).limit(1)) is not None

    if not has_responses:
        db.query(TestQuestion).filter(TestQuestion.test_id == test.id).delete(synchronize_session=False)
        for idx, q in enumerate(questions_in, start=1):
            db.add(TestQuestion(
                test_id=test.id,
                position=idx,
                text=q.text,
                question_type=q.question_type,
                options_json=json.dumps(q.options),
            ))
    else:
        # Preserve existing question IDs referenced by answers; update text/options in place
        for idx, q in enumerate(questions_in):
            if idx < len(existing_qs):
                existing_qs[idx].position = idx + 1
                existing_qs[idx].text = q.text
                existing_qs[idx].question_type = q.question_type
                existing_qs[idx].options_json = json.dumps(q.options)
            else:
                db.add(TestQuestion(
                    test_id=test.id,
                    position=idx + 1,
                    text=q.text,
                    question_type=q.question_type,
                    options_json=json.dumps(q.options),
                ))

    ev = evaluate_evidence(
        EvidenceInput(
            selected_types=list(data.test_types),
            interviews_people=data.interviews_people,
            interviews_yes=data.interviews_yes,
            survey_answers=data.survey_answers,
            survey_would_pay=data.survey_would_pay,
            waitlist_signups=data.waitlist_signups,
            waitlist_target=data.waitlist_target,
            price_test_accepted_percent=data.price_test_accepted_percent,
        ),
        old_proof_score=_old_proof_score(idea.id, db),
    )
    status_map = {s.test_type: s for s in ev.statuses}

    _upsert_result(
        db, idea.id, "interviews",
        data.interviews_people, data.interviews_yes,
        status_map["interviews"].passed if "interviews" in status_map else None,
        status_map["interviews"].credit if "interviews" in status_map else 0.0,
    )
    _upsert_result(
        db, idea.id, "survey",
        data.survey_answers, data.survey_would_pay,
        status_map["survey"].passed if "survey" in status_map else None,
        status_map["survey"].credit if "survey" in status_map else 0.0,
    )
    _upsert_result(
        db, idea.id, "waitlist",
        data.waitlist_target if data.waitlist_signups is not None else None,
        data.waitlist_signups,
        status_map["waitlist"].passed if "waitlist" in status_map else None,
        status_map["waitlist"].credit if "waitlist" in status_map else 0.0,
    )
    _upsert_result(
        db, idea.id, "price_test",
        100 if data.price_test_accepted_percent is not None else None,
        int(round(data.price_test_accepted_percent)) if data.price_test_accepted_percent is not None else None,
        status_map["price_test"].passed if "price_test" in status_map else None,
        status_map["price_test"].credit if "price_test" in status_map else 0.0,
    )

    db.query(RealityFlag).filter(RealityFlag.idea_id == idea.id, RealityFlag.step == 5).delete(synchronize_session=False)
    for f in ev.flags:
        db.add(RealityFlag(
            idea_id=idea.id,
            assessment_id=None,
            step=5,
            code=f.code,
            message=f.message,
            penalty=12,
        ))

    idea.current_step = max(idea.current_step or 1, 5)
    db.commit()
    return _build_state(idea, db)

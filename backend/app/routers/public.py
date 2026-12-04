import hashlib
import json
from datetime import datetime, timezone
from typing import Optional

from fastapi import APIRouter, Depends, Header, HTTPException, Request
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.database import get_db
from app.limiter import limiter
from app.models import Idea, Test, TestQuestion, TestResponse, TestAnswer, TestResult
from app.schemas.test import PublicSubmitIn, PublicSubmitOut, PublicTestOut, QuestionOut

router = APIRouter(prefix="/api/public/tests", tags=["public"])

CONSENT_TEXT = "Your answers are anonymous and go only to the idea owner. Email is optional for updates."


def _get_test_or_404(token: str, db: Session) -> Test:
    test = db.scalar(select(Test).where(Test.share_token == token))
    if not test:
        raise HTTPException(404, "Test form not found")
    return test


def _is_closed(test: Test) -> bool:
    if test.status != "open":
        return True
    if test.closes_at is not None:
        closes = test.closes_at
        if closes.tzinfo is None:
            closes = closes.replace(tzinfo=timezone.utc)
        if datetime.now(timezone.utc) > closes:
            return True
    return False


def _device_hash(request: Request, x_device_id: Optional[str]) -> str:
    if x_device_id and x_device_id.strip():
        raw = x_device_id.strip()
    else:
        host = request.client.host if request.client else "unknown"
        ua = request.headers.get("user-agent", "")
        raw = f"{host}|{ua}"
    return hashlib.sha256(raw.encode("utf-8")).hexdigest()


@router.get("/{token}", response_model=PublicTestOut)
@limiter.limit("60/minute")
def get_public_form(request: Request, token: str, db: Session = Depends(get_db)):
    test = _get_test_or_404(token, db)
    idea = db.get(Idea, test.idea_id)
    q_rows = db.scalars(
        select(TestQuestion).where(TestQuestion.test_id == test.id).order_by(TestQuestion.position, TestQuestion.id)
    ).all()
    return PublicTestOut(
        title=test.title,
        idea_title=idea.title if idea else "Business idea",
        closes_at=test.closes_at.date() if test.closes_at else None,
        is_closed=_is_closed(test),
        consent_text=CONSENT_TEXT,
        questions=[
            QuestionOut(
                id=q.id,
                position=q.position,
                text=q.text,
                question_type=q.question_type,
                options=json.loads(q.options_json or "[]"),
            )
            for q in q_rows
        ],
    )


@router.post("/{token}", response_model=PublicSubmitOut)
@limiter.limit("10/minute")
def submit_public_form(
    request: Request,
    token: str,
    data: PublicSubmitIn,
    x_device_id: Optional[str] = Header(default=None),
    db: Session = Depends(get_db),
):
    if data.trap.strip():
        raise HTTPException(400, "Submission rejected.")
    if not data.consent:
        raise HTTPException(422, "Please tick the consent box before submitting.")

    test = _get_test_or_404(token, db)
    if _is_closed(test):
        raise HTTPException(400, "This test form is closed.")

    d_hash = _device_hash(request, x_device_id)
    dup = db.scalar(
        select(TestResponse.id).where(
            TestResponse.test_id == test.id,
            TestResponse.device_hash == d_hash,
        )
    )
    if dup is not None:
        raise HTTPException(409, "You have already submitted this form on this device.")

    q_rows = db.scalars(
        select(TestQuestion).where(TestQuestion.test_id == test.id).order_by(TestQuestion.position, TestQuestion.id)
    ).all()
    q_by_id = {q.id: q for q in q_rows}

    resp = TestResponse(
        test_id=test.id,
        device_hash=d_hash,
        consent=True,
        email=data.email,
    )
    db.add(resp)
    db.flush()

    first_yes_q = next((q for q in q_rows if q.question_type == "yes_or_no"), None)
    said_yes = False
    for ans in data.answers:
        if ans.question_id not in q_by_id:
            continue
        txt = ans.answer_text.strip()
        db.add(TestAnswer(
            response_id=resp.id,
            question_id=ans.question_id,
            answer_text=txt,
        ))
        if first_yes_q and ans.question_id == first_yes_q.id and txt.lower() == "yes":
            said_yes = True

    # Automatically update counted survey & waitlist totals for Step 5
    survey_row = db.scalar(
        select(TestResult).where(TestResult.idea_id == test.idea_id, TestResult.test_type == "survey")
    )
    if not survey_row:
        survey_row = TestResult(idea_id=test.idea_id, test_type="survey", sample_size=0, positive_count=0)
        db.add(survey_row)
    survey_row.sample_size += 1
    if said_yes:
        survey_row.positive_count += 1

    if data.email:
        wait_row = db.scalar(
            select(TestResult).where(TestResult.idea_id == test.idea_id, TestResult.test_type == "waitlist")
        )
        if not wait_row:
            wait_row = TestResult(idea_id=test.idea_id, test_type="waitlist", sample_size=20, positive_count=0)
            db.add(wait_row)
        wait_row.positive_count += 1

    db.commit()
    db.refresh(resp)
    return PublicSubmitOut(
        submitted=True,
        message="Thank you! Your answers have been recorded.",
        submitted_at=resp.submitted_at,
    )

import hashlib
import json
from datetime import datetime, timezone
from typing import Optional

from fastapi import APIRouter, Depends, Header, HTTPException, Query, Request
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.database import get_db
from app.limiter import limiter
from app.models import (
    Idea,
    ImprovementIdea,
    PlanItem,
    PricingPlan,
    Test,
    TestAnswer,
    TestQuestion,
    TestResponse,
    TestResult,
)
from app.schemas.test import PublicSubmitIn, PublicSubmitOut, PublicTestOut, QuestionOut

router = APIRouter(prefix="/api/public/tests", tags=["public"])

CONSENT_TEXT = "Your answers are anonymous and used only to evaluate this offer. Contact details are optional and kept for 90 days."


def _get_test_and_side_or_404(token: str, db: Session) -> tuple[Test, str]:
    test = db.scalar(select(Test).where(Test.share_token == token))
    if test:
        return test, "buyer"
    test = db.scalar(select(Test).where(Test.seller_token == token))
    if test:
        return test, "seller"
    raise HTTPException(404, "Test form not found")


def _target_cfg(test: Test) -> dict:
    try:
        cfg = json.loads(test.target_json or "{}")
        return cfg if isinstance(cfg, dict) else {}
    except json.JSONDecodeError:
        return {}


def _is_closed(test: Test, db: Session) -> bool:
    if test.status != "open":
        return True
    if test.closes_at is not None:
        closes = test.closes_at
        if closes.tzinfo is None:
            closes = closes.replace(tzinfo=timezone.utc)
        if datetime.now(timezone.utc) > closes:
            return True
    target_n = getattr(test, "target_responses", None) or 30
    if target_n > 0:
        active_resps = db.scalars(
            select(TestResponse.id).where(
                TestResponse.test_id == test.id,
                TestResponse.is_spam == False,  # noqa: E712
                TestResponse.screened_out == False,  # noqa: E712
            )
        ).all()
        if len(active_resps) >= target_n:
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


def _offer_summary(idea: Idea | None, db: Session) -> tuple[str, str, Optional[float], Optional[str]]:
    if not idea:
        return "Business offer", "", None, None
    plan = db.scalars(
        select(PricingPlan).where(PricingPlan.idea_id == idea.id).order_by(PricingPlan.id.desc())
    ).first()
    offer_name = idea.title or "Business offer"
    billing = None
    price = None
    if plan:
        price = plan.final_price
        extras = plan.model_extras or {}
        offers = extras.get("offers") if isinstance(extras, dict) else None
        if isinstance(offers, list) and offers:
            first_paid = next((o for o in offers if (o.get("price") or 0) > 0), offers[0])
            offer_name = first_paid.get("name") or offer_name
            billing = first_paid.get("billing")
            if first_paid.get("price"):
                price = first_paid.get("price")
    elif idea.rough_price and idea.rough_price > 0:
        price = idea.rough_price

    items = db.scalars(select(PlanItem).where(PlanItem.idea_id == idea.id)).all()
    promise = ""
    if items:
        lib_ids = [it.library_idea_id for it in items if it.library_idea_id]
        lib_map = {}
        if lib_ids:
            for row in db.scalars(select(ImprovementIdea).where(ImprovementIdea.id.in_(lib_ids))).all():
                lib_map[row.id] = row.title
        titles = [it.custom_name or lib_map.get(it.library_idea_id) for it in items]
        titles = [t for t in titles if t]
        promise = ", ".join(titles[:2])
    if not promise:
        promise = (idea.problem or idea.idea_text or "")[:180]
    return offer_name, promise, price, billing


@router.get("/{token}", response_model=PublicTestOut)
@limiter.limit("60/minute")
def get_public_form(
    request: Request,
    token: str,
    side: Optional[str] = Query(default=None),
    db: Session = Depends(get_db),
):
    test, token_side = _get_test_and_side_or_404(token, db)
    idea = db.get(Idea, test.idea_id)
    cfg = _target_cfg(test)
    q_meta = cfg.get("question_meta") or {}
    q_rows = db.scalars(
        select(TestQuestion).where(TestQuestion.test_id == test.id).order_by(TestQuestion.position, TestQuestion.id)
    ).all()
    offer_name, offer_promise, offer_price, offer_billing = _offer_summary(idea, db)
    eff_side = side if side in {"buyer", "seller"} else token_side

    out_questions = []
    for q in q_rows:
        meta = q_meta.get(str(q.id)) or {}
        pos_json = json.loads(q.positive_options_json or "[]") if getattr(q, "positive_options_json", None) else []
        if not pos_json and meta.get("positive_option"):
            pos_json = [meta["positive_option"]]
        out_questions.append(
            QuestionOut(
                id=q.id,
                position=q.position,
                text=q.text,
                question_type=q.question_type,
                options=json.loads(q.options_json or "[]"),
                test_type=meta.get("test_type") or "survey",
                purpose=getattr(q, "purpose", None) or meta.get("purpose") or "survey",
                positive_option=pos_json[0] if pos_json else meta.get("positive_option"),
                positive_options=pos_json,
                required=bool(getattr(q, "required", True)),
                screen_out=bool(getattr(q, "screen_out", False)),
                allow_other=bool(getattr(q, "allow_other", False)),
                helper_text=getattr(q, "helper_text", None),
            )
        )

    return PublicTestOut(
        title=test.title,
        idea_title=idea.title if idea else "Business idea",
        pitch_summary=str(cfg.get("pitch_summary") or ""),
        offer_name=offer_name,
        offer_promise=offer_promise,
        offer_price=offer_price,
        offer_billing=offer_billing,
        contact_mode=str(cfg.get("contact_mode") or "either"),
        side=eff_side,
        language=getattr(test, "language", "English") or "English",
        booking_enabled="slot_booking" in (cfg.get("enabled_methods") or ["pain_price_survey", "waitlist_form", "slot_booking"]),
        booking_label=str(cfg.get("booking_label") or ""),
        test_types=list(cfg.get("test_types") or ["interviews", "survey", "waitlist", "price_test"]),
        closes_at=test.closes_at.date() if test.closes_at else None,
        is_closed=_is_closed(test, db),
        consent_text=CONSENT_TEXT,
        questions=out_questions,
    )


@router.post("/{token}", response_model=PublicSubmitOut)
@limiter.limit("10/minute")
def submit_public_form(
    request: Request,
    token: str,
    data: PublicSubmitIn,
    side: Optional[str] = Query(default=None),
    x_device_id: Optional[str] = Header(default=None),
    db: Session = Depends(get_db),
):
    if data.trap.strip():
        raise HTTPException(400, "Submission rejected.")
    if not data.consent:
        raise HTTPException(422, "Please tick the consent box before submitting.")

    test, token_side = _get_test_and_side_or_404(token, db)
    if _is_closed(test, db):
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

    # Resolve contact info (can arrive via top-level email/contact or a contact-type question)
    contact_val = (data.contact or data.email or "").strip() or None
    if not contact_val:
        for ans in data.answers:
            q = q_by_id.get(ans.question_id)
            if q and q.question_type == "contact" and ans.answer_text.strip():
                contact_val = ans.answer_text.strip()
                break

    if contact_val:
        norm_contact = contact_val.lower()
        existing_contacts = db.scalars(
            select(TestResponse).where(TestResponse.test_id == test.id)
        ).all()
        for er in existing_contacts:
            ec = (getattr(er, "contact", None) or er.email or "").strip().lower()
            if ec and ec == norm_contact:
                raise HTTPException(409, "This contact has already submitted feedback for this test.")

    cfg = _target_cfg(test)
    q_meta = cfg.get("question_meta") or {}

    # Screen-out check
    ans_map = {a.question_id: a.answer_text.strip() for a in data.answers}
    screened_out = False
    for q in q_rows:
        if getattr(q, "screen_out", False) and (getattr(q, "purpose", None) == "screening" or (q_meta.get(str(q.id)) or {}).get("purpose") == "screening"):
            val = ans_map.get(q.id, "").lower()
            if val == "no":
                screened_out = True
                break

    eff_source = (data.source or request.query_params.get("src") or "direct").strip().lower()[:40] or "direct"
    eff_side = side if side in {"buyer", "seller"} else token_side

    resp = TestResponse(
        test_id=test.id,
        device_hash=d_hash,
        consent=True,
        email=data.email or (contact_val if contact_val and "@" in contact_val else None),
        contact=contact_val,
        source=eff_source,
        side=eff_side,
        is_friend=bool(data.is_friend),
        screened_out=screened_out,
        duration_seconds=data.duration_seconds,
        is_spam=False,
    )
    db.add(resp)
    db.flush()

    if data.booking_requested:
        b_ids = list(cfg.get("booking_ids") or [])
        if resp.id not in b_ids:
            b_ids.append(resp.id)
        cfg["booking_ids"] = b_ids
        if data.booking_slot and not resp.contact:
            resp.contact = f"Slot: {data.booking_slot.strip()}"
        test.target_json = json.dumps(cfg)

    for ans in data.answers:
        if ans.question_id not in q_by_id:
            continue
        db.add(TestAnswer(
            response_id=resp.id,
            question_id=ans.question_id,
            answer_text=ans.answer_text.strip(),
        ))

    if screened_out:
        db.commit()
        db.refresh(resp)
        return PublicSubmitOut(
            submitted=True,
            screened_out=True,
            message="Thanks for letting us know! We are looking for people facing this exact problem right now.",
            submitted_at=resp.submitted_at,
        )

    def _matches_positive(q: TestQuestion, answer_text: str) -> bool:
        ans = (answer_text or "").strip().lower()
        if not ans:
            return False
        pos_json = json.loads(q.positive_options_json or "[]") if getattr(q, "positive_options_json", None) else []
        if pos_json:
            pos_lower = {str(p).strip().lower() for p in pos_json}
            parts = [p.strip().lower() for p in ans.split(",")] if q.question_type == "multiple_choice" else [ans]
            return any(p in pos_lower for p in parts)
        pos = (q_meta.get(str(q.id)) or {}).get("positive_option")
        if pos:
            return ans == str(pos).strip().lower()
        if q.question_type == "yes_or_no":
            return ans == "yes"
        if q.question_type == "rating_1_5":
            return ans in {"4", "5"}
        if q.question_type in {"choice", "single_choice"}:
            opts = json.loads(q.options_json or "[]")
            if opts:
                return ans == str(opts[0]).strip().lower()
        return False

    def _primary_q(t_type: str, purposes: set[str]) -> TestQuestion | None:
        return next(
            (
                q for q in q_rows
                if (
                    (q_meta.get(str(q.id)) or {}).get("test_type") == t_type
                    or getattr(q, "purpose", None) in purposes
                )
                and q.question_type in {"yes_or_no", "choice", "single_choice", "multiple_choice", "rating_1_5"}
            ),
            None,
        )

    survey_q = _primary_q("survey", {"pain"}) or next((q for q in q_rows if q.question_type == "yes_or_no"), None)
    interview_q = _primary_q("interviews", {"screening", "current_solution"})
    price_q = _primary_q("price_test", {"price"})
    waitlist_q = _primary_q("waitlist", {"commitment"})

    said_yes_survey = False
    said_yes_interview = False
    answered_interview = False
    said_yes_waitlist = False
    answered_price = False

    for ans in data.answers:
        if ans.question_id not in q_by_id:
            continue
        txt = ans.answer_text.strip()
        if survey_q and ans.question_id == survey_q.id and _matches_positive(survey_q, txt):
            said_yes_survey = True
        if interview_q and ans.question_id == interview_q.id and txt:
            answered_interview = True
            if _matches_positive(interview_q, txt):
                said_yes_interview = True
        if waitlist_q and ans.question_id == waitlist_q.id and _matches_positive(waitlist_q, txt):
            said_yes_waitlist = True
        if price_q and ans.question_id == price_q.id and txt:
            answered_price = True

    db.flush()

    # Automatically update counted totals across active non-screened responses
    survey_row = db.scalar(
        select(TestResult).where(TestResult.idea_id == test.idea_id, TestResult.test_type == "survey")
    )
    if not survey_row:
        survey_row = TestResult(idea_id=test.idea_id, test_type="survey", sample_size=0, positive_count=0)
        db.add(survey_row)
    survey_row.sample_size += 1
    if said_yes_survey:
        survey_row.positive_count += 1

    if answered_interview:
        iv_row = db.scalar(
            select(TestResult).where(TestResult.idea_id == test.idea_id, TestResult.test_type == "interviews")
        )
        if not iv_row:
            iv_row = TestResult(idea_id=test.idea_id, test_type="interviews", sample_size=0, positive_count=0)
            db.add(iv_row)
        iv_row.sample_size += 1
        if said_yes_interview:
            iv_row.positive_count += 1

    if contact_val or said_yes_waitlist:
        wait_row = db.scalar(
            select(TestResult).where(TestResult.idea_id == test.idea_id, TestResult.test_type == "waitlist")
        )
        if not wait_row:
            wait_row = TestResult(idea_id=test.idea_id, test_type="waitlist", sample_size=20, positive_count=0)
            db.add(wait_row)
        wait_row.positive_count += 1

    if answered_price and price_q:
        price_answers = [
            a for a in db.scalars(
                select(TestAnswer)
                .join(TestResponse, TestAnswer.response_id == TestResponse.id)
                .where(
                    TestAnswer.question_id == price_q.id,
                    TestResponse.is_spam == False,  # noqa: E712
                    TestResponse.screened_out == False,  # noqa: E712
                )
            ).all()
            if (a.answer_text or "").strip()
        ]
        if price_answers:
            accepted = sum(1 for a in price_answers if _matches_positive(price_q, a.answer_text))
            pct = int(round((accepted * 100.0) / len(price_answers)))
            pt_row = db.scalar(
                select(TestResult).where(TestResult.idea_id == test.idea_id, TestResult.test_type == "price_test")
            )
            if not pt_row:
                pt_row = TestResult(idea_id=test.idea_id, test_type="price_test", sample_size=100, positive_count=pct)
                db.add(pt_row)
            else:
                pt_row.sample_size = 100
                pt_row.positive_count = pct

    db.commit()
    db.refresh(resp)
    return PublicSubmitOut(
        submitted=True,
        screened_out=False,
        message="Thank you! Your answers have been recorded.",
        submitted_at=resp.submitted_at,
    )

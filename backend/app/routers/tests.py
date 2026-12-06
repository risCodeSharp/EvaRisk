import csv
import io
import json
import secrets
from datetime import datetime, timezone
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import Response
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.database import get_db
from app.deps import current_user
from app.models import (
    Assessment,
    AssessmentDimension,
    Competitor,
    Idea,
    ImprovementIdea,
    PlanItem,
    PricingPlan,
    RealityFlag,
    Test,
    TestAnswer,
    TestQuestion,
    TestResponse,
    TestResult,
    User,
)
from app.routers.ideas import own_idea
from app.schemas.test import (
    AiQuestionsIn,
    AiQuestionsOut,
    AiRegenerateQuestionIn,
    AiRegenerateQuestionOut,
    AiSummarizeOut,
    ArchivedVersionOut,
    OptionCountOut,
    PublicDerivedCountsOut,
    QuestionIn,
    QuestionOut,
    QuestionStatOut,
    ResponseAnswerOut,
    ResponseItemOut,
    TestSaveIn,
    TestsStateOut,
)
from app.services.evidence import (
    EvidenceInput,
    cluster_open_text_responses,
    compute_bayesian_proof,
    evaluate_evidence,
)
from app.services.gemini_ranges import (
    build_starter_questions_for_idea,
    regenerate_single_question,
    suggest_test_questions,
    summarize_open_answers,
)

router = APIRouter(prefix="/api/ideas", tags=["tests"])

# Legacy 3-question preset preserved for API callers that omit questions
DEFAULT_QUESTIONS = [
    QuestionIn(
        position=1,
        text="Would you pay for this offer?",
        question_type="yes_or_no",
        options=["Yes", "No"],
        test_type="survey",
        purpose="pain",
        positive_option="Yes",
        positive_options=["Yes"],
    ),
    QuestionIn(
        position=2,
        text="How often would you buy or use it?",
        question_type="choice",
        options=["Every week", "Every month", "Once in a while", "Not interested"],
        test_type="survey",
        purpose="current_solution",
        positive_option="Every week",
        positive_options=["Every week"],
    ),
    QuestionIn(
        position=3,
        text="What is the main thing you would want improved?",
        question_type="short_text",
        options=[],
        test_type="interviews",
        purpose="extra",
        positive_option=None,
        positive_options=[],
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


def _idea_offer_context(idea: Idea, db: Session) -> dict:
    plan = db.scalars(
        select(PricingPlan).where(PricingPlan.idea_id == idea.id).order_by(PricingPlan.id.desc())
    ).first()
    offer_name = idea.title or "Your offer"
    billing = None
    price = None
    pricing_model = None
    has_pricing_plan = plan is not None
    if plan:
        pricing_model = plan.pricing_model
        if plan.final_price is not None:
            price = plan.final_price
        extras = plan.model_extras or {}
        offers = extras.get("offers") if isinstance(extras, dict) else None
        if isinstance(offers, list) and offers:
            first_paid = next((o for o in offers if (o.get("price") or 0) > 0), offers[0])
            offer_name = first_paid.get("name") or offer_name
            billing = first_paid.get("billing")
            if first_paid.get("price"):
                price = first_paid.get("price")
    else:
        latest_a = db.scalars(
            select(Assessment).where(Assessment.idea_id == idea.id).order_by(Assessment.id.desc())
        ).first()
        if latest_a and latest_a.price and latest_a.price > 0:
            price = latest_a.price
        elif idea.rough_price and idea.rough_price > 0:
            price = idea.rough_price

    return {
        "price": price,
        "offer_name": offer_name,
        "billing": billing,
        "pricing_model": pricing_model,
        "has_pricing_plan": has_pricing_plan,
    }


def _standout_titles(idea_id: int, db: Session) -> list[str]:
    items = db.scalars(select(PlanItem).where(PlanItem.idea_id == idea_id)).all()
    if not items:
        return []
    lib_ids = [it.library_idea_id for it in items if it.library_idea_id]
    lib_map = {}
    if lib_ids:
        for row in db.scalars(select(ImprovementIdea).where(ImprovementIdea.id.in_(lib_ids))).all():
            lib_map[row.id] = row.title
    titles = []
    for it in items:
        t = it.custom_name or lib_map.get(it.library_idea_id)
        if t:
            titles.append(t)
    return titles


def _competitors_summary(idea_id: int, db: Session) -> list[dict]:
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
        out.append({"name": r.name or "Competitor", "price": r.price, "features": feats, "notes": r.notes or ""})
    return out


def _positive_list_for_q(q: TestQuestion, meta: dict) -> list[str]:
    pos_json = json.loads(q.positive_options_json or "[]") if q.positive_options_json else []
    if pos_json:
        return [str(x).strip() for x in pos_json if str(x).strip()]
    pos_single = meta.get("positive_option")
    if pos_single:
        return [str(pos_single).strip()]
    if q.question_type == "yes_or_no":
        return ["Yes"]
    if q.question_type == "rating_1_5":
        return ["4", "5"]
    if q.question_type in {"choice", "single_choice"}:
        opts = json.loads(q.options_json or "[]")
        return [str(opts[0]).strip()] if opts else []
    return []


def _is_positive_answer(q: TestQuestion, answer_text: str, pos_list: list[str]) -> bool:
    ans = (answer_text or "").strip().lower()
    if not ans:
        return False
    # For multiple choice (comma separated), check if any positive option is selected
    parts = [p.strip().lower() for p in ans.split(",") if p.strip()] if q.question_type == "multiple_choice" else [ans]
    if pos_list:
        pos_lower = {p.strip().lower() for p in pos_list}
        return any(part in pos_lower for part in parts)
    if q.question_type == "yes_or_no":
        return ans == "yes"
    if q.question_type == "rating_1_5":
        return ans in {"4", "5"}
    return False


def _purpose_to_test_type(purpose: str, fallback: str = "survey") -> str:
    return {
        "screening": "interviews",
        "current_solution": "interviews",
        "pain": "survey",
        "price": "price_test",
        "commitment": "waitlist",
        "extra": fallback,
    }.get(purpose, fallback)


def _compute_analytics(
    test: Test,
    questions: list[TestQuestion],
    target_cfg: dict,
    db: Session,
    *,
    source_filter: str = "all",
    exclude_friends: bool = False,
):
    all_responses = db.scalars(
        select(TestResponse).where(TestResponse.test_id == test.id).order_by(TestResponse.id.desc())
    ).all()
    q_meta = target_cfg.get("question_meta") or {}

    total_raw = len(all_responses)
    spam_count = sum(1 for r in all_responses if getattr(r, "is_spam", False))
    screened_out_count = sum(1 for r in all_responses if not getattr(r, "is_spam", False) and getattr(r, "screened_out", False))
    friends_count = sum(
        1 for r in all_responses
        if not getattr(r, "is_spam", False) and not getattr(r, "screened_out", False) and getattr(r, "is_friend", False)
    )

    sources_breakdown: dict[str, int] = {}
    for r in all_responses:
        if getattr(r, "is_spam", False):
            continue
        src = (getattr(r, "source", None) or "direct").strip().lower()
        sources_breakdown[src] = sources_breakdown.get(src, 0) + 1

    # Responses counted for scoring / charts (apply source & friend filters + exclude spam & screened_out)
    filtered = []
    for r in all_responses:
        if getattr(r, "is_spam", False) or getattr(r, "screened_out", False):
            continue
        if exclude_friends and getattr(r, "is_friend", False):
            continue
        if source_filter and source_filter != "all":
            if (getattr(r, "source", None) or "direct").strip().lower() != source_filter.lower():
                continue
        filtered.append(r)

    all_resp_ids = [r.id for r in all_responses]
    all_answers = (
        db.scalars(select(TestAnswer).where(TestAnswer.response_id.in_(all_resp_ids))).all()
        if all_resp_ids
        else []
    )
    answers_by_rid: dict[int, list[TestAnswer]] = {}
    for a in all_answers:
        answers_by_rid.setdefault(a.response_id, []).append(a)

    filtered_ids = {r.id for r in filtered}
    answers_by_qid: dict[int, list[TestAnswer]] = {}
    for a in all_answers:
        if a.response_id in filtered_ids:
            answers_by_qid.setdefault(a.question_id, []).append(a)

    question_stats: list[QuestionStatOut] = []
    for q in questions:
        meta = q_meta.get(str(q.id)) or {}
        purpose = (getattr(q, "purpose", None) or meta.get("purpose") or "survey").strip()
        t_type = meta.get("test_type") or _purpose_to_test_type(purpose)
        pos_list = _positive_list_for_q(q, meta)

        q_ans = [a for a in answers_by_qid.get(q.id, []) if (a.answer_text or "").strip()]
        resp_count = len(q_ans)
        pos_count = sum(1 for a in q_ans if _is_positive_answer(q, a.answer_text, pos_list))
        pos_pct = int(round((pos_count * 100.0) / resp_count)) if resp_count > 0 else 0

        opts = json.loads(q.options_json or "[]")
        if q.question_type == "yes_or_no" and not opts:
            opts = ["Yes", "No"]
        elif q.question_type == "rating_1_5" and not opts:
            opts = ["1", "2", "3", "4", "5"]

        rating_avg = None
        if q.question_type == "rating_1_5" and q_ans:
            nums = []
            for a in q_ans:
                try:
                    n = int(float(a.answer_text.strip()))
                    if 1 <= n <= 5:
                        nums.append(n)
                except ValueError:
                    pass
            if nums:
                rating_avg = round(sum(nums) / len(nums), 2)

        option_counts: list[OptionCountOut] = []
        if q.question_type in {"yes_or_no", "choice", "single_choice", "multiple_choice", "rating_1_5"} and opts:
            lower_counts: dict[str, int] = {}
            for a in q_ans:
                vals = (
                    [v.strip().lower() for v in a.answer_text.split(",") if v.strip()]
                    if q.question_type == "multiple_choice"
                    else [a.answer_text.strip().lower()]
                )
                for v in vals:
                    lower_counts[v] = lower_counts.get(v, 0) + 1
            for opt in opts:
                c = lower_counts.get(str(opt).strip().lower(), 0)
                pct = int(round((c * 100.0) / resp_count)) if resp_count > 0 else 0
                option_counts.append(OptionCountOut(option=str(opt), count=c, percent=pct))

        text_answers: list[str] = []
        if q.question_type in {"short_text", "number_price", "contact"}:
            text_answers = [a.answer_text.strip() for a in q_ans[-15:]][::-1]

        question_stats.append(
            QuestionStatOut(
                question_id=q.id,
                position=q.position,
                text=q.text,
                test_type=t_type,
                purpose=purpose,
                question_type=q.question_type,
                response_count=resp_count,
                positive_count=pos_count,
                positive_percent=pos_pct,
                rating_average=rating_avg,
                option_counts=option_counts,
                text_answers=text_answers,
            )
        )

    # Response Inspector rows (all non-deleted responses so owner can inspect/flag spam)
    q_text_map = {q.id: q.text for q in questions}
    response_items = [
        ResponseItemOut(
            id=r.id,
            submitted_at=r.submitted_at,
            source=getattr(r, "source", None) or "direct",
            side=getattr(r, "side", None) or "buyer",
            is_friend=bool(getattr(r, "is_friend", False)),
            screened_out=bool(getattr(r, "screened_out", False)),
            is_spam=bool(getattr(r, "is_spam", False)),
            duration_seconds=getattr(r, "duration_seconds", None),
            contact=getattr(r, "contact", None),
            email=r.email,
            answers=[
                ResponseAnswerOut(
                    question_id=a.question_id,
                    question_text=q_text_map.get(a.question_id, f"Q{a.question_id}"),
                    answer_text=a.answer_text,
                )
                for a in answers_by_rid.get(r.id, [])
            ],
        )
        for r in all_responses[:100]
    ]

    valid_count = len(filtered)
    yes_q = next((q for q in questions if q.question_type == "yes_or_no"), None)
    would_pay = (
        sum(1 for a in answers_by_qid.get(yes_q.id, []) if a.answer_text.strip().lower() == "yes")
        if yes_q and valid_count > 0
        else 0
    )
    waitlist_signups = sum(
        1 for r in filtered
        if (r.email and r.email.strip()) or (getattr(r, "contact", None) and r.contact.strip())
    )

    iv_stat = next(
        (s for s in question_stats if (s.test_type == "interviews" or s.purpose in {"screening", "current_solution"}) and s.question_type not in {"short_text", "contact"} and s.response_count > 0),
        None,
    )
    sv_stat = next(
        (s for s in question_stats if (s.test_type == "survey" or s.purpose == "pain") and s.question_type not in {"short_text", "contact"} and s.response_count > 0),
        None,
    )
    pt_stat = next(
        (s for s in question_stats if (s.test_type == "price_test" or s.purpose == "price") and s.question_type not in {"short_text", "contact"} and s.response_count > 0),
        None,
    )

    derived = PublicDerivedCountsOut(
        interviews_people=iv_stat.response_count if iv_stat else 0,
        interviews_yes=iv_stat.positive_count if iv_stat else 0,
        survey_answers=sv_stat.response_count if sv_stat else valid_count,
        survey_would_pay=sv_stat.positive_count if sv_stat else would_pay,
        waitlist_signups=waitlist_signups,
        price_test_responses=pt_stat.response_count if pt_stat else 0,
        price_test_accepted_percent=(
            round((pt_stat.positive_count * 100.0) / pt_stat.response_count, 1)
            if pt_stat and pt_stat.response_count > 0
            else None
        ),
    )

    pos_rates = [s.positive_percent for s in question_stats if s.response_count > 0 and s.question_type not in {"short_text", "contact"}]
    positive_rate_pct = int(round(sum(pos_rates) / len(pos_rates))) if pos_rates else None
    would_pay_pct = (
        int(round((derived.survey_would_pay * 100.0) / derived.survey_answers))
        if derived.survey_answers > 0
        else None
    )
    signup_pct = int(round((waitlist_signups * 100.0) / valid_count)) if valid_count > 0 else None

    booking_ids = set(target_cfg.get("booking_ids") or [])
    slot_bookings_count = sum(1 for r in filtered if r.id in booking_ids)

    return {
        "total_raw": total_raw,
        "valid_count": valid_count,
        "screened_out_count": screened_out_count,
        "friends_count": friends_count,
        "spam_count": spam_count,
        "would_pay": would_pay,
        "waitlist_emails": waitlist_signups,
        "slot_bookings_count": slot_bookings_count,
        "positive_rate_pct": positive_rate_pct,
        "would_pay_pct": would_pay_pct,
        "signup_pct": signup_pct,
        "sources_breakdown": sources_breakdown,
        "question_stats": question_stats,
        "response_items": response_items,
        "derived": derived,
    }


def _recalculate_public_results(test: Test, db: Session) -> None:
    """Recompute counted survey / interviews / waitlist / price_test TestResult rows from active non-spam responses."""
    questions = db.scalars(
        select(TestQuestion).where(TestQuestion.test_id == test.id).order_by(TestQuestion.position, TestQuestion.id)
    ).all()
    try:
        cfg = json.loads(test.target_json or "{}")
    except json.JSONDecodeError:
        cfg = {}
    stats = _compute_analytics(test, questions, cfg, db)
    d: PublicDerivedCountsOut = stats["derived"]

    sv_row = db.scalar(select(TestResult).where(TestResult.idea_id == test.idea_id, TestResult.test_type == "survey"))
    if sv_row:
        sv_row.sample_size = d.survey_answers
        sv_row.positive_count = d.survey_would_pay

    wl_row = db.scalar(select(TestResult).where(TestResult.idea_id == test.idea_id, TestResult.test_type == "waitlist"))
    if wl_row:
        wl_row.positive_count = d.waitlist_signups

    iv_row = db.scalar(select(TestResult).where(TestResult.idea_id == test.idea_id, TestResult.test_type == "interviews"))
    if iv_row and d.interviews_people > 0:
        iv_row.sample_size = d.interviews_people
        iv_row.positive_count = d.interviews_yes

    pt_row = db.scalar(select(TestResult).where(TestResult.idea_id == test.idea_id, TestResult.test_type == "price_test"))
    if pt_row and d.price_test_accepted_percent is not None:
        pt_row.positive_count = int(round(d.price_test_accepted_percent))


def _build_state(
    idea: Idea,
    db: Session,
    *,
    source_filter: str = "all",
    exclude_friends: bool = False,
) -> TestsStateOut:
    tests_desc = db.scalars(
        select(Test).where(Test.idea_id == idea.id).order_by(Test.id.desc())
    ).all()
    test = tests_desc[0] if tests_desc else None
    archived = tests_desc[1:] if len(tests_desc) > 1 else []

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

    if test:
        a = _compute_analytics(
            test,
            questions_rows,
            target_cfg,
            db,
            source_filter=source_filter,
            exclude_friends=exclude_friends,
        )
    else:
        a = {
            "total_raw": 0,
            "valid_count": 0,
            "screened_out_count": 0,
            "friends_count": 0,
            "spam_count": 0,
            "would_pay": 0,
            "waitlist_emails": 0,
            "slot_bookings_count": 0,
            "positive_rate_pct": None,
            "would_pay_pct": None,
            "signup_pct": None,
            "sources_breakdown": {},
            "question_stats": [],
            "response_items": [],
            "derived": PublicDerivedCountsOut(),
        }

    result_rows = {
        r.test_type: r
        for r in db.scalars(select(TestResult).where(TestResult.idea_id == idea.id)).all()
    }

    selected_types = target_cfg.get("test_types", ["interviews", "survey", "waitlist", "price_test"])
    waitlist_target = target_cfg.get("waitlist_target", 20)
    pitch_summary = str(target_cfg.get("pitch_summary") or "")
    contact_mode = str(target_cfg.get("contact_mode") or "either")
    learning_focus = str(target_cfg.get("learning_focus") or "")
    offline_surprise = target_cfg.get("offline_surprise")
    enabled_methods = target_cfg.get(
        "enabled_methods",
        ["pain_price_survey", "waitlist_form", "slot_booking", "interview_calls", "trial_delivery", "paid_pilot"],
    )
    booking_label = str(target_cfg.get("booking_label") or "")
    offline_logs = target_cfg.get("offline_logs") or {}
    skipped = bool(target_cfg.get("skipped", False))
    saved_proof = bool(target_cfg.get("saved_proof", False))
    q_meta = target_cfg.get("question_meta") or {}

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

    questions_out = []
    for q in questions_rows:
        meta = q_meta.get(str(q.id)) or {}
        purpose = getattr(q, "purpose", None) or meta.get("purpose") or "survey"
        pos_list = _positive_list_for_q(q, meta)
        questions_out.append(
            QuestionOut(
                id=q.id,
                position=q.position,
                text=q.text,
                question_type=q.question_type,
                options=json.loads(q.options_json or "[]"),
                test_type=meta.get("test_type") or _purpose_to_test_type(purpose),
                purpose=purpose,
                positive_option=pos_list[0] if pos_list else None,
                positive_options=pos_list,
                required=bool(getattr(q, "required", True)),
                screen_out=bool(getattr(q, "screen_out", False)),
                allow_other=bool(getattr(q, "allow_other", False)),
                helper_text=getattr(q, "helper_text", None),
            )
        )

    offer_ctx = _idea_offer_context(idea, db)
    standouts = _standout_titles(idea.id, db)
    offer_promise = ", ".join(standouts[:2]) if standouts else (idea.problem or idea.idea_text or "")

    # Lifecycle determination across all 5 states
    now_utc = datetime.now(timezone.utc)
    closes_passed = False
    if test and test.closes_at is not None:
        c = test.closes_at if test.closes_at.tzinfo else test.closes_at.replace(tzinfo=timezone.utc)
        closes_passed = now_utc > c
    target_n = (test.target_responses if test and test.target_responses else 30)
    target_reached = bool(test and test.status == "open" and a["valid_count"] >= target_n)

    if not test:
        lifecycle = "saved" if (saved_proof or skipped) else "draft"
    elif saved_proof:
        lifecycle = "saved"
    elif test.status == "closed" or closes_passed or target_reached:
        lifecycle = "closed"
    elif test.status == "draft":
        lifecycle = "draft"
    elif a["total_raw"] > 0:
        lifecycle = "collecting"
    else:
        lifecycle = "published"

    days_published = 0
    if test and test.created_at and test.status != "draft":
        c_at = test.created_at if test.created_at.tzinfo else test.created_at.replace(tzinfo=timezone.utc)
        days_published = max(0, (now_utc - c_at).days)

    pub_price = target_cfg.get("price_snapshot")
    curr_price = offer_ctx.get("price")
    price_changed = bool(
        test and test.status == "open" and pub_price is not None and curr_price is not None
        and abs(float(pub_price) - float(curr_price)) >= 1.0
    )

    archived_out = []
    for old in archived:
        cnt = db.scalars(select(TestResponse.id).where(TestResponse.test_id == old.id)).all()
        archived_out.append(
            ArchivedVersionOut(
                id=old.id,
                version=getattr(old, "version", 1) or 1,
                title=old.title,
                status=old.status,
                responses_count=len(cnt),
                created_at=old.created_at,
            )
        )

    # Compute Bayesian posterior conversion signal & open-text theme clusters
    bayes_tot = survey_answers if (survey_answers and survey_answers > 0) else (interviews_people or 0)
    bayes_pos = survey_would_pay if (survey_answers and survey_answers > 0) else (interviews_yes or 0)
    if bayes_tot == 0 and a["valid_count"] > 0:
        bayes_tot = a["valid_count"]
        bayes_pos = a["would_pay"]
    bayes_out = compute_bayesian_proof(
        bayes_pos,
        bayes_tot,
        friend_positive=min(a.get("friends_count", 0), bayes_pos),
        friend_total=min(a.get("friends_count", 0), bayes_tot),
    )
    open_answers_pool: list[str] = []
    for qs_item in a["question_stats"]:
        if getattr(qs_item, "question_type", "") == "short_text":
            open_answers_pool.extend(getattr(qs_item, "text_answers", []) or [])
    text_clusters = cluster_open_text_responses(open_answers_pool)

    return TestsStateOut(
        test_id=test.id if test else None,
        version=(getattr(test, "version", 1) or 1) if test else 1,
        lifecycle_state=lifecycle,
        status=test.status if test else "draft",
        skipped=skipped,
        has_test=test is not None,
        share_token=test.share_token if test else None,
        seller_token=getattr(test, "seller_token", None) if test else None,
        title=test.title if test else f"Quick feedback on {idea.title}",
        pitch_summary=pitch_summary,
        language=(getattr(test, "language", None) or "English") if test else "English",
        target_responses=target_n,
        contact_mode=contact_mode,
        learning_focus=learning_focus,
        closes_at=test.closes_at.date() if (test and test.closes_at) else None,
        created_at=test.created_at if test else None,
        days_since_published=days_published,
        test_types=selected_types,
        questions=questions_out,
        public_responses_count=a["total_raw"],
        valid_responses_count=a["valid_count"],
        screened_out_count=a["screened_out_count"],
        friends_count=a["friends_count"],
        spam_count=a["spam_count"],
        positive_rate_percent=a["positive_rate_pct"],
        would_pay_rate_percent=a["would_pay_pct"],
        signup_rate_percent=a["signup_pct"],
        public_would_pay_count=a["would_pay"],
        public_waitlist_count=a["waitlist_emails"],
        slot_bookings_count=a.get("slot_bookings_count", 0),
        enabled_methods=enabled_methods,
        booking_label=booking_label,
        offline_logs=offline_logs,
        idea_title=idea.title or "Untitled idea",
        who_for=idea.who_for or "",
        offer_name=offer_ctx.get("offer_name") or (idea.title or "Your offer"),
        offer_promise=offer_promise[:200],
        offer_price=curr_price,
        offer_billing=offer_ctx.get("billing"),
        pricing_model=offer_ctx.get("pricing_model"),
        has_pricing_plan=bool(offer_ctx.get("has_pricing_plan")),
        price_changed_since_publish=price_changed,
        sources_breakdown=a["sources_breakdown"],
        question_stats=a["question_stats"],
        responses=a["response_items"],
        archived_versions=archived_out,
        public_derived=a["derived"],
        interviews_people=interviews_people,
        interviews_yes=interviews_yes,
        survey_answers=survey_answers,
        survey_would_pay=survey_would_pay,
        waitlist_signups=waitlist_signups,
        waitlist_target=waitlist_target,
        price_test_accepted_percent=price_pct,
        offline_surprise=offline_surprise,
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
        bayesian_proof=bayes_out,
        text_clusters=text_clusters,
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
    source: str = Query(default="all"),
    exclude_friends: bool = Query(default=False),
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
):
    idea = own_idea(idea_id, user, db)
    return _build_state(idea, db, source_filter=source, exclude_friends=exclude_friends)


@router.post("/{idea_id}/tests/ai-questions", response_model=AiQuestionsOut)
def ai_test_questions(
    idea_id: int,
    data: AiQuestionsIn | None = None,
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
):
    idea = own_idea(idea_id, user, db)
    test_types = list(data.test_types) if data and data.test_types else [
        "interviews", "survey", "waitlist", "price_test"
    ]
    res = suggest_test_questions(
        idea,
        test_types=test_types,
        pricing_context=_idea_offer_context(idea, db),
        standout_titles=_standout_titles(idea.id, db),
        competitors=_competitors_summary(idea.id, db),
        language=(data.language if data else "English"),
        learning_focus=(data.learning_focus if data else None),
        mode=(data.mode if data else "full"),
        existing_questions=(data.existing_questions if data else None),
    )
    return AiQuestionsOut(
        available=res["available"],
        message=res["message"],
        suggested_title=res.get("suggested_title") or "",
        pitch_summary=res.get("pitch_summary") or "",
        questions=res.get("questions") or [],
    )


@router.post("/{idea_id}/tests/ai-regenerate-question", response_model=AiRegenerateQuestionOut)
def ai_regenerate_one_question(
    idea_id: int,
    data: AiRegenerateQuestionIn,
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
):
    idea = own_idea(idea_id, user, db)
    res = regenerate_single_question(
        idea,
        text=data.text,
        question_type=data.question_type,
        purpose=data.purpose,
        options=data.options,
        instruction=data.instruction,
        language=data.language,
        pricing_context=_idea_offer_context(idea, db),
    )
    return AiRegenerateQuestionOut(**res)


@router.post("/{idea_id}/tests/ai-summarize", response_model=AiSummarizeOut)
def ai_summarize_responses(
    idea_id: int,
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
):
    idea = own_idea(idea_id, user, db)
    test = db.scalars(select(Test).where(Test.idea_id == idea.id).order_by(Test.id.desc())).first()
    if not test:
        return AiSummarizeOut(available=True, message="No test created yet.", total_answers=0, themes=[])
    qs = db.scalars(select(TestQuestion).where(TestQuestion.test_id == test.id)).all()
    open_qids = [q.id for q in qs if q.question_type in {"short_text"}]
    if not open_qids:
        return AiSummarizeOut(available=True, message="No open-ended text questions on this test.", total_answers=0, themes=[])
    valid_rids = db.scalars(
        select(TestResponse.id).where(
            TestResponse.test_id == test.id,
            TestResponse.is_spam == False,  # noqa: E712
            TestResponse.screened_out == False,  # noqa: E712
        )
    ).all()
    if not valid_rids:
        return AiSummarizeOut(available=True, message="No open answers collected yet.", total_answers=0, themes=[])
    rows = db.scalars(
        select(TestAnswer).where(
            TestAnswer.question_id.in_(open_qids),
            TestAnswer.response_id.in_(valid_rids),
        )
    ).all()
    texts = [r.answer_text for r in rows if (r.answer_text or "").strip()]
    res = summarize_open_answers(idea, texts)
    if not res.get("available") or not res.get("themes"):
        clusters = cluster_open_text_responses(texts)
        if clusters:
            return AiSummarizeOut(
                available=True,
                message=f"Clustered {len(texts)} open answers into {len(clusters)} customer themes.",
                total_answers=len(texts),
                themes=clusters,
            )
    return AiSummarizeOut(**res)


@router.post("/{idea_id}/tests", response_model=TestsStateOut)
def save_test_and_results(
    idea_id: int,
    data: TestSaveIn,
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
):
    idea = own_idea(idea_id, user, db)
    offer_ctx = _idea_offer_context(idea, db)

    test = db.scalars(
        select(Test).where(Test.idea_id == idea.id).order_by(Test.id.desc())
    ).first()
    closes_dt = (
        datetime(data.closes_at.year, data.closes_at.month, data.closes_at.day, 23, 59, 59, tzinfo=timezone.utc)
        if data.closes_at
        else None
    )

    prev_cfg = {}
    if test and test.target_json:
        try:
            prev_cfg = json.loads(test.target_json)
        except json.JSONDecodeError:
            prev_cfg = {}

    is_marketplace = offer_ctx.get("pricing_model") == "commission"
    new_status = "draft" if data.action == "draft" else (test.status if (test and data.action == "save_proof") else "open")
    if data.action in {"publish", None}:
        new_status = "open"

    target_dict: dict = {
        "test_types": list(data.test_types),
        "waitlist_target": data.waitlist_target or 20,
        "pitch_summary": (data.pitch_summary if data.pitch_summary is not None else prev_cfg.get("pitch_summary", "")).strip(),
        "contact_mode": data.contact_mode or prev_cfg.get("contact_mode", "either"),
        "learning_focus": (data.learning_focus if data.learning_focus is not None else prev_cfg.get("learning_focus", "")).strip(),
        "offline_surprise": data.offline_surprise if data.offline_surprise is not None else prev_cfg.get("offline_surprise"),
        "enabled_methods": list(data.enabled_methods or prev_cfg.get("enabled_methods") or []),
        "booking_label": (data.booking_label if data.booking_label is not None else prev_cfg.get("booking_label", "")).strip(),
        "offline_logs": data.offline_logs if data.offline_logs is not None else (prev_cfg.get("offline_logs") or {}),
        "booking_ids": list(prev_cfg.get("booking_ids") or []),
        "skipped": False,
        "saved_proof": True if data.action == "save_proof" else bool(prev_cfg.get("saved_proof", False)),
        "price_snapshot": offer_ctx.get("price") if new_status == "open" else prev_cfg.get("price_snapshot"),
        "question_meta": {},
    }
    target_payload = json.dumps(target_dict)

    if data.action == "new_version" and test:
        test.status = "closed"
        new_ver = (getattr(test, "version", 1) or 1) + 1
        test = Test(
            idea_id=idea.id,
            version=new_ver,
            type=",".join(data.test_types) or "survey",
            title=data.title[:200],
            share_token=secrets.token_urlsafe(12),
            seller_token=secrets.token_urlsafe(12) if is_marketplace else None,
            language=data.language or "English",
            target_responses=data.target_responses or 30,
            status="draft",
            closes_at=closes_dt,
            target_json=target_payload,
        )
        db.add(test)
        db.flush()
    elif not test:
        test = Test(
            idea_id=idea.id,
            version=1,
            type=",".join(data.test_types) or "survey",
            title=data.title[:200],
            share_token=secrets.token_urlsafe(12),
            seller_token=secrets.token_urlsafe(12) if is_marketplace else None,
            language=data.language or "English",
            target_responses=data.target_responses or 30,
            status=new_status,
            closes_at=closes_dt,
            target_json=target_payload,
        )
        db.add(test)
        db.flush()
    else:
        test.type = ",".join(data.test_types) or "survey"
        test.title = data.title[:200]
        test.language = data.language or "English"
        test.target_responses = data.target_responses or 30
        if new_status != "closed" or data.action in {"publish", "draft"}:
            test.status = new_status
        if is_marketplace and not getattr(test, "seller_token", None):
            test.seller_token = secrets.token_urlsafe(12)
        test.closes_at = closes_dt
        test.target_json = target_payload

    questions_in = data.questions if data.questions else DEFAULT_QUESTIONS
    existing_qs = db.scalars(
        select(TestQuestion).where(TestQuestion.test_id == test.id).order_by(TestQuestion.position, TestQuestion.id)
    ).all()
    has_responses = db.scalar(select(TestResponse.id).where(TestResponse.test_id == test.id).limit(1)) is not None

    def _fill_row(row: TestQuestion, q: QuestionIn, pos: int):
        pos_list = list(q.positive_options or ([q.positive_option] if q.positive_option else []))
        row.position = pos
        row.text = q.text
        row.question_type = q.question_type
        row.options_json = json.dumps(q.options)
        row.required = bool(q.required)
        row.purpose = q.purpose or "survey"
        row.positive_options_json = json.dumps(pos_list)
        row.screen_out = bool(q.screen_out)
        row.allow_other = bool(q.allow_other)
        row.helper_text = q.helper_text

    saved_pairs: list[tuple[TestQuestion, QuestionIn]] = []
    if not has_responses:
        for eq in existing_qs:
            db.delete(eq)
        db.flush()
        for idx, q in enumerate(questions_in, start=1):
            row = TestQuestion(test_id=test.id)
            _fill_row(row, q, idx)
            db.add(row)
            saved_pairs.append((row, q))
    else:
        has_explicit_ids = any(q.id is not None for q in questions_in)
        if has_explicit_ids:
            existing_by_id = {eq.id: eq for eq in existing_qs}
            kept_ids: set[int] = set()
            for idx, q in enumerate(questions_in, start=1):
                if q.id and q.id in existing_by_id:
                    row = existing_by_id[q.id]
                    _fill_row(row, q, idx)
                    kept_ids.add(row.id)
                    saved_pairs.append((row, q))
                else:
                    row = TestQuestion(test_id=test.id)
                    _fill_row(row, q, idx)
                    db.add(row)
                    saved_pairs.append((row, q))
            for eq in existing_qs:
                if eq.id not in kept_ids:
                    db.delete(eq)
        else:
            for idx, q in enumerate(questions_in):
                if idx < len(existing_qs):
                    row = existing_qs[idx]
                    _fill_row(row, q, idx + 1)
                    saved_pairs.append((row, q))
                else:
                    row = TestQuestion(test_id=test.id)
                    _fill_row(row, q, idx + 1)
                    db.add(row)
                    saved_pairs.append((row, q))

    db.flush()
    q_meta = {}
    for row, q in saved_pairs:
        pos_list = list(q.positive_options or ([q.positive_option] if q.positive_option else []))
        if q.question_type == "yes_or_no" and not pos_list:
            pos_list = ["Yes"]
        q_meta[str(row.id)] = {
            "test_type": q.test_type or _purpose_to_test_type(q.purpose),
            "purpose": q.purpose or "survey",
            "positive_option": pos_list[0] if pos_list else None,
        }
    target_dict["question_meta"] = q_meta
    test.target_json = json.dumps(target_dict)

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

    if data.action != "draft":
        idea.current_step = max(idea.current_step or 1, 6)
    db.commit()
    return _build_state(idea, db)


@router.post("/{idea_id}/tests/close", response_model=TestsStateOut)
def close_test(
    idea_id: int,
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
):
    idea = own_idea(idea_id, user, db)
    test = db.scalars(select(Test).where(Test.idea_id == idea.id).order_by(Test.id.desc())).first()
    if not test:
        raise HTTPException(404, "No active test found")
    test.status = "closed"
    db.commit()
    return _build_state(idea, db)


@router.post("/{idea_id}/tests/duplicate", response_model=TestsStateOut)
def duplicate_test(
    idea_id: int,
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
):
    idea = own_idea(idea_id, user, db)
    src = db.scalars(select(Test).where(Test.idea_id == idea.id).order_by(Test.id.desc())).first()
    if not src:
        raise HTTPException(404, "No test to duplicate")
    src.status = "closed"
    cfg = json.loads(src.target_json or "{}")
    cfg["saved_proof"] = False
    cfg["skipped"] = False
    cfg["question_meta"] = {}
    clone = Test(
        idea_id=idea.id,
        version=(getattr(src, "version", 1) or 1) + 1,
        type=src.type,
        title=f"{src.title[:68]} (copy)",
        share_token=secrets.token_urlsafe(12),
        seller_token=secrets.token_urlsafe(12) if getattr(src, "seller_token", None) else None,
        language=getattr(src, "language", "English") or "English",
        target_responses=getattr(src, "target_responses", 30) or 30,
        status="draft",
        closes_at=src.closes_at,
        target_json=json.dumps(cfg),
    )
    db.add(clone)
    db.flush()
    src_qs = db.scalars(select(TestQuestion).where(TestQuestion.test_id == src.id).order_by(TestQuestion.position, TestQuestion.id)).all()
    pairs = []
    for q in src_qs:
        nq = TestQuestion(
            test_id=clone.id,
            position=q.position,
            text=q.text,
            question_type=q.question_type,
            options_json=q.options_json,
            required=q.required,
            purpose=q.purpose,
            positive_options_json=q.positive_options_json,
            screen_out=q.screen_out,
            allow_other=q.allow_other,
            helper_text=q.helper_text,
        )
        db.add(nq)
        pairs.append(nq)
    db.flush()
    cfg["question_meta"] = {
        str(nq.id): {"purpose": nq.purpose, "test_type": _purpose_to_test_type(nq.purpose)}
        for nq in pairs
    }
    clone.target_json = json.dumps(cfg)
    db.commit()
    return _build_state(idea, db)


@router.delete("/{idea_id}/tests", status_code=204)
def delete_active_test(
    idea_id: int,
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
):
    idea = own_idea(idea_id, user, db)
    test = db.scalars(select(Test).where(Test.idea_id == idea.id).order_by(Test.id.desc())).first()
    if test:
        db.delete(test)
        db.query(TestResult).filter(TestResult.idea_id == idea.id).delete(synchronize_session=False)
        db.commit()


@router.post("/{idea_id}/tests/skip", response_model=TestsStateOut)
def skip_tests_for_now(
    idea_id: int,
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
):
    idea = own_idea(idea_id, user, db)
    test = db.scalars(select(Test).where(Test.idea_id == idea.id).order_by(Test.id.desc())).first()
    if test:
        cfg = json.loads(test.target_json or "{}")
        cfg["skipped"] = True
        test.target_json = json.dumps(cfg)
    idea.current_step = max(idea.current_step or 1, 6)
    db.commit()
    return _build_state(idea, db)


@router.patch("/{idea_id}/tests/responses/{response_id}/spam", response_model=TestsStateOut)
def toggle_spam_response(
    idea_id: int,
    response_id: int,
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
):
    idea = own_idea(idea_id, user, db)
    test = db.scalars(select(Test).where(Test.idea_id == idea.id).order_by(Test.id.desc())).first()
    resp = db.get(TestResponse, response_id)
    if not resp or not test or resp.test_id != test.id:
        raise HTTPException(404, "Response not found")
    resp.is_spam = not bool(resp.is_spam)
    db.flush()
    _recalculate_public_results(test, db)
    db.commit()
    return _build_state(idea, db)


@router.delete("/{idea_id}/tests/responses/{response_id}", response_model=TestsStateOut)
def delete_owner_response(
    idea_id: int,
    response_id: int,
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
):
    idea = own_idea(idea_id, user, db)
    test = db.scalars(select(Test).where(Test.idea_id == idea.id).order_by(Test.id.desc())).first()
    resp = db.get(TestResponse, response_id)
    if not resp or not test or resp.test_id != test.id:
        raise HTTPException(404, "Response not found")
    db.delete(resp)
    db.flush()
    _recalculate_public_results(test, db)
    db.commit()
    return _build_state(idea, db)


@router.get("/{idea_id}/tests/export.csv")
def export_responses_csv(
    idea_id: int,
    exclude_friends: bool = Query(default=False),
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
):
    idea = own_idea(idea_id, user, db)
    test = db.scalars(select(Test).where(Test.idea_id == idea.id).order_by(Test.id.desc())).first()
    if not test:
        raise HTTPException(404, "No test found")
    qs = db.scalars(select(TestQuestion).where(TestQuestion.test_id == test.id).order_by(TestQuestion.position, TestQuestion.id)).all()
    resps = db.scalars(select(TestResponse).where(TestResponse.test_id == test.id).order_by(TestResponse.id)).all()
    rids = [r.id for r in resps]
    ans = db.scalars(select(TestAnswer).where(TestAnswer.response_id.in_(rids))).all() if rids else []
    ans_map: dict[tuple[int, int], str] = {(a.response_id, a.question_id): a.answer_text for a in ans}

    buf = io.StringIO()
    writer = csv.writer(buf)
    header = ["Response ID", "Submitted At", "Source", "Side", "Knows Founder", "Screened Out", "Duration (s)", "Contact/Email"] + [
        f"Q{q.position}: {q.text}" for q in qs
    ]
    writer.writerow(header)
    for r in resps:
        if getattr(r, "is_spam", False):
            continue
        if exclude_friends and getattr(r, "is_friend", False):
            continue
        row = [
            r.id,
            r.submitted_at.isoformat() if r.submitted_at else "",
            getattr(r, "source", "direct") or "direct",
            getattr(r, "side", "buyer") or "buyer",
            "Yes" if getattr(r, "is_friend", False) else "No",
            "Yes" if getattr(r, "screened_out", False) else "No",
            getattr(r, "duration_seconds", "") or "",
            getattr(r, "contact", None) or r.email or "",
        ] + [ans_map.get((r.id, q.id), "") for q in qs]
        writer.writerow(row)

    return Response(
        content=buf.getvalue(),
        media_type="text/csv",
        headers={"Content-Disposition": f'attachment; filename="idea-{idea.id}-test-responses.csv"'},
    )

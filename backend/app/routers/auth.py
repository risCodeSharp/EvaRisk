import json
import secrets
from pathlib import Path

from fastapi import APIRouter, Body, Depends, HTTPException, Request
from fastapi.responses import Response
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.database import get_db
from app.deps import current_user
from app.limiter import limiter
from app.models import (
    Assessment, AssessmentDimension, Competitor, Draft, FinalSummary,
    Idea, IdeaFile, Insight, Offer, PlanItem, PricingPlan, RealityFlag,
    Source, StandoutConfig, StartupCost, Test, TestAnswer, TestQuestion,
    TestResponse, TestResult, User,
)
from app.schemas.auth import (
    ChangePasswordIn, DeleteAccountIn, ForgotPasswordIn, LoginIn,
    RegisterIn, ResetPasswordIn, SettingsIn, TokenMessageOut, TokenOut,
    UserOut, VerifyEmailIn,
)
from app.security import create_token, hash_password, verify_password

router = APIRouter(prefix="/api/auth", tags=["auth"])


def _delete_idea_cascade(idea: Idea, db: Session) -> None:
    for f in db.scalars(select(IdeaFile).where(IdeaFile.idea_id == idea.id)).all():
        Path(f.file_path).unlink(missing_ok=True)
    db.query(IdeaFile).filter(IdeaFile.idea_id == idea.id).delete()

    a_ids = db.scalars(select(Assessment.id).where(Assessment.idea_id == idea.id)).all()
    if a_ids:
        db.query(AssessmentDimension).filter(
            AssessmentDimension.assessment_id.in_(a_ids)
        ).delete(synchronize_session=False)
    db.query(RealityFlag).filter(RealityFlag.idea_id == idea.id).delete()
    db.query(Assessment).filter(Assessment.idea_id == idea.id).delete()
    db.query(Competitor).filter(Competitor.idea_id == idea.id).delete()
    db.query(Offer).filter(Offer.idea_id == idea.id).delete()
    db.query(PlanItem).filter(PlanItem.idea_id == idea.id).delete()
    db.query(StandoutConfig).filter(StandoutConfig.idea_id == idea.id).delete()

    p_ids = db.scalars(select(PricingPlan.id).where(PricingPlan.idea_id == idea.id)).all()
    if p_ids:
        db.query(StartupCost).filter(
            StartupCost.pricing_plan_id.in_(p_ids)
        ).delete(synchronize_session=False)
    db.query(PricingPlan).filter(PricingPlan.idea_id == idea.id).delete()

    t_ids = db.scalars(select(Test.id).where(Test.idea_id == idea.id)).all()
    if t_ids:
        r_ids = db.scalars(select(TestResponse.id).where(TestResponse.test_id.in_(t_ids))).all()
        if r_ids:
            db.query(TestAnswer).filter(
                TestAnswer.response_id.in_(r_ids)
            ).delete(synchronize_session=False)
        db.query(TestResponse).filter(TestResponse.test_id.in_(t_ids)).delete(synchronize_session=False)
        db.query(TestQuestion).filter(TestQuestion.test_id.in_(t_ids)).delete(synchronize_session=False)
    db.query(Test).filter(Test.idea_id == idea.id).delete()
    db.query(TestResult).filter(TestResult.idea_id == idea.id).delete()
    db.query(Insight).filter(Insight.idea_id == idea.id).delete()
    db.query(Source).filter(Source.idea_id == idea.id).delete()
    db.query(FinalSummary).filter(FinalSummary.idea_id == idea.id).delete()
    db.query(Draft).filter(Draft.idea_id == idea.id).delete()
    db.delete(idea)


@router.post("/register", response_model=TokenOut, status_code=201)
@limiter.limit("30/minute")
def register(request: Request, data: RegisterIn, db: Session = Depends(get_db)):
    email = data.email.lower()
    if db.scalar(select(User).where(User.email == email)):
        raise HTTPException(409, "Email already registered")

    user = User(
        name=data.name,
        email=email,
        password_hash=hash_password(data.password),
        language=data.language,
        verify_token=secrets.token_urlsafe(16),
    )
    db.add(user)
    db.commit()
    db.refresh(user)

    return TokenOut(
        token=create_token(user.id),
        name=user.name,
        role=user.role,
        language=user.language,
    )


@router.post("/login", response_model=TokenOut)
@limiter.limit("30/minute")
def login(request: Request, data: LoginIn, db: Session = Depends(get_db)):
    user = db.scalar(select(User).where(User.email == data.email.lower()))
    if not user or not verify_password(data.password, user.password_hash):
        raise HTTPException(401, "Wrong email or password")

    return TokenOut(
        token=create_token(user.id),
        name=user.name,
        role=user.role,
        language=user.language,
    )


@router.get("/me", response_model=UserOut)
def me(user: User = Depends(current_user)):
    return UserOut(
        id=user.id,
        name=user.name,
        email=user.email,
        role=user.role,
        language=user.language,
        email_verified=user.email_verified,
    )


@router.put("/settings", response_model=UserOut)
def update_settings(
    data: SettingsIn,
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
):
    user.name = data.name.strip()
    user.language = data.language
    db.commit()
    db.refresh(user)
    return UserOut(
        id=user.id,
        name=user.name,
        email=user.email,
        role=user.role,
        language=user.language,
        email_verified=user.email_verified,
    )


@router.post("/change-password", response_model=TokenMessageOut)
def change_password(
    data: ChangePasswordIn,
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
):
    if not verify_password(data.current_password, user.password_hash):
        raise HTTPException(400, "Current password is incorrect")
    user.password_hash = hash_password(data.new_password)
    db.commit()
    return TokenMessageOut(message="Password updated.")


@router.post("/request-verification", response_model=TokenMessageOut)
def request_verification(
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
):
    if user.email_verified:
        return TokenMessageOut(message="Email is already verified.")
    token = secrets.token_urlsafe(16)
    user.verify_token = token
    db.commit()
    return TokenMessageOut(
        message="Verification code created (local demo mode).",
        dev_token=token,
    )


@router.post("/verify-email", response_model=TokenMessageOut)
def verify_email(
    data: VerifyEmailIn,
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
):
    if user.email_verified:
        return TokenMessageOut(message="Email is already verified.")
    if not user.verify_token or not secrets.compare_digest(user.verify_token, data.token.strip()):
        raise HTTPException(400, "Invalid verification code")
    user.email_verified = True
    user.verify_token = None
    db.commit()
    return TokenMessageOut(message="Email verified.")


@router.post("/forgot-password", response_model=TokenMessageOut)
@limiter.limit("10/minute")
def forgot_password(
    request: Request,
    data: ForgotPasswordIn,
    db: Session = Depends(get_db),
):
    user = db.scalar(select(User).where(User.email == data.email.lower()))
    if not user:
        return TokenMessageOut(
            message="If an account matches that email, a reset code has been created."
        )
    token = secrets.token_urlsafe(16)
    user.reset_token = token
    db.commit()
    return TokenMessageOut(
        message="Reset code created (local demo mode). Paste it below to set a new password.",
        dev_token=token,
    )


@router.post("/reset-password", response_model=TokenMessageOut)
@limiter.limit("10/minute")
def reset_password(
    request: Request,
    data: ResetPasswordIn,
    db: Session = Depends(get_db),
):
    user = db.scalar(select(User).where(User.reset_token == data.token.strip()))
    if not user:
        raise HTTPException(400, "Invalid or expired reset code")
    user.password_hash = hash_password(data.new_password)
    user.reset_token = None
    db.commit()
    return TokenMessageOut(message="Password has been reset. You can now log in.")


@router.get("/export")
def export_my_data(
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
):
    ideas = db.scalars(select(Idea).where(Idea.user_id == user.id).order_by(Idea.id)).all()
    exported_ideas = []
    for idea in ideas:
        assessments = db.scalars(select(Assessment).where(Assessment.idea_id == idea.id)).all()
        competitors = db.scalars(select(Competitor).where(Competitor.idea_id == idea.id)).all()
        summaries = db.scalars(select(FinalSummary).where(FinalSummary.idea_id == idea.id)).all()
        sources = db.scalars(select(Source).where(Source.idea_id == idea.id)).all()
        exported_ideas.append({
            "id": idea.id,
            "title": idea.title,
            "business_type": idea.business_type,
            "idea_text": idea.idea_text,
            "who_for": idea.who_for,
            "problem": idea.problem,
            "revenue_model": idea.revenue_model,
            "city": idea.city,
            "current_step": idea.current_step,
            "status": idea.status,
            "assessments": [
                {"id": a.id, "total_score": a.total_score, "band": a.band, "rule_version": a.rule_version}
                for a in assessments
            ],
            "competitors": [
                {"name": c.name, "price": c.price, "website_url": c.website_url}
                for c in competitors
            ],
            "summaries": [
                {"success_rate": s.success_rate, "cost_to_start": s.cost_to_start, "payback_month": s.payback_month}
                for s in summaries
            ],
            "sources": [
                {"kind": s.kind, "title": s.title, "url": s.url, "used_for": s.used_for}
                for s in sources
            ],
        })

    payload = {
        "user": {
            "id": user.id,
            "name": user.name,
            "email": user.email,
            "language": user.language,
            "email_verified": user.email_verified,
        },
        "ideas": exported_ideas,
    }
    return Response(
        content=json.dumps(payload, indent=2),
        media_type="application/json",
        headers={"Content-Disposition": 'attachment; filename="idea-evaluator-export.json"'},
    )


@router.delete("/account", status_code=204)
def delete_my_account(
    data: DeleteAccountIn = Body(...),
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
):
    if not verify_password(data.password, user.password_hash):
        raise HTTPException(400, "Password is incorrect")
    ideas = db.scalars(select(Idea).where(Idea.user_id == user.id)).all()
    for idea in ideas:
        _delete_idea_cascade(idea, db)
    db.delete(user)
    db.commit()

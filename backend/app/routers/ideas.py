import json
import os
import uuid
from pathlib import Path

from fastapi import APIRouter, Depends, HTTPException, UploadFile, File
from sqlalchemy import select
from sqlalchemy.orm import Session

from app import config
from app.database import get_db
from app.deps import current_user
from app.models import (
    User, Idea, Draft, IdeaFile, Assessment, AssessmentDimension, RealityFlag,
    Competitor, Offer, PlanItem, StandoutConfig, PricingPlan, StartupCost,
    Test, TestQuestion, TestResponse, TestAnswer, TestResult,
    Source, Insight, FinalSummary,
)
from app.schemas.idea import IdeaIn, IdeaOut, DraftIn, IdeaFileOut

router = APIRouter(prefix="/api/ideas", tags=["ideas"])

MAX_FILE_BYTES = 5 * 1024 * 1024
MAX_FILES_PER_IDEA = 10
ALLOWED_TYPES = {
    ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png",
    ".webp": "image/webp", ".pdf": "application/pdf", ".txt": "text/plain",
    ".doc": "application/msword",
    ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
}


def own_idea(idea_id: int, user: User, db: Session) -> Idea:
    idea = db.get(Idea, idea_id)

    if not idea or idea.user_id != user.id:
        raise HTTPException(404, "Idea not found")

    return idea


def _idea_out(idea: Idea, db: Session) -> IdeaOut:
    scores = db.scalars(
        select(Assessment.total_score)
        .where(Assessment.idea_id == idea.id)
        .order_by(Assessment.id.desc())
        .limit(2)
    ).all()
    latest_score = scores[0] if len(scores) >= 1 else None
    score_change = (scores[0] - scores[1]) if len(scores) >= 2 else None
    latest_summary = db.scalars(
        select(FinalSummary.success_rate)
        .where(FinalSummary.idea_id == idea.id)
        .order_by(FinalSummary.id.desc())
        .limit(1)
    ).first()
    base = IdeaOut.model_validate(idea)
    base.latest_score = latest_score
    base.score_change = score_change
    base.success_rate = latest_summary
    return base


@router.get("", response_model=list[IdeaOut])
def list_ideas(
    user: User = Depends(current_user),
    db: Session = Depends(get_db)
):
    q = select(Idea).where(
        Idea.user_id == user.id
    ).order_by(Idea.updated_at.desc())

    return [_idea_out(i, db) for i in db.scalars(q).all()]


@router.post("", response_model=IdeaOut, status_code=201)
def create_idea(
    data: IdeaIn,
    user: User = Depends(current_user),
    db: Session = Depends(get_db)
):
    idea = Idea(
        user_id=user.id,
        **data.model_dump(exclude_none=True)
    )

    db.add(idea)
    db.commit()
    db.refresh(idea)

    return idea


@router.get("/{idea_id}", response_model=IdeaOut)
def get_idea(
    idea_id: int,
    user: User = Depends(current_user),
    db: Session = Depends(get_db)
):
    return own_idea(idea_id, user, db)


@router.put("/{idea_id}", response_model=IdeaOut)
def update_idea(
    idea_id: int,
    data: IdeaIn,
    user: User = Depends(current_user),
    db: Session = Depends(get_db)
):
    idea = own_idea(idea_id, user, db)

    for key, value in data.model_dump(exclude_unset=True).items():
        if key == "title" and value is None:
            continue  # title cannot be empty
        setattr(idea, key, value)

    db.commit()
    db.refresh(idea)

    return idea


@router.post("/{idea_id}/duplicate", response_model=IdeaOut, status_code=201)
def duplicate_idea(
    idea_id: int,
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
):
    src = own_idea(idea_id, user, db)
    copy = Idea(
        user_id=user.id,
        title=f"{src.title} (Copy)"[:120],
        business_type=src.business_type,
        idea_text=src.idea_text,
        who_for=src.who_for,
        problem=src.problem,
        revenue_model=src.revenue_model,
        product_description=src.product_description,
        rough_price=src.rough_price,
        city=src.city,
        state=src.state,
        area_type=src.area_type,
        reach=src.reach,
        experience=src.experience,
        team=src.team,
        budget_band=src.budget_band,
        hours_band=src.hours_band,
        stage=src.stage,
        report_language=src.report_language,
        current_step=1,
        status="draft",
    )
    db.add(copy)
    db.commit()
    db.refresh(copy)
    return _idea_out(copy, db)


@router.delete("/{idea_id}", status_code=204)
def delete_idea(
    idea_id: int,
    user: User = Depends(current_user),
    db: Session = Depends(get_db)
):
    idea = own_idea(idea_id, user, db)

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

    db.query(Draft).filter(
        Draft.idea_id == idea.id
    ).delete()

    db.delete(idea)
    db.commit()


@router.put("/{idea_id}/draft", status_code=204)
def save_draft(
    idea_id: int,
    data: DraftIn,
    user: User = Depends(current_user),
    db: Session = Depends(get_db)
):
    own_idea(idea_id, user, db)

    draft = db.scalar(
        select(Draft).where(Draft.idea_id == idea_id)
    )

    if draft:
        draft.snapshot_json = json.dumps(data.snapshot)
    else:
        db.add(
            Draft(
                idea_id=idea_id,
                snapshot_json=json.dumps(data.snapshot)
            )
        )

    db.commit()


@router.get("/{idea_id}/draft")
def get_draft(
    idea_id: int,
    user: User = Depends(current_user),
    db: Session = Depends(get_db)
):
    own_idea(idea_id, user, db)

    draft = db.scalar(
        select(Draft).where(Draft.idea_id == idea_id)
    )

    if not draft:
        raise HTTPException(404, "No saved draft")

    return {
        "snapshot": json.loads(draft.snapshot_json),
        "saved_at": draft.saved_at
    }


@router.get("/{idea_id}/files", response_model=list[IdeaFileOut])
def list_files(
    idea_id: int,
    user: User = Depends(current_user),
    db: Session = Depends(get_db)
):
    own_idea(idea_id, user, db)
    return db.scalars(
        select(IdeaFile).where(IdeaFile.idea_id == idea_id).order_by(IdeaFile.id)
    ).all()


@router.post("/{idea_id}/files", response_model=IdeaFileOut, status_code=201)
def upload_file(
    idea_id: int,
    file: UploadFile = File(...),
    user: User = Depends(current_user),
    db: Session = Depends(get_db)
):
    own_idea(idea_id, user, db)

    name = os.path.basename(file.filename or "").strip()
    ext = os.path.splitext(name)[1].lower()
    if not name or ext not in ALLOWED_TYPES:
        raise HTTPException(415, "Only photos (JPG, PNG, WEBP) and documents (PDF, DOC, DOCX, TXT) are allowed")

    count = len(db.scalars(select(IdeaFile).where(IdeaFile.idea_id == idea_id)).all())
    if count >= MAX_FILES_PER_IDEA:
        raise HTTPException(400, f"You can attach up to {MAX_FILES_PER_IDEA} files")

    data = file.file.read(MAX_FILE_BYTES + 1)
    if len(data) > MAX_FILE_BYTES:
        raise HTTPException(413, "Each file must be 5 MB or smaller")
    if len(data) == 0:
        raise HTTPException(400, "The file is empty")

    folder = Path(config.UPLOAD_DIR) / str(idea_id)
    folder.mkdir(parents=True, exist_ok=True)
    path = folder / f"{uuid.uuid4().hex}{ext}"
    path.write_bytes(data)

    row = IdeaFile(
        idea_id=idea_id,
        file_name=name[:255],
        file_path=str(path),
        mime_type=ALLOWED_TYPES[ext],
        size_bytes=len(data),
    )
    db.add(row)
    db.commit()
    db.refresh(row)
    return row


@router.delete("/{idea_id}/files/{file_id}", status_code=204)
def delete_file(
    idea_id: int,
    file_id: int,
    user: User = Depends(current_user),
    db: Session = Depends(get_db)
):
    own_idea(idea_id, user, db)
    row = db.get(IdeaFile, file_id)
    if not row or row.idea_id != idea_id:
        raise HTTPException(404, "File not found")
    Path(row.file_path).unlink(missing_ok=True)
    db.delete(row)
    db.commit()
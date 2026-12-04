from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import Response
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.database import get_db
from app.deps import current_user
from app.limiter import limiter
from app.models import FinalSummary, Idea, User
from app.routers.ideas import own_idea
from app.schemas.summary import FinalSummaryOut, SourceItemOut
from app.services.report import build_summary_and_sources, render_summary_pdf

router = APIRouter(tags=["summary"])


@router.get("/api/ideas/{idea_id}/summary", response_model=FinalSummaryOut)
def get_summary(
    idea_id: int,
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
):
    idea = own_idea(idea_id, user, db)
    return build_summary_and_sources(idea, db, persist=True)


@router.get("/api/ideas/{idea_id}/summary.pdf")
def get_summary_pdf(
    idea_id: int,
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
):
    idea = own_idea(idea_id, user, db)
    summary = build_summary_and_sources(idea, db, persist=True)
    pdf_bytes = render_summary_pdf(summary)
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={
            "Content-Disposition": f'attachment; filename="idea-{idea.id}-summary.pdf"'
        },
    )


@router.get("/api/ideas/{idea_id}/sources", response_model=list[SourceItemOut])
def get_sources(
    idea_id: int,
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
):
    idea = own_idea(idea_id, user, db)
    summary = build_summary_and_sources(idea, db, persist=False)
    return summary["sources"]


@router.get("/api/public/summary/{token}", response_model=FinalSummaryOut)
@limiter.limit("60/minute")
def get_public_summary(request: Request, token: str, db: Session = Depends(get_db)):
    row = db.scalar(select(FinalSummary).where(FinalSummary.share_token == token))
    if not row:
        raise HTTPException(404, "Shared summary not found")
    idea = db.get(Idea, row.idea_id)
    if not idea:
        raise HTTPException(404, "Idea not found")
    return build_summary_and_sources(idea, db, persist=False)

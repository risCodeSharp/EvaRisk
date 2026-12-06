"""API router for persisted AI Business Validation Reports, PDF downloads & read-only share links."""
from __future__ import annotations

import json
from typing import Any, Optional

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.database import get_db
from app.deps import current_user
from app.limiter import limiter
from app.models import AiReport, AiReportSection, Idea, User
from app.routers.ideas import own_idea
from app.schemas.ai_report import (
    AiReportDetailOut,
    AiReportSectionStatusOut,
    AiReportStatusOut,
    AiReportVersionItemOut,
    PublicAiReportOut,
    ReportGenerateIn,
    ReportRegenerateIn,
    SectionRegenerateIn,
    ShareToggleIn,
)
from app.services.ai_report import (
    ensure_share_token,
    is_report_stale,
    regenerate_report_selective,
    regenerate_single_chapter,
    revoke_share_token,
    start_report_generation,
)
from app.services.report_pdf import render_ai_report_pdf

router = APIRouter(tags=["ai_reports"])


def _own_report(idea: Idea, report_id: int, db: Session) -> AiReport:
    report = db.get(AiReport, report_id)
    if not report or report.idea_id != idea.id or report.user_id != idea.user_id:
        raise HTTPException(404, "AI report not found")
    return report


def _parse_json_safe(raw: Optional[str], default: Any) -> Any:
    if not raw:
        return default
    try:
        return json.loads(raw)
    except json.JSONDecodeError:
        return default


def _section_status_out(row: AiReportSection) -> AiReportSectionStatusOut:
    return AiReportSectionStatusOut(
        section_id=row.section_id,
        chapter_number=row.chapter_number,
        call_index=row.call_index,
        status=row.status,
        is_fallback=bool(row.is_fallback),
        model_name=row.model_name,
        input_tokens=int(row.input_tokens or 0),
        output_tokens=int(row.output_tokens or 0),
        thinking_tokens=int(row.thinking_tokens or 0),
        estimated_cost_usd=float(row.estimated_cost_usd or 0.0),
        estimated_cost_inr=float(row.estimated_cost_inr or 0.0),
        duration_ms=int(row.duration_ms or 0),
        retries=int(row.retries or 0),
        validation_errors=_parse_json_safe(row.validation_errors_json, []),
        updated_at=row.updated_at,
    )


def _to_status_out(idea: Idea, report: AiReport, db: Session) -> AiReportStatusOut:
    sec_rows = db.scalars(
        select(AiReportSection)
        .where(AiReportSection.ai_report_id == report.id)
        .order_by(AiReportSection.chapter_number)
    ).all()
    done_secs = sum(1 for s in sec_rows if s.status == "completed")
    done_calls = len({s.call_index for s in sec_rows if s.status == "completed"})
    stale, _ = is_report_stale(idea, report, db)

    return AiReportStatusOut(
        id=report.id,
        idea_id=report.idea_id,
        report_version=report.report_version,
        status=report.status,
        depth=report.depth,
        language=report.language,
        model_name=report.model_name,
        is_stale=stale,
        completed_calls=done_calls,
        total_calls=max((s.call_index for s in sec_rows), default=5),
        completed_sections=done_secs,
        total_sections=len(sec_rows) or 10,
        input_tokens=int(report.input_tokens or 0),
        output_tokens=int(report.output_tokens or 0),
        thinking_tokens=int(report.thinking_tokens or 0),
        estimated_cost_usd=float(report.estimated_cost_usd or 0.0),
        estimated_cost_inr=float(report.estimated_cost_inr or 0.0),
        duration_ms=int(report.duration_ms or 0),
        retries=int(report.retries or 0),
        error=report.error,
        sections=[_section_status_out(s) for s in sec_rows],
        generated_at=report.generated_at,
        updated_at=report.updated_at,
    )


def _to_detail_out(
    idea: Idea,
    report: AiReport,
    db: Session,
    *,
    reused: bool = False,
) -> AiReportDetailOut:
    sec_rows = db.scalars(
        select(AiReportSection)
        .where(AiReportSection.ai_report_id == report.id)
        .order_by(AiReportSection.chapter_number)
    ).all()
    stale, stale_reason = is_report_stale(idea, report, db)
    return AiReportDetailOut(
        id=report.id,
        idea_id=report.idea_id,
        report_version=report.report_version,
        prompt_version=report.prompt_version,
        model_name=report.model_name,
        language=report.language,
        depth=report.depth,
        data_hash=report.data_hash,
        is_stale=stale,
        stale_reason=stale_reason,
        status=report.status,
        reused_from_cache=reused,
        report=_parse_json_safe(report.report_json, {}),
        fact_pack=_parse_json_safe(report.fact_pack_json, {}),
        section_statuses=[_section_status_out(s) for s in sec_rows],
        input_tokens=int(report.input_tokens or 0),
        output_tokens=int(report.output_tokens or 0),
        thinking_tokens=int(report.thinking_tokens or 0),
        estimated_cost_usd=float(report.estimated_cost_usd or 0.0),
        estimated_cost_inr=float(report.estimated_cost_inr or 0.0),
        duration_ms=int(report.duration_ms or 0),
        retries=int(report.retries or 0),
        error=report.error,
        is_shared=bool(report.is_shared),
        share_token=report.share_token if report.is_shared else None,
        generated_at=report.generated_at,
        updated_at=report.updated_at,
    )


@router.post("/api/ideas/{idea_id}/reports/generate", response_model=AiReportDetailOut)
def generate_ai_report(
    idea_id: int,
    data: Optional[ReportGenerateIn] = None,
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
):
    idea = own_idea(idea_id, user, db)
    opts = data or ReportGenerateIn()
    report, reused = start_report_generation(
        idea,
        user.id,
        db,
        depth=opts.depth,
        language=opts.language,
        model_tier=opts.model_tier,
        force=opts.force,
        sync=opts.sync,
    )
    return _to_detail_out(idea, report, db, reused=reused)


@router.get("/api/ideas/{idea_id}/reports", response_model=list[AiReportVersionItemOut])
def list_ai_reports(
    idea_id: int,
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
):
    idea = own_idea(idea_id, user, db)
    rows = db.scalars(
        select(AiReport).where(AiReport.idea_id == idea.id).order_by(AiReport.report_version.desc())
    ).all()
    out: list[AiReportVersionItemOut] = []
    for r in rows:
        stale, _ = is_report_stale(idea, r, db)
        out.append(
            AiReportVersionItemOut(
                id=r.id,
                report_version=r.report_version,
                status=r.status,
                depth=r.depth,
                language=r.language,
                model_name=r.model_name,
                is_stale=stale,
                estimated_cost_inr=float(r.estimated_cost_inr or 0.0),
                duration_ms=int(r.duration_ms or 0),
                generated_at=r.generated_at,
            )
        )
    return out


@router.get("/api/ideas/{idea_id}/reports/latest", response_model=AiReportDetailOut)
def get_latest_ai_report(
    idea_id: int,
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
):
    idea = own_idea(idea_id, user, db)
    # Return latest usable completed/partial report first; fall back to latest row (e.g., pending/processing/failed)
    row = db.scalars(
        select(AiReport)
        .where(
            AiReport.idea_id == idea.id,
            AiReport.status.in_(["completed", "partially_completed"]),
        )
        .order_by(AiReport.report_version.desc())
    ).first()
    if not row:
        row = db.scalars(
            select(AiReport).where(AiReport.idea_id == idea.id).order_by(AiReport.report_version.desc())
        ).first()
    if not row:
        raise HTTPException(404, "No AI report generated for this idea yet")
    return _to_detail_out(idea, row, db, reused=True)


@router.get("/api/ideas/{idea_id}/reports/{report_id}", response_model=AiReportDetailOut)
def get_ai_report(
    idea_id: int,
    report_id: int,
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
):
    idea = own_idea(idea_id, user, db)
    report = _own_report(idea, report_id, db)
    return _to_detail_out(idea, report, db, reused=True)


@router.get("/api/ideas/{idea_id}/reports/{report_id}/status", response_model=AiReportStatusOut)
def get_ai_report_status(
    idea_id: int,
    report_id: int,
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
):
    idea = own_idea(idea_id, user, db)
    report = _own_report(idea, report_id, db)
    return _to_status_out(idea, report, db)


@router.post("/api/ideas/{idea_id}/reports/{report_id}/regenerate", response_model=AiReportDetailOut)
def regenerate_ai_report(
    idea_id: int,
    report_id: int,
    data: Optional[ReportRegenerateIn] = None,
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
):
    idea = own_idea(idea_id, user, db)
    src = _own_report(idea, report_id, db)
    opts = data or ReportRegenerateIn()
    new_rep = regenerate_report_selective(
        idea,
        src,
        user.id,
        db,
        scope=opts.scope,
        depth=opts.depth,
        model_tier=opts.model_tier,
        sync=opts.sync,
    )
    return _to_detail_out(idea, new_rep, db, reused=False)


@router.post("/api/ideas/{idea_id}/reports/{report_id}/sections/{section_id}/regenerate", response_model=AiReportDetailOut)
def regenerate_ai_section(
    idea_id: int,
    report_id: int,
    section_id: str,
    data: Optional[SectionRegenerateIn] = None,
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
):
    idea = own_idea(idea_id, user, db)
    report = _own_report(idea, report_id, db)
    opts = data or SectionRegenerateIn()
    updated = regenerate_single_chapter(
        idea,
        report,
        section_id,
        user.id,
        db,
        model_tier=opts.model_tier,
    )
    return _to_detail_out(idea, updated, db, reused=False)


@router.get("/api/ideas/{idea_id}/reports/{report_id}/pdf")
def download_ai_report_pdf(
    idea_id: int,
    report_id: int,
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
):
    idea = own_idea(idea_id, user, db)
    report = _own_report(idea, report_id, db)
    if report.status in {"pending", "processing"} and not _parse_json_safe(report.report_json, {}).get("sections"):
        raise HTTPException(409, "Report is still generating; wait until sections finish.")
    pdf_bytes = render_ai_report_pdf(report, public_mode=False)
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={
            "Content-Disposition": f'attachment; filename="evarisk-report-idea-{idea.id}-v{report.report_version}.pdf"'
        },
    )


@router.post("/api/ideas/{idea_id}/reports/{report_id}/share", response_model=AiReportDetailOut)
def create_or_rotate_share_link(
    idea_id: int,
    report_id: int,
    data: Optional[ShareToggleIn] = None,
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
):
    idea = own_idea(idea_id, user, db)
    report = _own_report(idea, report_id, db)
    if report.status not in {"completed", "partially_completed"}:
        raise HTTPException(400, "Finish generating this report before sharing it.")
    opts = data or ShareToggleIn()
    updated = ensure_share_token(report, db, regenerate=opts.regenerate_token)
    return _to_detail_out(idea, updated, db, reused=True)


@router.delete("/api/ideas/{idea_id}/reports/{report_id}/share", status_code=204)
def delete_share_link(
    idea_id: int,
    report_id: int,
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
):
    idea = own_idea(idea_id, user, db)
    report = _own_report(idea, report_id, db)
    revoke_share_token(report, db)


def _sanitize_public_facts(fact_pack: dict[str, Any]) -> dict[str, Any]:
    raw_facts = fact_pack.get("facts") or {}
    return {
        fid: {
            "label": meta.get("label"),
            "display": meta.get("display"),
            "source_step": meta.get("source_step"),
            "status": meta.get("status"),
            "chapters": meta.get("chapters") or [],
        }
        for fid, meta in raw_facts.items()
    }


@router.get("/api/public/reports/{token}", response_model=PublicAiReportOut)
@limiter.limit("60/minute")
def get_public_shared_report(
    request: Request,
    token: str,
    db: Session = Depends(get_db),
):
    report = db.scalar(
        select(AiReport).where(AiReport.share_token == token, AiReport.is_shared == True)  # noqa: E712
    )
    if not report:
        raise HTTPException(404, "Shared report link is invalid or revoked")
    idea = db.get(Idea, report.idea_id)
    if not idea:
        raise HTTPException(404, "Idea not found")

    fact_pack = _parse_json_safe(report.fact_pack_json, {})
    rep_json = _parse_json_safe(report.report_json, {})
    return PublicAiReportOut(
        idea_title=idea.title,
        city=idea.city,
        business_type=idea.business_type or "Startup",
        report_version=report.report_version,
        language=report.language,
        depth=report.depth,
        generated_at=report.generated_at,
        verdict=fact_pack.get("verdict") or {},
        report=rep_json,
        facts=_sanitize_public_facts(fact_pack),
        sources=fact_pack.get("sources") or [],
    )


@router.get("/api/public/reports/{token}/pdf")
@limiter.limit("30/minute")
def download_public_shared_report_pdf(
    request: Request,
    token: str,
    db: Session = Depends(get_db),
):
    report = db.scalar(
        select(AiReport).where(AiReport.share_token == token, AiReport.is_shared == True)  # noqa: E712
    )
    if not report:
        raise HTTPException(404, "Shared report link is invalid or revoked")
    pdf_bytes = render_ai_report_pdf(report, public_mode=True)
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={
            "Content-Disposition": f'attachment; filename="evarisk-shared-report-v{report.report_version}.pdf"'
        },
    )

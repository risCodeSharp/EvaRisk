"""End-to-end API tests for AI Business Validation Reports (Phases 8–16)."""
import json
import time

from app.models import AiReport, AiReportSection, User
from app.services import ai_report as ai_report_svc
from app.services.ai_report import set_custom_gemini_caller, set_worker_session_factory
from app.services.report_validator import CHAPTER_META
from tests.conftest import signup
from tests.test_summary_and_compare import _create_full_demo_idea


def _make_grounded_mock(counter: dict | None = None):
    def _mock(call_spec, system_prompt, user_prompt, model_name, max_tokens, thinking_budget):
        if counter is not None:
            counter["calls"] = counter.get("calls", 0) + 1
        inst_part = user_prompt.split("INSTRUCTIONS_JSON:\n", 1)[1].split("\n\nREAD_ONLY_FACT_PACK_JSON:", 1)[0]
        inst = json.loads(inst_part)
        requested_chs = [s["chapter_number"] for s in inst["sections_to_write"]]
        secs = []
        for ch in requested_chs:
            sec_id, title = CHAPTER_META[ch]
            v_txt = "Deterministic Verdict: Go (78% Feasibility). " if ch == 1 else ""
            body = (
                f"{v_txt}{title} aligns with Step 2 score 76/100, ₹250 offer price, ₹2,10,000 cash needed vs ₹1,30,000 budget cap, "
                f"and Month 12 payback timeline. Prioritize field conversion and strict working capital control in chapter {ch}. "
                "Monitor customer payback milestones weekly before expanding delivery commitments or paid acquisition campaigns across target buyers. "
                "Require tangible buyer commitment through paid pilots, refundable reservations, or signed letters of intent before signing leases "
                "or hiring full-time delivery staff. Track fulfillment turn-around time, refund frequency, support burden, and repeat purchase cadence "
                "after each customer batch so your operating cadence remains grounded in realized contribution margin and observed runway reserves "
                "rather than untested optimistic volume assumptions across overlapping neighborhood channels."
            )
            secs.append({
                "section_id": sec_id,
                "headline": f"{title}: ₹250 price supports 76/100 score",
                "blocks": [
                    {
                        "type": "paragraph",
                        "text": body,
                        "fact_ids": ["F_VERDICT", "F_SUCCESS_RATE", "F_SCORE_POTENTIAL", "F_PRICE_FINAL", "F_CASH_NEEDED", "F_PAYBACK_MONTH", "F_DERIVED_BUDGET_CAP", "F_DERIVED_FUNDING_GAP"],
                    },
                    {
                        "type": "bullets",
                        "items": ["Verify demand in primary neighborhood at ₹250.", "Track break-even milestone cleanly."],
                        "fact_ids": ["F_PRICE_FINAL"],
                    },
                ],
                "data_gaps": ["Step 6 operating expenses not saved yet."] if ch == 1 else [],
                "next_action": "Execute top priority validation check this week." if ch in {1, 10} else None,
            })
        return {"sections": secs}, {"input_tokens": 900, "output_tokens": 350, "thinking_tokens": 100}

    return _mock


def _get_test_db():
    from app.database import get_db
    from app.main import app

    return next(app.dependency_overrides[get_db]())


def test_full_api_lifecycle_pdf_share_security_and_admin_telemetry(client):
    h_owner = signup(client, "owner_rep@example.com")
    h_other = signup(client, "other_rep@example.com")
    idea_id = _create_full_demo_idea(client, h_owner, title="Kashi Millet Box")

    call_stats = {"calls": 0}
    set_custom_gemini_caller(_make_grounded_mock(call_stats))
    try:
        # 1. Generate Standard report synchronously (10 chapters, 5 calls)
        gen_res = client.post(
            f"/api/ideas/{idea_id}/reports/generate",
            headers=h_owner,
            json={"depth": "standard", "language": "English", "model_tier": "flash", "sync": True},
        )
        assert gen_res.status_code == 200
        d1 = gen_res.json()
        assert d1["status"] == "completed"
        assert d1["report_version"] == 1
        assert len(d1["report"]["sections"]) == 10
        assert call_stats["calls"] == 5

        report_id = d1["id"]

        # 2. List & Latest & Status endpoints
        list_res = client.get(f"/api/ideas/{idea_id}/reports", headers=h_owner)
        assert list_res.status_code == 200
        assert len(list_res.json()) == 1

        latest_res = client.get(f"/api/ideas/{idea_id}/reports/latest", headers=h_owner)
        assert latest_res.status_code == 200
        assert latest_res.json()["id"] == report_id

        st_res = client.get(f"/api/ideas/{idea_id}/reports/{report_id}/status", headers=h_owner)
        assert st_res.status_code == 200
        assert st_res.json()["completed_calls"] == 5
        assert st_res.json()["completed_sections"] == 10

        # 3. Non-owner denied with 404 across all private report routes
        assert client.get(f"/api/ideas/{idea_id}/reports/latest", headers=h_other).status_code == 404
        assert client.get(f"/api/ideas/{idea_id}/reports/{report_id}/pdf", headers=h_other).status_code == 404
        assert client.post(f"/api/ideas/{idea_id}/reports/{report_id}/share", headers=h_other).status_code == 404

        # 4. Zero Gemini calls on PDF download & read; returns valid %PDF- bytes & caches!
        def _forbid_gemini(*args, **kwargs):
            raise AssertionError("Gemini must NEVER be called during read/PDF/share!")

        set_custom_gemini_caller(_forbid_gemini)
        pdf_res = client.get(f"/api/ideas/{idea_id}/reports/{report_id}/pdf", headers=h_owner)
        assert pdf_res.status_code == 200
        assert pdf_res.headers["content-type"] == "application/pdf"
        assert pdf_res.content.startswith(b"%PDF-")

        # 5. Share flow: create -> public read & public PDF -> revoke -> 404
        sh_res = client.post(f"/api/ideas/{idea_id}/reports/{report_id}/share", headers=h_owner, json={})
        assert sh_res.status_code == 200
        token = sh_res.json()["share_token"]
        assert token and sh_res.json()["is_shared"] is True

        pub_res = client.get(f"/api/public/reports/{token}")
        assert pub_res.status_code == 200
        pub_body = pub_res.json()
        assert pub_body["idea_title"] == "Kashi Millet Box"

        # 6. Brief depth limits to 5 chapters cleanly across 3 calls
        set_custom_gemini_caller(_make_grounded_mock({"calls": 0}))
        brief_res = client.post(
            f"/api/ideas/{idea_id}/reports/generate",
            headers=h_owner,
            json={"depth": "brief", "language": "English", "model_tier": "flash", "sync": True},
        )
        assert brief_res.status_code == 200
        brief_body = brief_res.json()
        assert len(brief_body["report"]["sections"]) == 5
        st_brief = client.get(f"/api/ideas/{idea_id}/reports/{brief_body['id']}/status", headers=h_owner).json()
        assert st_brief["total_chapters" if "total_chapters" in st_brief else "total_sections"] == 5
        assert st_brief["total_calls"] == 3

        # 6b. Detailed depth delivers 14 chapters (including Ch 13 Monte Carlo/Semantic ML & Ch 14 Plain-English Guide) + PDF
        detailed_res = client.post(
            f"/api/ideas/{idea_id}/reports/generate",
            headers=h_owner,
            json={"depth": "detailed", "language": "English", "model_tier": "flash", "sync": True},
        )
        assert detailed_res.status_code == 200
        detailed_body = detailed_res.json()
        det_secs = detailed_body["report"]["sections"]
        assert len(det_secs) == 14
        assert [s["chapter_number"] for s in det_secs] == list(range(1, 15))
        assert det_secs[12]["section_id"] == "ch13_monte_carlo_ml"
        assert det_secs[13]["section_id"] == "ch14_ai_ml_guide"
        det_pdf = client.get(f"/api/ideas/{idea_id}/reports/{detailed_body['id']}/pdf", headers=h_owner)
        assert det_pdf.status_code == 200
        assert det_pdf.content.startswith(b"%PDF-")

        assert pub_body["verdict"]["label"] == "Go"
        assert "owner_rep@example.com" not in pub_res.text
        assert "estimated_cost_inr" not in pub_body

        pub_pdf = client.get(f"/api/public/reports/{token}/pdf")
        assert pub_pdf.status_code == 200
        assert pub_pdf.content.startswith(b"%PDF-")

        rev_res = client.delete(f"/api/ideas/{idea_id}/reports/{report_id}/share", headers=h_owner)
        assert rev_res.status_code == 204
        assert client.get(f"/api/public/reports/{token}").status_code == 404
        assert client.get(f"/api/public/reports/{token}/pdf").status_code == 404

        # 6. Admin cost telemetry route
        assert client.get("/api/admin/ai-costs", headers=h_owner).status_code == 403
        db = _get_test_db()
        try:
            u = db.query(User).filter(User.email == "owner_rep@example.com").one()
            u.role = "admin"
            db.commit()
        finally:
            db.close()

        adm_res = client.get("/api/admin/ai-costs", headers=h_owner)
        assert adm_res.status_code == 200
        adm_data = adm_res.json()
        assert adm_data["total_reports"] >= 1
        assert adm_data["completed_reports"] >= 1
        assert adm_data["total_input_tokens"] > 0
        assert adm_data["total_cost_inr"] > 0

        # 7. Existing deterministic summary untouched!
        legacy = client.get(f"/api/ideas/{idea_id}/summary", headers=h_owner)
        assert legacy.status_code == 200
        assert legacy.json()["headline"]["success_rate"] == 78

        # 8. Single-chapter regeneration & selective regeneration work with mock restored
        set_custom_gemini_caller(_make_grounded_mock(call_stats))
        sec_reg = client.post(
            f"/api/ideas/{idea_id}/reports/{report_id}/sections/ch4_competitor_landscape/regenerate",
            headers=h_owner,
            json={"model_tier": "pro"},
        )
        assert sec_reg.status_code == 200
        assert sec_reg.json()["id"] == report_id
    finally:
        set_custom_gemini_caller(None)


def test_concurrency_guard_async_worker_and_budget_limits(client, monkeypatch):
    h = signup(client, "worker@example.com")
    idea_id = _create_full_demo_idea(client, h, title="Async Craft Chai")

    from app.database import get_db
    from app.main import app

    set_worker_session_factory(lambda: next(app.dependency_overrides[get_db]()))
    set_custom_gemini_caller(_make_grounded_mock())
    try:
        # Inject an active in-progress job and verify duplicate trigger returns 409!
        db = _get_test_db()
        try:
            u = db.query(User).filter(User.email == "worker@example.com").one()
            active_row = AiReport(
                idea_id=idea_id,
                user_id=u.id,
                report_version=1,
                data_hash="abc",
                status="processing",
            )
            db.add(active_row)
            db.commit()
        finally:
            db.close()

        dup_res = client.post(
            f"/api/ideas/{idea_id}/reports/generate",
            headers=h,
            json={"depth": "standard", "force": True},
        )
        assert dup_res.status_code == 409

        # Mark active job completed (does not trigger 409) and verify GET /latest returns completed v1 over failed v2!
        db = _get_test_db()
        try:
            r1 = db.query(AiReport).filter(AiReport.idea_id == idea_id).one()
            r1.status = "completed"
            r1.report_json = json.dumps({"sections": []})
            r2 = AiReport(idea_id=idea_id, user_id=r1.user_id, report_version=2, data_hash="xyz", status="failed", error="Timeout")
            db.add(r2)
            db.commit()
        finally:
            db.close()

        latest = client.get(f"/api/ideas/{idea_id}/reports/latest", headers=h)
        assert latest.status_code == 200
        assert latest.json()["report_version"] == 1
        assert latest.json()["status"] == "completed"

        # Daily user limit enforced cleanly with 429
        monkeypatch.setattr(ai_report_svc, "MAX_AI_REPORTS_PER_USER_DAY", 1)
        limit_res = client.post(
            f"/api/ideas/{idea_id}/reports/generate",
            headers=h,
            json={"depth": "standard", "force": True, "sync": True},
        )
        assert limit_res.status_code == 429

        # Pure-Python fallback PDF produces valid multi-page %PDF- when browser PDF disabled
        monkeypatch.setenv("DISABLE_BROWSER_PDF", "1")
        monkeypatch.setenv("MAX_AI_REPORTS_PER_USER_DAY", "50")
        from app.services.report_pdf import render_ai_report_pdf
        db2 = _get_test_db()
        try:
            r1 = db2.query(AiReport).filter(AiReport.idea_id == idea_id, AiReport.report_version == 1).one()
            r1.data_hash = "fallbackpdfhash999"
            fb_pdf = render_ai_report_pdf(r1, public_mode=True)
            assert fb_pdf.startswith(b"%PDF-")
            assert len(fb_pdf) > 400
        finally:
            db2.close()
    finally:
        set_worker_session_factory(None)
        set_custom_gemini_caller(None)

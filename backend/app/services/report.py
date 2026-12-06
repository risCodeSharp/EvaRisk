"""Step 6 report builder, source trail, and pure-Python PDF generator (sections 5.8, 5.11, 10, 16)."""
import json
import secrets
import textwrap
from datetime import datetime, timezone

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import (
    Idea, Assessment, AssessmentDimension, RealityFlag,
    Competitor, Offer, PlanItem, ImprovementIdea, StandoutConfig,
    PricingPlan, StartupCost, Test, TestQuestion, TestResponse, TestAnswer, TestResult,
    Source, Insight, FinalSummary, AiReport,
)
from app.services.compare import CompetitorItem, OfferItem, compare_competitors
from app.services.evidence import (
    EvidenceInput,
    cluster_open_text_responses,
    compute_bayesian_proof,
    evaluate_evidence,
)
from app.services.ml_standout import analyze_feature_portfolio
from app.services.pricing import DEFAULT_STARTUP_ITEMS, calculate_pricing, run_monte_carlo_simulation
from app.services.scoring import PotentialInput, score_potential
from app.services.standout import STANDOUT_RULES, StandoutItem, evaluate_standout, format_inr
from app.services.success import calculate_success_rate, overall_confidence


def _pdf_escape(text: str) -> str:
    safe = (
        text.replace("₹", "Rs. ")
        .replace("→", "->")
        .replace("–", "-")
        .replace("—", "-")
        .replace("’", "'")
        .replace("“", '"')
        .replace("”", '"')
    )
    safe = safe.encode("latin-1", errors="replace").decode("latin-1")
    return safe.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)")


def render_summary_pdf(summary: dict) -> bytes:
    """Render a clean multi-page PDF 1.4 summary report without native OS libs."""
    lines: list[tuple[str, bool]] = []
    lines.append((f"EvaRisk Report: {summary['idea_title']}", True))
    lines.append((f"Generated: {summary['generated_at'][:10]} | Rule version: {summary['rule_version']}", False))
    lines.append(("", False))

    h = summary["headline"]
    payback = f"Month {h['payback_month']}" if h["payback_month"] else "Not within 3 years"
    first_profit = f"Month {h['first_profit_month']}" if h["first_profit_month"] else "Not within 3 years"
    lines.append(("HEADLINE NUMBERS", True))
    lines.append((
        f"- Estimated success rate: {h['success_rate']}% ({h['confidence']} confidence) [{h['success_source']}]",
        False,
    ))
    lines.append((f"- Cost to start: Rs. {format_inr(h['cost_to_start'])} [{h['cost_source']}]", False))
    lines.append((f"- Money needed before profit: Rs. {format_inr(h['cash_needed'])} [{h['cost_source']}]", False))
    lines.append((f"- First profit: {first_profit} | Payback: {payback} [{h['cost_source']}]", False))
    lines.append(("", False))

    for sec in summary["sections"]:
        lines.append((f"{sec['title'].upper()} ({sec['source_label']})", True))
        for wrapped in textwrap.wrap(sec["body"], width=86):
            lines.append((wrapped, False))
        lines.append(("", False))

    ml = summary.get("ml_insights") or {}
    if ml:
        lines.append(("AI & ML ANALYTICS SUMMARY", True))
        mc = ml.get("monte_carlo")
        if mc:
            lines.append((
                f"- Monte Carlo ({mc.get('trials', 1000)} runs, {mc.get('risk_label', '')}): "
                f"12m profit {mc.get('break_even_prob_12m', 0)}%, "
                f"24m payback {mc.get('payback_prob_24m', 0)}%, "
                f"P50 M24 cash Rs. {format_inr(mc.get('p50_cash_24m', 0))}, "
                f"P90 cash buffer Rs. {format_inr(mc.get('recommended_cash_buffer', 0))}",
                False,
            ))
        sml = ml.get("standout_ml")
        if sml and sml.get("per_item"):
            lines.append((
                f"- Semantic Differentiation ({sml.get('embedding_mode', '')}): "
                f"ML distinctness {sml.get('ml_novelty_score', 0)}% across {len(sml['per_item'])} feature(s)",
                False,
            ))
        bp = ml.get("bayesian_proof")
        if bp and (bp.get("effective_sample") or 0) > 0:
            lines.append((
                f"- Bayesian Proof Estimate ({bp.get('certainty_label', '')}): "
                f"{bp.get('posterior_mean_pct', 0)}% willingness "
                f"(95% CI {bp.get('ci_low_pct', 0)}%-{bp.get('ci_high_pct', 0)}%, n={bp.get('effective_sample', 0)})",
                False,
            ))
        clusters = ml.get("text_clusters") or []
        if clusters:
            lines.append((
                "- Customer Text Clusters: " + "; ".join(f"{c['theme']} ({c['count']})" for c in clusters[:4]),
                False,
            ))
        lines.append(("", False))

    lines.append(("SOURCES USED", True))
    for src in summary["sources"]:
        url_part = f" ({src['url']})" if src.get("url") else ""
        text = f"Source {src['number']} [{src['kind']}]: {src['title']}{url_part} - {src['used_for']}"
        for wrapped in textwrap.wrap(text, width=86):
            lines.append((wrapped, False))

    lines.append(("", False))
    for wrapped in textwrap.wrap(summary["disclaimer"], width=86):
        lines.append((wrapped, False))

    # Paginate lines (~46 lines per page)
    per_page = 46
    pages = [lines[i:i + per_page] for i in range(0, len(lines), per_page)] or [[("Empty report", False)]]

    objects: list[bytes] = []
    # 1: Catalog, 2: Pages, 3: Font Regular, 4: Font Bold
    font_reg_id = 3
    font_bold_id = 4
    page_ids = []
    content_ids = []
    next_id = 5
    for _ in pages:
        page_ids.append(next_id)
        content_ids.append(next_id + 1)
        next_id += 2

    objects.append(b"1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n")
    kids = " ".join(f"{pid} 0 R" for pid in page_ids)
    objects.append(f"2 0 obj\n<< /Type /Pages /Kids [{kids}] /Count {len(page_ids)} >>\nendobj\n".encode())
    objects.append(b"3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n")
    objects.append(b"4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>\nendobj\n")

    for pid, cid, page_lines in zip(page_ids, content_ids, pages):
        stream_cmds = ["BT", "50 760 Td"]
        for idx, (txt, is_bold) in enumerate(page_lines):
            font = "/F2 11 Tf" if is_bold else "/F1 10 Tf"
            stream_cmds.append(font)
            if idx > 0:
                stream_cmds.append("0 -15 Td")
            stream_cmds.append(f"({_pdf_escape(txt)}) Tj")
        stream_cmds.append("ET")
        stream_bytes = "\n".join(stream_cmds).encode("latin-1", errors="replace")

        objects.append(
            f"{pid} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] "
            f"/Resources << /Font << /F1 {font_reg_id} 0 R /F2 {font_bold_id} 0 R >> >> "
            f"/Contents {cid} 0 R >>\nendobj\n".encode()
        )
        objects.append(
            f"{cid} 0 obj\n<< /Length {len(stream_bytes)} >>\nstream\n".encode()
            + stream_bytes
            + b"\nendstream\nendobj\n"
        )

    out = bytearray(b"%PDF-1.4\n")
    offsets = [0]
    for obj in objects:
        offsets.append(len(out))
        out.extend(obj)

    xref_pos = len(out)
    out.extend(f"xref\n0 {len(offsets)}\n".encode())
    out.extend(b"0000000000 65535 f \n")
    for off in offsets[1:]:
        out.extend(f"{off:010d} 00000 n \n".encode())
    out.extend(
        f"trailer\n<< /Size {len(offsets)} /Root 1 0 R >>\nstartxref\n{xref_pos}\n%%EOF\n".encode()
    )
    return bytes(out)


def build_summary_and_sources(idea: Idea, db: Session, persist: bool = True) -> dict:
    # Step 2: latest assessment (or cautious defaults)
    latest_assess = db.scalars(
        select(Assessment).where(Assessment.idea_id == idea.id).order_by(Assessment.id.desc())
    ).first()
    if latest_assess:
        potential_score = latest_assess.total_score
        potential_band = latest_assess.band
        potential_conf = latest_assess.confidence
        rule_version = latest_assess.rule_version
        market_source = latest_assess.market_source
        dims = db.scalars(
            select(AssessmentDimension).where(AssessmentDimension.assessment_id == latest_assess.id)
        ).all()
        dim_map = {d.name: d.value for d in dims}
        step2_flags = db.scalars(
            select(RealityFlag).where(RealityFlag.assessment_id == latest_assess.id)
        ).all()
    else:
        default_pot = score_potential(PotentialInput())
        potential_score = default_pot.total_score
        potential_band = default_pot.band
        potential_conf = default_pot.confidence
        rule_version = "starting-values"
        market_source = None
        dim_map = default_pot.dimensions
        step2_flags = []

    # Step 3: competitors & offer
    comp_rows = db.scalars(
        select(Competitor).where(Competitor.idea_id == idea.id).order_by(Competitor.id)
    ).all()
    offer_row = db.scalar(select(Offer).where(Offer.idea_id == idea.id))
    cmp_res = compare_competitors(
        [
            CompetitorItem(
                name=c.name, website_url=c.website_url, price=c.price,
                freshness_level=c.freshness_level, delivery_level=c.delivery_level,
                local_sourcing=c.local_sourcing,
            )
            for c in comp_rows
        ],
        OfferItem(
            price=offer_row.price, freshness_level=offer_row.freshness_level,
            delivery_level=offer_row.delivery_level, local_sourcing=offer_row.local_sourcing,
        ) if offer_row else OfferItem(),
    )

    # Step 3b: stand out plan
    plan_rows = db.scalars(
        select(PlanItem).where(PlanItem.idea_id == idea.id).order_by(PlanItem.id)
    ).all()
    lib_ids = [p.library_idea_id for p in plan_rows if p.library_idea_id is not None]
    lib_by_id = {}
    if lib_ids:
        for row in db.scalars(select(ImprovementIdea).where(ImprovementIdea.id.in_(lib_ids))).all():
            lib_by_id[row.id] = row
    cfg = db.scalar(select(StandoutConfig).where(StandoutConfig.idea_id == idea.id))
    standout_items = [
        StandoutItem(
            title=(p.custom_name if p.library_idea_id is None else lib_by_id[p.library_idea_id].title)
            if (p.library_idea_id is None or p.library_idea_id in lib_by_id) else "Stand out",
            points=0 if p.library_idea_id is None or p.library_idea_id not in lib_by_id else lib_by_id[p.library_idea_id].points,
            one_time_cost=p.one_time_cost,
            monthly_cost=p.monthly_cost,
            needs_proof=False if p.library_idea_id is None or p.library_idea_id not in lib_by_id else lib_by_id[p.library_idea_id].needs_proof,
            hard_to_copy=False if p.library_idea_id is None or p.library_idea_id not in lib_by_id else lib_by_id[p.library_idea_id].hard_to_copy,
            proven=p.proven,
            is_custom=p.library_idea_id is None,
        )
        for p in plan_rows
    ]
    standout_res = evaluate_standout(
        standout_items,
        current_score=potential_score,
        one_time_budget=cfg.one_time_budget if cfg else STANDOUT_RULES["default_one_time_budget"],
        monthly_budget=cfg.monthly_budget if cfg else STANDOUT_RULES["default_monthly_budget"],
    )

    # Step 4: pricing plan
    latest_pricing = db.scalars(
        select(PricingPlan).where(PricingPlan.idea_id == idea.id).order_by(PricingPlan.id.desc())
    ).first()
    if latest_pricing:
        cost_rows = db.scalars(
            select(StartupCost).where(StartupCost.pricing_plan_id == latest_pricing.id)
        ).all()
        cost_to_start = sum(c.amount for c in cost_rows)
        pricing_res = calculate_pricing(
            final_price=latest_pricing.final_price,
            cost_per_unit=latest_pricing.cost_per_unit,
            fixed_monthly_cost=latest_pricing.fixed_monthly_cost,
            monthly_growth=latest_pricing.monthly_growth,
            startup_total=cost_to_start,
        )
        monte_carlo = run_monte_carlo_simulation(
            final_price=latest_pricing.final_price,
            cost_per_unit=latest_pricing.cost_per_unit,
            fixed_monthly_cost=latest_pricing.fixed_monthly_cost,
            monthly_growth=latest_pricing.monthly_growth,
            startup_total=cost_to_start,
        )
    else:
        cost_to_start = sum(it["amount"] for it in DEFAULT_STARTUP_ITEMS)
        seed_price = float(latest_assess.price) if latest_assess and latest_assess.price else (float(idea.rough_price) if idea.rough_price else 250.0)
        seed_cost = float(latest_assess.cost_per_unit) if latest_assess and latest_assess.cost_per_unit is not None else round(seed_price * 0.4, 2)
        pricing_res = calculate_pricing(seed_price, seed_cost, 40000.0, 80.0, cost_to_start)
        monte_carlo = run_monte_carlo_simulation(seed_price, seed_cost, 40000.0, 80.0, cost_to_start)

    # Step 5: evidence
    result_rows = {
        r.test_type: r
        for r in db.scalars(select(TestResult).where(TestResult.idea_id == idea.id)).all()
    }
    test_row = db.scalars(select(Test).where(Test.idea_id == idea.id).order_by(Test.id.desc())).first()
    old_proof = int(round(dim_map.get("proof", 30)))
    ev_res = evaluate_evidence(
        EvidenceInput(
            interviews_people=result_rows["interviews"].sample_size if "interviews" in result_rows else None,
            interviews_yes=result_rows["interviews"].positive_count if "interviews" in result_rows else None,
            survey_answers=result_rows["survey"].sample_size if "survey" in result_rows else None,
            survey_would_pay=result_rows["survey"].positive_count if "survey" in result_rows else None,
            waitlist_signups=result_rows["waitlist"].positive_count if "waitlist" in result_rows else None,
            waitlist_target=result_rows["waitlist"].sample_size if "waitlist" in result_rows else 20,
            price_test_accepted_percent=float(result_rows["price_test"].positive_count) if "price_test" in result_rows else None,
        ),
        old_proof_score=old_proof,
    )

    # Step 6: success rate & confidence
    success_rate = calculate_success_rate(
        potential_score=potential_score,
        evidence_score=ev_res.evidence_score if ev_res.has_results else None,
        has_tests=ev_res.has_results,
    )
    confidence = overall_confidence(potential_conf, ev_res.confidence, ev_res.has_results)

    # Collect ML/AI analytics across Steps 4, 5, 7, and Step 8 AI Report
    ml_comp_payload = []
    for c in comp_rows:
        feats = []
        if getattr(c, "features_json", None):
            try:
                parsed = json.loads(c.features_json)
                if isinstance(parsed, list):
                    feats = [str(x).strip() for x in parsed if str(x).strip()]
            except (TypeError, ValueError):
                pass
        ml_comp_payload.append({"name": c.name or "Competitor", "features": feats, "notes": getattr(c, "notes", "") or ""})

    ml_prop_payload = [
        {
            "title": (p.custom_name if p.library_idea_id is None else lib_by_id[p.library_idea_id].title)
            if (p.library_idea_id is None or p.library_idea_id in lib_by_id) else "Stand out",
            "what_to_do": "" if p.library_idea_id is None or p.library_idea_id not in lib_by_id else lib_by_id[p.library_idea_id].what_to_do,
            "one_time_cost": p.one_time_cost,
            "monthly_cost": p.monthly_cost,
            "hard_to_copy": False if p.library_idea_id is None or p.library_idea_id not in lib_by_id else lib_by_id[p.library_idea_id].hard_to_copy,
            "is_custom": p.library_idea_id is None,
        }
        for p in plan_rows
    ]
    standout_ml = analyze_feature_portfolio(
        ml_comp_payload,
        ml_prop_payload,
        current_score=potential_score,
        new_score=standout_res.new_score,
        uniqueness=standout_res.uniqueness,
        one_time_cost=standout_res.one_time_cost,
        monthly_cost=standout_res.monthly_cost,
        one_time_budget=cfg.one_time_budget if cfg else STANDOUT_RULES["default_one_time_budget"],
        monthly_budget=cfg.monthly_budget if cfg else STANDOUT_RULES["default_monthly_budget"],
    )

    survey_row = result_rows.get("survey")
    iv_row = result_rows.get("interviews")
    bayes_tot = survey_row.sample_size if (survey_row and survey_row.sample_size > 0) else (iv_row.sample_size if iv_row else 0)
    bayes_pos = survey_row.positive_count if (survey_row and survey_row.sample_size > 0) else (iv_row.positive_count if iv_row else 0)
    friend_tot = 0
    text_clusters: list[dict] = []
    if test_row:
        valid_resps = db.scalars(
            select(TestResponse).where(
                TestResponse.test_id == test_row.id,
                TestResponse.is_spam == False,  # noqa: E712
                TestResponse.screened_out == False,  # noqa: E712
            )
        ).all()
        friend_tot = sum(1 for r in valid_resps if getattr(r, "is_friend", False))
        open_qids = [
            q.id for q in db.scalars(select(TestQuestion).where(TestQuestion.test_id == test_row.id)).all()
            if q.question_type == "short_text"
        ]
        valid_rids = [r.id for r in valid_resps]
        if open_qids and valid_rids:
            open_texts = [
                a.answer_text
                for a in db.scalars(
                    select(TestAnswer).where(TestAnswer.question_id.in_(open_qids), TestAnswer.response_id.in_(valid_rids))
                ).all()
            ]
            text_clusters = cluster_open_text_responses(open_texts)

    bayesian_proof = compute_bayesian_proof(
        bayes_pos,
        bayes_tot,
        friend_positive=min(friend_tot, bayes_pos),
        friend_total=min(friend_tot, bayes_tot),
    )

    latest_ai_rep = db.scalars(
        select(AiReport).where(AiReport.idea_id == idea.id).order_by(AiReport.id.desc())
    ).first()
    ai_report_meta = (
        {
            "report_id": latest_ai_rep.id,
            "status": latest_ai_rep.status,
            "depth": latest_ai_rep.depth,
            "model_name": latest_ai_rep.model_name,
            "generated_at": latest_ai_rep.generated_at.isoformat() if latest_ai_rep.generated_at else None,
            "share_token": latest_ai_rep.share_token,
        }
        if latest_ai_rep
        else None
    )

    ml_insights = {
        "monte_carlo": monte_carlo,
        "standout_ml": standout_ml,
        "bayesian_proof": bayesian_proof,
        "text_clusters": text_clusters,
        "ai_report": ai_report_meta,
    }
    ml_insights_json = json.dumps(ml_insights, sort_keys=True)

    now_dt = datetime.now(timezone.utc)
    # Build numbered source trail
    raw_sources = [
        {
            "number": 1,
            "kind": "your input",
            "title": f"Step 1 details for {idea.title}",
            "url": None,
            "retrieved_at": idea.updated_at or now_dt,
            "used_for": "Idea description, customer, problem, and location",
        },
        {
            "number": 2,
            "kind": "rule",
            "title": f"Potential scoring formula ({rule_version})",
            "url": None,
            "retrieved_at": latest_assess.created_at if latest_assess else now_dt,
            "used_for": f"Potential score ({potential_score} {potential_band}) and 5 dimensions",
        },
        {
            "number": 3,
            "kind": "competitor website" if market_source and market_source.startswith("http") else "your input",
            "title": market_source or "Step 3 competitor comparison",
            "url": market_source if market_source and market_source.startswith("http") else None,
            "retrieved_at": now_dt,
            "used_for": f"Comparison verdict ({cmp_res.verdict}) and typical market price",
        },
        {
            "number": 4,
            "kind": "rule",
            "title": "Break-even, cash needed, and payback timeline formula",
            "url": None,
            "retrieved_at": latest_pricing.created_at if latest_pricing else now_dt,
            "used_for": f"Start-up cost ₹{format_inr(cost_to_start)}, break-even, first profit, payback",
        },
        {
            "number": 5,
            "kind": "test",
            "title": test_row.title if test_row else "Step 5 real-world tests",
            "url": None,
            "retrieved_at": test_row.created_at if test_row else now_dt,
            "used_for": f"Evidence score ({ev_res.evidence_score if ev_res.has_results else 'not tested'})",
        },
        {
            "number": 6,
            "kind": "rule",
            "title": f"Estimated success rate formula ({rule_version})",
            "url": None,
            "retrieved_at": now_dt,
            "used_for": f"Overall estimated success rate ({success_rate}%)",
        },
    ]

    seen_urls = {s["url"] for s in raw_sources if s.get("url")}
    for comp in comp_rows:
        if comp.website_url and comp.website_url not in seen_urls:
            seen_urls.add(comp.website_url)
            raw_sources.append({
                "number": len(raw_sources) + 1,
                "kind": "competitor website",
                "title": comp.name or comp.website_url,
                "url": comp.website_url,
                "retrieved_at": now_dt,
                "used_for": "Competitor price and offer comparison",
            })

    saved_web_sources = db.scalars(
        select(Source).where(
            Source.idea_id == idea.id,
            Source.kind == "competitor website",
        ).order_by(Source.id)
    ).all()
    for ws in saved_web_sources:
        if ws.url and ws.url not in seen_urls:
            seen_urls.add(ws.url)
            raw_sources.append({
                "number": len(raw_sources) + 1,
                "kind": ws.kind,
                "title": ws.title,
                "url": ws.url,
                "retrieved_at": ws.retrieved_at,
                "used_for": ws.used_for,
            })

    wins = [p.label for p in cmp_res.points if p.status == "win"]
    losses = [p.label for p in cmp_res.points if p.status == "loss"]
    promises = [it.title for it in standout_items]
    all_risks = (
        [f.message for f in step2_flags]
        + [f.message for f in cmp_res.flags]
        + [f.message for f in ev_res.flags]
    )

    loc_txt = (
        ""
        if (idea.city or "").strip() and (idea.city or "").strip().lower() in (idea.who_for or "").lower()
        else (
            " sold online anywhere"
            if str(idea.reach or "").strip().lower() == "online anywhere"
            else f" in {idea.city or 'your city'}"
        )
    )
    prob_clean = (idea.problem or "customer need").strip().rstrip(".")
    sections = [
        {
            "key": "idea",
            "title": "1. The idea",
            "body": (
                f"{idea.idea_text or idea.title} For {idea.who_for or 'target customers'}"
                f"{loc_txt}. Problem solved: {prob_clean}."
            ),
            "source_label": "Source 1",
        },
        {
            "key": "why_it_can_work",
            "title": "2. Why it can work",
            "body": (
                f"Potential score is {potential_score} ({potential_band}, {potential_conf} confidence). "
                f"With your Stand out plan, projected potential reaches {standout_res.new_score} "
                f"(uniqueness {standout_res.uniqueness}/95)."
            ),
            "source_label": "Source 2",
        },
        {
            "key": "competitors",
            "title": "3. Competitors",
            "body": (
                f"Comparison verdict: {cmp_res.verdict}. "
                f"Wins: {', '.join(wins) if wins else 'none yet'}. "
                f"Losses: {', '.join(losses) if losses else 'none'}. "
                f"Typical market price: ₹{format_inr(cmp_res.typical_market_price or 180)}."
            ),
            "source_label": "Source 3",
        },
        {
            "key": "promise_to_customers",
            "title": "4. Promise to customers",
            "body": (
                f"Planned price ₹{format_inr(latest_pricing.final_price if latest_pricing else 250)} "
                f"(profit/unit ₹{format_inr(pricing_res.profit_per_unit)}). "
                f"Differentiators: {', '.join(promises) if promises else 'none chosen in Step 4 yet'}."
            ),
            "source_label": "Source 4",
        },
        {
            "key": "test_results",
            "title": "5. Test results",
            "body": (
                f"Evidence score is {ev_res.evidence_score} ({ev_res.band}, {ev_res.confidence} confidence). "
                + "; ".join(
                    f"{ {'interviews': 'Interviews', 'survey': 'Survey', 'waitlist': 'Waitlist', 'price_test': 'Price test'}.get(s.test_type, s.test_type) }: {s.summary}"
                    for s in ev_res.statuses
                    if s.has_results
                )
                if ev_res.has_results
                else "No real-world test results recorded yet. Success rate uses 80% of the potential score."
            ),
            "source_label": "Source 5",
        },
        {
            "key": "risks_and_next_step",
            "title": "6. Risks and next step",
            "body": (
                ("Warnings to watch: " + " ".join(all_risks) + " ") if all_risks else "No major reality-check warnings fired. "
            )
            + (
                f"Break-even requires {pricing_res.break_even_units} units/month; keep start-up costs within ₹{format_inr(cost_to_start)}."
                if not pricing_res.impossible
                else "Raise your price above cost per unit before launching."
            ),
            "source_label": "Source 6",
        },
    ]

    share_token = None
    if persist:
        db.query(Insight).filter(Insight.idea_id == idea.id).delete(synchronize_session=False)
        db.query(Source).filter(Source.idea_id == idea.id).delete(synchronize_session=False)
        db.flush()

        source_id_by_num = {}
        for s in raw_sources:
            row = Source(
                idea_id=idea.id,
                kind=s["kind"],
                title=s["title"][:200],
                url=s["url"],
                retrieved_at=s["retrieved_at"],
                used_for=s["used_for"][:250],
            )
            db.add(row)
            db.flush()
            source_id_by_num[s["number"]] = row.id

        for idx, sec in enumerate(sections, start=1):
            db.add(Insight(
                idea_id=idea.id,
                step=idx,
                text=sec["body"],
                rule_code=sec["key"],
                source_id=source_id_by_num.get(idx),
            ))

        prev_summary = db.scalars(
            select(FinalSummary).where(FinalSummary.idea_id == idea.id).order_by(FinalSummary.id.desc())
        ).first()
        changed = (
            prev_summary is None
            or prev_summary.success_rate != success_rate
            or prev_summary.cost_to_start != cost_to_start
            or prev_summary.cash_needed != pricing_res.cash_needed
            or prev_summary.first_profit_month != pricing_res.first_profit_month
            or prev_summary.payback_month != pricing_res.payback_month
            or prev_summary.confidence != confidence
        )
        if changed:
            if prev_summary and prev_summary.share_token:
                share_token = prev_summary.share_token
                prev_summary.share_token = None
                db.flush()
            else:
                share_token = secrets.token_urlsafe(12)

            db.add(FinalSummary(
                idea_id=idea.id,
                success_rate=success_rate,
                cost_to_start=cost_to_start,
                cash_needed=pricing_res.cash_needed,
                first_profit_month=pricing_res.first_profit_month,
                payback_month=pricing_res.payback_month,
                confidence=confidence,
                share_token=share_token,
                ml_insights_json=ml_insights_json,
            ))
        else:
            share_token = prev_summary.share_token
            prev_summary.ml_insights_json = ml_insights_json
        idea.current_step = 7
        idea.status = "finished"
        db.commit()

    # Build chronological iteration history (Step 2 assessments + Step 6 final summaries)
    all_assess = db.scalars(
        select(Assessment).where(Assessment.idea_id == idea.id).order_by(Assessment.id.asc())
    ).all()
    all_sums = db.scalars(
        select(FinalSummary).where(FinalSummary.idea_id == idea.id).order_by(FinalSummary.id.asc())
    ).all()
    history_entries = []
    prev_pot = None
    for a in all_assess:
        history_entries.append({
            "kind": "potential",
            "label": f"Step 2 Potential ({a.band})",
            "score": a.total_score,
            "delta": (a.total_score - prev_pot) if prev_pot is not None else None,
            "confidence": a.confidence,
            "detail": f"Rule: {a.rule_version}",
            "created_at": a.created_at.isoformat(),
        })
        prev_pot = a.total_score
    prev_sr = None
    for fs in all_sums:
        history_entries.append({
            "kind": "summary",
            "label": "Step 6 Success Rate",
            "score": fs.success_rate,
            "delta": (fs.success_rate - prev_sr) if prev_sr is not None else None,
            "confidence": fs.confidence,
            "detail": f"Cost ₹{format_inr(fs.cost_to_start)}",
            "created_at": fs.created_at.isoformat(),
        })
        prev_sr = fs.success_rate
    history_entries.sort(key=lambda x: x["created_at"], reverse=True)

    return {
        "idea_id": idea.id,
        "idea_title": idea.title,
        "business_type": idea.business_type or "Other",
        "rule_version": rule_version,
        "generated_at": now_dt.isoformat(),
        "share_token": share_token,
        "disclaimer": (
            "Estimate only: this success rate and financial timeline come from your inputs and written rules, "
            "not from an AI model, and are not financial or legal advice."
        ),
        "headline": {
            "success_rate": success_rate,
            "confidence": confidence,
            "potential_score": potential_score,
            "evidence_score": ev_res.evidence_score if ev_res.has_results else None,
            "has_tests": ev_res.has_results,
            "cost_to_start": cost_to_start,
            "cash_needed": pricing_res.cash_needed if pricing_res.cash_needed is not None else cost_to_start,
            "first_profit_month": pricing_res.first_profit_month,
            "payback_month": pricing_res.payback_month,
            "success_source": "Source 6",
            "cost_source": "Source 4",
        },
        "sections": sections,
        "sources": [
            {
                "number": s["number"],
                "kind": s["kind"],
                "title": s["title"],
                "url": s["url"],
                "retrieved_at": s["retrieved_at"].isoformat() if isinstance(s["retrieved_at"], datetime) else str(s["retrieved_at"]),
                "used_for": s["used_for"],
            }
            for s in raw_sources
        ],
        "score_history": history_entries,
        "ml_insights": ml_insights,
    }

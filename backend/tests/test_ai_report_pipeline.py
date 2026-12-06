"""Tests for Phases 2–6 & 8–10: validator anti-hallucination, 5-call pipeline, retry/fallback & hashing."""
import json

from app.models import AiReport, AiReportSection
from app.services.ai_report import (
    PROMPT_VERSION,
    estimate_cost_usd_inr,
    regenerate_report_selective,
    regenerate_single_chapter,
    set_custom_gemini_caller,
    start_report_generation,
)
from app.services.fact_pack import prepare_report_fact_pack
from app.services.report_validator import CHAPTER_META, build_fallback_section, validate_generated_section
from tests.conftest import signup
from tests.test_summary_and_compare import _create_full_demo_idea


def _get_test_db():
    from app.database import get_db
    from app.main import app

    return next(app.dependency_overrides[get_db]())


def test_validator_rejects_hallucinated_numbers_quotes_verdict_and_missing_citations(client):
    h = signup(client, "val@example.com")
    idea_id = _create_full_demo_idea(client, h, title="FreshVeggies Hub")

    db = _get_test_db()
    try:
        pack = prepare_report_fact_pack(idea_id, db)

        # 1. Hallucinated rupee amount & missing fact_ids
        bad_num = {
            "section_id": "ch1_executive_summary",
            "headline": "Go recommendation backed by strong ₹4,50,000 projected reserve",
            "blocks": [
                {"type": "paragraph", "text": "Deterministic verdict is Go with ₹99,500 monthly savings and 78% success rate.", "fact_ids": ["F_VERDICT"]},
            ],
            "data_gaps": [],
            "next_action": "Launch small pilot in Guwahati.",
        }
        ok, _, errs = validate_generated_section(
            bad_num, expected_section_id="ch1_executive_summary", chapter_number=1, fact_pack=pack, min_words=5
        )
        assert not ok
        assert any("Unsupported numeric claim" in e for e in errs)

        # 2. Fabricated customer quote
        bad_quote = {
            "section_id": "ch8_customer_validation",
            "headline": "Validation survey insights and buyer feedback",
            "blocks": [
                {"type": "paragraph", "text": 'Strangers praised us: "I will definitely subscribe for three years starting Monday morning!"', "fact_ids": ["F_TEST_EVIDENCE_SCORE"]},
            ],
            "data_gaps": [],
            "next_action": "Collect 10 more interviews.",
        }
        ok2, _, errs2 = validate_generated_section(
            bad_quote, expected_section_id="ch8_customer_validation", chapter_number=8, fact_pack=pack, min_words=5
        )
        assert not ok2
        assert any("Unverified quoted statement" in e for e in errs2)

        # 3. Contradictory verdict when Fact Pack verdict is Go
        bad_verdict = {
            "section_id": "ch1_executive_summary",
            "headline": "Executive Summary recommendation overview",
            "blocks": [
                {"type": "paragraph", "text": "The verdict: Pivot away immediately despite deterministic Go score of 78%.", "fact_ids": ["F_VERDICT", "F_SUCCESS_RATE"]},
            ],
            "data_gaps": [],
            "next_action": "Review risks.",
        }
        ok3, _, errs3 = validate_generated_section(
            bad_verdict, expected_section_id="ch1_executive_summary", chapter_number=1, fact_pack=pack, min_words=5
        )
        assert not ok3
        assert any("Contradicts deterministic verdict" in e for e in errs3)

        # 4. Missing fact_ids on numeric block
        missing_cid = {
            "section_id": "ch6_unit_economics_financials",
            "headline": "Pricing and unit profitability check",
            "blocks": [
                {"type": "paragraph", "text": "Selling price is ₹250 with break-even at 400 units and 40.0% gross margin.", "fact_ids": []},
            ],
            "data_gaps": [],
            "next_action": "Confirm packaging vendor.",
        }
        ok4, _, errs4 = validate_generated_section(
            missing_cid, expected_section_id="ch6_unit_economics_financials", chapter_number=6, fact_pack=pack, min_words=5
        )
        assert not ok4
        assert any("without citing any fact_ids" in e for e in errs4)

        # 4b. Raw F_* token leaked into prose & filler / title-echo headline rejected
        leaked = {
            "section_id": "ch4_competitor_landscape",
            "headline": "Competitor Landscape & Positioning",
            "blocks": [
                {"type": "paragraph", "text": "Your price works perfectly as shown by F_PRICE_FINAL across the market.", "fact_ids": ["F_PRICE_FINAL"]},
            ],
            "data_gaps": [],
            "next_action": None,
        }
        ok4b, _, errs4b = validate_generated_section(
            leaked, expected_section_id="ch4_competitor_landscape", chapter_number=4, fact_pack=pack, min_words=5
        )
        assert not ok4b
        assert any("restates chapter title" in e for e in errs4b)
        assert any("raw Fact Pack ID" in e for e in errs4b)
        assert any("filler" in e for e in errs4b)

        # 5. All 10 deterministic fallback chapters pass validator!
        for ch_num in range(1, 11):
            sec_id_exp, _ = CHAPTER_META[ch_num]
            fb = build_fallback_section(ch_num, pack).model_dump()
            ok5, _, errs5 = validate_generated_section(
                fb, expected_section_id=sec_id_exp, chapter_number=ch_num, fact_pack=pack, min_words=10
            )
            assert ok5, f"Fallback Ch {ch_num} failed validation: {errs5}"
    finally:
        db.close()


def test_five_call_pipeline_retry_fallback_cache_and_cost(client):
    h = signup(client, "pipe@example.com")
    idea_id = _create_full_demo_idea(client, h, title="TeaBox Express")

    call_log = []

    def mock_gemini(call_spec, system_prompt, user_prompt, model_name, max_tokens, thinking_budget):
        c_idx = call_spec["call_index"]
        call_log.append((c_idx, "CRITICAL_FIX_REQUIRED" in user_prompt))

        # Parse fact_pack out of prompt to construct honest grounded prose!
        # Simulate: Call 2 fails validation first time with hallucinated number, succeeds on retry!
        # Simulate: Call 3 ALWAYS returns hallucinated rupees twice -> must fallback chapters 5 & 6 cleanly!
        sections = []
        target_chapters = call_spec["chapters"]
        # If retry requested on failed chapter subset, read sections_to_write from INSTRUCTIONS_JSON
        inst_part = user_prompt.split("INSTRUCTIONS_JSON:\n", 1)[1].split("\n\nREAD_ONLY_FACT_PACK_JSON:", 1)[0]
        inst = json.loads(inst_part)
        requested_chs = [s["chapter_number"] for s in inst["sections_to_write"]]

        is_retry = "CRITICAL_FIX_REQUIRED" in user_prompt
        for ch in requested_chs:
            sec_id, title = CHAPTER_META[ch]
            if c_idx == 2 and ch == 3 and not is_retry:
                # Hallucinate 99,999 rupees on first attempt of Call 2 Ch 3
                sections.append({
                    "section_id": sec_id,
                    "headline": "Market potential inflated claim",
                    "blocks": [{"type": "paragraph", "text": "Market budget is ₹99,999 across 76/95 potential score.", "fact_ids": ["F_SCORE_POTENTIAL"]}],
                    "data_gaps": [],
                    "next_action": "Validate demand.",
                })
                continue
            if c_idx == 3:
                # Persistent hallucination in Call 3 -> forces fallback after 1 retry
                sections.append({
                    "section_id": sec_id,
                    "headline": "Invented revenue numbers",
                    "blocks": [{"type": "paragraph", "text": "Projected revenue is ₹88,88,888 with 92% net margin.", "fact_ids": ["F_PRICE_FINAL"]}],
                    "data_gaps": [],
                    "next_action": "Review pricing.",
                })
                continue

            verdict_prefix = "Verdict is Go (78% estimated success rate). " if ch == 1 else ""
            derived_txt = "Need 2,000 prospects monthly across ₹1,30,000 budget cap (₹80,000 cash gap). "
            sections.append({
                "section_id": sec_id,
                "headline": f"{title}: ₹250 price and 76/100 potential score",
                "blocks": [
                    {
                        "type": "paragraph",
                        "text": (
                            f"{verdict_prefix}Potential score stands at 76/100 and selling price is ₹250 with cash needed ₹2,10,000. "
                            f"{derived_txt}"
                            f"Founders in chapter {ch} should validate unit acquisition pace carefully before hiring or expanding inventory. "
                            "Tracking weekly customer conversations and retention separates durable local brands from early cash burn. "
                            "Before committing any long-term leases, payroll hires, or bulk packaging orders, collect paid pre-orders "
                            "and verify repeat usage across independent neighborhood cohorts. Document exact fulfillment bottlenecks, "
                            "delivery reliability, customer support load, and net contribution margin after every single pilot batch "
                            "so operational decisions rest on observed cash collection rather than optimistic projections or vanity inquiries. "
                            "Compare actual conversion speed against break-even volume weekly and adjust acquisition channels early when response rates soften."
                        ),
                        "fact_ids": ["F_VERDICT", "F_SUCCESS_RATE", "F_SCORE_POTENTIAL", "F_PRICE_FINAL", "F_CASH_NEEDED", "F_DERIVED_BUDGET_CAP", "F_DERIVED_FUNDING_GAP"],
                    }
                ],
                "data_gaps": ["Step 6 monthly expense rows not saved yet."] if ch == 1 else [],
                "next_action": "Complete remaining validation checks." if ch in {1, 10} else None,
            })
        return {"sections": sections}, {"input_tokens": 1200, "output_tokens": 450, "thinking_tokens": 150}

    db = _get_test_db()
    try:
        from app.models import Idea, User

        idea = db.get(Idea, idea_id)
        user = db.query(User).filter(User.email == "pipe@example.com").one()

        set_custom_gemini_caller(mock_gemini)
        rep1, reused1 = start_report_generation(
            idea, user.id, db, depth="standard", language="English", model_tier="flash", sync=True
        )
        assert reused1 is False
        assert rep1.status == "completed"
        assert rep1.prompt_version == PROMPT_VERSION
        assert rep1.input_tokens > 0
        assert rep1.output_tokens > 0
        assert rep1.thinking_tokens > 0
        assert rep1.estimated_cost_usd > 0
        assert rep1.estimated_cost_inr > 0
        assert rep1.retries >= 2  # Call 2 retried once + Call 3 retried once

        # Inspect persisted sections: Ch 3 succeeded on retry (not fallback), Ch 5 & 6 became deterministic fallback!
        secs = db.query(AiReportSection).filter(AiReportSection.ai_report_id == rep1.id).order_by(AiReportSection.chapter_number).all()
        assert len(secs) == 10
        assert secs[2].is_fallback is False  # Ch 3 recovered via retry!
        assert secs[4].is_fallback is True   # Ch 5 fallback!
        assert secs[5].is_fallback is True   # Ch 6 fallback!

        # Hash cache hit on repeat generate (zero new Gemini calls!)
        pre_calls = len(call_log)
        rep2, reused2 = start_report_generation(
            idea, user.id, db, depth="standard", language="English", model_tier="flash", sync=True
        )
        assert reused2 is True
        assert rep2.id == rep1.id
        assert len(call_log) == pre_calls

        # Changing city makes fact pack hash change -> selective regen only reruns affected calls!
        idea.city = "Guwahati"
        db.commit()
        pre_regen_calls = len(call_log)
        rep3 = regenerate_report_selective(idea, rep1, user.id, db, scope="affected", sync=True)
        assert rep3.id != rep1.id
        assert rep3.report_version == rep1.report_version + 1
        assert len(call_log) > pre_regen_calls

        # Single chapter regeneration works independently
        pre_single = len(call_log)
        rep3_after = regenerate_single_chapter(idea, rep3, "ch2_business_founder_fit", user.id, db)
        assert len(call_log) == pre_single + 1
        assert rep3_after.id == rep3.id

        # Brief depth limits report to 5 high-signal chapters across 3 calls (no shrinking)
        pre_brief_calls = len(call_log)
        rep_brief, reused_b = start_report_generation(
            idea, user.id, db, depth="brief", language="English", model_tier="flash", sync=True
        )
        assert not reused_b
        brief_secs = db.query(AiReportSection).filter(AiReportSection.ai_report_id == rep_brief.id).order_by(AiReportSection.chapter_number).all()
        assert len(brief_secs) == 5
        assert [s.chapter_number for s in brief_secs] == [1, 3, 6, 8, 10]
        assert len(call_log) > pre_brief_calls

        # Cost helper sanity check (Gemini 2.5 Flash: $0.30/1M in, $2.50/1M out+think)
        usd, inr = estimate_cost_usd_inr("gemini-2.5-flash", 1_000_000, 100_000, 100_000)
        assert round(usd, 2) == 0.80  # 0.30 + 0.2 * 2.50
        assert inr > 70.0
    finally:
        set_custom_gemini_caller(None)
        db.close()


def test_validator_commercial_terms_duty_split_risk_integrity_and_pdf_appendix_completeness(client):
    import re
    from datetime import datetime, timezone
    from app.models import Assessment, Offer, OperatingExpense, PricingPlan, StartupCost
    from app.services.report_pdf import _render_burn_svg, build_report_html

    h = signup(client, "strict_checks@example.com")
    r = client.post(
        "/api/ideas",
        headers=h,
        json={
            "title": "SpeakWell Cohort",
            "business_type": "Education",
            "revenue_model": "Per cohort seat",
            "rough_price": 2500,
            "experience": "None",
            "team": "Alone",
            "hours_band": "10 to 20",
            "budget_band": "Under 50,000",
        },
    )
    idea_id = r.json()["id"]

    db = _get_test_db()
    try:
        db.add(Assessment(idea_id=idea_id, price=2500, cost_per_unit=500, budget=50000, customers_per_month=35, buy_share=2, competition="few", proof="idea", market_price=2350, total_score=62, band="Worth testing", confidence="Medium"))
        db.add(Offer(idea_id=idea_id, price=2500))
        pp = PricingPlan(idea_id=idea_id, pricing_model="services", quality_option="standard", final_price=2500, cost_per_unit=500, fixed_monthly_cost=29500, monthly_growth=5, break_even_units=15, payback_month=9, cash_needed=159000)
        db.add(pp)
        db.flush()
        db.add(StartupCost(pricing_plan_id=pp.id, item="Equipment", amount=130000, source="Owner"))
        db.add_all([
            OperatingExpense(idea_id=idea_id, category="rent", name="Home fiber internet", quantity=1, unit_cost=2000, requirement="Dual ISP"),
            OperatingExpense(idea_id=idea_id, category="team", name="Part-time Associate", quantity=1, unit_cost=15000, requirement="CRM seat"),
            OperatingExpense(idea_id=idea_id, category="server", name="Cloud hosting", quantity=1, unit_cost=4500, requirement="Managed DB"),
            OperatingExpense(idea_id=idea_id, category="other", name="Digital ads", quantity=1, unit_cost=8000, requirement="Ads"),
        ])
        db.commit()

        pack = prepare_report_fact_pack(idea_id, db)

        # 1. Reject inferred 'subscription' and 'tier' when absent from Fact Pack
        bad_terms = {
            "section_id": "ch5_mvp_differentiation_roadmap",
            "headline": "Cohort pilot priced at ₹2,500 without differentiators",
            "blocks": [
                {"type": "paragraph", "text": "Your ₹2,500 monthly subscription uses an unvalidated tier model.", "fact_ids": ["F_PRICE_FINAL"]},
            ],
            "data_gaps": [],
            "next_action": None,
        }
        ok_t, _, errs_t = validate_generated_section(
            bad_terms, expected_section_id="ch5_mvp_differentiation_roadmap", chapter_number=5, fact_pack=pack, min_words=5
        )
        assert not ok_t
        assert any("unrecorded commercial term" in e.lower() for e in errs_t)

        # 2. Reject unrecorded Chapter 2 duty split & 'an live' grammar slip
        bad_duty = {
            "section_id": "ch2_business_founder_fit",
            "headline": "Solo founder at 10 to 20 hrs/wk faces budget gap",
            "blocks": [
                {"type": "paragraph", "text": "This is an live cohort where the founder delivers sessions while the associate handles outreach.", "fact_ids": ["F_FOUNDER_TEAM"]},
            ],
            "data_gaps": [],
            "next_action": None,
        }
        ok_d, _, errs_d = validate_generated_section(
            bad_duty, expected_section_id="ch2_business_founder_fit", chapter_number=2, fact_pack=pack, min_words=5
        )
        assert not ok_d
        assert any("grammar" in e.lower() for e in errs_d)
        assert any("unrecorded founder/staff duties" in e.lower() for e in errs_d)

        # 3. Reject swapped risk triggers in Chapter 9
        fp_solo = next(rk for rk in pack["risks"] if rk["code"] == "SOLO_FOUNDER_CAPACITY")
        bad_risk_tbl = {
            "section_id": "ch9_risk_register",
            "headline": f"{len(pack['risks'])} key execution risks tracked before launch",
            "blocks": [
                {
                    "type": "table",
                    "headers": ["Risk", "Severity", "Likelihood", "Trigger Condition", "Mitigation"],
                    "rows": [
                        [
                            "Solo Founder Capacity",
                            fp_solo["severity"],
                            fp_solo["likelihood"],
                            "Cash balance drops below 2 months burn before first profit",  # Swapped from FUNDING_GAP!
                            "Limit weekly batches.",
                        ]
                    ],
                    "fact_ids": ["F_RISK_1"],
                }
            ],
            "data_gaps": [],
            "next_action": None,
        }
        ok_r, _, errs_r = validate_generated_section(
            bad_risk_tbl, expected_section_id="ch9_risk_register", chapter_number=9, fact_pack=pack, min_words=5
        )
        assert not ok_r
        assert any("swapped trigger" in e.lower() for e in errs_r)

        # 4. Verify PDF HTML renders ALL >40 cited references in Appendix & caps inline citations <= 3
        all_fids = list((pack.get("facts") or {}).keys())
        # Add deterministic extra facts if needed so we exceed 40 distinct cited fact IDs cleanly
        while len(all_fids) < 50:
            k = f"F_EXTRA_REF_{len(all_fids) + 1}"
            pack["facts"][k] = {"label": f"Extra metric {k}", "display": "₹100", "source_step": "Step 5"}
            all_fids.append(k)

        fake_sections = []
        idx_cursor = 0
        for ch_n in range(1, 11):
            sec_id, title = CHAPTER_META[ch_n]
            blocks = []
            for b_i in range(2):
                slice_fids = all_fids[idx_cursor : idx_cursor + 3]
                idx_cursor += 3
                if b_i == 0:
                    # Pass 5 fids on first block of Ch 1 to assert renderer caps inline chips to [:3]!
                    slice_fids = all_fids[0:5] if ch_n == 1 else slice_fids
                blocks.append({"type": "paragraph", "text": f"Verified analysis block {b_i} for {title}.", "fact_ids": slice_fids})
            fake_sections.append({
                "section_id": sec_id,
                "chapter_number": ch_n,
                "title": title,
                "headline": f"Ch {ch_n}: 62/100 potential check",
                "blocks": blocks,
                "data_gaps": [],
                "next_action": None,
                "is_fallback": False,
                "word_count": 20,
            })

        dummy_rep = AiReport(
            id=999,
            idea_id=idea_id,
            user_id=1,
            report_version=1,
            depth="brief",
            language="English",
            model_name="gemini-3.5-flash",
            data_hash="abc123def456",
            generated_at=datetime.now(timezone.utc),
        )
        html_out = build_report_html(
            dummy_rep,
            {"sections": fake_sections, "methodology_disclaimer": "Deterministic math."},
            pack,
        )
        cited_tokens = [m.group(1) for m in re.finditer(r'<sup class="ref-sup">\[([^\]]+)\]</sup>', html_out)]
        # Each inline citation list must have <= 3 items!
        assert all(len([x.strip() for x in grp.split(",")]) <= 3 for grp in cited_tokens)
        max_cited = max(int(x.strip()) for grp in cited_tokens for x in grp.split(","))
        assert max_cited > 40  # Confirm we tested beyond old [:40] truncation limit
        appendix_nums = {int(m.group(1)) for m in re.finditer(r"<tr><td><strong>\[(\d+)\]</strong></td>", html_out)}
        for grp in cited_tokens:
            for n in grp.split(","):
                assert int(n.strip()) in appendix_nums

        # Sources table uses S1..S6 and Burn SVG does not mix in Stated Budget Cap
        assert "<strong>S1</strong>" in html_out
        assert "Source 1" not in html_out
        burn_svg = _render_burn_svg(pack["expenses"])
        assert "Stated Budget Cap" not in burn_svg
    finally:
        db.close()


def test_detailed_option_a_tables_takeaways_and_cash_curve(client):
    from datetime import datetime, timezone
    from app.models import Assessment, Competitor, Offer, PlanItem, PricingPlan, StartupCost, Test, TestQuestion, TestResponse
    from app.services.report_pdf import build_report_html
    from app.services.report_validator import build_detailed_addendum_blocks, validate_table_takeaway

    h = signup(client, "opt_a_detailed@example.com")
    r = client.post(
        "/api/ideas",
        headers=h,
        json={
            "title": "Urban Meal Prep",
            "business_type": "Other",
            "revenue_model": "Per meal box",
            "rough_price": 200,
            "experience": "None",
            "team": "Alone",
            "hours_band": "10 to 20",
            "budget_band": "Under 50,000",
        },
    )
    idea_id = r.json()["id"]

    db = _get_test_db()
    try:
        db.add(Assessment(idea_id=idea_id, price=200, cost_per_unit=100, budget=50000, customers_per_month=40, buy_share=5, competition="few", proof="idea", market_price=190, total_score=66, band="Worth testing", confidence="Medium"))
        db.add(Offer(idea_id=idea_id, price=200))
        db.add(Competitor(idea_id=idea_id, name="Rival One", price=190, features_json='["Daily menu"]'))
        pp = PricingPlan(idea_id=idea_id, pricing_model="products", quality_option="standard", final_price=200, cost_per_unit=100, fixed_monthly_cost=15000, monthly_growth=30, break_even_units=150, payback_month=8, cash_needed=95000)
        db.add(pp)
        db.flush()
        db.add(StartupCost(pricing_plan_id=pp.id, item="Kitchen equipment", amount=40000, source="Owner"))
        db.add(StartupCost(pricing_plan_id=pp.id, item="Packaging", amount=15000, source="Owner"))
        db.commit()

        # 1. Sparse data: 1 rival, 0 differentiators, 0 responses -> Sec 1 & 4 built; Sec 2 & 3 skipped!
        pack_sparse = prepare_report_fact_pack(idea_id, db, {"depth": "detailed"})
        assert len(pack_sparse["pricing"]["cash_curve_36"]) == 36
        assert len(pack_sparse["pricing"]["price_sensitivity"]) == 5  # -20%, -10%, 0%, +10%, +20%

        adds_sparse = build_detailed_addendum_blocks(pack_sparse)
        keys_sparse = {a["table_key"] for a in adds_sparse}
        assert {"ch6_timeline_milestones", "ch6_price_sensitivity", "ch6_funding_levers", "ch10_gate_matrix"}.issubset(keys_sparse)
        assert "ch4_competitor_matrix" not in keys_sparse
        assert "ch5_differentiation_roadmap" not in keys_sparse
        assert "ch8_question_audit" not in keys_sparse

        # Verify price sensitivity table holds note about demand
        ps_item = next(a for a in adds_sparse if a["table_key"] == "ch6_price_sensitivity")
        assert "demand may change" in (ps_item["block"].get("note") or "").lower()

        # 2. Takeaway validator: <=30 words, 2+ fact_ids, grounded numbers
        ok_good, clean_tw, valid_fids, errs_good = validate_table_takeaway(
            "Price at ₹200 earns 50% margin; cutting 20% raises break-even load.",
            ["F_PRICE_FINAL", "F_PRICE_MARGIN_PCT"],
            pack_sparse,
        )
        assert ok_good, errs_good
        assert len(valid_fids) == 2

        ok_long, _, _, errs_long = validate_table_takeaway("word " * 32, ["F_PRICE_FINAL", "F_PRICE_MARGIN_PCT"], pack_sparse)
        assert not ok_long
        assert any("30-word" in e for e in errs_long)

        ok_one_fact, _, _, errs_one = validate_table_takeaway("At ₹200 price the margin stays strong.", ["F_PRICE_FINAL"], pack_sparse)
        assert not ok_one_fact
        assert any("at least 2" in e.lower() for e in errs_one)

        # 3. Qualifying data: 2nd rival + 1 differentiator + 10 valid responses -> Sec 2 & 3 built!
        db.add(Competitor(idea_id=idea_id, name="Rival Two", price=210, features_json='["Fast delivery"]'))
        db.add(PlanItem(idea_id=idea_id, custom_name="Eco Insulated Box", one_time_cost=5000, monthly_cost=500))
        t_row = Test(idea_id=idea_id, title="Urban Meal Survey", share_token="tok_d_opt_a", status="live")
        db.add(t_row)
        db.flush()
        q1 = TestQuestion(test_id=t_row.id, position=1, text="Would you buy daily?", question_type="yes_or_no", positive_options_json='["Yes"]')
        db.add(q1)
        db.flush()
        for i in range(10):
            resp = TestResponse(test_id=t_row.id, device_hash=f"d_{i}", consent=True, source="whatsapp", is_friend=(i < 2), screened_out=False, is_spam=False)
            db.add(resp)
            db.flush()
            from app.models import TestAnswer
            db.add(TestAnswer(response_id=resp.id, question_id=q1.id, answer_text="Yes" if i < 8 else "No"))
        db.commit()

        pack_rich = prepare_report_fact_pack(idea_id, db, {"depth": "detailed"})
        adds_rich = build_detailed_addendum_blocks(pack_rich)
        keys_rich = {a["table_key"] for a in adds_rich}
        assert "ch4_competitor_matrix" in keys_rich
        assert "ch5_differentiation_roadmap" in keys_rich
        assert "ch8_question_audit" in keys_rich
        assert "ch8_sample_audit" in keys_rich

        # Verify PDF HTML renders all 12 chapters, 36-point cash curve SVG in Ch 11, table takeaways & notes cleanly
        secs = [build_fallback_section(ch, pack_rich, depth="detailed").model_dump() for ch in range(1, 13)]
        for a in adds_rich:
            blk = dict(a["block"])
            blk["takeaway"] = a["fallback_takeaway"]
            blk["takeaway_fact_ids"] = a["fallback_fact_ids"]
            secs[a["chapter_number"] - 1]["blocks"].append(blk)

        dummy_rep = AiReport(
            id=1001,
            idea_id=idea_id,
            user_id=1,
            report_version=1,
            depth="detailed",
            language="English",
            model_name="gemini-3.5-flash",
            data_hash="hash_opt_a",
            generated_at=datetime.now(timezone.utc),
        )
        html_out = build_report_html(
            dummy_rep,
            {"sections": secs, "pricing_snapshot": pack_rich["pricing"], "methodology_disclaimer": "Deterministic."},
            pack_rich,
        )
        assert "Chapter 11" in html_out
        assert "Chapter 12" in html_out
        assert "36-Month Cumulative Net Cash Trajectory" in html_out
        assert "<polyline" in html_out
        assert "Price Sensitivity (-20% to +20% Around Current Price)" in html_out
        assert "Deterministic Go / Conditional Go / Pivot Scorecard" in html_out
        assert "Takeaway:" in html_out
        assert "demand may change" in html_out

        # 4. End-to-end start_report_generation(..., depth="detailed") produces 14 completed chapters
        from app.models import Idea as IdeaModel, User
        idea_obj = db.get(IdeaModel, idea_id)
        user_obj = db.query(User).filter(User.email == "opt_a_detailed@example.com").one()
        rep_det, reused_det = start_report_generation(
            idea_obj, user_obj.id, db, depth="detailed", language="English", model_tier="flash", sync=True
        )
        assert not reused_det
        assert rep_det.status == "completed"
        rep_json = json.loads(rep_det.report_json)
        assert len(rep_json["sections"]) == 14
        assert rep_json["sections"][10]["chapter_number"] == 11
        assert rep_json["sections"][11]["chapter_number"] == 12
        assert rep_json["sections"][12]["chapter_number"] == 13
        assert rep_json["sections"][13]["chapter_number"] == 14
    finally:
        db.close()

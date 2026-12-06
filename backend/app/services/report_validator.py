"""Programmatic anti-hallucination validator and deterministic fallback builder (Phase 6)."""
from __future__ import annotations

import re
from typing import Any

from app.schemas.ai_report import AiSectionStored, GeminiSectionItem
from app.services.standout import format_inr

CHAPTER_META: dict[int, tuple[str, str]] = {
    1: ("ch1_executive_summary", "Executive Summary & Verdict"),
    2: ("ch2_business_founder_fit", "Business Idea, Customer & Founder Fit"),
    3: ("ch3_market_potential", "Market Potential & Assessment Breakdown"),
    4: ("ch4_competitor_landscape", "Competitor Landscape & Positioning"),
    5: ("ch5_mvp_differentiation", "Product Strategy, MVP & Differentiation"),
    6: ("ch6_unit_economics_financials", "Revenue Model, Unit Economics & Sensitivity"),
    7: ("ch7_operations_burn", "Operations, Staffing, Infrastructure & Burn"),
    8: ("ch8_customer_validation", "Customer Validation Evidence & Sample Quality"),
    9: ("ch9_risk_register", "Evidence-Backed Risk Register"),
    10: ("ch10_action_plan_sources", "30/60/90-Day Staged Execution Plan"),
    11: ("ch11_financial_scenarios_levers", "Financial Scenarios, Price Sensitivity & Funding Levers"),
    12: ("ch12_validation_gates_scorecard", "Validation Gate Matrix & Go/Pivot Decision Scorecard"),
    13: ("ch13_monte_carlo_ml", "Probabilistic Risk (Monte Carlo) & Semantic Differentiation ML"),
    14: ("ch14_ai_ml_guide", "Plain-English Guide: How AI & ML Analyzed Your Idea"),
}

_VERDICT_LABELS = ("Conditional Go", "Go", "Pivot")
_BANNED_FILLER_RE = re.compile(r"\b(?:perfectly|seamlessly|game[-\s]?changer|revolutionize|disruptive)\b", re.IGNORECASE)
_RAW_FACT_TOKEN_RE = re.compile(r"\bF_[A-Z0-9_]{3,}\b")


def _plural(n: int | float, singular: str, plural: str) -> str:
    return f"{n} {singular if abs(float(n) - 1.0) < 1e-6 else plural}"


def _clean_num(n: float | int) -> str:
    v = round(float(n), 1)
    return str(int(v)) if v == int(v) else str(v)


def _extract_numbers_from_str(text: str) -> set[float]:
    """Extract numeric values from text, supporting Indian grouping like 2,10,000 and decimals."""
    out: set[float] = set()
    cleaned = re.sub(r"F_[A-Z0-9_]+", " ", text or "")
    for m in re.finditer(r"(?<![A-Za-z0-9_.])(-?\d[\d,]*(?:\.\d+)?)(?![A-Za-z0-9_])", cleaned):
        raw = m.group(1).replace(",", "")
        try:
            val = float(raw)
            out.add(round(val, 2))
            if val < 0:
                out.add(round(abs(val), 2))
        except ValueError:
            continue
    return out


def _collect_allowed_numbers(fact_pack: dict[str, Any]) -> set[float]:
    """Collect every verified number present anywhere in the deterministic Fact Pack."""
    allowed: set[float] = set()

    def walk(obj: Any) -> None:
        if obj is None or isinstance(obj, bool):
            return
        if isinstance(obj, (int, float)):
            v = round(float(obj), 2)
            allowed.add(v)
            allowed.add(round(abs(v), 2))
            if v == int(v):
                allowed.add(float(int(v)))
            return
        if isinstance(obj, str):
            allowed.update(_extract_numbers_from_str(obj))
            return
        if isinstance(obj, dict):
            for k, val in obj.items():
                if k in {"data_hash", "fact_pack_version", "generated_at", "estimated_tokens"}:
                    continue
                walk(val)
            return
        if isinstance(obj, (list, tuple)):
            for item in obj:
                walk(item)

    for key in (
        "verdict",
        "derived_cross_checks",
        "idea_profile",
        "assessment",
        "competitors",
        "standout",
        "pricing",
        "expenses",
        "validation",
        "risks",
        "sources",
        "facts",
    ):
        walk(fact_pack.get(key))

    # Add explicit standard evaluation denominators and Sensitivity delta constants (-20 / +20 / 0.5 / 1..8)
    allowed.update({0.0, 1.0, 2.0, 3.0, 4.0, 5.0, 6.0, 7.0, 8.0, 9.0, 10.0, 20.0, 30.0, 36.0, 60.0, 90.0, 95.0, 100.0})
    return allowed


def _collect_allowed_quote_corpus(fact_pack: dict[str, Any]) -> str:
    """Build normalized lowercase corpus for checking quoted strings against Fact Pack sources."""
    pieces: list[str] = []
    val = fact_pack.get("validation") or {}
    for q in val.get("verbatim_quotes") or []:
        pieces.append(str(q.get("text") or ""))
    if val.get("offline_surprise"):
        pieces.append(str(val["offline_surprise"]))
    for qs in val.get("question_stats") or []:
        pieces.append(str(qs.get("text") or ""))
        for opt in qs.get("top_options") or []:
            pieces.append(str(opt))
    ip = fact_pack.get("idea_profile") or {}
    for k in ("title", "idea_text", "who_for", "problem", "product_description"):
        if ip.get(k):
            pieces.append(str(ip[k]))
    for c in (fact_pack.get("competitors") or {}).get("items") or []:
        pieces.append(str(c.get("name") or ""))
        pieces.append(str(c.get("notes") or ""))
        for ft in c.get("features") or []:
            pieces.append(str(ft))
    for st in (fact_pack.get("standout") or {}).get("items") or []:
        pieces.append(str(st.get("title") or ""))
        pieces.append(str(st.get("what_to_do") or ""))
    for rk in fact_pack.get("risks") or []:
        pieces.append(str(rk.get("message") or ""))
    joined = " ".join(pieces).lower()
    return re.sub(r"[\s\"'“”‘’,.;:!?()-]+", " ", joined)


def _collect_allowed_commercial_corpus(fact_pack: dict[str, Any]) -> str:
    """Build normalized lowercase corpus of recorded commercial model/team terms from Fact Pack."""
    pieces: list[str] = []
    ip = fact_pack.get("idea_profile") or {}
    for k in ("title", "business_type", "idea_text", "who_for", "problem", "revenue_model", "product_description"):
        if ip.get(k):
            pieces.append(str(ip[k]))
    pr = fact_pack.get("pricing") or {}
    for k in ("pricing_model", "billing_unit", "quality_option"):
        if pr.get(k):
            pieces.append(str(pr[k]))
    if pr.get("model_extras"):
        pieces.append(str(pr["model_extras"]))
    for c in (fact_pack.get("competitors") or {}).get("items") or []:
        pieces.extend([str(c.get("name") or ""), str(c.get("notes") or "")])
        pieces.extend([str(ft) for ft in (c.get("features") or [])])
    for st in (fact_pack.get("standout") or {}).get("items") or []:
        pieces.extend([str(st.get("title") or ""), str(st.get("what_to_do") or "")])
    for it in (fact_pack.get("expenses") or {}).get("items") or []:
        pieces.extend([str(it.get("name") or ""), str(it.get("requirement") or "")])
    for rk in fact_pack.get("risks") or []:
        pieces.append(str(rk.get("message") or ""))
    joined = " ".join(pieces).lower()
    return re.sub(r"[\s\"'“”‘’,.;:!?()=_/-]+", " ", joined)


_COMMERCIAL_TERM_ROOTS = {
    "subscription": "subscrib",
    "subscriptions": "subscrib",
    "subscriber": "subscrib",
    "subscribers": "subscrib",
    "tier": "tier",
    "tiers": "tier",
    "tiered": "tier",
    "saas": "saas",
    "churn": "churn",
}
_GRAMMAR_ARTICLE_RE = re.compile(r"\ban\s+(?:live|one|unit|user|unique)\b", re.IGNORECASE)
_DUTY_SPLIT_RE = re.compile(
    r"(?:founder|owner)[^.]{0,50}\b(?:delivers?|teaches?|handles?\s+(?:delivery|sessions?|fulfillment))\b"
    r"|\bassociate[^.]{0,40}\b(?:handles?|runs?|manages?|does)\s+(?:outreach|marketing|sales|support|delivery)\b",
    re.IGNORECASE,
)


def _iter_section_texts(section: GeminiSectionItem) -> list[str]:
    texts = [section.headline]
    for b in section.blocks:
        if b.type == "paragraph":
            texts.append(b.text)
        elif b.type == "bullets":
            texts.extend(b.items)
        elif b.type == "table":
            texts.extend(b.headers)
            for row in b.rows:
                texts.extend(row)
        elif b.type == "callout":
            texts.append(b.title)
            texts.append(b.text)
    if section.next_action:
        texts.append(section.next_action)
    return texts


def count_section_words(section: GeminiSectionItem) -> int:
    total = 0
    for txt in _iter_section_texts(section):
        total += len([w for w in str(txt).split() if w])
    return total


def _extract_numeric_claims_for_validation(text: str) -> list[tuple[float, str, bool]]:
    """Return list of (float_val, raw_token, is_strict_metric) from prose/table cell.
    is_strict_metric is True for currency (₹/Rs), percentage (%), scores (X/95, X/100), or numbers > 10 not part of 30/60/90-day labels.
    """
    cleaned = re.sub(r"F_[A-Z0-9_]+", " ", text or "")
    cleaned = re.sub(r"\b(?:Step|Chapter|Source)\s+\d+\b", " ", cleaned, flags=re.IGNORECASE)
    cleaned = re.sub(r"\bDay(?:s)?\s+\d+(?:\s*[-–/]\s*\d+)?\b", " ", cleaned, flags=re.IGNORECASE)
    cleaned = re.sub(r"\bWeek(?:s)?\s+\d+(?:\s*[-–/]\s*\d+)?\b", " ", cleaned, flags=re.IGNORECASE)
    cleaned = re.sub(r"\b(?:30|60|90)[-\s/]*(?:30|60|90)?[-\s/]*(?:30|60|90)?[-\s]*days?\b", " ", cleaned, flags=re.IGNORECASE)

    results: list[tuple[float, str, bool]] = []
    pattern = re.compile(
        r"(₹\s*-?\d[\d,]*(?:\.\d+)?|\bRs\.?\s*-?\d[\d,]*(?:\.\d+)?|-?\d[\d,]*(?:\.\d+)?\s*%|-?\d[\d,]*(?:\.\d+)?)"
    )
    for m in pattern.finditer(cleaned):
        raw = m.group(1)
        is_currency = ("₹" in raw) or ("rs" in raw.lower())
        is_pct = "%" in raw
        num_str = re.sub(r"[^\d.\-]", "", raw)
        if not num_str or num_str in {"-", "."}:
            continue
        try:
            val = round(float(num_str), 2)
        except ValueError:
            continue
        strict = is_currency or is_pct or abs(val) > 10.0
        results.append((val, raw.strip(), strict))
    return results


def validate_generated_section(
    raw_section: dict[str, Any],
    *,
    expected_section_id: str,
    chapter_number: int,
    fact_pack: dict[str, Any],
    min_words: int = 80,
    max_words: int = 1200,
) -> tuple[bool, GeminiSectionItem | None, list[str]]:
    """Strictly validate one section from Gemini against schema, Fact Pack, numbers, quotes & verdict."""
    errors: list[str] = []
    try:
        item = GeminiSectionItem.model_validate(raw_section)
    except Exception as exc:
        return False, None, [f"Schema validation error: {exc}"]

    if item.section_id != expected_section_id:
        errors.append(
            f"Section ID mismatch: got '{item.section_id}', expected '{expected_section_id}'."
        )

    valid_fact_ids = set((fact_pack.get("facts") or {}).keys())
    allowed_numbers = _collect_allowed_numbers(fact_pack)
    quote_corpus = _collect_allowed_quote_corpus(fact_pack)
    commercial_corpus = _collect_allowed_commercial_corpus(fact_pack)
    _, ch_title = CHAPTER_META.get(chapter_number, ("", ""))

    # 0. Headline quality & anti-echo / anti-leak checks
    if _RAW_FACT_TOKEN_RE.search(item.headline):
        errors.append("Do not put raw F_* tokens inside headline; keep them only in fact_ids.")
    if _GRAMMAR_ARTICLE_RE.search(item.headline):
        errors.append("Grammar error in headline ('an' used before consonant sound).")
    hl_words = {w for w in re.findall(r"[a-z]{3,}", item.headline.lower())}
    title_words = {w for w in re.findall(r"[a-z]{3,}", ch_title.lower())}
    has_digit_or_verdict = bool(re.search(r"\d", item.headline)) or any(
        v.lower() in item.headline.lower() for v in ("Go", "Pivot", "not tested", "no change", "unchanged")
    )
    if hl_words and title_words and len(hl_words - title_words) <= 2 and not has_digit_or_verdict:
        errors.append(
            f"Headline '{item.headline}' restates chapter title '{ch_title}'; headline must state a specific finding or trade-off."
        )

    seen_sentences: set[str] = set()
    all_cited_fids: set[str] = set()

    # 1. Fact IDs & per-block citation discipline
    for idx, blk in enumerate(item.blocks, start=1):
        for fid in blk.fact_ids:
            all_cited_fids.add(fid)
            if fid not in valid_fact_ids:
                errors.append(f"Block {idx} cites unknown fact_id '{fid}'.")

        block_text = ""
        if blk.type == "paragraph":
            block_text = blk.text
        elif blk.type == "bullets":
            block_text = " ".join(blk.items)
        elif blk.type == "table":
            block_text = " ".join(blk.headers + [c for row in blk.rows for c in row])
        elif blk.type == "callout":
            block_text = f"{blk.title} {blk.text}"

        if _RAW_FACT_TOKEN_RE.search(block_text):
            errors.append(
                f"Block {idx} contains raw Fact Pack ID in prose text; keep F_* IDs exclusively in fact_ids."
            )

        if _BANNED_FILLER_RE.search(block_text):
            errors.append(f"Block {idx} contains banned hype filler wording.")
        if _GRAMMAR_ARTICLE_RE.search(block_text):
            errors.append(f"Block {idx} contains grammar slip ('an' used before consonant sound).")

        # Reject inferred commercial model words unless they appear in recorded Fact Pack values
        for m_term in re.finditer(r"\b(subscription|subscriptions|subscriber|subscribers|tier|tiers|tiered|saas|churn)\b", block_text.lower()):
            tok = m_term.group(1)
            root = _COMMERCIAL_TERM_ROOTS.get(tok, tok)
            if root not in commercial_corpus:
                errors.append(
                    f"Block {idx} uses unrecorded commercial term '{tok}' which is absent from the Fact Pack."
                )

        # Reject unrecorded role/duty splits in Chapter 2 unless recorded or explicitly flagged as not recorded/suggested
        if chapter_number == 2 and _DUTY_SPLIT_RE.search(block_text):
            low_b = block_text.lower()
            if "not recorded" not in low_b and "suggested" not in low_b and "clarify" not in low_b:
                exp_text = " ".join(
                    f"{e.get('name', '')} {e.get('requirement', '')}".lower()
                    for e in ((fact_pack.get("expenses") or {}).get("items") or [])
                )
                if "outreach" not in exp_text and "delivery" not in exp_text:
                    errors.append(
                        f"Block {idx} invents unrecorded founder/staff duties not saved in Step 6."
                    )

        # Enforce deterministic risk table severity, likelihood & trigger matching in Chapter 9
        if chapter_number == 9 and blk.type == "table" and (fact_pack.get("risks") or []):
            fp_risks = fact_pack.get("risks") or []
            for r_row in blk.rows:
                if len(r_row) < 4:
                    continue
                row_name = re.sub(r"[^a-z0-9 ]+", " ", str(r_row[0]).lower()).strip()
                matched_rk = None
                for rk in fp_risks:
                    rk_label = str(rk.get("code") or "").replace("_", " ").lower()
                    rk_words = {w for w in rk_label.split() if len(w) > 2}
                    row_words = {w for w in row_name.split() if len(w) > 2}
                    if rk_label == row_name or (rk_words and len(rk_words & row_words) >= min(2, len(rk_words))):
                        matched_rk = rk
                        break
                if matched_rk:
                    if str(r_row[1]).strip().lower() != str(matched_rk.get("severity") or "").strip().lower():
                        errors.append(
                            f"Risk '{r_row[0]}' severity '{r_row[1]}' overrides rule severity '{matched_rk.get('severity')}'."
                        )
                    if str(r_row[2]).strip().lower() != str(matched_rk.get("likelihood") or "").strip().lower():
                        errors.append(
                            f"Risk '{r_row[0]}' likelihood '{r_row[2]}' overrides rule likelihood '{matched_rk.get('likelihood')}'."
                        )
                    row_trig_l = str(r_row[3]).lower()
                    own_trig_l = str(matched_rk.get("trigger") or "").lower()
                    for other_rk in fp_risks:
                        if other_rk.get("code") == matched_rk.get("code"):
                            continue
                        other_trig_l = str(other_rk.get("trigger") or "").lower()
                        if len(other_trig_l) >= 18 and other_trig_l in row_trig_l and other_trig_l != own_trig_l:
                            errors.append(
                                f"Risk '{r_row[0]}' uses swapped trigger from '{other_rk.get('code')}'."
                            )

        if blk.type == "paragraph":
            for sent in re.split(r"(?<=[.!?])\s+", block_text):
                norm_s = re.sub(r"\s+", " ", sent.strip().lower())
                if len(norm_s) >= 28:
                    if norm_s in seen_sentences:
                        errors.append(f"Block {idx} repeats an earlier sentence.")
                    seen_sentences.add(norm_s)

        strict_claims = [c for c in _extract_numeric_claims_for_validation(block_text) if c[2]]
        if strict_claims and not blk.fact_ids:
            errors.append(
                f"Block {idx} states numeric metrics ({strict_claims[0][1]}) without citing any fact_ids."
            )

        # 2. Numeric & currency fidelity
        for val, raw_tok, strict in strict_claims:
            if not strict:
                continue
            # Check exact match (also tolerate 1% rounding edge on positive/abs for INR decimals like 12345.0 -> 12345)
            matched = (val in allowed_numbers) or (round(abs(val), 2) in allowed_numbers)
            if not matched:
                errors.append(
                    f"Unsupported numeric claim '{raw_tok}' ({val}) in block {idx}; not found in Fact Pack."
                )

        # 3. Verbatim quote check (quotes >= 18 chars inside quotation marks)
        for qm in re.finditer(r'["“]([^"”]{18,})["”]', block_text):
            q_body = qm.group(1)
            norm_q = re.sub(r"[\s\"'“”‘’,.;:!?()-]+", " ", q_body.lower()).strip()
            if norm_q and norm_q not in quote_corpus:
                errors.append(
                    f"Unverified quoted statement '{q_body[:50]}...' does not match any verified Fact Pack quote or source."
                )

    # 4. Deterministic Verdict consistency (Chapter 1)
    expected_verdict = (fact_pack.get("verdict") or {}).get("label")
    if chapter_number == 1 and expected_verdict:
        full_ch1 = " ".join(_iter_section_texts(item))
        if expected_verdict.lower() not in full_ch1.lower():
            errors.append(
                f"Executive Summary must explicitly state deterministic verdict '{expected_verdict}'."
            )
        # Ensure we didn't declare an opposing verdict headline/label
        other_verdicts = [v for v in _VERDICT_LABELS if v != expected_verdict]
        for ov in other_verdicts:
            if ov == "Go" and expected_verdict == "Conditional Go":
                # Avoid false match on "Conditional Go" itself containing "Go"
                stripped = re.sub(r"Conditional\s+Go", "", full_ch1, flags=re.IGNORECASE)
                if re.search(r"(?:verdict|recommendation|decision)\s*(?:is|:)\s*Go\b", stripped, flags=re.IGNORECASE):
                    errors.append(f"Contradictory verdict wording found; expected '{expected_verdict}'.")
            elif re.search(rf"(?:verdict|recommendation|decision)\s*(?:is|:)\s*{re.escape(ov)}\b", full_ch1, flags=re.IGNORECASE):
                errors.append(f"Contradicts deterministic verdict '{expected_verdict}' with '{ov}'.")

    # 5. Derived cross-check requirement on judgment chapters (1, 6, 7) when available
    avail_derived = {fid for fid in valid_fact_ids if fid.startswith("F_DERIVED_")}
    if chapter_number in {1, 6} and avail_derived and not (all_cited_fids & avail_derived):
        errors.append(
            "Chapter must synthesize and cite at least one cross-chapter derived fact (F_DERIVED_*)."
        )

    # 6. Word count window
    wc = count_section_words(item)
    if wc < min_words:
        errors.append(f"Section too short ({wc} words; minimum {min_words} words).")
    if wc > max_words:
        errors.append(f"Section exceeds word ceiling ({wc} words; max {max_words} words).")

    return len(errors) == 0, item, errors


def enrich_stored_section(
    item: GeminiSectionItem,
    chapter_number: int,
    *,
    is_fallback: bool = False,
    validation_notes: list[str] | None = None,
) -> AiSectionStored:
    _, default_title = CHAPTER_META[chapter_number]
    capped_blocks = []
    for b in item.blocks:
        bc = b.model_copy(deep=True)
        if getattr(bc, "fact_ids", None) and len(bc.fact_ids) > 3:
            bc.fact_ids = bc.fact_ids[:3]
        capped_blocks.append(bc)
    item = item.model_copy(update={"blocks": capped_blocks})
    return AiSectionStored(
        section_id=item.section_id,
        chapter_number=chapter_number,
        title=default_title,
        headline=item.headline,
        blocks=item.blocks,
        data_gaps=item.data_gaps,
        next_action=item.next_action,
        is_fallback=is_fallback,
        validation_notes=validation_notes or [],
        word_count=count_section_words(item),
    )


def build_fallback_section(
    chapter_number: int,
    fact_pack: dict[str, Any],
    reason_notes: list[str] | None = None,
    depth: str = "standard",
) -> AiSectionStored:
    """Build an honest, cross-connected deterministic Fact-Pack section when Gemini fails twice."""
    sec_id, sec_title = CHAPTER_META[chapter_number]
    facts = fact_pack.get("facts") or {}
    v = fact_pack.get("verdict") or {}
    dc = fact_pack.get("derived_cross_checks") or {}
    ip = fact_pack.get("idea_profile") or {}
    assess = fact_pack.get("assessment") or {}
    comp = fact_pack.get("competitors") or {}
    stand = fact_pack.get("standout") or {}
    pr = fact_pack.get("pricing") or {}
    exp = fact_pack.get("expenses") or {}
    val = fact_pack.get("validation") or {}
    risks = fact_pack.get("risks") or []

    def f_exists(*fids: str) -> list[str]:
        return [fid for fid in fids if fid in facts][:3]

    blocks: list[dict[str, Any]] = []
    # Consolidate Data Gaps & Top 3 Actions ONLY in Chapter 1 so subsequent chapters aren't cluttered
    gaps: list[str] = []
    next_action: str | None = None
    headline = f"{sec_title} verified analysis"

    if chapter_number == 1:
        verdict_label = v.get("label") or "Conditional Go"
        gap_rsn = (
            f"Funding shortfall of ₹{format_inr(dc['funding_gap'])} ({_clean_num(dc.get('cash_vs_budget_x') or 0)}x budget)"
            if dc.get("funding_gap") and dc["funding_gap"] > 0
            else ("validation pending" if not val.get("has_tests") else f"{v.get('success_rate')}% feasibility")
        )
        headline = f"{verdict_label}: {pr.get('gross_margin_percent')}% margin vs {gap_rsn}"

        gap_sentence = ""
        if dc.get("funding_gap") and dc["funding_gap"] > 0 and dc.get("budget_cap"):
            presale_note = ""
            if dc.get("presale_10_revenue"):
                presale_note = (
                    f" Pre-selling 10 units yields only ₹{format_inr(dc['presale_10_revenue'])} gross "
                    f"({_clean_num(dc.get('presale_10_gap_pct') or 0)}% of the gap; {_clean_num(dc.get('presale_10_runway_months') or 0)} months burn), "
                    "so pre-sales alone cannot close the gap without cutting start-up costs or securing funding."
                )
            gap_sentence = (
                f" However, launch capital required is ₹{format_inr(pr.get('cash_needed') or 0)}, "
                f"which is {_clean_num(dc.get('cash_vs_budget_x') or 0)}x the stated ₹{format_inr(dc['budget_cap'])} cap "
                f"(a ₹{format_inr(dc['funding_gap'])} gap; ₹{format_inr(dc['budget_cap'])} covers {_clean_num(dc.get('budget_runway_months') or 0)} months at full burn)."
                + presale_note
            )
        rival_sentence = ""
        if comp.get("typical_market_price"):
            diff_r = dc.get("price_vs_rival_pct")
            diff_b = dc.get("price_vs_benchmark_pct")
            rival_sentence = (
                f" Selling price (₹{format_inr(pr.get('final_price') or 0)} per {pr.get('billing_unit') or 'unit'}) sits "
                f"{'at parity (0%)' if diff_r == 0 else f'{_clean_num(diff_r)}%'} vs rival median (₹{format_inr(comp['typical_market_price'])})"
                + (f" and {diff_b:+.1f}% vs market benchmark" if diff_b is not None else "")
                + (" with zero selected differentiators." if not stand.get("items") else ".")
            )
        gaps = [f"{g['step']}: {g['reason']}" for g in (fact_pack.get("unavailable_gaps") or [])][:4]
        blocks = [
            {
                "type": "callout",
                "tone": "positive" if verdict_label == "Go" else ("warning" if verdict_label == "Conditional Go" else "critical"),
                "title": f"{verdict_label} — Executive Bottom Line",
                "text": (
                    f"{ip.get('title') or 'This venture'} earns a {pr.get('gross_margin_percent')}% unit margin "
                    f"(₹{format_inr(pr.get('profit_per_unit') or 0)} on ₹{format_inr(pr.get('final_price') or 0)}) and breaks even at "
                    f"{pr.get('break_even_units')} sales/month.{gap_sentence}{rival_sentence} "
                    + ("No real customer test has been run yet." if not val.get("has_tests") else f"Customer evidence scores {val.get('evidence_score')}/100.")
                ),
                "fact_ids": f_exists("F_VERDICT", "F_DERIVED_FUNDING_GAP", "F_DERIVED_PRESALE_10_SEATS"),
            },
            {
                "type": "table",
                "headers": ["Decision Metric", "Verified Figure", "Implication"],
                "rows": [
                    ["Potential & Confidence", f"{v.get('potential_score')}/100 ({v.get('potential_band')})", f"Input completeness: {v.get('input_completeness')}; Evidence: {v.get('evidence_strength')}"],
                    ["Estimated Success Rate", f"{v.get('success_rate')}%", f"Overall confidence: {v.get('confidence')}"],
                    ["Cash Needed vs Budget", f"₹{format_inr(pr.get('cash_needed') or 0)}", f"Shortfall: ₹{format_inr(dc['funding_gap'])}" if dc.get("funding_gap") else "Within budget ceiling"],
                    ["Break-Even & Outreach", f"{pr.get('break_even_units')} sales/mo" if not pr.get("impossible") else "Impossible", f"Needs {format_inr(dc['people_to_reach_per_month'])} prospects/mo" if dc.get("people_to_reach_per_month") else "Define buy share"],
                    ["Payback (Base / Worst)", f"Month {pr.get('payback_month') or '>36'} / {dc.get('worst_case_payback_month') or '>36'}", f"Worst-case cash: ₹{format_inr(dc.get('worst_case_cash') or 0)}"],
                ],
                "fact_ids": f_exists("F_SUCCESS_RATE", "F_CASH_NEEDED", "F_PAYBACK_MONTH"),
            },
            {
                "type": "bullets",
                "items": [
                    "1. Validate first: complete 10 customer interview calls and 30 survey responses before spending any start-up cash.",
                    "2. Close positioning gap: pick 1 clear differentiator before charging at rival price parity." if not stand.get("items") else f"2. Deliver selected differentiator(s) cleanly at ₹{format_inr(stand.get('monthly_cost') or 0)}/mo.",
                    (
                        f"3. Make an explicit funding vs cost-cut choice: trim deferrable items from ₹{format_inr(pr.get('startup_total') or 0)} upfront costs and pause non-essential burn before hiring, or raise the ₹{format_inr(dc['funding_gap'])} shortfall."
                        if dc.get("funding_gap") and dc["funding_gap"] > 0
                        else "3. Monitor worst-case cash reserve closely against fixed burn."
                    ),
                ],
                "fact_ids": f_exists("F_DERIVED_FUNDING_GAP", "F_COST_TO_START", "F_EXP_LEAN_BURN"),
            },
        ]
        next_action = "Execute the Top 3 actions above in order before committing leases, payroll, or inventory."

    elif chapter_number == 2:
        team_items = [it for it in (exp.get("items") or []) if it.get("category") == "team"]
        role_note = (
            "Recorded Step 6 team expense(s): "
            + "; ".join(f"{it.get('name')} ({it.get('requirement') or 'no setup note recorded'})" for it in team_items)
            + ". Exact task split between founder and staff is not recorded in Step 6 — clarify delivery vs outreach ownership before hiring."
            if team_items
            else f"No payroll roles recorded in Step 6; solo founder ({ip.get('hours_band') or 'unrecorded'} hrs/wk) handles all early tasks."
        )
        headline = f"{ip.get('team') or 'Lean'} founder ({ip.get('hours_band') or 'flexible hours'}, {ip.get('experience') or 'new'}) vs ₹{format_inr(dc.get('funding_gap') or 0)} budget gap"
        blocks = [
            {
                "type": "paragraph",
                "text": (
                    f"{ip.get('title') or 'This venture'} targets {ip.get('who_for') or 'unspecified buyers'} "
                    f"in {ip.get('city') or ip.get('reach') or 'target market'} under '{ip.get('experience') or 'first-time'}' prior industry experience, "
                    f"'{ip.get('team') or 'Alone'}' team status, and {ip.get('hours_band') or 'unrecorded'} hours/week capacity."
                ),
                "fact_ids": f_exists("F_IDEA_WHO", "F_FOUNDER_EXP", "F_FOUNDER_HOURS"),
            },
            {
                "type": "bullets",
                "items": [
                    f"Capital constraint: Stated budget band ({ip.get('budget_band') or 'unspecified'}) leaves ₹{format_inr(dc.get('funding_gap') or 0)} gap against ₹{format_inr(pr.get('cash_needed') or 0)} launch cash needed.",
                    role_note,
                ],
                "fact_ids": f_exists("F_FOUNDER_BUDGET_BAND", "F_DERIVED_FUNDING_GAP", "F_EXP_TEAM_TOTAL"),
            },
        ]

    elif chapter_number == 3:
        headline = f"Potential scores {assess.get('total_score')}/100 ({assess.get('band')}), dragged by weak proof ({assess.get('inputs', {}).get('proof') or 'idea'})"
        dim_rows = [
            [str(d.get("name", "Dimension")).capitalize(), f"{_clean_num(d['value'])}/100", f"{int(round(d['weight'] * 100))}%"]
            for d in (assess.get("dimensions") or [])
        ] or [["Dimensions", "Unavailable", "Step 2"]]
        s2_cust = (assess.get("inputs") or {}).get("customers_per_month")
        s2_share = (assess.get("inputs") or {}).get("buy_share")
        if dc.get("people_to_reach_per_month") and s2_cust and s2_share:
            reach_note = (
                f" Step 2 lists {format_inr(s2_cust)} monthly customers at {_clean_num(s2_share)}% buy share (where 1 unit = {pr.get('billing_unit') or 'billed sale'} at ₹{format_inr(pr.get('final_price') or 0)}). "
                f"Reconciling the two readings: if {format_inr(s2_cust)} is total people reached, {_clean_num(s2_share)}% yields only {_clean_num(dc.get('buyers_if_reach_pool') or 0)} buyers/month "
                f"({_clean_num(dc.get('shortfall_vs_breakeven_x') or 0)}x short of {pr.get('break_even_units')} break-even sales); "
                f"if {format_inr(s2_cust)} is target paying buyers/month, converting {_clean_num(s2_share)}% requires reaching {format_inr(dc.get('prospects_for_target') or 0)} prospects/month "
                f"and {format_inr(dc['people_to_reach_per_month'])} prospects/month simply to hit break-even ({dc.get('breakeven_share_of_target_pct')}% of target)."
            )
        else:
            reach_note = ""
        pen_val = assess.get("penalty") or 0
        pen_txt = f"-{pen_val} penalty pts" if pen_val else "no penalty points"
        blocks = [
            {
                "type": "paragraph",
                "text": (
                    f"Step 2 yields {assess.get('total_score')}/100 ({assess.get('band')}) with {assess.get('confidence')} input completeness and "
                    f"{pen_txt}.{reach_note}"
                ),
                "fact_ids": f_exists("F_SCORE_POTENTIAL", "F_DERIVED_PEOPLE_TO_REACH", "F_DERIVED_BUYERS_IF_REACH_POOL"),
            },
            {
                "type": "table",
                "headers": ["Dimension", "Score", "Model Weight"],
                "rows": dim_rows,
                "fact_ids": f_exists("F_DIM_DEMAND", "F_DIM_MONEY", "F_DIM_PROOF"),
            },
        ]

    elif chapter_number == 4:
        r_count = int(comp.get("count") or 0)
        headline = (
            f"Only 1 rival recorded — priced at ₹{format_inr(pr.get('final_price') or 0)} with thin benchmark ({comp.get('comparison_verdict')})"
            if r_count == 1
            else f"Priced at ₹{format_inr(pr.get('final_price') or 0)} across {_plural(r_count, 'saved rival', 'saved rivals')} ({comp.get('comparison_verdict')})"
        )
        comp_rows = [
            [
                c.get("name") or "Competitor",
                f"₹{format_inr(c['price'])}" if c.get("price") is not None else "Missing",
                ", ".join(c.get("features") or []) or "Not recorded",
                c.get("notes") or "No notes",
            ]
            for c in (comp.get("items") or [])[:6]
        ] or [["No rivals entered", "Unavailable", "Add rivals in Step 3", "Audit 3 rivals"]]
        thin_warning = (
            " Only 1 competitor is recorded, so 'median' reflects a single rival rather than true market spread — audit at least 3 direct rivals before locking price."
            if r_count == 1
            else ""
        )
        blocks = [
            {
                "type": "paragraph",
                "text": (
                    f"Comparison against {_plural(r_count, 'saved rival', 'saved rivals')} records {comp.get('wins')} wins out of {comp.get('comparable')} comparable dimensions "
                    f"(typical rival price: ₹{format_inr(comp.get('typical_market_price') or 0)}). "
                    + (f"Your ₹{format_inr(pr.get('final_price') or 0)} offer is {'at 0% parity' if dc.get('price_vs_rival_pct') == 0 else f'{_clean_num(dc.get('price_vs_rival_pct'))}%'} vs rival reference" if dc.get("price_vs_rival_pct") is not None else "Direct rival price parity is unverified")
                    + (f" and {dc['price_vs_benchmark_pct']:+.1f}% vs market benchmark." if dc.get("price_vs_benchmark_pct") is not None else ".")
                    + thin_warning
                ),
                "fact_ids": f_exists("F_COMP_COUNT", "F_COMP_MEDIAN_PRICE", "F_DERIVED_PRICE_VS_RIVAL_PCT"),
            },
            {
                "type": "table",
                "headers": ["Competitor", "Price", "Recorded Features", "Notes"],
                "rows": comp_rows,
                "fact_ids": f_exists("F_COMP_1_NAME", "F_COMP_1_PRICE", "F_COMP_WINS"),
            },
        ]
        if not stand.get("items"):
            blocks.append({
                "type": "bullets",
                "items": [
                    "[Suggested, not yet selected] Outcome guarantee / free repeat seat if core milestone is not met.",
                    "[Suggested, not yet selected] Recorded personalised feedback report after each live session.",
                    "[Suggested, not yet selected] Small capped batch size with alumni peer accountability check-ins.",
                ],
                "fact_ids": f_exists("F_STAND_SELECTED_COUNT"),
            })

    elif chapter_number == 5:
        has_plan = bool(stand.get("items"))
        b_unit = pr.get("billing_unit") or "billed unit"
        if not has_plan:
            headline = f"MVP pilot at ₹{format_inr(pr.get('final_price') or 0)} ({b_unit}) with zero differentiators selected"
            blocks = [
                {
                    "type": "callout",
                    "tone": "warning",
                    "title": "MVP Scope & Zero Saved Differentiators",
                    "text": (
                        f"Your Step 5 offer launches at ₹{format_inr(pr.get('final_price') or 0)} per unit ({b_unit}, quality option: {pr.get('quality_option') or 'standard'}), "
                        f"while Step 4 has 0 saved differentiators (potential score stays {assess.get('total_score')}/100; ₹0 differentiation spend). "
                        "Keep the MVP scoped to a 10-seat manual pilot using existing tools before building website or packaging (see Chapter 4 for rival positioning)."
                    ),
                    "fact_ids": f_exists("F_PRICE_BILLING_UNIT", "F_STAND_SELECTED_COUNT", "F_SCORE_POTENTIAL"),
                }
            ]
        else:
            headline = f"MVP adds {_plural(len(stand['items']), 'differentiator', 'differentiators')}, lifting score to {stand.get('projected_score')}/95"
            st_rows = [
                [it.get("title") or "Feature", it.get("goal") or "Custom", f"₹{format_inr(it.get('one_time_cost') or 0)}", f"₹{format_inr(it.get('monthly_cost') or 0)}"]
                for it in (stand.get("items") or [])[:8]
            ]
            blocks = [
                {
                    "type": "paragraph",
                    "text": (
                        f"Initial MVP delivers ₹{format_inr(pr.get('final_price') or 0)} per {b_unit} plus {_plural(len(stand['items']), 'selected differentiator', 'selected differentiators')} "
                        f"(uniqueness {stand.get('uniqueness')}/95; projected score {stand.get('projected_score')}/95 at ₹{format_inr(stand.get('one_time_cost') or 0)} one-time and ₹{format_inr(stand.get('monthly_cost') or 0)}/mo)."
                    ),
                    "fact_ids": f_exists("F_STAND_NEW_SCORE", "F_STAND_UNIQUENESS", "F_PRICE_BILLING_UNIT"),
                },
                {
                    "type": "table",
                    "headers": ["Differentiator", "Goal", "One-Time", "Monthly"],
                    "rows": st_rows,
                    "fact_ids": f_exists("F_PLAN_1", "F_STAND_ONE_TIME_COST", "F_STAND_MONTHLY_COST"),
                },
            ]

    elif chapter_number == 6:
        headline = f"{pr.get('gross_margin_percent')}% margin breaks even at {pr.get('break_even_units')} sales/mo, yet cash is {_clean_num(dc.get('cash_vs_budget_x') or 1)}x budget"
        startup_rows = [
            [
                sc.get("item") or "Start-up item",
                f"₹{format_inr(sc.get('amount') or 0)}",
                sc.get("source") or "Owner",
                sc.get("lean_note") or "Review before spending",
            ]
            for sc in (pr.get("startup_items") or [])[:10]
        ] or [["Start-up total", f"₹{format_inr(pr.get('startup_total') or 0)}", "Owner", "No itemized rows"]]
        sens_rows = [
            [
                s.get("label") or s.get("key"),
                f"{s.get('break_even_units')} sales/mo" if not s.get("impossible") else "Impossible",
                f"Month {s.get('first_profit_month')}" if s.get("first_profit_month") else ">36 mo",
                f"Month {s.get('payback_month')}" if s.get("payback_month") else ">36 mo",
                f"₹{format_inr(s.get('cash_needed'))}" if s.get("cash_needed") is not None else "Impossible",
            ]
            for s in (pr.get("sensitivity") or [])
        ]
        presale_txt = (
            f" Pre-selling 10 pilot seats raises ₹{format_inr(dc['presale_10_revenue'])} gross "
            f"({_clean_num(dc.get('presale_10_gap_pct') or 0)}% of the ₹{format_inr(dc.get('funding_gap') or 0)} cash gap), "
            "meaning deferrable upfront costs must be cut or outside funding raised."
            if dc.get("presale_10_revenue")
            else ""
        )
        blocks = [
            {
                "type": "paragraph",
                "text": (
                    f"At ₹{format_inr(pr.get('final_price') or 0)} per {pr.get('billing_unit') or 'unit'} and ₹{format_inr(pr.get('cost_per_unit') or 0)} variable cost, "
                    f"unit contribution is ₹{format_inr(pr.get('profit_per_unit') or 0)} ({pr.get('gross_margin_percent')}%). "
                    f"Start-up outlay is ₹{format_inr(pr.get('startup_total') or 0)} ({_clean_num(dc.get('startup_vs_budget_x') or 0)}x stated budget if capped at ₹{format_inr(dc.get('budget_cap') or 0)}) "
                    f"and total capital required reaches ₹{format_inr(pr.get('cash_needed') or 0)}, breaking even at {pr.get('break_even_units')} sales/month.{presale_txt}"
                ),
                "fact_ids": f_exists("F_PRICE_FINAL", "F_CASH_NEEDED", "F_DERIVED_PRESALE_10_SEATS"),
            },
            {
                "type": "table",
                "headers": ["Start-Up Cost Item", "Amount", "Source", "Lean Pilot Action"],
                "rows": startup_rows,
                "fact_ids": f_exists("F_COST_TO_START", "F_STARTUP_ITEM_1", "F_STARTUP_ITEM_2"),
            },
        ]
        if sens_rows:
            blocks.append({
                "type": "table",
                "headers": ["Scenario", "Break-Even", "1st Profit", "Payback", "Cash Needed"],
                "rows": sens_rows,
                "fact_ids": f_exists("F_SENS_REALISTIC_CASH", "F_SENS_BEST_CASH", "F_SENS_WORST_CASH"),
            })

    elif chapter_number == 7:
        hc = int(exp.get("team_headcount") or 0)
        headline = f"₹{format_inr(exp.get('grand_monthly_burn') or 0)}/mo full burn ({dc.get('payroll_share_of_burn_pct') or 0}% payroll) vs ₹{format_inr(exp.get('lean_monthly_total') or 0)}/mo lean mode"
        exp_item_rows = [
            [
                it.get("name") or str(it.get("category") or "Expense").title(),
                str(it.get("category") or "").title(),
                it.get("requirement") or "—",
                f"₹{format_inr(it.get('line_total') or 0)}",
            ]
            for it in (exp.get("items") or [])[:12]
        ] or [
            ["Rent & Workspace", "Rent", "—", f"₹{format_inr(exp.get('rent_total') or 0)}"],
            [f"Team & Payroll ({_plural(hc, 'person', 'people')})", "Team", "—", f"₹{format_inr(exp.get('team_total') or 0)}"],
            ["Software & Servers", "Server", "—", f"₹{format_inr(exp.get('server_total') or 0)}"],
            ["Other Operating Items", "Other", "—", f"₹{format_inr(exp.get('other_total') or 0)}"],
        ]
        exp_item_rows.append(["Full Monthly Operating Burn", "Total", "Includes Step 4 monthly", f"₹{format_inr(exp.get('grand_monthly_burn') or 0)}"])
        lean_txt = ""
        if exp.get("lean_monthly_total") is not None and dc.get("lean_runway_months") is not None:
            lean_txt = (
                f" In lean mode (pausing team hire & other/ads, keeping only rent + servers = ₹{format_inr(exp['lean_monthly_total'])}/month), "
                f"a ₹{format_inr(dc.get('budget_cap') or 0)} budget stretches to {_clean_num(dc['lean_runway_months'])} months vs {_clean_num(dc.get('budget_runway_months') or 0)} months at full burn."
            )
        blocks = [
            {
                "type": "paragraph",
                "text": (
                    f"Monthly operating burn totals ₹{format_inr(exp.get('grand_monthly_burn') or 0)}, led by payroll at ₹{format_inr(exp.get('team_total') or 0)} "
                    f"({dc.get('payroll_share_of_burn_pct') or 0}% of total burn across {_plural(hc, 'person', 'people')}).{lean_txt}"
                ),
                "fact_ids": f_exists("F_EXP_GRAND_MONTHLY_BURN", "F_EXP_LEAN_BURN", "F_DERIVED_LEAN_RUNWAY_MO"),
            },
            {
                "type": "table",
                "headers": ["Expense Line Item", "Category", "Recorded Requirement", "Monthly Amount"],
                "rows": exp_item_rows,
                "fact_ids": f_exists("F_EXP_ITEM_1", "F_EXP_ITEM_2", "F_EXP_GRAND_MONTHLY_BURN"),
            },
        ]

    elif chapter_number == 8:
        _method_purpose = {
            "Pain and price survey": ("Online (Shared Link)", "Quantifies pain urgency & price acceptance across >=30 strangers."),
            "Waitlist signup form": ("Online (Shared Link)", "Measures real lead intent via email/WhatsApp signup."),
            "Launch slot / trial booking": ("Online (Shared Link)", "Tests concrete booking commitment with zero payment friction."),
            "Customer interview calls": ("Manual (Offline)", "Uncovers workflow objections and current alternatives across >=10 buyers."),
            "Trial or sample delivery": ("Manual (Offline)", "Tests usage friction and repeat demand on early samples/sessions."),
            "Small paid pilot": ("Manual (Offline)", f"Verifies real customers pay ₹{format_inr(pr.get('final_price') or 0)} before fixed spend."),
        }
        if not val.get("has_tests") and int(val.get("valid_responses") or 0) == 0:
            headline = "Not tested yet: zero live customer interviews, surveys, or paid pilots recorded"
            enabled_labels = val.get("enabled_methods_labels") or list(_method_purpose.keys())
            plan_rows = [
                [_method_purpose.get(lbl, ("Step 7 Method", "Validates customer demand."))[0], lbl, _method_purpose.get(lbl, ("Step 7 Method", "Validates real buyer behavior."))[1]]
                for lbl in enabled_labels
            ]
            blocks = [
                {
                    "type": "callout",
                    "tone": "warning",
                    "title": "Validation Not Tested Yet (Evidence Strength: Low)",
                    "text": "Success rate relies on 80% of the unvalidated Step 2 score until you complete real customer checks in Step 7. Run the enabled Step 7 methods below before spending start-up capital.",
                    "fact_ids": f_exists("F_TEST_EVIDENCE_SCORE", "F_OVERALL_CONFIDENCE", "F_TEST_ENABLED_METHODS"),
                },
                {
                    "type": "table",
                    "headers": ["Channel Mode", "Enabled Step 7 Test Method", "What It Proves"],
                    "rows": plan_rows,
                    "fact_ids": f_exists("F_TEST_ENABLED_METHODS", "F_PRICE_FINAL"),
                },
            ]
        else:
            headline = f"Validation collected {val.get('valid_responses', 0)} valid responses (evidence {val.get('evidence_score')}/100)"
            blocks = [
                {
                    "type": "paragraph",
                    "text": (
                        f"Evidence score is {val.get('evidence_score')}/100 ({val.get('band')}, evidence strength: {val.get('confidence')}). "
                        f"Valid online responses: {val.get('valid_responses', 0)} "
                        f"({val.get('strangers_count', 0)} strangers vs {val.get('friends_count', 0)} friends; excluded {val.get('spam_excluded', 0)} spam and {val.get('screened_out_excluded', 0)} screened out)."
                    ),
                    "fact_ids": f_exists("F_TEST_EVIDENCE_SCORE", "F_TEST_VALID_RESPONSES", "F_TEST_STRANGERS"),
                },
            ]
            q_items = [
                f"[{q.get('attribution', 'Respondent')}] \"{q.get('text')}\""
                for q in (val.get("verbatim_quotes") or [])[:4]
            ]
            if q_items:
                blocks.append({"type": "bullets", "items": q_items, "fact_ids": f_exists("F_QUOTE_1", "F_QUOTE_2")})

    elif chapter_number == 9:
        headline = f"{len(risks)} material exposures identified across funding, demand, and proof"
        risk_rows = [
            [
                rk.get("code", "RISK").replace("_", " ").title(),
                rk.get("severity", "Medium"),
                rk.get("likelihood", "Medium"),
                rk.get("trigger", rk.get("message", "")),
                rk.get("mitigation", "Address before scaling spend."),
            ]
            for rk in risks[:10]
        ] or [["Low Exposure", "Low", "Low", "No major flags triggered", "Proceed with staged 30-day pilot check."]]
        blocks = [
            {
                "type": "table",
                "headers": ["Risk", "Severity", "Likelihood", "Trigger Condition", "Mitigation"],
                "rows": risk_rows,
                "fact_ids": f_exists("F_RISK_1", "F_RISK_2", "F_DERIVED_FUNDING_GAP"),
            },
        ]

    else:
        headline = "Stage tests & cut start-up spend before hiring (Days 1–90)"
        blocks = [
            {
                "type": "bullets",
                "items": [
                    f"Days 1–30 (Lean Validation Gate): Complete 10 customer interview calls + 30 survey responses + small paid pilot at ₹{format_inr(pr.get('final_price') or 0)} running lean burn (₹{format_inr(exp.get('lean_monthly_total') or pr.get('fixed_monthly_cost') or 0)}/mo) before hiring.",
                    f"Days 31–60 (Funding vs Cost-Cut Decision Gate): If pilot closes under 40% acceptance, re-price or add 1 clear differentiator; decide explicitly between cutting ₹{format_inr(pr.get('startup_total') or 0)} deferrable setup costs or funding the ₹{format_inr(dc.get('funding_gap') or 0)} gap.",
                    f"Days 61–90 (Controlled Scale): Launch full delivery only after proven acquisition supports {pr.get('break_even_units')} sales/month within budget (sources S1–S6).",
                ],
                "fact_ids": f_exists("F_EXP_LEAN_BURN", "F_DERIVED_FUNDING_GAP", "F_BREAK_EVEN_UNITS"),
            },
        ]

    if depth == "detailed":
        b_unit = pr.get("billing_unit") or "billed unit"
        blocks.append({
            "type": "paragraph",
            "text": (
                f"From an execution-sequencing perspective for {ip.get('title') or 'this venture'}, "
                f"the deterministic {v.get('label') or 'Conditional Go'} rating ({v.get('success_rate')}% feasibility; "
                f"{assess.get('total_score')}/100 Step 2 score) requires aligning capital deployment strictly with verified buyer demand "
                f"before scaling fixed commitments. Under the current model at ₹{format_inr(pr.get('final_price') or 0)} per {b_unit} "
                f"({pr.get('gross_margin_percent')}% gross margin), reaching {pr.get('break_even_units')} monthly break-even sales "
                f"and covering ₹{format_inr(pr.get('cash_needed') or 0)} total capital needed depends on proving acquisition conversion "
                f"before committing non-essential overhead or upfront inventory."
            ),
            "fact_ids": f_exists("F_VERDICT", "F_PRICE_FINAL", "F_CASH_NEEDED"),
        })

    item = GeminiSectionItem(
        section_id=sec_id,
        headline=headline[:180],
        blocks=blocks,
        data_gaps=gaps,
        next_action=next_action,
    )
    return enrich_stored_section(
        item,
        chapter_number,
        is_fallback=True,
        validation_notes=reason_notes or ["Generated deterministically from verified Fact Pack."],
    )


def validate_table_takeaway(
    text: str,
    fact_ids: list[str],
    fact_pack: dict[str, Any],
) -> tuple[bool, str, list[str], list[str]]:
    """Validate a one-line table takeaway: <= 30 words, 2+ verified fact IDs, grounded numbers/terms."""
    errors: list[str] = []
    clean_text = re.sub(r"\s+", " ", str(text or "")).strip()
    words = [w for w in clean_text.split(" ") if w]
    if len(words) < 5:
        errors.append("Takeaway too short (minimum 5 words).")
    if len(words) > 30:
        errors.append(f"Takeaway exceeds 30-word limit ({len(words)} words).")
    if _RAW_FACT_TOKEN_RE.search(clean_text):
        errors.append("Takeaway contains raw F_* token in prose.")
    if _BANNED_FILLER_RE.search(clean_text):
        errors.append("Takeaway contains banned filler wording.")
    if _GRAMMAR_ARTICLE_RE.search(clean_text):
        errors.append("Takeaway contains grammar slip ('an' before consonant).")

    valid_fids_set = set((fact_pack.get("facts") or {}).keys())
    seen: list[str] = []
    for fid in fact_ids or []:
        f_str = str(fid or "").strip()
        if f_str in valid_fids_set and f_str not in seen:
            seen.append(f_str)
    if len(seen) < 2:
        errors.append(f"Takeaway must cite at least 2 valid Fact IDs (got {len(seen)}).")

    allowed_numbers = _collect_allowed_numbers(fact_pack)
    for val, raw_tok, strict in _extract_numeric_claims_for_validation(clean_text):
        if not strict:
            continue
        if (val not in allowed_numbers) and (round(abs(val), 2) not in allowed_numbers):
            errors.append(f"Unsupported numeric claim '{raw_tok}' in takeaway.")

    commercial_corpus = _collect_allowed_commercial_corpus(fact_pack)
    for m_term in re.finditer(
        r"\b(subscription|subscriptions|subscriber|subscribers|tier|tiers|tiered|saas|churn)\b",
        clean_text.lower(),
    ):
        tok = m_term.group(1)
        root = _COMMERCIAL_TERM_ROOTS.get(tok, tok)
        if root not in commercial_corpus:
            errors.append(f"Unrecorded commercial term '{tok}' in takeaway.")

    return len(errors) == 0, clean_text, seen[:3], errors


def build_detailed_addendum_blocks(fact_pack: dict[str, Any]) -> list[dict[str, Any]]:
    """Build deterministic Detailed-only tables & qualifying conditional appendices for Chapters 4, 5, 6, 8, 10."""
    facts = fact_pack.get("facts") or {}
    v = fact_pack.get("verdict") or {}
    dc = fact_pack.get("derived_cross_checks") or {}
    comp = fact_pack.get("competitors") or {}
    stand = fact_pack.get("standout") or {}
    pr = fact_pack.get("pricing") or {}
    exp = fact_pack.get("expenses") or {}
    val = fact_pack.get("validation") or {}

    def pick_fids(*candidates: str) -> list[str]:
        out = [f for f in candidates if f in facts]
        if len(out) < 2:
            for extra in ("F_VERDICT", "F_PRICE_FINAL", "F_CASH_NEEDED", "F_SCORE_POTENTIAL", "F_SUCCESS_RATE"):
                if extra in facts and extra not in out:
                    out.append(extra)
                if len(out) >= 2:
                    break
        return out[:3]

    out_items: list[dict[str, Any]] = []

    # --- SECTION 1 (Chapter 11 in Detailed — ALWAYS built) ---
    # 1a. 36-Month Cash & Payback Trajectory
    ms_rows = [
        [
            f"Month {m['month']}",
            f"{_clean_num(m['units'])} units",
            f"₹{format_inr(m['monthly_profit'])}",
            f"₹{format_inr(m['cumulative_net'])}",
        ]
        for m in (pr.get("timeline_milestones") or [])
    ] or [
        [
            "Month 1–36",
            "0 units",
            "Unavailable",
            f"-₹{format_inr(pr.get('startup_total') or 0)}",
        ]
    ]
    t1_fids = pick_fids("F_FIRST_PROFIT_MONTH", "F_PAYBACK_MONTH", "F_CASH_NEEDED")
    out_items.append({
        "table_key": "ch6_timeline_milestones",
        "chapter_number": 11,
        "block": {
            "type": "table",
            "title": "36-Month Cash & Payback Trajectory Milestones",
            "headers": ["Milestone", "Monthly Volume", "Monthly Profit", "Cumulative Net Cash"],
            "rows": ms_rows,
            "fact_ids": t1_fids,
        },
        "fallback_takeaway": (
            f"Break-even requires ₹{format_inr(pr.get('cash_needed') or 0)} upfront cash with payback at "
            f"{'Month ' + str(pr['payback_month']) if pr.get('payback_month') else 'over 36 months'}."
        ),
        "fallback_fact_ids": t1_fids[:2],
    })

    # 1b. Price Sensitivity (-20% to +20% holding unit cost, fixed cost, and monthly growth constant)
    ps_rows = [
        [
            row["label"],
            f"₹{format_inr(row['price'])}",
            f"{row['margin_percent']}%",
            "Impossible" if row.get("impossible") else f"{row.get('break_even_units')} units/mo",
            f"Month {row['first_profit_month']}" if row.get("first_profit_month") else ">36 mo",
            f"Month {row['payback_month']}" if row.get("payback_month") else ">36 mo",
            f"₹{format_inr(row['cash_needed'])}" if row.get("cash_needed") is not None else "Impossible",
        ]
        for row in (pr.get("price_sensitivity") or [])
    ]
    if ps_rows:
        ps_fids = pick_fids("F_PSENS_MINUS_20", "F_PRICE_FINAL", "F_PSENS_PLUS_20")
        out_items.append({
            "table_key": "ch6_price_sensitivity",
            "chapter_number": 11,
            "block": {
                "type": "table",
                "title": "Price Sensitivity (-20% to +20% Around Current Price)",
                "headers": ["Price Shift", "Selling Price", "Margin %", "Break-Even", "1st Profit", "Payback", "Cash Needed"],
                "rows": ps_rows,
                "note": "Note: Holds unit cost, fixed monthly cost, and monthly customer growth constant; real demand may change at higher or lower prices.",
                "fact_ids": ps_fids,
            },
            "fallback_takeaway": (
                f"At ₹{format_inr(pr.get('final_price') or 0)} ({pr.get('gross_margin_percent')}% margin), "
                "price cuts raise break-even volume fast while +20% pricing lowers cash needed."
            ),
            "fallback_fact_ids": pick_fids("F_PRICE_FINAL", "F_PRICE_MARGIN_PCT"),
        })

    # 1c. Funding-Gap Levers
    gap_amt = dc.get("funding_gap") or 0
    defer_amt = dc.get("deferrable_startup_total") or 0
    presale_amt = dc.get("presale_10_revenue") or 0
    full_burn = exp.get("grand_monthly_burn") if exp.get("has_saved") else (pr.get("fixed_monthly_cost") or 0)
    lean_burn = exp.get("lean_monthly_total")
    burn_save = max(0.0, float(full_burn or 0) - float(lean_burn)) if lean_burn is not None else 0.0
    levers_rows = [
        ["Stated Budget Gap", f"₹{format_inr(gap_amt)}", f"Cash needed ₹{format_inr(pr.get('cash_needed') or 0)} vs budget cap"],
        ["Defer Non-Core Start-Up Items", f"₹{format_inr(defer_amt)}", "Delay packaging, stock, ads & website until pilot proof"],
        ["Switch to Lean Monthly Burn", f"₹{format_inr(burn_save)}/mo saved", f"Extends runway to {_clean_num(dc.get('lean_runway_months') or 0)} months" if dc.get("lean_runway_months") else "Pauses non-essential monthly overhead"],
        ["Pre-Sell First 10 Units", f"₹{format_inr(presale_amt)}", f"Covers {_clean_num(dc.get('presale_10_gap_pct') or 0)}% of gap" if dc.get("presale_10_gap_pct") else "Tests cash willingness early"],
    ]
    lv_fids = pick_fids("F_DERIVED_FUNDING_GAP", "F_DERIVED_DEFERRABLE_STARTUP", "F_DERIVED_PRESALE_10_SEATS")
    out_items.append({
        "table_key": "ch6_funding_levers",
        "chapter_number": 11,
        "block": {
            "type": "table",
            "title": "Funding-Gap Reduction Levers",
            "headers": ["Capital Lever", "Rupee Impact", "Operational Effect"],
            "rows": levers_rows,
            "fact_ids": lv_fids,
        },
        "fallback_takeaway": (
            f"Deferring ₹{format_inr(defer_amt)} in setup costs and running lean burn cuts the ₹{format_inr(gap_amt)} funding gap."
        ),
        "fallback_fact_ids": pick_fids("F_DERIVED_DEFERRABLE_STARTUP", "F_DERIVED_FUNDING_GAP"),
    })

    # --- SECTION 2 (Chapters 4 & 5 — Conditional: 2+ rivals OR 1+ differentiator) ---
    qualifies_sec2 = int(comp.get("count") or 0) >= 2 or len(stand.get("items") or []) >= 1
    if qualifies_sec2:
        pt_rows = [
            [
                pt.get("label") or pt.get("key"),
                pt.get("own_display") or "—",
                pt.get("competitor_display") or "—",
                str(pt.get("status") or "comparable").title(),
            ]
            for pt in (comp.get("points") or [])
        ]
        if int(comp.get("count") or 0) >= 2 and pt_rows:
            c2_fids = pick_fids("F_COMP_COUNT", "F_COMP_WINS", "F_COMP_MEDIAN_PRICE")
            out_items.append({
                "table_key": "ch4_competitor_matrix",
                "chapter_number": 4,
                "block": {
                    "type": "table",
                    "title": "Detailed Competitor Feature & Offer Matrix",
                    "headers": ["Dimension", "Your Offer", "Competitor Benchmark", "Comparison Status"],
                    "rows": pt_rows,
                    "fact_ids": c2_fids,
                },
                "fallback_takeaway": (
                    f"Across {comp.get('count')} recorded rivals, your offer wins {comp.get('wins')} of {comp.get('comparable')} compared dimensions."
                ),
                "fallback_fact_ids": pick_fids("F_COMP_COUNT", "F_COMP_WINS"),
            })

        st_items = stand.get("items") or []
        if len(st_items) >= 1:
            st_detail_rows = [
                [
                    it.get("title") or "Differentiator",
                    it.get("goal") or "Stand out",
                    it.get("what_to_do") or "Verify execution steps in Step 4",
                    f"₹{format_inr(it.get('one_time_cost') or 0)} / ₹{format_inr(it.get('monthly_cost') or 0)}",
                    ("Hard to copy" if it.get("hard_to_copy") else "Easy to copy") + (" · Needs proof" if it.get("needs_proof") else ""),
                ]
                for it in st_items[:8]
            ]
            s2_fids = pick_fids("F_PLAN_1", "F_STAND_UNIQUENESS", "F_STAND_ONE_TIME_COST")
            out_items.append({
                "table_key": "ch5_differentiation_roadmap",
                "chapter_number": 5,
                "block": {
                    "type": "table",
                    "title": "Differentiation Execution & Defensibility Matrix",
                    "headers": ["Differentiator", "Goal", "Action Plan", "1x / Monthly", "Defensibility"],
                    "rows": st_detail_rows,
                    "fact_ids": s2_fids,
                },
                "fallback_takeaway": (
                    f"{len(st_items)} selected differentiator(s) target {stand.get('uniqueness')}/95 uniqueness at ₹{format_inr(stand.get('one_time_cost') or 0)} upfront."
                ),
                "fallback_fact_ids": pick_fids("F_STAND_UNIQUENESS", "F_STAND_ONE_TIME_COST"),
            })

    # --- SECTION 3 (Chapter 8 — Conditional: 10+ valid responses) ---
    if int(val.get("valid_responses") or 0) >= 10:
        q_rows = [
            [
                str(q.get("text") or "Question")[:100],
                str(q.get("purpose") or "survey").replace("_", " ").title(),
                str(q.get("valid_answers") or 0),
                f"{q['positive_percent']}%" if q.get("positive_percent") is not None else "Open text",
            ]
            for q in (val.get("question_stats") or [])[:12]
        ]
        if q_rows:
            q_fids = pick_fids("F_TEST_VALID_RESPONSES", "F_TEST_EVIDENCE_SCORE", "F_TEST_STRANGERS")
            out_items.append({
                "table_key": "ch8_question_audit",
                "chapter_number": 8,
                "block": {
                    "type": "table",
                    "title": "Question-by-Question Validation Breakdown",
                    "headers": ["Survey Question", "Purpose", "Valid Answers", "Positive %"],
                    "rows": q_rows,
                    "fact_ids": q_fids,
                },
                "fallback_takeaway": (
                    f"{val.get('valid_responses')} valid responses scored {val.get('evidence_score')}/100 with {val.get('strangers_count')} unbiased stranger replies."
                ),
                "fallback_fact_ids": pick_fids("F_TEST_VALID_RESPONSES", "F_TEST_EVIDENCE_SCORE"),
            })

        bias_rows = [
            ["Valid Non-Spam Responses", str(val.get("valid_responses") or 0), f"{val.get('strangers_count', 0)} strangers vs {val.get('friends_count', 0)} friends ({val.get('friend_share_percent', 0)}% friend share)"],
            ["Excluded Noise", str(int(val.get("spam_excluded") or 0) + int(val.get("screened_out_excluded") or 0)), f"{val.get('spam_excluded', 0)} spam, {val.get('screened_out_excluded', 0)} screened out"],
            ["Channels Breakdown", ", ".join(f"{k}: {cnt}" for k, cnt in (val.get("channels_breakdown") or {}).items()) or "Direct", f"{val.get('slot_bookings_count', 0)} slot bookings"],
        ]
        b_fids = pick_fids("F_TEST_STRANGERS", "F_TEST_FRIEND_PCT", "F_TEST_EXCLUDED_SPAM")
        out_items.append({
            "table_key": "ch8_sample_audit",
            "chapter_number": 8,
            "block": {
                "type": "table",
                "title": "Sample Quality, Channel & Friend-Bias Audit",
                "headers": ["Audit Check", "Count / Channels", "Interpretation"],
                "rows": bias_rows,
                "fact_ids": b_fids,
            },
            "fallback_takeaway": (
                f"Sample holds {val.get('strangers_count', 0)} strangers vs {val.get('friends_count', 0)} friends after removing {val.get('spam_excluded', 0)} spam entries."
            ),
            "fallback_fact_ids": pick_fids("F_TEST_STRANGERS", "F_TEST_FRIENDS"),
        })

    # --- SECTION 4 (Chapter 12 in Detailed — ALWAYS built, using Step 7 pass marks) ---
    pm = val.get("pass_marks") or {}
    min_int = pm.get("min_interviews", 10)
    min_int_pct = pm.get("min_interview_yes_pct", 70)
    min_surv = pm.get("min_survey_answers", 30)
    min_surv_pct = pm.get("min_survey_pay_pct", 40)
    wl_tgt = pm.get("waitlist_target", 20)
    px_min = pm.get("price_test_min_pct", 30)
    px_max = pm.get("price_test_max_pct", 80)

    gate_rows = [
        ["Days 1–30: Discovery & Survey", f"Complete {min_int} interviews + {min_surv}-response survey", f">={min_int_pct}% interview yes; >={min_surv_pct}% survey pay", f"<{min_surv_pct}% pay at ₹{format_inr(pr.get('final_price') or 0)} triggers price/offer pivot", f"Lean burn ₹{format_inr(lean_burn if lean_burn is not None else (pr.get('fixed_monthly_cost') or 0))}/mo"],
        ["Days 31–60: Waitlist & Price Test", f"Collect waitlist signups & run ₹{format_inr(pr.get('final_price') or 0)} price test", f">={wl_tgt} waitlist signups; {px_min}-{px_max}% price pass", f"<{px_min}% price acceptance -> cut price or differentiate", f"Keep ₹{format_inr(defer_amt)} deferrable items paused"],
        ["Days 61–90: Pilot & Funding Gate", f"Close 10-seat paid pilot & decide funding vs cuts", f"10 paid units (₹{format_inr(presale_amt)}) + funding plan", f"No path to {pr.get('break_even_units') or 'target'} break-even -> halt hiring", f"Stay within ₹{format_inr(dc.get('budget_cap') or pr.get('cash_needed') or 0)} cap"],
    ]
    g_fids = pick_fids("F_TEST_PASS_MARKS", "F_EXP_LEAN_BURN", "F_BREAK_EVEN_UNITS")
    out_items.append({
        "table_key": "ch10_gate_matrix",
        "chapter_number": 12,
        "block": {
            "type": "table",
            "title": "90-Day Milestone Gates & Step 7 Pass Marks",
            "headers": ["Execution Window", "Core Activity", "Step 7 Pass Mark", "Pivot / Kill Trigger", "Cash Guardrail"],
            "rows": gate_rows,
            "fact_ids": g_fids,
        },
        "fallback_takeaway": (
            f"Pass marks require >={min_int_pct}% interview yes, >={min_surv_pct}% survey pay, and {wl_tgt}+ waitlist signups before hiring."
        ),
        "fallback_fact_ids": pick_fids("F_TEST_PASS_MARKS", "F_EXP_LEAN_BURN"),
    })

    # 12b. Go / Conditional Go / Pivot Decision Scorecard
    scorecard_rows = [
        ["Current Deterministic Verdict", str(v.get("label") or "Conditional Go"), f"{v.get('success_rate')}% feasibility ({v.get('confidence')} confidence)"],
        ["Step 2 Potential Score", f"{v.get('potential_score')}/100", f"Input completeness: {v.get('input_completeness')}"],
        ["Step 7 Real-World Proof", f"{val.get('evidence_score')}/100" if val.get("has_tests") else "Not tested yet", f"Evidence strength: {v.get('evidence_strength')}; threshold >=50 with Medium/High confidence"],
        ["Funding Gap Resolution", f"₹{format_inr(gap_amt)} shortfall" if gap_amt else "Covered", f"Cut ₹{format_inr(defer_amt)} deferrable setup or fund gap before scaling"],
    ]
    sc_fids = pick_fids("F_VERDICT", "F_SUCCESS_RATE", "F_TEST_EVIDENCE_SCORE")
    out_items.append({
        "table_key": "ch12_verdict_scorecard",
        "chapter_number": 12,
        "block": {
            "type": "table",
            "title": "Deterministic Go / Conditional Go / Pivot Scorecard",
            "headers": ["Decision Criterion", "Current Reading", "Unlock Condition for Go"],
            "rows": scorecard_rows,
            "fact_ids": sc_fids,
        },
        "fallback_takeaway": (
            f"{v.get('label') or 'Conditional Go'} ({v.get('success_rate')}% feasibility) upgrades only after passing Step 7 proof and closing the ₹{format_inr(gap_amt)} gap."
        ),
        "fallback_fact_ids": pick_fids("F_VERDICT", "F_SUCCESS_RATE"),
    })

    return out_items


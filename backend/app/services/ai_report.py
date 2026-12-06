"""AI Business Validation Report orchestration, 5-call Gemini pipeline, persistence & cost controls (Phases 2–4, 8–10, 16)."""
from __future__ import annotations

import json
import secrets
import threading
import time
from datetime import datetime, timedelta, timezone
from typing import Any, Callable, Optional

import requests
from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import (
    AI_REPORT_BUDGET_ALERT_INR,
    ENABLE_REPORT_GROUNDING,
    GEMINI_API_KEY,
    MAX_AI_DAILY_COST_INR,
    MAX_AI_REPORTS_PER_USER_DAY,
    REPORT_FLASH_MODEL,
    REPORT_PRO_MODEL,
    USD_TO_INR_RATE,
)
from app.database import SessionLocal
from app.models import AiReport, AiReportSection, Idea, User
from app.services.fact_pack import compact_fact_pack_for_prompt, prepare_report_fact_pack
from app.services.ml_standout import analyze_feature_portfolio
from app.services.pricing import run_monte_carlo_simulation
from app.services.standout import format_inr
from app.services.report_validator import (
    CHAPTER_META,
    build_detailed_addendum_blocks,
    build_fallback_section,
    count_section_words,
    enrich_stored_section,
    validate_generated_section,
    validate_table_takeaway,
)

PROMPT_VERSION = "v2.5"
STALE_JOB_SECONDS = 300

DEPTH_SPECS: dict[str, dict[str, Any]] = {
    "brief": {
        "pages": "5 chapters · ~5 body pages (+ cover & appendix)",
        "target_total_words": 1700,
        "min_section_words": 110,
        "target_section_words": 330,
        "max_section_words": 680,
        "max_output_tokens": 3600,
        "style_note": "Produce 5 full, high-signal chapters (~330 words per chapter; do NOT shrink chapters to bare bullet stubs). Keep each included chapter thorough with clear tables and grounded numbers.",
    },
    "standard": {
        "pages": "10 chapters · 8–10 body pages (+ cover & appendix)",
        "target_total_words": 3500,
        "min_section_words": 110,
        "target_section_words": 350,
        "max_section_words": 680,
        "max_output_tokens": 4096,
        "style_note": "Write a comprehensive 10-chapter advisor dossier (~350 words per chapter) balancing executive clarity, data tables, and tactical guidance.",
    },
    "detailed": {
        "pages": "14 chapters · 12–16 body pages (+ cover & appendix)",
        "target_total_words": 5400,
        "min_section_words": 130,
        "target_section_words": 380,
        "max_section_words": 780,
        "max_output_tokens": 6144,
        "style_note": "DETAILED 14-CHAPTER REPORT: Write rich chapters (~380 words per chapter across all core chapters, keeping structured comparison tables, tactical bullets, and clean prose without padding or repetition).",
    },
}

MODEL_RATES_USD_PER_1M: dict[str, dict[str, Any]] = {
    "gemini-3.5-flash-lite": {"input": 0.10, "output": 0.40, "thinking_budget": 0},
    "gemini-3.5-flash": {"input": 0.30, "output": 2.50, "thinking_budget": 256},
    "gemini-2.5-flash": {"input": 0.30, "output": 2.50, "thinking_budget": 1024},
    "gemini-2.5-flash-lite": {"input": 0.10, "output": 0.40, "thinking_budget": 512},
    "gemini-flash-lite-latest": {"input": 0.10, "output": 0.40, "thinking_budget": 0},
    "gemini-2.5-pro": {"input": 1.25, "output": 10.00, "thinking_budget": 1024},
}

CALL_SPECS: list[dict[str, Any]] = [
    {
        "call_index": 1,
        "chapters": [1, 2],
        "must_answer": {
            1: [
                "Lead with the deterministic verdict (Go / Conditional Go / Pivot), unit margin %, break-even sales/mo, and exact billing unit from F_PRICE_BILLING_UNIT.",
                "Connect budget cap vs cash_needed & startup_total (exact funding gap ₹, budget multiple x, and runway months); include the 10-seat pre-sell reality check (F_DERIVED_PRESALE_10_SEATS) showing pre-sales alone cannot fund the gap without cutting start-up costs or raising capital.",
                "Connect selling price vs rival median & benchmark (exact % diff), chosen differentiators count, and untested proof status; place ALL data_gaps and a Top 3 Actions list ONLY here.",
            ],
            2: [
                "Interpret what experience, solo/team setup, weekly hours, stated budget band, and stage together mean operationally (not just listing them).",
                "List ONLY exact Step 6 role names & requirements from expenses.items — state explicitly that delivery vs outreach duty assignments between founder and staff are not recorded in Step 6 (only qualify any split as 'suggested, not recorded').",
            ],
        },
    },
    {
        "call_index": 2,
        "chapters": [3, 4],
        "must_answer": {
            3: [
                "Explain Step 2 potential score, input completeness, penalty points, and the strongest vs weakest of all 5 weighted dimensions.",
                "Explicitly reconcile Step 2 customers_per_month vs buy_share using derived_cross_checks (F_DERIVED_PEOPLE_TO_REACH, F_DERIVED_BUYERS_IF_REACH_POOL, F_DERIVED_BE_SHARE_TARGET_PCT) in one clear sentence, and state what 1 billed unit means from F_PRICE_BILLING_UNIT.",
            ],
            4: [
                "Include a Competitor Comparison Table (Competitor, Price, Recorded Features, Notes) and compare price vs rival(s) and market benchmark. If competitor count == 1, state explicitly 'Only 1 rival recorded — benchmark is thin; audit at least 3 rivals before launch'.",
                "Assess competitive vulnerability: when zero Step 4 differentiators are saved, propose 2–3 concrete differentiators clearly labelled 'Suggested (not yet selected)'.",
            ],
        },
    },
    {
        "call_index": 3,
        "chapters": [5, 6],
        "must_answer": {
            5: [
                "Define the initial MVP / pilot scope (price, exact billing unit from F_PRICE_BILLING_UNIT, quality tier, lean delivery format) and cross-reference Chapter 4 once instead of repeating parity-pricing bullets.",
                "If zero Step 4 differentiators are selected, headline accordingly; if differentiators ARE chosen, evaluate projected uniqueness/score lift, hard-to-copy vs proof-needed traits, and upfront/monthly fit.",
            ],
            6: [
                "Include an itemized Start-Up Cost Breakdown Table from pricing.startup_items identifying which costs are deferrable/cuttable for a lean pilot (never use raw word 'subscription' or 'tier' unless present in Fact Pack).",
                "Critique pricing, unit cost, gross margin %, pre-sell 10-seat reality check, break-even sales/mo, cash needed vs budget cap, and interpret all 5 existing sensitivity scenarios.",
            ],
        },
    },
    {
        "call_index": 4,
        "chapters": [7, 8],
        "must_answer": {
            7: [
                "Itemize EVERY Step 6 expense using its exact saved name and requirement (NEVER opaque 'Other ₹8,000').",
                "Contrast Full Monthly Burn (F_EXP_GRAND_MONTHLY_BURN) with Lean Burn Mode (F_EXP_LEAN_BURN = rent + servers + standout, pausing hire & other/ads -> F_DERIVED_LEAN_RUNWAY_MO months runway).",
            ],
            8: [
                "If not tested yet (zero responses), do NOT print tables of zeros and do NOT invent generic flyers — present the exact enabled Step 7 test methods from validation.enabled_methods_labels.",
                "If tested, evaluate evidence strength, sample quality (strangers vs friends %, excluded spam/screened out), and cite exact anonymized verbatim quotes.",
            ],
        },
    },
    {
        "call_index": 5,
        "chapters": [9, 10],
        "must_answer": {
            9: [
                "Build a 5-column risk register table (Risk, Severity, Likelihood, Trigger Condition, Mitigation) preserving exact Severity, Likelihood, Trigger Condition, and Mitigation from fact_pack.risks for every risk row without altering severity/likelihood or swapping triggers.",
            ],
            10: [
                "Build a staged Days 1–30 / 31–60 / 61–90 plan using Lean Burn (F_EXP_LEAN_BURN), actual enabled Step 7 methods, an explicit Funding / Cost-Cut Decision Gate, and an objective Day 31–60 <40% acceptance pivot gate (refer to sources ONLY as S1–S6, never conflicting with [n] citation numbers).",
            ],
        },
    },
]

_MUST_BY_CH: dict[int, list[str]] = {
    ch: pts
    for spec in CALL_SPECS
    for ch, pts in spec["must_answer"].items()
}


def _call_specs_for_depth(depth: str) -> list[dict[str, Any]]:
    """Scale chapter count by body pages (Brief=5 chapters, Standard=10, Detailed=14) without shrinking chapters."""
    if depth == "brief":
        return [
            {
                "call_index": 1,
                "chapters": [1, 3],
                "must_answer": {1: _MUST_BY_CH[1], 3: _MUST_BY_CH[3]},
            },
            {
                "call_index": 2,
                "chapters": [6, 8],
                "must_answer": {6: _MUST_BY_CH[6], 8: _MUST_BY_CH[8]},
            },
            {
                "call_index": 3,
                "chapters": [10],
                "must_answer": {10: _MUST_BY_CH[10]},
            },
        ]
    return CALL_SPECS

SYSTEM_PROMPT = (
    "You are EvaRisk's candid senior advisor for first-time Indian founders. "
    "Interpret and connect facts across chapters; never calculate, round, convert, or invent numbers. "
    "Use pre-computed comparisons in derived_cross_checks verbatim. "
    "Use ONLY commercial/pricing words ('subscription', 'subscriber', 'tier', 'SaaS', 'churn') if those exact words appear in recorded Fact Pack values; otherwise use F_PRICE_BILLING_UNIT strictly. "
    "Every headline MUST state a specific numerical finding or decision trade-off (<= 20 words, NEVER echo the chapter title). "
    "Every block MUST cite only the 1 to 3 strongest F_* Fact IDs in fact_ids (max 3 per block) and NEVER put raw F_* tokens in prose, tables, or headlines. "
    "Never use hype filler words ('perfectly', 'seamlessly', 'game-changer', 'disruptive'), avoid 'an live'/'an unique' grammar slips, and never repeat sentences. "
    "Put consolidated data_gaps and a Top 3 Immediate Actions list ONLY in Chapter 1 (leave data_gaps empty on Chapters 2–10). "
    "Use exact Indian Rupee grouping (₹2,500), singular/plural grammar ('1 rival', '1 person'), and separate Input completeness vs Evidence strength. "
    "Output only schema-valid JSON."
)

# Per-idea synchronization to prevent concurrent duplicate full generations cleanly
_IDEA_LOCKS_GUARD = threading.Lock()
_IDEA_LOCKS: dict[int, threading.Lock] = {}

# Signature matches (call_spec, system_prompt, user_prompt, model_name, max_tokens, thinking_budget, expected_section_ids) -> (parsed_dict, usage_dict)
GeminiCaller = Callable[
    [dict[str, Any], str, str, str, int, int],
    tuple[dict[str, Any], dict[str, int]],
]
_CUSTOM_GEMINI_CALLER: Optional[GeminiCaller] = None
_WORKER_SESSION_FACTORY: Optional[Callable[[], Session]] = None


def set_custom_gemini_caller(caller: Optional[GeminiCaller]) -> None:
    """Allow unit tests to swap Gemini network calls cleanly without touching domain code."""
    global _CUSTOM_GEMINI_CALLER
    _CUSTOM_GEMINI_CALLER = caller


def set_worker_session_factory(factory: Optional[Callable[[], Session]]) -> None:
    """Allow test harnesses to bind the background worker to an in-memory DB session factory."""
    global _WORKER_SESSION_FACTORY
    _WORKER_SESSION_FACTORY = factory


def _lock_for_idea(idea_id: int) -> threading.Lock:
    with _IDEA_LOCKS_GUARD:
        lk = _IDEA_LOCKS.get(idea_id)
        if lk is None:
            lk = threading.Lock()
            _IDEA_LOCKS[idea_id] = lk
        return lk


def resolve_model_name(model_tier: str) -> str:
    return REPORT_PRO_MODEL if str(model_tier or "flash").lower() == "pro" else REPORT_FLASH_MODEL


def _model_rate(model_name: str) -> dict[str, Any]:
    low = (model_name or "").lower()
    if model_name in MODEL_RATES_USD_PER_1M:
        return MODEL_RATES_USD_PER_1M[model_name]
    if "pro" in low:
        return MODEL_RATES_USD_PER_1M["gemini-2.5-pro"]
    if "lite" in low:
        return MODEL_RATES_USD_PER_1M["gemini-2.5-flash-lite"]
    return MODEL_RATES_USD_PER_1M["gemini-2.5-flash"]


def estimate_cost_usd_inr(
    model_name: str,
    input_tokens: int,
    output_tokens: int,
    thinking_tokens: int = 0,
) -> tuple[float, float]:
    rate = _model_rate(model_name)
    billable_out = max(0, int(output_tokens)) + max(0, int(thinking_tokens))
    usd = (max(0, int(input_tokens)) / 1_000_000.0) * rate["input"] + (billable_out / 1_000_000.0) * rate["output"]
    inr = usd * USD_TO_INR_RATE
    return round(usd, 6), round(inr, 4)


def gemini_call_response_schema() -> dict[str, Any]:
    """OpenAPI-subset schema accepted by Gemini REST structured JSON output."""
    block_props = {
        "type": {
            "type": "STRING",
            "enum": ["paragraph", "bullets", "table", "callout"],
            "description": "Block kind. paragraph requires text+fact_ids; bullets requires items+fact_ids; table requires headers+rows+fact_ids; callout requires tone+title+text+fact_ids.",
        },
        "text": {"type": "STRING", "description": "Non-empty body text for paragraph or callout blocks."},
        "items": {"type": "ARRAY", "items": {"type": "STRING"}, "description": "1 to 10 concise bullet strings for bullets blocks."},
        "headers": {"type": "ARRAY", "items": {"type": "STRING"}, "description": "Column headings for table blocks."},
        "rows": {"type": "ARRAY", "items": {"type": "ARRAY", "items": {"type": "STRING"}}, "description": "Matrix rows matching headers column count."},
        "tone": {"type": "STRING", "enum": ["info", "positive", "warning", "critical"], "description": "Visual callout severity tone."},
        "title": {"type": "STRING", "description": "Required concise title when type is callout."},
        "fact_ids": {"type": "ARRAY", "items": {"type": "STRING"}, "description": "Required list of exact F_* Fact Pack IDs supporting every number or claim in this block."},
    }
    section_schema = {
        "type": "OBJECT",
        "properties": {
            "section_id": {"type": "STRING"},
            "headline": {"type": "STRING", "description": "Crisp <= 20 word headline summarizing the main finding."},
            "blocks": {
                "type": "ARRAY",
                "items": {
                    "type": "OBJECT",
                    "properties": block_props,
                    "required": ["type", "fact_ids"],
                },
            },
            "data_gaps": {"type": "ARRAY", "items": {"type": "STRING"}},
            "next_action": {"type": "STRING"},
        },
        "required": ["section_id", "headline", "blocks", "data_gaps", "next_action"],
    }
    return {
        "type": "OBJECT",
        "properties": {
            "sections": {
                "type": "ARRAY",
                "items": section_schema,
            }
        },
        "required": ["sections"],
    }


def _strip_json_fences(raw_text: str) -> str:
    txt = (raw_text or "").strip()
    if txt.startswith("```"):
        lines = txt.splitlines()
        if lines and lines[0].startswith("```"):
            lines = lines[1:]
        if lines and lines[-1].strip() == "```":
            lines = lines[:-1]
        txt = "\n".join(lines).strip()
    return txt


def _detailed_takeaways_response_schema() -> dict[str, Any]:
    return {
        "type": "OBJECT",
        "properties": {
            "takeaways": {
                "type": "ARRAY",
                "items": {
                    "type": "OBJECT",
                    "properties": {
                        "table_key": {"type": "STRING"},
                        "text": {"type": "STRING", "description": "One-line takeaway <= 30 words."},
                        "fact_ids": {"type": "ARRAY", "items": {"type": "STRING"}},
                    },
                    "required": ["table_key", "text", "fact_ids"],
                },
            }
        },
        "required": ["takeaways"],
    }


def _call_gemini_rest(
    call_spec: dict[str, Any],
    system_prompt: str,
    user_prompt: str,
    model_name: str,
    max_output_tokens: int,
    thinking_budget: int,
    response_schema: Optional[dict[str, Any]] = None,
) -> tuple[dict[str, Any], dict[str, int]]:
    if _CUSTOM_GEMINI_CALLER is not None:
        return _CUSTOM_GEMINI_CALLER(
            call_spec,
            system_prompt,
            user_prompt,
            model_name,
            max_output_tokens,
            thinking_budget,
        )

    if not GEMINI_API_KEY:
        raise RuntimeError("GEMINI_API_KEY is not configured.")

    gen_cfg: dict[str, Any] = {
        "temperature": 0.3,
        "maxOutputTokens": max(8192, int(max_output_tokens)) if thinking_budget > 0 else max(4096, int(max_output_tokens)),
        "responseMimeType": "application/json",
        "responseSchema": response_schema or gemini_call_response_schema(),
    }
    if thinking_budget > 0 and ("2.5" in model_name.lower() or "3.5-flash" in model_name.lower()):
        budget = max(128, int(thinking_budget)) if "pro" in model_name.lower() else int(thinking_budget)
        gen_cfg["thinkingConfig"] = {"thinkingBudget": budget}

    payload: dict[str, Any] = {
        "system_instruction": {"parts": [{"text": system_prompt}]},
        "contents": [{"role": "user", "parts": [{"text": user_prompt}]}],
        "generationConfig": gen_cfg,
    }
    if ENABLE_REPORT_GROUNDING:
        payload["tools"] = [{"google_search": {}}]

    if "pro" in model_name.lower() or model_name == "gemini-3.5-flash":
        candidates_models = [model_name, "gemini-3.5-flash", "gemini-3.5-flash-lite", "gemini-flash-lite-latest"]
    else:
        candidates_models = [model_name, "gemini-3.5-flash-lite", "gemini-flash-lite-latest", "gemini-3.5-flash"]
    seen_m: list[str] = []
    for cm in candidates_models:
        if cm and cm not in seen_m:
            seen_m.append(cm)

    resp = None
    last_err = ""
    for candidate_model in seen_m:
        url = f"https://generativelanguage.googleapis.com/v1beta/models/{candidate_model}:generateContent"
        try:
            r_try = requests.post(
                url,
                headers={
                    "Content-Type": "application/json",
                    "x-goog-api-key": GEMINI_API_KEY,
                },
                json=payload,
                timeout=75,
            )
            if r_try.status_code == 200:
                resp = r_try
                break
            last_err = f"Gemini ({candidate_model}) HTTP {r_try.status_code}: {r_try.text[:300]}"
            if r_try.status_code not in {404, 429, 503}:
                break
        except requests.RequestException as exc:
            last_err = f"Gemini network error ({candidate_model}): {exc}"

    if resp is None:
        raise RuntimeError(last_err or "Gemini request failed.")

    body = resp.json()
    usage_raw = body.get("usageMetadata") or {}
    in_tok = int(usage_raw.get("promptTokenCount") or 0)
    cand_tok = int(usage_raw.get("candidatesTokenCount") or 0)
    think_tok = int(usage_raw.get("thoughtsTokenCount") or 0)

    candidates = body.get("candidates") or []
    if not candidates:
        raise RuntimeError("Gemini returned empty candidates.")
    parts = ((candidates[0].get("content") or {}).get("parts")) or []
    raw_json_str = ""
    for part in parts:
        if isinstance(part, dict) and part.get("text") and not part.get("thought"):
            raw_json_str += part["text"]
    if not raw_json_str and parts:
        raw_json_str = str(parts[-1].get("text") or "")

    cleaned = _strip_json_fences(raw_json_str)
    try:
        parsed = json.loads(cleaned)
    except json.JSONDecodeError as exc:
        raise RuntimeError(f"Gemini returned invalid JSON: {exc}") from exc

    return parsed, {
        "input_tokens": in_tok,
        "output_tokens": cand_tok,
        "thinking_tokens": think_tok,
    }


def _build_section_prompt(
    *,
    chapters: list[int],
    call_spec: dict[str, Any],
    fact_pack: dict[str, Any],
    depth: str,
    language: str,
    prior_headlines: list[str],
    retry_feedback: Optional[list[str]] = None,
) -> str:
    spec = DEPTH_SPECS.get(depth, DEPTH_SPECS["standard"])
    section_defs = []
    for ch in chapters:
        sec_id, sec_title = CHAPTER_META[ch]
        section_defs.append({
            "chapter_number": ch,
            "section_id": sec_id,
            "title": sec_title,
            "target_words": spec["target_section_words"],
            "must_answer_questions": call_spec["must_answer"].get(ch, []),
        })

    compact_pack = compact_fact_pack_for_prompt(fact_pack, chapters=chapters)
    quotes = (fact_pack.get("validation") or {}).get("verbatim_quotes") or []

    instructions = {
        "task": f"Generate section JSON object(s) strictly for chapters {chapters}.",
        "page_range": spec["pages"],
        "depth": depth,
        "language": language,
        "word_budget_per_section": f"~{spec['target_section_words']} words (allowed {spec['min_section_words']}–{spec['max_section_words']} words)",
        "style_guidance": spec["style_note"],
        "sections_to_write": section_defs,
        "earlier_chapter_headlines": prior_headlines[-6:],
        "approved_block_types": [
            "paragraph: {type, text (required, >=1 sentence), fact_ids (required F_* IDs)}",
            "bullets: {type, items (required non-empty array), fact_ids (required F_* IDs)}",
            "table: {type, headers (required), rows (required), fact_ids (required F_* IDs)}",
            "callout: {type, tone(info|positive|warning|critical), title (REQUIRED), text (REQUIRED), fact_ids (required F_* IDs)}",
        ],
        "strict_block_rules": (
            "NEVER emit an empty block. Every callout MUST have both title and text. "
            "Every block with numbers, %, or ₹ MUST include the 1 to 3 strongest matching F_* IDs in fact_ids (never more than 3). "
            "Put F_* IDs ONLY inside each block's fact_ids array — NEVER write raw tokens like F_VERDICT or F_CASH_NEEDED inside headline, paragraph, bullets, or table prose."
        ),
        "verified_verbatim_quotes": quotes,
    }
    if depth == "detailed":
        instructions["detailed_length_rule"] = (
            "CRITICAL: This is a DETAILED 12-15 page dossier. Each chapter MUST be at least 350 words "
            "(target ~550 words) using 4-6 blocks: at least two thorough multi-sentence analytical paragraphs "
            "(90-140 words each) + a structured table + tactical bullets + a callout where relevant."
        )
    if retry_feedback:
        instructions["CRITICAL_FIX_REQUIRED"] = (
            "Your previous output failed strict validation. Fix EVERY listed issue using ONLY verified numbers and quotes from fact_pack_json: "
            + " | ".join(retry_feedback)
        )

    return (
        "INSTRUCTIONS_JSON:\n"
        + json.dumps(instructions, ensure_ascii=False, separators=(",", ":"))
        + "\n\nREAD_ONLY_FACT_PACK_JSON:\n"
        + compact_pack
    )


def _attach_detailed_addendums_and_takeaways(
    sec_by_ch: dict[int, AiReportSection],
    fact_pack: dict[str, Any],
    *,
    model_name: str,
    language: str,
) -> None:
    """Append Detailed-only deterministic tables and validated 1-line AI takeaways (<=30 words, 2+ facts)."""
    addendums = build_detailed_addendum_blocks(fact_pack)
    if not addendums:
        return

    table_summaries = [
        {
            "table_key": item["table_key"],
            "title": item["block"].get("title"),
            "headers": item["block"].get("headers"),
            "rows": (item["block"].get("rows") or [])[:8],
            "suggested_fact_ids": item["fallback_fact_ids"],
        }
        for item in addendums
    ]
    prompt_obj = {
        "task": "Write ONE concise 1-line takeaway (max 30 words) per table_key using ONLY verified numbers from fact_pack and citing >=2 F_* fact_ids.",
        "language": language,
        "rules": [
            "Strictly <= 30 words per takeaway.",
            "Cite 2 or 3 exact F_* IDs in fact_ids (never put F_* tokens in text).",
            "Never use words like 'subscription' or 'tier' unless present in Fact Pack.",
        ],
        "tables": table_summaries,
    }
    user_prompt = (
        "INSTRUCTIONS_JSON:\n"
        + json.dumps(prompt_obj, ensure_ascii=False, separators=(",", ":"))
        + "\n\nREAD_ONLY_FACT_PACK_JSON:\n"
        + compact_fact_pack_for_prompt(fact_pack)
    )

    takeaway_by_key: dict[str, dict[str, Any]] = {}
    extra_in = extra_out = extra_think = 0
    try:
        parsed, usage = _call_gemini_rest(
            {"call_index": 6, "chapters": [], "kind": "detailed_takeaways"},
            SYSTEM_PROMPT,
            user_prompt,
            REPORT_FLASH_MODEL,
            1500,
            0,
            response_schema=_detailed_takeaways_response_schema(),
        )
        extra_in = int(usage.get("input_tokens") or 0)
        extra_out = int(usage.get("output_tokens") or 0)
        extra_think = int(usage.get("thinking_tokens") or 0)
        for row in parsed.get("takeaways") or []:
            if isinstance(row, dict) and row.get("table_key"):
                takeaway_by_key[str(row["table_key"])] = row
    except Exception:
        takeaway_by_key = {}

    by_chapter: dict[int, list[dict[str, Any]]] = {}
    for item in addendums:
        blk = dict(item["block"])
        raw_tw = takeaway_by_key.get(item["table_key"])
        if raw_tw:
            ok, clean_tw, valid_fids, _ = validate_table_takeaway(
                str(raw_tw.get("text") or ""),
                list(raw_tw.get("fact_ids") or []),
                fact_pack,
            )
            if ok:
                blk["takeaway"] = clean_tw
                blk["takeaway_fact_ids"] = valid_fids
            else:
                blk["takeaway"] = item["fallback_takeaway"]
                blk["takeaway_fact_ids"] = item["fallback_fact_ids"]
        else:
            blk["takeaway"] = item["fallback_takeaway"]
            blk["takeaway_fact_ids"] = item["fallback_fact_ids"]
        by_chapter.setdefault(int(item["chapter_number"]), []).append(blk)

    detailed_titles = {item["block"].get("title") for item in addendums}
    pr = fact_pack.get("pricing") or {}
    dc = fact_pack.get("derived_cross_checks") or {}
    v = fact_pack.get("verdict") or {}
    val = fact_pack.get("validation") or {}

    for ch_num, new_blocks in by_chapter.items():
        row = sec_by_ch.get(ch_num)
        if not row:
            continue
        if ch_num in (11, 12):
            sec_id, sec_title = CHAPTER_META[ch_num]
            if ch_num == 11:
                hl = (
                    f"36-month cash trajectory, -20% to +20% pricing & ₹{format_inr(dc.get('funding_gap') or 0)} levers"
                    if (dc.get("funding_gap") or 0) > 0
                    else f"36-month cash trajectory & price sensitivity around ₹{format_inr(pr.get('final_price') or 0)}"
                )
                intro = (
                    f"This financial deep dive models cumulative cash across all 36 months at ₹{format_inr(pr.get('final_price') or 0)} "
                    f"per {pr.get('billing_unit') or 'unit'}, tests -20% to +20% price shifts holding unit cost and growth constant, "
                    f"and quantifies how deferring ₹{format_inr(dc.get('deferrable_startup_total') or 0)} in start-up items affects launch cash."
                )
                intro_fids = [f for f in ("F_PRICE_FINAL", "F_CASH_NEEDED", "F_DERIVED_DEFERRABLE_STARTUP") if f in (fact_pack.get("facts") or {})]
                next_act = None
            else:
                hl = f"{v.get('label') or 'Conditional Go'} ({v.get('success_rate')}% feasibility): Step 7 pass marks & Go/Pivot gates"
                intro = (
                    f"Your deterministic {v.get('label') or 'Conditional Go'} verdict ({v.get('success_rate')}% feasibility) is governed by "
                    f"Step 2 potential ({v.get('potential_score')}/100) and Step 7 evidence ({val.get('evidence_strength') or 'Low'}). "
                    "Pass every quantitative Step 7 gate below before deploying non-essential fixed capital."
                )
                intro_fids = [f for f in ("F_VERDICT", "F_SUCCESS_RATE", "F_TEST_PASS_MARKS") if f in (fact_pack.get("facts") or {})]
                next_act = "Clear Days 1–30 Step 7 pass marks before unlocking start-up spend."

            sec_dict = {
                "section_id": sec_id,
                "chapter_number": ch_num,
                "title": sec_title,
                "headline": hl[:180],
                "blocks": [{"type": "paragraph", "text": intro, "fact_ids": intro_fids[:3]}] + new_blocks,
                "data_gaps": [],
                "next_action": next_act,
                "is_fallback": False,
                "validation_notes": [],
                "word_count": 0,
            }
            # Recompute accurate word count
            sec_dict["word_count"] = sum(
                len(str(cell).split())
                for b in sec_dict["blocks"]
                for row_cells in ([b.get("text") or "", b.get("title") or "", b.get("note") or "", b.get("takeaway") or ""], b.get("headers") or [], *(b.get("rows") or []))
                for cell in (row_cells if isinstance(row_cells, list) else [row_cells])
                if cell
            )
            row.status = "completed"
            row.is_fallback = False
            row.section_json = json.dumps(sec_dict, ensure_ascii=False)
            continue

        if not row.section_json:
            continue
        try:
            sec_dict = json.loads(row.section_json)
        except json.JSONDecodeError:
            continue
        base_blocks = [
            b
            for b in (sec_dict.get("blocks") or [])
            if b.get("title") not in detailed_titles
        ]
        sec_dict["blocks"] = base_blocks + new_blocks
        added_words = sum(
            len(str(cell).split())
            for b in new_blocks
            for row_cells in ([b.get("title") or "", b.get("note") or "", b.get("takeaway") or ""], b.get("headers") or [], *(b.get("rows") or []))
            for cell in (row_cells if isinstance(row_cells, list) else [row_cells])
            if cell
        )
        sec_dict["word_count"] = int(sec_dict.get("word_count") or 0) + added_words
        row.section_json = json.dumps(sec_dict, ensure_ascii=False)

    # Build Chapters 13 (Monte Carlo + Semantic ML) and 14 (Plain-English AI & ML Guide) for Detailed reports
    mc = run_monte_carlo_simulation(
        final_price=float(pr.get("final_price") or 0),
        cost_per_unit=float(pr.get("cost_per_unit") or 0),
        fixed_monthly_cost=float(pr.get("fixed_monthly_cost") or 0),
        monthly_growth=float(pr.get("monthly_growth") or 1),
        startup_total=float(pr.get("startup_total") or 0),
    )
    comp_items_ml = [
        {
            "name": c.get("name") or "Competitor",
            "features": c.get("features") or [],
            "notes": c.get("notes") or "",
        }
        for c in ((fact_pack.get("competitors") or {}).get("items") or [])
    ]
    stand_pack = fact_pack.get("standout") or {}
    stand_items_ml = [
        {
            "title": it.get("title") or "Feature",
            "what_to_do": it.get("what_to_do") or "",
            "one_time_cost": it.get("one_time_cost") or 0,
            "monthly_cost": it.get("monthly_cost") or 0,
            "hard_to_copy": bool(it.get("hard_to_copy")),
            "is_custom": bool(it.get("is_custom")),
        }
        for it in (stand_pack.get("chosen_items") or [])
    ]
    sml = analyze_feature_portfolio(
        comp_items_ml,
        stand_items_ml,
        current_score=int((fact_pack.get("assessment") or {}).get("total_score") or 50),
        new_score=int(stand_pack.get("projected_potential_score") or 50),
        uniqueness=int(stand_pack.get("uniqueness_score") or 35),
        one_time_cost=float(stand_pack.get("one_time_cost") or 0),
        monthly_cost=float(stand_pack.get("monthly_cost") or 0),
        one_time_budget=stand_pack.get("one_time_budget"),
        monthly_budget=stand_pack.get("monthly_budget"),
    )

    if 13 in sec_by_ch:
        ch13_id, ch13_title = CHAPTER_META[13]
        ch13_blocks: list[dict[str, Any]] = [
            {
                "type": "paragraph",
                "text": (
                    f"To stress-test your launch beyond static projections, EvaRisk simulated {mc['trials']:,} random 36-month futures "
                    f"varying monthly sales demand (±25%) and unit/overhead costs (±8%). Under these real-world fluctuations, "
                    f"the venture shows {mc['break_even_prob_12m']}% odds of reaching monthly profit within 12 months and {mc['payback_prob_24m']}% "
                    f"odds of paying back start-up capital within 24 months ({mc['risk_label']}). "
                    f"Protecting against 9 out of 10 downside paths requires a P90 cash buffer of ₹{format_inr(mc['recommended_cash_buffer'])}."
                ),
                "fact_ids": [],
            },
            {
                "type": "table",
                "title": "Monte Carlo Cash-Flow Risk Simulation (1,000 Runs)",
                "headers": ["Risk Metric", "Simulated Output", "Plain-English Meaning"],
                "rows": [
                    ["12-Month Profit Probability", f"{mc['break_even_prob_12m']}%", "Share of simulated futures turning monthly profitable in Year 1"],
                    ["24-Month Payback Probability", f"{mc['payback_prob_24m']}%", "Share of futures recovering full start-up capital by Month 24"],
                    ["Capital Overrun Risk (>25%)", f"{mc['runway_risk_pct']}%", "Chance of needing over 25% more cash than your Step 5 plan"],
                    ["Month-24 Net Cash (P10 / P50 / P90)", f"₹{format_inr(mc['p10_cash_24m'])} / ₹{format_inr(mc['p50_cash_24m'])} / ₹{format_inr(mc['p90_cash_24m'])}", "Bad-luck (10th), median (50th), and strong (90th) 2-year outcomes"],
                    ["Safe Cash Buffer (P90)", f"₹{format_inr(mc['recommended_cash_buffer'])}", "Cash reserve covering 90% of simulated dip scenarios"],
                ],
                "fact_ids": [],
                "takeaway": f"24-month payback odds sit at {mc['payback_prob_24m']}% ({mc['risk_label']}); keep a ₹{format_inr(mc['recommended_cash_buffer'])} buffer.",
            },
            {
                "type": "paragraph",
                "text": (
                    f"On product differentiation ({sml['embedding_mode']}), your Step 4 plan achieves {sml['ml_novelty_score']}% "
                    f"ML distinctness against {sml['competitor_features_analyzed']} recorded competitor feature(s)."
                ),
                "fact_ids": [],
            },
        ]
        if sml["per_item"]:
            ch13_blocks.append({
                "type": "table",
                "title": "Semantic Feature Differentiation Matrix",
                "headers": ["Feature", "Distinctness / Overlap", "Closest Competitor", "Shared Themes & Copy Risk"],
                "rows": [
                    [
                        it["title"],
                        f"{it['novelty_label']} ({it['max_overlap_pct']}% overlap)",
                        it["matched_competitor"] or "None matched",
                        f"{', '.join(it.get('matched_concepts') or ['Distinct'])}; {it['copy_risk']}",
                    ]
                    for it in sml["per_item"]
                ],
                "fact_ids": [],
            })
        sec13 = {
            "section_id": ch13_id,
            "chapter_number": 13,
            "title": ch13_title,
            "headline": f"{mc['payback_prob_24m']}% 24m payback odds (Monte Carlo) & {sml['ml_novelty_score']}% feature distinctness",
            "blocks": ch13_blocks,
            "data_gaps": [],
            "next_action": None,
            "is_fallback": False,
            "validation_notes": [],
            "word_count": sum(
                len(str(cell).split())
                for b in ch13_blocks
                for rc in ([b.get("text") or "", b.get("title") or "", b.get("takeaway") or ""], b.get("headers") or [], *(b.get("rows") or []))
                for cell in (rc if isinstance(rc, list) else [rc])
                if cell
            ),
        }
        sec_by_ch[13].status = "completed"
        sec_by_ch[13].is_fallback = False
        sec_by_ch[13].section_json = json.dumps(sec13, ensure_ascii=False)

    if 14 in sec_by_ch:
        ch14_id, ch14_title = CHAPTER_META[14]
        ch14_blocks: list[dict[str, Any]] = [
            {
                "type": "paragraph",
                "text": (
                    "EvaRisk blends transparent math formulas, machine-learning similarity, probabilistic simulations, and verified AI narration "
                    "so you get honest startup risk guidance rather than generic hype. Below is what each AI and ML technique means in plain everyday English."
                ),
                "fact_ids": [],
            },
            {
                "type": "table",
                "title": "AI & ML Methods Used in This Report — Plain-English Guide",
                "headers": ["Technique", "Where Used", "What It Means in Plain English"],
                "rows": [
                    [
                        "Monte Carlo Simulation (1,000 trials)",
                        "Step 5 & Ch 13",
                        "Runs 1,000 realistic 'what-if' futures where customer demand, prices, and costs wobble up and down instead of assuming one straight-line forecast.",
                    ],
                    [
                        "Dense Semantic Concept Embeddings + Cosine Similarity",
                        "Step 4 & Ch 13",
                        "Understands the meaning behind feature words (e.g., matching '30-min dispatch' with 'same-day delivery') so you know if your idea truly stands out.",
                    ],
                    [
                        "Bayesian Beta-Binomial Proof Scoring",
                        "Step 7 & Ch 8",
                        "Prevents small or friend-heavy surveys from misleading you (e.g., 2/2 friends saying 'yes' is shrunk toward a cautious baseline with an honest 95% range).",
                    ],
                    [
                        "Open-Text Theme Clustering",
                        "Step 7 Survey Results",
                        "Automatically groups written customer replies into clear topics like Price, Delivery Speed, or Quality and flags whether replies are positive or concerns.",
                    ],
                    [
                        "Fact-Pack Grounded LLM + Validator",
                        "All AI Report Chapters",
                        "Gemini drafts the narrative strictly from your locked Fact Pack numbers, and a rule-based validator blocks invented statistics or unsupported claims.",
                    ],
                ],
                "fact_ids": [],
                "takeaway": "Every score comes from verifiable math or statistical models—AI only explains your verified numbers in plain words.",
            },
        ]
        sec14 = {
            "section_id": ch14_id,
            "chapter_number": 14,
            "title": ch14_title,
            "headline": "Plain-English guide to Monte Carlo, Semantic Embeddings, Bayesian Proof & Fact-Pack AI",
            "blocks": ch14_blocks,
            "data_gaps": [],
            "next_action": None,
            "is_fallback": False,
            "validation_notes": [],
            "word_count": sum(
                len(str(cell).split())
                for b in ch14_blocks
                for rc in ([b.get("text") or "", b.get("title") or "", b.get("takeaway") or ""], b.get("headers") or [], *(b.get("rows") or []))
                for cell in (rc if isinstance(rc, list) else [rc])
                if cell
            ),
        }
        sec_by_ch[14].status = "completed"
        sec_by_ch[14].is_fallback = False
        sec_by_ch[14].section_json = json.dumps(sec14, ensure_ascii=False)

    if (extra_in or extra_out) and 1 in sec_by_ch:
        ch1 = sec_by_ch[1]
        ch1.input_tokens = int(ch1.input_tokens or 0) + extra_in
        ch1.output_tokens = int(ch1.output_tokens or 0) + extra_out
        ch1.thinking_tokens = int(ch1.thinking_tokens or 0) + extra_think
        u_usd, u_inr = estimate_cost_usd_inr(REPORT_FLASH_MODEL, extra_in, extra_out, extra_think)
        ch1.estimated_cost_usd = round(float(ch1.estimated_cost_usd or 0.0) + u_usd, 6)
        ch1.estimated_cost_inr = round(float(ch1.estimated_cost_inr or 0.0) + u_inr, 4)


def _run_call_with_retry_and_fallback(
    *,
    call_spec: dict[str, Any],
    chapters: list[int],
    fact_pack: dict[str, Any],
    depth: str,
    language: str,
    model_name: str,
    prior_headlines: list[str],
) -> tuple[dict[int, dict[str, Any]], dict[str, Any]]:
    """Execute one logical Gemini call covering `chapters`, validate per section, retry once if needed, else fallback."""
    spec = DEPTH_SPECS.get(depth, DEPTH_SPECS["standard"])
    rate = _model_rate(model_name)
    t0 = time.perf_counter()

    total_in = 0
    total_out = 0
    total_think = 0
    retries_used = 0
    call_errors: list[str] = []

    raw_by_sec_id: dict[str, dict[str, Any]] = {}
    validated_by_ch: dict[int, dict[str, Any]] = {}
    errors_by_ch: dict[int, list[str]] = {}

    user_prompt = _build_section_prompt(
        chapters=chapters,
        call_spec=call_spec,
        fact_pack=fact_pack,
        depth=depth,
        language=language,
        prior_headlines=prior_headlines,
    )

    try:
        parsed, usage = _call_gemini_rest(
            call_spec,
            SYSTEM_PROMPT,
            user_prompt,
            model_name,
            spec["max_output_tokens"],
            rate["thinking_budget"],
        )
        total_in += int(usage.get("input_tokens") or 0)
        total_out += int(usage.get("output_tokens") or 0)
        total_think += int(usage.get("thinking_tokens") or 0)
        for sec in parsed.get("sections") or []:
            if isinstance(sec, dict) and sec.get("section_id"):
                raw_by_sec_id[str(sec["section_id"])] = sec
    except Exception as exc:
        call_errors.append(str(exc))

    failed_chapters: list[int] = []
    retry_reasons: list[str] = list(call_errors)

    def _clean_raw_section(sec_dict: dict[str, Any]) -> dict[str, Any]:
        raw_blocks = sec_dict.get("blocks")
        if not isinstance(raw_blocks, list):
            return sec_dict
        kept = []
        for blk in raw_blocks:
            if not isinstance(blk, dict):
                continue
            bt = blk.get("type")
            if bt == "callout" and not (str(blk.get("title") or "").strip() and str(blk.get("text") or "").strip()):
                continue
            if bt == "paragraph" and not str(blk.get("text") or "").strip():
                continue
            if bt == "bullets" and not (blk.get("items") or []):
                continue
            if bt == "table" and not ((blk.get("headers") or []) and (blk.get("rows") or [])):
                continue
            kept.append(blk)
        if kept:
            return {**sec_dict, "blocks": kept}
        return sec_dict

    for ch in chapters:
        sec_id, _ = CHAPTER_META[ch]
        raw_sec = raw_by_sec_id.get(sec_id)
        if raw_sec is None:
            failed_chapters.append(ch)
            err_msg = call_errors[0] if call_errors else f"Missing section '{sec_id}' in Gemini response."
            errors_by_ch[ch] = [err_msg]
            retry_reasons.append(err_msg)
            continue

        raw_sec = _clean_raw_section(raw_sec)
        ok, model_obj, errs = validate_generated_section(
            raw_sec,
            expected_section_id=sec_id,
            chapter_number=ch,
            fact_pack=fact_pack,
            min_words=spec["min_section_words"],
            max_words=spec["max_section_words"],
        )
        if ok and model_obj is not None:
            stored = enrich_stored_section(model_obj, ch, is_fallback=False, validation_notes=[])
            validated_by_ch[ch] = stored.model_dump()
            errors_by_ch[ch] = []
        else:
            failed_chapters.append(ch)
            errors_by_ch[ch] = errs
            retry_reasons.extend(errs)

    # Single targeted retry ONLY for chapters that failed validation/generation
    if failed_chapters:
        retries_used = 1
        retry_prompt = _build_section_prompt(
            chapters=failed_chapters,
            call_spec=call_spec,
            fact_pack=fact_pack,
            depth=depth,
            language=language,
            prior_headlines=prior_headlines,
            retry_feedback=retry_reasons[:6],
        )
        retry_raw_map: dict[str, dict[str, Any]] = {}
        retry_exc: Optional[str] = None
        try:
            r_parsed, r_usage = _call_gemini_rest(
                call_spec,
                SYSTEM_PROMPT,
                retry_prompt,
                model_name,
                spec["max_output_tokens"],
                rate["thinking_budget"],
            )
            total_in += int(r_usage.get("input_tokens") or 0)
            total_out += int(r_usage.get("output_tokens") or 0)
            total_think += int(r_usage.get("thinking_tokens") or 0)
            for sec in r_parsed.get("sections") or []:
                if isinstance(sec, dict) and sec.get("section_id"):
                    retry_raw_map[str(sec["section_id"])] = sec
        except Exception as exc:
            retry_exc = str(exc)

        for ch in failed_chapters:
            sec_id, _ = CHAPTER_META[ch]
            raw_retry = retry_raw_map.get(sec_id)
            if raw_retry is not None:
                raw_retry = _clean_raw_section(raw_retry)
                ok2, obj2, errs2 = validate_generated_section(
                    raw_retry,
                    expected_section_id=sec_id,
                    chapter_number=ch,
                    fact_pack=fact_pack,
                    min_words=spec["min_section_words"],
                    max_words=spec["max_section_words"],
                )
                if ok2 and obj2 is not None:
                    stored2 = enrich_stored_section(obj2, ch, is_fallback=False, validation_notes=[])
                    validated_by_ch[ch] = stored2.model_dump()
                    errors_by_ch[ch] = []
                    continue
                errors_by_ch[ch] = errs2
            elif retry_exc:
                errors_by_ch[ch] = [retry_exc]

            fb = build_fallback_section(ch, fact_pack, reason_notes=errors_by_ch.get(ch) or ["Fallback generated"], depth=depth)
            validated_by_ch[ch] = fb.model_dump()

    elapsed_ms = int(round((time.perf_counter() - t0) * 1000))
    usd, inr = estimate_cost_usd_inr(model_name, total_in, total_out, total_think)
    metrics = {
        "input_tokens": total_in,
        "output_tokens": total_out,
        "thinking_tokens": total_think,
        "estimated_cost_usd": usd,
        "estimated_cost_inr": inr,
        "duration_ms": elapsed_ms,
        "retries": retries_used,
        "errors_by_ch": errors_by_ch,
    }
    return validated_by_ch, metrics


def assemble_report_payload(
    fact_pack: dict[str, Any],
    section_rows: list[AiReportSection],
    *,
    depth: str,
    language: str,
    model_name: str,
) -> dict[str, Any]:
    """Assemble the canonical single-source JSON report used by Web UI, PDF, and Share Link."""
    ordered = sorted(section_rows, key=lambda r: r.chapter_number)
    sections_list: list[dict[str, Any]] = []
    total_words = 0
    fallback_count = 0
    for row in ordered:
        if row.section_json:
            try:
                sec = json.loads(row.section_json)
            except json.JSONDecodeError:
                sec = None
        else:
            sec = None
        if sec is None:
            sec = build_fallback_section(row.chapter_number, fact_pack, ["Section not yet completed"]).model_dump()
        sections_list.append(sec)
        total_words += int(sec.get("word_count") or 0)
        if sec.get("is_fallback") or row.is_fallback:
            fallback_count += 1

    return {
        "schema_version": "1.0",
        "prompt_version": PROMPT_VERSION,
        "depth": depth,
        "page_estimate": DEPTH_SPECS.get(depth, DEPTH_SPECS["standard"])["pages"],
        "language": language,
        "model_name": model_name,
        "total_words": total_words,
        "fallback_sections_count": fallback_count,
        "verdict": fact_pack.get("verdict") or {},
        "idea_profile": fact_pack.get("idea_profile") or {},
        "assessment_dimensions": (fact_pack.get("assessment") or {}).get("dimensions") or [],
        "derived_cross_checks": fact_pack.get("derived_cross_checks") or {},
        "pricing_snapshot": fact_pack.get("pricing") or {},
        "expenses_snapshot": fact_pack.get("expenses") or {},
        "validation_snapshot": fact_pack.get("validation") or {},
        "risks": fact_pack.get("risks") or [],
        "sources": fact_pack.get("sources") or [],
        "methodology_disclaimer": (
            "All scores, break-even volumes, payback timelines, and GO/CONDITIONAL GO/PIVOT verdicts are computed "
            "deterministically by EvaRisk formulas from your saved Steps 1–7 records. Narrative explanations synthesize "
            "your verified Fact Pack without extrapolating unrecorded statistics."
        ),
        "sections": sections_list,
    }


def _recompute_report_rollups(report: AiReport, db: Session) -> None:
    """Recompute token, cost, duration, retry, and report_json totals from persisted AiReportSection rows."""
    sec_rows = db.scalars(
        select(AiReportSection).where(AiReportSection.ai_report_id == report.id).order_by(AiReportSection.chapter_number)
    ).all()
    try:
        fact_pack = json.loads(report.fact_pack_json or "{}")
    except json.JSONDecodeError:
        fact_pack = {}

    # Full/paired calls write call tokens on pos==0 and 0 on paired rows,
    # while single-chapter retries write their own token usage directly on the chapter row.
    report.input_tokens = sum(int(r.input_tokens or 0) for r in sec_rows)
    report.output_tokens = sum(int(r.output_tokens or 0) for r in sec_rows)
    report.thinking_tokens = sum(int(r.thinking_tokens or 0) for r in sec_rows)
    report.estimated_cost_usd = round(sum(float(r.estimated_cost_usd or 0.0) for r in sec_rows), 6)
    report.estimated_cost_inr = round(sum(float(r.estimated_cost_inr or 0.0) for r in sec_rows), 4)
    report.duration_ms = sum(int(r.duration_ms or 0) for r in sec_rows)
    report.retries = sum(int(r.retries or 0) for r in sec_rows)

    assembled = assemble_report_payload(
        fact_pack,
        sec_rows,
        depth=report.depth,
        language=report.language,
        model_name=report.model_name,
    )
    report.report_json = json.dumps(assembled, ensure_ascii=False)
    report.pdf_path = None  # invalidate cached PDF whenever report content updates


def _cleanup_stale_jobs(idea_id: int, db: Session) -> None:
    cutoff = datetime.now(timezone.utc) - timedelta(seconds=STALE_JOB_SECONDS)
    stale_rows = db.scalars(
        select(AiReport).where(
            AiReport.idea_id == idea_id,
            AiReport.status.in_(["pending", "processing"]),
        )
    ).all()
    changed = False
    for row in stale_rows:
        upd = row.updated_at
        if upd and upd.tzinfo is None:
            upd = upd.replace(tzinfo=timezone.utc)
        if upd and upd < cutoff:
            row.status = "failed"
            row.error = "Previous report generation timed out cleanly; safe to retry."
            changed = True
    if changed:
        db.commit()


def check_usage_and_budget_limits(user_id: int, db: Session) -> None:
    """Enforce per-user daily report quota & global daily INR spend cap (Phase 16)."""
    day_start = datetime.now(timezone.utc) - timedelta(hours=24)

    user_recent = db.scalars(
        select(AiReport.id).where(
            AiReport.user_id == user_id,
            AiReport.generated_at >= day_start,
        )
    ).all()
    if len(user_recent) >= MAX_AI_REPORTS_PER_USER_DAY:
        raise HTTPException(
            status_code=429,
            detail=f"Daily limit of {MAX_AI_REPORTS_PER_USER_DAY} AI reports per user reached. Please retry tomorrow.",
        )

    recent_all = db.scalars(
        select(AiReport.estimated_cost_inr).where(AiReport.generated_at >= day_start)
    ).all()
    today_spend = sum(float(x or 0.0) for x in recent_all)
    if today_spend >= MAX_AI_DAILY_COST_INR:
        raise HTTPException(
            status_code=429,
            detail="Platform daily AI report budget reached. Existing reports and PDFs remain available.",
        )


def _find_reusable_report(
    idea_id: int,
    data_hash: str,
    depth: str,
    language: str,
    model_name: str,
    db: Session,
) -> Optional[AiReport]:
    return db.scalars(
        select(AiReport)
        .where(
            AiReport.idea_id == idea_id,
            AiReport.data_hash == data_hash,
            AiReport.prompt_version == PROMPT_VERSION,
            AiReport.depth == depth,
            AiReport.language == language,
            AiReport.model_name == model_name,
            AiReport.status == "completed",
        )
        .order_by(AiReport.report_version.desc())
    ).first()


def _initialize_report_record(
    *,
    idea: Idea,
    user_id: int,
    fact_pack: dict[str, Any],
    depth: str,
    language: str,
    model_name: str,
    db: Session,
) -> AiReport:
    latest_ver_row = db.scalars(
        select(AiReport.report_version).where(AiReport.idea_id == idea.id).order_by(AiReport.report_version.desc())
    ).first()
    next_ver = int(latest_ver_row or 0) + 1

    report = AiReport(
        idea_id=idea.id,
        user_id=user_id,
        report_version=next_ver,
        prompt_version=PROMPT_VERSION,
        model_name=model_name,
        language=language,
        depth=depth,
        data_hash=fact_pack["data_hash"],
        fact_pack_json=json.dumps(fact_pack, ensure_ascii=False),
        report_json="{}",
        status="pending",
    )
    db.add(report)
    db.flush()

    facts_meta = fact_pack.get("facts") or {}
    for spec in _call_specs_for_depth(depth):
        call_idx = spec["call_index"]
        for ch in spec["chapters"]:
            sec_id, _ = CHAPTER_META[ch]
            deps = [
                fid for fid, meta in facts_meta.items()
                if ch in (meta.get("chapters") or [])
            ]
            db.add(
                AiReportSection(
                    ai_report_id=report.id,
                    section_id=sec_id,
                    chapter_number=ch,
                    call_index=call_idx,
                    status="pending",
                    model_name=model_name,
                    fact_deps_json=json.dumps(deps),
                )
            )
    if depth == "detailed":
        for ch in (11, 12, 13, 14):
            sec_id, _ = CHAPTER_META[ch]
            db.add(
                AiReportSection(
                    ai_report_id=report.id,
                    section_id=sec_id,
                    chapter_number=ch,
                    call_index=6,
                    status="pending",
                    model_name=model_name,
                    fact_deps_json="[]",
                )
            )
    db.commit()
    db.refresh(report)
    return report


def execute_report_generation(
    report_id: int,
    *,
    db: Optional[Session] = None,
    only_calls: Optional[set[int]] = None,
) -> AiReport:
    """Execute calls 1..5 sequentially with independent persistence, retry & fallback."""
    owns_session = db is None
    factory = _WORKER_SESSION_FACTORY or SessionLocal
    session = db if db is not None else factory()
    try:
        report = session.get(AiReport, report_id)
        if not report:
            raise ValueError(f"AiReport {report_id} not found")

        idea_lock = _lock_for_idea(report.idea_id)
        with idea_lock:
            report.status = "processing"
            report.error = None
            session.commit()

            fact_pack = json.loads(report.fact_pack_json or "{}")
            sec_rows = session.scalars(
                select(AiReportSection)
                .where(AiReportSection.ai_report_id == report.id)
                .order_by(AiReportSection.chapter_number)
            ).all()
            sec_by_ch = {r.chapter_number: r for r in sec_rows}

            prior_headlines: list[str] = []
            for ch in range(1, 15):
                existing = sec_by_ch.get(ch)
                if existing and existing.status == "completed" and existing.section_json and (not only_calls or existing.call_index not in only_calls):
                    try:
                        parsed_old = json.loads(existing.section_json)
                        if parsed_old.get("headline"):
                            prior_headlines.append(f"Ch{ch}: {parsed_old['headline']}")
                    except json.JSONDecodeError:
                        pass

            try:
                for call_spec in _call_specs_for_depth(report.depth):
                    c_idx = call_spec["call_index"]
                    if only_calls is not None and c_idx not in only_calls:
                        continue
                    chapters = call_spec["chapters"]
                    for ch in chapters:
                        row = sec_by_ch[ch]
                        row.status = "processing"
                    session.commit()

                    # Tiered reasoning: judgment calls (1, 2, 3, 5 covering Ch 1,3,6,9) get deeper Flash reasoning; Call 4 stays fast Lite.
                    call_model = (
                        REPORT_PRO_MODEL
                        if (c_idx in {1, 2, 3, 5} and "lite" in str(report.model_name or "").lower())
                        else report.model_name
                    )
                    ch_outputs, metrics = _run_call_with_retry_and_fallback(
                        call_spec=call_spec,
                        chapters=chapters,
                        fact_pack=fact_pack,
                        depth=report.depth,
                        language=report.language,
                        model_name=call_model,
                        prior_headlines=prior_headlines,
                    )

                    # Store call tokens on the first chapter of the call so multi-chapter calls don't double-count
                    for pos, ch in enumerate(chapters):
                        row = sec_by_ch[ch]
                        sec_dict = ch_outputs[ch]
                        row.status = "completed"
                        row.model_name = call_model
                        row.section_json = json.dumps(sec_dict, ensure_ascii=False)
                        row.is_fallback = bool(sec_dict.get("is_fallback"))
                        row.validation_errors_json = json.dumps(
                            metrics["errors_by_ch"].get(ch, []), ensure_ascii=False
                        )
                        if pos == 0:
                            row.input_tokens = metrics["input_tokens"]
                            row.output_tokens = metrics["output_tokens"]
                            row.thinking_tokens = metrics["thinking_tokens"]
                            row.estimated_cost_usd = metrics["estimated_cost_usd"]
                            row.estimated_cost_inr = metrics["estimated_cost_inr"]
                            row.duration_ms = metrics["duration_ms"]
                            row.retries = metrics["retries"]
                        else:
                            row.input_tokens = 0
                            row.output_tokens = 0
                            row.thinking_tokens = 0
                            row.estimated_cost_usd = 0.0
                            row.estimated_cost_inr = 0.0
                            row.duration_ms = 0
                            row.retries = 0
                        if sec_dict.get("headline"):
                            prior_headlines.append(f"Ch{ch}: {sec_dict['headline']}")
                    _recompute_report_rollups(report, session)
                    session.commit()

                if report.depth == "detailed":
                    _attach_detailed_addendums_and_takeaways(
                        sec_by_ch,
                        fact_pack,
                        model_name=report.model_name,
                        language=report.language,
                    )

                report.status = "completed"
                _recompute_report_rollups(report, session)
                session.commit()
            except Exception as exc:
                completed_any = any(r.status == "completed" for r in sec_by_ch.values())
                report.status = "partially_completed" if completed_any else "failed"
                report.error = str(exc)[:1000]
                _recompute_report_rollups(report, session)
                session.commit()

        session.refresh(report)
        return report
    finally:
        if owns_session:
            session.close()


def _launch_background_execution(report_id: int) -> None:
    t = threading.Thread(
        target=execute_report_generation,
        args=(report_id,),
        daemon=True,
        name=f"ai-report-{report_id}",
    )
    t.start()


def start_report_generation(
    idea: Idea,
    user_id: int,
    db: Session,
    *,
    depth: str = "standard",
    language: str = "English",
    model_tier: str = "flash",
    force: bool = False,
    sync: bool = False,
    background_runner: Optional[Callable[[int], None]] = None,
) -> tuple[AiReport, bool]:
    """Check cache/locks/quotas and launch either sync or background 5-call generation.
    Returns (AiReport, reused_from_cache).
    """
    _cleanup_stale_jobs(idea.id, db)
    model_name = resolve_model_name(model_tier)

    # Check active concurrent job
    active = db.scalars(
        select(AiReport).where(
            AiReport.idea_id == idea.id,
            AiReport.status.in_(["pending", "processing"]),
        )
    ).first()
    if active is not None:
        raise HTTPException(
            status_code=409,
            detail=f"Report generation (version {active.report_version}) is already in progress for this idea.",
        )

    fact_pack = prepare_report_fact_pack(idea.id, db, {"depth": depth, "language": language})

    if not force:
        cached = _find_reusable_report(
            idea.id,
            fact_pack["data_hash"],
            depth,
            language,
            model_name,
            db,
        )
        if cached is not None:
            return cached, True

    check_usage_and_budget_limits(user_id, db)

    report = _initialize_report_record(
        idea=idea,
        user_id=user_id,
        fact_pack=fact_pack,
        depth=depth,
        language=language,
        model_name=model_name,
        db=db,
    )

    if sync:
        report = execute_report_generation(report.id, db=db)
    elif background_runner is not None:
        background_runner(report.id)
    else:
        _launch_background_execution(report.id)

    return report, False


def _diff_changed_fact_chapters(old_pack: dict[str, Any], new_pack: dict[str, Any]) -> set[int]:
    old_facts = old_pack.get("facts") or {}
    new_facts = new_pack.get("facts") or {}
    changed_chapters: set[int] = set()
    all_keys = set(old_facts.keys()) | set(new_facts.keys())
    for fid in all_keys:
        o = old_facts.get(fid)
        n = new_facts.get(fid)
        if not o or not n or o.get("value") != n.get("value") or o.get("status") != n.get("status"):
            src = n or o or {}
            for ch in src.get("chapters") or []:
                changed_chapters.add(int(ch))
    return changed_chapters


def regenerate_report_selective(
    idea: Idea,
    source_report: AiReport,
    user_id: int,
    db: Session,
    *,
    scope: str = "affected",
    depth: Optional[str] = None,
    model_tier: Optional[str] = None,
    sync: bool = False,
) -> AiReport:
    """Create a new version reusing unchanged sections when possible (`affected` / `failed`) or rerunning all (`full`)."""
    _cleanup_stale_jobs(idea.id, db)
    active = db.scalars(
        select(AiReport).where(
            AiReport.idea_id == idea.id,
            AiReport.status.in_(["pending", "processing"]),
        )
    ).first()
    if active is not None:
        raise HTTPException(
            status_code=409,
            detail=f"Report generation (version {active.report_version}) is already in progress.",
        )

    target_depth = depth or source_report.depth
    target_model = resolve_model_name(model_tier) if model_tier else source_report.model_name
    fact_pack = prepare_report_fact_pack(
        idea.id, db, {"depth": target_depth, "language": source_report.language}
    )

    if scope == "full" or target_depth != source_report.depth or target_model != source_report.model_name:
        rep, _ = start_report_generation(
            idea,
            user_id,
            db,
            depth=target_depth,
            language=source_report.language,
            model_tier="pro" if "pro" in target_model.lower() else "flash",
            force=True,
            sync=sync,
        )
        return rep

    check_usage_and_budget_limits(user_id, db)
    old_pack = json.loads(source_report.fact_pack_json or "{}")
    old_secs = {
        r.chapter_number: r
        for r in db.scalars(
            select(AiReportSection).where(AiReportSection.ai_report_id == source_report.id)
        ).all()
    }

    if scope == "failed":
        dirty_chapters = {
            ch for ch, row in old_secs.items()
            if row.status != "completed" or row.is_fallback
        }
    else:  # "affected"
        dirty_chapters = _diff_changed_fact_chapters(old_pack, fact_pack)
        dirty_chapters |= {ch for ch, row in old_secs.items() if row.status != "completed"}
        if not dirty_chapters:
            dirty_chapters = {1}

    active_specs = _call_specs_for_depth(target_depth)
    dirty_calls = {
        spec["call_index"]
        for spec in active_specs
        if any(ch in dirty_chapters for ch in spec["chapters"])
    }

    new_rep = _initialize_report_record(
        idea=idea,
        user_id=user_id,
        fact_pack=fact_pack,
        depth=target_depth,
        language=source_report.language,
        model_name=target_model,
        db=db,
    )

    # Copy intact unaffected sections into the new version row before running dirty calls
    new_secs = {
        r.chapter_number: r
        for r in db.scalars(
            select(AiReportSection).where(AiReportSection.ai_report_id == new_rep.id)
        ).all()
    }
    for spec in active_specs:
        if spec["call_index"] in dirty_calls:
            continue
        for ch in spec["chapters"]:
            src = old_secs.get(ch)
            dst = new_secs.get(ch)
            if src and dst and src.status == "completed" and src.section_json:
                dst.status = "completed"
                dst.section_json = src.section_json
                dst.validation_errors_json = src.validation_errors_json
                dst.is_fallback = src.is_fallback
                dst.model_name = src.model_name
                dst.input_tokens = src.input_tokens
                dst.output_tokens = src.output_tokens
                dst.thinking_tokens = src.thinking_tokens
                dst.estimated_cost_usd = src.estimated_cost_usd
                dst.estimated_cost_inr = src.estimated_cost_inr
                dst.duration_ms = src.duration_ms
                dst.retries = src.retries
    _recompute_report_rollups(new_rep, db)
    db.commit()

    if sync:
        new_rep = execute_report_generation(new_rep.id, db=db, only_calls=dirty_calls)
    else:
        t = threading.Thread(
            target=execute_report_generation,
            kwargs={"report_id": new_rep.id, "only_calls": dirty_calls},
            daemon=True,
        )
        t.start()
    return new_rep


def regenerate_single_chapter(
    idea: Idea,
    report: AiReport,
    section_id: str,
    user_id: int,
    db: Session,
    *,
    model_tier: Optional[str] = None,
) -> AiReport:
    """Regenerate just ONE chapter in place (using latest Fact Pack) without discarding other chapters."""
    target_row = db.scalar(
        select(AiReportSection).where(
            AiReportSection.ai_report_id == report.id,
            AiReportSection.section_id == section_id,
        )
    )
    if not target_row:
        raise HTTPException(status_code=404, detail=f"Section '{section_id}' not found on this report.")

    check_usage_and_budget_limits(user_id, db)

    fresh_pack = prepare_report_fact_pack(
        idea.id, db, {"depth": report.depth, "language": report.language}
    )
    report.fact_pack_json = json.dumps(fresh_pack, ensure_ascii=False)
    report.data_hash = fresh_pack["data_hash"]
    eff_model = resolve_model_name(model_tier) if model_tier else report.model_name

    all_secs = db.scalars(
        select(AiReportSection)
        .where(AiReportSection.ai_report_id == report.id)
        .order_by(AiReportSection.chapter_number)
    ).all()
    prior_headlines = []
    for row in all_secs:
        if row.chapter_number < target_row.chapter_number and row.section_json:
            try:
                old = json.loads(row.section_json)
                if old.get("headline"):
                    prior_headlines.append(f"Ch{row.chapter_number}: {old['headline']}")
            except json.JSONDecodeError:
                pass

    call_spec = next(c for c in CALL_SPECS if c["call_index"] == target_row.call_index)
    ch = target_row.chapter_number
    ch_out, metrics = _run_call_with_retry_and_fallback(
        call_spec=call_spec,
        chapters=[ch],
        fact_pack=fresh_pack,
        depth=report.depth,
        language=report.language,
        model_name=eff_model,
        prior_headlines=prior_headlines,
    )
    sec_dict = ch_out[ch]
    target_row.status = "completed"
    target_row.model_name = eff_model
    target_row.section_json = json.dumps(sec_dict, ensure_ascii=False)
    target_row.is_fallback = bool(sec_dict.get("is_fallback"))
    target_row.validation_errors_json = json.dumps(metrics["errors_by_ch"].get(ch, []), ensure_ascii=False)
    target_row.input_tokens = metrics["input_tokens"]
    target_row.output_tokens = metrics["output_tokens"]
    target_row.thinking_tokens = metrics["thinking_tokens"]
    target_row.estimated_cost_usd = metrics["estimated_cost_usd"]
    target_row.estimated_cost_inr = metrics["estimated_cost_inr"]
    target_row.duration_ms = metrics["duration_ms"]
    target_row.retries = metrics["retries"]

    report.status = "completed"
    _recompute_report_rollups(report, db)
    db.commit()
    db.refresh(report)
    return report


def ensure_share_token(report: AiReport, db: Session, *, regenerate: bool = False) -> AiReport:
    if regenerate or not report.share_token:
        report.share_token = secrets.token_urlsafe(16)
    report.is_shared = True
    db.commit()
    db.refresh(report)
    return report


def revoke_share_token(report: AiReport, db: Session) -> None:
    report.is_shared = False
    report.share_token = None
    db.commit()


def is_report_stale(idea: Idea, report: AiReport, db: Session) -> tuple[bool, Optional[str]]:
    curr_hash = prepare_report_fact_pack(
        idea.id, db, {"depth": report.depth, "language": report.language}
    )["data_hash"]
    if curr_hash != report.data_hash:
        return True, "Idea inputs, financials, expenses, or validation test results changed since this report was generated."
    return False, None


def get_admin_ai_cost_stats(db: Session) -> dict[str, Any]:
    reports = db.scalars(select(AiReport).order_by(AiReport.id.desc())).all()
    fallbacks = db.scalars(select(AiReportSection.id).where(AiReportSection.is_fallback == True)).all()  # noqa: E712
    users_by_id = {u.id: u.email for u in db.scalars(select(User)).all()}

    day_start = datetime.now(timezone.utc) - timedelta(hours=24)
    today_inr = 0.0
    by_model_map: dict[str, dict[str, Any]] = {}
    by_user_map: dict[int, dict[str, Any]] = {}

    for r in reports:
        gen_dt = r.generated_at
        if gen_dt and gen_dt.tzinfo is None:
            gen_dt = gen_dt.replace(tzinfo=timezone.utc)
        if gen_dt and gen_dt >= day_start:
            today_inr += float(r.estimated_cost_inr or 0.0)

        m = by_model_map.setdefault(
            r.model_name,
            {
                "model_name": r.model_name,
                "reports_count": 0,
                "input_tokens": 0,
                "output_tokens": 0,
                "thinking_tokens": 0,
                "cost_usd": 0.0,
                "cost_inr": 0.0,
            },
        )
        m["reports_count"] += 1
        m["input_tokens"] += int(r.input_tokens or 0)
        m["output_tokens"] += int(r.output_tokens or 0)
        m["thinking_tokens"] += int(r.thinking_tokens or 0)
        m["cost_usd"] = round(m["cost_usd"] + float(r.estimated_cost_usd or 0.0), 6)
        m["cost_inr"] = round(m["cost_inr"] + float(r.estimated_cost_inr or 0.0), 4)

        u = by_user_map.setdefault(
            r.user_id,
            {
                "user_id": r.user_id,
                "email": users_by_id.get(r.user_id, f"user-{r.user_id}"),
                "reports_count": 0,
                "cost_usd": 0.0,
                "cost_inr": 0.0,
            },
        )
        u["reports_count"] += 1
        u["cost_usd"] = round(u["cost_usd"] + float(r.estimated_cost_usd or 0.0), 6)
        u["cost_inr"] = round(u["cost_inr"] + float(r.estimated_cost_inr or 0.0), 4)

    completed = sum(1 for r in reports if r.status == "completed")
    partial = sum(1 for r in reports if r.status == "partially_completed")
    failed = sum(1 for r in reports if r.status == "failed")
    durations = [int(r.duration_ms or 0) for r in reports if int(r.duration_ms or 0) > 0]

    return {
        "total_reports": len(reports),
        "completed_reports": completed,
        "partial_reports": partial,
        "failed_reports": failed,
        "fallback_sections": len(fallbacks),
        "total_input_tokens": sum(int(r.input_tokens or 0) for r in reports),
        "total_output_tokens": sum(int(r.output_tokens or 0) for r in reports),
        "total_thinking_tokens": sum(int(r.thinking_tokens or 0) for r in reports),
        "total_cost_usd": round(sum(float(r.estimated_cost_usd or 0.0) for r in reports), 6),
        "total_cost_inr": round(sum(float(r.estimated_cost_inr or 0.0) for r in reports), 4),
        "today_cost_inr": round(today_inr, 4),
        "daily_budget_inr": MAX_AI_DAILY_COST_INR,
        "budget_alert_inr": AI_REPORT_BUDGET_ALERT_INR,
        "budget_alert_triggered": today_inr >= AI_REPORT_BUDGET_ALERT_INR,
        "daily_limit_reached": today_inr >= MAX_AI_DAILY_COST_INR,
        "avg_duration_ms": int(round(sum(durations) / len(durations))) if durations else 0,
        "by_model": sorted(by_model_map.values(), key=lambda x: x["cost_inr"], reverse=True),
        "by_user": sorted(by_user_map.values(), key=lambda x: x["cost_inr"], reverse=True)[:20],
    }

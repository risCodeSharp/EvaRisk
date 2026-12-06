"""Hybrid Dense Semantic Concept Embedding + TF-IDF cosine-similarity ML analysis for Step 4."""
import math
import os
import re
from collections import Counter
from typing import Any

import requests
from app import config

_STOPWORDS = frozenset({
    "a", "an", "and", "are", "as", "at", "be", "by", "for", "from", "in",
    "is", "it", "of", "on", "or", "that", "the", "to", "with", "your", "our",
})

_DEFENSIBLE_CUES = (
    "partner", "network", "community", "exclusive", "local", "patent", "data",
    "proprietary", "certification", "certified", "offline", "club", "recurring",
    "direct", "integration", "workflow", "whatsapp", "regional", "bilingual",
)

# 16 dense semantic business-concept axes so synonyms match even when exact words differ
_SEMANTIC_AXES: list[tuple[str, tuple[str, ...]]] = [
    ("Fast delivery", ("fast", "quick", "instant", "express", "minute", "min", "mins", "same", "dispatch", "delivery", "doorstep", "ship", "speed")),
    ("Freshness & quality", ("fresh", "organic", "farm", "harvest", "morning", "made", "order", "hygienic", "clean", "pure", "kitchen", "quality", "premium")),
    ("Price & value", ("cheap", "budget", "affordable", "low", "discount", "offer", "combo", "value", "free", "trial", "bundle", "save", "saving")),
    ("Hyperlocal", ("local", "nearby", "neighborhood", "neighbourhood", "city", "area", "pune", "store", "hub", "kirana", "stall", "vendor", "street")),
    ("Automation & AI", ("ai", "auto", "automated", "smart", "predict", "reminder", "bot", "workflow", "alert", "schedule", "analytics", "insight")),
    ("Retention & plans", ("subscription", "weekly", "monthly", "daily", "plan", "membership", "recurring", "loyalty", "repeat", "club", "pass")),
    ("Trust & proof", ("verified", "certified", "guarantee", "refund", "rating", "review", "transparent", "fssai", "license", "trust", "safe", "proven")),
    ("WhatsApp & mobile", ("whatsapp", "chat", "sms", "app", "mobile", "phone", "notify", "notification", "booking", "link", "qr")),
    ("Sustainability", ("eco", "green", "zero", "plastic", "reusable", "glass", "kraft", "sustainable", "recyclable", "compost")),
    ("Personalization", ("custom", "personalized", "customizable", "portion", "diet", "millet", "vegan", "choice", "mix", "pack", "flexible")),
    ("CRM & B2B tools", ("crm", "ledger", "invoice", "billing", "staff", "salon", "clinic", "dashboard", "inventory", "report", "pos")),
    ("Support & SLA", ("support", "help", "dedicated", "manager", "onboarding", "setup", "call", "concierge", "guarantee")),
    ("Community moat", ("community", "peer", "club", "cohort", "group", "campus", "referral", "ambassador", "event")),
    ("Exclusive supply", ("direct", "exclusive", "farmer", "partner", "proprietary", "patent", "contract", "source", "sourcing")),
    ("Regional language", ("hindi", "hinglish", "marathi", "tamil", "regional", "bilingual", "vernacular", "voice", "audio")),
    ("Convenience UX", ("easy", "simple", "click", "tracking", "live", "slot", "pickup", "cashless", "upi")),
]


def _tokens(text: str) -> list[str]:
    words = [w for w in re.findall(r"[a-z0-9]+", (text or "").lower()) if w not in _STOPWORDS and len(w) > 1]
    bigrams = [f"{words[i]}_{words[i + 1]}" for i in range(len(words) - 1)]
    return words + bigrams


def _dense_concept_vector(text: str) -> list[float]:
    raw_words = re.findall(r"[a-z0-9]+", (text or "").lower())
    word_set = set(raw_words)
    joined = " ".join(raw_words)
    vec = []
    for _, cues in _SEMANTIC_AXES:
        score = 0.0
        for cue in cues:
            if cue in word_set:
                score += 1.0
            elif len(cue) >= 4 and cue in joined:
                score += 0.65
        vec.append(score)
    norm = math.sqrt(sum(v * v for v in vec))
    if norm == 0:
        return [0.0] * len(_SEMANTIC_AXES)
    return [v / norm for v in vec]


def _cosine_dense(a: list[float], b: list[float]) -> float:
    if not a or not b or len(a) != len(b):
        return 0.0
    return sum(x * y for x, y in zip(a, b))


def _try_gemini_embeddings(texts: list[str]) -> list[list[float]] | None:
    """Optionally embed texts with Gemini text-embedding API; returns None cleanly if unavailable/geo-blocked."""
    api_key = (os.getenv("GEMINI_API_KEY") or config.GEMINI_API_KEY or "").strip()
    if not api_key or not texts or os.getenv("DISABLE_LIVE_EMBEDDINGS", "").lower() in ("1", "true"):
        return None
    if os.getenv("PYTEST_CURRENT_TEST"):
        return None
    try:
        url = "https://generativelanguage.googleapis.com/v1beta/models/text-embedding-004:batchEmbedContents"
        payload = {
            "requests": [
                {"model": "models/text-embedding-004", "content": {"parts": [{"text": t[:600]}]}}
                for t in texts[:20]
            ]
        }
        resp = requests.post(url, params={"key": api_key}, json=payload, timeout=4)
        if resp.status_code >= 400:
            return None
        embs = resp.json().get("embeddings") or []
        if len(embs) != len(texts[:20]):
            return None
        out = []
        for e in embs:
            vals = e.get("values") or []
            norm = math.sqrt(sum(x * x for x in vals)) or 1.0
            out.append([x / norm for x in vals])
        return out
    except Exception:
        return None


def _tfidf_vectors(docs: list[list[str]]) -> list[dict[str, float]]:
    n_docs = len(docs)
    if n_docs == 0:
        return []
    df: Counter[str] = Counter()
    for d in docs:
        df.update(set(d))
    vecs: list[dict[str, float]] = []
    for d in docs:
        if not d:
            vecs.append({})
            continue
        tf = Counter(d)
        total = len(d)
        raw = {
            term: (count / total) * (math.log((n_docs + 1) / (df[term] + 1)) + 1.0)
            for term, count in tf.items()
        }
        norm = math.sqrt(sum(v * v for v in raw.values())) or 1.0
        vecs.append({k: v / norm for k, v in raw.items()})
    return vecs


def _cosine(a: dict[str, float], b: dict[str, float]) -> float:
    if not a or not b:
        return 0.0
    if len(a) > len(b):
        a, b = b, a
    return sum(v * b[k] for k, v in a.items() if k in b)


def _copy_risk(title: str, overlap_pct: int, is_hard_to_copy: bool) -> str:
    low = title.lower()
    has_moat_cue = is_hard_to_copy or any(cue in low for cue in _DEFENSIBLE_CUES)
    if overlap_pct >= 55:
        return "Easy to copy"
    if has_moat_cue and overlap_pct < 35:
        return "Hard to copy"
    return "Moderate"


def analyze_feature_portfolio(
    competitors: list[dict[str, Any]],
    proposed_items: list[dict[str, Any]],
    *,
    current_score: int,
    new_score: int,
    uniqueness: int,
    one_time_cost: float,
    monthly_cost: float,
    one_time_budget: float | None,
    monthly_budget: float | None,
) -> dict[str, Any]:
    """Compare proposed features against competitor features using dense semantic + TF-IDF embeddings."""
    comp_docs: list[tuple[str, str, list[str]]] = []
    collected_count = 0
    for c in competitors:
        name = (c.get("name") or "Competitor").strip()
        feats = [str(f).strip() for f in (c.get("features") or []) if str(f).strip()]
        collected_count += len(feats)
        corpus_text = " ".join(feats) or (c.get("notes") or "") or name
        toks = _tokens(corpus_text)
        if toks:
            comp_docs.append((name, corpus_text, toks))

    prop_texts = [f"{p.get('title', '')} {p.get('what_to_do', '')}".strip() for p in proposed_items]
    prop_docs = [_tokens(t) for t in prop_texts]
    all_vecs = _tfidf_vectors([toks for _, _, toks in comp_docs] + prop_docs)
    comp_vecs = all_vecs[: len(comp_docs)]
    prop_vecs = all_vecs[len(comp_docs) :]

    comp_concepts = [_dense_concept_vector(txt) for _, txt, _ in comp_docs]
    prop_concepts = [_dense_concept_vector(txt) for txt in prop_texts]

    all_raw_texts = [txt for _, txt, _ in comp_docs] + prop_texts
    gemini_vecs = _try_gemini_embeddings(all_raw_texts) if (comp_docs and prop_docs and len(all_raw_texts) <= 20) else None
    comp_gvecs = gemini_vecs[: len(comp_docs)] if gemini_vecs else None
    prop_gvecs = gemini_vecs[len(comp_docs) :] if gemini_vecs else None
    embedding_mode = (
        "Gemini dense embeddings + Semantic Concept + TF-IDF"
        if gemini_vecs
        else "Hybrid 16-dim Semantic Concept + Subword TF-IDF"
    )

    per_item = []
    for idx, (item, p_vec, p_cvec) in enumerate(zip(proposed_items, prop_vecs, prop_concepts)):
        best_sim = 0.0
        best_name = ""
        best_cvec: list[float] = []
        p_gvec = prop_gvecs[idx] if prop_gvecs else None
        for c_idx, ((cname, _, _), c_vec, c_cvec) in enumerate(zip(comp_docs, comp_vecs, comp_concepts)):
            lex_sim = _cosine(p_vec, c_vec)
            sem_sim = _cosine_dense(p_cvec, c_cvec)
            if p_gvec and comp_gvecs:
                gem_sim = max(0.0, _cosine_dense(p_gvec, comp_gvecs[c_idx]))
                sim = max(lex_sim, 0.55 * gem_sim + 0.25 * sem_sim + 0.20 * lex_sim)
            else:
                sim = max(lex_sim, 0.60 * sem_sim + 0.40 * lex_sim)
            if sim > best_sim:
                best_sim = sim
                best_name = cname
                best_cvec = c_cvec

        matched_concepts = [
            _SEMANTIC_AXES[a_idx][0]
            for a_idx in range(len(_SEMANTIC_AXES))
            if best_cvec and p_cvec[a_idx] > 0.15 and best_cvec[a_idx] > 0.15
        ][:3]
        overlap_pct = int(round(max(0.0, min(1.0, best_sim)) * 100))
        novelty_label = (
            "Unique differentiator"
            if overlap_pct < 25
            else "Partial overlap"
            if overlap_pct < 55
            else "High overlap — commodity"
        )
        per_item.append({
            "title": str(item.get("title") or "Feature"),
            "max_overlap_pct": overlap_pct,
            "matched_competitor": best_name if overlap_pct > 0 else "",
            "matched_concepts": matched_concepts,
            "novelty_label": novelty_label,
            "copy_risk": _copy_risk(
                str(item.get("title") or ""),
                overlap_pct,
                bool(item.get("hard_to_copy")),
            ),
        })

    if not proposed_items:
        ml_novelty = 0
    elif not comp_docs:
        ml_novelty = 72
    else:
        ml_novelty = int(round(sum(100 - x["max_overlap_pct"] for x in per_item) / len(per_item)))

    checks = []
    if not comp_docs:
        checks.append("No Step 3 competitor features found yet — add features on Step 3 for tighter TF-IDF overlap detection.")
    elif collected_count == 0:
        checks.append("Step 3 competitors have no listed features yet; similarity used competitor summaries instead.")

    zero_cost_custom = sum(
        1
        for it in proposed_items
        if it.get("is_custom") and (float(it.get("one_time_cost") or 0) == 0 and float(it.get("monthly_cost") or 0) == 0)
    )
    if zero_cost_custom > 0:
        checks.append(
            f"{zero_cost_custom} proposed feature(s) show ₹0 one-time & monthly cost — check if engineering, setup, or delivery costs are missing."
        )

    if one_time_budget is not None and one_time_cost > one_time_budget:
        checks.append(f"One-time costs (₹{int(one_time_cost):,}) exceed your ₹{int(one_time_budget):,} budget.")
    if monthly_budget is not None and monthly_cost > monthly_budget:
        checks.append(f"Monthly costs (₹{int(monthly_cost):,}) exceed your ₹{int(monthly_budget):,} budget.")

    if comp_docs and proposed_items and uniqueness - ml_novelty >= 25:
        checks.append(
            f"Rule uniqueness ({uniqueness}) is notably higher than ML feature novelty ({ml_novelty}%) — verify your differentiators aren't already common among competitors."
        )
    if new_score > current_score and ml_novelty >= 65 and not checks:
        checks.append(
            f"Estimates align well: {ml_novelty}% distinct from collected competitor features and within budget."
        )
    elif not checks and proposed_items:
        checks.append(
            f"Projected score {new_score} (from {current_score}) has {ml_novelty}% ML feature distinctness against competitors."
        )

    return {
        "ml_novelty_score": ml_novelty,
        "competitor_features_analyzed": collected_count,
        "embedding_mode": embedding_mode,
        "per_item": per_item,
        "estimate_checks": checks,
    }

"""Pure-Python TF-IDF cosine-similarity ML analysis & estimate judge for Step 4 (Stand out)."""
import math
import re
from collections import Counter
from typing import Any

_STOPWORDS = frozenset({
    "a", "an", "and", "are", "as", "at", "be", "by", "for", "from", "in",
    "is", "it", "of", "on", "or", "that", "the", "to", "with", "your", "our",
})

_DEFENSIBLE_CUES = (
    "partner", "network", "community", "exclusive", "local", "patent", "data",
    "proprietary", "certification", "certified", "offline", "club", "recurring",
    "direct", "integration", "workflow", "whatsapp", "regional", "bilingual",
)


def _tokens(text: str) -> list[str]:
    words = [w for w in re.findall(r"[a-z0-9]+", (text or "").lower()) if w not in _STOPWORDS and len(w) > 1]
    bigrams = [f"{words[i]}_{words[i + 1]}" for i in range(len(words) - 1)]
    return words + bigrams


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
    """Compare proposed features against collected competitor features using TF-IDF cosine similarity."""
    comp_docs: list[tuple[str, list[str]]] = []
    collected_count = 0
    for c in competitors:
        name = (c.get("name") or "Competitor").strip()
        feats = [str(f).strip() for f in (c.get("features") or []) if str(f).strip()]
        collected_count += len(feats)
        corpus_text = " ".join(feats) or (c.get("notes") or "") or name
        toks = _tokens(corpus_text)
        if toks:
            comp_docs.append((name, toks))

    prop_docs = [_tokens(f"{p.get('title', '')} {p.get('what_to_do', '')}") for p in proposed_items]
    all_vecs = _tfidf_vectors([toks for _, toks in comp_docs] + prop_docs)
    comp_vecs = all_vecs[: len(comp_docs)]
    prop_vecs = all_vecs[len(comp_docs) :]

    per_item = []
    for item, p_vec in zip(proposed_items, prop_vecs):
        best_sim = 0.0
        best_name = ""
        for (cname, _), c_vec in zip(comp_docs, comp_vecs):
            sim = _cosine(p_vec, c_vec)
            if sim > best_sim:
                best_sim = sim
                best_name = cname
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
        "per_item": per_item,
        "estimate_checks": checks,
    }

"""Step 5 evidence score and reality checks. Pure functions, no database access (sections 6.3, 6.4, 6.7, 20.5)."""
from dataclasses import dataclass, field
from math import floor, sqrt
import re
from typing import Any, Optional

EVIDENCE_RULES = {
    "weights": {"interviews": 0.20, "survey": 0.30, "waitlist": 0.30, "price_test": 0.20},
    "pass_credit": 1.0,
    "fail_credit": 0.4,
    "flag_penalty": 12,
    "min_interviews": 10,
    "min_interview_yes_pct": 0.70,
    "min_survey_answers": 30,
    "min_survey_pay_pct": 0.40,
    "price_test_min_pct": 30,
    "price_test_max_pct": 80,
    "bias_survey_pct": 0.85,
}


@dataclass
class EvidenceInput:
    selected_types: list[str] = field(default_factory=lambda: ["interviews", "survey", "waitlist", "price_test"])
    interviews_people: Optional[int] = None
    interviews_yes: Optional[int] = None
    survey_answers: Optional[int] = None
    survey_would_pay: Optional[int] = None
    waitlist_signups: Optional[int] = None
    waitlist_target: Optional[int] = 20
    price_test_accepted_percent: Optional[float] = None


@dataclass
class TestStatusOut:
    test_type: str
    has_results: bool
    passed: Optional[bool]
    credit: float
    summary: str


@dataclass
class EvidenceFlag:
    code: str
    message: str


@dataclass
class EvidenceResult:
    has_results: bool
    evidence_score: int
    band: str
    confidence: str
    unreliable: bool
    old_validation_score: int
    new_validation_score: int
    validation_change: int
    statuses: list[TestStatusOut] = field(default_factory=list)
    flags: list[EvidenceFlag] = field(default_factory=list)


def _round(x: float) -> int:
    return int(floor(x + 0.5))


def _clamp(x: float, lo: float, hi: float) -> float:
    return max(lo, min(hi, x))


def band_for_evidence(score: int) -> str:
    if score < 25:
        return "Weak proof"
    if score < 50:
        return "Some proof"
    if score < 75:
        return "Good proof"
    return "Strong proof"


def evaluate_evidence(
    inp: EvidenceInput,
    old_proof_score: int = 30,
    rules: dict = EVIDENCE_RULES,
) -> EvidenceResult:
    chosen = set(inp.selected_types or [])
    weights = rules["weights"]
    flags: list[EvidenceFlag] = []
    flag_codes: set[str] = set()

    def add_flag(code: str, message: str):
        if code not in flag_codes:
            flag_codes.add(code)
            flags.append(EvidenceFlag(code, message))

    statuses: list[TestStatusOut] = []
    weighted_credit = 0.0
    weights_used = 0.0
    usable_count = 0

    # 1. Interviews
    if "interviews" in chosen:
        p = inp.interviews_people
        y = inp.interviews_yes
        if p is not None and y is not None and y > p:
            add_flag("MORE_YES_THAN_PEOPLE", "More yes answers than people — interview result ignored.")
            statuses.append(TestStatusOut("interviews", False, None, 0.0, "Ignored (yes exceeds people)"))
        elif p is not None and p > 0:
            yes_val = y or 0
            passed = p >= rules["min_interviews"] and (yes_val / p) >= rules["min_interview_yes_pct"]
            credit = rules["pass_credit"] if passed else rules["fail_credit"]
            weighted_credit += credit * weights["interviews"]
            weights_used += weights["interviews"]
            usable_count += 1
            if p < rules["min_interviews"]:
                add_flag("SMALL_SAMPLE", "Fewer than 10 interviews or fewer than 30 survey answers.")
            if yes_val == p:
                add_flag("POSSIBLE_BIAS", "Everyone said yes, or over 85% would pay — check for bias.")
            statuses.append(TestStatusOut("interviews", True, passed, credit, f"{yes_val} of {p} yes"))
        else:
            statuses.append(TestStatusOut("interviews", False, None, 0.0, "No results yet"))

    # 2. Survey
    if "survey" in chosen:
        ans = inp.survey_answers
        pay = inp.survey_would_pay
        if ans is not None and ans > 0:
            pay_val = min(ans, pay or 0)
            passed = ans >= rules["min_survey_answers"] and (pay_val / ans) >= rules["min_survey_pay_pct"]
            credit = rules["pass_credit"] if passed else rules["fail_credit"]
            weighted_credit += credit * weights["survey"]
            weights_used += weights["survey"]
            usable_count += 1
            if ans < rules["min_survey_answers"]:
                add_flag("SMALL_SAMPLE", "Fewer than 10 interviews or fewer than 30 survey answers.")
            if (pay_val / ans) > rules["bias_survey_pct"]:
                add_flag("POSSIBLE_BIAS", "Everyone said yes, or over 85% would pay — check for bias.")
            statuses.append(TestStatusOut("survey", True, passed, credit, f"{pay_val} of {ans} would pay"))
        else:
            statuses.append(TestStatusOut("survey", False, None, 0.0, "No results yet"))

    # 3. Waitlist
    if "waitlist" in chosen:
        sig = inp.waitlist_signups
        tgt = inp.waitlist_target
        if sig is not None and tgt is not None and tgt > 0:
            passed = sig >= tgt
            credit = rules["pass_credit"] if passed else rules["fail_credit"]
            weighted_credit += credit * weights["waitlist"]
            weights_used += weights["waitlist"]
            usable_count += 1
            statuses.append(TestStatusOut("waitlist", True, passed, credit, f"{sig} of {tgt} signups"))
        else:
            statuses.append(TestStatusOut("waitlist", False, None, 0.0, "No results yet"))

    # 4. Price test
    if "price_test" in chosen:
        pct = inp.price_test_accepted_percent
        if pct is not None:
            passed = rules["price_test_min_pct"] <= pct <= rules["price_test_max_pct"]
            credit = rules["pass_credit"] if passed else rules["fail_credit"]
            weighted_credit += credit * weights["price_test"]
            weights_used += weights["price_test"]
            usable_count += 1
            if pct > rules["price_test_max_pct"]:
                add_flag("PRICE_TOO_LOW", "Over 80% accepted the tested price — your price may be too low.")
            pct_str = f"{int(pct)}" if float(pct).is_integer() else f"{pct:.1f}"
            statuses.append(TestStatusOut("price_test", True, passed, credit, f"{pct_str}% accepted price"))
        else:
            statuses.append(TestStatusOut("price_test", False, None, 0.0, "No results yet"))

    if weights_used > 0:
        raw = (weighted_credit / weights_used) * 100 - rules["flag_penalty"] * len(flags)
        evidence_score = _round(_clamp(raw, 0, 100))
        has_results = True
    else:
        evidence_score = 0
        has_results = False

    unreliable = len(flags) >= 2
    if len(flags) >= 2 or usable_count == 0:
        confidence = "Low"
    elif usable_count >= 3 and len(flags) == 0:
        confidence = "High"
    else:
        confidence = "Medium"

    new_validation = (
        _round(0.4 * old_proof_score + 0.6 * evidence_score)
        if has_results
        else old_proof_score
    )

    return EvidenceResult(
        has_results=has_results,
        evidence_score=evidence_score,
        band=band_for_evidence(evidence_score),
        confidence=confidence,
        unreliable=unreliable,
        old_validation_score=old_proof_score,
        new_validation_score=new_validation,
        validation_change=new_validation - old_proof_score,
        statuses=statuses,
        flags=flags,
    )


def compute_bayesian_proof(
    positive_count: int = 0,
    total_count: int = 0,
    *,
    friend_positive: int = 0,
    friend_total: int = 0,
    prior_alpha: float = 2.0,
    prior_beta: float = 3.0,
) -> dict[str, Any]:
    """Beta-Binomial posterior estimate discounting friend bias and showing 95% credible bounds."""
    tot = max(0, int(total_count or 0))
    pos = max(0, min(tot, int(positive_count or 0)))
    f_tot = max(0, min(tot, int(friend_total or 0)))
    f_pos = max(0, min(f_tot, int(friend_positive or 0)))

    unbiased_tot = max(0, tot - f_tot)
    unbiased_pos = max(0, min(unbiased_tot, pos - f_pos))

    eff_pos = unbiased_pos + 0.35 * f_pos
    eff_tot = unbiased_tot + 0.35 * f_tot

    alpha = prior_alpha + eff_pos
    beta = prior_beta + max(0.0, eff_tot - eff_pos)
    denom = alpha + beta
    mean = alpha / denom
    var = (alpha * beta) / ((denom * denom) * (denom + 1.0))
    std = sqrt(max(0.0, var))

    ci_low = max(0.0, (mean - 1.96 * std) * 100.0)
    ci_high = min(100.0, (mean + 1.96 * std) * 100.0)
    raw_pct = round((pos * 100.0) / tot, 1) if tot > 0 else 0.0

    if eff_tot < 5:
        certainty = "Low sample — noisy"
    elif eff_tot < 20:
        certainty = "Directional signal"
    else:
        certainty = "Statistically solid"

    return {
        "effective_sample": round(eff_tot, 1),
        "raw_rate_pct": raw_pct,
        "posterior_mean_pct": round(mean * 100.0, 1),
        "ci_low_pct": round(ci_low, 1),
        "ci_high_pct": round(ci_high, 1),
        "certainty_label": certainty,
    }


_TEXT_THEME_AXES: list[tuple[str, tuple[str, ...]]] = [
    ("Price & Value", ("price", "cost", "expensive", "cheap", "budget", "worth", "afford", "fee", "discount", "rate", "rupee", "rs")),
    ("Delivery & Speed", ("fast", "slow", "delay", "late", "time", "delivery", "morning", "evening", "slot", "minutes", "quick")),
    ("Trust & Quality", ("quality", "fresh", "clean", "hygiene", "trust", "fake", "safe", "taste", "tasty", "good", "bad", "stale")),
    ("Features & Workflow", ("feature", "app", "whatsapp", "option", "menu", "custom", "report", "booking", "track", "notification", "reminder")),
    ("Switching & Current Habit", ("already", "current", "competitor", "switch", "local", "stall", "habit", "need", "problem", "hard")),
]

_POS_WORDS = frozenset({"love", "great", "good", "helpful", "need", "interested", "yes", "awesome", "clean", "fresh", "easy", "worth"})
_NEG_WORDS = frozenset({"expensive", "high", "slow", "delay", "problem", "issue", "hard", "no", "hate", "bad", "confusing", "worry"})


def cluster_open_text_responses(answers: list[str], max_clusters: int = 5) -> list[dict[str, Any]]:
    """Cluster open-ended test answers into recurring customer themes with polarity and representative quotes."""
    cleaned = [" ".join(str(a or "").split()).strip() for a in answers if str(a or "").strip()]
    if not cleaned:
        return []

    buckets: dict[str, list[str]] = {}
    for ans in cleaned:
        tokens = set(re.findall(r"[a-z0-9]+", ans.lower()))
        best_theme = "General Feedback"
        best_hits = 0
        for theme_name, cues in _TEXT_THEME_AXES:
            hits = sum(1 for c in cues if c in tokens or (len(c) >= 4 and c in ans.lower()))
            if hits > best_hits:
                best_hits = hits
                best_theme = theme_name
        buckets.setdefault(best_theme, []).append(ans)

    ordered = sorted(buckets.items(), key=lambda kv: (-len(kv[1]), kv[0]))[:max_clusters]
    out: list[dict[str, Any]] = []
    for theme_name, quotes in ordered:
        pos_hits = sum(len(set(re.findall(r"[a-z]+", q.lower())) & _POS_WORDS) for q in quotes)
        neg_hits = sum(len(set(re.findall(r"[a-z]+", q.lower())) & _NEG_WORDS) for q in quotes)
        sentiment = "Positive" if pos_hits > neg_hits else ("Concern" if neg_hits > pos_hits else "Neutral")
        best_quote = max(quotes, key=lambda q: min(len(q), 140))[:180]
        out.append({
            "theme": theme_name,
            "count": len(quotes),
            "sentiment": sentiment,
            "example_quote": best_quote,
        })
    return out

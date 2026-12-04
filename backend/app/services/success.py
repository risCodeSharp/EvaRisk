"""Step 6 estimated success rate (sections 6.8, 20.5)."""
from math import floor
from typing import Optional

SUCCESS_RULES = {
    "with_tests": (0.6, 0.4),
    "without_tests": 0.8,
    "cap": 95,
}


def calculate_success_rate(
    potential_score: int,
    evidence_score: Optional[int] = None,
    has_tests: bool = False,
    rules: dict = SUCCESS_RULES,
) -> int:
    if has_tests and evidence_score is not None:
        w_pot, w_ev = rules["with_tests"]
        raw = w_pot * potential_score + w_ev * evidence_score
    else:
        raw = rules["without_tests"] * potential_score
    return min(rules["cap"], max(0, int(floor(raw + 0.5))))


def overall_confidence(
    potential_confidence: str,
    evidence_confidence: str,
    has_tests: bool,
) -> str:
    if not has_tests:
        return "Low" if potential_confidence == "Low" else "Medium"
    if potential_confidence == "Low" or evidence_confidence == "Low":
        return "Low"
    if potential_confidence == "High" and evidence_confidence == "High":
        return "High"
    return "Medium"

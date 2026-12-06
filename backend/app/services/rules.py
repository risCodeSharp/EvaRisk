"""Rule version storage and defaults (sections 7, 10, 20.5)."""
import copy
import json
import threading

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.rule_version import RuleVersion
from app.services.evidence import EVIDENCE_RULES
from app.services.scoring import RULES as POTENTIAL_RULES
from app.services.standout import STANDOUT_RULES
from app.services.success import SUCCESS_RULES

_RULE_LOCK = threading.Lock()


def default_parameters() -> dict:
    return {
        "potential": copy.deepcopy(POTENTIAL_RULES),
        "evidence": copy.deepcopy(EVIDENCE_RULES),
        "standout": copy.deepcopy(STANDOUT_RULES),
        "success": {
            "with_tests": list(SUCCESS_RULES["with_tests"]),
            "without_tests": SUCCESS_RULES["without_tests"],
            "cap": SUCCESS_RULES["cap"],
        },
    }


def get_active_rule_version(db: Session) -> tuple[RuleVersion, dict]:
    row = db.scalar(
        select(RuleVersion).where(RuleVersion.is_active == True).order_by(RuleVersion.id.desc())  # noqa: E712
    )
    if row is None:
        with _RULE_LOCK:
            row = db.scalar(
                select(RuleVersion).where(RuleVersion.is_active == True).order_by(RuleVersion.id.desc())  # noqa: E712
            )
            if row is None:
                params = default_parameters()
                row = RuleVersion(
                    name="starting-values",
                    parameters_json=json.dumps(params),
                    is_active=True,
                )
                db.add(row)
                db.commit()
                db.refresh(row)
                return row, params
    try:
        loaded = json.loads(row.parameters_json)
    except json.JSONDecodeError:
        loaded = default_parameters()
    if row.name == "starting-values":
        fresh = default_parameters()
        if loaded != fresh:
            row.parameters_json = json.dumps(fresh)
            db.commit()
            loaded = fresh
    return row, loaded


def merge_parameters(base: dict, updates: dict) -> dict:
    merged = copy.deepcopy(base)
    for section, val in updates.items():
        if section in merged and isinstance(merged[section], dict) and isinstance(val, dict):
            for k, v in val.items():
                if isinstance(merged[section].get(k), dict) and isinstance(v, dict):
                    merged[section][k].update(v)
                else:
                    merged[section][k] = v
        else:
            merged[section] = val
    return merged

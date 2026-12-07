import { useCallback, useEffect, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { api } from "../lib/api";
import { STEP_TITLES, computeMaxUnlockedStep, isStep6Done } from "../lib/stepAccess";
import {
  Building2,
  Check,
  ClipboardCheck,
  FileText,
  Gauge,
  Lightbulb,
  Lock,
  Scale,
  Sparkles,
  Tag,
} from "lucide-react";

const STEPS = [
  ["steps.idea", "idea", Lightbulb],
  ["steps.potential", "potential", Gauge],
  ["steps.competitors", "competitors", Scale],
  ["steps.standout", "standout", Sparkles],
  ["steps.pricing", "pricing", Tag],
  ["steps.expenses", "expenses", Building2],
  ["steps.tests", "tests", ClipboardCheck],
  ["steps.summary", "summary", FileText],
];

export default function StepBar({ id, current, completedStep }) {
  const { t } = useTranslation();
  const location = useLocation();
  const lockedNotice = location.state?.lockedNotice || "";
  const [fetchedUnlocked, setFetchedUnlocked] = useState(null);

  const loadProgress = useCallback(async () => {
    if (!id) return;
    try {
      const idea = await api(`/api/ideas/${id}`);
      let hasExpenses = false;
      if (Number(idea?.current_step) === 5 && !isStep6Done(id)) {
        const exp = await api(`/api/ideas/${id}/expenses`).catch(() => null);
        hasExpenses = Boolean(exp?.has_saved_expenses);
      }
      setFetchedUnlocked(computeMaxUnlockedStep(idea, hasExpenses));
    } catch {
      // keep safe fallback
    }
  }, [id]);

  useEffect(() => {
    if (typeof completedStep === "number" || !id) return;
    loadProgress();
    const onUpdate = () => loadProgress();
    window.addEventListener("evarisk:step-updated", onUpdate);
    return () => window.removeEventListener("evarisk:step-updated", onUpdate);
  }, [id, completedStep, loadProgress]);

  const maxUnlocked =
    typeof completedStep === "number"
      ? Math.max(1, completedStep)
      : fetchedUnlocked !== null
        ? Math.max(1, fetchedUnlocked)
        : Math.max(1, current || 1);

  return (
    <div className="mb-6 space-y-2.5">
      <nav
        aria-label="Validation steps"
        className="flex items-center gap-1.5 overflow-x-auto rounded-xl border border-[var(--border-subtle)] bg-[var(--surface)] p-2 shadow-[0_1px_2px_rgba(0,0,0,0.03)] sm:flex-wrap"
      >
        {STEPS.map(([key, route, Icon], i) => {
          const n = i + 1;
          const isCurrent = n === current;
          const isLocked = n > maxUnlocked && !isCurrent;
          const isDone = n < current && n <= maxUnlocked;

          const style = isCurrent
            ? "bg-[var(--brand)] text-white font-semibold shadow-xs"
            : isLocked
              ? "cursor-not-allowed border border-transparent text-[var(--muted)]/75 bg-[var(--page)]/70 opacity-65 select-none"
              : isDone
                ? "border border-[#FECACA] bg-[#FEF2F2] text-[#B91C1C] font-medium hover:bg-[#FEE2E2]"
                : "text-[var(--text)] font-medium hover:bg-[var(--page)] hover:text-[var(--brand)]";

          const cls = `inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs transition ${style}`;
          const inner = (
            <>
              {isLocked ? (
                <Lock className="h-3 w-3 shrink-0" aria-hidden="true" />
              ) : isDone ? (
                <Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              ) : (
                <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              )}
              <span>{n}. {t(key)}</span>
            </>
          );

          if (isLocked) {
            return (
              <span
                key={route}
                className={cls}
                aria-disabled="true"
                title={`Complete Step ${maxUnlocked} (${STEP_TITLES[maxUnlocked]}) first`}
              >
                {inner}
              </span>
            );
          }

          return (
            <Link
              key={route}
              to={`/ideas/${id}/${route}`}
              className={cls}
              aria-current={isCurrent ? "step" : undefined}
            >
              {inner}
            </Link>
          );
        })}
      </nav>

      {lockedNotice && (
        <div
          role="status"
          className="flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2 text-xs font-medium text-amber-900"
        >
          <Lock className="h-3.5 w-3.5 shrink-0 text-amber-700" aria-hidden="true" />
          <span>{lockedNotice}</span>
        </div>
      )}
    </div>
  );
}

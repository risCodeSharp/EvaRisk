import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { api } from "../lib/api";
import {
  Building2,
  Check,
  ClipboardCheck,
  FileText,
  Gauge,
  Lightbulb,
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
const BUILT = ["idea", "potential", "competitors", "standout", "pricing", "expenses", "tests", "summary"];

// Map backend Idea.current_step (legacy 1-7 scale) to the 8-step UI bar
function mapSavedUiStep(idea) {
  if (!idea) return 0;
  if (idea.status === "finished") return 8;
  const s = Number(idea.current_step || 1);
  if (s >= 7) return 8;
  if (s === 6) return 7;
  if (s === 5) return 6;
  return s;
}

export default function StepBar({ id, current, completedStep }) {
  const { t } = useTranslation();
  const [fetchedStep, setFetchedStep] = useState(0);

  useEffect(() => {
    if (typeof completedStep === "number" || !id) return;
    let active = true;
    api(`/api/ideas/${id}`)
      .then((idea) => {
        if (active) setFetchedStep(mapSavedUiStep(idea));
      })
      .catch(() => {});
    return () => { active = false; };
  }, [id, completedStep]);

  const maxReached = typeof completedStep === "number" ? completedStep : fetchedStep;

  return (
    <nav
      aria-label="Validation steps"
      className="mb-6 flex items-center gap-1.5 overflow-x-auto rounded-xl border border-[var(--border-subtle)] bg-[var(--surface)] p-2 shadow-[0_1px_2px_rgba(0,0,0,0.03)] sm:flex-wrap"
    >
      {STEPS.map(([key, route, Icon], i) => {
        const n = i + 1;
        const isCurrent = n === current;
        const isDone = n < current && n <= maxReached;
        const style = isCurrent
          ? "bg-[var(--brand)] text-white font-semibold shadow-xs"
          : isDone
            ? "border border-[var(--success-border)] bg-[var(--success-strong-bg)] text-[var(--success)] font-medium hover:opacity-90"
            : "text-[var(--muted)] font-medium hover:bg-[var(--page)] hover:text-[var(--text)]";
        const cls = `inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs transition ${style}`;
        const inner = (
          <>
            {isDone ? <Check className="h-3.5 w-3.5" aria-hidden="true" /> : <Icon className="h-3.5 w-3.5" aria-hidden="true" />}
            <span>{n}. {t(key)}</span>
          </>
        );
        return BUILT.includes(route) ? (
          <Link
            key={route}
            to={`/ideas/${id}/${route}`}
            className={cls}
            aria-current={isCurrent ? "step" : undefined}
          >
            {inner}
          </Link>
        ) : (
          <span key={route} className={cls}>{inner}</span>
        );
      })}
    </nav>
  );
}

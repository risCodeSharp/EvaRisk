import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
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

export default function StepBar({ id, current }) {
  const { t } = useTranslation();

  return (
    <nav
      aria-label="Validation steps"
      className="mb-6 flex items-center gap-1.5 overflow-x-auto rounded-xl border border-[#E5E5E5] bg-white p-2 shadow-[0_1px_2px_rgba(0,0,0,0.03)] sm:flex-wrap"
    >
      {STEPS.map(([key, route, Icon], i) => {
        const n = i + 1;
        const isCurrent = n === current;
        const isDone = n < current;
        const style = isCurrent
          ? "bg-[#DC2626] text-white font-semibold shadow-xs"
          : isDone
            ? "bg-[#FEE2E2] text-[#991B1B] font-medium hover:bg-[#FECACA]/70"
            : "text-[#737373] font-medium hover:bg-[#FAFAFA] hover:text-[#171717]";
        const cls = `inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs transition ${style}`;
        const inner = (
          <>
            {isDone ? <Check className="h-3.5 w-3.5" /> : <Icon className="h-3.5 w-3.5" />}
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

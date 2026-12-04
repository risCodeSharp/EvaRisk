import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";

// Six steps (requirements section 20.2). Current one green, finished ones light green.
const STEPS = [
  ["steps.idea", "idea"],
  ["steps.potential", "potential"],
  ["steps.competitors", "competitors"],
  ["steps.pricing", "pricing"],
  ["steps.tests", "tests"],
  ["steps.summary", "summary"],
];
const BUILT = ["idea", "potential", "competitors", "pricing", "tests", "summary"];

export default function StepBar({ id, current }) {
  const { t } = useTranslation();

  return (
    <nav aria-label="Steps" className="mb-4 flex flex-wrap gap-2 text-sm">
      {STEPS.map(([key, route], i) => {
        const n = i + 1;
        const style =
          n === current
            ? "bg-[#2F6F5E] text-white"
            : n < current
              ? "bg-[#E6F0EC] text-[#2F6F5E]"
              : "bg-white text-[#5F625B] border border-[#E3E1D8]";
        const cls = `rounded-full px-3 py-1 ${style}`;
        return BUILT.includes(route) ? (
          <Link
            key={route}
            to={`/ideas/${id}/${route}`}
            className={cls}
            aria-current={n === current ? "step" : undefined}
          >
            {n}. {t(key)}
          </Link>
        ) : (
          <span key={route} className={cls}>{n}. {t(key)}</span>
        );
      })}
    </nav>
  );
}

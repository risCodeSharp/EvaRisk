import { Link } from "react-router-dom";

// Six steps (requirements section 20.2). Current one green, finished ones light green.
const STEPS = [
  ["Your idea", "idea"],
  ["Potential", "potential"],
  ["Competitors", "competitors"],
  ["Improve and price", "pricing"],
  ["Test", "tests"],
  ["Summary", "summary"],
];
// Pages that exist so far. Add a route name here when its page is built.
const BUILT = ["idea", "potential", "competitors"];

export default function StepBar({ id, current }) {
  return (
    <nav aria-label="Steps" className="mb-4 flex flex-wrap gap-2 text-sm">
      {STEPS.map(([label, route], i) => {
        const n = i + 1;
        const style =
          n === current
            ? "bg-[#2F6F5E] text-white"
            : n < current
              ? "bg-[#E6F0EC] text-[#2F6F5E]"
              : "bg-white text-[#5F625B] border border-[#E3E1D8]";
        const cls = `rounded-full px-3 py-1 ${style}`;
        return BUILT.includes(route) ? (
          <Link key={route} to={`/ideas/${id}/${route}`} className={cls}
            aria-current={n === current ? "step" : undefined}>
            {n}. {label}
          </Link>
        ) : (
          <span key={route} className={cls}>{n}. {label}</span>
        );
      })}
    </nav>
  );
}
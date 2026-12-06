import { Link } from "react-router-dom";
import {
  ArrowRight,
  Building2,
  ClipboardCheck,
  FileText,
  Gauge,
  Info,
  Lightbulb,
  Scale,
  Sparkles,
  Tag,
} from "lucide-react";

const STEPS = [
  ["1. Your idea", "Describe your idea, who it helps, the problem it solves, and where you operate. Five required fields unlock Step 2.", Lightbulb],
  ["2. Potential", "Enter price, cost, budget, expected customers, competition, and proof so far. Reality checks warn about unrealistic claims.", Gauge],
  ["3. Competitors", "Compare price, quality/freshness, delivery, and local sourcing against real competitors (manual entry or public page reading).", Scale],
  ["4. Stand out", "Collect competitor features from Step 3, propose your own features, and run AI + TF-IDF ML checks to judge your score and cost estimates.", Sparkles],
  ["5. Improve and price", "Pick your pricing model, test presets, edit start-up costs, and calculate break-even, first profit month, and payback.", Tag],
  ["6. Expenses & team", "Itemize office rent, team roles, headcount, salaries, what each person requires, server costs, and other monthly bills before testing.", Building2],
  ["7. Test with people", "Share a 1-minute mobile link or QR code with real people. Answers update your Evidence score automatically.", ClipboardCheck],
  ["8. Final summary & Compare", "Read your estimated success rate with every source linked, download a PDF, or compare two ideas side by side.", FileText],
];

export default function Guide() {
  return (
    <div className="mx-auto max-w-[900px] space-y-6 px-4 py-6 sm:px-6 sm:py-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#171717] sm:text-3xl">User guide</h1>
          <p className="mt-1 text-sm text-[#737373]">How the eight-step evaluation flow works from start to finish.</p>
        </div>
        <Link to="/ideas" className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-[#DC2626] bg-white px-4 text-sm font-semibold text-[#DC2626] transition-colors hover:bg-[#FEE2E2]/50">
          <span>Go to ideas</span>
          <ArrowRight className="h-4 w-4" />
        </Link>
      </div>

      <div className="space-y-2 rounded-xl border border-[#E5E5E5] bg-white p-6 shadow-[0_1px_2px_rgba(0,0,0,0.03)]">
        <h2 className="flex items-center gap-2 text-base font-semibold text-[#171717]">
          <Info className="h-4 w-4 text-[#DC2626]" />
          <span>How EvaRisk works</span>
        </h2>
        <p className="text-sm leading-relaxed text-[#525252]">
          Every score, flag, break-even unit count, and payback month comes from transparent written rules — never from an AI model.
          Every report records the rule version and sources behind each number.
        </p>
      </div>

      <div className="space-y-3.5">
        {STEPS.map(([title, desc, Icon]) => (
          <div key={title} className="flex items-start gap-4 rounded-xl border border-[#E5E5E5] bg-white p-5 shadow-[0_1px_2px_rgba(0,0,0,0.03)]">
            <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#FEE2E2] text-[#DC2626]">
              <Icon className="h-4 w-4" />
            </div>
            <div>
              <h3 className="text-base font-semibold text-[#171717]">{title}</h3>
              <p className="mt-1 text-sm leading-relaxed text-[#525252]">{desc}</p>
            </div>
          </div>
        ))}
      </div>

      {import.meta.env.DEV && (
        <div className="rounded-xl border border-[#FDE68A] bg-[#FFFBEB] p-5 text-sm text-[#92400E]">
          <p className="font-semibold text-[#78350F]">Local development demo accounts</p>
          <p className="mt-1.5 text-xs leading-relaxed">
            Owner demo: <code className="rounded bg-white px-1.5 py-0.5 font-semibold text-[#171717]">demo@example.com</code> /{" "}
            <code className="rounded bg-white px-1.5 py-0.5 font-semibold text-[#171717]">demo1234</code> (includes two finished ideas ready to compare).
            {" "}Admin demo: <code className="rounded bg-white px-1.5 py-0.5 font-semibold text-[#171717]">admin@example.com</code> /{" "}
            <code className="rounded bg-white px-1.5 py-0.5 font-semibold text-[#171717]">admin1234</code>.
          </p>
        </div>
      )}
    </div>
  );
}

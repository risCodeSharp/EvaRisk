import { Link } from "react-router-dom";

const STEPS = [
  ["1. Your idea", "Describe your idea, who it helps, the problem it solves, and where you operate. Five required fields unlock Step 2."],
  ["2. Potential", "Enter price, cost, budget, expected customers, competition, and proof so far. Reality checks warn about unrealistic claims."],
  ["3. Competitors", "Compare price, quality/freshness, delivery, and local sourcing against real competitors (manual entry or public page reading)."],
  ["3b. Stand out", "Pick ways to differentiate from competitors and see estimated score, uniqueness, and costs before Step 4."],
  ["4. Improve and price", "Pick Budget, Standard, or Premium quality, edit start-up costs, and calculate break-even, first profit month, and payback."],
  ["5. Test with people", "Share a 1-minute mobile link or QR code with real people. Answers update your Evidence score automatically."],
  ["6. Final summary & Compare", "Read your estimated success rate with every source linked, download a PDF, or compare two ideas side by side."],
];

export default function Guide() {
  return (
    <div className="mx-auto max-w-[900px] p-6 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">User guide</h1>
        <Link to="/ideas" className="rounded-lg border border-[#2F6F5E] px-3 py-1.5 text-sm text-[#2F6F5E]">
          Go to ideas
        </Link>
      </div>

      <div className="rounded-xl border border-[#E3E1D8] bg-white p-5 space-y-3">
        <h2 className="font-semibold">How Idea Evaluator works</h2>
        <p className="text-sm text-[#5F625B]">
          Every score, flag, break-even unit count, and payback month comes from transparent written rules — never from an AI model.
          Every report records the rule version and sources behind each number.
        </p>
      </div>

      <div className="space-y-3">
        {STEPS.map(([title, desc]) => (
          <div key={title} className="rounded-xl border border-[#E3E1D8] bg-white p-4">
            <h3 className="font-semibold text-[#2F6F5E]">{title}</h3>
            <p className="mt-1 text-sm text-[#1B1D1A]">{desc}</p>
          </div>
        ))}
      </div>

      <div className="rounded-xl border border-[#B7791F] bg-[#F7ECD9] p-4 text-sm">
        <p className="font-medium">Demo account for presentation</p>
        <p className="mt-1 text-xs">
          Owner demo: <code>demo@example.com</code> / <code>demo1234</code> (includes two finished ideas ready to compare).
          Admin demo: <code>admin@example.com</code> / <code>admin1234</code>.
        </p>
      </div>
    </div>
  );
}

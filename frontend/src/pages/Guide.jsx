import { useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowRight,
  Building2,
  Check,
  ChevronDown,
  ChevronsDownUp,
  ChevronsUpDown,
  ClipboardCheck,
  FileText,
  Gauge,
  Info,
  Lightbulb,
  Scale,
  Sparkles,
  Tag,
} from "lucide-react";
import { BTN_SECONDARY_SM } from "../lib/semanticTokens";

const STEPS = [
  {
    id: "step-1",
    title: "1. Your idea",
    badge: "Required · 5 details",
    summary:
      "Describe your idea, who it helps, the problem it solves, and where you operate. Five required fields unlock Step 2.",
    Icon: Lightbulb,
    options: [
      {
        name: "Business type & revenue chips",
        detail:
          "Pick from 9 categories (Food and grocery, Services, Retail and shops, Education, App or software, Health and wellness, Travel and tourism, Fashion and clothing, or Other). Selecting one unlocks matching \"How you earn\" chips and the \"Use an example\" autofill.",
      },
      {
        name: "Idea description & voice input",
        detail:
          "Write 15–1,000 characters explaining what you sell, how often buyers pay, and why it matters. In Chrome or Edge, click \"🎤 Speak\" for English speech-to-text, and use the Clarity panel's Clear / Undo clear buttons anytime.",
      },
      {
        name: "Required 5 details tracker",
        detail:
          "Step 2 unlocks once 5 details are filled: Your idea, Who it is for, The problem, How you earn, and City. If Customer reach is \"A few cities\", City asks for starting cities/hubs; if \"Online anywhere\", City is waived automatically.",
      },
      {
        name: "Customer reach, location & rough price",
        detail:
          "Choose \"One city or town\", \"A few cities\", or \"Online anywhere\", add optional State and Area type (City, Town, Village), and enter a \"Rough price per sale (₹)\" that seeds your later pricing steps.",
      },
      {
        name: "Founder context & attachments (optional)",
        detail:
          "Select optional chips for Experience, Team, Money you can put in, Hours per week, and Stage (Just an idea, Planning, Already selling), add product notes, and attach up to 5 MB photos, PDFs, or documents.",
      },
      {
        name: "Live sidebar checks & draft controls",
        detail:
          "Watch \"Your idea so far\" auto-assemble your pitch alongside live Idea clarity checks (Vague, Okay, Clear), Similar businesses to inspect, Location notes, plus Save draft, Restore saved draft, and Clear form with Undo.",
      },
    ],
    output:
      "Saves your startup profile and unlocks Step 2 (Potential) once required details are complete.",
  },
  {
    id: "step-2",
    title: "2. Potential",
    badge: "Score · 0–100",
    summary:
      "Enter price, cost, budget, expected customers, competition, and proof so far. Reality checks warn about unrealistic claims.",
    Icon: Gauge,
    options: [
      {
        name: "Try a scenario presets",
        detail:
          "One-click test cases (Very cheap, Realistic, Max success, or Clear all) let you preview how realistic unit economics vs. risky claims affect the 0–100 Potential score and Reality check warnings.",
      },
      {
        name: "AI-suggested bounds & sliders",
        detail:
          "When available, AI suggests tailored min/max slider ranges for Price, Cost per unit, Starting budget, Expected customers/mo, and Buy share (%). Entering numbers outside slider bounds highlights a manual override notice; blank fields use cautious defaults and lower confidence.",
      },
      {
        name: "Competition & Proof so far chips",
        detail:
          "Pick competition density (None, A few, Many, Big players, Not sure) and current validation stage (Just an idea, Talked to people, Prototype, Paying customers, Not sure).",
      },
      {
        name: "Typical market price benchmark",
        detail:
          "Enter a market benchmark manually, click \"Find AI prices\" for local or online estimates, or paste up to 3 public webpage links so EvaRisk reads listed prices directly—powering the \"price under half the market\" reality check.",
      },
      {
        name: "Weighted 5-dimension score & history",
        detail:
          "Computes your Potential score (0–100) across Profit margin (30% weight), Demand, Competition, Can you afford it, and Proof so far, alongside Confidence level and saved score history.",
      },
    ],
    output:
      "Saves your baseline potential score, market benchmark, price, cost, and customer estimates into Steps 3 and 5.",
  },
  {
    id: "step-3",
    title: "3. Competitors",
    badge: "Up to 5 rivals",
    summary:
      "Compare price, quality/freshness, delivery, and local sourcing against real competitors (manual entry or public page reading).",
    Icon: Scale,
    options: [
      {
        name: "Try a scenario",
        detail:
          "Load \"Demo data\" (3 sample competitors), click \"Check your claims\" to trigger warning rules, or \"Clear all\" to enter competitors from scratch.",
      },
      {
        name: "Find competitors & points with AI",
        detail:
          "Enter a city or online market focus and click \"Generate competitors & points\" to discover rival offerings, estimated prices, serving areas, and feature bullet points you can add or edit.",
      },
      {
        name: "Competitor rows & public page reader",
        detail:
          "Add up to 5 competitors with Name, Price (₹), optional Website link (to read public prices/points directly), Notes, and editable Competitor points (which Step 4's ML checks compare against).",
      },
      {
        name: "Optional comparison ratings",
        detail:
          "Expand \"Optional comparison ratings\" on each rival to score category-specific criteria (such as Quality/freshness, Speed/delivery, and Local sourcing) against your planned offer.",
      },
      {
        name: "Your offer price & Win/Tie/Behind board",
        detail:
          "Set your Min / base price (₹) (and optional Max price), view Win, Tie, or Behind badges against competitor medians, and catch warnings when undercutting rivals unrealistically.",
      },
    ],
    output:
      "Exports competitor prices, comparison position, and rival feature points into Step 4 differentiation checks.",
  },
  {
    id: "step-4",
    title: "4. Stand out",
    badge: "AI + TF-IDF ML",
    summary:
      "Collect competitor features from Step 3, propose your own features, and run AI + TF-IDF ML checks to judge your score and cost estimates.",
    Icon: Sparkles,
    options: [
      {
        name: "Try a scenario & Idea library filters",
        detail:
          "Test \"Default plan\", \"Promise proven\", or \"Clear all\", or browse curated differentiation ideas filtered by goal (All, Quality, Convenience, Price, Trust, Growth) and low effort.",
      },
      {
        name: "Unique features, custom ideas & AI suggest",
        detail:
          "Pick niche features tailored to your business, ask AI for fresh feature ideas, or click \"Add own feature\" with custom upfront one-time and monthly cost estimates.",
      },
      {
        name: "\"I can prove this\" verification",
        detail:
          "Promises marked as needing proof only add Potential score points (capped at 15 raw points, contributing up to +8 toward a max score of 95) and Uniqueness points once \"I can prove this\" is checked.",
      },
      {
        name: "Your improvement budgets (₹0–₹5,00,000)",
        detail:
          "Personal spending limits for One-time budget (₹5,000 slider steps) and Monthly budget (₹1,000 slider steps). Exceeding them triggers Over-budget warnings in Reality check; actual chosen feature costs (not budget caps) carry into Step 5.",
      },
      {
        name: "ML & AI judge on your estimates",
        detail:
          "Runs dense concept embeddings + subword TF-IDF cosine similarity + AI review against Step 3 competitor points to show ML distinctness %, per-feature copy risk, critique notes, and one-click Apply suggested cost updates.",
      },
    ],
    output:
      "Saves your differentiation score boost, Uniqueness score, and Stand out one-time/monthly costs for Step 5.",
  },
  {
    id: "step-5",
    title: "5. Improve and price",
    badge: "8 models · Monte Carlo",
    summary:
      "Pick your pricing model, test presets, edit start-up costs, and calculate break-even, first profit month, and payback.",
    Icon: Tag,
    options: [
      {
        name: "Try a scenario",
        detail:
          "Test \"Your baseline\", \"Optimistic growth\", \"Slow start\", \"With Stand out costs\", or \"Break-even impossible\" to see how unit economics and growth change runway risk.",
      },
      {
        name: "4 Pricing families & 8 models + Presets",
        detail:
          "Choose how you charge across Monthly recurring (Tiers Free/Pro, Projects & retainers), One-time (Main products, Digital downloads), Per use (Services & sessions, Usage/credit packs, Rentals), or Take a cut (Marketplace & commission), with 3 industry presets each.",
      },
      {
        name: "Offers (up to 6) & \"Use in forecast\"",
        detail:
          "Define prices, unit costs, billing cycles, and extra capacity constraints; click \"Use in forecast\" on any offer to drive the cashflow forecast and inspect unit margin warnings.",
      },
      {
        name: "Start-up costs & Step 4 carryover",
        detail:
          "Add, remove, or apply AI-suggested upfront items alongside carried-over Step 4 \"Stand out\" costs to compute Total start-up cost.",
      },
      {
        name: "\"Stay afloat & hit margin target\" planner",
        detail:
          "Adjust Target gross margin (10%–95%) and recovery window (6, 12, 18, or 24 months) to compute required sales/mo, target price buttons, and capacity-limit warnings.",
      },
      {
        name: "Sensitivity, Monte Carlo & 36-month timeline",
        detail:
          "Reviews Break-even units, First profit month, Payback month, Total cash needed, sensitivity scenarios (-50% growth / +20% fixed cost), Monte Carlo risk probabilities, and month-by-month cash position.",
      },
    ],
    output:
      "Locks in unit pricing, start-up capital required, and payback forecasts synced with Step 6.",
  },
  {
    id: "step-6",
    title: "6. Expenses & team",
    badge: "Monthly burn",
    summary:
      "Itemize office rent, team roles, headcount, salaries, what each person requires, server costs, and other monthly bills before testing.",
    Icon: Building2,
    options: [
      {
        name: "Templates & \"Suggest team & costs with AI\"",
        detail:
          "Load \"Lean remote team\", \"Small office + 3 staff\", or \"Retail / workshop setup\" templates, or generate business-tailored roles and recurring overheads with AI.",
      },
      {
        name: "Office rent & utilities",
        detail:
          "Itemize studio/desk quantities, monthly rent/internet/power bills, and workspace setup requirements.",
      },
      {
        name: "Employee salaries & what people require",
        detail:
          "List each role, headcount (People), salary per person/mo, and equipment/software each hire needs (e.g., laptops, CRM seats, safety gear).",
      },
      {
        name: "Server, cloud & software + Other bills",
        detail:
          "Break down cloud VPS, databases, AI APIs, SaaS subscriptions, marketing retainers, accounting/legal fees, and logistics bills.",
      },
      {
        name: "Monthly burn summary & Step 5 impact",
        detail:
          "Totals all 4 categories plus Step 4 \"Stand out\" monthly costs to recalculate Break-even sales, First profit, Payback, and Money needed live, with an optional sync-to-Step-5 toggle on save.",
      },
    ],
    output:
      "Feeds verified monthly fixed burn back into your pricing model before collecting real customer proof.",
  },
  {
    id: "step-7",
    title: "7. Test with people",
    badge: "Online poll & QR",
    summary:
      "Share a 1-minute mobile link or QR code with real people. Answers update your Evidence score automatically.",
    Icon: ClipboardCheck,
    options: [
      {
        name: "Online + Offline validation methods",
        detail:
          "Enable online forms (Pain and price survey, Waitlist signup form, Launch slot / trial booking) and manual offline evidence (Customer interview calls, Trial/beta run, Small paid pilot).",
      },
      {
        name: "\"Build & Questions\" tab (up to 10 questions)",
        detail:
          "Generate AI questions or \"+3 AI questions\" in English, Hindi, or Hinglish; configure Purpose badges (Screening, Current solution, Pain, Price, Commitment, Extra) and 7 types (Yes/No, Single/Multiple choice, Rating 1–5, Short answer, Number price, Contact), reorder, or Rewrite with AI.",
      },
      {
        name: "\"Online Share Link\" tab & QR code",
        detail:
          "Follow the 5-stage lifecycle (Draft -> Published -> Collecting -> Closed -> Saved) to publish a 1-minute mobile test link and QR code (supports buyer + optional seller links).",
      },
      {
        name: "\"Online Results\" & \"Offline Collect\" tabs",
        detail:
          "Monitor live answers, filter out friend-biased or noisy entries, export responses as CSV, log offline interviews/pilots (or mark skipped), and run Bayesian posterior willingness-to-pay scoring.",
      },
    ],
    output:
      "Clicking \"Save proof score\" saves your Evidence score (combined with Potential to determine Confidence & Success Rate).",
  },
  {
    id: "step-8",
    title: "8. Final summary & Compare",
    badge: "PDF & Compare",
    summary:
      "Read your estimated success rate with every source linked, download a PDF, or compare two ideas side by side.",
    Icon: FileText,
    options: [
      {
        name: "\"AI Validation Report (5–15 Pages)\" generator",
        detail:
          "Choose depth: Brief (5 chapters), Standard (10 chapters), or Detailed (14 chapters with Monte Carlo, gates & ML guide) and AI reasoning tier: Gemini Flash (default fast tier) or Gemini Pro (slower, higher cost). Switch between saved report versions or rebuild chapters after edits.",
      },
      {
        name: "\"Quick Deterministic Summary\" tab",
        detail:
          "Inspect the rule-based Verdict Snapshot bar, 4 headline KPIs (Estimated success rate, Cost to start, First profit, Payback), 6 structured analysis cards, AI & ML snapshot, and Score history timeline.",
      },
      {
        name: "PDF downloads & Read-only share links",
        detail:
          "Download either the \"Full PDF\" AI Dossier or \"Quick Summary PDF\", and create or rotate share links (/r/... or /s/...) that automatically strip personal respondent emails, phone numbers, and API cost telemetry.",
      },
      {
        name: "Sources ledger (/ideas/:id/sources)",
        detail:
          "Audit the exact saved numbers, competitor benchmarks, webpage reads, and rule version backing every metric in the report.",
      },
      {
        name: "Compare two ideas (/compare)",
        detail:
          "Select Idea A and Idea B side by side to inspect their success rate gap sentence and color-coded scores across all six evaluation areas.",
      },
    ],
    output:
      "Gives you a shareable, source-traceable investment/launch dossier and side-by-side portfolio comparison.",
  },
];

export default function Guide() {
  const [openSteps, setOpenSteps] = useState(() => new Set(["step-1"]));
  const allOpen = openSteps.size === STEPS.length;

  const toggleStep = (stepId) => {
    setOpenSteps((prev) => {
      const next = new Set(prev);
      if (next.has(stepId)) next.delete(stepId);
      else next.add(stepId);
      return next;
    });
  };

  const toggleAll = () => {
    setOpenSteps(allOpen ? new Set() : new Set(STEPS.map((s) => s.id)));
  };

  return (
    <div className="mx-auto max-w-[960px] space-y-6 px-4 py-6 sm:px-6 sm:py-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[var(--text)] sm:text-3xl">User guide</h1>
          <p className="mt-1 text-sm text-[var(--muted-chip)]">
            How the eight-step evaluation flow works from start to finish — click any step to expand every option.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={toggleAll}
            className={BTN_SECONDARY_SM}
          >
            {allOpen ? (
              <ChevronsDownUp className="h-3.5 w-3.5 text-[var(--muted)]" aria-hidden="true" />
            ) : (
              <ChevronsUpDown className="h-3.5 w-3.5 text-[var(--muted)]" aria-hidden="true" />
            )}
            <span>{allOpen ? "Collapse all" : "Expand all"}</span>
          </button>
          <Link
            to="/ideas"
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[var(--brand)] bg-[var(--surface)] px-4 text-sm font-semibold text-[var(--brand)] transition-colors hover:bg-[var(--brand-tint)]"
          >
            <span>Go to ideas</span>
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </div>
      </div>

      <div className="space-y-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface)] p-5 sm:p-6 shadow-[0_1px_2px_rgba(0,0,0,0.03)]">
        <h2 className="flex items-center gap-2 text-base font-semibold text-[var(--text)]">
          <Info className="h-4 w-4 text-[var(--brand)]" aria-hidden="true" />
          <span>How EvaRisk works</span>
        </h2>
        <p className="text-sm leading-relaxed text-[var(--muted-chip)]">
          Every score, flag, break-even unit count, and payback month comes from transparent written rules — never from an AI model.
          Every report records the rule version and sources behind each number.
        </p>
      </div>

      <div className="space-y-3.5">
        {STEPS.map((step) => {
          const Icon = step.Icon;
          const isOpen = openSteps.has(step.id);
          const panelId = `${step.id}-details`;

          return (
            <div
              key={step.id}
              className="overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-[var(--surface)] shadow-[0_1px_2px_rgba(0,0,0,0.03)] transition-colors hover:border-[var(--border)]"
            >
              <button
                type="button"
                aria-expanded={isOpen}
                aria-controls={panelId}
                onClick={() => toggleStep(step.id)}
                className="flex w-full items-start justify-between gap-4 p-5 text-left transition-colors hover:bg-[var(--page)]/50 sm:p-6"
              >
                <div className="flex items-start gap-4">
                  <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#FECACA] bg-[#FEF2F2] text-[var(--brand)]">
                    <Icon className="h-4 w-4" aria-hidden="true" />
                  </div>
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-base font-semibold text-[var(--text)]">{step.title}</h3>
                      <span className="rounded-full border border-[var(--border-subtle)] bg-[var(--page)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--muted-chip)]">
                        {step.badge}
                      </span>
                    </div>
                    <p className="mt-1 text-sm leading-relaxed text-[var(--muted-chip)]">{step.summary}</p>
                  </div>
                </div>
                <ChevronDown
                  className={`mt-1 h-4 w-4 shrink-0 text-[var(--muted)] transition-transform duration-200 ${
                    isOpen ? "rotate-180 text-[var(--text)]" : ""
                  }`}
                  aria-hidden="true"
                />
              </button>

              {isOpen && (
                <div
                  id={panelId}
                  className="space-y-4 border-t border-[var(--border-subtle)] bg-[var(--page)]/50 px-5 pb-5 pt-4 sm:px-6 sm:pb-6"
                >
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--muted)]">
                    Options &amp; controls inside this step
                  </p>
                  <div className="grid gap-3 md:grid-cols-2">
                    {step.options.map((opt) => (
                      <div
                        key={opt.name}
                        className="rounded-lg border border-[var(--border-subtle)] bg-[var(--surface)] p-4"
                      >
                        <p className="text-xs font-bold text-[var(--text)]">{opt.name}</p>
                        <p className="mt-1.5 text-xs leading-relaxed text-[var(--muted-chip)]">{opt.detail}</p>
                      </div>
                    ))}
                  </div>
                  <div className="flex items-start gap-2 rounded-lg border border-[var(--success-border)] bg-[var(--success-bg)] px-3.5 py-2.5 text-xs font-medium text-[var(--success)]">
                    <Check className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>{step.output}</span>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {import.meta.env.DEV && (
        <div className="rounded-xl border border-[#FDE68A] bg-[#FFFBEB] p-5 text-sm text-[#92400E]">
          <p className="font-semibold text-[#78350F]">Local development demo accounts</p>
          <p className="mt-1.5 text-xs leading-relaxed">
            Owner demo: <code className="rounded bg-white px-1.5 py-0.5 font-semibold text-[#171717]">demo@example.com</code> /{" "}
            <code className="rounded bg-white px-1.5 py-0.5 font-semibold text-[#171717]">demo1234</code> (includes finished ideas ready to compare).
            {" "}Admin demo: <code className="rounded bg-white px-1.5 py-0.5 font-semibold text-[#171717]">admin@example.com</code> /{" "}
            <code className="rounded bg-white px-1.5 py-0.5 font-semibold text-[#171717]">admin1234</code>.
          </p>
        </div>
      )}
    </div>
  );
}

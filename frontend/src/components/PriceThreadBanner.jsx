import { useEffect, useState } from "react";
import { IndianRupee, RefreshCw } from "lucide-react";
import { api } from "../lib/api";
import { formatInr } from "../lib/format";
import { unitLabelForModel } from "../lib/priceThread";

export default function PriceThreadBanner({
  ideaId,
  currentStep,
  activePrice,
  onSyncPrice,
  pricingModel,
}) {
  const [thread, setThread] = useState(null);

  useEffect(() => {
    if (!ideaId) return;
    let alive = true;
    Promise.all([
      api(`/api/ideas/${ideaId}`).catch(() => null),
      api(`/api/ideas/${ideaId}/assess`).catch(() => null),
      api(`/api/ideas/${ideaId}/competitors`).catch(() => null),
      api(`/api/ideas/${ideaId}/pricing`).catch(() => null),
    ]).then(([idea, assess, cmp, pricing]) => {
      if (!alive || !idea) return;
      setThread({
        unit: unitLabelForModel(idea.revenue_model, pricingModel || pricing?.pricing_model),
        revenueModel: idea.revenue_model || "",
        step1: idea.rough_price ?? null,
        step2: assess?.inputs?.price ?? null,
        step2Cost: assess?.inputs?.cost_per_unit ?? null,
        step3: cmp?.offer?.price ?? null,
        step5: pricing?.has_saved_plan ? pricing.final_price : null,
      });
    });
    return () => { alive = false; };
  }, [ideaId, currentStep, pricingModel]);

  if (!thread) return null;

  const chips = [
    { step: 1, label: "Step 1 Target", val: thread.step1 },
    { step: 2, label: "Step 2 Rate", val: thread.step2 },
    { step: 3, label: "Step 3 Offer", val: thread.step3 },
    { step: 5, label: "Step 5 Launch", val: thread.step5 },
  ];

  // Pick the most authoritative upstream rate to offer syncing if different
  const canonicalUpstream =
    currentStep === 2
      ? thread.step1
      : currentStep === 3
      ? thread.step2 ?? thread.step1
      : currentStep === 5
      ? thread.step2 ?? thread.step3 ?? thread.step1
      : thread.step5 ?? thread.step2 ?? thread.step1;

  const numActive = Number(activePrice);
  const showSync =
    typeof onSyncPrice === "function" &&
    canonicalUpstream != null &&
    canonicalUpstream > 0 &&
    (!Number.isFinite(numActive) || numActive <= 0 || Math.round(numActive) !== Math.round(canonicalUpstream));

  return (
    <div className="mb-5 flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface)] px-4 py-2.5 text-xs shadow-[0_1px_2px_rgba(0,0,0,0.02)]">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
        <span className="inline-flex items-center gap-1 font-semibold text-[var(--text)]">
          <IndianRupee className="h-3.5 w-3.5 text-[var(--muted)]" aria-hidden="true" />
          <span>Rate thread ({thread.unit})</span>
        </span>
        {chips.map((c) => {
          const isHere = c.step === currentStep;
          const displayVal = isHere && Number(activePrice) > 0 ? Number(activePrice) : c.val;
          return (
            <span
              key={c.step}
              className={`inline-flex items-center gap-1 ${
                isHere ? "font-semibold text-[var(--text)]" : "text-[var(--muted)]"
              }`}
            >
              <span>{c.label}:</span>
              <span className={displayVal != null ? "font-semibold text-[var(--text)]" : "text-[var(--muted)]"}>
                {displayVal != null ? `₹${formatInr(displayVal)}` : "—"}
              </span>
            </span>
          );
        })}
      </div>
      {showSync && (
        <button
          type="button"
          onClick={() => onSyncPrice(canonicalUpstream, thread.step2Cost)}
          className="inline-flex h-7 items-center gap-1 rounded-md border border-[var(--border)] bg-[var(--surface)] px-2.5 text-[11px] font-medium text-[var(--text)] transition-colors hover:border-[var(--brand)]"
        >
          <RefreshCw className="h-3 w-3 text-[var(--muted)]" aria-hidden="true" />
          <span>Sync to ₹{formatInr(canonicalUpstream)} {thread.unit}</span>
        </button>
      )}
    </div>
  );
}

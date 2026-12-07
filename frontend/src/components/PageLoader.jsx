import { useEffect, useState } from "react";
import { Sparkles } from "lucide-react";
import StepBar from "./StepBar";

function BrandOrbitalSpinner() {
  return (
    <div className="relative flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-[var(--brand)]/20 bg-[var(--brand-tint)]">
      <span
        className="absolute inset-0 rounded-2xl border border-[var(--brand)]/25 animate-ping opacity-25"
        aria-hidden="true"
      />
      <span
        className="eva-ring-outer absolute h-9 w-9 rounded-full border-2 border-transparent border-t-[var(--brand)] border-r-[var(--brand)]/40"
        aria-hidden="true"
      />
      <span
        className="eva-ring-inner absolute h-5 w-5 rounded-full border-2 border-transparent border-b-[#F87171] border-l-[var(--brand)]/60"
        aria-hidden="true"
      />
      <span className="h-2 w-2 rounded-full bg-[var(--brand)]" aria-hidden="true" />
    </div>
  );
}

function SkeletonBlock({ className = "" }) {
  return <div className={`eva-skeleton ${className}`} aria-hidden="true" />;
}

function SplitSkeleton() {
  return (
    <div className="grid gap-6 md:grid-cols-[1.3fr_1fr]">
      <div className="space-y-5">
        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface)] p-5 shadow-[0_1px_2px_rgba(0,0,0,0.03)]">
          <SkeletonBlock className="h-4 w-36" />
          <div className="mt-4 flex flex-wrap gap-2">
            <SkeletonBlock className="h-8 w-28 rounded-full" />
            <SkeletonBlock className="h-8 w-32 rounded-full" />
            <SkeletonBlock className="h-8 w-24 rounded-full" />
          </div>
          <div className="mt-5 grid gap-3 sm:grid-cols-2">
            <SkeletonBlock className="h-10 w-full" />
            <SkeletonBlock className="h-10 w-full" />
            <SkeletonBlock className="h-10 w-full" />
            <SkeletonBlock className="h-10 w-full" />
          </div>
        </div>
        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface)] p-5 shadow-[0_1px_2px_rgba(0,0,0,0.03)]">
          <SkeletonBlock className="h-4 w-48" />
          <SkeletonBlock className="mt-3 h-3 w-4/5" />
          <SkeletonBlock className="mt-2 h-3 w-3/5" />
          <div className="mt-4 space-y-2.5">
            <SkeletonBlock className="h-12 w-full" />
            <SkeletonBlock className="h-12 w-full" />
          </div>
        </div>
      </div>
      <div className="space-y-5">
        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface)] p-5 shadow-[0_1px_2px_rgba(0,0,0,0.03)]">
          <div className="flex items-center justify-between">
            <SkeletonBlock className="h-4 w-32" />
            <SkeletonBlock className="h-6 w-20 rounded-full" />
          </div>
          <SkeletonBlock className="mt-4 h-14 w-32" />
          <SkeletonBlock className="mt-3 h-2.5 w-full rounded-full" />
          <div className="mt-5 space-y-2.5">
            <SkeletonBlock className="h-9 w-full" />
            <SkeletonBlock className="h-9 w-full" />
            <SkeletonBlock className="h-9 w-full" />
          </div>
        </div>
      </div>
    </div>
  );
}

function TableSkeleton() {
  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-3">
        {[0, 1, 2].map((i) => (
          <div
            key={i}
            className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface)] p-4 shadow-[0_1px_2px_rgba(0,0,0,0.03)]"
          >
            <SkeletonBlock className="h-3 w-24" />
            <SkeletonBlock className="mt-3 h-7 w-20" />
          </div>
        ))}
      </div>
      <div className="overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-[var(--surface)] shadow-[0_1px_2px_rgba(0,0,0,0.03)]">
        <div className="border-b border-[var(--border-subtle)] bg-[var(--page)] px-4 py-3">
          <SkeletonBlock className="h-3.5 w-56" />
        </div>
        <div className="divide-y divide-[var(--border-subtle)] p-4">
          {[0, 1, 2, 3].map((row) => (
            <div key={row} className="flex items-center justify-between gap-4 py-3 first:pt-0 last:pb-0">
              <div className="flex-1 space-y-2">
                <SkeletonBlock className="h-4 w-48" />
                <SkeletonBlock className="h-3 w-32" />
              </div>
              <SkeletonBlock className="h-6 w-20 rounded-full" />
              <SkeletonBlock className="h-8 w-24 rounded-lg" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function CompactSkeleton() {
  return (
    <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface)] p-5 shadow-[0_1px_2px_rgba(0,0,0,0.03)]">
      <div className="space-y-3">
        <SkeletonBlock className="h-4 w-44" />
        <SkeletonBlock className="h-3 w-3/4" />
        <div className="grid gap-3 pt-2 sm:grid-cols-2">
          <SkeletonBlock className="h-10 w-full" />
          <SkeletonBlock className="h-10 w-full" />
        </div>
        <SkeletonBlock className="h-24 w-full" />
      </div>
    </div>
  );
}

export default function PageLoader({
  stepId = null,
  currentStep = null,
  title = "Loading workspace",
  subtitle = "Preparing your numbers, market checks, and saved progress...",
  variant = "split",
  inline = false,
  maxWidth = "max-w-[1120px]",
}) {
  const [slowLoad, setSlowLoad] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => setSlowLoad(true), 4000);
    return () => clearTimeout(timer);
  }, []);

  const body = (
    <div className="animate-fade-in space-y-5" role="status" aria-live="polite" aria-busy="true">
      {stepId && currentStep ? <StepBar id={stepId} current={currentStep} /> : null}

      <div className="overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-[var(--surface)] shadow-[0_1px_2px_rgba(0,0,0,0.03)]">
        <div className="h-1 w-full eva-progress-bar" aria-hidden="true" />
        <div className="flex flex-wrap items-center justify-between gap-4 px-5 py-4">
          <div className="flex items-center gap-3.5">
            <BrandOrbitalSpinner />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-sm font-bold tracking-tight text-[var(--text)]">{title}</p>
                {currentStep ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-[var(--brand-tint)] px-2 py-0.5 text-[11px] font-semibold text-[var(--brand)]">
                    <Sparkles className="h-3 w-3" aria-hidden="true" />
                    Step {currentStep} of 8
                  </span>
                ) : null}
              </div>
              <p className="mt-0.5 text-xs text-[var(--muted)]">{subtitle}</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {slowLoad ? (
              <span className="animate-fade-in rounded-full border border-amber-200 bg-amber-50 px-3 py-1 text-[11px] font-medium text-amber-800">
                Waking analysis server — first load can take a few seconds...
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--page)] px-3 py-1 text-[11px] font-medium text-[var(--muted)]">
                <span className="inline-flex items-center gap-1" aria-hidden="true">
                  <span className="eva-dot-wave h-1.5 w-1.5 rounded-full bg-[var(--brand)]" />
                  <span className="eva-dot-wave h-1.5 w-1.5 rounded-full bg-[var(--brand)]" style={{ animationDelay: "180ms" }} />
                  <span className="eva-dot-wave h-1.5 w-1.5 rounded-full bg-[var(--brand)]" style={{ animationDelay: "360ms" }} />
                </span>
                <span>Loading step</span>
              </span>
            )}
          </div>
        </div>
      </div>

      {variant === "table" ? (
        <TableSkeleton />
      ) : variant === "compact" ? (
        <CompactSkeleton />
      ) : variant === "none" ? null : (
        <SplitSkeleton />
      )}
    </div>
  );

  if (inline) return body;

  return (
    <div className={`mx-auto ${maxWidth} px-4 py-6 sm:px-6 sm:py-8`}>
      {body}
    </div>
  );
}

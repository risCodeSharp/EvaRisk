import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { ArrowLeft, ChevronDown, GitCompareArrows } from "lucide-react";
import { api } from "../lib/api";
import PageLoader from "../components/PageLoader";

const card =
  "rounded-xl border border-[var(--border-subtle)] bg-[var(--surface)] p-5 sm:p-6 shadow-[0_1px_2px_rgba(0,0,0,0.03)]";

const SERIES_META = {
  a: {
    label: "Idea A",
    dotBg: "bg-[#DC2626]",
    barBg: "bg-[#DC2626]",
    textAccent: "text-[#B91C1C]",
    badgeCls: "border border-[#FCA5A5] bg-[#FEE2E2] text-[#991B1B]",
    topAccent: "border-t-2 border-t-[#DC2626]",
    focusRing: "focus-within:border-[#DC2626] focus-within:ring-2 focus-within:ring-[#DC2626]/25",
  },
  b: {
    label: "Idea B",
    dotBg: "bg-[#1D4ED8]",
    barBg: "bg-[#1D4ED8]",
    textAccent: "text-[#1D4ED8]",
    badgeCls: "border border-[#93C5FD] bg-[#DBEAFE] text-[#1E40AF]",
    topAccent: "border-t-2 border-t-[#1D4ED8]",
    focusRing: "focus-within:border-[#1D4ED8] focus-within:ring-2 focus-within:ring-[#1D4ED8]/25",
  },
};

function formatIdeaOption(idea) {
  if (!idea) return "Select an idea";
  const status = idea.success_rate !== null ? `${idea.success_rate}% success` : "In progress";
  return `${idea.title} (${status})`;
}

function IdeaPicker({ seriesKey, value, onChange, ideas }) {
  const meta = SERIES_META[seriesKey];
  const selected = ideas.find((item) => String(item.id) === String(value)) || ideas[0];

  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2">
        <span
          className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold ${meta.badgeCls}`}
        >
          <span className={`inline-block h-2 w-2 rounded-full ${meta.dotBg}`} aria-hidden="true" />
          <span>{meta.label}</span>
        </span>
      </div>

      <div
        className={`relative flex h-10 w-full items-center justify-between gap-2.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3.5 text-sm text-[var(--text)] transition-colors hover:border-[var(--muted)] ${meta.focusRing}`}
      >
        <div className="flex min-w-0 items-center gap-2.5">
          <span className={`inline-block h-2.5 w-2.5 shrink-0 rounded-full ${meta.dotBg}`} aria-hidden="true" />
          <span className="truncate font-medium leading-none text-[var(--text)]">
            {formatIdeaOption(selected)}
          </span>
        </div>
        <ChevronDown className="h-4 w-4 shrink-0 text-[var(--muted)]" aria-hidden="true" />
        <select
          aria-label={meta.label}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
        >
          {ideas.map((item) => (
            <option key={item.id} value={item.id}>
              {formatIdeaOption(item)}
            </option>
          ))}
        </select>
      </div>
    </div>
  );
}

function IdeaSummaryCard({ seriesKey, idea }) {
  const meta = SERIES_META[seriesKey];
  return (
    <div className={`${card} ${meta.topAccent}`}>
      <div className="flex items-center gap-2">
        <span className={`inline-block h-2.5 w-2.5 rounded-full ${meta.dotBg}`} aria-hidden="true" />
        <p className={`text-xs font-semibold uppercase tracking-wide ${meta.textAccent}`}>
          {meta.label}
        </p>
      </div>
      <h2 className="mt-1.5 text-lg font-bold text-[var(--text)]">{idea.title}</h2>
      <p className="mt-1.5 text-sm text-[var(--muted-chip)]">
        Success rate:{" "}
        <span className="font-semibold text-[var(--text)]">
          {idea.success_rate !== null ? `${idea.success_rate}%` : "Not finished"}
        </span>{" "}
        &middot; Potential score:{" "}
        <span className="font-semibold text-[var(--text)]">{idea.potential_score ?? "-"}</span>
      </p>
    </div>
  );
}

export default function Compare() {
  const [params, setParams] = useSearchParams();
  const [ideas, setIdeas] = useState(null);
  const [idA, setIdA] = useState(params.get("a") || "");
  const [idB, setIdB] = useState(params.get("b") || "");
  const [cmp, setCmp] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    api("/api/ideas")
      .then((list) => {
        setIdeas(list);
        if (list.length >= 2) {
          const a = params.get("a") || String(list[0].id);
          const b = params.get("b") || String(list[1].id);
          setIdA(a);
          setIdB(b);
        }
      })
      .catch((e) => setError(e.message));
  }, []); // eslint-disable-line

  useEffect(() => {
    if (!idA || !idB) return;
    api(`/api/compare?a=${idA}&b=${idB}`)
      .then((res) => {
        setError("");
        setCmp(res);
      })
      .catch((e) => setError(e.message));
  }, [idA, idB]);

  const pickA = (v) => {
    setIdA(v);
    if (idB) setParams({ a: v, b: idB });
  };
  const pickB = (v) => {
    setIdB(v);
    if (idA) setParams({ a: idA, b: v });
  };

  if (error && !ideas) return <p className="p-6 text-sm text-[var(--danger)]">{error}</p>;
  if (!ideas) {
    return (
      <PageLoader
        variant="table"
        title="Loading comparison workspace"
        subtitle="Fetching your validated ideas for side-by-side scoring comparison..."
      />
    );
  }

  return (
    <div className="mx-auto max-w-[1120px] space-y-6 px-4 py-6 sm:px-6 sm:py-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[var(--text)] sm:text-3xl">Compare two ideas</h1>
          <p className="mt-1 text-sm text-[var(--muted-chip)]">Side-by-side comparison across six areas.</p>
        </div>
        <Link
          to="/ideas"
          className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-4 text-sm font-medium text-[var(--text)] transition-colors hover:border-[var(--muted)] hover:bg-[var(--page)]"
        >
          <ArrowLeft className="h-4 w-4 text-[var(--muted)]" aria-hidden="true" />
          <span>Back to ideas</span>
        </Link>
      </div>

      {ideas.length < 2 ? (
        <div className={card}>
          <p className="text-sm text-[var(--muted-chip)]">
            You need at least two ideas to compare. Create another idea on the{" "}
            <Link to="/ideas" className="font-semibold text-[var(--brand)] underline">Dashboard</Link>.
          </p>
        </div>
      ) : (
        <>
          <div className={`${card} grid gap-5 sm:grid-cols-2`}>
            <IdeaPicker seriesKey="a" value={idA} onChange={pickA} ideas={ideas} />
            <IdeaPicker seriesKey="b" value={idB} onChange={pickB} ideas={ideas} />
          </div>

          {error && <p className="text-sm font-medium text-[var(--danger)]">{error}</p>}

          {cmp && (
            <>
              <div className="grid gap-5 sm:grid-cols-2">
                <IdeaSummaryCard seriesKey="a" idea={cmp.idea_a} />
                <IdeaSummaryCard seriesKey="b" idea={cmp.idea_b} />
              </div>

              <div className="flex items-center gap-3 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4 text-sm font-medium text-[var(--text)] shadow-[0_1px_2px_rgba(0,0,0,0.03)]">
                <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#F3F4F6] text-[var(--text)]">
                  <GitCompareArrows className="h-4 w-4" aria-hidden="true" />
                </span>
                <span>{cmp.gap_sentence}</span>
              </div>

              <div className={`${card} space-y-5`}>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h2 className="text-base font-semibold text-[var(--text)]">Six area scores side by side</h2>
                  <div className="flex flex-wrap items-center gap-4 text-xs text-[var(--text)]">
                    <span className="flex items-center gap-1.5 font-semibold">
                      <span className={`inline-block h-2.5 w-2.5 rounded-full ${SERIES_META.a.dotBg}`} aria-hidden="true" />
                      <span>{cmp.idea_a.title}</span>
                    </span>
                    <span className="flex items-center gap-1.5 font-semibold">
                      <span className={`inline-block h-2.5 w-2.5 rounded-full ${SERIES_META.b.dotBg}`} aria-hidden="true" />
                      <span>{cmp.idea_b.title}</span>
                    </span>
                  </div>
                </div>

                <div className="space-y-4">
                  {cmp.areas.map((ar) => (
                    <div key={ar.key} className="space-y-2">
                      <div className="flex items-center justify-between gap-2 text-sm">
                        <span className="font-medium text-[var(--text)]">{ar.label}</span>
                        <span className="text-xs font-semibold">
                          <span className={SERIES_META.a.textAccent}>{Math.round(ar.score_a)}</span>
                          <span className="mx-1.5 font-normal text-[var(--muted)]">vs</span>
                          <span className={SERIES_META.b.textAccent}>{Math.round(ar.score_b)}</span>
                        </span>
                      </div>
                      <div className="space-y-1.5">
                        <div className="h-2.5 overflow-hidden rounded-full bg-[var(--track)]">
                          <div
                            className={`h-full rounded-full ${SERIES_META.a.barBg}`}
                            style={{ width: `${Math.min(100, Math.max(0, ar.score_a))}%` }}
                          />
                        </div>
                        <div className="h-2.5 overflow-hidden rounded-full bg-[var(--track)]">
                          <div
                            className={`h-full rounded-full ${SERIES_META.b.barBg}`}
                            style={{ width: `${Math.min(100, Math.max(0, ar.score_b))}%` }}
                          />
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </>
          )}
        </>
      )}
    </div>
  );
}

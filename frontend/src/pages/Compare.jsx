import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { ArrowLeft, GitCompareArrows } from "lucide-react";
import { api } from "../lib/api";

const card = "rounded-xl border border-[#E5E5E5] bg-white p-5 sm:p-6 shadow-[0_1px_2px_rgba(0,0,0,0.03)]";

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

  if (error && !ideas) return <p className="p-6 text-sm text-[#DC2626]">{error}</p>;
  if (!ideas) return <p className="p-6 text-sm text-[#737373]">Loading...</p>;

  return (
    <div className="mx-auto max-w-[1120px] space-y-6 px-4 py-6 sm:px-6 sm:py-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#171717] sm:text-3xl">Compare two ideas</h1>
          <p className="mt-1 text-sm text-[#737373]">Side-by-side comparison across six areas.</p>
        </div>
        <Link to="/ideas" className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-[#E5E5E5] bg-white px-4 text-sm font-medium text-[#171717] transition-colors hover:bg-[#FAFAFA]">
          <ArrowLeft className="h-4 w-4 text-[#737373]" />
          <span>Back to ideas</span>
        </Link>
      </div>

      {ideas.length < 2 ? (
        <div className={card}>
          <p className="text-sm text-[#737373]">
            You need at least two ideas to compare. Create another idea on the{" "}
            <Link to="/ideas" className="font-semibold text-[#DC2626] underline">Dashboard</Link>.
          </p>
        </div>
      ) : (
        <>
          <div className={`${card} grid gap-4 sm:grid-cols-2`}>
            <label className="text-sm font-medium text-[#171717]">
              Idea A (Red)
              <select
                className="mt-1.5 h-10 w-full rounded-lg border border-[#D4D4D4] bg-white px-3 text-sm text-[#171717] focus:border-[#DC2626]"
                value={idA}
                onChange={(e) => pickA(e.target.value)}
              >
                {ideas.map((i) => (
                  <option key={i.id} value={i.id}>
                    {i.title} {i.success_rate !== null ? `(${i.success_rate}% success)` : "(In progress)"}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-sm font-medium text-[#171717]">
              Idea B (Amber)
              <select
                className="mt-1.5 h-10 w-full rounded-lg border border-[#D4D4D4] bg-white px-3 text-sm text-[#171717] focus:border-[#DC2626]"
                value={idB}
                onChange={(e) => pickB(e.target.value)}
              >
                {ideas.map((i) => (
                  <option key={i.id} value={i.id}>
                    {i.title} {i.success_rate !== null ? `(${i.success_rate}% success)` : "(In progress)"}
                  </option>
                ))}
              </select>
            </label>
          </div>

          {error && <p className="text-sm font-medium text-[#DC2626]">{error}</p>}

          {cmp && (
            <>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className={card}>
                  <p className="text-xs font-semibold uppercase tracking-wide text-[#DC2626]">Idea A</p>
                  <h2 className="mt-1 text-lg font-bold text-[#171717]">{cmp.idea_a.title}</h2>
                  <p className="mt-1.5 text-sm text-[#737373]">
                    Success rate:{" "}
                    <span className="font-semibold text-[#171717]">
                      {cmp.idea_a.success_rate !== null ? `${cmp.idea_a.success_rate}%` : "Not finished"}
                    </span>{" "}
                    · Potential score:{" "}
                    <span className="font-semibold text-[#171717]">{cmp.idea_a.potential_score ?? "-"}</span>
                  </p>
                </div>
                <div className={card}>
                  <p className="text-xs font-semibold uppercase tracking-wide text-[#D97706]">Idea B</p>
                  <h2 className="mt-1 text-lg font-bold text-[#171717]">{cmp.idea_b.title}</h2>
                  <p className="mt-1.5 text-sm text-[#737373]">
                    Success rate:{" "}
                    <span className="font-semibold text-[#171717]">
                      {cmp.idea_b.success_rate !== null ? `${cmp.idea_b.success_rate}%` : "Not finished"}
                    </span>{" "}
                    · Potential score:{" "}
                    <span className="font-semibold text-[#171717]">{cmp.idea_b.potential_score ?? "-"}</span>
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2.5 rounded-xl border border-[#FECACA] bg-[#FEE2E2]/60 p-4 text-sm font-medium text-[#991B1B]">
                <GitCompareArrows className="h-4 w-4 shrink-0 text-[#DC2626]" />
                <span>{cmp.gap_sentence}</span>
              </div>

              <div className={`${card} space-y-4`}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-base font-semibold text-[#171717]">Six area scores side by side</h2>
                  <div className="flex items-center gap-4 text-xs text-[#525252]">
                    <span className="flex items-center gap-1.5 font-medium">
                      <span className="inline-block h-2.5 w-2.5 rounded-full bg-[#DC2626]" /> {cmp.idea_a.title}
                    </span>
                    <span className="flex items-center gap-1.5 font-medium">
                      <span className="inline-block h-2.5 w-2.5 rounded-full bg-[#D97706]" /> {cmp.idea_b.title}
                    </span>
                  </div>
                </div>

                <div className="space-y-4">
                  {cmp.areas.map((ar) => (
                    <div key={ar.key} className="space-y-1.5">
                      <div className="flex justify-between text-sm">
                        <span className="font-medium text-[#171717]">{ar.label}</span>
                        <span className="text-xs font-medium text-[#737373]">
                          {Math.round(ar.score_a)} vs {Math.round(ar.score_b)}
                        </span>
                      </div>
                      <div className="space-y-1.5">
                        <div className="h-2 rounded-full bg-[#E5E5E5]">
                          <div
                            className="h-2 rounded-full bg-[#DC2626]"
                            style={{ width: `${Math.min(100, Math.max(0, ar.score_a))}%` }}
                          />
                        </div>
                        <div className="h-2 rounded-full bg-[#E5E5E5]">
                          <div
                            className="h-2 rounded-full bg-[#D97706]"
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

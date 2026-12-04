import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { api } from "../lib/api";

const card = "rounded-xl border border-[#E3E1D8] bg-white p-4";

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

  if (error && !ideas) return <p className="p-6 text-[#C0463A]">{error}</p>;
  if (!ideas) return <p className="p-6">Loading...</p>;

  return (
    <div className="mx-auto max-w-[1120px] p-6 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">Compare two ideas</h1>
          <p className="text-sm text-[#5F625B]">Side-by-side comparison across six areas.</p>
        </div>
        <Link to="/ideas" className="rounded-lg border border-[#CFCDC2] bg-white px-3 py-1.5 text-sm">
          Back to ideas
        </Link>
      </div>

      {ideas.length < 2 ? (
        <div className={card}>
          <p className="text-sm text-[#5F625B]">
            You need at least two ideas to compare. Create another idea on the{" "}
            <Link to="/ideas" className="text-[#2F6F5E] underline">Dashboard</Link>.
          </p>
        </div>
      ) : (
        <>
          <div className={`${card} grid gap-4 sm:grid-cols-2`}>
            <label className="text-sm font-medium">
              Idea A (Green)
              <select
                className="mt-1 w-full rounded-lg border border-[#CFCDC2] bg-white p-2 text-sm"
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
            <label className="text-sm font-medium">
              Idea B (Amber)
              <select
                className="mt-1 w-full rounded-lg border border-[#CFCDC2] bg-white p-2 text-sm"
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

          {error && <p className="text-sm text-[#C0463A]">{error}</p>}

          {cmp && (
            <>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className={card}>
                  <p className="text-xs font-medium text-[#2F6F5E]">Idea A</p>
                  <h2 className="text-lg font-semibold">{cmp.idea_a.title}</h2>
                  <p className="mt-1 text-sm text-[#5F625B]">
                    Success rate:{" "}
                    <span className="font-semibold text-[#1B1D1A]">
                      {cmp.idea_a.success_rate !== null ? `${cmp.idea_a.success_rate}%` : "Not finished"}
                    </span>{" "}
                    · Potential score:{" "}
                    <span className="font-semibold text-[#1B1D1A]">{cmp.idea_a.potential_score ?? "-"}</span>
                  </p>
                </div>
                <div className={card}>
                  <p className="text-xs font-medium text-[#B7791F]">Idea B</p>
                  <h2 className="text-lg font-semibold">{cmp.idea_b.title}</h2>
                  <p className="mt-1 text-sm text-[#5F625B]">
                    Success rate:{" "}
                    <span className="font-semibold text-[#1B1D1A]">
                      {cmp.idea_b.success_rate !== null ? `${cmp.idea_b.success_rate}%` : "Not finished"}
                    </span>{" "}
                    · Potential score:{" "}
                    <span className="font-semibold text-[#1B1D1A]">{cmp.idea_b.potential_score ?? "-"}</span>
                  </p>
                </div>
              </div>

              <div className="rounded-xl border border-[#2F6F5E] bg-[#E6F0EC] p-4 text-sm text-[#1B1D1A]">
                {cmp.gap_sentence}
              </div>

              <div className={`${card} space-y-4`}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="font-semibold">Six area scores side by side</h2>
                  <div className="flex items-center gap-4 text-xs">
                    <span className="flex items-center gap-1.5">
                      <span className="inline-block h-2.5 w-2.5 rounded bg-[#2F6F5E]" /> {cmp.idea_a.title}
                    </span>
                    <span className="flex items-center gap-1.5">
                      <span className="inline-block h-2.5 w-2.5 rounded bg-[#D9772B]" /> {cmp.idea_b.title}
                    </span>
                  </div>
                </div>

                <div className="space-y-4">
                  {cmp.areas.map((ar) => (
                    <div key={ar.key} className="space-y-1.5">
                      <div className="flex justify-between text-sm">
                        <span className="font-medium">{ar.label}</span>
                        <span className="text-xs text-[#5F625B]">
                          {Math.round(ar.score_a)} vs {Math.round(ar.score_b)}
                        </span>
                      </div>
                      <div className="space-y-1">
                        <div className="h-2 rounded bg-[#E3E1D8]">
                          <div
                            className="h-2 rounded bg-[#2F6F5E]"
                            style={{ width: `${Math.min(100, Math.max(0, ar.score_a))}%` }}
                          />
                        </div>
                        <div className="h-2 rounded bg-[#E3E1D8]">
                          <div
                            className="h-2 rounded bg-[#D9772B]"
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

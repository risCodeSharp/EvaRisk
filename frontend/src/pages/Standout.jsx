import { useEffect, useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import StepBar from "../components/StepBar";
import { api } from "../lib/api";
import { GOALS, STANDOUT_RULES, evaluateStandout, formatInr } from "../lib/standout";

const card = "rounded-xl border border-[#E3E1D8] bg-white p-4";
const box = "mt-1 w-full rounded-lg border border-[#CFCDC2] bg-white p-2 text-sm";
const EFFORT_LABEL = { 1: "Low effort", 2: "Medium effort", 3: "High effort" };
const STAND_STYLE = {
  win: { label: "Win", cls: "bg-[#E6F0EC] text-[#2F6F5E]" },
  equal: { label: "Equal", cls: "bg-[#F7ECD9] text-[#B7791F]" },
  loss: { label: "Lose", cls: "bg-[#F4E2DF] text-[#C0463A]" },
  not_filled: { label: "Not filled", cls: "bg-[#F6F5F0] text-[#5F625B]" },
};

function defaultItemsFromLibrary(library, provenHarvest = false) {
  const wanted = ["Harvest-to-door promise", "Apartment society partnerships"];
  return wanted
    .map((t) => library.find((item) => item.title === t))
    .filter(Boolean)
    .map((lib) => ({
      key: `lib-${lib.id}`,
      library_idea_id: lib.id,
      title: lib.title,
      goal: lib.goal,
      one_time_cost: lib.one_time_cost,
      monthly_cost: lib.monthly_cost,
      points: lib.points,
      needs_proof: lib.needs_proof,
      hard_to_copy: lib.hard_to_copy,
      proven: lib.needs_proof ? provenHarvest : false,
      is_custom: false,
    }));
}

export default function Standout() {
  const { id } = useParams();
  const nav = useNavigate();

  const [title, setTitle] = useState("");
  const [library, setLibrary] = useState(null);
  const [currentScore, setCurrentScore] = useState(76);
  const [stand, setStand] = useState({});
  const [planItems, setPlanItems] = useState([]);
  const [oneTimeBudget, setOneTimeBudget] = useState(String(STANDOUT_RULES.defaultOneTimeBudget));
  const [monthlyBudget, setMonthlyBudget] = useState(String(STANDOUT_RULES.defaultMonthlyBudget));

  const [goalFilter, setGoalFilter] = useState("All");
  const [lowEffortOnly, setLowEffortOnly] = useState(false);

  const [customName, setCustomName] = useState("");
  const [customCost, setCustomCost] = useState("0");

  const [error, setError] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    (async () => {
      try {
        const [idea, suggestions, result] = await Promise.all([
          api(`/api/ideas/${id}`),
          api(`/api/ideas/${id}/standout/suggestions`),
          api(`/api/ideas/${id}/standout/result`),
        ]);
        setTitle(idea.title);
        setLibrary(suggestions);
        setCurrentScore(result.current_score);
        setStand(result.where_you_stand || {});
        setOneTimeBudget(
          result.one_time_budget !== null && result.one_time_budget !== undefined
            ? String(result.one_time_budget)
            : String(STANDOUT_RULES.defaultOneTimeBudget),
        );
        setMonthlyBudget(
          result.monthly_budget !== null && result.monthly_budget !== undefined
            ? String(result.monthly_budget)
            : String(STANDOUT_RULES.defaultMonthlyBudget),
        );

        if (result.has_saved_plan) {
          setPlanItems(
            result.items.map((it, idx) => ({
              key: it.is_custom ? `custom-${it.id}-${idx}` : `lib-${it.library_idea_id}`,
              library_idea_id: it.library_idea_id,
              title: it.title,
              goal: it.goal,
              one_time_cost: it.one_time_cost,
              monthly_cost: it.monthly_cost,
              points: it.points,
              needs_proof: it.needs_proof,
              hard_to_copy: it.hard_to_copy,
              proven: it.proven,
              is_custom: it.is_custom,
            })),
          );
        } else {
          // Prototype pre-selects Harvest-to-door promise and Apartment society partnerships (section 19.4)
          setPlanItems(defaultItemsFromLibrary(suggestions, false));
        }
      } catch (e) {
        setError(e.message);
      }
    })();
  }, [id]);

  const evalRes = useMemo(
    () =>
      evaluateStandout(
        planItems,
        currentScore,
        oneTimeBudget === "" ? null : Number(oneTimeBudget),
        monthlyBudget === "" ? null : Number(monthlyBudget),
      ),
    [planItems, currentScore, oneTimeBudget, monthlyBudget],
  );

  const visibleLibrary = useMemo(() => {
    if (!library) return [];
    return library.filter((item) => {
      if (goalFilter !== "All" && item.goal !== goalFilter) return false;
      if (lowEffortOnly && item.effort !== 1) return false;
      return true;
    });
  }, [library, goalFilter, lowEffortOnly]);

  const chosenLibIds = useMemo(
    () => new Set(planItems.filter((p) => !p.is_custom).map((p) => p.library_idea_id)),
    [planItems],
  );

  const addLibraryIdea = (lib) => {
    if (chosenLibIds.has(lib.id)) return;
    setMsg("");
    setPlanItems((prev) => [
      ...prev,
      {
        key: `lib-${lib.id}`,
        library_idea_id: lib.id,
        title: lib.title,
        goal: lib.goal,
        one_time_cost: lib.one_time_cost,
        monthly_cost: lib.monthly_cost,
        points: lib.points,
        needs_proof: lib.needs_proof,
        hard_to_copy: lib.hard_to_copy,
        proven: false,
        is_custom: false,
      },
    ]);
  };

  const removeItem = (key) => {
    setMsg("");
    setPlanItems((prev) => prev.filter((it) => it.key !== key));
  };

  const toggleProven = (key) => {
    setMsg("");
    setPlanItems((prev) =>
      prev.map((it) => (it.key === key ? { ...it, proven: !it.proven } : it)),
    );
  };

  const addCustomIdea = (e) => {
    e.preventDefault();
    const name = customName.trim();
    if (!name) return;
    const cost = Math.max(0, Number(customCost) || 0);
    setMsg("");
    setPlanItems((prev) => [
      ...prev,
      {
        key: `custom-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        library_idea_id: null,
        title: name,
        goal: null,
        one_time_cost: cost,
        monthly_cost: 0,
        points: 0,
        needs_proof: false,
        hard_to_copy: false,
        proven: false,
        is_custom: true,
      },
    ]);
    setCustomName("");
    setCustomCost("0");
  };

  const applyScenario = (name) => {
    setMsg("");
    setError("");
    if (name === "Default plan") {
      setPlanItems(defaultItemsFromLibrary(library || [], false));
      setOneTimeBudget(String(STANDOUT_RULES.defaultOneTimeBudget));
      setMonthlyBudget(String(STANDOUT_RULES.defaultMonthlyBudget));
    } else if (name === "Promise proven") {
      setPlanItems(defaultItemsFromLibrary(library || [], true));
      setOneTimeBudget(String(STANDOUT_RULES.defaultOneTimeBudget));
      setMonthlyBudget(String(STANDOUT_RULES.defaultMonthlyBudget));
    } else {
      setPlanItems([]);
    }
  };

  const save = async () => {
    setError("");
    setMsg("");
    setBusy(true);
    try {
      const payload = {
        one_time_budget: oneTimeBudget === "" ? null : Math.max(0, Number(oneTimeBudget) || 0),
        monthly_budget: monthlyBudget === "" ? null : Math.max(0, Number(monthlyBudget) || 0),
        library_items: planItems
          .filter((it) => !it.is_custom)
          .map((it) => ({ library_idea_id: it.library_idea_id, proven: Boolean(it.proven) })),
        custom_items: planItems
          .filter((it) => it.is_custom)
          .map((it) => ({ name: it.title, one_time_cost: Number(it.one_time_cost) || 0 })),
      };
      const out = await api(`/api/ideas/${id}/standout/plan`, {
        method: "PUT",
        body: payload,
      });
      setMsg(`Saved. Projected score ${out.new_score}, uniqueness ${out.uniqueness}.`);
      return true;
    } catch (e) {
      setError(e.message);
      return false;
    } finally {
      setBusy(false);
    }
  };

  const next = async () => {
    if (await save()) nav(`/ideas/${id}/pricing`);
  };

  if (error && !library) return <p className="p-6 text-[#C0463A]">{error}</p>;
  if (!library) return <p className="p-6">Loading...</p>;

  return (
    <div className="mx-auto max-w-[1120px] p-6">
      {/* Section 19.1: Step 3b keeps Competitors (step 3) highlighted */}
      <StepBar id={id} current={3} />
      <p className="text-sm text-[#5F625B]">{title} · Step 3b</p>
      <h1 className="mb-4 text-2xl font-semibold">How will you stand out?</h1>

      <div className="grid gap-6 md:grid-cols-[1.3fr_1fr]">
        {/* Left column: Where you stand + Idea library */}
        <div className="space-y-4">
          <div className={card}>
            <h2 className="mb-2 font-semibold">Where you stand (from Step 3)</h2>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 text-sm">
              {[
                ["Quality", stand.quality],
                ["Convenience", stand.convenience],
                ["Price", stand.price],
                ["Local sourcing", stand.local],
              ].map(([label, status]) => {
                const st = STAND_STYLE[status] || STAND_STYLE.not_filled;
                return (
                  <div key={label} className="rounded-lg border border-[#E3E1D8] p-2">
                    <p className="text-xs text-[#5F625B]">{label}</p>
                    <span className={`mt-1 inline-block rounded-full px-2 py-0.5 text-xs font-medium ${st.cls}`}>
                      {st.label}
                    </span>
                  </div>
                );
              })}
            </div>
            <p className="mt-2 text-xs text-[#5F625B]">
              Ideas that address where you lose or tie appear first. Hard-to-copy ideas help protect your lead.
            </p>
          </div>

          <div className={card}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap gap-2">
                {GOALS.map((g) => (
                  <button
                    key={g}
                    type="button"
                    onClick={() => setGoalFilter(g)}
                    className={`rounded-[20px] border px-3 py-1 text-sm ${
                      goalFilter === g
                        ? "border-[#2F6F5E] bg-[#2F6F5E] text-white"
                        : "border-[#CFCDC2] bg-white"
                    }`}
                  >
                    {g}
                  </button>
                ))}
              </div>
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={lowEffortOnly}
                  onChange={(e) => setLowEffortOnly(e.target.checked)}
                />
                <span>Low effort only</span>
              </label>
            </div>
          </div>

          <div className="space-y-3">
            {visibleLibrary.length === 0 && (
              <p className={`${card} text-sm text-[#5F625B]`}>
                No library ideas match this filter. Try switching to All or turning off Low effort only.
              </p>
            )}
            {visibleLibrary.map((lib) => {
              const added = chosenLibIds.has(lib.id);
              return (
                <div key={lib.id} className={card}>
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="font-semibold">{lib.title}</h3>
                        <span className="rounded-full bg-[#E4EBF4] px-2 py-0.5 text-xs text-[#1B1D1A]">
                          {lib.goal}
                        </span>
                        <span className="rounded-full bg-[#F6F5F0] px-2 py-0.5 text-xs text-[#5F625B]">
                          {EFFORT_LABEL[lib.effort] || `Effort ${lib.effort}`}
                        </span>
                        <span
                          className={`rounded-full px-2 py-0.5 text-xs ${
                            lib.hard_to_copy
                              ? "bg-[#E6F0EC] text-[#2F6F5E]"
                              : "bg-[#F7ECD9] text-[#B7791F]"
                          }`}
                        >
                          {lib.hard_to_copy ? "Hard to copy" : "Easy to copy"}
                        </span>
                        {lib.matches_weak_point && (
                          <span className="rounded-full bg-[#F4E2DF] px-2 py-0.5 text-xs text-[#C0463A]">
                            Helps weak spot
                          </span>
                        )}
                      </div>
                      <p className="mt-1.5 text-sm">{lib.what_to_do}</p>
                      <p className="mt-1 text-xs text-[#5F625B]">Why it helps: {lib.why_text}</p>
                    </div>
                    <button
                      type="button"
                      disabled={added}
                      onClick={() => addLibraryIdea(lib)}
                      className={`shrink-0 rounded-lg px-3 py-1.5 text-sm font-medium ${
                        added
                          ? "bg-[#E6F0EC] text-[#2F6F5E]"
                          : "bg-[#2F6F5E] text-white"
                      }`}
                    >
                      {added ? "Added" : "Add to plan"}
                    </button>
                  </div>
                  <div className="mt-3 flex flex-wrap gap-4 border-t border-[#E3E1D8] pt-2 text-xs text-[#5F625B]">
                    <span>One-time: ₹{formatInr(lib.one_time_cost)}</span>
                    <span>Monthly: ₹{formatInr(lib.monthly_cost)}</span>
                    <span>Estimated +{lib.points} pts{lib.needs_proof ? " (needs proof)" : ""}</span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Right column: Plan panel */}
        <div className="space-y-4">
          <div className={card}>
            <p className="mb-2 text-sm font-medium">Try a scenario</p>
            <div className="flex flex-wrap gap-2">
              {["Default plan", "Promise proven", "Clear all"].map((name) => (
                <button
                  key={name}
                  type="button"
                  onClick={() => applyScenario(name)}
                  className="rounded-lg border border-[#CFCDC2] px-3 py-1.5 text-sm"
                >
                  {name}
                </button>
              ))}
            </div>
          </div>

          <div className={card}>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <p className="text-xs text-[#5F625B]">Projected potential score</p>
                <p className="text-4xl font-semibold text-[#2F6F5E]" aria-label="Projected score">
                  {evalRes.newScore}
                </p>
                <p className="text-xs text-[#5F625B]">
                  From {evalRes.currentScore} (+{evalRes.pointsCounted} of 15 pts counted)
                </p>
              </div>
              <div>
                <p className="text-xs text-[#5F625B]">Uniqueness score</p>
                <p className="text-4xl font-semibold text-[#1B1D1A]" aria-label="Uniqueness score">
                  {evalRes.uniqueness}
                </p>
                <p className="text-xs text-[#5F625B]">Out of 95</p>
              </div>
            </div>

            <div className="mt-4 grid grid-cols-2 gap-3 border-t border-[#E3E1D8] pt-3 text-sm">
              <div>
                <span className="text-xs text-[#5F625B]">One-time cost</span>
                <p className="font-semibold">₹{formatInr(evalRes.oneTimeCost)}</p>
              </div>
              <div>
                <span className="text-xs text-[#5F625B]">Monthly cost</span>
                <p className="font-semibold">₹{formatInr(evalRes.monthlyCost)}</p>
              </div>
            </div>

            <p className="mt-3 rounded-lg bg-[#F6F5F0] p-2 text-xs text-[#5F625B]">
              Estimates only — projected score and uniqueness are estimates from your chosen ideas, not guaranteed results. Chosen costs flow into Step 4.
            </p>
          </div>

          <div className={`${card} space-y-3`}>
            <h2 className="font-semibold">Your improvement budgets</h2>
            <div className="grid grid-cols-2 gap-3">
              <label className="text-xs">One-time budget (₹)
                <input
                  type="number"
                  min="0"
                  className={box}
                  value={oneTimeBudget}
                  onChange={(e) => setOneTimeBudget(e.target.value)}
                />
              </label>
              <label className="text-xs">Monthly budget (₹)
                <input
                  type="number"
                  min="0"
                  className={box}
                  value={monthlyBudget}
                  onChange={(e) => setMonthlyBudget(e.target.value)}
                />
              </label>
            </div>
          </div>

          <div className={`${card} space-y-3`}>
            <h2 className="font-semibold">Chosen plan ({planItems.length})</h2>
            {planItems.length === 0 ? (
              <p className="text-sm text-[#5F625B]">No ideas in your plan yet.</p>
            ) : (
              <ul className="space-y-2">
                {planItems.map((it) => (
                  <li key={it.key} className="rounded-lg border border-[#E3E1D8] p-2.5 text-sm">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-medium">
                          {it.title}{" "}
                          {it.is_custom && (
                            <span className="rounded bg-[#F6F5F0] px-1.5 py-0.5 text-xs text-[#5F625B]">
                              Own idea · not scored
                            </span>
                          )}
                        </p>
                        <p className="text-xs text-[#5F625B]">
                          One-time ₹{formatInr(it.one_time_cost)} · Monthly ₹{formatInr(it.monthly_cost)}
                          {!it.is_custom && ` · ${it.points} pts`}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => removeItem(it.key)}
                        className="text-xs text-[#C0463A] underline"
                      >
                        Remove
                      </button>
                    </div>
                    {it.needs_proof && (
                      <label className="mt-2 flex items-center gap-2 text-xs">
                        <input
                          type="checkbox"
                          checked={Boolean(it.proven)}
                          onChange={() => toggleProven(it.key)}
                        />
                        <span>I can prove this</span>
                      </label>
                    )}
                  </li>
                ))}
              </ul>
            )}

            <form onSubmit={addCustomIdea} className="border-t border-[#E3E1D8] pt-3 space-y-2">
              <p className="text-xs font-medium text-[#5F625B]">Add your own idea (not scored)</p>
              <div className="grid grid-cols-[1.4fr_1fr] gap-2">
                <input
                  type="text"
                  placeholder="Idea name"
                  className="rounded-lg border border-[#CFCDC2] p-2 text-sm"
                  value={customName}
                  onChange={(e) => setCustomName(e.target.value)}
                />
                <input
                  type="number"
                  min="0"
                  placeholder="One-time ₹"
                  aria-label="Own idea one-time cost"
                  className="rounded-lg border border-[#CFCDC2] p-2 text-sm"
                  value={customCost}
                  onChange={(e) => setCustomCost(e.target.value)}
                />
              </div>
              <button
                type="submit"
                disabled={!customName.trim()}
                className="rounded-lg border border-[#2F6F5E] px-3 py-1.5 text-xs font-medium text-[#2F6F5E] disabled:opacity-50"
              >
                Add own idea
              </button>
            </form>
          </div>

          <div className={card}>
            <h2 className="mb-2 font-semibold">Reality check</h2>
            {evalRes.warnings.length === 0 ? (
              <p className="text-sm text-[#2F6F5E]">No warnings triggered.</p>
            ) : (
              <ul className="space-y-2 text-sm">
                {evalRes.warnings.map((w) => (
                  <li key={w.code} className="rounded-lg bg-[#F4E2DF] p-2.5 text-[#C0463A]">
                    {w.message}
                  </li>
                ))}
              </ul>
            )}
          </div>

          {error && <p className="text-sm text-[#C0463A]">{error}</p>}
          {msg && <p className="text-sm text-[#2F6F5E]">{msg}</p>}

          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              onClick={save}
              disabled={busy}
              className="rounded-lg border border-[#2F6F5E] px-4 py-2 font-medium text-[#2F6F5E]"
            >
              {busy ? "Saving..." : "Save"}
            </button>
            <button
              type="button"
              onClick={next}
              disabled={busy}
              className="rounded-lg bg-[#2F6F5E] px-4 py-2 font-medium text-white"
            >
              Next: improve and price
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

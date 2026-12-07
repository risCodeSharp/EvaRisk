import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  AlertTriangle,
  ArrowRight,
  Brain,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Layers,
  Pencil,
  Plus,
  Save,
  Sparkles,
  Star,
} from "lucide-react";
import StepBar from "../components/StepBar";
import StepError from "../components/StepError";
import PageLoader from "../components/PageLoader";
import { notifyStepProgress } from "../lib/stepAccess";
import ConfirmRemoveButton from "../components/ConfirmRemoveButton";
import { api } from "../lib/api";
import { resolveCriteria } from "../lib/compare";
import {
  GOALS,
  STANDOUT_RULES,
  evaluateStandout,
  formatInr,
  getUniqueFeaturesFor,
} from "../lib/standout";
import {
  ALERT_DANGER,
  BTN_PRIMARY,
  BTN_PRIMARY_SM,
  BTN_SECONDARY,
  BTN_SECONDARY_SM,
  BTN_SECONDARY_XS,
  CARD_SELECTED,
  CARD_UNSELECTED,
  CHIP_SELECTED,
  CHIP_UNSELECTED,
  SCENARIO_BTN_SELECTED,
} from "../lib/semanticTokens";

const card = "rounded-xl border border-[var(--border-subtle)] bg-[var(--surface)] p-5 sm:p-6 shadow-[0_1px_2px_rgba(0,0,0,0.03)]";
const box = "mt-1.5 h-10 w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 text-sm text-[var(--text)] placeholder:text-[var(--muted)] transition-colors focus:border-[var(--brand)]";
const EFFORT_LABEL = { 1: "Low effort", 2: "Medium effort", 3: "High effort" };
const STAND_STYLE = {
  win: { label: "Win", cls: "bg-[var(--success-bg)] text-[var(--success)]" },
  equal: { label: "Equal", cls: "bg-[var(--warning-bg)] text-[var(--warning)]" },
  loss: { label: "Lose", cls: "bg-[var(--danger-bg)] text-[var(--danger)]" },
  not_filled: { label: "Not filled", cls: "bg-[var(--page)] text-[var(--muted)]" },
};

function defaultItemsFromLibrary(library, provenHarvest = false) {
  const list = Array.isArray(library) ? library : [];
  const wanted = ["Harvest-to-door promise", "Apartment society partnerships"];
  let picked = wanted
    .map((t) => list.find((item) => item.title === t))
    .filter(Boolean);
  if (picked.length === 0 && list.length > 0) {
    picked = [...list]
      .sort(
        (a, b) =>
          Number(Boolean(b.matches_weak_point)) - Number(Boolean(a.matches_weak_point)) ||
          (provenHarvest ? Number(Boolean(b.needs_proof)) - Number(Boolean(a.needs_proof)) : 0),
      )
      .slice(0, 2);
  }
  return picked.map((lib) => ({
    key: `lib-${lib.id}`,
    library_idea_id: lib.id,
    title: lib.title,
    goal: lib.goal,
    what_to_do: lib.what_to_do,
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
  const [businessType, setBusinessType] = useState("");
  const [ideaText, setIdeaText] = useState("");
  const [whoFor, setWhoFor] = useState("");
  const [problem, setProblem] = useState("");
  const [competitors, setCompetitors] = useState([]);
  const [library, setLibrary] = useState(null);
  const [showLibrary, setShowLibrary] = useState(false);
  const [currentScore, setCurrentScore] = useState(76);
  const [stand, setStand] = useState({});
  const [planItems, setPlanItems] = useState([]);
  const [selectedScenario, setSelectedScenario] = useState("");
  const [oneTimeBudget, setOneTimeBudget] = useState(String(STANDOUT_RULES.defaultOneTimeBudget));
  const [monthlyBudget, setMonthlyBudget] = useState(String(STANDOUT_RULES.defaultMonthlyBudget));

  const [goalFilter, setGoalFilter] = useState("All");
  const [lowEffortOnly, setLowEffortOnly] = useState(false);

  const [customName, setCustomName] = useState("");
  const [customCost, setCustomCost] = useState("0");
  const [customMonthly, setCustomMonthly] = useState("0");
  const [editingCustomKey, setEditingCustomKey] = useState(null);

  const [aiSugLoading, setAiSugLoading] = useState(false);
  const [aiSuggestions, setAiSuggestions] = useState(null);
  const [judgeLoading, setJudgeLoading] = useState(false);
  const [judgeResult, setJudgeResult] = useState(null);

  const [error, setError] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    (async () => {
      try {
        const [idea, compState, suggestions, result] = await Promise.all([
          api(`/api/ideas/${id}`),
          api(`/api/ideas/${id}/competitors`),
          api(`/api/ideas/${id}/standout/suggestions`),
          api(`/api/ideas/${id}/standout/result`),
        ]);
        setTitle(idea.title);
        setBusinessType(idea.business_type || "");
        setIdeaText(idea.idea_text || "");
        setWhoFor(idea.who_for || "");
        setProblem(idea.problem || "");
        const loadedComps = compState?.competitors || [];
        setCompetitors(loadedComps);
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
              what_to_do: "",
              one_time_cost: it.one_time_cost,
              monthly_cost: it.monthly_cost,
              points: it.points,
              needs_proof: it.needs_proof,
              hard_to_copy: it.hard_to_copy,
              proven: it.proven,
              is_custom: it.is_custom,
            })),
          );
        } else if ((idea.business_type || "Food and grocery") === "Food and grocery") {
          setPlanItems(defaultItemsFromLibrary(suggestions, false));
        } else {
          setPlanItems([]);
        }

        // Load cached AI-tailored unique features or auto-fetch once for this idea + competitor set
        const sig = `${id}:${idea.title || ""}:${idea.idea_text || ""}:${loadedComps.map((c) => c.name).join("|")}`;
        const cacheKey = `standout_ai_v2_${id}`;
        try {
          const cachedRaw = sessionStorage.getItem(cacheKey);
          if (cachedRaw) {
            const cached = JSON.parse(cachedRaw);
            if (cached?.sig === sig && cached?.data?.suggestions?.length) {
              setAiSuggestions(cached.data);
              return;
            }
          }
        } catch {
          // ignore storage errors
        }
        setAiSugLoading(true);
        api(`/api/ideas/${id}/standout/ai-suggest`, { method: "POST" })
          .then((aiRes) => {
            setAiSuggestions(aiRes);
            if (aiRes?.available && aiRes?.suggestions?.length) {
              try {
                sessionStorage.setItem(cacheKey, JSON.stringify({ sig, data: aiRes }));
              } catch {
                // ignore quota errors
              }
            }
          })
          .catch(() => {})
          .finally(() => setAiSugLoading(false));
      } catch (e) {
        setError(e.message);
      }
    })();
  }, [id]);

  const criteria = useMemo(() => resolveCriteria(businessType), [businessType]);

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

  const collectedFeaturesCount = useMemo(
    () => competitors.reduce((sum, c) => sum + (c.features?.length || 0), 0),
    [competitors],
  );

  const uniqueCatalog = useMemo(() => {
    if (aiSuggestions?.available && aiSuggestions?.suggestions?.length) {
      return aiSuggestions.suggestions;
    }
    return getUniqueFeaturesFor(businessType, {
      title,
      ideaText,
      whoFor,
      problem,
      competitors,
    });
  }, [aiSuggestions, businessType, title, ideaText, whoFor, problem, competitors]);

  const isTitleInPlan = (itemTitle) =>
    planItems.some((it) => it.title.trim().toLowerCase() === itemTitle.trim().toLowerCase());

  const toggleUniqueFeature = (uf) => {
    const clean = uf.title.trim().toLowerCase();
    if (planItems.some((it) => it.title.trim().toLowerCase() === clean)) {
      setMsg("");
      setPlanItems((prev) => prev.filter((it) => it.title.trim().toLowerCase() !== clean));
    } else {
      addProposedFeature(uf);
    }
  };

  const tickedUniqueCount = useMemo(
    () => uniqueCatalog.filter((uf) => planItems.some((it) => it.title.trim().toLowerCase() === uf.title.trim().toLowerCase())).length,
    [uniqueCatalog, planItems],
  );

  const tickTopThreeUnique = () => {
    setMsg("");
    const top = uniqueCatalog.slice(0, 3);
    top.forEach((uf) => {
      if (!isTitleInPlan(uf.title)) addProposedFeature(uf);
    });
  };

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
        what_to_do: lib.what_to_do,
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

  const addProposedFeature = (item) => {
    const cleanTitle = (item.title || "").trim();
    if (!cleanTitle) return;
    setMsg("");
    setPlanItems((prev) => [
      ...prev,
      {
        key: `custom-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        library_idea_id: null,
        title: cleanTitle,
        goal: item.goal || null,
        what_to_do: item.what_to_do || "",
        one_time_cost: Math.max(0, Number(item.one_time_cost) || 0),
        monthly_cost: Math.max(0, Number(item.monthly_cost) || 0),
        points: 0,
        needs_proof: false,
        hard_to_copy: Boolean(item.hard_to_copy),
        proven: false,
        is_custom: true,
      },
    ]);
  };

  const updateCustomItem = (key, field, value) => {
    setMsg("");
    setPlanItems((prev) =>
      prev.map((it) => {
        if (it.key !== key) return it;
        if (field === "one_time_cost" || field === "monthly_cost") {
          return { ...it, [field]: Math.max(0, Number(value) || 0) };
        }
        return { ...it, [field]: value };
      }),
    );
  };

  const removeItem = (key) => {
    setMsg("");
    if (editingCustomKey === key) setEditingCustomKey(null);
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
    if (!customName.trim()) return;
    addProposedFeature({
      title: customName,
      one_time_cost: customCost,
      monthly_cost: customMonthly,
    });
    setCustomName("");
    setCustomCost("0");
    setCustomMonthly("0");
  };

  const fetchAiSuggestions = async () => {
    setAiSugLoading(true);
    setError("");
    try {
      const res = await api(`/api/ideas/${id}/standout/ai-suggest`, { method: "POST" });
      setAiSuggestions(res);
      if (res?.available && res?.suggestions?.length) {
        const sig = `${id}:${title || ""}:${ideaText || ""}:${competitors.map((c) => c.name).join("|")}`;
        try {
          sessionStorage.setItem(`standout_ai_v2_${id}`, JSON.stringify({ sig, data: res }));
        } catch {
          // ignore
        }
      }
    } catch (e) {
      setError(e.message || "Could not suggest features with AI.");
    } finally {
      setAiSugLoading(false);
    }
  };

  const runJudge = async () => {
    setJudgeLoading(true);
    setError("");
    try {
      const res = await api(`/api/ideas/${id}/standout/ai-judge`, {
        method: "POST",
        body: {
          current_score: evalRes.currentScore,
          new_score: evalRes.newScore,
          uniqueness: evalRes.uniqueness,
          one_time_cost: evalRes.oneTimeCost,
          monthly_cost: evalRes.monthlyCost,
          one_time_budget: oneTimeBudget === "" ? null : Number(oneTimeBudget),
          monthly_budget: monthlyBudget === "" ? null : Number(monthlyBudget),
          items: planItems.map((it) => ({
            title: it.title,
            what_to_do: it.what_to_do || "",
            one_time_cost: Number(it.one_time_cost) || 0,
            monthly_cost: Number(it.monthly_cost) || 0,
            hard_to_copy: Boolean(it.hard_to_copy),
            is_custom: Boolean(it.is_custom),
          })),
        },
      });
      setJudgeResult(res);
    } catch (e) {
      setError(e.message || "Could not run ML & AI judge.");
    } finally {
      setJudgeLoading(false);
    }
  };

  const applyAiCost = (judgment) => {
    const match = planItems.find(
      (it) => it.is_custom && it.title.trim().toLowerCase() === judgment.title.trim().toLowerCase(),
    );
    if (!match) return;
    setPlanItems((prev) =>
      prev.map((it) =>
        it.key === match.key
          ? {
              ...it,
              one_time_cost: Number(judgment.suggested_one_time_cost) || 0,
              monthly_cost: Number(judgment.suggested_monthly_cost) || 0,
            }
          : it,
      ),
    );
    setMsg(`Updated "${match.title}" cost estimates from AI verdict.`);
  };

  const applyScenario = (name) => {
    setMsg("");
    setError("");
    setSelectedScenario(name);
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
          .map((it) => ({
            name: it.title.trim() || "Proposed feature",
            one_time_cost: Number(it.one_time_cost) || 0,
            monthly_cost: Number(it.monthly_cost) || 0,
            proven: Boolean(it.proven),
          })),
      };
      const out = await api(`/api/ideas/${id}/standout/plan`, {
        method: "PUT",
        body: payload,
      });
      notifyStepProgress();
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

  if (error && !library) return <StepError id={id} current={4} error={error} />;
  if (!library) {
    return (
      <PageLoader
        stepId={id}
        currentStep={4}
        title="Loading Step 4 · Stand out"
        subtitle="Loading feature library, competitor capabilities, and novelty scoring..."
      />
    );
  }

  return (
    <div className="mx-auto max-w-[1120px] px-4 py-6 sm:px-6 sm:py-8">
      <StepBar id={id} current={4} />
      <p className="text-xs font-semibold uppercase tracking-wide text-[var(--muted)]">{title} · Step 4</p>
      <h1 className="mb-6 mt-0.5 text-2xl font-bold tracking-tight text-[var(--text)] sm:text-3xl">Collect features, propose yours &amp; judge estimates</h1>

      <div className="grid gap-6 md:grid-cols-[1.3fr_1fr]">
        {/* Left column: Collected Competitor Features + Proposed Features + Written Rule Library */}
        <div className="space-y-5">
          <div className={`${card} space-y-4`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-semibold text-[var(--text)]">Where you stand &amp; collected competitor features (from Step 3)</h2>
              <Link to={`/ideas/${id}/competitors`} className="text-xs font-semibold text-[var(--brand)] hover:underline">
                Edit in Step 3
              </Link>
            </div>
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 text-sm">
              {[
                [criteria.qualityLabel, stand.quality],
                [criteria.speedLabel, stand.convenience],
                ["Price", stand.price],
                [criteria.localLabel, stand.local],
              ].map(([label, status]) => {
                const st = STAND_STYLE[status] || STAND_STYLE.not_filled;
                return (
                  <div key={label} className="rounded-lg border border-[var(--border-subtle)] bg-[var(--page)] p-2.5">
                    <p className="text-xs leading-snug text-[var(--muted)]" title={label}>{label}</p>
                    <span className={`mt-1.5 inline-block rounded-full px-2.5 py-0.5 text-xs font-semibold ${st.cls}`}>
                      {st.label}
                    </span>
                  </div>
                );
              })}
            </div>

            <div className="space-y-2 border-t border-[var(--border-subtle)] pt-3">
              <p className="flex items-center gap-1.5 text-xs font-semibold text-[var(--text)]">
                <Layers className="h-3.5 w-3.5 text-[var(--muted)]" aria-hidden="true" />
                <span>Collected competitor features ({collectedFeaturesCount})</span>
              </p>
              {competitors.length === 0 ? (
                <p className="text-xs text-[var(--muted)]">
                  No Step 3 competitors saved yet.{" "}
                  <Link to={`/ideas/${id}/competitors`} className="font-semibold text-[var(--brand)] underline">
                    Collect competitor features in Step 3
                  </Link>{" "}
                  so the ML overlap check can compare yours directly against them.
                </p>
              ) : (
                <div className="space-y-2">
                  {competitors.map((c, idx) => (
                    <div key={`${c.name || "comp"}-${idx}`} className="rounded-lg border border-[var(--border-subtle)] bg-[var(--page)] p-3 text-xs">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-[var(--text)]">{c.name || `Competitor ${idx + 1}`}</span>
                        {c.price != null && (
                          <span className="font-semibold text-[var(--success)]">₹{c.price.toLocaleString()}</span>
                        )}
                      </div>
                      {(c.features || []).length > 0 ? (
                        <div className="mt-1.5 flex flex-wrap gap-1.5">
                          {c.features.map((feat, fi) => (
                            <span key={fi} className="rounded-md border border-[var(--border-subtle)] bg-[var(--surface)] px-2 py-0.5 text-[11px] text-[var(--muted)]">
                              {feat}
                            </span>
                          ))}
                        </div>
                      ) : (
                        <p className="mt-1 text-[11px] text-[var(--muted)]">
                          {c.notes || "No feature bullets recorded yet — add them in Step 3."}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className={`${card} space-y-4`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-base font-semibold text-[var(--text)]">Unique features to make your product stand out</h2>
                  {aiSuggestions?.available && aiSuggestions?.suggestions?.length > 0 && (
                    <span className="rounded-full bg-[var(--success-bg)] px-2.5 py-0.5 text-[10px] font-semibold text-[var(--success)]">
                      AI tailored for {title || "your idea"}
                    </span>
                  )}
                </div>
                <p className="mt-0.5 text-xs text-[var(--muted)]">
                  {aiSugLoading && !(aiSuggestions?.suggestions?.length)
                    ? "Tailoring unique features to your exact idea and Step 3 competitors..."
                    : `Tick features to add them straight to your differentiation plan (${tickedUniqueCount} of ${uniqueCatalog.length} ticked).`}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={fetchAiSuggestions}
                  disabled={aiSugLoading}
                  className={BTN_SECONDARY_SM}
                >
                  <Sparkles className="h-3.5 w-3.5 text-[var(--muted)]" aria-hidden="true" />
                  <span>{aiSugLoading ? "Tailoring..." : "Regenerate with AI"}</span>
                </button>
                <button
                  type="button"
                  onClick={tickTopThreeUnique}
                  className={BTN_SECONDARY_SM}
                >
                  Tick top 3 unique
                </button>
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              {uniqueCatalog.map((uf) => {
                const checked = isTitleInPlan(uf.title);
                return (
                  <label
                    key={uf.title}
                    className={`relative flex cursor-pointer items-start gap-2.5 rounded-lg p-3.5 text-xs transition-colors ${
                      checked ? CARD_SELECTED : `${CARD_UNSELECTED} bg-[var(--page)]`
                    }`}
                  >
                    {checked && (
                      <span
                        aria-hidden="true"
                        className="absolute right-2.5 top-2.5 inline-flex h-4 w-4 items-center justify-center rounded-full bg-[var(--brand)] text-white"
                      >
                        <Check className="h-2.5 w-2.5" />
                      </span>
                    )}
                    <input
                      type="checkbox"
                      className="mt-0.5 h-4 w-4 shrink-0 accent-[var(--brand)]"
                      checked={checked}
                      onChange={() => toggleUniqueFeature(uf)}
                    />
                    <div className="min-w-0 flex-1 pr-4">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-semibold text-[var(--text)]">{uf.title}</span>
                        {uf.hard_to_copy && (
                          <span className="rounded-full bg-[var(--success-bg)] px-2 py-0.5 text-[10px] font-semibold text-[var(--success)]">
                            Hard to copy
                          </span>
                        )}
                      </div>
                      <p className="mt-1 text-[11px] leading-snug text-[var(--muted)]">{uf.what_to_do}</p>
                      <p className="mt-1.5 text-[11px] font-medium text-[var(--muted)]">
                        {uf.goal} · One-time ₹{formatInr(uf.one_time_cost)} · Monthly ₹{formatInr(uf.monthly_cost)}
                      </p>
                    </div>
                  </label>
                );
              })}
            </div>
          </div>

          <div className={`${card} space-y-4`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-semibold text-[var(--text)]">Propose your own features</h2>
                <p className="text-xs text-[var(--muted)]">
                  Add custom features you plan to build and estimate their one-time &amp; monthly costs (cascades to Step 5).
                </p>
              </div>
              <button
                type="button"
                onClick={fetchAiSuggestions}
                disabled={aiSugLoading}
                className={BTN_SECONDARY_SM}
              >
                <Sparkles className="h-3.5 w-3.5 text-[var(--muted)]" aria-hidden="true" />
                <span>{aiSugLoading ? "Suggesting..." : "AI suggest features"}</span>
              </button>
            </div>

            <form onSubmit={addCustomIdea} className="space-y-3 rounded-lg border border-[var(--border-subtle)] bg-[var(--page)] p-3.5">
              <div className="grid gap-3 sm:grid-cols-[1.6fr_1fr_1fr]">
                <label className="text-xs font-medium text-[var(--text)]">Proposed feature name
                  <input
                    type="text"
                    placeholder="e.g. Live Hinglish peer debate room"
                    className={box}
                    value={customName}
                    onChange={(e) => setCustomName(e.target.value)}
                  />
                </label>
                <label className="text-xs font-medium text-[var(--text)]">One-time ₹
                  <input
                    type="number"
                    min="0"
                    placeholder="e.g. 5000"
                    aria-label="Own idea one-time cost"
                    className={box}
                    value={customCost}
                    onChange={(e) => setCustomCost(e.target.value)}
                  />
                </label>
                <label className="text-xs font-medium text-[var(--text)]">Monthly ₹
                  <input
                    type="number"
                    min="0"
                    placeholder="e.g. 1500"
                    aria-label="Own idea monthly cost"
                    className={box}
                    value={customMonthly}
                    onChange={(e) => setCustomMonthly(e.target.value)}
                  />
                </label>
              </div>
              <button
                type="submit"
                disabled={!customName.trim()}
                className={BTN_PRIMARY_SM}
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Add own feature</span>
              </button>
            </form>

            {aiSuggestions && !aiSuggestions.available && (
              <p className="text-xs text-[var(--muted)]">{aiSuggestions.message}</p>
            )}
          </div>

          <div className={`${card} space-y-4`}>
            <button
              type="button"
              onClick={() => setShowLibrary((v) => !v)}
              className="flex w-full items-center justify-between text-left"
            >
              <div>
                <h2 className="text-base font-semibold text-[var(--text)]">Scored standout checklist ({library.length})</h2>
                <p className="text-xs text-[var(--muted)]">
                  Optional written-rule boosters that add deterministic points toward Projected score &amp; Uniqueness.
                </p>
              </div>
              {showLibrary ? <ChevronUp className="h-4 w-4 text-[var(--muted)]" aria-hidden="true" /> : <ChevronDown className="h-4 w-4 text-[var(--muted)]" aria-hidden="true" />}
            </button>

            {showLibrary && (
              <div className="space-y-4 border-t border-[var(--border-subtle)] pt-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap gap-2">
                    {GOALS.map((g) => {
                      const selected = goalFilter === g;
                      return (
                      <button
                        key={g}
                        type="button"
                        aria-pressed={selected}
                        onClick={() => setGoalFilter(g)}
                        className={`inline-flex items-center gap-1 rounded-full border px-3 py-1 text-xs transition-colors ${
                          selected ? CHIP_SELECTED : CHIP_UNSELECTED
                        }`}
                      >
                        {selected && <Check className="h-3 w-3 shrink-0" aria-hidden="true" />}
                        <span>{g}</span>
                      </button>
                      );
                    })}
                  </div>
                  <label className="flex items-center gap-2 text-xs text-[var(--text)]">
                    <input
                      type="checkbox"
                      className="accent-[var(--brand)]"
                      checked={lowEffortOnly}
                      onChange={(e) => setLowEffortOnly(e.target.checked)}
                    />
                    <span>Low effort only</span>
                  </label>
                </div>

                {visibleLibrary.length === 0 ? (
                  <p className="text-sm text-[var(--muted)]">
                    No checklist items match this filter. Try switching to All or turning off Low effort only.
                  </p>
                ) : (
                  <div className="space-y-3">
                    {visibleLibrary.map((lib) => {
                      const added = chosenLibIds.has(lib.id);
                      return (
                        <div key={lib.id} className="rounded-lg border border-[var(--border-subtle)] bg-[var(--page)] p-3.5">
                          <div className="flex flex-wrap items-start justify-between gap-2">
                            <div>
                              <div className="flex flex-wrap items-center gap-1.5">
                                <h3 className="text-sm font-semibold text-[var(--text)]">{lib.title}</h3>
                                <span className="rounded-full border border-[var(--border-subtle)] bg-[var(--surface)] px-2 py-0.5 text-[11px] text-[var(--muted)]">
                                  {lib.goal}
                                </span>
                                <span className="rounded-full bg-[var(--surface)] border border-[var(--border-subtle)] px-2 py-0.5 text-[11px] text-[var(--muted)]">
                                  {EFFORT_LABEL[lib.effort] || `Effort ${lib.effort}`}
                                </span>
                                {lib.matches_weak_point && (
                                  <span className="inline-flex items-center gap-1 rounded-full bg-[var(--accent-bg)] px-2 py-0.5 text-[11px] font-medium text-[var(--accent)]">
                                    <Star className="h-2.5 w-2.5 fill-current" aria-hidden="true" />
                                    <span>Helps weak spot</span>
                                  </span>
                                )}
                              </div>
                              <p className="mt-1 text-xs text-[var(--text)]">{lib.what_to_do}</p>
                              <p className="mt-0.5 text-[11px] text-[var(--muted)]">{lib.why_text}</p>
                            </div>
                            <button
                              type="button"
                              disabled={added}
                              onClick={() => addLibraryIdea(lib)}
                              className={
                                added
                                  ? "inline-flex h-8 shrink-0 items-center gap-1 rounded-lg bg-[var(--success-bg)] px-3 text-xs font-semibold text-[var(--success)]"
                                  : BTN_PRIMARY_SM
                              }
                            >
                              {added ? <Check className="h-3.5 w-3.5" aria-hidden="true" /> : <Plus className="h-3.5 w-3.5" aria-hidden="true" />}
                              <span>{added ? "Added" : "Add to plan"}</span>
                            </button>
                          </div>
                          <div className="mt-2 flex flex-wrap gap-4 border-t border-[var(--border-subtle)] pt-2 text-[11px] text-[var(--muted)]">
                            <span>One-time: ₹{formatInr(lib.one_time_cost)}</span>
                            <span>Monthly: ₹{formatInr(lib.monthly_cost)}</span>
                            <span>+{lib.points} pts{lib.needs_proof ? " (needs proof)" : ""}</span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Right column: Estimates + ML & AI Judge + Budgets + Chosen Plan */}
        <div className="space-y-4">
          <div className={card}>
            <p className="mb-2.5 text-sm font-semibold text-[var(--text)]">Try a scenario</p>
            <div className="flex flex-wrap gap-2">
              {["Default plan", "Promise proven", "Clear all"].map((name) => {
                const isSelected = selectedScenario === name;
                return (
                  <button
                    key={name}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => applyScenario(name)}
                    className={isSelected ? SCENARIO_BTN_SELECTED : BTN_SECONDARY_SM}
                  >
                    {isSelected && <span aria-hidden="true">✓</span>}
                    <span>{name}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className={card}>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <p className="text-xs font-medium text-[var(--muted)]">Projected potential score</p>
                <div className="mt-1 flex items-center gap-2">
                  <p className="text-4xl font-bold tracking-tight text-[var(--text)]" aria-label="Projected score">
                    {evalRes.newScore}
                  </p>
                  {evalRes.pointsCounted > 0 && (
                    <span className="inline-flex items-center gap-0.5 rounded-full border border-[var(--success-border)] bg-[var(--success-bg)] px-2 py-0.5 text-xs font-semibold text-[var(--success)]">
                      +{evalRes.pointsCounted} pts
                    </span>
                  )}
                </div>
                <p className="text-xs text-[var(--muted)]">
                  From {evalRes.currentScore} (+{evalRes.pointsCounted} of 15 pts counted)
                </p>
              </div>
              <div>
                <p className="text-xs font-medium text-[var(--muted)]">Uniqueness score</p>
                <p className="mt-1 text-4xl font-bold tracking-tight text-[var(--text)]" aria-label="Uniqueness score">
                  {evalRes.uniqueness}
                </p>
                <p className="text-xs text-[var(--muted)]">Out of 95</p>
              </div>
            </div>

            <div className="mt-4 grid grid-cols-2 gap-3 border-t border-[var(--border-subtle)] pt-3 text-sm">
              <div>
                <span className="text-xs text-[var(--muted)]">One-time cost</span>
                <p className="font-semibold text-[var(--text)]">₹{formatInr(evalRes.oneTimeCost)}</p>
              </div>
              <div>
                <span className="text-xs text-[var(--muted)]">Monthly cost</span>
                <p className="font-semibold text-[var(--text)]">₹{formatInr(evalRes.monthlyCost)}</p>
              </div>
            </div>

            <p className="mt-3 rounded-lg border border-[var(--border-subtle)] bg-[var(--page)] p-2.5 text-xs text-[var(--muted)]">
              Estimates only — chosen one-time &amp; monthly costs cascade automatically into Step 5 (Improve &amp; price).
            </p>
          </div>

          <div className={`${card} space-y-3`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="flex items-center gap-1.5 text-sm font-semibold text-[var(--text)]">
                  <Brain className="h-4 w-4 text-[var(--muted)]" aria-hidden="true" />
                  <span>ML &amp; AI judge on your estimates</span>
                </h2>
                <p className="text-[11px] text-[var(--muted)]">
                  Uses dense semantic concept embeddings + subword TF-IDF cosine similarity + AI review to catch synonym overlaps.
                </p>
              </div>
              <button
                type="button"
                onClick={runJudge}
                disabled={judgeLoading}
                className={BTN_PRIMARY_SM}
              >
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{judgeLoading ? "Judging..." : "Judge estimates"}</span>
              </button>
            </div>

            {judgeResult && (
              <div className="space-y-3 border-t border-[var(--border-subtle)] pt-3 text-xs">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1 rounded-full bg-[var(--accent-bg)] px-2.5 py-1 font-semibold text-[var(--accent)]">
                    <Star className="h-3 w-3 fill-current" aria-hidden="true" />
                    <span>ML distinctness: {judgeResult.ml_novelty_score}%</span>
                  </span>
                  {judgeResult.embedding_mode && (
                    <span className="rounded-full border border-[var(--border-subtle)] bg-[var(--page)] px-2.5 py-1 text-[10px] font-medium text-[var(--muted)]">
                      {judgeResult.embedding_mode}
                    </span>
                  )}
                  {judgeResult.ai_available && judgeResult.ai_verdict && (
                    <span className="rounded-full bg-[var(--success-bg)] px-2.5 py-1 font-semibold text-[var(--success)]">
                      {judgeResult.ai_verdict} ({judgeResult.realism_score}/100)
                    </span>
                  )}
                </div>

                {judgeResult.estimate_critique && (
                  <p className="rounded-lg border border-[var(--border-subtle)] bg-[var(--page)] p-2.5 text-[var(--text)]">
                    {judgeResult.estimate_critique}
                  </p>
                )}

                {judgeResult.ml_checks?.length > 0 && (
                  <ul className="list-disc space-y-1 pl-4 text-[var(--muted)]">
                    {judgeResult.ml_checks.map((chk, idx) => (
                      <li key={idx}>{chk}</li>
                    ))}
                  </ul>
                )}

                {judgeResult.ml_items?.length > 0 && (
                  <div className="space-y-1.5">
                    <p className="font-semibold text-[var(--text)]">Per-feature differentiation check</p>
                    {judgeResult.ml_items.map((mi, idx) => {
                      const aiItem = (judgeResult.item_judgments || []).find(
                        (j) => j.title.trim().toLowerCase() === mi.title.trim().toLowerCase(),
                      );
                      const isCustom = planItems.some(
                        (p) => p.is_custom && p.title.trim().toLowerCase() === mi.title.trim().toLowerCase(),
                      );
                      return (
                        <div key={`${mi.title}-${idx}`} className="rounded-lg border border-[var(--border-subtle)] bg-[var(--surface)] p-2.5">
                          <div className="flex flex-wrap items-center justify-between gap-1">
                            <span className="font-semibold text-[var(--text)]">{mi.title}</span>
                            <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                              mi.max_overlap_pct >= 55
                                ? "bg-[var(--danger-bg)] text-[var(--danger)]"
                                : mi.max_overlap_pct >= 25
                                  ? "bg-[var(--warning-bg)] text-[var(--warning)]"
                                  : "bg-[var(--success-bg)] text-[var(--success)]"
                            }`}>
                              {mi.max_overlap_pct >= 55 && <AlertTriangle className="h-2.5 w-2.5" aria-hidden="true" />}
                              <span>{mi.novelty_label} ({mi.max_overlap_pct}% overlap)</span>
                            </span>
                          </div>
                          <p className="mt-0.5 text-[11px] text-[var(--muted)]">
                            Copy risk: <b className="text-[var(--text)]">{mi.copy_risk}</b>
                            {mi.matched_competitor && ` · Closest to ${mi.matched_competitor}`}
                            {mi.matched_concepts?.length > 0 && ` · Shared themes: ${mi.matched_concepts.join(", ")}`}
                          </p>
                          {aiItem && (
                            <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-subtle)] pt-1.5">
                              <span className="text-[11px] text-[var(--text)]">
                                <b>{aiItem.verdict}:</b> {aiItem.reason}
                              </span>
                              {isCustom && (
                                <button
                                  type="button"
                                  onClick={() => applyAiCost(aiItem)}
                                  className={BTN_SECONDARY_XS}
                                >
                                  Apply ₹{formatInr(aiItem.suggested_one_time_cost)} / ₹{formatInr(aiItem.suggested_monthly_cost)}/mo
                                </button>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}

                {judgeResult.next_actions?.length > 0 && (
                  <div className="rounded-lg border border-[var(--warning)]/30 bg-[var(--warning-bg)] p-2.5 text-[var(--warning)]">
                    <p className="font-semibold">Next before Step 5:</p>
                    <ul className="mt-1 list-disc space-y-0.5 pl-4">
                      {judgeResult.next_actions.map((act, i) => <li key={i}>{act}</li>)}
                    </ul>
                  </div>
                )}
              </div>
            )}
          </div>

          <div className={`${card} space-y-4`}>
            <h2 className="text-base font-semibold text-[var(--text)]">Your improvement budgets</h2>
            {[
              { label: "One-time budget (₹)", value: oneTimeBudget, setter: setOneTimeBudget, step: 5000, placeholder: "e.g. 30000" },
              { label: "Monthly budget (₹)", value: monthlyBudget, setter: setMonthlyBudget, step: 1000, placeholder: "e.g. 5000" },
            ].map((b) => {
              const sliderVal = Math.min(500000, Math.max(0, Number(b.value) || 0));
              const pct = Math.round((sliderVal / 500000) * 100);
              return (
                <div key={b.label} className="rounded-lg border border-[var(--border-subtle)] bg-[var(--page)] p-3">
                  <label className="block text-xs font-medium text-[var(--text)]">{b.label}
                    <input
                      type="number"
                      min="0"
                      placeholder={b.placeholder}
                      className={box}
                      value={b.value}
                      onChange={(e) => b.setter(e.target.value)}
                    />
                  </label>
                  <input
                    type="range"
                    min={0}
                    max={500000}
                    step={b.step}
                    aria-label={`${b.label} slider`}
                    style={{ "--slider-pct": `${pct}%` }}
                    className="brand-slider mt-3 w-full"
                    value={sliderVal}
                    onChange={(e) => b.setter(e.target.value)}
                  />
                  <div className="mt-1 flex items-center justify-between text-[11px] text-[var(--muted)]">
                    <span>₹0</span>
                    <span>₹5,00,000</span>
                  </div>
                </div>
              );
            })}
          </div>

          <div className={`${card} space-y-3`}>
            <h2 className="text-base font-semibold text-[var(--text)]">Chosen plan &amp; proposed features ({planItems.length})</h2>
            {planItems.length === 0 ? (
              <p className="text-sm text-[var(--muted)]">No features proposed yet. Add your own or try AI suggest features.</p>
            ) : (
              <ul className="space-y-2">
                {planItems.map((it) => {
                  const isEditingThis = it.is_custom && editingCustomKey === it.key;
                  return (
                  <li key={it.key} className="rounded-lg border border-[var(--border-subtle)] bg-[var(--page)] p-3 text-sm">
                    {isEditingThis ? (
                      <div className="space-y-2 text-xs">
                        <input
                          type="text"
                          className="h-8 w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 text-xs text-[var(--text)] focus:border-[var(--brand)]"
                          value={it.title}
                          onChange={(e) => updateCustomItem(it.key, "title", e.target.value)}
                        />
                        <div className="grid grid-cols-2 gap-2">
                          <label className="text-[var(--muted)]">One-time ₹
                            <input
                              type="number"
                              min="0"
                              className="mt-1 h-8 w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2 text-xs text-[var(--text)] focus:border-[var(--brand)]"
                              value={it.one_time_cost}
                              onChange={(e) => updateCustomItem(it.key, "one_time_cost", e.target.value)}
                            />
                          </label>
                          <label className="text-[var(--muted)]">Monthly ₹
                            <input
                              type="number"
                              min="0"
                              className="mt-1 h-8 w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2 text-xs text-[var(--text)] focus:border-[var(--brand)]"
                              value={it.monthly_cost}
                              onChange={(e) => updateCustomItem(it.key, "monthly_cost", e.target.value)}
                            />
                          </label>
                        </div>
                        <button
                          type="button"
                          onClick={() => setEditingCustomKey(null)}
                          className={BTN_SECONDARY_XS}
                        >
                          Done
                        </button>
                      </div>
                    ) : (
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="font-semibold text-[var(--text)]">
                            {it.title}{" "}
                            {it.is_custom && (
                              <span className="inline-flex items-center gap-1 rounded-full bg-[var(--accent-bg)] px-2 py-0.5 text-[10px] font-semibold text-[var(--accent)]">
                                <Star className="h-2.5 w-2.5 fill-current" aria-hidden="true" />
                                <span>Stand out</span>
                              </span>
                            )}
                          </p>
                          <p className="mt-0.5 text-xs text-[var(--muted)]">
                            One-time ₹{formatInr(it.one_time_cost)} · Monthly ₹{formatInr(it.monthly_cost)}
                            {!it.is_custom && ` · ${it.points} pts`}
                          </p>
                        </div>
                        <div className="flex shrink-0 items-center gap-2">
                          {it.is_custom && (
                            <button
                              type="button"
                              onClick={() => setEditingCustomKey(it.key)}
                              className="inline-flex items-center gap-1 text-xs font-medium text-[var(--muted)] hover:text-[var(--text)]"
                            >
                              <Pencil className="h-3 w-3" aria-hidden="true" />
                              <span>Edit</span>
                            </button>
                          )}
                          <ConfirmRemoveButton
                            ariaLabel={`Remove ${it.title}`}
                            isNonEmpty={Boolean((it.title || "").trim())}
                            onConfirm={() => removeItem(it.key)}
                          />
                        </div>
                      </div>
                    )}
                    {it.needs_proof && (
                      <label className="mt-2 flex items-center gap-2 text-xs text-[var(--muted)]">
                        <input
                          type="checkbox"
                          className="accent-[var(--brand)]"
                          checked={Boolean(it.proven)}
                          onChange={() => toggleProven(it.key)}
                        />
                        <span>I can prove this</span>
                      </label>
                    )}
                  </li>
                  );
                })}
              </ul>
            )}
          </div>

          <div className={card}>
            <h2 className="mb-2 text-base font-semibold text-[var(--text)]">Reality check</h2>
            {evalRes.warnings.length === 0 ? (
              <p className="flex items-center gap-1.5 text-sm font-medium text-[var(--success)]">
                <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>No warnings triggered.</span>
              </p>
            ) : (
              <ul className="space-y-2 text-sm">
                {evalRes.warnings.map((w) => (
                  <li key={w.code} className={ALERT_DANGER}>
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>{w.message}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {error && (
            <div className={`text-sm font-medium ${ALERT_DANGER}`}>
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}
          {msg && <p className="text-sm font-medium text-[var(--success)]">{msg}</p>}

          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              onClick={save}
              disabled={busy}
              className={BTN_SECONDARY}
            >
              <Save className="h-4 w-4" aria-hidden="true" />
              <span>{busy ? "Saving..." : "Save"}</span>
            </button>
            <button
              type="button"
              onClick={next}
              disabled={busy}
              className={BTN_PRIMARY}
            >
              <span>Next: improve and price</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

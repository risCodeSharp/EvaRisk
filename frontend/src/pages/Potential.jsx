import { useEffect, useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { AlertTriangle, ArrowLeft, ArrowRight, Check, CheckCircle2, ExternalLink, Globe, History, MapPin, RotateCcw, Save, Sparkles } from "lucide-react";
import { api } from "../lib/api";
import StepBar from "../components/StepBar";
import StepError from "../components/StepError";
import PageLoader from "../components/PageLoader";
import { notifyStepProgress } from "../lib/stepAccess";
import PriceThreadBanner from "../components/PriceThreadBanner";
import { scorePotential, isLeanDigitalIdea, defaultMarketPrice, BAND_NAMES, BAND_COLORS, BAND_WIDTHS } from "../lib/scoring";
import {
  ALERT_DANGER,
  BTN_PRIMARY,
  BTN_PRIMARY_SM,
  BTN_SECONDARY,
  BTN_SECONDARY_SM,
  BTN_SECONDARY_XS,
  CHIP_SELECTED,
  CHIP_UNSELECTED,
} from "../lib/semanticTokens";

function budgetBandToAmount(band) {
  const b = (band || "").toLowerCase();
  if (b.includes("under 50")) return "35000";
  if (b.includes("50,000 to 5")) return "150000";
  if (b.includes("5 to 25")) return "800000";
  if (b.includes("above 25")) return "2500000";
  return "";
}

const EMPTY = { price: "", cost: "", budget: "", customers: "", buyShare: "", competition: "", proof: "" };

// Scenario buttons (requirements sections 13 and 20.4)
const SCENARIOS = {
  "Very cheap": { price: "80", cost: "150", budget: "20000", customers: "1500", buyShare: "80", competition: "giant", proof: "idea" },
  "Realistic": { price: "250", cost: "150", budget: "130000", customers: "400", buyShare: "20", competition: "few", proof: "talked" },
  "Max success": { price: "250", cost: "110", budget: "500000", customers: "800", buyShare: "25", competition: "few", proof: "paying" },
  "Clear all": EMPTY,
};

const COMPETITION = [["None", "none"], ["A few", "few"], ["Many", "many"], ["Big players", "giant"], ["Not sure", "notsure"]];
const PROOF = [["Just an idea", "idea"], ["Talked to people", "talked"], ["Prototype", "prototype"], ["Paying customers", "paying"], ["Not sure", "notsure"]];
const DIM_LABEL = {
  margin: "Profit margin", demand: "Demand", competition: "Competition",
  affordability: "Can you afford it", proof: "Proof so far",
};

const box = "mt-1.5 h-10 w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 text-sm text-[var(--text)] placeholder:text-[var(--muted)] transition-colors focus:border-[var(--brand)]";
const card = "rounded-xl border border-[var(--border-subtle)] bg-[var(--surface)] p-5 sm:p-6 shadow-[0_1px_2px_rgba(0,0,0,0.03)]";
const scoreColor = (s) => (s >= 70 ? "var(--success)" : s >= 45 ? "var(--warning)" : "var(--danger)");

const num = (s) => {
  if (s === "" || s === null || s === undefined) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
};
const code = (v) => (v === "" || v === "notsure" ? null : v);
const str = (n) => (n === null || n === undefined ? "" : String(n));
const medianOf = (vals) => {
  if (!vals.length) return null;
  const v = [...vals].sort((a, b) => a - b);
  const m = Math.floor(v.length / 2);
  return v.length % 2 ? v[m] : Math.round(((v[m - 1] + v[m]) / 2) * 100) / 100;
};

function Chips({ options, value, onPick }) {
  return (
    <div className="flex flex-wrap gap-2">
      {options.map(([label, v]) => {
        const selected = value === v;
        return (
          <button
            key={v}
            type="button"
            aria-pressed={selected}
            onClick={() => onPick(selected ? "" : v)}
            className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-sm transition-colors ${
              selected ? CHIP_SELECTED : CHIP_UNSELECTED
            }`}
          >
            {selected && <Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />}
            <span>{label}</span>
          </button>
        );
      })}
    </div>
  );
}

export default function Potential() {
  const { id } = useParams();
  const nav = useNavigate();
  const [title, setTitle] = useState("");
  const [ideaMeta, setIdeaMeta] = useState(null);
  const [form, setForm] = useState(null);
  const [error, setError] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  // Market price check (typed, or read from public web pages)
  const [marketPrice, setMarketPrice] = useState("");
  const [marketSource, setMarketSource] = useState("");
  const [step3Market, setStep3Market] = useState(null);
  const [reads, setReads] = useState([]);
  const [url, setUrl] = useState("");
  const [looking, setLooking] = useState(false);
  const [lookMsg, setLookMsg] = useState("");
  const [history, setHistory] = useState([]);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiRanges, setAiRanges] = useState(null);
  const [aiError, setAiError] = useState("");
  const [aiCacheKey, setAiCacheKey] = useState("");
  const [aiMarketArea, setAiMarketArea] = useState("");
  const [aiMarketLoading, setAiMarketLoading] = useState(false);
  const [aiMarketData, setAiMarketData] = useState(null);
  const [aiMarketChecks, setAiMarketChecks] = useState([]);
  const [aiMarketError, setAiMarketError] = useState("");
  const [aiMarketCacheBase, setAiMarketCacheBase] = useState("");
  const [lastSavedSig, setLastSavedSig] = useState("");

  async function loadAiMarketPrices({ area = "", cacheBase = aiMarketCacheBase, forceRefresh = false } = {}) {
    const cleanArea = area.trim();
    const key = cacheBase ? `${cacheBase}_${cleanArea}` : "";
    if (!forceRefresh && key) {
      try {
        const cached = JSON.parse(sessionStorage.getItem(key) || "null");
        if (cached?.available && Array.isArray(cached.items)) {
          setAiMarketData(cached);
          setAiMarketChecks(cached.items.map(() => true));
          return;
        }
      } catch { /* ignore storage errors */ }
    }

    setAiMarketLoading(true);
    setAiMarketError("");
    try {
      const res = await api(`/api/ideas/${id}/ai-market-prices`, {
        method: "POST",
        body: { area: cleanArea },
      });
      setAiMarketData(res);
      setAiMarketChecks((res?.items || []).map(() => true));
      if (res?.available && key) {
        try {
          sessionStorage.setItem(key, JSON.stringify(res));
        } catch { /* ignore storage errors */ }
      }
    } catch (ex) {
      setAiMarketError(ex.message || "Could not look up market prices with AI.");
    } finally {
      setAiMarketLoading(false);
    }
  }

  function fillBlankWithSuggested(prev, ranges) {
    if (!prev || !ranges) return prev;
    return {
      ...prev,
      price: prev.price === "" ? str(ranges.price?.suggested) : prev.price,
      cost: prev.cost === "" ? str(ranges.cost_per_unit?.suggested) : prev.cost,
      budget: prev.budget === "" ? str(ranges.budget?.suggested) : prev.budget,
      customers: prev.customers === "" ? str(ranges.customers_per_month?.suggested) : prev.customers,
      buyShare: prev.buyShare === "" ? str(ranges.buy_share?.suggested) : prev.buyShare,
    };
  }

  async function loadAiRanges({ autoFillBlank = false, cacheKey = "", forceRefresh = false } = {}) {
    if (!forceRefresh && cacheKey) {
      try {
        const cached = JSON.parse(sessionStorage.getItem(cacheKey) || "null");
        if (cached?.available && cached?.ranges) {
          setAiRanges(cached);
          if (autoFillBlank) setForm((prev) => fillBlankWithSuggested(prev, cached.ranges));
          return;
        }
      } catch { /* ignore storage errors */ }
    }

    setAiLoading(true);
    setAiError("");
    try {
      const res = await api(`/api/ideas/${id}/ai-ranges`, { method: "POST" });
      setAiRanges(res);
      if (res?.available && res?.ranges) {
        if (cacheKey) {
          try {
            sessionStorage.setItem(cacheKey, JSON.stringify(res));
          } catch { /* ignore storage errors */ }
        }
        if (autoFillBlank) setForm((prev) => fillBlankWithSuggested(prev, res.ranges));
      }
    } catch (ex) {
      setAiError(ex.message || "Could not load AI range suggestions.");
    } finally {
      setAiLoading(false);
    }
  }

  function clampForSlider(val, range) {
    const n = Number(val);
    if (!Number.isFinite(n) || val === "") return range.suggested;
    return Math.min(range.max, Math.max(range.min, n));
  }

  const isSubscriptionOrDigital =
    isLeanDigitalIdea(ideaMeta) ||
    (ideaMeta?.revenue_model || "").toLowerCase().includes("subscription");
  const isSubscription = (ideaMeta?.revenue_model || "").toLowerCase().includes("subscription");

  const NUMERIC_FIELDS = [
    {
      key: "price",
      apiKey: "price",
      label: isSubscription
        ? "Price per customer / period (₹)"
        : isSubscriptionOrDigital
        ? "Price per customer (₹)"
        : "Price per unit (₹)",
      placeholder: isSubscriptionOrDigital ? "e.g. 799" : "e.g. 180",
    },
    {
      key: "cost",
      apiKey: "cost_per_unit",
      label: isSubscriptionOrDigital ? "Servicing cost per customer (₹)" : "Cost per unit (₹)",
      placeholder: isSubscriptionOrDigital ? "e.g. 120" : "e.g. 90",
    },
    { key: "budget", apiKey: "budget", label: "Money you can put in (₹)", placeholder: isSubscriptionOrDigital ? "e.g. 50000" : "e.g. 150000" },
    { key: "customers", apiKey: "customers_per_month", label: "Customers per month", placeholder: "e.g. 200" },
    { key: "buyShare", apiKey: "buy_share", label: "People expected to buy (%)", max: 100, placeholder: "e.g. 20" },
  ];

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const idea = await api(`/api/ideas/${id}`);
        if (!active) return;
        setTitle(idea.title);
        setIdeaMeta({
          business_type: idea.business_type,
          reach: idea.reach,
          revenue_model: idea.revenue_model,
        });
        let f = { ...EMPTY };
        let hasSaved = false;
        try {
          const a = await api(`/api/ideas/${id}/assess`);
          const i = a.inputs;
          hasSaved = true;
          f = {
            price: str(i.price), cost: str(i.cost_per_unit), budget: str(i.budget),
            customers: str(i.customers_per_month), buyShare: str(i.buy_share),
            competition: i.competition || "", proof: i.proof || "",
          };
          setMarketPrice(str(i.market_price));
          setMarketSource(i.market_source || "");
          setLastSavedSig(JSON.stringify({ f, marketPrice: str(i.market_price), marketSource: i.market_source || "" }));
        } catch {
          // Carry forward Step 1 price & budget band when Step 2 has not been saved yet
          if (idea.rough_price !== null && idea.rough_price !== undefined) {
            f.price = str(idea.rough_price);
          }
          const preBudget = budgetBandToAmount(idea.budget_band);
          if (preBudget) f.budget = preBudget;
        }
        try {
          const cmp = await api(`/api/ideas/${id}/competitors`);
          if (active) setStep3Market(cmp?.comparison?.typical_market_price ?? null);
        } catch { /* no competitors saved yet */ }
        try {
          const hist = await api(`/api/ideas/${id}/assess/history`);
          if (active) setHistory(hist || []);
        } catch { /* no history yet */ }
        if (!active) return;
        setForm(f);

        const baseFingerprint = [
          idea.title, idea.business_type, idea.idea_text, idea.who_for,
          idea.problem, idea.revenue_model, idea.product_description, idea.rough_price,
          idea.city, idea.state, idea.reach,
        ].join("|");
        const cacheKey = `evarisk_ai_ranges_${id}_${baseFingerprint}`;
        const marketCacheBase = `evarisk_ai_market_v2_${id}_${baseFingerprint}`;
        const defaultArea =
          [idea.city, idea.state].filter(Boolean).join(", ") ||
          (idea.reach === "Online anywhere" ? "Online" : "");
        setAiCacheKey(cacheKey);
        setAiMarketCacheBase(marketCacheBase);
        setAiMarketArea(defaultArea);
        loadAiRanges({ autoFillBlank: !hasSaved, cacheKey });
        loadAiMarketPrices({ area: defaultArea, cacheBase: marketCacheBase });
      } catch (e) { if (active) setError(e.message); }
    })();
    return () => { active = false; };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  const set = (k) => (e) => {
    const v = e.target.value;
    setForm((f) => ({ ...f, [k]: v }));
  };

  const leanDigital = isLeanDigitalIdea(ideaMeta);
  const inp = form && {
    price: num(form.price), cost: num(form.cost), budget: num(form.budget),
    customers: num(form.customers), buyShare: num(form.buyShare),
    competition: code(form.competition), proof: code(form.proof),
    isLeanDigital: leanDigital,
  };
  const manualMarket = num(marketPrice) > 0 ? num(marketPrice) : null;
  const market = manualMarket ?? step3Market;
  const r = useMemo(() => (inp ? scorePotential(inp, market) : null), [form, marketPrice, step3Market, leanDigital]); // eslint-disable-line

  const save = async () => {
    setError(""); setMsg(""); setBusy(true);
    try {
      const out = await api(`/api/ideas/${id}/assess`, {
        method: "POST",
        body: {
          price: inp.price, cost_per_unit: inp.cost, budget: inp.budget,
          customers_per_month: inp.customers, buy_share: inp.buyShare,
          competition: inp.competition, proof: inp.proof,
          market_price: manualMarket, market_source: manualMarket ? marketSource || null : null,
        },
      });
      setMsg(out.total_score === r.total ? `Saved. Score ${out.total_score}` : `Saved. The server score is ${out.total_score}, which differs from the screen. Please tell your developer.`);
      setLastSavedSig(JSON.stringify({ f: form, marketPrice, marketSource }));
      notifyStepProgress();
      api(`/api/ideas/${id}/assess/history`).then(setHistory).catch(() => {});
      return true;
    } catch (e) { setError(e.message); return false; }
    finally { setBusy(false); }
  };

  const applyScenario = (name) => {
    setForm({ ...SCENARIOS[name] });
    if (name === "Clear all") { setMarketPrice(""); setMarketSource(""); setReads([]); setLookMsg(""); }
  };

  const readPage = async () => {
    setLookMsg("");
    if (reads.length >= 3) { setLookMsg("You can read up to 3 pages. Remove the market price to start again."); return; }
    setLooking(true);
    try {
      const res = await api(`/api/ideas/${id}/price-lookup`, { method: "POST", body: { url: url.trim() } });
      if (!res.readable) { setLookMsg(res.message); return; }
      setReads((list) => [...list, {
        url: res.url, title: res.title, at: res.retrieved_at,
        // Prices from the page's product data are ticked; text prices (delivery fees and so on) are not
        prices: res.prices.map((p) => ({ ...p, checked: p.label.startsWith("Product data") })),
      }]);
      setUrl("");
      setLookMsg("Page read. Tick the prices that match your kind of product.");
    } catch (e) { setLookMsg(e.message); }
    finally { setLooking(false); }
  };

  const toggle = (ri, pi) =>
    setReads((list) => list.map((rd, i) => i !== ri ? rd : {
      ...rd, prices: rd.prices.map((p, j) => j === pi ? { ...p, checked: !p.checked } : p),
    }));

  const chosen = reads.flatMap((rd) => rd.prices.filter((p) => p.checked).map((p) => p.value));
  const typical = medianOf(chosen);
  const aiChosenPrices = (aiMarketData?.items || []).filter((_, idx) => aiMarketChecks[idx]).map((item) => item.price);
  const aiTypical = medianOf(aiChosenPrices) ?? aiMarketData?.typical_price ?? null;

  const applyAiMarketMedian = () => {
    if (!aiTypical) return;
    setMarketPrice(String(aiTypical));
    setMarketSource(`AI market benchmark - ${aiMarketArea.trim() || "Local & Online"}`.slice(0, 500));
    setLookMsg(`Using ₹${aiTypical} from market pricing.`);
  };

  const applyChosen = () => {
    setMarketPrice(String(typical));
    setMarketSource(reads.filter((rd) => rd.prices.some((p) => p.checked)).map((rd) => rd.url).join(" | ").slice(0, 500));
    setLookMsg(`Using ₹${typical} as the typical market price.`);
  };

  const next = async () => {
    const currentSig = JSON.stringify({ f: form, marketPrice, marketSource });
    if (lastSavedSig && currentSig === lastSavedSig) {
      nav(`/ideas/${id}/competitors`);
      return;
    }
    if (await save()) nav(`/ideas/${id}/competitors`);
  };

  if (error && !form) return <StepError id={id} current={2} error={error} />;
  if (!form) {
    return (
      <PageLoader
        stepId={id}
        currentStep={2}
        title="Loading Step 2 · Potential & unit economics"
        subtitle="Loading pricing, budget, demand assumptions, and reality checks..."
      />
    );
  }

  const filledCount = 7 - r.unfilled.length;

  return (
    <div className="mx-auto max-w-[1120px] px-4 py-6 sm:px-6 sm:py-8">
      <StepBar id={id} current={2} />
      <PriceThreadBanner
        ideaId={id}
        currentStep={2}
        activePrice={form.price}
        onSyncPrice={(p) => setForm((f) => ({ ...f, price: String(p) }))}
      />
      <p className="text-xs font-semibold uppercase tracking-wide text-[var(--muted)]">{title}</p>
      <h1 className="mb-6 mt-0.5 text-2xl font-bold tracking-tight text-[var(--text)] sm:text-3xl">How strong is the potential?</h1>

      <div className="grid gap-6 md:grid-cols-[1fr_1.3fr]">
        <div className="space-y-5">
          <div className={card}>
            <p className="mb-2.5 text-sm font-semibold text-[var(--text)]">Try a scenario</p>
            <div className="flex flex-wrap gap-2">
              {Object.keys(SCENARIOS).map((name) => (
                <button key={name} type="button" onClick={() => applyScenario(name)} className={BTN_SECONDARY_SM}>{name}</button>
              ))}
            </div>
            <p className="mt-3 text-xs text-[var(--muted)]">
              {leanDigital
                ? "Online/digital calibration active: margin carries 30% weight and launch budget benchmark starts at ₹35,000 + ₹25/customer."
                : "Profit margin carries 30% weight; saved price, cost, and customer estimates carry forward into Steps 3 and 5."}
            </p>
          </div>

          <div className={`${card} space-y-4`}>
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--page)] px-3 py-2.5">
              <div className="min-w-0 flex-1">
                <p className="flex items-center gap-1.5 text-xs font-semibold text-[var(--text)]">
                  <Sparkles className={`h-3.5 w-3.5 text-[var(--muted)] ${aiLoading ? "animate-pulse text-[var(--brand)]" : ""}`} aria-hidden="true" />
                  {aiLoading
                    ? "Loading suggested ranges..."
                    : aiRanges?.available
                    ? "Suggested ranges ready — drag sliders or type numbers."
                    : "Manual entry"}
                </p>
                {aiError && <p className="mt-0.5 text-[11px] text-[var(--danger)]">{aiError}</p>}
                {aiRanges && !aiRanges.available && (
                  <p className="mt-0.5 text-[11px] text-[var(--muted)]">{aiRanges.message}</p>
                )}
              </div>
              {!aiLoading && (
                <button
                  type="button"
                  onClick={() => loadAiRanges({ forceRefresh: true, cacheKey: aiCacheKey })}
                  className={BTN_SECONDARY_XS}
                  title="Refresh suggested ranges"
                >
                  <RotateCcw className="h-3 w-3" aria-hidden="true" />
                  Refresh
                </button>
              )}
            </div>

            <div className={`grid gap-3 ${aiRanges?.ranges ? "grid-cols-1" : "sm:grid-cols-2"}`}>
              {NUMERIC_FIELDS.map((f) => {
                const range = aiRanges?.ranges?.[f.apiKey];
                const rawVal = form[f.key];
                const numVal = Number(rawVal);
                const outsideAi =
                  range && rawVal !== "" && Number.isFinite(numVal) && (numVal < range.min || numVal > range.max);
                return (
                  <div key={f.key} className={range ? "rounded-lg border border-[var(--border-subtle)] bg-[var(--page)] p-3" : ""}>
                    <label className="block text-sm font-medium text-[var(--text)]">{f.label}
                      <input
                        type="number"
                        min="0"
                        max={f.max}
                        placeholder={f.placeholder}
                        className={box}
                        value={rawVal}
                        onChange={set(f.key)}
                      />
                    </label>
                    {range && (() => {
                      const clamped = clampForSlider(rawVal, range);
                      const pct = range.max > range.min ? Math.round(((clamped - range.min) / (range.max - range.min)) * 100) : 0;
                      return (
                      <div className="mt-2">
                        <input
                          type="range"
                          min={range.min}
                          max={range.max}
                          step={range.step}
                          value={clamped}
                          onChange={set(f.key)}
                          aria-label={`${f.label} Gemini range slider`}
                          style={{ "--slider-pct": `${Math.max(0, Math.min(100, pct))}%` }}
                          className="brand-slider mt-1 w-full"
                        />
                        <div className="mt-1 flex items-center justify-between gap-2 text-[11px] text-[var(--muted)]">
                          <span>Min: {range.min.toLocaleString()}</span>
                          <span>Max: {range.max.toLocaleString()}</span>
                        </div>
                        {range.reason && <p className="mt-1 text-[11px] text-[var(--muted)]">{range.reason}</p>}
                        {outsideAi && (
                          <p className="mt-1 text-[11px] font-medium text-[var(--warning)]">
                            Manual override ({numVal.toLocaleString()}) is outside the Gemini slider bounds.
                          </p>
                        )}
                      </div>
                      );
                    })()}
                  </div>
                );
              })}
            </div>
            <div>
              <p className="mb-2 text-sm font-medium text-[var(--text)]">Competition</p>
              <Chips options={COMPETITION} value={form.competition} onPick={(v) => setForm((f) => ({ ...f, competition: v }))} />
            </div>
            <div>
              <p className="mb-2 text-sm font-medium text-[var(--text)]">Proof so far</p>
              <Chips options={PROOF} value={form.proof} onPick={(v) => setForm((f) => ({ ...f, proof: v }))} />
            </div>
            <p className="text-xs text-[var(--muted)]">Empty inputs are allowed. They use a cautious default and lower the confidence.</p>
          </div>

          <div className={`${card} space-y-4`}>
            <div>
              <p className="text-sm font-semibold text-[var(--text)]">Typical market price (optional)</p>
              <p className="mt-0.5 text-xs text-[var(--muted)]">
                Used for the reality check “price under half the market”. Type one, check AI benchmarks by
                location or online area, or paste a public shop link below.
              </p>
            </div>

            <label className="block text-sm font-medium text-[var(--text)]">Typical market price (₹)
              <input type="number" min="0" className={box}
                placeholder={`e.g. ${defaultMarketPrice(ideaMeta?.business_type)}`}
                value={marketPrice}
                onChange={(e) => { const v = e.target.value; setMarketPrice(v); setMarketSource(v ? "Typed by owner" : ""); }} />
            </label>
            <p className="text-xs text-[var(--muted)]">
              {manualMarket
                ? `Using ₹${manualMarket} (${marketSource || "Typed by owner"}).`
                : step3Market
                  ? `Using ₹${step3Market} from your Step 3 competitors.`
                  : `Nothing set. A sample price of ₹${defaultMarketPrice(ideaMeta?.business_type)} is used until you add a real one.`}
            </p>

            <div className="space-y-3 rounded-lg border border-[var(--border-subtle)] bg-[var(--page)] p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="flex items-center gap-1.5 text-xs font-semibold text-[var(--text)]">
                  <Sparkles className={`h-3.5 w-3.5 text-[var(--muted)] ${aiMarketLoading ? "animate-pulse text-[var(--brand)]" : ""}`} aria-hidden="true" />
                  Market prices near you & online
                </p>
              </div>

              <div className="flex flex-wrap gap-2 sm:flex-nowrap">
                <input
                  type="text"
                  aria-label="Target location or online focus"
                  placeholder="Area or online focus (e.g. Pune, Mumbai, Online)"
                  className="h-9 min-w-[180px] flex-1 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 text-xs text-[var(--text)] focus:border-[var(--brand)]"
                  value={aiMarketArea}
                  onChange={(e) => setAiMarketArea(e.target.value)}
                />
                <button
                  type="button"
                  onClick={() => loadAiMarketPrices({ area: aiMarketArea, forceRefresh: true })}
                  disabled={aiMarketLoading}
                  className={`${BTN_PRIMARY_SM} h-9`}
                >
                  <Sparkles className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>{aiMarketLoading ? "Finding prices..." : "Find AI prices"}</span>
                </button>
              </div>

              {aiMarketError && <p className="text-xs text-[var(--danger)]">{aiMarketError}</p>}
              {aiMarketData && !aiMarketData.available && (
                <p className="text-xs text-[var(--muted)]">{aiMarketData.message}</p>
              )}
              {aiMarketData?.available && aiMarketData.summary && (
                <p className="text-xs text-[var(--muted)]">{aiMarketData.summary}</p>
              )}

              {(aiMarketData?.items || []).length > 0 && (
                <div className="space-y-2">
                  {aiMarketData.items.map((item, idx) => {
                    const isOnline = item.channel.toLowerCase().includes("online");
                    const siteHref =
                      item.website ||
                      `https://www.google.com/search?q=${encodeURIComponent(`${item.name} ${item.location} official site`)}`;
                    return (
                      <div key={`${item.name}-${idx}`} className="flex flex-wrap items-start justify-between gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface)] p-2.5">
                        <label className="flex min-w-0 flex-1 items-start gap-2 cursor-pointer">
                          <input
                            type="checkbox"
                            className="mt-1 accent-[var(--brand)]"
                            checked={Boolean(aiMarketChecks[idx])}
                            onChange={() => setAiMarketChecks((prev) => prev.map((v, i) => (i === idx ? !v : v)))}
                          />
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="text-xs font-semibold text-[var(--text)]">{item.name}</span>
                              <span className="text-xs font-bold text-[var(--text)]">₹{item.price.toLocaleString()}</span>
                              {item.unit && <span className="text-[11px] text-[var(--muted)]">/ {item.unit}</span>}
                              <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-medium ${
                                isOnline ? "bg-[var(--accent-bg)] text-[var(--accent)]" : "bg-[var(--page)] border border-[var(--border-subtle)] text-[var(--muted)]"
                              }`}>
                                {isOnline ? <Globe className="h-2.5 w-2.5" aria-hidden="true" /> : <MapPin className="h-2.5 w-2.5" aria-hidden="true" />}
                                {item.channel}
                              </span>
                            </div>
                            <p className="mt-0.5 text-[11px] text-[var(--muted)]">
                              <span className="font-medium text-[var(--text)]">Location:</span> {item.location} ·{" "}
                              <span className="font-medium text-[var(--text)]">Serves:</span> {item.serving_area}
                            </p>
                          </div>
                        </label>
                        <div className="flex shrink-0 items-center gap-1.5">
                          <a
                            href={siteHref}
                            target="_blank"
                            rel="noreferrer"
                            title={item.website ? `Open ${item.name} official site` : `Search official site for ${item.name}`}
                            aria-label={`Open official site for ${item.name}`}
                            className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-[var(--border)] text-[var(--muted)] hover:border-[var(--brand)] hover:text-[var(--text)]"
                          >
                            <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                          </a>
                          <button
                            type="button"
                            onClick={() => {
                              setMarketPrice(String(item.price));
                              setMarketSource(`${item.name} - ${item.serving_area}`.slice(0, 500));
                            }}
                            className={BTN_SECONDARY_XS}
                          >
                            Use ₹{item.price}
                          </button>
                        </div>
                      </div>
                    );
                  })}

                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={applyAiMarketMedian}
                      disabled={!aiTypical}
                      className={BTN_PRIMARY_SM}
                    >
                      {aiTypical ? `Use ₹${aiTypical} as market price` : "Tick at least one price"}
                    </button>
                    <button
                      type="button"
                      disabled={!aiTypical}
                      onClick={() => setForm((f) => ({ ...f, price: String(aiTypical) }))}
                      className={BTN_SECONDARY_SM}
                    >
                      Set my price to this
                    </button>
                  </div>
                </div>
              )}
            </div>

            <div className="flex gap-2">
              <input type="url" aria-label="Web page address" placeholder="https://example.com/product-page"
                className="h-10 min-w-0 flex-1 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 text-sm text-[var(--text)] focus:border-[var(--brand)]"
                value={url} onChange={(e) => setUrl(e.target.value)} />
              <button type="button" onClick={readPage} disabled={looking || url.trim().length < 4} className={BTN_SECONDARY}>
                <Globe className="h-4 w-4 text-[var(--muted)]" aria-hidden="true" />
                <span>{looking ? "Reading..." : "Read page"}</span>
              </button>
            </div>
            {lookMsg && <p className="text-sm font-medium text-[var(--warning)]">{lookMsg}</p>}

            {reads.map((rd, ri) => (
              <div key={rd.url} className="rounded-lg border border-[var(--border-subtle)] bg-[var(--page)] p-3">
                <p className="text-sm font-semibold text-[var(--text)]">{rd.title || "Web page"}</p>
                <p className="mb-2 break-all text-xs text-[var(--muted)]">
                  <a className="text-[var(--brand)] underline" href={rd.url} target="_blank" rel="noreferrer">{rd.url}</a>
                  {" "}· read on {new Date(rd.at).toLocaleDateString("en-IN")}
                </p>
                <ul className="space-y-1 text-sm">
                  {rd.prices.map((p, pi) => (
                    <li key={pi}>
                      <label className="flex items-start gap-2">
                        <input type="checkbox" className="mt-1 accent-[var(--brand)]" checked={p.checked} onChange={() => toggle(ri, pi)} />
                        <span><b>₹{p.value}</b> <span className="text-xs text-[var(--muted)]">{p.label}</span></span>
                      </label>
                    </li>
                  ))}
                </ul>
              </div>
            ))}

            {reads.length > 0 && (
              <div className="flex flex-wrap items-center gap-2">
                <button type="button" onClick={applyChosen} disabled={typical === null}
                  className={BTN_PRIMARY_SM}>
                  {typical === null ? "Tick at least one price" : `Use ₹${typical} as the market price`}
                </button>
                <button type="button" disabled={typical === null}
                  onClick={() => setForm((f) => ({ ...f, price: String(typical) }))}
                  className="h-8 rounded-lg border border-[var(--border-subtle)] bg-white px-3 text-xs font-medium text-[var(--text)] hover:bg-[var(--page)] disabled:text-[var(--muted)]">
                  Set my price to this
                </button>
              </div>
            )}
            <p className="text-xs text-[var(--muted)]">
              Web links read prices directly from public pages without guessing. AI market benchmarks above are
              advisory estimates by area/online channel that you can verify or adjust anytime.
            </p>
          </div>
        </div>

        <div className="space-y-4">
          <div className={card}>
            <div className="flex items-end justify-between">
              <div>
                <p className="text-xs font-medium uppercase tracking-wide text-[var(--muted)]">Potential score</p>
                <p className="mt-1 text-5xl font-bold tracking-tight" style={{ color: BAND_COLORS[r.bandIndex] }} aria-label="Potential score">{r.total}</p>
              </div>
              <span className="rounded-full px-3 py-1 text-xs font-semibold text-white"
                style={{ background: BAND_COLORS[r.bandIndex] }}>{r.band}</span>
            </div>

            <div className="relative mt-5">
              <div className="flex h-2 overflow-hidden rounded-full">
                {BAND_NAMES.map((n, i) => (
                  <div key={n} style={{ width: `${BAND_WIDTHS[i]}%`, background: BAND_COLORS[i] }} title={n} />
                ))}
              </div>
              <div className="absolute -top-1 h-4 w-1 -translate-x-1/2 rounded bg-[var(--text)]"
                style={{ left: `${r.total}%` }} aria-hidden="true" />
              <div className="mt-1.5 flex text-[10px] font-medium text-[var(--muted)]">
                {BAND_NAMES.map((n, i) => <span key={n} style={{ width: `${BAND_WIDTHS[i]}%` }}>{n}</span>)}
              </div>
            </div>
          </div>

          <div className={card}>
            <p className="mb-3 text-sm font-semibold text-[var(--text)]">The five parts of the score</p>
            <div className="space-y-3">
              {r.dimensions.map((d) => (
                <div key={d.name}>
                  <div className="mb-1 flex justify-between text-sm">
                    <span className="text-[var(--text)]">{DIM_LABEL[d.name]} <span className="text-[var(--muted)]">(weight {Math.round(d.weight * 100)}%)</span></span>
                    <span className="font-semibold text-[var(--text)]">{Math.round(d.value)}</span>
                  </div>
                  <div className="h-2 rounded-full bg-[var(--border-subtle)]">
                    <div className="h-2 rounded-full transition-all" style={{ width: `${d.value}%`, background: scoreColor(d.value) }} />
                  </div>
                </div>
              ))}
            </div>
            <p className="mt-3 text-xs text-[var(--muted)]">
              {leanDigital
                ? "Online/digital calibration active: margin carries 30% weight and launch budget benchmark starts at ₹35,000 + ₹25/customer."
                : "Profit margin carries 30% weight; saved price, cost, and customer estimates carry forward into Steps 3 and 5."}
            </p>
          </div>

          <div className={card}>
            <p className="mb-2 text-sm font-semibold text-[var(--text)]">Reality check</p>
            {r.flags.length === 0 ? (
              <p className="flex items-center gap-1.5 text-sm font-medium text-[var(--success)]">
                <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>No warnings. These numbers look realistic.</span>
              </p>
            ) : (
              <ul className="space-y-1.5 text-sm">
                {r.flags.map((f) => (
                  <li key={f.code} className={ALERT_DANGER}>
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>{f.message}</span>
                  </li>
                ))}
              </ul>
            )}
            {r.penalty > 0 && <p className="mt-2 text-xs text-[var(--muted)]">Each warning lowers the score by 8 points (at most 30).</p>}
          </div>

          <div className={card}>
            <p className="text-sm text-[var(--text)]">
              <b>Confidence: {r.confidence}.</b>{" "}
              <span className="text-[var(--muted)]">{filledCount} of 7 inputs filled, {r.flags.length} warning{r.flags.length === 1 ? "" : "s"}.</span>
            </p>
            {r.unfilled.length > 0 && (
              <p className="mt-1 text-sm text-[var(--muted)]">
                {r.unfilled.length} input{r.unfilled.length === 1 ? "" : "s"} not filled: {r.unfilled.join(", ")}.
              </p>
            )}
            <p className="mt-2 text-xs text-[var(--muted)]">This is an estimate from your own numbers. It is not advice and not a promise.</p>
          </div>

          <div className={card}>
            <p className="mb-2.5 flex items-center gap-1.5 text-sm font-semibold text-[var(--text)]">
              <History className="h-4 w-4 text-[var(--muted)]" aria-hidden="true" />
              <span>Score history</span>
            </p>
            {history.length === 0 ? (
              <p className="text-xs text-[var(--muted)]">Save an assessment to start tracking score changes across iterations.</p>
            ) : (
              <ul className="space-y-2 text-xs">
                {history.map((h, idx) => (
                  <li key={h.id} className="flex items-center justify-between gap-2 border-t border-[var(--border-subtle)] pt-2 first:border-t-0 first:pt-0">
                    <div>
                      <span className="font-semibold text-[var(--text)]">{h.total_score} ({h.band})</span>
                      {h.delta !== null && h.delta !== undefined && (
                        <span className={`ml-1.5 font-semibold ${h.delta > 0 ? "text-[var(--success)]" : h.delta < 0 ? "text-[var(--danger)]" : "text-[var(--muted)]"}`}>
                          {h.delta > 0 ? `+${h.delta}` : h.delta}
                        </span>
                      )}
                      {idx === 0 && (
                        <span className="ml-1.5 rounded-full bg-[var(--accent-bg)] px-2 py-0.5 text-[10px] font-semibold text-[var(--accent)]">
                          Latest
                        </span>
                      )}
                      <div className="text-[11px] text-[var(--muted)]">
                        {h.confidence} confidence · {h.rule_version}
                      </div>
                    </div>
                    <span className="shrink-0 text-[var(--muted)]">
                      {new Date(h.created_at).toLocaleDateString("en-IN")}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>

      {error && (
        <div className={`mt-4 text-sm font-medium ${ALERT_DANGER}`}>
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      <div className="mt-6 flex flex-wrap items-center gap-3 border-t border-[var(--border-subtle)] pt-5">
        <button onClick={() => nav(`/ideas/${id}/idea`)} className={BTN_SECONDARY}>
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Back to Step 1</span>
        </button>
        <button onClick={save} disabled={busy} className={BTN_SECONDARY}>
          <Save className="h-4 w-4" aria-hidden="true" />
          <span>{busy ? "Saving..." : "Save"}</span>
        </button>
        <button onClick={next} disabled={busy} className={BTN_PRIMARY}>
          <span>Next: compare competitors</span>
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </button>
        <span className="text-sm font-medium text-[var(--success)]">{msg}</span>
      </div>
    </div>
  );
}
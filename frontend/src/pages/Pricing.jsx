import { useEffect, useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { AlertTriangle, ArrowRight, HelpCircle, Plus, Save, ShieldAlert, Sparkles, Target, Trash2 } from "lucide-react";
import StepBar from "../components/StepBar";
import StepError from "../components/StepError";
import PriceThreadBanner from "../components/PriceThreadBanner";
import { api } from "../lib/api";
import { unitLabelForModel } from "../lib/priceThread";
import {
  DEMO_STARTUP_ITEMS,
  calculatePricing,
  calculateSensitivity,
  runMonteCarloSimulation,
  formatInr,
} from "../lib/pricing";
import { MODEL_FAMILIES, PRICING_MODELS, getModelConfig } from "../data/pricingModels";

const card = "rounded-xl border border-[#E5E5E5] bg-white p-5 sm:p-6 shadow-[0_1px_2px_rgba(0,0,0,0.03)]";
const box = "mt-1.5 h-10 w-full rounded-lg border border-[#D4D4D4] bg-white px-3 text-sm text-[#171717] placeholder:text-[#A3A3A3] transition-colors focus:border-[#DC2626]";

function OfferCard({
  row,
  idx,
  modelCfg,
  modelExtras,
  finalPrice,
  costPerUnit,
  onChangeField,
  onUseForecast,
  onRemove,
}) {
  const mapped = modelCfg.toForecast(row, modelExtras);
  const p = mapped.price;
  const c = mapped.cost;
  const active =
    p > 0 &&
    Math.abs((Number(finalPrice) || 0) - p) < 0.01 &&
    Math.abs((Number(costPerUnit) || 0) - c) < 0.01;
  const marginAmt = p - c;
  const marginPct = p > 0 ? Math.round((marginAmt / p) * 100) : 0;
  const rowWarnings = modelCfg.warnings(row, modelExtras);
  const opts = modelCfg.unitOptions || [];
  const curUnit = opts.includes(row.billing) ? row.billing : opts[0] || "";
  const selectOpts = row.billing && !opts.includes(row.billing) ? [row.billing, ...opts] : opts;
  const extraColCount =
    3 + (modelCfg.unitsPerPackField ? 1 : 0) + (modelCfg.takeRateField ? 1 : 0);

  return (
    <div
      className={`space-y-2.5 rounded-lg border p-3.5 transition-colors ${
        active ? "border-[#16A34A] bg-[#DCFCE7]/40" : "border-[#E5E5E5] bg-[#FAFAFA]"
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <input
          type="text"
          placeholder={modelCfg.namePlaceholder}
          aria-label={`Offer name ${idx + 1}`}
          className="h-9 min-w-[180px] flex-1 rounded-lg border border-[#D4D4D4] bg-white px-3 text-sm font-semibold text-[#171717] focus:border-[#DC2626]"
          value={row.name}
          onChange={(e) => onChangeField(idx, "name", e.target.value)}
        />
        <div className="flex items-center gap-2">
          {p > 0 ? (
            <button
              type="button"
              onClick={() => onUseForecast(mapped.price, mapped.cost)}
              className={`h-8 rounded-lg px-3 text-xs font-semibold transition-colors ${
                active
                  ? "bg-[#16A34A] text-white"
                  : "border border-[#16A34A] bg-white text-[#15803D] hover:bg-[#DCFCE7]/60"
              }`}
            >
              {active ? "In forecast ✓" : "Use in forecast"}
            </button>
          ) : (
            <span className="rounded-full border border-[#E5E5E5] bg-white px-2.5 py-1 text-[11px] font-medium text-[#525252]">
              Free tier (₹0)
            </span>
          )}
          <button
            type="button"
            onClick={() => onRemove(idx)}
            aria-label={`Remove offer ${idx + 1}`}
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[#DC2626] hover:bg-[#FEE2E2]"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      <div
        className={`grid gap-2.5 ${
          extraColCount >= 4 ? "sm:grid-cols-2 lg:grid-cols-4" : "sm:grid-cols-3"
        }`}
      >
        <label className="block text-[11px] font-medium text-[#525252]">
          {modelCfg.priceLabel}
          <input
            type="number"
            min="0"
            aria-label={`Offer price ${idx + 1}`}
            className="mt-1 h-9 w-full rounded-lg border border-[#D4D4D4] bg-white px-2.5 text-sm font-semibold text-[#171717] focus:border-[#DC2626]"
            value={row.price}
            onChange={(e) => onChangeField(idx, "price", e.target.value)}
          />
        </label>
        {modelCfg.unitsPerPackField && (
          <label className="block text-[11px] font-medium text-[#525252]">
            Credits / units per pack
            <input
              type="number"
              min="1"
              aria-label={`Units per pack ${idx + 1}`}
              className="mt-1 h-9 w-full rounded-lg border border-[#D4D4D4] bg-white px-2.5 text-sm font-semibold text-[#171717] focus:border-[#DC2626]"
              value={row.units_per_pack ?? "100"}
              onChange={(e) => onChangeField(idx, "units_per_pack", e.target.value)}
            />
          </label>
        )}
        {modelCfg.takeRateField && (
          <label className="block text-[11px] font-medium text-[#525252]">
            Take rate (%)
            <input
              type="number"
              min="1"
              max="100"
              step="0.5"
              aria-label={`Commission rate ${idx + 1}`}
              className="mt-1 h-9 w-full rounded-lg border border-[#D4D4D4] bg-white px-2.5 text-sm font-semibold text-[#171717] focus:border-[#DC2626]"
              value={row.take_rate_pct ?? "15"}
              onChange={(e) => onChangeField(idx, "take_rate_pct", e.target.value)}
            />
          </label>
        )}
        <label className="block text-[11px] font-medium text-[#525252]">
          {modelCfg.costLabel}
          <input
            type="number"
            min="0"
            aria-label={`Offer cost ${idx + 1}`}
            className="mt-1 h-9 w-full rounded-lg border border-[#D4D4D4] bg-white px-2.5 text-sm text-[#171717] focus:border-[#DC2626]"
            value={row.cost_per_unit}
            onChange={(e) => onChangeField(idx, "cost_per_unit", e.target.value)}
          />
        </label>
        <label className="block text-[11px] font-medium text-[#525252]">
          {modelCfg.unitLabel}
          <select
            aria-label={`Option scope ${idx + 1}`}
            className="mt-1 h-9 w-full rounded-lg border border-[#D4D4D4] bg-white px-2.5 text-sm text-[#171717] focus:border-[#DC2626]"
            value={row.billing || curUnit}
            onChange={(e) => onChangeField(idx, "billing", e.target.value)}
          >
            {selectOpts.map((opt) => (
              <option key={opt} value={opt}>
                {opt}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#737373]">
        <span className="flex-1">{row.summary}</span>
        {p > 0 && (
          <span className={`shrink-0 font-semibold ${marginAmt > 0 ? "text-[#16A34A]" : "text-[#DC2626]"}`}>
            Forecast unit: ₹{formatInr(p)} − ₹{formatInr(c)} = ₹{formatInr(marginAmt)} ({marginPct}%)
          </span>
        )}
      </div>

      {rowWarnings.length > 0 && (
        <ul className="space-y-1 text-xs">
          {rowWarnings.map((w, wi) => (
            <li
              key={wi}
              className="flex items-start gap-1.5 rounded-lg border border-[#FECACA] bg-[#FEE2E2] px-2.5 py-1.5 text-[#991B1B]"
            >
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#DC2626]" />
              <span>{w}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export default function Pricing() {
  const { id } = useParams();
  const nav = useNavigate();

  const [title, setTitle] = useState("");
  const [revenueModel, setRevenueModel] = useState("");
  const [qualityOption, setQualityOption] = useState("standard");
  const [finalPrice, setFinalPrice] = useState("");
  const [costPerUnit, setCostPerUnit] = useState("");
  const [fixedMonthlyCost, setFixedMonthlyCost] = useState("");
  const [monthlyGrowth, setMonthlyGrowth] = useState("");
  const [startupItems, setStartupItems] = useState(null);
  const [step3bItems, setStep3bItems] = useState([]);
  const [step3bMonthly, setStep3bMonthly] = useState(0);
  const [step2Snapshot, setStep2Snapshot] = useState(null);

  const [modelKind, setModelKind] = useState("tiers");
  const [offersByKind, setOffersByKind] = useState({});
  const [extrasByKind, setExtrasByKind] = useState({});
  const [recommendedModels, setRecommendedModels] = useState([]);
  const [aiCapacity, setAiCapacity] = useState(null);
  const modelCfg = useMemo(() => getModelConfig(modelKind), [modelKind]);
  const offers = useMemo(() => offersByKind[modelKind] || [], [offersByKind, modelKind]);
  const modelExtras = useMemo(
    () => ({ ...(modelCfg.defaultExtras || {}), ...(extrasByKind[modelKind] || {}) }),
    [modelCfg, extrasByKind, modelKind],
  );
  const monthlyCapacity = useMemo(() => {
    const computed = modelCfg.capacity ? modelCfg.capacity(modelExtras) : null;
    return computed ?? aiCapacity ?? null;
  }, [modelCfg, modelExtras, aiCapacity]);
  const [aiStartupSuggestions, setAiStartupSuggestions] = useState([]);
  const [aiMonthlySuggestion, setAiMonthlySuggestion] = useState(null);
  const [aiBusy, setAiBusy] = useState(false);
  const [aiMsg, setAiMsg] = useState("");
  const [showModelHelp, setShowModelHelp] = useState(false);
  const [targetMarginPct, setTargetMarginPct] = useState("75");
  const [targetMonths, setTargetMonths] = useState(12);

  const [error, setError] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);

  const builderKey = `pricing_builder_${id}`;

  const persistBuilder = (next) => {
    try {
      localStorage.setItem(builderKey, JSON.stringify(next));
    } catch {
      // Ignore storage quota errors
    }
  };

  useEffect(() => {
    (async () => {
      try {
        const [idea, data] = await Promise.all([
          api(`/api/ideas/${id}`),
          api(`/api/ideas/${id}/pricing`),
        ]);
        setTitle(idea.title);
        setRevenueModel(idea.revenue_model || "");
        setQualityOption(data.quality_option || "standard");
        setFinalPrice(String(data.final_price));
        setCostPerUnit(String(data.cost_per_unit));
        setFixedMonthlyCost(String(data.fixed_monthly_cost));
        setMonthlyGrowth(String(data.monthly_growth));
        setStartupItems(
          data.startup_items.map((it) => ({
            item: it.item,
            amount: String(it.amount),
            source: it.source || "Owner",
          })),
        );
        setStep3bItems(data.step3b_startup_items || []);
        setStep3bMonthly(data.step3b_monthly_cost || 0);
        if (data.step2_price != null || data.step2_budget != null) {
          setStep2Snapshot({
            price: data.step2_price,
            cost: data.step2_cost_per_unit,
            budget: data.step2_budget,
            customers: data.step2_customers_per_month,
            buyShare: data.step2_buy_share,
            marketPrice: data.step2_market_price,
          });
        }
        let restoredKind = PRICING_MODELS[data.pricing_model] ? data.pricing_model : null;
        if (restoredKind) {
          setModelKind(restoredKind);
        } else {
          const bt = (idea.business_type || "").toLowerCase();
          const rm = (idea.revenue_model || "").toLowerCase();
          let guessed = "tiers";
          if (rm.includes("commission") || rm.includes("marketplace")) guessed = "commission";
          else if (rm.includes("rent")) guessed = "rental";
          else if (rm.includes("one-time") || rm.includes("online orders") || bt.includes("food") || bt.includes("retail") || bt.includes("physical") || bt.includes("manufactur")) guessed = "products";
          else if ((bt.includes("service") || bt.includes("education")) && !rm.includes("subscription")) guessed = "services";
          setModelKind(guessed);
        }
        if (restoredKind && data.model_extras && typeof data.model_extras === "object") {
          setExtrasByKind((prev) => ({ ...prev, [restoredKind]: data.model_extras }));
        }
        try {
          const cached = JSON.parse(localStorage.getItem(`pricing_builder_${id}`) || "null");
          if (cached && typeof cached === "object") {
            const k = PRICING_MODELS[cached.modelKind] ? cached.modelKind : restoredKind || "tiers";
            if (!restoredKind && PRICING_MODELS[cached.modelKind]) {
              setModelKind(cached.modelKind);
            }
            if (cached.offersByKind && typeof cached.offersByKind === "object") {
              setOffersByKind(cached.offersByKind);
            } else if (Array.isArray(cached.offers)) {
              setOffersByKind((prev) => ({ ...prev, [k]: cached.offers }));
            }
            if (cached.extrasByKind && typeof cached.extrasByKind === "object") {
              setExtrasByKind((prev) => ({ ...cached.extrasByKind, ...prev }));
            }
            if (Array.isArray(cached.recommendedModels)) {
              setRecommendedModels(cached.recommendedModels);
            }
            if (cached.aiCapacity != null) setAiCapacity(cached.aiCapacity);
            if (Array.isArray(cached.aiStartupSuggestions)) {
              setAiStartupSuggestions(cached.aiStartupSuggestions);
            }
            if (cached.aiMonthlySuggestion) setAiMonthlySuggestion(cached.aiMonthlySuggestion);
          }
        } catch {
          // Ignore malformed local storage
        }
      } catch (e) {
        setError(e.message);
      }
    })();
  }, [id]);

  const startupTotal = useMemo(() => {
    if (!startupItems) return 0;
    return startupItems.reduce((s, it) => s + Math.max(0, Number(it.amount) || 0), 0);
  }, [startupItems]);

  const res = useMemo(
    () =>
      startupItems
        ? calculatePricing(finalPrice, costPerUnit, fixedMonthlyCost, monthlyGrowth, startupTotal)
        : null,
    [startupItems, finalPrice, costPerUnit, fixedMonthlyCost, monthlyGrowth, startupTotal],
  );

  const sensitivity = useMemo(
    () =>
      startupItems
        ? calculateSensitivity(finalPrice, costPerUnit, fixedMonthlyCost, monthlyGrowth, startupTotal)
        : [],
    [startupItems, finalPrice, costPerUnit, fixedMonthlyCost, monthlyGrowth, startupTotal],
  );

  const monteCarlo = useMemo(
    () =>
      startupItems
        ? runMonteCarloSimulation(finalPrice, costPerUnit, fixedMonthlyCost, monthlyGrowth, startupTotal)
        : null,
    [startupItems, finalPrice, costPerUnit, fixedMonthlyCost, monthlyGrowth, startupTotal],
  );

  const marginPlanner = useMemo(() => {
    const p = Number(finalPrice) || 0;
    const c = Math.max(0, Number(costPerUnit) || 0);
    const fixed = Math.max(0, Number(fixedMonthlyCost) || 0);
    const growth = Math.max(1, Number(monthlyGrowth) || 1);
    const profit = p - c;
    const currentMarginPct = p > 0 ? Math.round((profit / p) * 100) : 0;
    const mPct = Math.min(95, Math.max(5, Number(targetMarginPct) || 75));
    const months = Math.max(1, Number(targetMonths) || 12);
    const marginPrice = c > 0 ? Math.ceil(c / (1 - mPct / 100)) : Math.max(1, Math.round(p || 100));
    const monthlyFixedLoad = fixed + startupTotal / months;
    const unitsToStayAfloat = profit > 0 ? Math.ceil(fixed / profit) : null;
    const unitsToRecover = profit > 0 ? Math.ceil(monthlyFixedLoad / profit) : null;
    const priceToRecover = Math.max(1, Math.ceil(c + monthlyFixedLoad / growth));
    return {
      currentMarginPct,
      marginPrice,
      unitsToStayAfloat,
      unitsToRecover,
      priceToRecover,
      months,
      mPct,
    };
  }, [finalPrice, costPerUnit, fixedMonthlyCost, monthlyGrowth, startupTotal, targetMarginPct, targetMonths]);

  const paidOffers = useMemo(
    () =>
      offers
        .map((o) => ({ raw: o, mapped: modelCfg.toForecast(o, modelExtras) }))
        .filter((x) => x.mapped.price > 0),
    [offers, modelCfg, modelExtras],
  );

  const blendedOffer = useMemo(() => {
    if (!paidOffers.length) return null;
    const avgPrice = Math.round(
      paidOffers.reduce((s, x) => s + x.mapped.price, 0) / paidOffers.length,
    );
    const avgCost = Math.round(
      paidOffers.reduce((s, x) => s + x.mapped.cost, 0) / paidOffers.length,
    );
    return { price: avgPrice, cost: avgCost };
  }, [paidOffers]);

  const saveBuilderState = (overrides = {}) => {
    persistBuilder({
      modelKind: overrides.modelKind ?? modelKind,
      offersByKind: overrides.offersByKind ?? offersByKind,
      extrasByKind: overrides.extrasByKind ?? extrasByKind,
      recommendedModels: overrides.recommendedModels ?? recommendedModels,
      aiCapacity: overrides.aiCapacity !== undefined ? overrides.aiCapacity : aiCapacity,
      aiStartupSuggestions: overrides.aiStartupSuggestions ?? aiStartupSuggestions,
      aiMonthlySuggestion:
        overrides.aiMonthlySuggestion !== undefined ? overrides.aiMonthlySuggestion : aiMonthlySuggestion,
    });
  };

  const updateOffers = (nextList, extra = {}) => {
    const targetKind = extra.targetKind ?? extra.modelKind ?? modelKind;
    const nextByKind = { ...offersByKind, [targetKind]: nextList };
    setOffersByKind(nextByKind);
    saveBuilderState({ ...extra, offersByKind: nextByKind });
  };

  const updateExtraField = (fieldKey, value) => {
    const nextKindExtras = { ...modelExtras, [fieldKey]: value };
    const nextAll = { ...extrasByKind, [modelKind]: nextKindExtras };
    setExtrasByKind(nextAll);
    saveBuilderState({ extrasByKind: nextAll });
  };

  const addOfferRow = () => {
    if (offers.length >= (modelCfg.maxOffers || 6)) return;
    const defaultCost =
      modelKind === "license"
        ? "15"
        : modelKind === "commission"
          ? "50"
          : modelKind === "usage"
            ? "15"
            : "100";
    const next = [
      ...offers,
      {
        name: `${modelCfg.noun.charAt(0).toUpperCase() + modelCfg.noun.slice(1)} ${offers.length + 1}`,
        price: modelKind === "commission" ? "1500" : "499",
        cost_per_unit: defaultCost,
        units_per_pack: modelCfg.unitsPerPackField ? "100" : undefined,
        take_rate_pct: modelCfg.takeRateField ? "15" : undefined,
        billing: modelCfg.unitOptions?.[0] || "",
        summary: "",
      },
    ];
    updateOffers(next);
  };

  const updateOfferField = (idx, field, value) => {
    const next = offers.map((row, i) => (i === idx ? { ...row, [field]: value } : row));
    updateOffers(next);
  };

  const removeOfferRow = (idx) => {
    updateOffers(offers.filter((_, i) => i !== idx));
  };

  const applyOfferToForecast = (priceVal, costVal) => {
    const p = Number(priceVal);
    const c = Math.max(0, Number(costVal) || 0);
    if (!(p > 0)) return;
    setMsg("");
    setFinalPrice(String(p));
    setCostPerUnit(String(c));
  };

  const applyPreset = (preset) => {
    setMsg("");
    setError("");
    const step4Kept = (startupItems || []).filter((it) => it.source === "Stand out");
    const clonedOffers = preset.offers.map((o) => ({ ...o }));
    const nextKindExtras = { ...(preset.extras || {}) };
    const nextAllExtras = { ...extrasByKind, [modelKind]: nextKindExtras };
    setExtrasByKind(nextAllExtras);
    updateOffers(clonedOffers, { extrasByKind: nextAllExtras });

    setStartupItems([
      ...preset.startupItems.map((it) => ({
        item: it.item,
        amount: String(it.amount),
        source: it.source || "Owner",
      })),
      ...step4Kept,
    ]);
    setFixedMonthlyCost(String((Number(preset.fixedMonthlyCost) || 0) + step3bMonthly));
    setMonthlyGrowth(String(preset.monthlyGrowth || 1));

    const firstPaid =
      clonedOffers
        .map((o) => modelCfg.toForecast(o, nextKindExtras))
        .find((m) => m.price > 0) || null;
    if (firstPaid) {
      setFinalPrice(String(firstPaid.price));
      setCostPerUnit(String(firstPaid.cost));
    }
    setAiMsg(`Loaded "${preset.label}" example preset — adjust any number freely.`);
  };

  const applyAiStartupCosts = (itemsToApply = aiStartupSuggestions) => {
    if (!itemsToApply.length) return;
    const step4Kept = (startupItems || []).filter((it) => it.source === "Stand out");
    const aiRows = itemsToApply.map((it) => ({
      item: it.item,
      amount: String(it.amount),
      source: "Owner",
    }));
    setStartupItems([...aiRows, ...step4Kept]);
    setMsg("Applied AI start-up cost items (Stand out items preserved). Adjust any amount as needed.");
  };

  const applyAiMonthlyNumbers = (monthly = aiMonthlySuggestion) => {
    if (!monthly) return;
    if (monthly.fixed != null) {
      setFixedMonthlyCost(String((Number(monthly.fixed) || 0) + step3bMonthly));
    }
    if (monthly.growth != null && Number(monthly.growth) > 0) {
      setMonthlyGrowth(String(monthly.growth));
    }
    setMsg("Applied AI monthly overhead and growth estimates.");
  };

  const suggestWithAi = async () => {
    setAiBusy(true);
    setError("");
    setAiMsg("");
    try {
      const res = await api(`/api/ideas/${id}/pricing/ai-suggest`, {
        method: "POST",
        body: { preferred_kind: modelKind },
      });
      if (!res.available) {
        if (offers.length === 0 && modelCfg.presets?.length) {
          applyPreset(modelCfg.presets[0]);
        }
        setAiMsg(
          `${res.message || "AI suggestions are unavailable right now."} ${
            offers.length === 0 ? "Loaded an offline example preset instead." : ""
          }`.trim(),
        );
        return;
      }
      const nextKind = PRICING_MODELS[res.model_kind] ? res.model_kind : modelKind;
      const nextCfg = getModelConfig(nextKind);
      const nextOffers = (res.offers || []).map((o) => ({
        name: o.name || "",
        price: String(o.price ?? 0),
        cost_per_unit: String(o.cost_per_unit ?? 0),
        units_per_pack: o.units_per_pack != null ? String(o.units_per_pack) : undefined,
        take_rate_pct: o.take_rate_pct != null ? String(o.take_rate_pct) : undefined,
        billing: o.billing || nextCfg.unitOptions?.[0] || "",
        summary: o.summary || "",
      }));
      const nextStartup = res.startup_items || [];
      const nextMonthly =
        res.suggested_fixed_monthly_cost != null || res.suggested_monthly_growth != null
          ? {
              fixed: res.suggested_fixed_monthly_cost,
              growth: res.suggested_monthly_growth,
            }
          : null;
      const nextRecs = Array.isArray(res.recommended_models) ? res.recommended_models : [];
      const nextCap = res.capacity_per_month ?? null;

      setModelKind(nextKind);
      setAiStartupSuggestions(nextStartup);
      setAiMonthlySuggestion(nextMonthly);
      setRecommendedModels(nextRecs);
      setAiCapacity(nextCap);
      updateOffers(nextOffers, {
        modelKind: nextKind,
        targetKind: nextKind,
        aiStartupSuggestions: nextStartup,
        aiMonthlySuggestion: nextMonthly,
        recommendedModels: nextRecs,
        aiCapacity: nextCap,
      });

      const firstPaidOffer = nextOffers
        .map((o) => nextCfg.toForecast(o, extrasByKind[nextKind] || nextCfg.defaultExtras))
        .find((m) => m.price > 0);
      if (firstPaidOffer) {
        setFinalPrice(String(firstPaidOffer.price));
        setCostPerUnit(String(firstPaidOffer.cost));
      }
      if (nextStartup.length) {
        applyAiStartupCosts(nextStartup);
      }
      if (nextMonthly) {
        if (nextMonthly.fixed != null) {
          setFixedMonthlyCost(String((Number(nextMonthly.fixed) || 0) + step3bMonthly));
        }
        if (nextMonthly.growth != null && Number(nextMonthly.growth) > 0) {
          setMonthlyGrowth(String(nextMonthly.growth));
        }
      }
      setAiMsg(
        `AI generated ${nextOffers.length} ${nextCfg.nouns} and ${nextStartup.length} start-up costs. Edit any number freely.`,
      );
    } catch (e) {
      if (offers.length === 0 && modelCfg.presets?.length) {
        applyPreset(modelCfg.presets[0]);
      }
      setError(e.message);
    } finally {
      setAiBusy(false);
    }
  };

  const applyScenario = (name) => {
    setMsg("");
    setError("");
    const primaryPaid = paidOffers[0]?.mapped;
    const highestPaid = paidOffers.reduce(
      (best, cur) => (cur.mapped.price > (best?.price || 0) ? cur.mapped : best),
      null,
    );
    const lowestPaid = paidOffers.reduce(
      (low, cur) => (!low || cur.mapped.price < low.price ? cur.mapped : low),
      null,
    );

    const basePrice =
      step2Snapshot?.price > 0
        ? step2Snapshot.price
        : primaryPaid?.price || 250;
    const baseCost =
      step2Snapshot?.cost != null
        ? step2Snapshot.cost
        : primaryPaid?.cost ?? 150;
    const baseGrowth =
      step2Snapshot?.customers && step2Snapshot?.buyShare
        ? Math.max(1, Math.round((step2Snapshot.customers * step2Snapshot.buyShare) / 100))
        : aiMonthlySuggestion?.growth || 40;
    const baseFixed =
      (aiMonthlySuggestion?.fixed != null ? Number(aiMonthlySuggestion.fixed) : 25000) + step3bMonthly;
    const baseOwnerItems = aiStartupSuggestions.length
      ? aiStartupSuggestions.map((it) => ({ item: it.item, amount: String(it.amount), source: "Owner" }))
      : (startupItems || []).filter((it) => it.source !== "Stand out").length
        ? (startupItems || []).filter((it) => it.source !== "Stand out")
        : DEMO_STARTUP_ITEMS.map((it) => ({ item: it.item, amount: String(it.amount), source: it.source }));
    const step4Rows = step3bItems.map((it) => ({ item: it.item, amount: String(it.amount), source: "Stand out" }));

    if (name === "Your baseline") {
      setQualityOption("standard");
      setFinalPrice(String(basePrice));
      setCostPerUnit(String(baseCost));
      setFixedMonthlyCost(String(baseFixed));
      setMonthlyGrowth(String(baseGrowth));
      setStartupItems([...baseOwnerItems, ...step4Rows]);
      setMsg("Loaded your Step 2 estimates + Step 4 Stand out costs.");
    } else if (name === "With Stand out costs") {
      setQualityOption("standard");
      setFinalPrice(String(basePrice));
      setCostPerUnit(String(baseCost));
      setFixedMonthlyCost(String(baseFixed));
      setMonthlyGrowth(String(baseGrowth));
      setStartupItems([...baseOwnerItems, ...step4Rows]);
      setMsg("Applied base plan with all Step 4 Stand out costs included.");
    } else if (name === "Optimistic growth") {
      setQualityOption("premium");
      setFinalPrice(String(highestPaid?.price > basePrice ? highestPaid.price : Math.round(basePrice * 1.3)));
      setCostPerUnit(String(highestPaid?.price > basePrice ? highestPaid.cost : baseCost));
      setFixedMonthlyCost(String(baseFixed));
      setMonthlyGrowth(String(Math.max(2, Math.round(baseGrowth * 1.5))));
      setStartupItems([...baseOwnerItems, ...step4Rows]);
      setMsg("Testing higher tier/price with 50% faster monthly growth.");
    } else if (name === "Slow start") {
      setQualityOption("budget");
      setFinalPrice(String(lowestPaid?.price > 0 && lowestPaid.price < basePrice ? lowestPaid.price : basePrice));
      setCostPerUnit(String(Math.round(baseCost * 1.25)));
      setFixedMonthlyCost(String(baseFixed));
      setMonthlyGrowth(String(Math.max(1, Math.round(baseGrowth * 0.5))));
      setStartupItems([...baseOwnerItems, ...step4Rows]);
      setMsg("Testing lower conversion (50% slower growth) and +25% higher unit cost.");
    } else if (name === "Break-even impossible") {
      const lowPrice = Math.max(50, Math.round(basePrice * 0.5));
      setQualityOption("budget");
      setFinalPrice(String(lowPrice));
      setCostPerUnit(String(lowPrice + Math.max(20, Math.round(lowPrice * 0.2))));
      setMsg("Testing loss per unit (price below cost) — break-even becomes impossible.");
    }
  };

  const updateStartup = (idx, key, val) => {
    setStartupItems((prev) => prev.map((r, i) => (i === idx ? { ...r, [key]: val } : r)));
  };

  const addStartupRow = () => {
    setStartupItems((prev) => [...prev, { item: "", amount: "0", source: "Owner" }]);
  };

  const removeStartupRow = (idx) => {
    setStartupItems((prev) => prev.filter((_, i) => i !== idx));
  };

  const save = async () => {
    setError("");
    setMsg("");
    const price = Number(finalPrice);
    const cost = Number(costPerUnit);
    const fixed = Number(fixedMonthlyCost) || 0;
    const growth = Number(monthlyGrowth);
    if (!Number.isFinite(price) || price <= 0) {
      setError("Final price must be greater than 0.");
      return false;
    }
    if (!Number.isFinite(cost) || cost < 0) {
      setError("Cost per unit must be 0 or more.");
      return false;
    }
    if (!Number.isFinite(growth) || growth < 1) {
      setError("Monthly growth must be at least 1 customer.");
      return false;
    }
    const cleanItems = startupItems
      .filter((it) => it.item.trim().length > 0)
      .map((it) => ({
        item: it.item.trim(),
        amount: Math.max(0, Number(it.amount) || 0),
        source: it.source || "Owner",
      }));

    setBusy(true);
    try {
      const saved = await api(`/api/ideas/${id}/pricing`, {
        method: "POST",
        body: {
          quality_option: qualityOption,
          pricing_model: modelKind,
          model_extras: {
            ...modelExtras,
            ...(monthlyCapacity ? { monthlyCapacity } : {}),
          },
          final_price: price,
          cost_per_unit: cost,
          fixed_monthly_cost: Math.max(0, fixed),
          monthly_growth: growth,
          startup_items: cleanItems,
        },
      });
      setStartupItems(
        saved.startup_items.map((it) => ({
          item: it.item,
          amount: String(it.amount),
          source: it.source || "Owner",
        })),
      );
      setMsg(
        saved.impossible
          ? "Saved. Break-even is impossible at this price."
          : `Saved. Break-even ${saved.break_even_units} units, money needed ₹${formatInr(saved.cash_needed)}.`,
      );
      return true;
    } catch (e) {
      setError(e.message);
      return false;
    } finally {
      setBusy(false);
    }
  };

  const next = async () => {
    if (await save()) nav(`/ideas/${id}/expenses`);
  };

  if (error && !startupItems) return <StepError id={id} current={5} error={error} />;
  if (!startupItems) return <p className="p-6 text-sm text-[#737373]">Loading...</p>;

  const displayMonths = res && !res.impossible
    ? res.timeline.slice(0, Math.min(36, Math.max(12, res.paybackMonth || 12)))
    : [];

  return (
    <div className="mx-auto max-w-[1120px] px-4 py-6 sm:px-6 sm:py-8">
      <StepBar id={id} current={5} />
      <PriceThreadBanner
        ideaId={id}
        currentStep={5}
        activePrice={finalPrice}
        pricingModel={modelKind}
        onSyncPrice={(p, c) => {
          setFinalPrice(String(p));
          if (c != null && Number(c) >= 0) setCostPerUnit(String(c));
        }}
      />
      <p className="text-xs font-semibold uppercase tracking-wide text-[#DC2626]">{title}</p>
      <h1 className="mb-6 mt-0.5 text-2xl font-bold tracking-tight text-[#171717] sm:text-3xl">Improve the offer and set your price</h1>

      <div className="grid gap-6 md:grid-cols-[1.2fr_1fr]">
        <div className="space-y-5">
          <div className={card}>
            <p className="mb-2.5 text-sm font-semibold text-[#171717]">Try a scenario</p>
            <div className="flex flex-wrap gap-2">
              {[
                "Your baseline",
                "Optimistic growth",
                "Slow start",
                "With Stand out costs",
                "Break-even impossible",
              ].map((name) => (
                <button
                  key={name}
                  type="button"
                  onClick={() => applyScenario(name)}
                  className="inline-flex h-8 items-center rounded-lg border border-[#E5E5E5] bg-white px-3 text-xs font-medium text-[#171717] transition-colors hover:border-[#D4D4D4] hover:bg-[#FAFAFA]"
                >
                  {name}
                </button>
              ))}
            </div>
          </div>

          <div className={`${card} space-y-4`}>
            <div className="space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h2 className="text-base font-semibold text-[#171717]">How you charge &amp; make money</h2>
                  <p className="mt-0.5 text-xs text-[#737373]">
                    Pick your pricing model — recurring tiers, main products, or upfront making capital sold per license/copy — and generate tailored pricing and costs.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowModelHelp((v) => !v)}
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] px-3 text-xs font-medium text-[#525252] transition-colors hover:border-[#D4D4D4] hover:text-[#171717]"
                >
                  <HelpCircle className="h-3.5 w-3.5 text-[#DC2626]" />
                  <span>{showModelHelp ? "Hide guide" : "How this works"}</span>
                </button>
              </div>

              {showModelHelp && (
                <div className="space-y-2 rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] p-3.5 text-xs text-[#525252]">
                  <p className="font-semibold text-[#171717]">Inside “How you charge &amp; make money”</p>
                  <ul className="list-disc space-y-1 pl-4">
                    <li>
                      <strong className="text-[#171717]">Eight models in four families:</strong>{" "}
                      Pay every month (<em>Tiers</em>, <em>Projects &amp; retainers</em>), pay once (<em>Main products</em>, <em>Digital downloads &amp; copies</em>), pay per use (<em>Services &amp; sessions</em>, <em>Usage &amp; credit packs</em>, <em>Rentals &amp; equipment</em>), and take a cut (<em>Marketplace &amp; commission</em>).
                    </li>
                    <li>
                      <strong className="text-[#171717]">Inputs, presets &amp; capacity:</strong> Edit each item’s fields or click an offline example preset (music, product, service) with no AI call needed. Models with capacity limits (<em>Projects</em>, <em>Services</em>, <em>Rentals</em>) also check whether demand exceeds your monthly capacity; <em>Usage</em> and <em>Commission</em> automatically map pack breakage and take rate into unit profit.
                    </li>
                    <li>
                      <strong className="text-[#171717]">What is stored:</strong> Draft items, model extras, and AI presets auto-save per idea in your browser; clicking <strong>Save</strong> stores your forecast numbers, <code>pricing_model</code>, <code>model_extras</code>, and Start-up costs in the database.
                    </li>
                    <li>
                      <strong className="text-[#171717]">What AI reads &amp; validates:</strong> Sends Step 1 idea context, Step 2 estimates, Step 3 competitor prices, and Step 4 improvements to Gemini with model-specific rules, clamps bad numbers server-side (digital copy delivery cost ≤10%, commission 5%–30%, positive margins), and highlights the top 2 recommended models.
                    </li>
                  </ul>
                </div>
              )}

              <div className="space-y-3">
                {MODEL_FAMILIES.map((fam) => {
                  const famModels = Object.values(PRICING_MODELS).filter((m) => m.family === fam.key);
                  return (
                    <div key={fam.key} className="space-y-1.5">
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="text-[11px] font-bold uppercase tracking-wide text-[#737373]">
                          {fam.label}
                        </span>
                        <span className="text-[11px] text-[#A3A3A3]">{fam.desc}</span>
                      </div>
                      <div className="grid gap-2.5 sm:grid-cols-2">
                        {famModels.map((m) => {
                          const selected = modelKind === m.id;
                          const rec = recommendedModels.find((r) => r.kind === m.id);
                          return (
                            <button
                              key={m.id}
                              type="button"
                              onClick={() => {
                                setModelKind(m.id);
                                saveBuilderState({ modelKind: m.id });
                              }}
                              className={`rounded-lg border p-3 text-left transition-colors ${
                                selected
                                  ? "border-[#DC2626] bg-[#FEE2E2]/60"
                                  : "border-[#E5E5E5] bg-[#FAFAFA] hover:border-[#D4D4D4] hover:bg-white"
                              }`}
                            >
                              <div className="flex flex-wrap items-center justify-between gap-1">
                                <span className={`text-xs font-semibold ${selected ? "text-[#991B1B]" : "text-[#171717]"}`}>
                                  {m.label}
                                </span>
                                {rec && (
                                  <span
                                    title={rec.reason || "Recommended by AI"}
                                    className="rounded-full bg-[#DCFCE7] px-2 py-0.5 text-[10px] font-semibold text-[#15803D]"
                                  >
                                    Recommended
                                  </span>
                                )}
                              </div>
                              <p className="mt-0.5 text-[11px] text-[#737373]">{m.bestFor}</p>
                              {rec?.reason && (
                                <p className="mt-1 text-[10px] font-medium text-[#16A34A]">{rec.reason}</p>
                              )}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E5E5E5] pt-3">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] font-semibold text-[#737373]">Try preset:</span>
                  {modelCfg.presets.map((pr) => (
                    <button
                      key={pr.label}
                      type="button"
                      onClick={() => applyPreset(pr)}
                      className="rounded-md border border-[#E5E5E5] bg-white px-2.5 py-1 text-[11px] font-medium text-[#171717] hover:border-[#D4D4D4] hover:bg-[#FAFAFA]"
                    >
                      {pr.label}
                    </button>
                  ))}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={suggestWithAi}
                    disabled={aiBusy}
                    className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#DC2626] px-3 text-xs font-semibold text-white transition-colors hover:bg-[#991B1B] disabled:opacity-50"
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    <span>{aiBusy ? "Generating..." : `Generate ${modelCfg.nouns} & costs with AI`}</span>
                  </button>
                  <button
                    type="button"
                    onClick={addOfferRow}
                    disabled={offers.length >= (modelCfg.maxOffers || 6)}
                    className="inline-flex h-8 items-center gap-1 rounded-lg border border-[#DC2626] bg-white px-3 text-xs font-semibold text-[#DC2626] transition-colors hover:bg-[#FEE2E2]/50 disabled:opacity-50"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>Add {modelCfg.noun}</span>
                  </button>
                </div>
              </div>
            </div>

            {modelCfg.extraFields?.length > 0 && (
              <div className="rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] p-3.5">
                <div className="grid gap-3 sm:grid-cols-2">
                  {modelCfg.extraFields.map((ef) => (
                    <label key={ef.key} className="block text-[11px] font-medium text-[#525252]">
                      {ef.label}
                      <input
                        type="number"
                        min={ef.min}
                        max={ef.max}
                        step={ef.step || 1}
                        className="mt-1 h-9 w-full rounded-lg border border-[#D4D4D4] bg-white px-2.5 text-sm font-semibold text-[#171717] focus:border-[#DC2626]"
                        value={modelExtras[ef.key] ?? ""}
                        onChange={(e) => updateExtraField(ef.key, e.target.value)}
                      />
                    </label>
                  ))}
                </div>
                {monthlyCapacity !== null && (
                  <p className="mt-2 text-xs text-[#737373]">
                    Estimated monthly capacity: <strong className="text-[#171717]">{formatInr(monthlyCapacity)} {modelCfg.nouns}/mo</strong>
                  </p>
                )}
              </div>
            )}

            <p className="rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] px-3.5 py-2.5 text-xs text-[#737373]">
              <strong className="text-[#171717]">Start-up note:</strong> {modelCfg.startupHint}
            </p>

            {aiMsg && (
              <p className="rounded-lg border border-[#FECACA] bg-[#FEE2E2]/60 px-3 py-2 text-xs font-medium text-[#991B1B]">{aiMsg}</p>
            )}

            {offers.length > 0 ? (
              <div className="space-y-3">
                {offers.map((row, idx) => (
                  <OfferCard
                    key={idx}
                    row={row}
                    idx={idx}
                    modelCfg={modelCfg}
                    modelExtras={modelExtras}
                    finalPrice={finalPrice}
                    costPerUnit={costPerUnit}
                    onChangeField={updateOfferField}
                    onUseForecast={applyOfferToForecast}
                    onRemove={removeOfferRow}
                  />
                ))}

                {blendedOffer && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] px-3.5 py-2.5 text-xs">
                    <span className="text-[#737373]">
                      Blended average across {paidOffers.length} paid {modelCfg.nouns}:{" "}
                      <strong className="text-[#171717]">
                        ₹{formatInr(blendedOffer.price)} price · ₹{formatInr(blendedOffer.cost)} cost
                      </strong>
                    </span>
                    <button
                      type="button"
                      onClick={() => applyOfferToForecast(blendedOffer.price, blendedOffer.cost)}
                      className="rounded-md border border-[#DC2626] bg-white px-2.5 py-1 font-semibold text-[#DC2626] hover:bg-[#FEE2E2]/50"
                    >
                      Use blended average
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <p className="rounded-lg border border-dashed border-[#D4D4D4] bg-[#FAFAFA] p-4 text-xs text-[#737373]">
                Click <strong className="text-[#171717]">Generate {modelCfg.nouns} &amp; costs with AI</strong>, pick an example preset above, or click <strong className="text-[#171717]">Add {modelCfg.noun}</strong> to set up <strong className="text-[#171717]">{modelCfg.label}</strong> for <strong className="text-[#171717]">{title}</strong>.
              </p>
            )}

            {aiMonthlySuggestion && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#FECACA] bg-[#FEE2E2]/50 px-3.5 py-2.5 text-xs">
                <span className="text-[#525252]">
                  AI monthly baseline:{" "}
                  <strong className="text-[#171717]">
                    ₹{formatInr((aiMonthlySuggestion.fixed || 0) + step3bMonthly)}/mo overhead · {aiMonthlySuggestion.growth || 0} new/mo
                  </strong>
                </span>
                <button
                  type="button"
                  onClick={() => applyAiMonthlyNumbers()}
                  className="rounded-md border border-[#DC2626] bg-white px-2.5 py-1 font-semibold text-[#DC2626] hover:bg-[#FEE2E2]"
                >
                  Apply monthly estimates
                </button>
              </div>
            )}
          </div>

          <div className={`${card} space-y-3`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-semibold text-[#171717]">Price and monthly numbers</h2>
              <span className="rounded-full border border-[#E5E5E5] bg-[#FAFAFA] px-2.5 py-0.5 text-[11px] font-medium text-[#525252]">
                Rate basis: {unitLabelForModel(revenueModel, modelKind)}
              </span>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="text-sm font-medium text-[#171717]">
                Final selling price ({unitLabelForModel(revenueModel, modelKind)}, ₹)
                <input
                  type="number"
                  min="1"
                  placeholder="e.g. 250"
                  className={box}
                  value={finalPrice}
                  onChange={(e) => setFinalPrice(e.target.value)}
                />
              </label>
              <label className="text-sm font-medium text-[#171717]">
                Direct cost ({unitLabelForModel(revenueModel, modelKind)}, ₹)
                <input
                  type="number"
                  min="0"
                  placeholder="e.g. 120"
                  className={box}
                  value={costPerUnit}
                  onChange={(e) => setCostPerUnit(e.target.value)}
                />
              </label>
              <label className="text-sm font-medium text-[#171717]">Fixed monthly cost (₹)
                <input
                  type="number"
                  min="0"
                  placeholder="e.g. 40000"
                  className={box}
                  value={fixedMonthlyCost}
                  onChange={(e) => setFixedMonthlyCost(e.target.value)}
                />
              </label>
              <label className="text-sm font-medium text-[#171717]">New customers each month
                <input
                  type="number"
                  min="1"
                  placeholder="e.g. 40"
                  className={box}
                  value={monthlyGrowth}
                  onChange={(e) => setMonthlyGrowth(e.target.value)}
                />
                <span className="mt-1 block text-[11px] font-normal text-[#737373]">{modelCfg.growthMeans}</span>
              </label>
            </div>
            {(step3bItems.length > 0 || step3bMonthly > 0) && (
              <p className="text-xs text-[#737373]">
                Step 4 Stand out handoff: {step3bItems.length} one-time item(s) and ₹{formatInr(step3bMonthly)}/month.
              </p>
            )}
          </div>

          <div className={`${card} space-y-3`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-semibold text-[#171717]">Start-up costs</h2>
                <p className="text-xs text-[#737373]">Total start-up cost: <b className="text-[#171717]">₹{formatInr(startupTotal)}</b></p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {aiStartupSuggestions.length > 0 && (
                  <button
                    type="button"
                    onClick={() => applyAiStartupCosts()}
                    className="inline-flex h-8 items-center gap-1 rounded-lg border border-[#FECACA] bg-[#FEE2E2]/70 px-3 text-xs font-semibold text-[#991B1B] hover:bg-[#FEE2E2]"
                  >
                    <Sparkles className="h-3.5 w-3.5 text-[#DC2626]" />
                    <span>Apply AI costs ({aiStartupSuggestions.length})</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={addStartupRow}
                  className="inline-flex h-8 items-center gap-1 rounded-lg border border-[#DC2626] bg-white px-3 text-xs font-semibold text-[#DC2626] hover:bg-[#FEE2E2]/50"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Add item</span>
                </button>
              </div>
            </div>

            <div className="space-y-2">
              {startupItems.map((row, idx) => (
                <div key={idx} className="grid grid-cols-[1.4fr_1fr_auto] items-center gap-2">
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      placeholder="Item name"
                      aria-label={`Startup item ${idx + 1}`}
                      className="h-9 w-full rounded-lg border border-[#D4D4D4] bg-white px-3 text-sm text-[#171717] focus:border-[#DC2626]"
                      value={row.item}
                      onChange={(e) => updateStartup(idx, "item", e.target.value)}
                    />
                    {row.source === "Stand out" && (
                      <span className="shrink-0 rounded-full bg-[#FEE2E2] px-2 py-0.5 text-[11px] font-medium text-[#991B1B]">
                        Stand out
                      </span>
                    )}
                  </div>
                  <input
                    type="number"
                    min="0"
                    aria-label={`Startup amount ${idx + 1}`}
                    className="h-9 w-full rounded-lg border border-[#D4D4D4] bg-white px-3 text-sm text-[#171717] focus:border-[#DC2626]"
                    value={row.amount}
                    onChange={(e) => updateStartup(idx, "amount", e.target.value)}
                  />
                  <button
                    type="button"
                    onClick={() => removeStartupRow(idx)}
                    className="inline-flex items-center gap-1 text-xs font-medium text-[#DC2626] hover:underline"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>Remove</span>
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="space-y-4">
          <div className={card}>
            <div className="mb-3 flex items-center justify-between gap-2">
              <div>
                <h2 className="flex items-center gap-2 text-base font-semibold text-[#171717]">
                  <Target className="h-4 w-4 text-[#DC2626]" />
                  <span>Stay afloat &amp; hit margin target</span>
                </h2>
                <p className="text-xs text-[#737373]">
                  See the price and monthly sales needed to cover ongoing monthly costs plus recover ₹{formatInr(startupTotal)} in upfront making cost.
                </p>
              </div>
            </div>

            <div className="mb-3 grid gap-3 rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] p-3.5 sm:grid-cols-2">
              <label className="block text-xs font-medium text-[#525252]">
                Target gross margin ({marginPlanner.mPct}%)
                <input
                  type="range"
                  min="10"
                  max="95"
                  step="5"
                  aria-label="Target gross margin percent"
                  className="mt-2 w-full cursor-pointer accent-[#DC2626]"
                  value={marginPlanner.mPct}
                  onChange={(e) => setTargetMarginPct(e.target.value)}
                />
              </label>
              <div>
                <p className="text-xs font-medium text-[#525252]">Recover ₹{formatInr(startupTotal)} within</p>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {[6, 12, 18, 24].map((mo) => (
                    <button
                      key={mo}
                      type="button"
                      onClick={() => setTargetMonths(mo)}
                      className={`rounded-md px-2.5 py-1 text-xs font-semibold transition-colors ${
                        marginPlanner.months === mo
                          ? "bg-[#DC2626] text-white"
                          : "border border-[#E5E5E5] bg-white text-[#525252] hover:bg-[#FAFAFA]"
                      }`}
                    >
                      {mo} mo
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="grid gap-3 text-xs sm:grid-cols-2">
              <div className="rounded-lg border border-[#E5E5E5] bg-white p-3">
                <p className="text-[#737373]">Current gross margin</p>
                <p className={`mt-0.5 text-lg font-bold ${marginPlanner.currentMarginPct >= marginPlanner.mPct ? "text-[#16A34A]" : "text-[#DC2626]"}`}>
                  {marginPlanner.currentMarginPct}%
                </p>
                <p className="mt-0.5 text-[11px] text-[#737373]">
                  To hit {marginPlanner.mPct}% on ₹{formatInr(Number(costPerUnit) || 0)} unit cost:
                </p>
                <button
                  type="button"
                  onClick={() => setFinalPrice(String(marginPlanner.marginPrice))}
                  className="mt-2 rounded-md border border-[#DC2626] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#DC2626] hover:bg-[#FEE2E2]/50"
                >
                  Use ₹{formatInr(marginPlanner.marginPrice)} price
                </button>
              </div>

              <div className="rounded-lg border border-[#E5E5E5] bg-white p-3">
                <p className="text-[#737373]">Price to recover in {marginPlanner.months} mo</p>
                <p className="mt-0.5 text-lg font-bold text-[#171717]">
                  ₹{formatInr(marginPlanner.priceToRecover)}
                </p>
                <p className="mt-0.5 text-[11px] text-[#737373]">
                  {(() => {
                    const mg = Math.max(1, Number(monthlyGrowth) || 1);
                    return `At ${formatInr(mg)} ${mg === 1 ? "sale" : "sales"}/mo (covers monthly costs + upfront):`;
                  })()}
                </p>
                <button
                  type="button"
                  onClick={() => setFinalPrice(String(marginPlanner.priceToRecover))}
                  className="mt-2 rounded-md border border-[#16A34A] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#15803D] hover:bg-[#DCFCE7]/50"
                >
                  Set ₹{formatInr(marginPlanner.priceToRecover)} to stay afloat
                </button>
              </div>
            </div>

            {marginPlanner.unitsToStayAfloat !== null && (
              <p className="mt-2.5 text-xs text-[#737373]">
                At ₹{formatInr(Number(finalPrice) || 0)}/unit, you need{" "}
                <strong className="text-[#171717]">
                  {formatInr(marginPlanner.unitsToStayAfloat)} {marginPlanner.unitsToStayAfloat === 1 ? "sale/mo" : "sales/mo"}
                </strong>{" "}
                to cover monthly overhead and{" "}
                <strong className="text-[#171717]">
                  {formatInr(marginPlanner.unitsToRecover)} {marginPlanner.unitsToRecover === 1 ? "sale/mo" : "sales/mo"}
                </strong>{" "}
                to also pay back ₹{formatInr(startupTotal)} in {marginPlanner.months} months.
              </p>
            )}

            {monthlyCapacity !== null && (
              <div className="mt-2.5 space-y-1.5 text-xs">
                <p className="text-[#737373]">
                  Current {modelCfg.label.toLowerCase()} capacity limit:{" "}
                  <strong className="text-[#171717]">{formatInr(monthlyCapacity)}/mo</strong>
                </p>
                {((Number(monthlyGrowth) || 0) > monthlyCapacity ||
                  (marginPlanner.unitsToRecover !== null && marginPlanner.unitsToRecover > monthlyCapacity)) && (
                  <p className="flex items-start gap-1.5 rounded-lg border border-[#FECACA] bg-[#FEE2E2] px-3 py-2 text-[#991B1B]">
                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#DC2626]" />
                    <span>
                      {(Number(monthlyGrowth) || 0) > monthlyCapacity
                        ? `Your planned ${formatInr(Number(monthlyGrowth) || 0)}/mo exceeds your ${formatInr(monthlyCapacity)}/mo capacity — raise prices, hire, or add equipment.`
                        : `Recovering start-up cost in ${marginPlanner.months} months needs ${formatInr(marginPlanner.unitsToRecover)}/mo, which exceeds your ${formatInr(monthlyCapacity)}/mo capacity — raise prices or expand capacity.`}
                    </span>
                  </p>
                )}
              </div>
            )}
          </div>

          {res.impossible ? (
            <div className="rounded-xl border border-[#DC2626] bg-[#FEE2E2] p-5 text-[#991B1B]">
              <h2 className="flex items-center gap-2 font-bold text-[#DC2626]">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                <span>Break-even impossible</span>
              </h2>
              <p className="mt-1 text-sm">{res.message}</p>
              <p className="mt-2 text-xs">
                Profit per unit is ₹{formatInr(res.profitPerUnit)}. Raise your price above cost per unit to calculate a profit timeline.
              </p>
            </div>
          ) : (
            <>
              <div className={card}>
                <h2 className="mb-3 text-base font-semibold text-[#171717]">Profit and payback summary</h2>
                <div className="grid grid-cols-2 gap-3">
                  <div className="rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] p-3">
                    <p className="text-xs text-[#737373]">Break-even</p>
                    <p className="mt-0.5 text-2xl font-bold text-[#171717]" aria-label="Break-even units">
                      {formatInr(res.breakEvenUnits)} units
                    </p>
                    <p className={`text-xs font-medium ${res.profitPerUnit > 0 ? "text-[#16A34A]" : "text-[#DC2626]"}`}>
                      Profit/unit ₹{formatInr(res.profitPerUnit)}
                    </p>
                  </div>
                  <div className="rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] p-3">
                    <p className="text-xs text-[#737373]">First profit</p>
                    <p
                      className={`mt-0.5 text-2xl font-bold ${res.firstProfitMonth ? "text-[#16A34A]" : "text-[#DC2626]"}`}
                      aria-label="First profit month"
                    >
                      {res.firstProfitMonth ? `Month ${res.firstProfitMonth}` : "Not within 3 years"}
                    </p>
                  </div>
                  <div className="rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] p-3">
                    <p className="text-xs text-[#737373]">Payback</p>
                    <p
                      className={`mt-0.5 text-2xl font-bold ${res.paybackMonth ? "text-[#16A34A]" : "text-[#DC2626]"}`}
                      aria-label="Payback month"
                    >
                      {res.paybackMonth ? `Month ${res.paybackMonth}` : "Not within 3 years"}
                    </p>
                  </div>
                  <div className="rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] p-3">
                    <p className="text-xs text-[#737373]">Money needed</p>
                    <p className="mt-0.5 text-2xl font-bold text-[#171717]" aria-label="Money needed">
                      ₹{formatInr(res.cashNeeded)}
                    </p>
                    <p className="text-xs text-[#737373]">Start-up + pre-profit losses</p>
                  </div>
                </div>
              </div>

              <div className={card}>
                <div className="mb-3 flex items-center justify-between gap-2">
                  <div>
                    <h2 className="flex items-center gap-2 text-base font-semibold text-[#171717]">
                      <ShieldAlert className="h-4 w-4 text-[#DC2626]" />
                      <span>Cash runway sensitivity</span>
                    </h2>
                    <p className="text-xs text-[#737373]">
                      Best, realistic, and stress-tested scenarios if growth slows by 50% or fixed costs rise 20%.
                    </p>
                  </div>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-[#E5E5E5] uppercase tracking-wide text-[#737373]">
                      <tr>
                        <th className="pb-2">Scenario</th>
                        <th className="pb-2">First profit</th>
                        <th className="pb-2">Payback</th>
                        <th className="pb-2 text-right">Money needed</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E5E5E5]">
                      {sensitivity.map((sc) => {
                        const rowTone =
                          sc.key === "best"
                            ? "text-[#16A34A] font-semibold"
                            : sc.key === "worst"
                              ? "text-[#DC2626] font-semibold"
                              : sc.key === "realistic"
                                ? "font-bold text-[#171717] bg-[#FAFAFA]"
                                : "text-[#171717]";
                        return (
                          <tr key={sc.key} className={rowTone}>
                            <td className="py-2.5 pr-2">
                              <div>{sc.label}</div>
                              <div className="text-[11px] font-normal text-[#737373]">{sc.note}</div>
                            </td>
                            <td className="py-2.5">{sc.firstProfitMonth ? `Month ${sc.firstProfitMonth}` : "Not within 3 yrs"}</td>
                            <td className="py-2.5">{sc.paybackMonth ? `Month ${sc.paybackMonth}` : "Not within 3 yrs"}</td>
                            <td className="py-2.5 text-right">₹{formatInr(sc.cashNeeded)}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

              {monteCarlo && (
                <div className={card}>
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h2 className="flex items-center gap-2 text-base font-semibold text-[#171717]">
                        <Target className="h-4 w-4 text-[#DC2626]" />
                        <span>Monte Carlo cash-flow risk ({monteCarlo.trials.toLocaleString()} runs)</span>
                      </h2>
                      <p className="text-xs text-[#737373]">
                        Simulates ±25% demand &amp; ±8% cost variance across 36 months to quantify runway risk.
                      </p>
                    </div>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                        monteCarlo.riskLabel === "Low financial risk"
                          ? "bg-[#DCFCE7] text-[#15803D]"
                          : monteCarlo.riskLabel === "Moderate execution risk"
                            ? "bg-[#FEF3C7] text-[#B45309]"
                            : "bg-[#FEE2E2] text-[#991B1B]"
                      }`}
                    >
                      {monteCarlo.riskLabel}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-2.5 text-xs sm:grid-cols-4">
                    <div className="rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] p-2.5">
                      <p className="text-[#737373]">12m profit prob.</p>
                      <p className="mt-0.5 text-base font-bold text-[#171717]">{monteCarlo.breakEvenProb12m}%</p>
                    </div>
                    <div className="rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] p-2.5">
                      <p className="text-[#737373]">24m payback prob.</p>
                      <p className={`mt-0.5 text-base font-bold ${monteCarlo.paybackProb24m >= 60 ? "text-[#16A34A]" : "text-[#DC2626]"}`}>
                        {monteCarlo.paybackProb24m}%
                      </p>
                    </div>
                    <div className="rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] p-2.5">
                      <p className="text-[#737373]">Budget overrun risk</p>
                      <p className={`mt-0.5 text-base font-bold ${monteCarlo.runwayRiskPct <= 25 ? "text-[#16A34A]" : "text-[#DC2626]"}`}>
                        {monteCarlo.runwayRiskPct}%
                      </p>
                    </div>
                    <div className="rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] p-2.5">
                      <p className="text-[#737373]">Safe cash buffer (P90)</p>
                      <p className="mt-0.5 text-base font-bold text-[#171717]">₹{formatInr(monteCarlo.recommendedCashBuffer)}</p>
                    </div>
                  </div>

                  <div className="mt-3 rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] px-3 py-2 text-[11px] text-[#525252]">
                    <span className="font-semibold text-[#171717]">Month-24 Net Cash Range:</span>{" "}
                    Downside (P10): <strong className={monteCarlo.p10Cash24m >= 0 ? "text-[#16A34A]" : "text-[#DC2626]"}>₹{formatInr(monteCarlo.p10Cash24m)}</strong> ·{" "}
                    Median (P50): <strong className="text-[#171717]">₹{formatInr(monteCarlo.p50Cash24m)}</strong> ·{" "}
                    Upside (P90): <strong className="text-[#16A34A]">₹{formatInr(monteCarlo.p90Cash24m)}</strong>
                  </div>
                </div>
              )}

              <div className={card}>
                <h2 className="mb-2 text-base font-semibold text-[#171717]">Month-by-month timeline</h2>
                <div className="max-h-72 overflow-y-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-[#E5E5E5] uppercase tracking-wide text-[#737373]">
                      <tr>
                        <th className="pb-2">Month</th>
                        <th className="pb-2">Units</th>
                        <th className="pb-2">Monthly profit</th>
                        <th className="pb-2 text-right">Net position</th>
                      </tr>
                    </thead>
                    <tbody>
                      {displayMonths.map((pt) => (
                        <tr key={pt.month} className="border-t border-[#E5E5E5]">
                          <td className="py-2 font-medium text-[#171717]">M{pt.month}</td>
                          <td className="py-2 text-[#525252]">{formatInr(pt.units)}</td>
                          <td className={`py-2 font-medium ${pt.monthlyProfit >= 0 ? "text-[#16A34A]" : "text-[#DC2626]"}`}>
                            ₹{formatInr(pt.monthlyProfit)}
                          </td>
                          <td className={`py-2 text-right font-medium ${pt.cumulativeNet >= 0 ? "text-[#16A34A]" : "text-[#DC2626]"}`}>
                            ₹{formatInr(pt.cumulativeNet)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}

          {error && <p className="text-sm font-medium text-[#DC2626]">{error}</p>}
          {msg && <p className="text-sm font-medium text-[#16A34A]">{msg}</p>}

          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              onClick={save}
              disabled={busy}
              className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-[#DC2626] bg-white px-4 text-sm font-semibold text-[#DC2626] transition-colors hover:bg-[#FEE2E2]/50 disabled:opacity-50"
            >
              <Save className="h-4 w-4" />
              <span>{busy ? "Saving..." : "Save"}</span>
            </button>
            <button
              type="button"
              onClick={next}
              disabled={busy}
              className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-[#DC2626] px-5 text-sm font-semibold text-white shadow-[0_1px_2px_rgba(220,38,38,0.2)] transition-colors hover:bg-[#991B1B] disabled:opacity-50"
            >
              <span>Next: expenses &amp; team</span>
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

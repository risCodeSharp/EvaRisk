import { useEffect, useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import {
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCircle2,
  ExternalLink,
  Globe,
  Pencil,
  Plus,
  Save,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import StepBar from "../components/StepBar";
import StepError from "../components/StepError";
import PriceThreadBanner from "../components/PriceThreadBanner";
import { api } from "../lib/api";
import {
  DELIVERY_OPTIONS,
  FRESHNESS_OPTIONS,
  LOCAL_OPTIONS,
  compareCompetitors,
  resolveCriteria,
  toBool,
  toInt,
  toNum,
} from "../lib/compare";

const MAX_OFFER_CAP = 10_000_000;
const OFFER_SCALES = [5000, 25000, 100000, 1000000, MAX_OFFER_CAP];

const BLANK_ROW = () => ({
  name: "",
  website_url: "",
  price: "",
  freshness_level: "",
  delivery_level: "",
  local_sourcing: "",
  features: [],
  notes: "",
});

const labelOf = (options, val) => options.find(([v]) => v === String(val ?? ""))?.[1] || "";

const EMPTY_OFFER = () => ({
  price: "",
  price_max: "",
  freshness_level: "",
  delivery_level: "",
  local_sourcing: "",
});

const DEMO = {
  competitors: [
    { name: "Market stalls", website_url: "", price: "120", freshness_level: "2", delivery_level: "1", local_sourcing: "true" },
    { name: "Grocery apps", website_url: "", price: "200", freshness_level: "1", delivery_level: "3", local_sourcing: "false" },
    { name: "Farm vendors", website_url: "", price: "180", freshness_level: "2", delivery_level: "1", local_sourcing: "true" },
  ],
  offer: { price: "250", freshness_level: "3", delivery_level: "2", local_sourcing: "true" },
};

const CLAIMS_CHECK = {
  competitors: DEMO.competitors,
  offer: { price: "80", freshness_level: "3", delivery_level: "2", local_sourcing: "true" },
};

const card = "rounded-xl border border-[#E5E5E5] bg-white p-5 sm:p-6 shadow-[0_1px_2px_rgba(0,0,0,0.03)]";
const box = "mt-1.5 h-10 w-full rounded-lg border border-[#D4D4D4] bg-white px-3 text-sm text-[#171717] placeholder:text-[#A3A3A3] transition-colors focus:border-[#DC2626]";

const STATUS_STYLE = {
  win: { label: "Win", cls: "bg-[#DCFCE7] text-[#15803D]" },
  equal: { label: "Equal", cls: "bg-[#FEF3C7] text-[#B45309]" },
  loss: { label: "Loss", cls: "bg-[#FEE2E2] text-[#991B1B]" },
  not_filled: { label: "Not filled", cls: "bg-[#F5F5F5] text-[#737373]" },
};

const VERDICT_STYLE = {
  "Strong edge": "bg-[#DCFCE7] text-[#15803D]",
  "Even match": "bg-[#FEF3C7] text-[#B45309]",
  "Hard to compete": "bg-[#FEE2E2] text-[#991B1B]",
  "Check your claims": "bg-[#FEE2E2] text-[#991B1B]",
  "Not enough data": "bg-[#F5F5F5] text-[#737373]",
};

function toFormRow(c) {
  return {
    name: c.name || "",
    website_url: c.website_url || "",
    price: c.price !== null && c.price !== undefined ? String(c.price) : "",
    price_max: c.price_max !== null && c.price_max !== undefined ? String(c.price_max) : "",
    freshness_level: c.freshness_level ? String(c.freshness_level) : "",
    delivery_level: c.delivery_level ? String(c.delivery_level) : "",
    local_sourcing:
      c.local_sourcing === true ? "true" : c.local_sourcing === false ? "false" : "",
    features: Array.isArray(c.features) ? c.features : [],
    notes: c.notes || "",
  };
}

function toPayloadRow(c) {
  return {
    name: c.name.trim() || null,
    website_url: c.website_url.trim() || null,
    price: toNum(c.price),
    freshness_level: toInt(c.freshness_level),
    delivery_level: toInt(c.delivery_level),
    local_sourcing: toBool(c.local_sourcing),
    features: (c.features || []).map((f) => f.trim()).filter(Boolean),
    notes: (c.notes || "").trim() || null,
  };
}

function toPayloadOffer(o) {
  return {
    price: toNum(o.price),
    price_max: toNum(o.price_max),
    freshness_level: toInt(o.freshness_level),
    delivery_level: toInt(o.delivery_level),
    local_sourcing: toBool(o.local_sourcing),
  };
}

export default function Competitors() {
  const { t } = useTranslation();
  const { id } = useParams();
  const nav = useNavigate();

  const [title, setTitle] = useState("");
  const [businessType, setBusinessType] = useState("");
  const [showRatings, setShowRatings] = useState({});
  const [rows, setRows] = useState(null);
  const [offer, setOffer] = useState(EMPTY_OFFER());
  const [offerCeiling, setOfferCeiling] = useState(5000);
  const [readStates, setReadStates] = useState({});
  const [editing, setEditing] = useState({});
  const [newFeatures, setNewFeatures] = useState({});
  const [aiArea, setAiArea] = useState("");
  const [aiDiscoverLoading, setAiDiscoverLoading] = useState(false);
  const [aiDiscovered, setAiDiscovered] = useState(null);
  const [aiRowLoading, setAiRowLoading] = useState({});
  const [aiRowMsg, setAiRowMsg] = useState({});
  const [error, setError] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    (async () => {
      try {
        const [idea, state] = await Promise.all([
          api(`/api/ideas/${id}`),
          api(`/api/ideas/${id}/competitors`),
        ]);
        setTitle(idea.title);
        setBusinessType(idea.business_type || "");
        const areaHint =
          [idea.city, idea.state].filter(Boolean).join(", ") ||
          (idea.reach === "Online anywhere" ? "Online" : "");
        setAiArea(areaHint);
        const loadedRows = state.competitors.length > 0 ? state.competitors.map(toFormRow) : [BLANK_ROW()];
        setRows(loadedRows);
        setEditing(loadedRows.length === 1 && !loadedRows[0].name ? { 0: true } : {});
        const loadedOffer = toFormRow(state.offer || {});
        setOffer(loadedOffer);
        const compMax = Math.max(
          0,
          ...loadedRows.map((r) => Number(r.price) || 0),
          Number(loadedOffer.price) || 0,
          Number(loadedOffer.price_max) || 0,
        );
        const initialScale =
          OFFER_SCALES.find((s) => s >= Math.max(5000, compMax * 1.4)) || MAX_OFFER_CAP;
        setOfferCeiling(initialScale);
      } catch (e) {
        setError(e.message);
      }
    })();
  }, [id]);

  const criteria = useMemo(() => resolveCriteria(businessType), [businessType]);
  const qualityOpts = criteria.freshnessOptions || FRESHNESS_OPTIONS;
  const deliveryOpts = criteria.deliveryOptions || DELIVERY_OPTIONS;
  const localOpts = criteria.localOptions || LOCAL_OPTIONS;

  const cmp = useMemo(
    () => (rows ? compareCompetitors(rows, offer, criteria) : null),
    [rows, offer, criteria],
  );

  const updateRow = (idx, key, value) => {
    setRows((prev) => prev.map((r, i) => (i === idx ? { ...r, [key]: value } : r)));
  };

  const addFeatureToRow = (idx) => {
    const text = (newFeatures[idx] || "").trim();
    if (!text) return;
    setRows((prev) =>
      prev.map((r, i) =>
        i === idx && (r.features || []).length < 12
          ? { ...r, features: [...(r.features || []), text] }
          : r,
      ),
    );
    setNewFeatures((prev) => ({ ...prev, [idx]: "" }));
  };

  const editFeatureInRow = (idx, fIdx, val) => {
    setRows((prev) =>
      prev.map((r, i) =>
        i === idx
          ? { ...r, features: (r.features || []).map((f, j) => (j === fIdx ? val : f)) }
          : r,
      ),
    );
  };

  const deleteFeatureFromRow = (idx, fIdx) => {
    setRows((prev) =>
      prev.map((r, i) =>
        i === idx
          ? { ...r, features: (r.features || []).filter((_, j) => j !== fIdx) }
          : r,
      ),
    );
  };

  const addRow = () => {
    if (rows.length >= 5) return;
    const nextIdx = rows.length;
    setRows((prev) => [...prev, BLANK_ROW()]);
    setEditing((prev) => ({ ...prev, [nextIdx]: true }));
  };

  const removeRow = (idx) => {
    setReadStates({});
    setAiRowMsg({});
    setEditing((prev) => {
      const next = {};
      if (rows.length <= 1) return { 0: true };
      Object.entries(prev).forEach(([k, v]) => {
        const n = Number(k);
        if (n < idx) next[n] = v;
        else if (n > idx) next[n - 1] = v;
      });
      return next;
    });
    setRows((prev) => (prev.length <= 1 ? [BLANK_ROW()] : prev.filter((_, i) => i !== idx)));
  };

  const discoverWithAi = async () => {
    setAiDiscoverLoading(true);
    setError("");
    try {
      const res = await api(`/api/ideas/${id}/competitors/ai-discover`, {
        method: "POST",
        body: { area: aiArea.trim() },
      });
      setAiDiscovered(res);
    } catch (e) {
      setError(e.message || "Could not look up competitors with AI.");
    } finally {
      setAiDiscoverLoading(false);
    }
  };

  const addDiscoveredCompetitor = (item) => {
    const newRow = {
      name: item.name || "",
      website_url: item.website_url || "",
      price: item.price !== null && item.price !== undefined ? String(item.price) : "",
      freshness_level: item.freshness_level ? String(item.freshness_level) : "",
      delivery_level: item.delivery_level ? String(item.delivery_level) : "",
      local_sourcing:
        item.local_sourcing === true ? "true" : item.local_sourcing === false ? "false" : "",
      features: Array.isArray(item.features) ? item.features : [],
      notes: item.notes || "",
    };
    const isRowEmpty = (r) =>
      !r.name.trim() && !r.website_url.trim() && !r.price && !(r.features || []).length;
    const blankIdx = rows.findIndex(isRowEmpty);
    if (blankIdx >= 0) {
      setRows((prev) => prev.map((r, i) => (i === blankIdx ? newRow : r)));
      setEditing((prev) => ({ ...prev, [blankIdx]: false }));
    } else if (rows.length < 5) {
      const idx = rows.length;
      setRows((prev) => [...prev, newRow]);
      setEditing((prev) => ({ ...prev, [idx]: false }));
    }
  };

  const analyzeRowWithAi = async (idx) => {
    const row = rows[idx];
    const name = (row?.name || "").trim();
    if (!name) {
      setAiRowMsg((prev) => ({ ...prev, [idx]: "Enter a competitor name first so AI can inspect its features." }));
      return;
    }
    setAiRowLoading((prev) => ({ ...prev, [idx]: true }));
    setAiRowMsg((prev) => ({ ...prev, [idx]: "" }));
    try {
      const res = await api(`/api/ideas/${id}/competitors/ai-features`, {
        method: "POST",
        body: { name, website_url: (row.website_url || "").trim() || null },
      });
      if (!res.available || !(res.competitors || []).length) {
        setAiRowMsg((prev) => ({ ...prev, [idx]: res.message || "Could not analyze features." }));
        return;
      }
      const ai = res.competitors[0];
      setRows((prev) =>
        prev.map((r, i) =>
          i === idx
            ? {
                ...r,
                website_url: r.website_url || ai.website_url || "",
                price: r.price !== "" ? r.price : ai.price != null ? String(ai.price) : "",
                freshness_level:
                  r.freshness_level || (ai.freshness_level ? String(ai.freshness_level) : ""),
                delivery_level:
                  r.delivery_level || (ai.delivery_level ? String(ai.delivery_level) : ""),
                local_sourcing:
                  r.local_sourcing !== ""
                    ? r.local_sourcing
                    : ai.local_sourcing === true
                      ? "true"
                      : ai.local_sourcing === false
                        ? "false"
                        : "",
                features: ai.features?.length ? ai.features : r.features || [],
                notes: ai.notes || r.notes || "",
              }
            : r,
        ),
      );
      setAiRowMsg((prev) => ({
        ...prev,
        [idx]: "AI loaded features & comparison details. You can edit or delete any item below.",
      }));
    } catch (e) {
      setAiRowMsg((prev) => ({ ...prev, [idx]: e.message || "AI feature lookup failed." }));
    } finally {
      setAiRowLoading((prev) => ({ ...prev, [idx]: false }));
    }
  };

  const readWebsite = async (idx) => {
    const url = (rows[idx]?.website_url || "").trim();
    if (url.length < 4) return;
    setReadStates((prev) => ({ ...prev, [idx]: { loading: true, message: "", prices: [] } }));
    try {
      const res = await api(`/api/ideas/${id}/competitors/read`, {
        method: "POST",
        body: { url },
      });
      if (res.readable && res.title && !rows[idx].name.trim()) {
        updateRow(idx, "name", res.title.slice(0, 120));
      }
      setReadStates((prev) => ({
        ...prev,
        [idx]: {
          loading: false,
          readable: res.readable,
          message: res.message,
          prices: res.prices || [],
        },
      }));
    } catch (e) {
      setReadStates((prev) => ({
        ...prev,
        [idx]: { loading: false, readable: false, message: e.message, prices: [] },
      }));
    }
  };

  const applyScenario = (name) => {
    setMsg("");
    setError("");
    if (name === "Demo data") {
      setRows(DEMO.competitors.map((r) => ({ ...r })));
      setOffer({ ...DEMO.offer });
    } else if (name === "Check your claims") {
      setRows(CLAIMS_CHECK.competitors.map((r) => ({ ...r })));
      setOffer({ ...CLAIMS_CHECK.offer });
    } else {
      setRows([BLANK_ROW()]);
      setOffer(EMPTY_OFFER());
    }
  };

  const save = async () => {
    setError("");
    setMsg("");
    setBusy(true);
    try {
      const payload = {
        competitors: rows.map(toPayloadRow),
        offer: toPayloadOffer(offer),
      };
      const saved = await api(`/api/ideas/${id}/competitors`, {
        method: "PUT",
        body: payload,
      });
      setRows(saved.competitors.length > 0 ? saved.competitors.map(toFormRow) : [BLANK_ROW()]);
      setOffer(toFormRow(saved.offer || {}));
      setMsg(`Saved. Verdict: ${saved.comparison.verdict}`);
      return true;
    } catch (e) {
      setError(e.message);
      return false;
    } finally {
      setBusy(false);
    }
  };

  const next = async () => {
    if (await save()) nav(`/ideas/${id}/standout`);
  };

  if (error && !rows) return <StepError id={id} current={3} error={error} />;
  if (!rows) return <p className="p-6 text-sm text-[#737373]">Loading...</p>;

  return (
    <div className="mx-auto max-w-[1120px] px-4 py-6 sm:px-6 sm:py-8">
      <StepBar id={id} current={3} />
      <PriceThreadBanner
        ideaId={id}
        currentStep={3}
        activePrice={offer.price}
        onSyncPrice={(p) => setOffer((o) => ({ ...o, price: String(p) }))}
      />
      <p className="text-xs font-semibold uppercase tracking-wide text-[#DC2626]">{title}</p>
      <h1 className="mb-6 mt-0.5 text-2xl font-bold tracking-tight text-[#171717] sm:text-3xl">{t("competitors.heading")}</h1>

      <div className="grid gap-6 md:grid-cols-[1.3fr_1fr]">
        <div className="space-y-5">
          <div className={card}>
            <p className="mb-2.5 text-sm font-semibold text-[#171717]">Try a scenario</p>
            <div className="flex flex-wrap gap-2">
              {["Demo data", "Check your claims", "Clear all"].map((name) => (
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
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-semibold text-[#171717]">Competitors (up to 5)</h2>
                <p className="text-xs text-[#737373]">
                  Add, edit, or delete competitors and inspect their features with AI.
                  {cmp.ignored_blank_rows > 0 && ` (${cmp.ignored_blank_rows} blank row${cmp.ignored_blank_rows > 1 ? "s" : ""} currently ignored.)`}
                </p>
              </div>
              <button
                type="button"
                onClick={addRow}
                disabled={rows.length >= 5}
                className={`inline-flex h-9 items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold transition-colors ${
                  rows.length >= 5
                    ? "border-[#E5E5E5] text-[#A3A3A3] opacity-60"
                    : "border-[#DC2626] bg-white text-[#DC2626] hover:bg-[#FEE2E2]/50"
                }`}
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Add competitor</span>
              </button>
            </div>

            <div className="space-y-2.5 rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="flex items-center gap-1.5 text-xs font-semibold text-[#171717]">
                  <Sparkles className={`h-3.5 w-3.5 text-[#DC2626] ${aiDiscoverLoading ? "animate-pulse" : ""}`} />
                  Find competitors &amp; points with AI
                </p>
              </div>
              <div className="flex flex-wrap gap-2 sm:flex-nowrap">
                <input
                  type="text"
                  aria-label="Target city or online market"
                  placeholder="Market focus (e.g. Pune, Bengaluru, Online)"
                  className="h-9 w-full rounded-lg border border-[#D4D4D4] bg-white px-3 text-xs text-[#171717] focus:border-[#DC2626]"
                  value={aiArea}
                  onChange={(e) => setAiArea(e.target.value)}
                />
                <button
                  type="button"
                  onClick={discoverWithAi}
                  disabled={aiDiscoverLoading}
                  className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg bg-[#DC2626] px-3.5 text-xs font-semibold text-white transition-colors hover:bg-[#991B1B] disabled:opacity-60"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  <span>{aiDiscoverLoading ? "Finding..." : "Generate competitors & points"}</span>
                </button>
              </div>

              {aiDiscovered && !aiDiscovered.available && (
                <p className="text-xs text-[#737373]">{aiDiscovered.message}</p>
              )}

              {(aiDiscovered?.competitors || []).length > 0 && (
                <div className="space-y-2 pt-1">
                  {aiDiscovered.competitors.map((item, aiIdx) => {
                    const alreadyAdded = rows.some(
                      (r) => r.name.trim().toLowerCase() === item.name.trim().toLowerCase(),
                    );
                    const fullAndNoBlank =
                      rows.length >= 5 &&
                      !rows.some((r) => !r.name.trim() && !r.price && !(r.features || []).length);
                    return (
                      <div key={`${item.name}-${aiIdx}`} className="rounded-lg border border-[#E5E5E5] bg-white p-3 text-xs">
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="font-semibold text-[#171717]">{item.name}</span>
                              {item.price != null && (
                                <span className="font-semibold text-[#16A34A]">₹{item.price.toLocaleString()}</span>
                              )}
                              {item.serving_area && (
                                <span className="rounded-full bg-[#FEE2E2] px-2 py-0.5 text-[10px] font-medium text-[#991B1B]">
                                  {item.serving_area}
                                </span>
                              )}
                              {item.website_url && (
                                <a
                                  href={item.website_url}
                                  target="_blank"
                                  rel="noreferrer"
                                  title="Open competitor website"
                                  className="inline-flex items-center text-[#DC2626] hover:underline"
                                >
                                  <ExternalLink className="h-3 w-3" />
                                </a>
                              )}
                            </div>
                            {item.features?.length > 0 && (
                              <div className="mt-1.5 flex flex-wrap gap-1">
                                {item.features.map((f, fi) => (
                                  <span key={fi} className="rounded-md border border-[#E5E5E5] bg-[#FAFAFA] px-2 py-0.5 text-[11px] text-[#525252]">
                                    {f}
                                  </span>
                                ))}
                              </div>
                            )}
                            {item.notes && <p className="mt-1 text-[11px] text-[#737373]">{item.notes}</p>}
                          </div>
                          <button
                            type="button"
                            disabled={alreadyAdded || fullAndNoBlank}
                            onClick={() => addDiscoveredCompetitor(item)}
                            className="inline-flex h-7 shrink-0 items-center gap-1 rounded-md border border-[#DC2626] bg-white px-2.5 text-[11px] font-semibold text-[#DC2626] hover:bg-[#FEE2E2]/50 disabled:border-[#E5E5E5] disabled:text-[#A3A3A3] disabled:opacity-60"
                          >
                            <Plus className="h-3 w-3" />
                            <span>{alreadyAdded ? "Added" : "Add"}</span>
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {rows.map((row, idx) => {
              const isEditing = Boolean(editing[idx]);
              const feats = row.features || [];
              return (
              <div key={idx} className="space-y-3 rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex min-w-0 flex-wrap items-center gap-2">
                    <span className="text-sm font-semibold text-[#171717]">
                      {row.name.trim() ? `${idx + 1}. ${row.name}` : `Competitor ${idx + 1}`}
                    </span>
                    {row.price !== "" && (
                      <span className="rounded-full border border-[#E5E5E5] bg-white px-2.5 py-0.5 text-xs font-semibold text-[#16A34A]">
                        ₹{row.price}
                      </span>
                    )}
                    {row.website_url.trim() && (
                      <a
                        href={row.website_url.trim()}
                        target="_blank"
                        rel="noreferrer"
                        title="Open website"
                        className="inline-flex items-center text-[#DC2626] hover:underline"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                      </a>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => analyzeRowWithAi(idx)}
                      disabled={Boolean(aiRowLoading[idx])}
                      className="inline-flex h-8 items-center gap-1 rounded-lg border border-[#FECACA] bg-[#FEE2E2]/70 px-2.5 text-xs font-semibold text-[#991B1B] transition-colors hover:bg-[#FEE2E2] disabled:opacity-50"
                    >
                      <Sparkles className="h-3 w-3 text-[#DC2626]" />
                      <span>{aiRowLoading[idx] ? "Generating..." : "Generate points"}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditing((prev) => ({ ...prev, [idx]: !prev[idx] }))}
                      className="inline-flex h-8 items-center gap-1 rounded-lg border border-[#E5E5E5] bg-white px-2.5 text-xs font-medium text-[#171717] hover:bg-[#FAFAFA]"
                    >
                      {isEditing ? <Check className="h-3 w-3 text-[#16A34A]" /> : <Pencil className="h-3 w-3" />}
                      <span>{isEditing ? "Done" : "Edit"}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => removeRow(idx)}
                      className="inline-flex h-8 items-center gap-1 rounded-lg px-2.5 text-xs font-medium text-[#DC2626] hover:bg-[#FEE2E2]"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      <span>Delete</span>
                    </button>
                  </div>
                </div>

                {aiRowMsg[idx] && (
                  <p className="rounded-lg border border-[#E5E5E5] bg-white px-3 py-2 text-xs text-[#525252]">
                    {aiRowMsg[idx]}
                  </p>
                )}

                {!isEditing ? (
                  <div className="space-y-2 pt-0.5 text-xs">
                    {feats.length > 0 && (
                      <ul className="list-disc space-y-1 pl-4 text-xs text-[#171717]">
                        {feats.map((f, fIdx) => (
                          <li key={fIdx}>{f}</li>
                        ))}
                      </ul>
                    )}
                    {row.notes && <p className="text-[11px] text-[#737373]">{row.notes}</p>}
                    {(row.freshness_level || row.delivery_level || row.local_sourcing !== "") && (
                      <div className="flex flex-wrap gap-1.5 text-[11px] text-[#525252]">
                        {row.freshness_level && (
                          <span className="rounded-md border border-[#E5E5E5] bg-white px-2 py-0.5">
                            {criteria.qualityLabel}: {labelOf(qualityOpts, row.freshness_level)}
                          </span>
                        )}
                        {row.delivery_level && (
                          <span className="rounded-md border border-[#E5E5E5] bg-white px-2 py-0.5">
                            {criteria.speedLabel}: {labelOf(deliveryOpts, row.delivery_level)}
                          </span>
                        )}
                        {row.local_sourcing !== "" && (
                          <span className="rounded-md border border-[#E5E5E5] bg-white px-2 py-0.5">
                            {criteria.localLabel}: {labelOf(localOpts, row.local_sourcing)}
                          </span>
                        )}
                      </div>
                    )}
                    {feats.length === 0 && !row.notes && (
                      <p className="text-[11px] text-[#737373]">
                        Click <b>Generate points</b> or <b>Edit</b> to add points manually.
                      </p>
                    )}
                  </div>
                ) : (
                  <>
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="text-xs font-medium text-[#525252]">Name (optional)
                    <input
                      type="text"
                      className={box}
                      placeholder="e.g. Competitor name"
                      value={row.name}
                      onChange={(e) => updateRow(idx, "name", e.target.value)}
                    />
                  </label>
                  <label className="text-xs font-medium text-[#525252]">Price (₹)
                    <input
                      type="number"
                      min="0"
                      className={box}
                      placeholder="e.g. 180"
                      value={row.price}
                      onChange={(e) => updateRow(idx, "price", e.target.value)}
                    />
                  </label>
                  <label className="text-xs font-medium text-[#525252] sm:col-span-2">Website link (optional)
                    <div className="mt-1.5 flex gap-2">
                      <input
                        type="url"
                        className="h-10 w-full rounded-lg border border-[#D4D4D4] bg-white px-3 text-sm text-[#171717] focus:border-[#DC2626]"
                        placeholder="https://..."
                        value={row.website_url}
                        onChange={(e) => updateRow(idx, "website_url", e.target.value)}
                      />
                      <button
                        type="button"
                        onClick={() => readWebsite(idx)}
                        disabled={(row.website_url || "").trim().length < 4 || readStates[idx]?.loading}
                        className="inline-flex h-10 shrink-0 items-center gap-1 rounded-lg border border-[#DC2626] bg-white px-3 text-xs font-semibold text-[#DC2626] hover:bg-[#FEE2E2]/50 disabled:opacity-40"
                      >
                        <Globe className="h-3.5 w-3.5" />
                        <span>{readStates[idx]?.loading ? t("competitors.reading") : t("competitors.readWebsite")}</span>
                      </button>
                    </div>
                  </label>
                </div>

                {readStates[idx]?.message && (
                  <div className="rounded-lg border border-[#E5E5E5] bg-white p-2.5 text-xs">
                    <p className={readStates[idx].readable ? "font-medium text-[#16A34A]" : "font-medium text-[#DC2626]"}>
                      {readStates[idx].message}
                    </p>
                    {readStates[idx].prices?.length > 0 && (
                      <div className="mt-1.5 flex flex-wrap gap-1.5">
                        {readStates[idx].prices.map((p, pi) => (
                          <button
                            key={pi}
                            type="button"
                            onClick={() => updateRow(idx, "price", String(p.value))}
                            className="rounded-full border border-[#DC2626] bg-[#FEE2E2]/50 px-2.5 py-0.5 text-xs font-semibold text-[#991B1B]"
                          >
                            Use ₹{p.value}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                <div className="space-y-2 rounded-lg border border-[#E5E5E5] bg-white p-3">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-semibold text-[#171717]">Competitor points (add, edit, or delete)</p>
                  </div>
                  {feats.map((feat, fIdx) => (
                    <div key={fIdx} className="flex items-center gap-1.5">
                      <input
                        type="text"
                        aria-label={`Point ${fIdx + 1}`}
                        placeholder="e.g. Same-day delivery"
                        className="h-8 w-full rounded-lg border border-[#D4D4D4] px-2.5 text-xs text-[#171717] focus:border-[#DC2626]"
                        value={feat}
                        onChange={(e) => editFeatureInRow(idx, fIdx, e.target.value)}
                      />
                      <button
                        type="button"
                        onClick={() => deleteFeatureFromRow(idx, fIdx)}
                        aria-label={`Delete point ${fIdx + 1}`}
                        className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[#DC2626] hover:bg-[#FEE2E2]"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                  <div className="flex gap-1.5">
                    <input
                      type="text"
                      placeholder="Add a point (e.g. 24/7 live tutors, ₹999/mo plan)..."
                      className="h-8 w-full rounded-lg border border-[#D4D4D4] px-2.5 text-xs text-[#171717] focus:border-[#DC2626]"
                      value={newFeatures[idx] || ""}
                      onChange={(e) => setNewFeatures((prev) => ({ ...prev, [idx]: e.target.value }))}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          addFeatureToRow(idx);
                        }
                      }}
                    />
                    <button
                      type="button"
                      onClick={() => addFeatureToRow(idx)}
                      className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg border border-[#DC2626] bg-white px-2.5 text-xs font-semibold text-[#DC2626] hover:bg-[#FEE2E2]/50"
                    >
                      <Plus className="h-3 w-3" />
                      <span>Add point</span>
                    </button>
                  </div>
                  <label className="block pt-1 text-xs font-medium text-[#525252]">Note (optional)
                    <input
                      type="text"
                      className="mt-1 h-8 w-full rounded-lg border border-[#D4D4D4] px-2.5 text-xs text-[#171717] focus:border-[#DC2626]"
                      placeholder="e.g. Strong brand awareness, expensive annual plan"
                      value={row.notes || ""}
                      onChange={(e) => updateRow(idx, "notes", e.target.value)}
                    />
                  </label>
                </div>

                <div>
                  <button
                    type="button"
                    onClick={() => setShowRatings((prev) => ({ ...prev, [idx]: !prev[idx] }))}
                    className="text-[11px] font-semibold text-[#737373] underline hover:text-[#171717]"
                  >
                    {showRatings[idx] ? "Hide optional comparison ratings" : "Optional comparison ratings"}
                  </button>
                  {showRatings[idx] && (
                    <div className="mt-2 grid gap-2 sm:grid-cols-3">
                      <label className="text-xs font-medium text-[#525252]">{criteria.qualityLabel}
                        <select
                          className={box}
                          value={row.freshness_level}
                          onChange={(e) => updateRow(idx, "freshness_level", e.target.value)}
                        >
                          {qualityOpts.map(([v, l]) => (
                            <option key={v} value={v}>{l}</option>
                          ))}
                        </select>
                      </label>
                      <label className="text-xs font-medium text-[#525252]">{criteria.speedLabel}
                        <select
                          className={box}
                          value={row.delivery_level}
                          onChange={(e) => updateRow(idx, "delivery_level", e.target.value)}
                        >
                          {deliveryOpts.map(([v, l]) => (
                            <option key={v} value={v}>{l}</option>
                          ))}
                        </select>
                      </label>
                      <label className="text-xs font-medium text-[#525252]">{criteria.localLabel}
                        <select
                          className={box}
                          value={row.local_sourcing}
                          onChange={(e) => updateRow(idx, "local_sourcing", e.target.value)}
                        >
                          {localOpts.map(([v, l]) => (
                            <option key={v} value={v}>{l}</option>
                          ))}
                        </select>
                      </label>
                    </div>
                  )}
                </div>
                </>
                )}
              </div>
              );
            })}
          </div>

          <div className={`${card} space-y-3`}>
            <div>
              <h2 className="text-base font-semibold text-[#171717]">Your offer price</h2>
              <p className="text-xs text-[#737373]">
                Enter a single price or a price range (min to max) — e.g., starter to pro plans or product range.
              </p>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block text-sm font-medium text-[#171717]">Min / base price (₹)
                <input
                  type="number"
                  min="0"
                  max={MAX_OFFER_CAP}
                  aria-label="Your minimum or base price"
                  className={box}
                  placeholder="e.g. 499"
                  value={offer.price}
                  onChange={(e) => {
                    const val = e.target.value;
                    if (val !== "" && Number(val) > MAX_OFFER_CAP) return;
                    setOffer((o) => ({ ...o, price: val }));
                    const n = Number(val) || 0;
                    if (n > offerCeiling) {
                      setOfferCeiling(OFFER_SCALES.find((s) => s >= n) || MAX_OFFER_CAP);
                    }
                  }}
                />
              </label>
              <label className="block text-sm font-medium text-[#171717]">Max price (₹, optional range)
                <input
                  type="number"
                  min="0"
                  max={MAX_OFFER_CAP}
                  aria-label="Your maximum price"
                  className={box}
                  placeholder="e.g. 1499 (leave blank for fixed)"
                  value={offer.price_max}
                  onChange={(e) => {
                    const val = e.target.value;
                    if (val !== "" && Number(val) > MAX_OFFER_CAP) return;
                    setOffer((o) => ({ ...o, price_max: val }));
                    const n = Number(val) || 0;
                    if (n > offerCeiling) {
                      setOfferCeiling(OFFER_SCALES.find((s) => s >= n) || MAX_OFFER_CAP);
                    }
                  }}
                />
              </label>
            </div>
            {(() => {
              const sliderCeiling = Math.min(MAX_OFFER_CAP, Math.max(5000, offerCeiling));
              const pMin = Math.min(sliderCeiling, Math.max(0, Number(offer.price) || 0));
              const pMaxRaw = offer.price_max !== "" ? Number(offer.price_max) : pMin;
              const pMax = Math.min(sliderCeiling, Math.max(pMin, Number.isFinite(pMaxRaw) ? pMaxRaw : pMin));
              const step = sliderCeiling >= 1000000 ? 10000 : sliderCeiling >= 100000 ? 1000 : sliderCeiling >= 25000 ? 250 : 50;
              const minPct = Math.min(100, (pMin / sliderCeiling) * 100);
              const maxPct = Math.min(100, Math.max(minPct, (pMax / sliderCeiling) * 100));
              const thumbCls =
                "pointer-events-none absolute inset-x-0 top-1/2 m-0 h-6 -translate-y-1/2 w-full appearance-none bg-transparent " +
                "[&::-webkit-slider-runnable-track]:h-1.5 [&::-webkit-slider-runnable-track]:bg-transparent " +
                "[&::-webkit-slider-thumb]:pointer-events-auto [&::-webkit-slider-thumb]:appearance-none " +
                "[&::-webkit-slider-thumb]:-mt-[5px] [&::-webkit-slider-thumb]:h-4 [&::-webkit-slider-thumb]:w-4 [&::-webkit-slider-thumb]:rounded-full " +
                "[&::-webkit-slider-thumb]:border-2 [&::-webkit-slider-thumb]:border-[#DC2626] " +
                "[&::-webkit-slider-thumb]:bg-white [&::-webkit-slider-thumb]:shadow-sm [&::-webkit-slider-thumb]:cursor-grab " +
                "[&::-moz-range-track]:h-1.5 [&::-moz-range-track]:bg-transparent " +
                "[&::-moz-range-thumb]:pointer-events-auto [&::-moz-range-thumb]:h-4 [&::-moz-range-thumb]:w-4 " +
                "[&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:border-2 [&::-moz-range-thumb]:border-[#DC2626] " +
                "[&::-moz-range-thumb]:bg-white [&::-moz-range-thumb]:cursor-grab";
              return (
                <div className="rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] px-3.5 py-3 text-xs">
                  <div className="mb-2 flex items-center justify-between text-[#737373]">
                    <span>Drag min &amp; max points on line</span>
                    <span className="font-semibold text-[#171717]">
                      {offer.price === ""
                        ? "Not set"
                        : pMax > pMin
                          ? `₹${pMin.toLocaleString()} – ₹${pMax.toLocaleString()}`
                          : `₹${pMin.toLocaleString()}`}
                    </span>
                  </div>
                  <div className="relative flex h-6 items-center">
                    <div className="relative mx-2 h-1.5 w-full rounded-full bg-[#E5E5E5]">
                      <div
                        className="absolute inset-y-0 rounded-full bg-[#DC2626]"
                        style={{ left: `${minPct}%`, width: `${Math.max(0, maxPct - minPct)}%` }}
                      />
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={sliderCeiling}
                      step={step}
                      value={pMin}
                      aria-label="Minimum offer price slider point"
                      className={`${thumbCls} ${pMin >= sliderCeiling * 0.85 ? "z-30" : "z-20"}`}
                      onChange={(e) => {
                        const nextMin = Math.min(Number(e.target.value), pMax);
                        setOffer((o) => ({
                          ...o,
                          price: String(nextMin),
                          price_max: o.price_max === "" && nextMin < pMin ? String(pMin) : o.price_max,
                        }));
                      }}
                    />
                    <input
                      type="range"
                      min={0}
                      max={sliderCeiling}
                      step={step}
                      value={pMax}
                      aria-label="Maximum offer price slider point"
                      className={`${thumbCls} z-20`}
                      onChange={(e) => {
                        const nextMax = Math.max(Number(e.target.value), pMin);
                        setOffer((o) => ({
                          ...o,
                          price: o.price === "" ? "0" : o.price,
                          price_max: nextMax <= pMin ? "" : String(nextMax),
                        }));
                      }}
                    />
                  </div>
                  <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#737373]">
                    <span>₹0</span>
                    <div className="flex flex-wrap items-center gap-1">
                      <span>Scale cap:</span>
                      {OFFER_SCALES.map((s) => (
                        <button
                          key={s}
                          type="button"
                          onClick={() => {
                            setOfferCeiling(s);
                            setOffer((o) => ({
                              ...o,
                              price: o.price !== "" && Number(o.price) > s ? String(s) : o.price,
                              price_max: o.price_max !== "" && Number(o.price_max) > s ? String(s) : o.price_max,
                            }));
                          }}
                          className={`rounded-md px-2 py-0.5 font-medium transition-colors ${
                            sliderCeiling === s
                              ? "bg-[#DC2626] text-white"
                              : "border border-[#E5E5E5] bg-white text-[#525252] hover:text-[#171717]"
                          }`}
                        >
                          {s === MAX_OFFER_CAP ? "₹1 Cr" : s >= 100000 ? `₹${s / 100000}L` : `₹${(s / 1000).toFixed(0)}k`}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              );
            })()}
          </div>
        </div>

        <div className="space-y-4">
          <div className={card}>
            <div className="flex items-center justify-between">
              <p className="text-sm text-[#737373]">Comparison verdict</p>
              <span
                className={`rounded-full px-3 py-1 text-xs font-semibold ${
                  VERDICT_STYLE[cmp.verdict] || "bg-[#F5F5F5] text-[#737373]"
                }`}
              >
                {cmp.verdict}
              </span>
            </div>
            <p className="mt-2 text-sm text-[#525252]">
              <b className="text-[#171717]">{cmp.wins} win{cmp.wins === 1 ? "" : "s"}</b> out of {cmp.comparable} comparable point
              {cmp.comparable === 1 ? "" : "s"}.
            </p>
          </div>

          <div className={card}>
            <h2 className="mb-3 text-base font-semibold text-[#171717]">Offer comparison</h2>
            <table className="w-full text-left text-sm">
              <thead className="border-b border-[#E5E5E5] text-xs font-medium uppercase tracking-wide text-[#737373]">
                <tr>
                  <th className="pb-2">Point</th>
                  <th className="pb-2">Yours</th>
                  <th className="pb-2">Competitors</th>
                  <th className="pb-2 text-right">Result</th>
                </tr>
              </thead>
              <tbody>
                {cmp.points
                  .filter((pt) => pt.key === "price" || pt.status !== "not_filled" || pt.own_display !== "Not filled")
                  .map((pt) => {
                  const st = STATUS_STYLE[pt.status] || STATUS_STYLE.not_filled;
                  return (
                    <tr key={pt.key} className="border-t border-[#E5E5E5]">
                      <td className="py-2.5 font-medium text-[#171717]">{pt.label}</td>
                      <td className="py-2.5 text-[#525252]">{pt.own_display}</td>
                      <td className="py-2.5 text-[#737373]">{pt.competitor_display}</td>
                      <td className="py-2.5 text-right">
                        <span className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-semibold ${st.cls}`}>
                          {st.label}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className={card}>
            <h2 className="mb-2 text-base font-semibold text-[#171717]">Reality check</h2>
            {cmp.flags.length === 0 ? (
              <p className="flex items-center gap-1.5 text-sm font-medium text-[#16A34A]">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <span>No warnings triggered.</span>
              </p>
            ) : (
              <ul className="space-y-2 text-sm">
                {cmp.flags.map((f) => (
                  <li key={f.code} className="flex items-start gap-2 rounded-lg border border-[#FECACA] bg-[#FEE2E2] p-2.5 text-[#991B1B]">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#DC2626]" />
                    <span>{f.message}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className={card}>
            <h2 className="mb-1 text-base font-semibold text-[#171717]">Market price link to Step 2</h2>
            {cmp.typical_market_price !== null ? (
              <p className="text-sm text-[#737373]">
                Typical market price from competitors:{" "}
                <span className="font-semibold text-[#171717]">₹{cmp.typical_market_price}</span>. Step 2 uses
                this automatically unless you type a different price there.
              </p>
            ) : (
              <p className="text-sm text-[#737373]">
                No competitor prices yet. Step 2 uses the sample price of ₹180 until competitor prices are added.
              </p>
            )}
          </div>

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
              <span>Next: stand out</span>
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

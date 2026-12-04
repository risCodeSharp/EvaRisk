import { useEffect, useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import StepBar from "../components/StepBar";
import { api } from "../lib/api";
import {
  DELIVERY_OPTIONS,
  FRESHNESS_OPTIONS,
  LOCAL_OPTIONS,
  compareCompetitors,
  toBool,
  toInt,
  toNum,
} from "../lib/compare";

const BLANK_ROW = () => ({
  name: "",
  website_url: "",
  price: "",
  freshness_level: "",
  delivery_level: "",
  local_sourcing: "",
});

const EMPTY_OFFER = () => ({
  price: "",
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

const card = "rounded-xl border border-[#E3E1D8] bg-white p-4";
const box = "mt-1 w-full rounded-lg border border-[#CFCDC2] bg-white p-2 text-sm";

const STATUS_STYLE = {
  win: { label: "Win", cls: "bg-[#E6F0EC] text-[#2F6F5E]" },
  equal: { label: "Equal", cls: "bg-[#F7ECD9] text-[#B7791F]" },
  loss: { label: "Loss", cls: "bg-[#F4E2DF] text-[#C0463A]" },
  not_filled: { label: "Not filled", cls: "bg-[#F6F5F0] text-[#5F625B]" },
};

const VERDICT_STYLE = {
  "Strong edge": "bg-[#E6F0EC] text-[#2F6F5E]",
  "Even match": "bg-[#F7ECD9] text-[#B7791F]",
  "Hard to compete": "bg-[#F4E2DF] text-[#C0463A]",
  "Check your claims": "bg-[#F4E2DF] text-[#C0463A]",
  "Not enough data": "bg-[#F6F5F0] text-[#5F625B]",
};

function toFormRow(c) {
  return {
    name: c.name || "",
    website_url: c.website_url || "",
    price: c.price !== null && c.price !== undefined ? String(c.price) : "",
    freshness_level: c.freshness_level ? String(c.freshness_level) : "",
    delivery_level: c.delivery_level ? String(c.delivery_level) : "",
    local_sourcing:
      c.local_sourcing === true ? "true" : c.local_sourcing === false ? "false" : "",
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
  };
}

function toPayloadOffer(o) {
  return {
    price: toNum(o.price),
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
  const [rows, setRows] = useState(null);
  const [offer, setOffer] = useState(EMPTY_OFFER());
  const [readStates, setReadStates] = useState({});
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
        setRows(state.competitors.length > 0 ? state.competitors.map(toFormRow) : [BLANK_ROW()]);
        setOffer(toFormRow(state.offer || {}));
      } catch (e) {
        setError(e.message);
      }
    })();
  }, [id]);

  const cmp = useMemo(
    () => (rows ? compareCompetitors(rows, offer) : null),
    [rows, offer],
  );

  const updateRow = (idx, key, value) => {
    setRows((prev) => prev.map((r, i) => (i === idx ? { ...r, [key]: value } : r)));
  };

  const addRow = () => {
    if (rows.length >= 5) return;
    setRows((prev) => [...prev, BLANK_ROW()]);
  };

  const removeRow = (idx) => {
    setRows((prev) => (prev.length <= 1 ? [BLANK_ROW()] : prev.filter((_, i) => i !== idx)));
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

  if (error && !rows) return <p className="p-6 text-[#C0463A]">{error}</p>;
  if (!rows) return <p className="p-6">Loading...</p>;

  return (
    <div className="mx-auto max-w-[1120px] p-6">
      <StepBar id={id} current={3} />
      <p className="text-sm text-[#5F625B]">{title}</p>
      <h1 className="mb-4 text-2xl font-semibold">{t("competitors.heading")}</h1>

      <div className="grid gap-6 md:grid-cols-[1.3fr_1fr]">
        <div className="space-y-4">
          <div className={card}>
            <p className="mb-2 text-sm font-medium">Try a scenario</p>
            <div className="flex flex-wrap gap-2">
              {["Demo data", "Check your claims", "Clear all"].map((name) => (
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

          <div className={`${card} space-y-4`}>
            <div className="flex items-center justify-between">
              <div>
                <h2 className="font-semibold">Competitors (up to 5)</h2>
                <p className="text-xs text-[#5F625B]">
                  Blank rows are ignored in the comparison.
                  {cmp.ignored_blank_rows > 0 && ` (${cmp.ignored_blank_rows} blank row${cmp.ignored_blank_rows > 1 ? "s" : ""} currently ignored.)`}
                </p>
              </div>
              <button
                type="button"
                onClick={addRow}
                disabled={rows.length >= 5}
                className={`rounded-lg border px-3 py-1.5 text-sm ${
                  rows.length >= 5
                    ? "border-[#E3E1D8] text-[#5F625B] opacity-50"
                    : "border-[#2F6F5E] text-[#2F6F5E]"
                }`}
              >
                Add competitor
              </button>
            </div>

            {rows.map((row, idx) => (
              <div key={idx} className="rounded-lg border border-[#E3E1D8] bg-[#F6F5F0] p-3 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-[#5F625B]">Competitor {idx + 1}</span>
                  <button
                    type="button"
                    onClick={() => removeRow(idx)}
                    className="text-xs text-[#C0463A] underline"
                  >
                    Remove
                  </button>
                </div>

                <div className="grid gap-2 sm:grid-cols-3">
                  <label className="text-xs">Name (optional)
                    <input
                      type="text"
                      className={box}
                      placeholder="e.g. Market stalls"
                      value={row.name}
                      onChange={(e) => updateRow(idx, "name", e.target.value)}
                    />
                  </label>
                  <label className="text-xs">Website link (optional)
                    <div className="mt-1 flex gap-1">
                      <input
                        type="url"
                        className="w-full rounded-lg border border-[#CFCDC2] bg-white p-2 text-sm"
                        placeholder="https://..."
                        value={row.website_url}
                        onChange={(e) => updateRow(idx, "website_url", e.target.value)}
                      />
                      <button
                        type="button"
                        onClick={() => readWebsite(idx)}
                        disabled={(row.website_url || "").trim().length < 4 || readStates[idx]?.loading}
                        className="shrink-0 rounded-lg border border-[#2F6F5E] px-2 py-1 text-xs text-[#2F6F5E] disabled:opacity-40"
                      >
                        {readStates[idx]?.loading ? t("competitors.reading") : t("competitors.readWebsite")}
                      </button>
                    </div>
                  </label>
                  <label className="text-xs">Price (₹)
                    <input
                      type="number"
                      min="0"
                      className={box}
                      placeholder="e.g. 180"
                      value={row.price}
                      onChange={(e) => updateRow(idx, "price", e.target.value)}
                    />
                  </label>
                </div>

                {readStates[idx]?.message && (
                  <div className="rounded bg-white p-2 text-xs">
                    <p className={readStates[idx].readable ? "text-[#2F6F5E]" : "text-[#C0463A]"}>
                      {readStates[idx].message}
                    </p>
                    {readStates[idx].prices?.length > 0 && (
                      <div className="mt-1.5 flex flex-wrap gap-1.5">
                        {readStates[idx].prices.map((p, pi) => (
                          <button
                            key={pi}
                            type="button"
                            onClick={() => updateRow(idx, "price", String(p.value))}
                            className="rounded-full border border-[#2F6F5E] px-2 py-0.5 text-xs text-[#2F6F5E]"
                          >
                            Use ₹{p.value}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                <div className="grid gap-2 sm:grid-cols-3">
                  <label className="text-xs">Freshness / quality
                    <select
                      className={box}
                      value={row.freshness_level}
                      onChange={(e) => updateRow(idx, "freshness_level", e.target.value)}
                    >
                      {FRESHNESS_OPTIONS.map(([v, l]) => (
                        <option key={v} value={v}>{l}</option>
                      ))}
                    </select>
                  </label>
                  <label className="text-xs">Delivery
                    <select
                      className={box}
                      value={row.delivery_level}
                      onChange={(e) => updateRow(idx, "delivery_level", e.target.value)}
                    >
                      {DELIVERY_OPTIONS.map(([v, l]) => (
                        <option key={v} value={v}>{l}</option>
                      ))}
                    </select>
                  </label>
                  <label className="text-xs">Local sourcing
                    <select
                      className={box}
                      value={row.local_sourcing}
                      onChange={(e) => updateRow(idx, "local_sourcing", e.target.value)}
                    >
                      {LOCAL_OPTIONS.map(([v, l]) => (
                        <option key={v} value={v}>{l}</option>
                      ))}
                    </select>
                  </label>
                </div>
              </div>
            ))}
          </div>

          <div className={`${card} space-y-3`}>
            <h2 className="font-semibold">Your offer</h2>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="text-sm">Your price (₹)
                <input
                  type="number"
                  min="0"
                  className={box}
                  placeholder="e.g. 250"
                  value={offer.price}
                  onChange={(e) => setOffer((o) => ({ ...o, price: e.target.value }))}
                />
              </label>
              <label className="text-sm">Freshness / quality
                <select
                  className={box}
                  value={offer.freshness_level}
                  onChange={(e) => setOffer((o) => ({ ...o, freshness_level: e.target.value }))}
                >
                  {FRESHNESS_OPTIONS.map(([v, l]) => (
                    <option key={v} value={v}>{l}</option>
                  ))}
                </select>
              </label>
              <label className="text-sm">Delivery
                <select
                  className={box}
                  value={offer.delivery_level}
                  onChange={(e) => setOffer((o) => ({ ...o, delivery_level: e.target.value }))}
                >
                  {DELIVERY_OPTIONS.map(([v, l]) => (
                    <option key={v} value={v}>{l}</option>
                  ))}
                </select>
              </label>
              <label className="text-sm">Local sourcing
                <select
                  className={box}
                  value={offer.local_sourcing}
                  onChange={(e) => setOffer((o) => ({ ...o, local_sourcing: e.target.value }))}
                >
                  {LOCAL_OPTIONS.map(([v, l]) => (
                    <option key={v} value={v}>{l}</option>
                  ))}
                </select>
              </label>
            </div>
          </div>
        </div>

        <div className="space-y-4">
          <div className={card}>
            <div className="flex items-center justify-between">
              <p className="text-sm text-[#5F625B]">Comparison verdict</p>
              <span
                className={`rounded-full px-3 py-1 text-sm font-medium ${
                  VERDICT_STYLE[cmp.verdict] || "bg-[#F6F5F0] text-[#5F625B]"
                }`}
              >
                {cmp.verdict}
              </span>
            </div>
            <p className="mt-2 text-sm text-[#5F625B]">
              {cmp.wins} win{cmp.wins === 1 ? "" : "s"} out of {cmp.comparable} comparable point
              {cmp.comparable === 1 ? "" : "s"}.
            </p>
          </div>

          <div className={card}>
            <h2 className="mb-3 font-semibold">Four-point comparison</h2>
            <table className="w-full text-left text-sm">
              <thead className="text-xs text-[#5F625B]">
                <tr>
                  <th className="pb-2">Point</th>
                  <th className="pb-2">Yours</th>
                  <th className="pb-2">Competitors</th>
                  <th className="pb-2 text-right">Result</th>
                </tr>
              </thead>
              <tbody>
                {cmp.points.map((pt) => {
                  const st = STATUS_STYLE[pt.status] || STATUS_STYLE.not_filled;
                  return (
                    <tr key={pt.key} className="border-t border-[#E3E1D8]">
                      <td className="py-2 font-medium">{pt.label}</td>
                      <td className="py-2">{pt.own_display}</td>
                      <td className="py-2 text-[#5F625B]">{pt.competitor_display}</td>
                      <td className="py-2 text-right">
                        <span className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-medium ${st.cls}`}>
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
            <h2 className="mb-2 font-semibold">Reality check</h2>
            {cmp.flags.length === 0 ? (
              <p className="text-sm text-[#2F6F5E]">No warnings triggered.</p>
            ) : (
              <ul className="space-y-2 text-sm">
                {cmp.flags.map((f) => (
                  <li key={f.code} className="rounded-lg bg-[#F4E2DF] p-2.5 text-[#C0463A]">
                    {f.message}
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className={card}>
            <h2 className="mb-1 font-semibold">Market price link to Step 2</h2>
            {cmp.typical_market_price !== null ? (
              <p className="text-sm text-[#5F625B]">
                Typical market price from competitors:{" "}
                <span className="font-medium text-[#1B1D1A]">₹{cmp.typical_market_price}</span>. Step 2 uses
                this automatically unless you type a different price there.
              </p>
            ) : (
              <p className="text-sm text-[#5F625B]">
                No competitor prices yet. Step 2 uses the sample price of ₹180 until competitor prices are added.
              </p>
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
              Next: stand out
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

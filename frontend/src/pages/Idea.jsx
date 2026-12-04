import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { api } from "../lib/api";
import {
  BUSINESS_TYPES, REVENUE_MODELS, AREA_TYPES, REACHES,
} from "../lib/options";

const FIELDS = [
  "title", "business_type", "idea_text", "who_for", "problem", "revenue_model",
  "product_description", "rough_price", "city", "state", "area_type", "reach",
];
const EMPTY = Object.fromEntries(FIELDS.map((f) => [f, ""]));
const box = "mt-1 w-full rounded-lg border border-[#CFCDC2] p-2";

function Chips({ options, value, onPick }) {
  return (
    <div className="flex flex-wrap gap-2">
      {options.map((o) => (
        <button key={o} type="button" onClick={() => onPick(o)}
          className={`rounded-[20px] border px-3 py-1.5 text-sm ${
            value === o
              ? "border-[#2F6F5E] bg-[#2F6F5E] text-white"
              : "border-[#CFCDC2] bg-white"}`}>
          {o}
        </button>
      ))}
    </div>
  );
}

export default function Idea() {
  const { id } = useParams();
  const nav = useNavigate();
  const [form, setForm] = useState(null);
  const [error, setError] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api(`/api/ideas/${id}`)
      .then((idea) => {
        const d = { ...EMPTY };
        FIELDS.forEach((f) => { d[f] = idea[f] ?? ""; });
        if (d.title === "Untitled idea") d.title = "";
        setForm(d);
      })
      .catch((e) => setError(e.message));
  }, [id]);

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const pick = (k) => (v) => setForm((f) => ({ ...f, [k]: f[k] === v ? "" : v }));

  // Changing the business type swaps the revenue chips; drop a choice that no longer fits
  const pickType = (t) =>
    setForm((f) => {
      const next = f.business_type === t ? "" : t;
      const allowed = REVENUE_MODELS[next] || [];
      return {
        ...f,
        business_type: next,
        revenue_model: allowed.includes(f.revenue_model) ? f.revenue_model : "",
      };
    });

  const save = async () => {
    setError(""); setMsg(""); setBusy(true);
    try {
      const body = {};
      FIELDS.forEach((f) => {
        const v = typeof form[f] === "string" ? form[f].trim() : form[f];
        body[f] = f === "rough_price" ? (v === "" ? null : Number(v)) : (v === "" ? null : v);
      });
      await api(`/api/ideas/${id}`, { method: "PUT", body });
      setMsg("Saved");
    } catch (e) { setError(e.message); }
    finally { setBusy(false); }
  };

  if (error && !form) return <p className="p-6 text-[#C0463A]">{error}</p>;
  if (!form) return <p className="p-6">Loading...</p>;

  const revenueOptions = REVENUE_MODELS[form.business_type] || [];

  return (
    <div className="mx-auto max-w-[1120px] space-y-5 p-6">
      <div>
        <p className="text-sm text-[#5F625B]">Step 1 of 6 · Your idea</p>
        <h1 className="text-2xl font-semibold">Tell us about your idea</h1>
      </div>

      <label className="block text-sm">Idea name (optional)
        <input className={box} value={form.title} onChange={set("title")}
          maxLength={120} placeholder="Untitled idea" />
      </label>

      <div>
        <p className="mb-2 text-sm">What kind of business is it?</p>
        <Chips options={BUSINESS_TYPES} value={form.business_type} onPick={pickType} />
      </div>

      <label className="block text-sm">Your idea (15 to 1000 characters) *
        <textarea className={box} rows={3} maxLength={1000}
          value={form.idea_text} onChange={set("idea_text")} />
      </label>
      <label className="block text-sm">Who is it for? *
        <input className={box} value={form.who_for} onChange={set("who_for")}
          placeholder="e.g. working families in apartments" />
      </label>
      <label className="block text-sm">What problem does it solve? *
        <textarea className={box} rows={2} value={form.problem} onChange={set("problem")} />
      </label>

      <div>
        <p className="mb-2 text-sm">How will you earn money? *</p>
        {revenueOptions.length === 0 ? (
          <p className="text-sm text-[#5F625B]">Choose a business type first.</p>
        ) : (
          <Chips options={revenueOptions} value={form.revenue_model} onPick={pick("revenue_model")} />
        )}
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block text-sm">City *
          <input className={box} value={form.city} onChange={set("city")} maxLength={80} />
        </label>
        <label className="block text-sm">State
          <input className={box} value={form.state} onChange={set("state")} maxLength={80} />
        </label>
        <div>
          <p className="mb-2 text-sm">Area type</p>
          <Chips options={AREA_TYPES} value={form.area_type} onPick={pick("area_type")} />
        </div>
        <div>
          <p className="mb-2 text-sm">Customer reach</p>
          <Chips options={REACHES} value={form.reach} onPick={pick("reach")} />
        </div>
        <label className="block text-sm">Rough price per sale (₹)
          <input type="number" min="0" className={box}
            value={form.rough_price} onChange={set("rough_price")} />
        </label>
      </div>

      <label className="block text-sm">Product or service details (optional)
        <textarea className={box} rows={2} value={form.product_description}
          onChange={set("product_description")} />
      </label>

      {error && <p className="text-sm text-[#C0463A]">{error}</p>}

      <div className="flex flex-wrap items-center gap-3">
        <button onClick={save} disabled={busy}
          className="rounded-lg bg-[#2F6F5E] px-4 py-2 font-medium text-white disabled:bg-gray-300">
          {busy ? "Saving..." : "Save"}
        </button>
        <button onClick={() => nav("/ideas")} className="rounded-lg border border-[#CFCDC2] px-4 py-2">
          Back to ideas
        </button>
        <span className="text-sm text-[#2F6F5E]">{msg}</span>
      </div>
    </div>
  );
}
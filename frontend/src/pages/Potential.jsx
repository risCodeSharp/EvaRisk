import { useEffect, useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { api } from "../lib/api";
import StepBar from "../components/StepBar";
import { scorePotential, BAND_NAMES, BAND_COLORS, BAND_WIDTHS } from "../lib/scoring";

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

const box = "mt-1 w-full rounded-lg border border-[#CFCDC2] p-2";
const card = "rounded-xl border border-[#E3E1D8] bg-white p-4";
const scoreColor = (s) => (s >= 70 ? "#2F6F5E" : s >= 45 ? "#B7791F" : "#C0463A");

const num = (s) => {
  if (s === "" || s === null || s === undefined) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
};
const code = (v) => (v === "" || v === "notsure" ? null : v);
const str = (n) => (n === null || n === undefined ? "" : String(n));

function Chips({ options, value, onPick }) {
  return (
    <div className="flex flex-wrap gap-2">
      {options.map(([label, v]) => (
        <button key={v} type="button" onClick={() => onPick(value === v ? "" : v)}
          className={`rounded-[20px] border px-3 py-1.5 text-sm ${
            value === v ? "border-[#2F6F5E] bg-[#2F6F5E] text-white" : "border-[#CFCDC2] bg-white"}`}>
          {label}
        </button>
      ))}
    </div>
  );
}

export default function Potential() {
  const { id } = useParams();
  const nav = useNavigate();
  const [title, setTitle] = useState("");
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

  useEffect(() => {
    (async () => {
      try {
        const idea = await api(`/api/ideas/${id}`);
        setTitle(idea.title);
        let f = { ...EMPTY };
        try {
          const a = await api(`/api/ideas/${id}/assess`);
          const i = a.inputs;
          f = {
            price: str(i.price), cost: str(i.cost_per_unit), budget: str(i.budget),
            customers: str(i.customers_per_month), buyShare: str(i.buy_share),
            competition: i.competition || "", proof: i.proof || "",
          };
          setMarketPrice(str(i.market_price));
          setMarketSource(i.market_source || "");
        } catch { /* no saved assessment yet: start empty */ }
        try {
          const cmp = await api(`/api/ideas/${id}/competitors`);
          setStep3Market(cmp?.comparison?.typical_market_price ?? null);
        } catch { /* no competitors saved yet */ }
        setForm(f);
      } catch (e) { setError(e.message); }
    })();
  }, [id]);

  const set = (k) => (e) => {
    const v = e.target.value;
    setForm((f) => ({ ...f, [k]: v }));
  };

  const inp = form && {
    price: num(form.price), cost: num(form.cost), budget: num(form.budget),
    customers: num(form.customers), buyShare: num(form.buyShare),
    competition: code(form.competition), proof: code(form.proof),
  };
  const manualMarket = num(marketPrice) > 0 ? num(marketPrice) : null;
  const market = manualMarket ?? step3Market;
  const r = useMemo(() => (inp ? scorePotential(inp, market) : null), [form, marketPrice, step3Market]); // eslint-disable-line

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
  const typical = chosen.length === 0 ? null : (() => {
    const v = [...chosen].sort((a, b) => a - b);
    const m = Math.floor(v.length / 2);
    return v.length % 2 ? v[m] : Math.round(((v[m - 1] + v[m]) / 2) * 100) / 100;
  })();

  const applyChosen = () => {
    setMarketPrice(String(typical));
    setMarketSource(reads.filter((rd) => rd.prices.some((p) => p.checked)).map((rd) => rd.url).join(" | ").slice(0, 500));
    setLookMsg(`Using ₹${typical} as the typical market price.`);
  };

  const next = async () => { if (await save()) nav(`/ideas/${id}/competitors`); };

  if (error && !form) return <p className="p-6 text-[#C0463A]">{error}</p>;
  if (!form) return <p className="p-6">Loading...</p>;

  const filledCount = 7 - r.unfilled.length;

  return (
    <div className="mx-auto max-w-[1120px] p-6">
      <StepBar id={id} current={2} />
      <p className="text-sm text-[#5F625B]">{title}</p>
      <h1 className="mb-4 text-2xl font-semibold">How strong is the potential?</h1>

      <div className="grid gap-6 md:grid-cols-[1fr_1.3fr]">
        <div className="space-y-4">
          <div className={card}>
            <p className="mb-2 text-sm font-medium">Try a scenario</p>
            <div className="flex flex-wrap gap-2">
              {Object.keys(SCENARIOS).map((name) => (
                <button key={name} type="button" onClick={() => applyScenario(name)}
                  className="rounded-lg border border-[#CFCDC2] px-3 py-1.5 text-sm">{name}</button>
              ))}
            </div>
          </div>

          <div className={`${card} space-y-3`}>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block text-sm">Price per unit (₹)
                <input type="number" min="0" className={box} value={form.price} onChange={set("price")} />
              </label>
              <label className="block text-sm">Cost per unit (₹)
                <input type="number" min="0" className={box} value={form.cost} onChange={set("cost")} />
              </label>
              <label className="block text-sm">Money you can put in (₹)
                <input type="number" min="0" className={box} value={form.budget} onChange={set("budget")} />
              </label>
              <label className="block text-sm">Customers per month
                <input type="number" min="0" className={box} value={form.customers} onChange={set("customers")} />
              </label>
              <label className="block text-sm">People expected to buy (%)
                <input type="number" min="0" max="100" className={box} value={form.buyShare} onChange={set("buyShare")} />
              </label>
            </div>
            <div>
              <p className="mb-2 text-sm">Competition</p>
              <Chips options={COMPETITION} value={form.competition} onPick={(v) => setForm((f) => ({ ...f, competition: v }))} />
            </div>
            <div>
              <p className="mb-2 text-sm">Proof so far</p>
              <Chips options={PROOF} value={form.proof} onPick={(v) => setForm((f) => ({ ...f, proof: v }))} />
            </div>
            <p className="text-xs text-[#5F625B]">Empty inputs are allowed. They use a cautious default and lower the confidence.</p>
          </div>

          <div className={`${card} space-y-3`}>
            <div>
              <p className="text-sm font-medium">Typical market price (optional)</p>
              <p className="text-xs text-[#5F625B]">
                Used for the reality check “price under half the market”. Type one, or paste a link to a
                public shop or product page that sells something similar and we will read the prices on it.
              </p>
            </div>

            <label className="block text-sm">Typical market price (₹)
              <input type="number" min="0" className={box} value={marketPrice}
                onChange={(e) => { const v = e.target.value; setMarketPrice(v); setMarketSource(v ? "Typed by owner" : ""); }} />
            </label>
            <p className="text-xs text-[#5F625B]">
              {manualMarket
                ? `Using ₹${manualMarket} (${marketSource || "Typed by owner"}).`
                : step3Market
                  ? `Using ₹${step3Market} from your Step 3 competitors.`
                  : "Nothing set. The sample price of ₹180 is used until you add a real one."}
            </p>

            <div className="flex gap-2">
              <input type="url" aria-label="Web page address" placeholder="https://example.com/product-page"
                className="w-full rounded-lg border border-[#CFCDC2] p-2 text-sm"
                value={url} onChange={(e) => setUrl(e.target.value)} />
              <button type="button" onClick={readPage} disabled={looking || url.trim().length < 4}
                className="shrink-0 rounded-lg border border-[#2F6F5E] px-3 py-2 text-sm text-[#2F6F5E] disabled:opacity-50">
                {looking ? "Reading..." : "Read page"}
              </button>
            </div>
            {lookMsg && <p className="text-sm text-[#B7791F]">{lookMsg}</p>}

            {reads.map((rd, ri) => (
              <div key={rd.url} className="rounded-lg border border-[#E3E1D8] p-3">
                <p className="text-sm font-medium">{rd.title || "Web page"}</p>
                <p className="mb-2 break-all text-xs text-[#5F625B]">
                  <a className="text-[#2F6F5E] underline" href={rd.url} target="_blank" rel="noreferrer">{rd.url}</a>
                  {" "}· read on {new Date(rd.at).toLocaleDateString("en-IN")}
                </p>
                <ul className="space-y-1 text-sm">
                  {rd.prices.map((p, pi) => (
                    <li key={pi}>
                      <label className="flex items-start gap-2">
                        <input type="checkbox" className="mt-1" checked={p.checked} onChange={() => toggle(ri, pi)} />
                        <span><b>₹{p.value}</b> <span className="text-xs text-[#5F625B]">{p.label}</span></span>
                      </label>
                    </li>
                  ))}
                </ul>
              </div>
            ))}

            {reads.length > 0 && (
              <div className="flex flex-wrap items-center gap-2">
                <button type="button" onClick={applyChosen} disabled={typical === null}
                  className="rounded-lg bg-[#2F6F5E] px-3 py-1.5 text-sm text-white disabled:bg-gray-300">
                  {typical === null ? "Tick at least one price" : `Use ₹${typical} as the market price`}
                </button>
                <button type="button" disabled={typical === null}
                  onClick={() => setForm((f) => ({ ...f, price: String(typical) }))}
                  className="rounded-lg border border-[#CFCDC2] px-3 py-1.5 text-sm disabled:text-gray-400">
                  Set my price to this
                </button>
              </div>
            )}
            <p className="text-xs text-[#5F625B]">
              We only read public pages that allow it, never log in, and never guess. Page text can include
              delivery fees or other amounts, so tick only the prices that fit. Prices come from the page, not
              from an AI.
            </p>
          </div>
        </div>

        <div className="space-y-4">
          <div className={card}>
            <div className="flex items-end justify-between">
              <div>
                <p className="text-sm text-[#5F625B]">Potential score</p>
                <p className="text-5xl font-semibold" style={{ color: scoreColor(r.total) }} aria-label="Potential score">{r.total}</p>
              </div>
              <span className="rounded-full px-3 py-1 text-sm font-medium text-white"
                style={{ background: BAND_COLORS[r.bandIndex] }}>{r.band}</span>
            </div>

            <div className="relative mt-4">
              <div className="flex h-2 overflow-hidden rounded">
                {BAND_NAMES.map((n, i) => (
                  <div key={n} style={{ width: `${BAND_WIDTHS[i]}%`, background: BAND_COLORS[i] }} title={n} />
                ))}
              </div>
              <div className="absolute -top-1 h-4 w-1 -translate-x-1/2 rounded bg-[#1B1D1A]"
                style={{ left: `${r.total}%` }} aria-hidden="true" />
              <div className="mt-1 flex text-[10px] text-[#5F625B]">
                {BAND_NAMES.map((n, i) => <span key={n} style={{ width: `${BAND_WIDTHS[i]}%` }}>{n}</span>)}
              </div>
            </div>
          </div>

          <div className={card}>
            <p className="mb-3 text-sm font-medium">The five parts of the score</p>
            <div className="space-y-3">
              {r.dimensions.map((d) => (
                <div key={d.name}>
                  <div className="flex justify-between text-sm">
                    <span>{DIM_LABEL[d.name]} <span className="text-[#5F625B]">(weight {Math.round(d.weight * 100)}%)</span></span>
                    <span>{Math.round(d.value)}</span>
                  </div>
                  <div className="h-2 rounded bg-[#E3E1D8]">
                    <div className="h-2 rounded" style={{ width: `${d.value}%`, background: scoreColor(d.value) }} />
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className={card}>
            <p className="mb-2 text-sm font-medium">Reality check</p>
            {r.flags.length === 0 ? (
              <p className="text-sm text-[#2F6F5E]">No warnings. These numbers look realistic.</p>
            ) : (
              <ul className="space-y-1 text-sm">
                {r.flags.map((f) => (
                  <li key={f.code} className="rounded-lg bg-[#F4E2DF] px-3 py-1.5 text-[#C0463A]">{f.message}</li>
                ))}
              </ul>
            )}
            {r.penalty > 0 && <p className="mt-2 text-xs text-[#5F625B]">Each warning lowers the score by 8 points (at most 30).</p>}
          </div>

          <div className={card}>
            <p className="text-sm">
              <b>Confidence: {r.confidence}.</b>{" "}
              <span className="text-[#5F625B]">{filledCount} of 7 inputs filled, {r.flags.length} warning{r.flags.length === 1 ? "" : "s"}.</span>
            </p>
            {r.unfilled.length > 0 && (
              <p className="mt-1 text-sm text-[#5F625B]">
                {r.unfilled.length} input{r.unfilled.length === 1 ? "" : "s"} not filled: {r.unfilled.join(", ")}.
              </p>
            )}
            <p className="mt-2 text-xs text-[#5F625B]">This is an estimate from your own numbers. It is not advice and not a promise.</p>
          </div>
        </div>
      </div>

      {error && <p className="mt-4 text-sm text-[#C0463A]">{error}</p>}

      <div className="mt-6 flex flex-wrap items-center gap-3 border-t border-[#E3E1D8] pt-4">
        <button onClick={() => nav(`/ideas/${id}/idea`)} className="rounded-lg border border-[#CFCDC2] px-4 py-2">Back to Step 1</button>
        <button onClick={save} disabled={busy}
          className="rounded-lg border border-[#2F6F5E] px-4 py-2 font-medium text-[#2F6F5E] disabled:opacity-50">
          {busy ? "Saving..." : "Save"}
        </button>
        <button onClick={next} disabled={busy}
          className="rounded-lg bg-[#2F6F5E] px-5 py-2 font-medium text-white disabled:bg-gray-300">
          Next: compare competitors
        </button>
        <span className="text-sm text-[#2F6F5E]">{msg}</span>
      </div>
    </div>
  );
}
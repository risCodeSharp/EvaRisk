import { useEffect, useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import StepBar from "../components/StepBar";
import { api } from "../lib/api";
import {
  DEMO_STARTUP_ITEMS,
  QUALITY_OPTIONS,
  calculatePricing,
  formatInr,
} from "../lib/pricing";

const card = "rounded-xl border border-[#E3E1D8] bg-white p-4";
const box = "mt-1 w-full rounded-lg border border-[#CFCDC2] bg-white p-2 text-sm";

export default function Pricing() {
  const { id } = useParams();
  const nav = useNavigate();

  const [title, setTitle] = useState("");
  const [qualityOption, setQualityOption] = useState("standard");
  const [finalPrice, setFinalPrice] = useState("");
  const [costPerUnit, setCostPerUnit] = useState("");
  const [fixedMonthlyCost, setFixedMonthlyCost] = useState("");
  const [monthlyGrowth, setMonthlyGrowth] = useState("");
  const [startupItems, setStartupItems] = useState(null);
  const [step3bItems, setStep3bItems] = useState([]);
  const [step3bMonthly, setStep3bMonthly] = useState(0);

  const [error, setError] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    (async () => {
      try {
        const [idea, data] = await Promise.all([
          api(`/api/ideas/${id}`),
          api(`/api/ideas/${id}/pricing`),
        ]);
        setTitle(idea.title);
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

  const pickQuality = (opt) => {
    setMsg("");
    setQualityOption(opt.key);
    setFinalPrice(String(opt.price));
    setCostPerUnit(String(opt.cost));
  };

  const applyScenario = (name) => {
    setMsg("");
    setError("");
    if (name === "Demo worked example") {
      setQualityOption("standard");
      setFinalPrice("250");
      setCostPerUnit("150");
      setFixedMonthlyCost("40000");
      setMonthlyGrowth("80");
      setStartupItems(DEMO_STARTUP_ITEMS.map((it) => ({ item: it.item, amount: String(it.amount), source: it.source })));
    } else if (name === "With Stand out costs") {
      setQualityOption("standard");
      setFinalPrice("250");
      setCostPerUnit("150");
      setFixedMonthlyCost(String(40000 + step3bMonthly));
      setMonthlyGrowth("80");
      setStartupItems([
        ...DEMO_STARTUP_ITEMS.map((it) => ({ item: it.item, amount: String(it.amount), source: it.source })),
        ...step3bItems.map((it) => ({ item: it.item, amount: String(it.amount), source: "Stand out" })),
      ]);
    } else if (name === "Break-even impossible") {
      setQualityOption("budget");
      setFinalPrice("100");
      setCostPerUnit("120");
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
    if (await save()) nav(`/ideas/${id}/tests`);
  };

  if (error && !startupItems) return <p className="p-6 text-[#C0463A]">{error}</p>;
  if (!startupItems) return <p className="p-6">Loading...</p>;

  const displayMonths = res && !res.impossible
    ? res.timeline.slice(0, Math.min(36, Math.max(12, res.paybackMonth || 12)))
    : [];

  return (
    <div className="mx-auto max-w-[1120px] p-6">
      <StepBar id={id} current={4} />
      <p className="text-sm text-[#5F625B]">{title}</p>
      <h1 className="mb-4 text-2xl font-semibold">Improve the offer and set your price</h1>

      <div className="grid gap-6 md:grid-cols-[1.2fr_1fr]">
        <div className="space-y-4">
          <div className={card}>
            <p className="mb-2 text-sm font-medium">Try a scenario</p>
            <div className="flex flex-wrap gap-2">
              {["Demo worked example", "With Stand out costs", "Break-even impossible"].map((name) => (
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
            <p className="mb-2 text-sm font-medium">Choose a quality level (sets default price and cost)</p>
            <div className="grid gap-3 sm:grid-cols-3">
              {QUALITY_OPTIONS.map((opt) => {
                const active = qualityOption === opt.key;
                return (
                  <button
                    key={opt.key}
                    type="button"
                    onClick={() => pickQuality(opt)}
                    className={`rounded-xl border p-3 text-left ${
                      active
                        ? "border-[#2F6F5E] bg-[#E6F0EC]"
                        : "border-[#E3E1D8] bg-white"
                    }`}
                  >
                    <p className="font-semibold text-sm">{opt.label}</p>
                    <p className="text-xs text-[#5F625B]">{opt.desc}</p>
                    <p className="mt-2 text-xs font-medium text-[#2F6F5E]">
                      Price ₹{opt.price} · Cost ₹{opt.cost}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          <div className={`${card} space-y-3`}>
            <h2 className="font-semibold">Price and monthly numbers</h2>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="text-sm">Final price per unit (₹)
                <input
                  type="number"
                  min="1"
                  className={box}
                  value={finalPrice}
                  onChange={(e) => setFinalPrice(e.target.value)}
                />
              </label>
              <label className="text-sm">Cost per unit (₹)
                <input
                  type="number"
                  min="0"
                  className={box}
                  value={costPerUnit}
                  onChange={(e) => setCostPerUnit(e.target.value)}
                />
              </label>
              <label className="text-sm">Fixed monthly cost (₹)
                <input
                  type="number"
                  min="0"
                  className={box}
                  value={fixedMonthlyCost}
                  onChange={(e) => setFixedMonthlyCost(e.target.value)}
                />
              </label>
              <label className="text-sm">New customers each month
                <input
                  type="number"
                  min="1"
                  className={box}
                  value={monthlyGrowth}
                  onChange={(e) => setMonthlyGrowth(e.target.value)}
                />
              </label>
            </div>
            {(step3bItems.length > 0 || step3bMonthly > 0) && (
              <p className="text-xs text-[#5F625B]">
                Step 3b Stand out handoff: {step3bItems.length} one-time item(s) and ₹{formatInr(step3bMonthly)}/month.
              </p>
            )}
          </div>

          <div className={`${card} space-y-3`}>
            <div className="flex items-center justify-between">
              <div>
                <h2 className="font-semibold">Start-up costs</h2>
                <p className="text-xs text-[#5F625B]">Total start-up cost: ₹{formatInr(startupTotal)}</p>
              </div>
              <button
                type="button"
                onClick={addStartupRow}
                className="rounded-lg border border-[#2F6F5E] px-3 py-1.5 text-sm text-[#2F6F5E]"
              >
                Add item
              </button>
            </div>

            <div className="space-y-2">
              {startupItems.map((row, idx) => (
                <div key={idx} className="grid grid-cols-[1.4fr_1fr_auto] items-center gap-2">
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      placeholder="Item name"
                      aria-label={`Startup item ${idx + 1}`}
                      className="w-full rounded-lg border border-[#CFCDC2] p-2 text-sm"
                      value={row.item}
                      onChange={(e) => updateStartup(idx, "item", e.target.value)}
                    />
                    {row.source === "Stand out" && (
                      <span className="shrink-0 rounded-full bg-[#E4EBF4] px-2 py-0.5 text-[11px] text-[#1B1D1A]">
                        Stand out
                      </span>
                    )}
                  </div>
                  <input
                    type="number"
                    min="0"
                    aria-label={`Startup amount ${idx + 1}`}
                    className="w-full rounded-lg border border-[#CFCDC2] p-2 text-sm"
                    value={row.amount}
                    onChange={(e) => updateStartup(idx, "amount", e.target.value)}
                  />
                  <button
                    type="button"
                    onClick={() => removeStartupRow(idx)}
                    className="text-xs text-[#C0463A] underline"
                  >
                    Remove
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="space-y-4">
          {res.impossible ? (
            <div className="rounded-xl border border-[#C0463A] bg-[#F4E2DF] p-4 text-[#C0463A]">
              <h2 className="font-semibold">Break-even impossible</h2>
              <p className="mt-1 text-sm">{res.message}</p>
              <p className="mt-2 text-xs">
                Profit per unit is ₹{formatInr(res.profitPerUnit)}. Raise your price above cost per unit to calculate a profit timeline.
              </p>
            </div>
          ) : (
            <>
              <div className={card}>
                <h2 className="mb-3 font-semibold">Profit and payback summary</h2>
                <div className="grid grid-cols-2 gap-3">
                  <div className="rounded-lg bg-[#F6F5F0] p-3">
                    <p className="text-xs text-[#5F625B]">Break-even</p>
                    <p className="text-2xl font-semibold text-[#1B1D1A]" aria-label="Break-even units">
                      {formatInr(res.breakEvenUnits)} units
                    </p>
                    <p className="text-xs text-[#5F625B]">Profit/unit ₹{formatInr(res.profitPerUnit)}</p>
                  </div>
                  <div className="rounded-lg bg-[#F6F5F0] p-3">
                    <p className="text-xs text-[#5F625B]">First profit</p>
                    <p className="text-2xl font-semibold text-[#2F6F5E]" aria-label="First profit month">
                      {res.firstProfitMonth ? `Month ${res.firstProfitMonth}` : "Not within 3 years"}
                    </p>
                  </div>
                  <div className="rounded-lg bg-[#F6F5F0] p-3">
                    <p className="text-xs text-[#5F625B]">Payback</p>
                    <p className="text-2xl font-semibold text-[#2F6F5E]" aria-label="Payback month">
                      {res.paybackMonth ? `Month ${res.paybackMonth}` : "Not within 3 years"}
                    </p>
                  </div>
                  <div className="rounded-lg bg-[#F6F5F0] p-3">
                    <p className="text-xs text-[#5F625B]">Money needed</p>
                    <p className="text-2xl font-semibold text-[#1B1D1A]" aria-label="Money needed">
                      ₹{formatInr(res.cashNeeded)}
                    </p>
                    <p className="text-xs text-[#5F625B]">Start-up + pre-profit losses</p>
                  </div>
                </div>
              </div>

              <div className={card}>
                <h2 className="mb-2 font-semibold">Month-by-month timeline</h2>
                <div className="max-h-72 overflow-y-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="text-[#5F625B]">
                      <tr>
                        <th className="pb-2">Month</th>
                        <th className="pb-2">Units</th>
                        <th className="pb-2">Monthly profit</th>
                        <th className="pb-2 text-right">Net position</th>
                      </tr>
                    </thead>
                    <tbody>
                      {displayMonths.map((pt) => (
                        <tr key={pt.month} className="border-t border-[#E3E1D8]">
                          <td className="py-1.5 font-medium">M{pt.month}</td>
                          <td className="py-1.5">{formatInr(pt.units)}</td>
                          <td className={`py-1.5 ${pt.monthlyProfit > 0 ? "text-[#2F6F5E]" : "text-[#C0463A]"}`}>
                            ₹{formatInr(pt.monthlyProfit)}
                          </td>
                          <td className={`py-1.5 text-right ${pt.cumulativeNet >= 0 ? "text-[#2F6F5E] font-medium" : "text-[#5F625B]"}`}>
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
              Next: test with people
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

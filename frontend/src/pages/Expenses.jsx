import { useEffect, useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import {
  AlertTriangle,
  ArrowRight,
  Building2,
  Check,
  Plus,
  Receipt,
  Save,
  Server,
  Sparkles,
  Users,
} from "lucide-react";
import StepBar from "../components/StepBar";
import StepError from "../components/StepError";
import PageLoader from "../components/PageLoader";
import { markStep6Done, notifyStepProgress } from "../lib/stepAccess";
import ConfirmRemoveButton from "../components/ConfirmRemoveButton";
import { api } from "../lib/api";
import { calculatePricing, formatInr } from "../lib/pricing";
import {
  ALERT_DANGER,
  BTN_PRIMARY,
  BTN_PRIMARY_SM,
  BTN_SECONDARY,
  BTN_SECONDARY_SM,
} from "../lib/semanticTokens";

const card = "rounded-xl border border-[var(--border-subtle)] bg-[var(--surface)] p-5 sm:p-6 shadow-[0_1px_2px_rgba(0,0,0,0.03)]";

const CATEGORIES = [
  {
    key: "rent",
    title: "Office rent & utilities",
    desc: "Office or studio rent, co-working desks, electricity, and internet.",
    Icon: Building2,
    namePlaceholder: "e.g. Co-working studio / office rent",
    qtyLabel: "Rooms / desks",
    costLabel: "Monthly cost (₹)",
    reqLabel: "Workspace setup / notes",
    reqPlaceholder: "e.g. Fiber Wi-Fi + AC power backup",
    addLabel: "Add rent / utility",
  },
  {
    key: "team",
    title: "Employee salaries & what people require",
    desc: "Roles to hire, headcount, monthly salary per person, and the tools/equipment each role requires.",
    Icon: Users,
    namePlaceholder: "Role title (e.g. Full-stack Developer, Mentor)",
    qtyLabel: "People",
    costLabel: "Salary / person (₹/mo)",
    reqLabel: "What this role requires",
    reqPlaceholder: "e.g. Laptop, monitor, CRM & headset",
    addLabel: "Add team role",
  },
  {
    key: "server",
    title: "Server, cloud & software costs",
    desc: "Cloud VPS, database hosting, AI APIs, CDN bandwidth, and software subscriptions.",
    Icon: Server,
    namePlaceholder: "e.g. Cloud servers + AI APIs",
    qtyLabel: "Units / seats",
    costLabel: "Monthly cost (₹)",
    reqLabel: "Plan / usage notes",
    reqPlaceholder: "e.g. 2x cloud nodes + automated backups",
    addLabel: "Add server / tool",
  },
  {
    key: "other",
    title: "Other monthly expenses",
    desc: "Marketing budget, accounting/legal retainer, logistics, and miscellaneous overheads.",
    Icon: Receipt,
    namePlaceholder: "e.g. Performance ads & GST compliance",
    qtyLabel: "Qty",
    costLabel: "Monthly cost (₹)",
    reqLabel: "Notes",
    reqPlaceholder: "e.g. Monthly Meta ads + CA filing",
    addLabel: "Add other expense",
  },
];

const EXPENSE_PRESETS = {
  "Lean remote team": [
    { category: "rent", name: "Home office fiber internet & backup", quantity: "1", unit_cost: "2000", requirement: "100 Mbps dual ISP + UPS" },
    { category: "team", name: "Part-time Growth & Support Associate", quantity: "1", unit_cost: "15000", requirement: "Laptop + WhatsApp/CRM seat" },
    { category: "server", name: "Cloud hosting, DB & AI API usage", quantity: "1", unit_cost: "4500", requirement: "Managed DB + Gemini/API quota" },
    { category: "other", name: "Digital ads & CA monthly bookkeeping", quantity: "1", unit_cost: "8000", requirement: "Launch campaigns + GST filing" },
  ],
  "Small office + 3 staff": [
    { category: "rent", name: "Shared office space + electricity", quantity: "1", unit_cost: "18000", requirement: "4 desks, meeting room & Wi-Fi" },
    { category: "team", name: "Product / Tech Lead", quantity: "1", unit_cost: "45000", requirement: "Workstation laptop + dev tools" },
    { category: "team", name: "Operations & Customer Executive", quantity: "2", unit_cost: "18000", requirement: "2 laptops, headsets & calling SIM" },
    { category: "server", name: "Production cloud servers, CDN & tools", quantity: "1", unit_cost: "9000", requirement: "VPS, analytics, error monitoring" },
    { category: "other", name: "Marketing, travel & office supplies", quantity: "1", unit_cost: "12000", requirement: "Local outreach + GST retainer" },
  ],
  "Retail / workshop setup": [
    { category: "rent", name: "Shop / workshop space & power", quantity: "1", unit_cost: "25000", requirement: "Ground-floor storage + 3-phase power" },
    { category: "team", name: "Store / Production Staff", quantity: "2", unit_cost: "16000", requirement: "Safety gear, uniform & POS tablet" },
    { category: "team", name: "Delivery & Packing Rider", quantity: "1", unit_cost: "14000", requirement: "Two-wheeler allowance + delivery bag" },
    { category: "server", name: "Billing software, store website & Wi-Fi", quantity: "1", unit_cost: "3000", requirement: "POS app + online store hosting" },
    { category: "other", name: "Packaging consumables & local flyers", quantity: "1", unit_cost: "9000", requirement: "Cartons, labels & local promo" },
  ],
};

export default function Expenses() {
  const { id } = useParams();
  const nav = useNavigate();

  const [title, setTitle] = useState("");
  const [items, setItems] = useState(null);
  const [step3bMonthly, setStep3bMonthly] = useState(0);
  const [pricingSummary, setPricingSummary] = useState(null);
  const [syncToPricing, setSyncToPricing] = useState(true);

  const [aiBusy, setAiBusy] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [msg, setMsg] = useState("");

  useEffect(() => {
    (async () => {
      try {
        const [idea, data] = await Promise.all([
          api(`/api/ideas/${id}`),
          api(`/api/ideas/${id}/expenses`),
        ]);
        setTitle(idea.title);
        setStep3bMonthly(data.step3b_monthly_cost || 0);
        setPricingSummary(data.pricing_summary || null);
        if (data.has_saved_expenses && data.items?.length > 0) {
          setItems(
            data.items.map((it) => ({
              category: it.category,
              name: it.name,
              quantity: String(it.quantity ?? 1),
              unit_cost: String(it.unit_cost ?? 0),
              requirement: it.requirement || "",
            })),
          );
        } else {
          const isPhysical = [
            "Food and grocery",
            "Shop or retail",
            "Retail and shops",
            "Physical product",
            "Services",
            "Manufacturing",
          ].includes(idea.business_type);
          const defaultPreset = isPhysical ? "Retail / workshop setup" : "Lean remote team";
          setItems(EXPENSE_PRESETS[defaultPreset].map((it) => ({ ...it })));
        }
      } catch (e) {
        setError(e.message);
      }
    })();
  }, [id]);

  const totals = useMemo(() => {
    const sums = { rent: 0, team: 0, server: 0, other: 0 };
    let headcount = 0;
    (items || []).forEach((it) => {
      const qty = Math.max(1, Math.trunc(Number(it.quantity) || 1));
      const uc = Math.max(0, Number(it.unit_cost) || 0);
      const line = qty * uc;
      const cat = sums[it.category] !== undefined ? it.category : "other";
      sums[cat] += line;
      if (cat === "team") headcount += qty;
    });
    const operating = sums.rent + sums.team + sums.server + sums.other;
    const grand = operating + step3bMonthly;
    return { ...sums, headcount, operating, grand };
  }, [items, step3bMonthly]);

  const liveForecast = useMemo(() => {
    if (!pricingSummary) return null;
    return calculatePricing(
      pricingSummary.final_price,
      pricingSummary.cost_per_unit,
      totals.grand,
      pricingSummary.monthly_growth,
      pricingSummary.startup_total,
    );
  }, [pricingSummary, totals.grand]);

  const addRow = (catKey) => {
    setItems((prev) => [
      ...(prev || []),
      {
        category: catKey,
        name: "",
        quantity: "1",
        unit_cost: catKey === "team" ? "15000" : "2000",
        requirement: "",
      },
    ]);
  };

  const updateRow = (idx, field, val) => {
    setItems((prev) => prev.map((r, i) => (i === idx ? { ...r, [field]: val } : r)));
  };

  const removeRow = (idx) => {
    setItems((prev) => prev.filter((_, i) => i !== idx));
  };

  const applyPreset = (presetName) => {
    setError("");
    setMsg(`Loaded "${presetName}" expense template. Adjust any role, rent, or server cost.`);
    setItems(EXPENSE_PRESETS[presetName].map((it) => ({ ...it })));
  };

  const suggestWithAi = async () => {
    setAiBusy(true);
    setError("");
    setMsg("");
    try {
      const res = await api(`/api/ideas/${id}/expenses/ai-suggest`, { method: "POST" });
      if (!res.available) {
        setMsg(res.message || "AI suggestions are unavailable right now. Use presets or add rows manually.");
        return;
      }
      setItems(
        (res.items || []).map((it) => ({
          category: it.category || "other",
          name: it.name || "",
          quantity: String(it.quantity ?? 1),
          unit_cost: String(it.unit_cost ?? 0),
          requirement: it.requirement || "",
        })),
      );
      setMsg(
        `AI generated ${res.items?.length || 0} tailored rent, team, server, and operating expense items.`,
      );
    } catch (e) {
      setError(e.message || "Could not generate expense suggestions.");
    } finally {
      setAiBusy(false);
    }
  };

  const save = async () => {
    setError("");
    setMsg("");
    const cleanItems = (items || [])
      .filter((it) => it.name.trim().length > 0)
      .map((it) => ({
        category: it.category,
        name: it.name.trim(),
        quantity: Math.max(1, Math.trunc(Number(it.quantity) || 1)),
        unit_cost: Math.max(0, Number(it.unit_cost) || 0),
        requirement: (it.requirement || "").trim(),
      }));

    setBusy(true);
    try {
      const saved = await api(`/api/ideas/${id}/expenses`, {
        method: "PUT",
        body: {
          items: cleanItems,
          sync_to_pricing: syncToPricing,
        },
      });
      setPricingSummary(saved.pricing_summary || null);
      setStep3bMonthly(saved.step3b_monthly_cost || 0);
      setItems(
        saved.items.map((it) => ({
          category: it.category,
          name: it.name,
          quantity: String(it.quantity),
          unit_cost: String(it.unit_cost),
          requirement: it.requirement || "",
        })),
      );
      setMsg(
        saved.pricing_summary?.synced
          ? `Saved expenses (₹${formatInr(saved.total_monthly_cost)}/mo) and synced fixed monthly cost to Step 5.`
          : `Saved monthly expenses (₹${formatInr(saved.total_monthly_cost)}/mo).`,
      );
      markStep6Done(id);
      notifyStepProgress();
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

  if (error && !items) return <StepError id={id} current={6} error={error} />;
  if (!items) {
    return (
      <PageLoader
        stepId={id}
        currentStep={6}
        title="Loading Step 6 · Expenses & team"
        subtitle="Loading office rent, team roles, servers, and pricing handoff totals..."
      />
    );
  }

  return (
    <div className="mx-auto max-w-[1120px] px-4 py-6 sm:px-6 sm:py-8">
      <StepBar id={id} current={6} />
      <p className="text-xs font-semibold uppercase tracking-wide text-[var(--muted)]">{title}</p>
      <h1 className="mb-2 mt-0.5 text-2xl font-bold tracking-tight text-[var(--text)] sm:text-3xl">
        Office rent, team salaries, servers &amp; monthly expenses
      </h1>
      <p className="mb-6 text-sm text-[var(--muted)]">
        List what it takes to run the business every month — office rent, who you need to hire &amp; what they require, servers, and other recurring bills — before running customer tests.
      </p>

      <div className="grid gap-6 md:grid-cols-[1.25fr_1fr]">
        <div className="space-y-5">
          <div className={card}>
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-semibold text-[var(--muted)]">Templates:</span>
                {Object.keys(EXPENSE_PRESETS).map((presetName) => (
                  <button
                    key={presetName}
                    type="button"
                    onClick={() => applyPreset(presetName)}
                    className={BTN_SECONDARY_SM}
                  >
                    {presetName}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={suggestWithAi}
                disabled={aiBusy}
                className={BTN_PRIMARY_SM}
              >
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{aiBusy ? "Generating..." : "Suggest team & costs with AI"}</span>
              </button>
            </div>
          </div>

          {CATEGORIES.map((cat) => {
            const Icon = cat.Icon;
            const catRows = items
              .map((row, idx) => ({ row, idx }))
              .filter(({ row }) => row.category === cat.key);
            const catSubtotal = totals[cat.key] || 0;

            return (
              <div key={cat.key} className={`${card} space-y-3`}>
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <h2 className="flex items-center gap-2 text-base font-semibold text-[var(--text)]">
                      <Icon className="h-4 w-4 text-[var(--muted)]" aria-hidden="true" />
                      <span>{cat.title}</span>
                    </h2>
                    <p className="mt-0.5 text-xs text-[var(--muted)]">{cat.desc}</p>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="text-xs font-bold text-[var(--text)]">
                      ₹{formatInr(catSubtotal)}/mo
                    </span>
                    <button
                      type="button"
                      onClick={() => addRow(cat.key)}
                      className={BTN_SECONDARY_SM}
                    >
                      <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{cat.addLabel}</span>
                    </button>
                  </div>
                </div>

                {catRows.length === 0 ? (
                  <p className="rounded-lg border border-dashed border-[var(--border)] bg-[var(--page)] p-3 text-xs text-[var(--muted)]">
                    No items in this category yet (₹0/mo). Click <strong className="text-[var(--text)]">{cat.addLabel}</strong> if needed.
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    {catRows.map(({ row, idx }) => {
                      const qty = Math.max(1, Math.trunc(Number(row.quantity) || 1));
                      const lineTotal = qty * Math.max(0, Number(row.unit_cost) || 0);
                      return (
                        <div
                          key={idx}
                          className="space-y-2.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--page)] p-3.5"
                        >
                          <div className="flex items-center gap-2">
                            <input
                              type="text"
                              placeholder={cat.namePlaceholder}
                              aria-label={`${cat.key} item ${idx + 1}`}
                              className="h-9 flex-1 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 text-sm font-medium text-[var(--text)] focus:border-[var(--brand)]"
                              value={row.name}
                              onChange={(e) => updateRow(idx, "name", e.target.value)}
                            />
                            <span className="shrink-0 text-xs font-bold text-[var(--text)]">
                              ₹{formatInr(lineTotal)}/mo
                            </span>
                            <ConfirmRemoveButton
                              compact
                              ariaLabel={`Remove ${cat.key} item ${idx + 1}`}
                              isNonEmpty={Boolean((row.name || "").trim() || Number(row.unit_cost) > 0)}
                              onConfirm={() => removeRow(idx)}
                            />
                          </div>

                          <div className="grid gap-2.5 sm:grid-cols-[0.7fr_1fr_1.6fr]">
                            <label className="block text-[11px] font-medium text-[var(--muted)]">
                              {cat.qtyLabel}
                              <input
                                type="number"
                                min="1"
                                max="1000"
                                className="mt-1 h-9 w-full rounded-lg border border-[var(--border)] bg-white px-2.5 text-sm text-[var(--text)] focus:border-[var(--brand)]"
                                value={row.quantity}
                                onChange={(e) => updateRow(idx, "quantity", e.target.value)}
                              />
                            </label>
                            <label className="block text-[11px] font-medium text-[var(--muted)]">
                              {cat.costLabel}
                              <input
                                type="number"
                                min="0"
                                className="mt-1 h-9 w-full rounded-lg border border-[var(--border)] bg-white px-2.5 text-sm font-semibold text-[var(--text)] focus:border-[var(--brand)]"
                                value={row.unit_cost}
                                onChange={(e) => updateRow(idx, "unit_cost", e.target.value)}
                              />
                            </label>
                            <label className="block text-[11px] font-medium text-[var(--muted)]">
                              {cat.reqLabel}
                              <input
                                type="text"
                                placeholder={cat.reqPlaceholder}
                                className="mt-1 h-9 w-full rounded-lg border border-[var(--border)] bg-white px-2.5 text-sm text-[var(--text)] focus:border-[var(--brand)]"
                                value={row.requirement}
                                onChange={(e) => updateRow(idx, "requirement", e.target.value)}
                              />
                            </label>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        <div className="space-y-4">
          <div className={card}>
            <h2 className="mb-3 text-base font-semibold text-[var(--text)]">Monthly burn summary</h2>
            <div className="space-y-2.5 text-sm">
              <div className="flex justify-between text-[var(--muted)]">
                <span>Office rent &amp; utilities</span>
                <span className="font-semibold text-[var(--text)]">₹{formatInr(totals.rent)}</span>
              </div>
              <div className="flex justify-between text-[var(--muted)]">
                <span>Team salaries ({totals.headcount} {totals.headcount === 1 ? "person" : "people"})</span>
                <span className="font-semibold text-[var(--text)]">₹{formatInr(totals.team)}</span>
              </div>
              <div className="flex justify-between text-[var(--muted)]">
                <span>Servers, cloud &amp; tools</span>
                <span className="font-semibold text-[var(--text)]">₹{formatInr(totals.server)}</span>
              </div>
              <div className="flex justify-between text-[var(--muted)]">
                <span>Other monthly expenses</span>
                <span className="font-semibold text-[var(--text)]">₹{formatInr(totals.other)}</span>
              </div>
              {step3bMonthly > 0 && (
                <div className="flex justify-between text-[var(--muted)]">
                  <span>Step 4 Stand out monthly items</span>
                  <span className="font-semibold text-[var(--text)]">₹{formatInr(step3bMonthly)}</span>
                </div>
              )}
              <div className="flex justify-between border-t border-[var(--border-subtle)] pt-3 text-base font-bold text-[var(--text)]">
                <span>Total monthly burn</span>
                <span className="text-[var(--text)]">₹{formatInr(totals.grand)}/mo</span>
              </div>
            </div>
          </div>

          {liveForecast && (
            <div className={card}>
              <h2 className="mb-1 text-base font-semibold text-[var(--text)]">Impact on profit &amp; payback</h2>
              <p className="mb-3 text-xs text-[var(--muted)]">
                Calculated using Step 5 unit price (₹{formatInr(pricingSummary.final_price)} − ₹{formatInr(pricingSummary.cost_per_unit)}) and {formatInr(pricingSummary.monthly_growth)} new/mo.
              </p>

              {liveForecast.impossible ? (
                <p className={`text-xs ${ALERT_DANGER}`}>
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{liveForecast.message} Adjust price in Step 5 first.</span>
                </p>
              ) : (
                <div className="grid grid-cols-2 gap-3">
                  <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--page)] p-3">
                    <p className="text-xs text-[var(--muted)]">Break-even sales</p>
                    <p className="mt-0.5 text-xl font-bold text-[var(--text)]">
                      {formatInr(liveForecast.breakEvenUnits)} /mo
                    </p>
                  </div>
                  <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--page)] p-3">
                    <div className="flex items-center justify-between gap-1">
                      <p className="text-xs text-[var(--muted)]">First profit</p>
                      {liveForecast.firstProfitMonth && liveForecast.firstProfitMonth <= 12 && (
                        <span className="inline-flex h-4 w-4 items-center justify-center rounded-full bg-[var(--success-strong-bg)] text-[var(--success)]" title="Within 12 months">
                          <Check className="h-2.5 w-2.5" aria-hidden="true" />
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 text-xl font-bold text-[var(--text)]">
                      {liveForecast.firstProfitMonth ? `Month ${liveForecast.firstProfitMonth}` : "Not within 3 yrs"}
                    </p>
                  </div>
                  <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--page)] p-3">
                    <div className="flex items-center justify-between gap-1">
                      <p className="text-xs text-[var(--muted)]">Payback</p>
                      {liveForecast.paybackMonth && liveForecast.paybackMonth <= 12 && (
                        <span className="inline-flex h-4 w-4 items-center justify-center rounded-full bg-[var(--success-strong-bg)] text-[var(--success)]" title="Within 12 months">
                          <Check className="h-2.5 w-2.5" aria-hidden="true" />
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 text-xl font-bold text-[var(--text)]">
                      {liveForecast.paybackMonth ? `Month ${liveForecast.paybackMonth}` : "Not within 3 yrs"}
                    </p>
                  </div>
                  <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--page)] p-3">
                    <p className="text-xs text-[var(--muted)]">Money needed</p>
                    <p className="mt-0.5 text-xl font-bold text-[var(--text)]">
                      ₹{formatInr(liveForecast.cashNeeded)}
                    </p>
                  </div>
                </div>
              )}

              <label className="mt-3.5 flex cursor-pointer items-center gap-2 text-xs text-[var(--muted)]">
                <input
                  type="checkbox"
                  className="accent-[var(--brand)]"
                  checked={syncToPricing}
                  onChange={(e) => setSyncToPricing(e.target.checked)}
                />
                <span>
                  Sync <strong className="text-[var(--text)]">₹{formatInr(totals.grand)}/mo</strong> into Step 5 fixed monthly cost when saving
                </span>
              </label>
            </div>
          )}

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
              <span>Next: test with people</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

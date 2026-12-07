import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Cpu, History, Save, ShieldCheck, Trash2 } from "lucide-react";
import { api } from "../lib/api";
import PageLoader from "../components/PageLoader";

const card = "rounded-xl border border-[#E5E5E5] bg-white p-5 sm:p-6 shadow-[0_1px_2px_rgba(0,0,0,0.03)]";
const box = "mt-1.5 h-10 w-full rounded-lg border border-[#D4D4D4] bg-white px-3 text-sm text-[#171717] transition-colors focus:border-[#DC2626]";

export default function Admin() {
  const { t } = useTranslation();
  const [data, setData] = useState(null);
  const [aiCosts, setAiCosts] = useState(null);
  const [versionName, setVersionName] = useState("");
  const [pot, setPot] = useState(null);
  const [error, setError] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);

  const load = () => {
    api("/api/admin/rules")
      .then((res) => {
        setData(res);
        setPot(res.active.parameters.potential);
        setVersionName(`${res.active.name}-edit`);
      })
      .catch((e) => setError(e.message));
    api("/api/admin/ai-costs")
      .then((c) => setAiCosts(c))
      .catch(() => {});
  };

  useEffect(() => {
    load();
  }, []);

  const saveVersion = async (e) => {
    e.preventDefault();
    setError("");
    setMsg("");
    setBusy(true);
    try {
      const updated = await api("/api/admin/rules", {
        method: "PUT",
        body: {
          name: versionName.trim() || "custom-rules",
          parameters: { potential: pot },
        },
      });
      setData(updated);
      setPot(updated.active.parameters.potential);
      setVersionName(`${updated.active.name}-edit`);
      setMsg(`Saved active rule version "${updated.active.name}".`);
    } catch (e2) {
      setError(e2.message);
    } finally {
      setBusy(false);
    }
  };

  const deleteSpam = async (responseId) => {
    setError("");
    try {
      await api(`/api/admin/responses/${responseId}`, { method: "DELETE" });
      load();
    } catch (e) {
      setError(e.message);
    }
  };

  if (error && !data) return <p className="p-6 text-sm text-[#DC2626]">{error}</p>;
  if (!data || !pot) {
    return (
      <PageLoader
        variant="table"
        title="Loading admin controls"
        subtitle="Loading scoring rule versions, weight presets, and AI cost telemetry..."
      />
    );
  }

  return (
    <div className="mx-auto max-w-[1120px] space-y-6 px-4 py-6 sm:px-6 sm:py-8">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight text-[#171717] sm:text-3xl">
          <ShieldCheck className="h-6 w-6 text-[#DC2626]" />
          <span>{t("admin.heading")}</span>
        </h1>
        <p className="mt-1 text-sm text-[#737373]">
          {t("admin.activeVersion")}: <span className="font-semibold text-[#DC2626]">{data.active.name}</span>
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-4">
        {[
          ["Users", data.stats.users],
          ["Ideas", data.stats.ideas],
          ["Assessments", data.stats.assessments],
          ["Public responses", data.stats.public_responses],
        ].map(([label, val]) => (
          <div key={label} className={card}>
            <p className="text-xs font-medium text-[#737373]">{label}</p>
            <p className="mt-1 text-3xl font-bold text-[#171717]">{val}</p>
          </div>
        ))}
      </div>

      {aiCosts && (
        <div className={`${card} space-y-4`}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 text-base font-semibold text-[#171717]">
              <Cpu className="h-4 w-4 text-[#DC2626]" />
              <span>AI Report Generation & Cost Telemetry</span>
            </h2>
            <span
              className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                aiCosts.daily_limit_reached
                  ? "bg-[#FEE2E2] text-[#991B1B]"
                  : aiCosts.budget_alert_triggered
                  ? "bg-[#FEF3C7] text-[#92400E]"
                  : "bg-[#DCFCE7] text-[#166534]"
              }`}
            >
              24h Spend: ₹{aiCosts.today_cost_inr.toFixed(2)} / ₹{aiCosts.daily_budget_inr} cap
            </span>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] p-3">
              <p className="text-xs text-[#737373]">Total AI Reports</p>
              <p className="mt-1 text-xl font-bold text-[#171717]">
                {aiCosts.total_reports}{" "}
                <span className="text-xs font-normal text-[#737373]">
                  ({aiCosts.completed_reports} ok · {aiCosts.failed_reports} failed)
                </span>
              </p>
            </div>
            <div className="rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] p-3">
              <p className="text-xs text-[#737373]">Tokens Used (In / Out+Think)</p>
              <p className="mt-1 text-sm font-bold text-[#171717]">
                {aiCosts.total_input_tokens.toLocaleString()} /{" "}
                {(aiCosts.total_output_tokens + aiCosts.total_thinking_tokens).toLocaleString()}
              </p>
            </div>
            <div className="rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] p-3">
              <p className="text-xs text-[#737373]">Total Lifetime Spend</p>
              <p className="mt-1 text-xl font-bold text-[#DC2626]">
                ₹{aiCosts.total_cost_inr.toFixed(2)}{" "}
                <span className="text-xs font-normal text-[#737373]">(${aiCosts.total_cost_usd.toFixed(3)})</span>
              </p>
            </div>
            <div className="rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] p-3">
              <p className="text-xs text-[#737373]">Fallback Sections & Latency</p>
              <p className="mt-1 text-xl font-bold text-[#171717]">
                {aiCosts.fallback_sections}{" "}
                <span className="text-xs font-normal text-[#737373]">
                  fallbacks · {(aiCosts.avg_duration_ms / 1000).toFixed(1)}s avg
                </span>
              </p>
            </div>
          </div>
          {aiCosts.by_model?.length > 0 && (
            <div className="overflow-x-auto rounded-lg border border-[#E5E5E5]">
              <table className="min-w-full divide-y divide-[#E5E5E5] text-left text-xs">
                <thead className="bg-[#FAFAFA] text-[#737373]">
                  <tr>
                    <th className="px-3 py-2">Model</th>
                    <th className="px-3 py-2">Reports</th>
                    <th className="px-3 py-2">Input</th>
                    <th className="px-3 py-2">Output + Think</th>
                    <th className="px-3 py-2">Spend (INR)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5E5E5]">
                  {aiCosts.by_model.map((m) => (
                    <tr key={m.model_name}>
                      <td className="px-3 py-2 font-medium text-[#171717]">{m.model_name}</td>
                      <td className="px-3 py-2">{m.reports_count}</td>
                      <td className="px-3 py-2">{m.input_tokens.toLocaleString()}</td>
                      <td className="px-3 py-2">{(m.output_tokens + m.thinking_tokens).toLocaleString()}</td>
                      <td className="px-3 py-2 font-semibold text-[#DC2626]">₹{m.cost_inr.toFixed(2)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      <form onSubmit={saveVersion} className={`${card} space-y-4`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-semibold text-[#171717]">Edit potential scoring rules (creates a new version)</h2>
          <button
            type="submit"
            disabled={busy}
            className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-[#DC2626] px-4 text-sm font-semibold text-white shadow-[0_1px_2px_rgba(220,38,38,0.2)] transition-colors hover:bg-[#991B1B]"
          >
            <Save className="h-4 w-4" />
            <span>{busy ? "Saving..." : t("admin.saveVersion")}</span>
          </button>
        </div>

        <label className="block max-w-sm text-sm font-medium text-[#171717]">New version name
          <input
            type="text"
            className={box}
            value={versionName}
            onChange={(e) => setVersionName(e.target.value)}
            required
            minLength={2}
          />
        </label>

        <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {Object.entries(pot.weights).map(([k, v]) => (
            <label key={k} className="text-xs font-medium text-[#525252]">Weight: {k}
              <input
                type="number"
                step="0.05"
                min="0"
                max="1"
                className={box}
                value={v}
                onChange={(e) =>
                  setPot((p) => ({
                    ...p,
                    weights: { ...p.weights, [k]: Number(e.target.value) || 0 },
                  }))
                }
              />
            </label>
          ))}
        </div>

        <div className="grid gap-3 sm:grid-cols-3">
          <label className="text-xs font-medium text-[#525252]">Flag penalty each
            <input
              type="number"
              min="0"
              className={box}
              value={pot.flag_penalty_each}
              onChange={(e) => setPot((p) => ({ ...p, flag_penalty_each: Number(e.target.value) || 0 }))}
            />
          </label>
          <label className="text-xs font-medium text-[#525252]">Flag penalty max
            <input
              type="number"
              min="0"
              className={box}
              value={pot.flag_penalty_max}
              onChange={(e) => setPot((p) => ({ ...p, flag_penalty_max: Number(e.target.value) || 0 }))}
            />
          </label>
          <label className="text-xs font-medium text-[#525252]">Sample market price (₹)
            <input
              type="number"
              min="1"
              className={box}
              value={pot.market_price_sample}
              onChange={(e) => setPot((p) => ({ ...p, market_price_sample: Number(e.target.value) || 180 }))}
            />
          </label>
        </div>

        {error && <p className="text-sm font-medium text-[#DC2626]">{error}</p>}
        {msg && <p className="text-sm font-medium text-[#16A34A]">{msg}</p>}
      </form>

      <div className="grid gap-4 md:grid-cols-2">
        <div className={card}>
          <h2 className="mb-3 flex items-center gap-2 text-base font-semibold text-[#171717]">
            <History className="h-4 w-4 text-[#DC2626]" />
            <span>{t("admin.history")}</span>
          </h2>
          <ul className="space-y-2 text-sm">
            {data.history.map((h) => (
              <li key={h.id} className="flex items-center justify-between border-t border-[#E5E5E5] pt-2.5">
                <div>
                  <span className="font-medium text-[#171717]">{h.name}</span>
                  <span className="ml-2 text-xs text-[#737373]">
                    {new Date(h.created_at).toLocaleString("en-IN")}
                  </span>
                </div>
                {h.is_active && (
                  <span className="rounded-full bg-[#FEE2E2] px-2.5 py-0.5 text-xs font-semibold text-[#991B1B]">Active</span>
                )}
              </li>
            ))}
          </ul>
        </div>

        <div className={card}>
          <h2 className="mb-3 text-base font-semibold text-[#171717]">{t("admin.moderation")}</h2>
          {data.recent_responses.length === 0 ? (
            <p className="text-sm text-[#737373]">No public responses yet.</p>
          ) : (
            <ul className="space-y-2 text-sm">
              {data.recent_responses.map((r) => (
                <li key={r.id} className="flex items-center justify-between border-t border-[#E5E5E5] pt-2.5">
                  <div>
                    <span className="text-[#171717]">Response #{r.id} (Test {r.test_id})</span>
                    {r.email && <span className="ml-2 text-xs text-[#737373]">{r.email}</span>}
                  </div>
                  <button
                    type="button"
                    onClick={() => deleteSpam(r.id)}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-[#DC2626] hover:underline"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>Remove spam</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}

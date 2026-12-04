import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { api } from "../lib/api";

const card = "rounded-xl border border-[#E3E1D8] bg-white p-4";
const box = "mt-1 w-full rounded-lg border border-[#CFCDC2] bg-white p-2 text-sm";

export default function Admin() {
  const { t } = useTranslation();
  const [data, setData] = useState(null);
  const [versionName, setVersionName] = useState("");
  const [pot, setPot] = useState(null);
  const [error, setError] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);

  const load = () =>
    api("/api/admin/rules")
      .then((res) => {
        setData(res);
        setPot(res.active.parameters.potential);
        setVersionName(`${res.active.name}-edit`);
      })
      .catch((e) => setError(e.message));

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

  if (error && !data) return <p className="p-6 text-[#C0463A]">{error}</p>;
  if (!data || !pot) return <p className="p-6">Loading...</p>;

  return (
    <div className="mx-auto max-w-[1120px] p-6 space-y-5">
      <div>
        <h1 className="text-2xl font-semibold">{t("admin.heading")}</h1>
        <p className="text-sm text-[#5F625B]">
          {t("admin.activeVersion")}: <span className="font-semibold text-[#2F6F5E]">{data.active.name}</span>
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
            <p className="text-xs text-[#5F625B]">{label}</p>
            <p className="text-3xl font-semibold">{val}</p>
          </div>
        ))}
      </div>

      <form onSubmit={saveVersion} className={`${card} space-y-4`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-semibold">Edit potential scoring rules (creates a new version)</h2>
          <button
            type="submit"
            disabled={busy}
            className="rounded-lg bg-[#2F6F5E] px-4 py-2 text-sm font-medium text-white"
          >
            {busy ? "Saving..." : t("admin.saveVersion")}
          </button>
        </div>

        <label className="block max-w-sm text-sm">New version name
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
            <label key={k} className="text-xs">Weight: {k}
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
          <label className="text-xs">Flag penalty each
            <input
              type="number"
              min="0"
              className={box}
              value={pot.flag_penalty_each}
              onChange={(e) => setPot((p) => ({ ...p, flag_penalty_each: Number(e.target.value) || 0 }))}
            />
          </label>
          <label className="text-xs">Flag penalty max
            <input
              type="number"
              min="0"
              className={box}
              value={pot.flag_penalty_max}
              onChange={(e) => setPot((p) => ({ ...p, flag_penalty_max: Number(e.target.value) || 0 }))}
            />
          </label>
          <label className="text-xs">Sample market price (₹)
            <input
              type="number"
              min="1"
              className={box}
              value={pot.market_price_sample}
              onChange={(e) => setPot((p) => ({ ...p, market_price_sample: Number(e.target.value) || 180 }))}
            />
          </label>
        </div>

        {error && <p className="text-sm text-[#C0463A]">{error}</p>}
        {msg && <p className="text-sm text-[#2F6F5E]">{msg}</p>}
      </form>

      <div className="grid gap-4 md:grid-cols-2">
        <div className={card}>
          <h2 className="mb-3 font-semibold">{t("admin.history")}</h2>
          <ul className="space-y-2 text-sm">
            {data.history.map((h) => (
              <li key={h.id} className="flex items-center justify-between border-t border-[#E3E1D8] pt-2">
                <div>
                  <span className="font-medium">{h.name}</span>
                  <span className="ml-2 text-xs text-[#5F625B]">
                    {new Date(h.created_at).toLocaleString("en-IN")}
                  </span>
                </div>
                {h.is_active && (
                  <span className="rounded-full bg-[#E6F0EC] px-2 py-0.5 text-xs text-[#2F6F5E]">Active</span>
                )}
              </li>
            ))}
          </ul>
        </div>

        <div className={card}>
          <h2 className="mb-3 font-semibold">{t("admin.moderation")}</h2>
          {data.recent_responses.length === 0 ? (
            <p className="text-sm text-[#5F625B]">No public responses yet.</p>
          ) : (
            <ul className="space-y-2 text-sm">
              {data.recent_responses.map((r) => (
                <li key={r.id} className="flex items-center justify-between border-t border-[#E3E1D8] pt-2">
                  <div>
                    <span>Response #{r.id} (Test {r.test_id})</span>
                    {r.email && <span className="ml-2 text-xs text-[#5F625B]">{r.email}</span>}
                  </div>
                  <button
                    type="button"
                    onClick={() => deleteSpam(r.id)}
                    className="text-xs text-[#C0463A] underline"
                  >
                    Remove spam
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

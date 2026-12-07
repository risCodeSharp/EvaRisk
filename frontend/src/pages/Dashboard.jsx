import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Copy, ExternalLink, GitCompareArrows, Lightbulb, Loader2, Plus, Trash2 } from "lucide-react";
import { api } from "../lib/api";
import { UI } from "../components/ui";
import PageLoader from "../components/PageLoader";

const STEP_ROUTE = {
  1: "idea",
  2: "potential",
  3: "competitors",
  4: "standout",
  5: "pricing",
  6: "expenses",
  7: "tests",
  8: "summary",
};

export default function Dashboard() {
  const { t } = useTranslation();
  const nav = useNavigate();
  const [ideas, setIdeas] = useState(null);
  const [selected, setSelected] = useState([]);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState("");

  const load = () =>
    api("/api/ideas").then(setIdeas).catch((e) => setError(e.message));

  useEffect(() => { load(); }, []);

  const create = async () => {
    if (creating) return;
    setError("");
    setCreating(true);
    try {
      const idea = await api("/api/ideas", { method: "POST", body: {} });
      nav(`/ideas/${idea.id}/idea`);
    } catch (e) {
      setError(e.message);
      setCreating(false);
    }
  };

  const duplicate = async (id) => {
    try {
      await api(`/api/ideas/${id}/duplicate`, { method: "POST" });
      load();
    } catch (e) { setError(e.message); }
  };

  const remove = async (id) => {
    if (!window.confirm("Delete this idea? This cannot be undone.")) return;
    try {
      await api(`/api/ideas/${id}`, { method: "DELETE" });
      setSelected((prev) => prev.filter((x) => x !== id));
      load();
    } catch (e) { setError(e.message); }
  };

  const toggleSelect = (id) => {
    setSelected((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id);
      if (prev.length >= 2) return [prev[1], id];
      return [...prev, id];
    });
  };

  const compareSelected = () => {
    if (selected.length === 2) nav(`/compare?a=${selected[0]}&b=${selected[1]}`);
  };

  return (
    <div className={UI.container}>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#171717]">{t("dashboard.title")}</h1>
          <p className="mt-1 text-sm text-[#737373]">
            Open any idea to continue, or select two ideas to compare side by side.
          </p>
        </div>
        <div className="flex flex-wrap gap-2.5">
          <button
            type="button"
            onClick={compareSelected}
            disabled={selected.length !== 2}
            className="inline-flex h-10 items-center gap-2 rounded-lg border border-[#E5E5E5] bg-white px-4 text-sm font-semibold text-[#171717] hover:border-[#DC2626] hover:text-[#DC2626] disabled:cursor-not-allowed disabled:opacity-50"
          >
            <GitCompareArrows className="h-4 w-4 text-[#DC2626]" />
            <span>{t("dashboard.compareSelected")} ({selected.length}/2)</span>
          </button>
          <button onClick={create} disabled={creating} className={UI.btnPrimary}>
            {creating ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
            <span>{creating ? "Starting idea..." : t("dashboard.startNew")}</span>
          </button>
        </div>
      </div>

      {error && (
        <p className="mb-4 rounded-lg border border-[#FECACA] bg-[#FEE2E2] px-4 py-3 text-sm font-medium text-[#991B1B]">
          {error}
        </p>
      )}
      {creating && (
        <div className="mb-6">
          <PageLoader
            inline
            variant="split"
            currentStep={1}
            title="Starting new idea · Preparing Step 1"
            subtitle="Setting up your 8-step validation workspace and unlocking Step 1 (Your idea)..."
          />
        </div>
      )}
      {!creating && ideas === null && !error && (
        <PageLoader
          inline
          variant="table"
          title="Loading your ideas"
          subtitle="Fetching saved startup ideas, validation progress, and success estimates..."
        />
      )}
      {ideas?.length === 0 && (
        <div className={`${UI.card} py-12 text-center`}>
          <div className="mx-auto mb-3 inline-flex h-12 w-12 items-center justify-center rounded-xl bg-[#FEE2E2] text-[#DC2626]">
            <Lightbulb className="h-6 w-6" />
          </div>
          <p className="text-base font-semibold text-[#171717]">{t("dashboard.empty")}</p>
          <p className="mt-1 text-sm text-[#737373]">Create your first idea to run an 8-step validation.</p>
          <button onClick={create} className={`${UI.btnPrimary} mt-5`}>
            <Plus className="h-4 w-4" />
            <span>{t("dashboard.startNew")}</span>
          </button>
        </div>
      )}

      {ideas?.length > 0 && (
        <div className="overflow-x-auto rounded-xl border border-[#E5E5E5] bg-white shadow-[0_1px_2px_rgba(0,0,0,0.03)]">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-[#E5E5E5] bg-[#FAFAFA] text-xs font-semibold uppercase tracking-wider text-[#737373]">
              <tr>
                <th className="w-8 px-2.5 py-3"></th>
                <th className="px-2.5 py-3">Idea</th>
                <th className="px-2.5 py-3">Type</th>
                <th className="px-2.5 py-3">Step</th>
                <th className="px-2.5 py-3">Score</th>
                <th className="hidden sm:table-cell px-2.5 py-3">Change</th>
                <th className="hidden md:table-cell px-2.5 py-3">Success</th>
                <th className="hidden lg:table-cell px-2.5 py-3">Updated</th>
                <th className="px-2.5 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5E5E5]">
              {ideas.map((i) => (
                <tr key={i.id} className="transition hover:bg-[#FAFAFA]">
                  <td className="px-2.5 py-3">
                    <input
                      type="checkbox"
                      aria-label={`Select ${i.title} to compare`}
                      className="h-4 w-4 rounded accent-[#DC2626]"
                      checked={selected.includes(i.id)}
                      onChange={() => toggleSelect(i.id)}
                    />
                  </td>
                  <td className="px-2.5 py-3 font-semibold text-[#171717] max-w-[160px] truncate">{i.title}</td>
                  <td className="px-2.5 py-3 text-[#737373] max-w-[115px] truncate">{i.business_type || "-"}</td>
                  <td className="px-2.5 py-3">
                    <span className="whitespace-nowrap rounded-full border border-[#E5E5E5] bg-[#FAFAFA] px-2 py-0.5 text-xs font-medium text-[#171717]">
                      {i.status === "finished" ? "Summary" : `Step ${i.current_step}`}
                    </span>
                  </td>
                  <td className="px-2.5 py-3 font-semibold text-[#171717]">
                    {i.latest_score !== null && i.latest_score !== undefined ? i.latest_score : "-"}
                  </td>
                  <td className="hidden sm:table-cell px-2.5 py-3">
                    {i.score_change === null || i.score_change === undefined ? (
                      <span className="text-[#737373]">-</span>
                    ) : (
                      <span className={i.score_change >= 0 ? "font-semibold text-[#16A34A]" : "font-semibold text-[#DC2626]"}>
                        {i.score_change >= 0 ? `+${i.score_change}` : i.score_change}
                      </span>
                    )}
                  </td>
                  <td className="hidden md:table-cell px-2.5 py-3">
                    {i.success_rate !== null && i.success_rate !== undefined ? (
                      <span
                        className={`rounded-full px-2 py-0.5 text-xs font-semibold ${
                          i.success_rate >= 70
                            ? "bg-[#DCFCE7] text-[#166534]"
                            : i.success_rate >= 50
                            ? "bg-[#FEF3C7] text-[#92400E]"
                            : "bg-[#FEE2E2] text-[#991B1B]"
                        }`}
                      >
                        {i.success_rate}%
                      </span>
                    ) : (
                      <span className="text-[#737373]">-</span>
                    )}
                  </td>
                  <td className="hidden lg:table-cell px-2.5 py-3 whitespace-nowrap text-xs text-[#737373]">
                    {i.updated_at ? new Date(i.updated_at).toLocaleDateString("en-IN") : "-"}
                  </td>
                  <td className="px-2.5 py-3 text-right whitespace-nowrap">
                    <div className="inline-flex items-center gap-1">
                      <button
                        type="button"
                        title="Open"
                        aria-label={`Open ${i.title}`}
                        className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[#DC2626] hover:bg-[#FEE2E2]"
                        onClick={() => nav(`/ideas/${i.id}/${i.status === "finished" ? "summary" : STEP_ROUTE[i.current_step] || "idea"}`)}
                      >
                        <ExternalLink className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        title="Duplicate"
                        aria-label={`Duplicate ${i.title}`}
                        className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[#737373] hover:bg-[#F5F5F5] hover:text-[#171717]"
                        onClick={() => duplicate(i.id)}
                      >
                        <Copy className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        title="Delete"
                        aria-label={`Delete ${i.title}`}
                        className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[#DC2626] hover:bg-[#FEE2E2]"
                        onClick={() => remove(i.id)}
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

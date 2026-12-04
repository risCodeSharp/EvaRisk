import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { api } from "../lib/api";

const STEP_ROUTE = {
  1: "idea",
  2: "potential",
  3: "competitors",
  4: "pricing",
  5: "tests",
  6: "summary",
};

export default function Dashboard() {
  const { t } = useTranslation();
  const nav = useNavigate();
  const [ideas, setIdeas] = useState(null);
  const [selected, setSelected] = useState([]);
  const [error, setError] = useState("");

  const load = () =>
    api("/api/ideas").then(setIdeas).catch((e) => setError(e.message));

  useEffect(() => { load(); }, []);

  const create = async () => {
    try {
      const idea = await api("/api/ideas", { method: "POST", body: {} });
      nav(`/ideas/${idea.id}/idea`);
    } catch (e) { setError(e.message); }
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
    <div className="mx-auto max-w-[1120px] p-6">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">{t("dashboard.title")}</h1>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={compareSelected}
            disabled={selected.length !== 2}
            className="rounded-lg border border-[#2F6F5E] px-4 py-2 text-sm font-medium text-[#2F6F5E] disabled:border-[#CFCDC2] disabled:text-[#5F625B] disabled:opacity-50"
          >
            {t("dashboard.compareSelected")} ({selected.length}/2)
          </button>
          <button onClick={create} className="rounded-lg bg-[#2F6F5E] px-4 py-2 font-medium text-white">
            {t("dashboard.startNew")}
          </button>
        </div>
      </div>

      {error && <p className="mb-3 text-sm text-[#C0463A]">{error}</p>}
      {ideas === null && !error && <p>Loading...</p>}
      {ideas?.length === 0 && (
        <p className="rounded-xl border border-[#E3E1D8] bg-white p-6">
          {t("dashboard.empty")}
        </p>
      )}

      {ideas?.length > 0 && (
        <div className="overflow-x-auto rounded-xl border border-[#E3E1D8] bg-white">
          <table className="w-full text-left text-sm">
            <thead className="bg-[#F6F5F0] text-[#5F625B]">
              <tr>
                <th className="p-3 w-8"></th>
                <th className="p-3">Idea</th>
                <th className="p-3">Type</th>
                <th className="p-3">Step</th>
                <th className="p-3">Latest score</th>
                <th className="p-3">Change</th>
                <th className="p-3">Success rate</th>
                <th className="p-3">Updated</th>
                <th className="p-3"></th>
              </tr>
            </thead>
            <tbody>
              {ideas.map((i) => (
                <tr key={i.id} className="border-t border-[#E3E1D8]">
                  <td className="p-3">
                    <input
                      type="checkbox"
                      aria-label={`Select ${i.title} to compare`}
                      checked={selected.includes(i.id)}
                      onChange={() => toggleSelect(i.id)}
                    />
                  </td>
                  <td className="p-3 font-medium">{i.title}</td>
                  <td className="p-3">{i.business_type || "-"}</td>
                  <td className="p-3">Step {i.current_step}</td>
                  <td className="p-3">{i.latest_score !== null && i.latest_score !== undefined ? i.latest_score : "-"}</td>
                  <td className="p-3">
                    {i.score_change === null || i.score_change === undefined ? (
                      "-"
                    ) : (
                      <span className={i.score_change >= 0 ? "text-[#2F6F5E] font-medium" : "text-[#C0463A] font-medium"}>
                        {i.score_change >= 0 ? `+${i.score_change}` : i.score_change}
                      </span>
                    )}
                  </td>
                  <td className="p-3">
                    {i.success_rate !== null && i.success_rate !== undefined ? `${i.success_rate}%` : "-"}
                  </td>
                  <td className="p-3">{i.updated_at ? new Date(i.updated_at).toLocaleDateString("en-IN") : "-"}</td>
                  <td className="space-x-3 p-3 text-right whitespace-nowrap">
                    <button
                      className="text-[#2F6F5E] underline"
                      onClick={() => nav(`/ideas/${i.id}/${STEP_ROUTE[i.current_step] || "idea"}`)}
                    >
                      Open
                    </button>
                    <button className="text-[#5F625B] underline" onClick={() => duplicate(i.id)}>
                      Duplicate
                    </button>
                    <button className="text-[#C0463A] underline" onClick={() => remove(i.id)}>
                      Delete
                    </button>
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

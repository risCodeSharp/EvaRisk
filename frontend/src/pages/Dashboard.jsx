import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { api } from "../lib/api";

export default function Dashboard() {
  const nav = useNavigate();
  const [ideas, setIdeas] = useState(null);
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

  const remove = async (id) => {
    if (!window.confirm("Delete this idea? This cannot be undone.")) return;
    try { await api(`/api/ideas/${id}`, { method: "DELETE" }); load(); }
    catch (e) { setError(e.message); }
  };

  return (
    <div className="mx-auto max-w-[1120px] p-6">
      <div className="mb-4 flex items-center justify-between">
        <h1 className="text-2xl font-semibold">Your ideas</h1>
        <button onClick={create} className="rounded-lg bg-[#2F6F5E] px-4 py-2 font-medium text-white">
          Start new idea
        </button>
      </div>

      {error && <p className="mb-3 text-sm text-[#C0463A]">{error}</p>}
      {ideas === null && !error && <p>Loading...</p>}
      {ideas?.length === 0 && (
        <p className="rounded-xl border border-[#E3E1D8] bg-white p-6">
          No ideas yet. Click "Start new idea" to begin.
        </p>
      )}

      {ideas?.length > 0 && (
        <div className="overflow-x-auto rounded-xl border border-[#E3E1D8] bg-white">
          <table className="w-full text-left text-sm">
            <thead className="bg-[#F6F5F0] text-[#5F625B]">
              <tr>
                <th className="p-3">Idea</th><th className="p-3">Type</th>
                <th className="p-3">Step</th><th className="p-3">Updated</th><th className="p-3"></th>
              </tr>
            </thead>
            <tbody>
              {ideas.map((i) => (
                <tr key={i.id} className="border-t border-[#E3E1D8]">
                  <td className="p-3 font-medium">{i.title}</td>
                  <td className="p-3">{i.business_type || "-"}</td>
                  <td className="p-3">Step {i.current_step}</td>
                  <td className="p-3">{i.updated_at ? new Date(i.updated_at).toLocaleDateString("en-IN") : "-"}</td>
                  <td className="space-x-3 p-3 text-right">
                    <button className="text-[#2F6F5E] underline"
                      onClick={() => nav(`/ideas/${i.id}/idea`)}>Open</button>
                    <button className="text-[#C0463A] underline"
                      onClick={() => remove(i.id)}>Delete</button>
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
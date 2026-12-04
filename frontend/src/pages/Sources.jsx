import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import StepBar from "../components/StepBar";
import { api } from "../lib/api";

export default function Sources() {
  const { id } = useParams();
  const [ideaTitle, setIdeaTitle] = useState("");
  const [sources, setSources] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    (async () => {
      try {
        const [idea, list] = await Promise.all([
          api(`/api/ideas/${id}`),
          api(`/api/ideas/${id}/sources`),
        ]);
        setIdeaTitle(idea.title);
        setSources(list);
      } catch (e) {
        setError(e.message);
      }
    })();
  }, [id]);

  if (error && !sources) return <p className="p-6 text-[#C0463A]">{error}</p>;
  if (!sources) return <p className="p-6">Loading...</p>;

  return (
    <div className="mx-auto max-w-[1120px] p-6 space-y-4">
      <StepBar id={id} current={6} />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-sm text-[#5F625B]">{ideaTitle}</p>
          <h1 className="text-2xl font-semibold">Sources and rules used</h1>
        </div>
        <Link to={`/ideas/${id}/summary`} className="rounded-lg border border-[#2F6F5E] px-3 py-1.5 text-sm text-[#2F6F5E]">
          Back to summary
        </Link>
      </div>

      <div className="overflow-x-auto rounded-xl border border-[#E3E1D8] bg-white">
        <table className="w-full text-left text-sm">
          <thead className="bg-[#F6F5F0] text-[#5F625B]">
            <tr>
              <th className="p-3">#</th>
              <th className="p-3">Title</th>
              <th className="p-3">Type</th>
              <th className="p-3">Link</th>
              <th className="p-3">Date read</th>
              <th className="p-3">What it was used for</th>
            </tr>
          </thead>
          <tbody>
            {sources.map((s) => (
              <tr key={s.number} className="border-t border-[#E3E1D8]">
                <td className="p-3">
                  <span className="rounded-full bg-[#E4EBF4] px-2.5 py-0.5 text-xs font-medium">
                    Source {s.number}
                  </span>
                </td>
                <td className="p-3 font-medium">{s.title}</td>
                <td className="p-3">{s.kind}</td>
                <td className="p-3">
                  {s.url ? (
                    <a href={s.url} target="_blank" rel="noreferrer" className="text-[#2F6F5E] underline break-all">
                      {s.url}
                    </a>
                  ) : (
                    "-"
                  )}
                </td>
                <td className="p-3">{new Date(s.retrieved_at).toLocaleDateString("en-IN")}</td>
                <td className="p-3 text-[#5F625B]">{s.used_for}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

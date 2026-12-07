import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { ArrowLeft, ExternalLink } from "lucide-react";
import StepBar from "../components/StepBar";
import PageLoader from "../components/PageLoader";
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

  if (error && !sources) return <p className="p-6 text-sm text-[#DC2626]">{error}</p>;
  if (!sources) {
    return (
      <PageLoader
        stepId={id}
        currentStep={8}
        variant="table"
        title="Loading linked sources"
        subtitle="Collecting competitor page citations, assumptions, and rule versions..."
      />
    );
  }

  return (
    <div className="mx-auto max-w-[1120px] space-y-5 px-4 py-6 sm:px-6 sm:py-8">
      <StepBar id={id} current={8} />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-[#DC2626]">{ideaTitle}</p>
          <h1 className="mt-0.5 text-2xl font-bold tracking-tight text-[#171717]">Sources and rules used</h1>
        </div>
        <Link to={`/ideas/${id}/summary`} className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-[#DC2626] bg-white px-4 text-sm font-semibold text-[#DC2626] transition-colors hover:bg-[#FEE2E2]/50">
          <ArrowLeft className="h-4 w-4" />
          <span>Back to summary</span>
        </Link>
      </div>

      <div className="overflow-x-auto rounded-xl border border-[#E5E5E5] bg-white shadow-[0_1px_2px_rgba(0,0,0,0.03)]">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-[#E5E5E5] bg-[#FAFAFA] text-xs font-semibold uppercase tracking-wide text-[#737373]">
            <tr>
              <th className="p-3.5">#</th>
              <th className="p-3.5">Title</th>
              <th className="p-3.5">Type</th>
              <th className="p-3.5">Link</th>
              <th className="p-3.5">Date read</th>
              <th className="p-3.5">What it was used for</th>
            </tr>
          </thead>
          <tbody>
            {sources.map((s) => (
              <tr key={s.number} className="border-t border-[#E5E5E5] hover:bg-[#FAFAFA]">
                <td className="p-3.5">
                  <span className="rounded-full bg-[#FEE2E2] px-2.5 py-0.5 text-xs font-semibold text-[#991B1B]">
                    Source {s.number}
                  </span>
                </td>
                <td className="p-3.5 font-medium text-[#171717]">{s.title}</td>
                <td className="p-3.5 text-[#525252]">{s.kind}</td>
                <td className="p-3.5">
                  {s.url ? (
                    <a href={s.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 break-all text-[#DC2626] underline">
                      <span>{s.url}</span>
                      <ExternalLink className="h-3 w-3 shrink-0" />
                    </a>
                  ) : (
                    "—"
                  )}
                </td>
                <td className="p-3.5 text-[#525252]">{new Date(s.retrieved_at).toLocaleDateString("en-IN")}</td>
                <td className="p-3.5 text-[#737373]">{s.used_for}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

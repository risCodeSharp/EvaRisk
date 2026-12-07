import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { ShieldCheck } from "lucide-react";
import AiReportDashboard from "../components/AiReportDashboard";
import PageLoader from "../components/PageLoader";

const BASE = (import.meta.env.VITE_API_URL || "http://127.0.0.1:8000").replace(/\/+$/, "");

export default function PublicAiReport() {
  const { token } = useParams();
  const [data, setData] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(`${BASE}/api/public/reports/${token}`);
        const json = await res.json();
        if (!res.ok) throw new Error(json.detail || "Shared report link is invalid or revoked.");
        if (!cancelled) setData(json);
      } catch (e) {
        if (!cancelled) setError(e.message);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [token]);

  if (error) {
    return (
      <div className="mx-auto max-w-[760px] px-4 py-12">
        <div className="rounded-xl border border-[#E5E5E5] bg-white p-6 text-center shadow-sm">
          <p className="text-base font-bold text-[#DC2626]">Report Unavailable</p>
          <p className="mt-1 text-sm text-[#737373]">{error}</p>
        </div>
      </div>
    );
  }

  if (!data) {
    return (
      <PageLoader
        maxWidth="max-w-[1160px]"
        title="Loading shared AI validation report"
        subtitle="Verifying report snapshot, Fact Pack citations, and financial charts..."
      />
    );
  }

  return (
    <div className="mx-auto max-w-[1160px] space-y-5 px-4 py-6 sm:px-6 sm:py-8">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#E5E5E5] bg-white px-4 py-3 text-xs text-[#525252]">
        <div className="flex items-center gap-2">
          <ShieldCheck className="h-4 w-4 text-[#DC2626]" />
          <span>
            <strong className="text-[#171717]">Read-Only EvaRisk Report Snapshot</strong> · Shared for investor/advisor review (personal contacts & API telemetry hidden).
          </span>
        </div>
        <span>Generated {new Date(data.generated_at).toLocaleDateString("en-IN")}</span>
      </div>

      <AiReportDashboard publicData={data} publicToken={token} />
    </div>
  );
}

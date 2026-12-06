import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import {
  AlertTriangle,
  BarChart3,
  BookOpen,
  CalendarCheck,
  Check,
  Clock,
  Copy,
  Download,
  FileText,
  History,
  IndianRupee,
  Share2,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Target,
  TrendingUp,
} from "lucide-react";
import StepBar from "../components/StepBar";
import StepError from "../components/StepError";
import AiReportDashboard from "../components/AiReportDashboard";
import { api, getToken } from "../lib/api";
import { formatInr } from "../lib/pricing";

const BASE = (import.meta.env.VITE_API_URL || "http://127.0.0.1:8000").replace(/\/+$/, "");
const card = "rounded-xl border border-[#E5E5E5] bg-white p-5 sm:p-6 shadow-[0_1px_2px_rgba(0,0,0,0.03)]";
const tagCls = "inline-block rounded-full border border-[#E5E5E5] bg-[#FAFAFA] px-2.5 py-0.5 text-[11px] font-medium text-[#525252]";

export default function Summary() {
  const { t } = useTranslation();
  const { id, token } = useParams();
  const isPublic = Boolean(token);
  const nav = useNavigate();

  const [data, setData] = useState(null);
  const [publicAiData, setPublicAiData] = useState(null);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [activeTab, setActiveTab] = useState("ai");

  useEffect(() => {
    (async () => {
      try {
        if (isPublic) {
          const res = await fetch(`${BASE}/api/public/summary/${token}`);
          const json = await res.json();
          if (res.ok) {
            setData(json);
          } else {
            const aiRes = await fetch(`${BASE}/api/public/reports/${token}`);
            const aiJson = await aiRes.json();
            if (!aiRes.ok) throw new Error(json.detail || aiJson.detail || "Shared summary not found");
            setPublicAiData(aiJson);
          }
        } else {
          const json = await api(`/api/ideas/${id}/summary`);
          setData(json);
        }
      } catch (e) {
        setError(e.message);
      }
    })();
  }, [id, token, isPublic]);

  const downloadPdf = async () => {
    setDownloading(true);
    setError("");
    try {
      const res = await fetch(`${BASE}/api/ideas/${id}/summary.pdf`, {
        headers: { Authorization: `Bearer ${getToken()}` },
      });
      if (!res.ok) throw new Error("Could not download PDF");
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `idea-${id}-summary.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (e) {
      setError(e.message);
    } finally {
      setDownloading(false);
    }
  };

  if (error && !data && !publicAiData) return <StepError id={!isPublic ? id : null} current={8} error={error} />;
  if (isPublic && publicAiData) {
    return (
      <div className="mx-auto max-w-[1160px] space-y-5 px-4 py-6 sm:px-6 sm:py-8">
        <AiReportDashboard publicData={publicAiData} publicToken={token} />
      </div>
    );
  }
  if (!data) return <p className="p-6 text-sm text-[#737373]">Loading...</p>;

  const h = data.headline;
  const shareUrl = data.share_token ? `${window.location.origin}/s/${data.share_token}` : "";

  const copyShare = () => {
    if (!shareUrl) return;
    navigator.clipboard?.writeText(shareUrl).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }).catch(() => {});
  };

  return (
    <div className="mx-auto max-w-[1120px] space-y-6 px-4 py-6 sm:px-6 sm:py-8">
      {!isPublic && <StepBar id={id} current={8} />}

      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-[#DC2626]">{data.idea_title} · {data.business_type}</p>
          <h1 className="mt-0.5 text-2xl font-bold tracking-tight text-[#171717] sm:text-3xl">{t("summary.heading")}</h1>
          <p className="mt-0.5 text-xs text-[#737373]">Rule version: {data.rule_version}</p>
        </div>

        {!isPublic && (
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => nav(`/ideas/${id}/pricing`)}
              className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-[#E5E5E5] bg-white px-3.5 text-sm font-medium text-[#171717] transition-colors hover:bg-[#FAFAFA]"
            >
              <SlidersHorizontal className="h-4 w-4 text-[#737373]" />
              <span>Edit price or quality</span>
            </button>
            <Link
              to={`/ideas/${id}/sources`}
              className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-[#DC2626] bg-white px-3.5 text-sm font-semibold text-[#DC2626] transition-colors hover:bg-[#FEE2E2]/50"
            >
              <BookOpen className="h-4 w-4" />
              <span>{t("summary.viewSources")} ({data.sources.length})</span>
            </Link>
            <button
              type="button"
              onClick={downloadPdf}
              disabled={downloading}
              className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-[#E5E5E5] bg-white px-3.5 text-sm font-semibold text-[#171717] transition-colors hover:bg-[#FAFAFA]"
            >
              <Download className="h-4 w-4 text-[#DC2626]" />
              <span>{downloading ? "Preparing PDF..." : "Quick Summary PDF"}</span>
            </button>
          </div>
        )}
      </div>

      {!isPublic && (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-[#E5E5E5] bg-white p-1.5 shadow-[0_1px_2px_rgba(0,0,0,0.03)]">
          <button
            type="button"
            onClick={() => setActiveTab("ai")}
            className={`inline-flex flex-1 items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-sm font-semibold transition-colors sm:flex-none ${
              activeTab === "ai"
                ? "bg-[#DC2626] text-white shadow-sm"
                : "text-[#525252] hover:bg-[#FAFAFA] hover:text-[#171717]"
            }`}
          >
            <Sparkles className="h-4 w-4" />
            <span>AI Validation Report (5–15 Pages)</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("quick")}
            className={`inline-flex flex-1 items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-sm font-semibold transition-colors sm:flex-none ${
              activeTab === "quick"
                ? "bg-[#FEE2E2] text-[#991B1B]"
                : "text-[#525252] hover:bg-[#FAFAFA] hover:text-[#171717]"
            }`}
          >
            <FileText className="h-4 w-4" />
            <span>Quick Deterministic Summary</span>
          </button>
        </div>
      )}

      {!isPublic && activeTab === "ai" ? (
        <AiReportDashboard ideaId={id} />
      ) : (
        <>

      {error && (
        <div className="rounded-lg border border-[#DC2626]/30 bg-[#FEF2F2] px-4 py-2.5 text-sm font-medium text-[#DC2626]">
          {error}
        </div>
      )}

      {/* Deterministic Verdict Snapshot Bar */}
      <div
        className={`flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[#E5E5E5] border-l-4 bg-white p-4 sm:p-5 shadow-[0_1px_2px_rgba(0,0,0,0.03)] ${
          h.success_rate >= 70 && h.payback_month
            ? "border-l-[#16A34A]"
            : h.success_rate >= 50
            ? "border-l-[#D97706]"
            : "border-l-[#DC2626]"
        }`}
      >
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-0.5 text-xs font-bold ${
                h.success_rate >= 70 && h.payback_month
                  ? "bg-[#DCFCE7] text-[#166534]"
                  : h.success_rate >= 50
                  ? "bg-[#FEF3C7] text-[#92400E]"
                  : "bg-[#FEE2E2] text-[#991B1B]"
              }`}
            >
              <ShieldCheck className="h-3.5 w-3.5" />
              <span>
                {h.success_rate >= 70 && h.payback_month
                  ? "Strong Deterministic Signal"
                  : h.success_rate >= 50
                  ? "Moderate — Needs Validation Proof"
                  : "High Risk — Tighten Costs & Proof"}
              </span>
            </span>
            <span className={tagCls}>Rule-based · {data.rule_version}</span>
          </div>
          <p className="text-xs leading-relaxed text-[#737373]">{data.disclaimer}</p>
        </div>
        {!isPublic && (
          <button
            type="button"
            onClick={() => setActiveTab("ai")}
            className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg bg-[#DC2626] px-3.5 text-xs font-semibold text-white hover:bg-[#991B1B]"
          >
            <Sparkles className="h-3.5 w-3.5" />
            <span>Open AI Validation Dossier</span>
          </button>
        )}
      </div>

      {/* Four headline numbers (section 5.8) */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div
          className={`${card} border-t-2 ${
            h.success_rate >= 70
              ? "border-t-[#16A34A]"
              : h.success_rate >= 50
              ? "border-t-[#D97706]"
              : "border-t-[#DC2626]"
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <p className="flex items-center gap-1.5 text-xs font-semibold text-[#737373]">
              <TrendingUp
                className={`h-3.5 w-3.5 ${
                  h.success_rate >= 70
                    ? "text-[#16A34A]"
                    : h.success_rate >= 50
                    ? "text-[#D97706]"
                    : "text-[#DC2626]"
                }`}
              />
              <span>Estimated success rate</span>
            </p>
            <span className={tagCls}>{h.success_source}</span>
          </div>
          <p
            className={`mt-2.5 text-3xl font-bold tracking-tight ${
              h.success_rate >= 70
                ? "text-[#16A34A]"
                : h.success_rate >= 50
                ? "text-[#D97706]"
                : "text-[#DC2626]"
            }`}
            aria-label="Success rate"
          >
            {h.success_rate}%
          </p>
          <p className="mt-1.5 text-xs text-[#737373]">
            {h.confidence} confidence · {h.has_tests ? `Potential ${h.potential_score} & Evidence ${h.evidence_score}` : `Untested (80% of ${h.potential_score})`}
          </p>
        </div>

        <div className={`${card} border-t-2 border-t-[#171717]`}>
          <div className="flex items-center justify-between gap-2">
            <p className="flex items-center gap-1.5 text-xs font-semibold text-[#737373]">
              <IndianRupee className="h-3.5 w-3.5 text-[#171717]" />
              <span>Cost to start</span>
            </p>
            <span className={tagCls}>{h.cost_source}</span>
          </div>
          <p className="mt-2.5 text-3xl font-bold tracking-tight text-[#171717]" aria-label="Cost to start">
            ₹{formatInr(h.cost_to_start)}
          </p>
          <p className="mt-1.5 text-xs text-[#737373]">
            Total cash before profit: <strong className="text-[#171717]">₹{formatInr(h.cash_needed)}</strong>
          </p>
        </div>

        <div className={`${card} border-t-2 ${h.first_profit_month ? "border-t-[#171717]" : "border-t-[#DC2626]"}`}>
          <div className="flex items-center justify-between gap-2">
            <p className="flex items-center gap-1.5 text-xs font-semibold text-[#737373]">
              <CalendarCheck className={`h-3.5 w-3.5 ${h.first_profit_month ? "text-[#171717]" : "text-[#DC2626]"}`} />
              <span>First profit</span>
            </p>
            <span className={tagCls}>{h.cost_source}</span>
          </div>
          <p
            className={`mt-2.5 text-2xl sm:text-3xl font-bold tracking-tight ${
              h.first_profit_month ? "text-[#171717]" : "text-[#DC2626]"
            }`}
            aria-label="First profit"
          >
            {h.first_profit_month ? `Month ${h.first_profit_month}` : "Not within 3 yrs"}
          </p>
          <p className="mt-1.5 text-xs text-[#737373]">First positive operating month</p>
        </div>

        <div className={`${card} border-t-2 ${h.payback_month ? "border-t-[#171717]" : "border-t-[#DC2626]"}`}>
          <div className="flex items-center justify-between gap-2">
            <p className="flex items-center gap-1.5 text-xs font-semibold text-[#737373]">
              <Clock className={`h-3.5 w-3.5 ${h.payback_month ? "text-[#171717]" : "text-[#DC2626]"}`} />
              <span>Money back (payback)</span>
            </p>
            <span className={tagCls}>{h.cost_source}</span>
          </div>
          <p
            className={`mt-2.5 text-2xl sm:text-3xl font-bold tracking-tight ${
              h.payback_month ? "text-[#171717]" : "text-[#DC2626]"
            }`}
            aria-label="Payback"
          >
            {h.payback_month ? `Month ${h.payback_month}` : "Not within 3 yrs"}
          </p>
          <p className="mt-1.5 text-xs text-[#737373]">Cumulative capital recovered</p>
        </div>
      </div>

      {/* Six structured summary cards */}
      <div className="grid gap-4 md:grid-cols-2">
        {data.sections.map((sec, idx) => {
          const isLead = idx === 0 || idx === 5;
          const IconComp = idx === 0 ? Target : idx === 1 ? BarChart3 : idx === 2 ? ShieldCheck : idx === 3 ? IndianRupee : idx === 4 ? Sparkles : AlertTriangle;
          return (
            <div
              key={sec.key}
              className={`${card} transition-colors ${isLead ? "border-l-4 border-l-[#DC2626] bg-[#FAFAFA]/40" : ""}`}
            >
              <div className="mb-2.5 flex items-center justify-between gap-2">
                <h2 className="flex items-center gap-2 text-base font-bold text-[#171717]">
                  <span className="inline-flex h-6 w-6 items-center justify-center rounded-md bg-[#FEE2E2] text-[#DC2626]">
                    <IconComp className="h-3.5 w-3.5" />
                  </span>
                  <span>{sec.title}</span>
                </h2>
                <span className={tagCls}>{sec.source_label}</span>
              </div>
              <p className="text-sm leading-relaxed text-[#404040]">{sec.body}</p>
            </div>
          );
        })}
      </div>

      {/* Stored AI & ML Algorithm Results */}
      {data.ml_insights && (
        <div className={`${card} space-y-4`}>
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E5E5E5] pb-3">
            <div>
              <h2 className="flex items-center gap-2 text-base font-bold text-[#171717]">
                <Sparkles className="h-4 w-4 text-[#DC2626]" />
                <span>AI &amp; ML Algorithm Results</span>
              </h2>
              <p className="text-xs text-[#737373]">
                Saved snapshot from Monte Carlo risk simulation, Step 4 semantic embeddings, Bayesian proof scoring, and feedback clustering.
              </p>
            </div>
            {!isPublic && data.ml_insights.ai_report && (
              <button
                type="button"
                onClick={() => setActiveTab("ai")}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#FECACA] bg-[#FEE2E2]/60 px-3 text-xs font-semibold text-[#991B1B] hover:bg-[#FEE2E2]"
              >
                <FileText className="h-3.5 w-3.5 text-[#DC2626]" />
                <span>View {data.ml_insights.ai_report.depth} AI Report ({data.ml_insights.ai_report.status})</span>
              </button>
            )}
          </div>

          <div className="grid gap-4 md:grid-cols-3">
            {data.ml_insights.monte_carlo && (
              <div className="rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] p-3.5 text-xs space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-[#171717]">Monte Carlo Risk ({data.ml_insights.monte_carlo.trials.toLocaleString()} runs)</span>
                  <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                    data.ml_insights.monte_carlo.risk_label === "Low financial risk"
                      ? "bg-[#DCFCE7] text-[#15803D]"
                      : data.ml_insights.monte_carlo.risk_label === "Moderate execution risk"
                        ? "bg-[#FEF3C7] text-[#B45309]"
                        : "bg-[#FEE2E2] text-[#991B1B]"
                  }`}>
                    {data.ml_insights.monte_carlo.risk_label}
                  </span>
                </div>
                <p className="text-[11px] leading-snug text-[#737373]">
                  Tests 1,000 &ldquo;what-if&rdquo; futures where customer demand and costs rise or dip so you don&apos;t rely on one optimistic guess.
                </p>
                <p className="text-[#525252]">12m profit prob.: <strong className="text-[#171717]">{data.ml_insights.monte_carlo.break_even_prob_12m}%</strong></p>
                <p className="text-[#525252]">24m payback prob.: <strong className="text-[#171717]">{data.ml_insights.monte_carlo.payback_prob_24m}%</strong></p>
                <p className="text-[#525252]">Overrun risk (&gt;25%): <strong className="text-[#171717]">{data.ml_insights.monte_carlo.runway_risk_pct}%</strong></p>
                <p className="text-[#525252]">P50 M24 cash: <strong className="text-[#171717]">₹{formatInr(data.ml_insights.monte_carlo.p50_cash_24m)}</strong></p>
                <p className="text-[#525252]">P90 cash buffer: <strong className="text-[#171717]">₹{formatInr(data.ml_insights.monte_carlo.recommended_cash_buffer)}</strong></p>
              </div>
            )}

            {data.ml_insights.standout_ml && (
              <div className="rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] p-3.5 text-xs space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-[#171717]">Semantic Feature ML</span>
                  <span className="rounded-full bg-[#FEE2E2] px-2 py-0.5 text-[10px] font-semibold text-[#991B1B]">
                    {data.ml_insights.standout_ml.ml_novelty_score}% distinct
                  </span>
                </div>
                <p className="text-[11px] leading-snug text-[#737373]">
                  Matches the meaning of your features (not just exact words) against rivals to spot hidden copy-cat risk. ({data.ml_insights.standout_ml.embedding_mode})
                </p>
                {data.ml_insights.standout_ml.per_item?.length > 0 ? (
                  <ul className="space-y-1 pt-1">
                    {data.ml_insights.standout_ml.per_item.slice(0, 3).map((it, idx) => (
                      <li key={idx} className="rounded bg-white px-2 py-1 text-[11px] text-[#525252]">
                        <strong className="text-[#171717]">{it.title}</strong>: {it.novelty_label} ({it.max_overlap_pct}% overlap)
                        {it.matched_concepts?.length > 0 && ` · ${it.matched_concepts.join(", ")}`}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-[#737373]">No Step 4 features saved yet.</p>
                )}
              </div>
            )}

            <div className="rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] p-3.5 text-xs space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-[#171717]">Bayesian Proof &amp; Themes</span>
                {data.ml_insights.bayesian_proof && (
                  <span className="rounded-full border border-[#E5E5E5] bg-white px-2 py-0.5 text-[10px] font-semibold text-[#525252]">
                    {data.ml_insights.bayesian_proof.certainty_label}
                  </span>
                )}
              </div>
              <p className="text-[11px] leading-snug text-[#737373]">
                Balances small or friend-skewed samples against a cautious baseline to show an honest willingness-to-pay range, and groups written comments into themes.
              </p>
              {data.ml_insights.bayesian_proof && data.ml_insights.bayesian_proof.effective_sample > 0 ? (
                <>
                  <p className="text-[#525252]">
                    Posterior willingness:{" "}
                    <strong className="text-[#171717]">{data.ml_insights.bayesian_proof.posterior_mean_pct}%</strong>{" "}
                    (95% CI: {data.ml_insights.bayesian_proof.ci_low_pct}%–{data.ml_insights.bayesian_proof.ci_high_pct}%)
                  </p>
                  <p className="text-[11px] text-[#737373]">
                    Effective unbiased sample: n={data.ml_insights.bayesian_proof.effective_sample}
                  </p>
                </>
              ) : (
                <p className="text-[#737373]">Collect survey or interview answers in Step 7 for Bayesian posterior proof.</p>
              )}
              {data.ml_insights.text_clusters?.length > 0 && (
                <ul className="space-y-1 pt-1">
                  {data.ml_insights.text_clusters.slice(0, 3).map((cl, i) => (
                    <li key={i} className="rounded bg-white px-2 py-1 text-[11px] text-[#525252]">
                      <strong className="text-[#171717]">{cl.theme}</strong> ({cl.count}, {cl.sentiment})
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          <div className="rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] p-3.5 text-xs">
            <p className="font-bold text-[#171717]">What these AI &amp; ML techniques mean (in plain English)</p>
            <div className="mt-2 grid gap-2 sm:grid-cols-2 lg:grid-cols-4 text-[11px] text-[#525252]">
              <p><strong className="text-[#171717]">Monte Carlo Risk:</strong> Simulates 1,000 fluctuating demand/cost paths so you know your real break-even probability and emergency cash reserve.</p>
              <p><strong className="text-[#171717]">Semantic Embeddings:</strong> Understands meaning similarity (not just exact keywords) between your features and competitors.</p>
              <p><strong className="text-[#171717]">Bayesian Confidence:</strong> Shrinks small/friend samples toward reality and shows the 95% likely buyer conversion band.</p>
              <p><strong className="text-[#171717]">Theme Clustering &amp; AI Dossier:</strong> Groups written survey replies into topics and pairs Gemini synthesis with strict number validation.</p>
            </div>
          </div>
        </div>
      )}

      {/* Score history timeline */}
      {data.score_history?.length > 0 && (
        <div className={card}>
          <h2 className="mb-3 flex items-center gap-2 text-base font-semibold text-[#171717]">
            <History className="h-4 w-4 text-[#DC2626]" />
            <span>Score history</span>
          </h2>
          <ul className="divide-y divide-[#E5E5E5] text-sm">
            {data.score_history.map((item, idx) => (
              <li key={`${item.kind}-${idx}`} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                    item.kind === "summary" ? "bg-[#FEE2E2] text-[#991B1B]" : "bg-[#F5F5F5] text-[#171717]"
                  }`}>
                    {item.label}
                  </span>
                  <span className="font-bold text-[#171717]">
                    {item.score}{item.kind === "summary" ? "%" : ""}
                  </span>
                  {item.delta !== null && item.delta !== undefined && (
                    <span className={`text-xs font-semibold ${item.delta >= 0 ? "text-[#16A34A]" : "text-[#DC2626]"}`}>
                      {item.delta >= 0 ? `+${item.delta}` : item.delta}
                    </span>
                  )}
                  <span className="text-xs text-[#737373]">
                    {item.confidence} confidence · {item.detail}
                  </span>
                </div>
                <span className="text-xs text-[#737373]">
                  {new Date(item.created_at).toLocaleString("en-IN")}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Source list */}
      <div className={card}>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-base font-semibold text-[#171717]">Sources behind these numbers</h2>
          {!isPublic && (
            <Link to={`/ideas/${id}/sources`} className="text-sm font-medium text-[#DC2626] hover:underline">
              Open full sources table
            </Link>
          )}
        </div>
        <ul className="space-y-2 text-sm">
          {data.sources.map((src) => (
            <li key={src.number} className="flex flex-wrap items-baseline gap-2 border-t border-[#E5E5E5] pt-2.5">
              <span className={tagCls}>Source {src.number}</span>
              <span className="rounded bg-[#F5F5F5] px-2 py-0.5 text-xs text-[#737373]">{src.kind}</span>
              <span className="font-medium text-[#171717]">{src.title}</span>
              {src.url && (
                <a href={src.url} target="_blank" rel="noreferrer" className="text-xs text-[#DC2626] underline">
                  {src.url}
                </a>
              )}
              <span className="text-xs text-[#737373]">— {src.used_for}</span>
            </li>
          ))}
        </ul>
      </div>

      {!isPublic && shareUrl && (
        <div className={`${card} flex flex-wrap items-center justify-between gap-3`}>
          <div>
            <p className="flex items-center gap-1.5 text-sm font-semibold text-[#171717]">
              <Share2 className="h-4 w-4 text-[#DC2626]" />
              <span>Read-only share link</span>
            </p>
            <a href={`/s/${data.share_token}`} target="_blank" rel="noreferrer" className="text-xs text-[#DC2626] underline">
              {shareUrl}
            </a>
          </div>
          <button
            type="button"
            onClick={copyShare}
            className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-[#DC2626] bg-white px-4 text-sm font-semibold text-[#DC2626] transition-colors hover:bg-[#FEE2E2]/50"
          >
            {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
            <span>{copied ? "Copied!" : "Copy share link"}</span>
          </button>
        </div>
      )}
        </>
      )}
    </div>
  );
}

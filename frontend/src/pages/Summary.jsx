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
  Star,
  Target,
  TrendingUp,
} from "lucide-react";
import StepBar from "../components/StepBar";
import StepError from "../components/StepError";
import PageLoader from "../components/PageLoader";
import AiReportDashboard from "../components/AiReportDashboard";
import { api, getToken } from "../lib/api";
import { formatInr } from "../lib/pricing";
import {
  ALERT_DANGER,
  BTN_PRIMARY_SM,
  BTN_SECONDARY,
  BTN_SECONDARY_SM,
  getRiskBadgeMeta,
} from "../lib/semanticTokens";

const BASE = (import.meta.env.VITE_API_URL || "http://127.0.0.1:8000").replace(/\/+$/, "");
const card = "rounded-xl border border-[var(--border-subtle)] bg-[var(--surface)] p-6 sm:p-7 shadow-[0_1px_2px_rgba(0,0,0,0.03)]";
const tagCls = "inline-block rounded-full border border-[var(--border-subtle)] bg-[var(--page)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--muted)]";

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
      <div className="mx-auto max-w-[1160px] space-y-7 px-4 py-7 sm:px-6 sm:py-9">
        <AiReportDashboard publicData={publicAiData} publicToken={token} />
      </div>
    );
  }
  if (!data) {
    return (
      <PageLoader
        stepId={!isPublic ? id : null}
        currentStep={!isPublic ? 8 : null}
        title={isPublic ? "Loading shared validation summary" : "Loading Step 8 · Final summary"}
        subtitle="Aggregating scorecards, cash projections, ML insights, and cited sources..."
      />
    );
  }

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
    <div className="mx-auto max-w-[1120px] space-y-7 px-4 py-7 sm:px-6 sm:py-9">
      {!isPublic && <StepBar id={id} current={8} />}

      <div className="flex flex-wrap items-start justify-between gap-5">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-[var(--muted)]">{data.idea_title} · {data.business_type}</p>
          <h1 className="mt-0.5 text-2xl font-bold tracking-tight text-[var(--text)] sm:text-3xl">{t("summary.heading")}</h1>
          <p className="mt-0.5 text-xs text-[var(--muted)]">Rule version: {data.rule_version}</p>
        </div>

        {!isPublic && (
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => nav(`/ideas/${id}/pricing`)}
              className={BTN_SECONDARY}
            >
              <SlidersHorizontal className="h-4 w-4 text-[var(--muted)]" aria-hidden="true" />
              <span>Edit price or quality</span>
            </button>
            <Link
              to={`/ideas/${id}/sources`}
              className={BTN_SECONDARY}
            >
              <BookOpen className="h-4 w-4 text-[var(--muted)]" aria-hidden="true" />
              <span>{t("summary.viewSources")} ({data.sources.length})</span>
            </Link>
            <button
              type="button"
              onClick={downloadPdf}
              disabled={downloading}
              className={BTN_SECONDARY}
            >
              <Download className="h-4 w-4 text-[var(--muted)]" aria-hidden="true" />
              <span>{downloading ? "Preparing PDF..." : "Quick Summary PDF"}</span>
            </button>
          </div>
        )}
      </div>

      {!isPublic && (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface)] p-1.5 shadow-[0_1px_2px_rgba(0,0,0,0.03)]">
          <button
            type="button"
            onClick={() => setActiveTab("ai")}
            className={`inline-flex flex-1 items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-sm font-semibold transition-colors sm:flex-none ${
              activeTab === "ai"
                ? "bg-[var(--brand)] text-white shadow-sm"
                : "text-[var(--muted)] hover:bg-[var(--page)] hover:text-[var(--text)]"
            }`}
          >
            <Sparkles className="h-4 w-4" aria-hidden="true" />
            <span>AI Validation Report (5–15 Pages)</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("quick")}
            className={`inline-flex flex-1 items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-sm font-semibold transition-colors sm:flex-none ${
              activeTab === "quick"
                ? "bg-[var(--brand)] text-white shadow-sm"
                : "text-[var(--muted)] hover:bg-[var(--page)] hover:text-[var(--text)]"
            }`}
          >
            <FileText className="h-4 w-4" aria-hidden="true" />
            <span>Quick Deterministic Summary</span>
          </button>
        </div>
      )}

      {!isPublic && activeTab === "ai" ? (
        <AiReportDashboard ideaId={id} />
      ) : (
        <>

      {error && (
        <div className={`text-sm font-medium ${ALERT_DANGER}`}>
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      {/* Deterministic Verdict Snapshot Bar */}
      <div
        className={`flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[var(--border-subtle)] border-l-4 bg-[var(--surface)] p-5 sm:p-6 shadow-[0_1px_2px_rgba(0,0,0,0.03)] ${
          h.success_rate >= 70 && h.payback_month
            ? "border-l-[var(--success)]"
            : h.success_rate >= 50
            ? "border-l-[var(--warning)]"
            : "border-l-[var(--danger)]"
        }`}
      >
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-0.5 text-xs font-semibold ${
                h.success_rate >= 70 && h.payback_month
                  ? "border border-[var(--success-border)] bg-[var(--success-strong-bg)] text-[var(--success)]"
                  : h.success_rate >= 50
                  ? "bg-[var(--warning-bg)] text-[var(--warning)]"
                  : "bg-[var(--danger-bg)] text-[var(--danger)]"
              }`}
            >
              {h.success_rate >= 70 && h.payback_month ? (
                <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
              )}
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
          <p className="text-xs leading-relaxed text-[var(--muted)]">{data.disclaimer}</p>
        </div>
        {!isPublic && (
          <button
            type="button"
            onClick={() => setActiveTab("ai")}
            className={BTN_PRIMARY_SM}
          >
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Open AI Validation Dossier</span>
          </button>
        )}
      </div>

      {/* Four headline numbers (section 5.8) */}
      <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
        <div
          className={`${card} border-t-2 ${
            h.success_rate >= 70
              ? "border-t-[var(--success)]"
              : h.success_rate >= 50
              ? "border-t-[var(--warning)]"
              : "border-t-[var(--danger)]"
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <p className="flex items-center gap-1.5 text-xs font-semibold text-[var(--muted)]">
              <TrendingUp
                className={`h-3.5 w-3.5 ${
                  h.success_rate >= 70
                    ? "text-[var(--success)]"
                    : h.success_rate >= 50
                    ? "text-[var(--warning)]"
                    : "text-[var(--danger)]"
                }`}
                aria-hidden="true"
              />
              <span>Estimated success rate</span>
            </p>
            <span className={tagCls}>{h.success_source}</span>
          </div>
          <p
            className="mt-2.5 text-3xl font-bold tracking-tight text-[var(--text)]"
            aria-label="Success rate"
          >
            {h.success_rate}%
          </p>
          <p className="mt-1.5 text-xs text-[var(--muted)]">
            {h.confidence} confidence · {h.has_tests ? `Potential ${h.potential_score} & Evidence ${h.evidence_score}` : `Untested (80% of ${h.potential_score})`}
          </p>
        </div>

        <div className={`${card} border-t-2 border-t-[var(--text)]`}>
          <div className="flex items-center justify-between gap-2">
            <p className="flex items-center gap-1.5 text-xs font-semibold text-[var(--muted)]">
              <IndianRupee className="h-3.5 w-3.5 text-[var(--muted)]" aria-hidden="true" />
              <span>Cost to start</span>
            </p>
            <span className={tagCls}>{h.cost_source}</span>
          </div>
          <p className="mt-2.5 text-3xl font-bold tracking-tight text-[var(--text)]" aria-label="Cost to start">
            ₹{formatInr(h.cost_to_start)}
          </p>
          <p className="mt-1.5 text-xs text-[var(--muted)]">
            Total cash before profit: <strong className="text-[var(--text)]">₹{formatInr(h.cash_needed)}</strong>
          </p>
        </div>

        <div className={`${card} border-t-2 border-t-[var(--text)]`}>
          <div className="flex items-center justify-between gap-2">
            <p className="flex items-center gap-1.5 text-xs font-semibold text-[var(--muted)]">
              <CalendarCheck className="h-3.5 w-3.5 text-[var(--muted)]" aria-hidden="true" />
              <span>First profit</span>
              {h.first_profit_month && h.first_profit_month <= 12 && (
                <span className="inline-flex h-4 w-4 items-center justify-center rounded-full bg-[var(--success-strong-bg)] text-[var(--success)]" title="Within 12 months">
                  <Check className="h-2.5 w-2.5" aria-hidden="true" />
                </span>
              )}
            </p>
            <span className={tagCls}>{h.cost_source}</span>
          </div>
          <p
            className="mt-2.5 text-2xl sm:text-3xl font-bold tracking-tight text-[var(--text)]"
            aria-label="First profit"
          >
            {h.first_profit_month ? `Month ${h.first_profit_month}` : "Not within 3 yrs"}
          </p>
          <p className="mt-1.5 text-xs text-[var(--muted)]">First positive operating month</p>
        </div>

        <div className={`${card} border-t-2 border-t-[var(--text)]`}>
          <div className="flex items-center justify-between gap-2">
            <p className="flex items-center gap-1.5 text-xs font-semibold text-[var(--muted)]">
              <Clock className="h-3.5 w-3.5 text-[var(--muted)]" aria-hidden="true" />
              <span>Money back (payback)</span>
              {h.payback_month && h.payback_month <= 12 && (
                <span className="inline-flex h-4 w-4 items-center justify-center rounded-full bg-[var(--success-strong-bg)] text-[var(--success)]" title="Within 12 months">
                  <Check className="h-2.5 w-2.5" aria-hidden="true" />
                </span>
              )}
            </p>
            <span className={tagCls}>{h.cost_source}</span>
          </div>
          <p
            className="mt-2.5 text-2xl sm:text-3xl font-bold tracking-tight text-[var(--text)]"
            aria-label="Payback"
          >
            {h.payback_month ? `Month ${h.payback_month}` : "Not within 3 yrs"}
          </p>
          <p className="mt-1.5 text-xs text-[var(--muted)]">Cumulative capital recovered</p>
        </div>
      </div>

      {/* Six structured summary cards */}
      <div className="grid gap-5 md:grid-cols-2">
        {data.sections.map((sec, idx) => {
          const isLead = idx === 0 || idx === 5;
          const IconComp = idx === 0 ? Target : idx === 1 ? BarChart3 : idx === 2 ? ShieldCheck : idx === 3 ? IndianRupee : idx === 4 ? Sparkles : AlertTriangle;
          return (
            <div
              key={sec.key}
              className={`${card} transition-colors ${isLead ? "border-l-4 border-l-[var(--text)] bg-[var(--page)]/40" : ""}`}
            >
              <div className="mb-2.5 flex items-center justify-between gap-2">
                <h2 className="flex items-center gap-2 text-base font-bold text-[var(--text)]">
                  <span className="inline-flex h-6 w-6 items-center justify-center rounded-md border border-[var(--border-subtle)] bg-[var(--page)] text-[var(--muted)]">
                    <IconComp className="h-3.5 w-3.5" aria-hidden="true" />
                  </span>
                  <span>{sec.title}</span>
                </h2>
                <span className={tagCls}>{sec.source_label}</span>
              </div>
              <p className="text-sm leading-relaxed text-[var(--text)]">{sec.body}</p>
            </div>
          );
        })}
      </div>

      {/* Stored AI & ML Algorithm Results */}
      {data.ml_insights && (
        <div className={`${card} space-y-5`}>
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-subtle)] pb-4">
            <div>
              <h2 className="flex items-center gap-2 text-base font-bold text-[var(--text)]">
                <Sparkles className="h-4 w-4 text-[var(--muted)]" aria-hidden="true" />
                <span>AI &amp; ML Algorithm Results</span>
              </h2>
              <p className="text-xs text-[var(--muted)]">
                Saved snapshot from Monte Carlo risk simulation, Step 4 semantic embeddings, Bayesian proof scoring, and feedback clustering.
              </p>
            </div>
            {!isPublic && data.ml_insights.ai_report && (
              <button
                type="button"
                onClick={() => setActiveTab("ai")}
                className={BTN_SECONDARY_SM}
              >
                <FileText className="h-3.5 w-3.5 text-[var(--muted)]" aria-hidden="true" />
                <span>View {data.ml_insights.ai_report.depth} AI Report ({data.ml_insights.ai_report.status})</span>
              </button>
            )}
          </div>

          <div className="grid gap-5 md:grid-cols-3">
            {data.ml_insights.monte_carlo && (() => {
              const mc = data.ml_insights.monte_carlo;
              const badge = getRiskBadgeMeta(mc.risk_label, mc.payback_prob_24m, mc.runway_risk_pct);
              return (
              <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--page)] p-4 sm:p-5 text-xs space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-[var(--text)]">Monte Carlo Risk ({mc.trials.toLocaleString()} runs)</span>
                  <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold ${badge.badgeCls}`}>
                    {badge.tone !== "success" && <AlertTriangle className="h-2.5 w-2.5" aria-hidden="true" />}
                    <span>{mc.risk_label}</span>
                  </span>
                </div>
                <p className="text-[11px] leading-snug text-[var(--muted)]">
                  Tests 1,000 &ldquo;what-if&rdquo; futures where customer demand and costs rise or dip so you don&apos;t rely on one optimistic guess.
                </p>
                <p className="text-[var(--muted)]">12m profit prob.: <strong className="text-[var(--text)]">{mc.break_even_prob_12m}%</strong></p>
                <p className="text-[var(--muted)]">24m payback prob.: <strong className="text-[var(--text)]">{mc.payback_prob_24m}%</strong></p>
                <p className="text-[var(--muted)]">Overrun risk (&gt;25%): <strong className="text-[var(--text)]">{mc.runway_risk_pct}%</strong></p>
                <p className="text-[var(--muted)]">P50 M24 cash: <strong className="text-[var(--text)]">₹{formatInr(mc.p50_cash_24m)}</strong></p>
                <p className="text-[var(--muted)]">P90 cash buffer: <strong className="text-[var(--text)]">₹{formatInr(mc.recommended_cash_buffer)}</strong></p>
              </div>
              );
            })()}

            {data.ml_insights.standout_ml && (
              <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--page)] p-4 sm:p-5 text-xs space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-[var(--text)]">Semantic Feature ML</span>
                  <span className="inline-flex items-center gap-1 rounded-full bg-[var(--accent-bg)] px-2 py-0.5 text-[10px] font-semibold text-[var(--accent)]">
                    <Star className="h-2.5 w-2.5 fill-current" aria-hidden="true" />
                    <span>{data.ml_insights.standout_ml.ml_novelty_score}% distinct</span>
                  </span>
                </div>
                <p className="text-[11px] leading-snug text-[var(--muted)]">
                  Matches the meaning of your features (not just exact words) against rivals to spot hidden copy-cat risk. ({data.ml_insights.standout_ml.embedding_mode})
                </p>
                {data.ml_insights.standout_ml.per_item?.length > 0 ? (
                  <ul className="space-y-1 pt-1">
                    {data.ml_insights.standout_ml.per_item.slice(0, 3).map((it, idx) => (
                      <li key={idx} className="rounded bg-[var(--surface)] px-2 py-1 text-[11px] text-[var(--muted)]">
                        <strong className="text-[var(--text)]">{it.title}</strong>: {it.novelty_label} ({it.max_overlap_pct}% overlap)
                        {it.matched_concepts?.length > 0 && ` · ${it.matched_concepts.join(", ")}`}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-[var(--muted)]">No Step 4 features saved yet.</p>
                )}
              </div>
            )}

            <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--page)] p-4 sm:p-5 text-xs space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-[var(--text)]">Bayesian Proof &amp; Themes</span>
                {data.ml_insights.bayesian_proof && (
                  <span className="rounded-full border border-[var(--border-subtle)] bg-[var(--surface)] px-2 py-0.5 text-[10px] font-semibold text-[var(--muted)]">
                    {data.ml_insights.bayesian_proof.certainty_label}
                  </span>
                )}
              </div>
              <p className="text-[11px] leading-snug text-[var(--muted)]">
                Balances small or friend-skewed samples against a cautious baseline to show an honest willingness-to-pay range, and groups written comments into themes.
              </p>
              {data.ml_insights.bayesian_proof && data.ml_insights.bayesian_proof.effective_sample > 0 ? (
                <>
                  <p className="text-[var(--muted)]">
                    Posterior willingness:{" "}
                    <strong className="text-[var(--text)]">{data.ml_insights.bayesian_proof.posterior_mean_pct}%</strong>{" "}
                    (95% CI: {data.ml_insights.bayesian_proof.ci_low_pct}%–{data.ml_insights.bayesian_proof.ci_high_pct}%)
                  </p>
                  <p className="text-[11px] text-[var(--muted)]">
                    Effective unbiased sample: n={data.ml_insights.bayesian_proof.effective_sample}
                  </p>
                </>
              ) : (
                <p className="text-[var(--muted)]">Collect survey or interview answers in Step 7 for Bayesian posterior proof.</p>
              )}
              {data.ml_insights.text_clusters?.length > 0 && (
                <ul className="space-y-1 pt-1">
                  {data.ml_insights.text_clusters.slice(0, 3).map((cl, i) => (
                    <li key={i} className="rounded bg-[var(--surface)] px-2 py-1 text-[11px] text-[var(--muted)]">
                      <strong className="text-[var(--text)]">{cl.theme}</strong> ({cl.count}, {cl.sentiment})
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--page)] p-4 sm:p-5 text-xs">
            <p className="font-bold text-[var(--text)]">What these AI &amp; ML techniques mean (in plain English)</p>
            <div className="mt-3 grid gap-4 sm:grid-cols-2 lg:grid-cols-4 text-[11px] leading-relaxed text-[var(--muted)]">
              <p><strong className="text-[var(--text)]">Monte Carlo Risk:</strong> Simulates 1,000 fluctuating demand/cost paths so you know your real break-even probability and emergency cash reserve.</p>
              <p><strong className="text-[var(--text)]">Semantic Embeddings:</strong> Understands meaning similarity (not just exact keywords) between your features and competitors.</p>
              <p><strong className="text-[var(--text)]">Bayesian Confidence:</strong> Shrinks small/friend samples toward reality and shows the 95% likely buyer conversion band.</p>
              <p><strong className="text-[var(--text)]">Theme Clustering &amp; AI Dossier:</strong> Groups written survey replies into topics and pairs Gemini synthesis with strict number validation.</p>
            </div>
          </div>
        </div>
      )}

      {/* Score history timeline */}
      {data.score_history?.length > 0 && (
        <div className={card}>
          <h2 className="mb-3 flex items-center gap-2 text-base font-semibold text-[var(--text)]">
            <History className="h-4 w-4 text-[var(--muted)]" aria-hidden="true" />
            <span>Score history</span>
          </h2>
          <ul className="divide-y divide-[var(--border-subtle)] text-sm">
            {data.score_history.map((item, idx) => (
              <li key={`${item.kind}-${idx}`} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                    item.kind === "summary" ? "bg-[var(--accent-bg)] text-[var(--accent)]" : "bg-[var(--page)] text-[var(--text)]"
                  }`}>
                    {item.label}
                  </span>
                  <span className="font-bold text-[var(--text)]">
                    {item.score}{item.kind === "summary" ? "%" : ""}
                  </span>
                  {item.delta !== null && item.delta !== undefined && (
                    <span className={`text-xs font-semibold ${item.delta > 0 ? "text-[var(--success)]" : item.delta < 0 ? "text-[var(--danger)]" : "text-[var(--muted)]"}`}>
                      {item.delta > 0 ? `+${item.delta}` : item.delta}
                    </span>
                  )}
                  <span className="text-xs text-[var(--muted)]">
                    {item.confidence} confidence · {item.detail}
                  </span>
                </div>
                <span className="text-xs text-[var(--muted)]">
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
          <h2 className="text-base font-semibold text-[var(--text)]">Sources behind these numbers</h2>
          {!isPublic && (
            <Link to={`/ideas/${id}/sources`} className="text-sm font-medium text-[var(--brand)] hover:underline">
              Open full sources table
            </Link>
          )}
        </div>
        <ul className="space-y-3 text-sm">
          {data.sources.map((src) => (
            <li key={src.number} className="flex flex-wrap items-baseline gap-2 border-t border-[var(--border-subtle)] pt-3">
              <span className={tagCls}>Source {src.number}</span>
              <span className="rounded bg-[var(--page)] px-2 py-0.5 text-xs text-[var(--muted)]">{src.kind}</span>
              <span className="font-medium text-[var(--text)]">{src.title}</span>
              {src.url && (
                <a href={src.url} target="_blank" rel="noreferrer" className="text-xs text-[var(--brand)] underline">
                  {src.url}
                </a>
              )}
              <span className="text-xs text-[var(--muted)]">— {src.used_for}</span>
            </li>
          ))}
        </ul>
      </div>

      {!isPublic && shareUrl && (
        <div className={`${card} flex flex-wrap items-center justify-between gap-3`}>
          <div>
            <p className="flex items-center gap-1.5 text-sm font-semibold text-[var(--text)]">
              <Share2 className="h-4 w-4 text-[var(--muted)]" aria-hidden="true" />
              <span>Read-only share link</span>
            </p>
            <a href={`/s/${data.share_token}`} target="_blank" rel="noreferrer" className="text-xs text-[var(--brand)] underline">
              {shareUrl}
            </a>
          </div>
          <button
            type="button"
            onClick={copyShare}
            className={BTN_SECONDARY}
          >
            {copied ? <Check className="h-4 w-4 text-[var(--success)]" aria-hidden="true" /> : <Copy className="h-4 w-4 text-[var(--muted)]" aria-hidden="true" />}
            <span>{copied ? "Copied!" : "Copy share link"}</span>
          </button>
        </div>
      )}
        </>
      )}
    </div>
  );
}

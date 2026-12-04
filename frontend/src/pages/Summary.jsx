import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import StepBar from "../components/StepBar";
import { api, getToken } from "../lib/api";
import { formatInr } from "../lib/pricing";

const BASE = "http://127.0.0.1:8000";
const card = "rounded-xl border border-[#E3E1D8] bg-white p-4";
const tagCls = "inline-block rounded-full bg-[#E4EBF4] px-2.5 py-0.5 text-xs font-medium text-[#1B1D1A]";

export default function Summary() {
  const { t } = useTranslation();
  const { id, token } = useParams();
  const isPublic = Boolean(token);
  const nav = useNavigate();

  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  const [downloading, setDownloading] = useState(false);

  useEffect(() => {
    (async () => {
      try {
        if (isPublic) {
          const res = await fetch(`${BASE}/api/public/summary/${token}`);
          const json = await res.json();
          if (!res.ok) throw new Error(json.detail || "Shared summary not found");
          setData(json);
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

  if (error && !data) return <p className="p-6 text-[#C0463A]">{error}</p>;
  if (!data) return <p className="p-6">Loading...</p>;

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
    <div className="mx-auto max-w-[1120px] p-6 space-y-5">
      {!isPublic && <StepBar id={id} current={6} />}

      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-sm text-[#5F625B]">{data.idea_title} · {data.business_type}</p>
          <h1 className="text-2xl font-semibold">{t("summary.heading")}</h1>
          <p className="text-xs text-[#5F625B]">Rule version: {data.rule_version}</p>
        </div>

        {!isPublic && (
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => nav(`/ideas/${id}/pricing`)}
              className="rounded-lg border border-[#CFCDC2] bg-white px-3 py-2 text-sm"
            >
              Edit price or quality
            </button>
            <Link
              to={`/ideas/${id}/sources`}
              className="rounded-lg border border-[#2F6F5E] px-3 py-2 text-sm font-medium text-[#2F6F5E]"
            >
              {t("summary.viewSources")} ({data.sources.length})
            </Link>
            <button
              type="button"
              onClick={downloadPdf}
              disabled={downloading}
              className="rounded-lg bg-[#2F6F5E] px-4 py-2 text-sm font-medium text-white"
            >
              {downloading ? "Preparing PDF..." : t("summary.downloadPdf")}
            </button>
          </div>
        )}
      </div>

      {error && <p className="text-sm text-[#C0463A]">{error}</p>}

      <div className="rounded-xl border border-[#B7791F] bg-[#F7ECD9] p-3 text-sm text-[#1B1D1A]">
        {data.disclaimer}
      </div>

      {/* Four headline numbers (section 5.8) */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className={card}>
          <div className="flex items-center justify-between">
            <p className="text-xs text-[#5F625B]">Estimated success rate</p>
            <span className={tagCls}>{h.success_source}</span>
          </div>
          <p className="mt-1 text-4xl font-semibold text-[#2F6F5E]" aria-label="Success rate">
            {h.success_rate}%
          </p>
          <p className="mt-1 text-xs text-[#5F625B]">
            {h.confidence} confidence · {h.has_tests ? `Potential ${h.potential_score} & Evidence ${h.evidence_score}` : `Untested (80% of ${h.potential_score})`}
          </p>
        </div>

        <div className={card}>
          <div className="flex items-center justify-between">
            <p className="text-xs text-[#5F625B]">Cost to start</p>
            <span className={tagCls}>{h.cost_source}</span>
          </div>
          <p className="mt-1 text-3xl font-semibold text-[#1B1D1A]" aria-label="Cost to start">
            ₹{formatInr(h.cost_to_start)}
          </p>
          <p className="mt-1 text-xs text-[#5F625B]">
            Money needed before profit: ₹{formatInr(h.cash_needed)}
          </p>
        </div>

        <div className={card}>
          <div className="flex items-center justify-between">
            <p className="text-xs text-[#5F625B]">First profit</p>
            <span className={tagCls}>{h.cost_source}</span>
          </div>
          <p className="mt-1 text-3xl font-semibold text-[#2F6F5E]" aria-label="First profit">
            {h.first_profit_month ? `Month ${h.first_profit_month}` : "Not within 3 years"}
          </p>
          <p className="mt-1 text-xs text-[#5F625B]">First month with positive profit</p>
        </div>

        <div className={card}>
          <div className="flex items-center justify-between">
            <p className="text-xs text-[#5F625B]">Money back (payback)</p>
            <span className={tagCls}>{h.cost_source}</span>
          </div>
          <p className="mt-1 text-3xl font-semibold text-[#2F6F5E]" aria-label="Payback">
            {h.payback_month ? `Month ${h.payback_month}` : "Not within 3 years"}
          </p>
          <p className="mt-1 text-xs text-[#5F625B]">When total profit covers money put in</p>
        </div>
      </div>

      {/* Six summary sections */}
      <div className="grid gap-4 md:grid-cols-2">
        {data.sections.map((sec) => (
          <div key={sec.key} className={card}>
            <div className="mb-2 flex items-center justify-between gap-2">
              <h2 className="font-semibold">{sec.title}</h2>
              <span className={tagCls}>{sec.source_label}</span>
            </div>
            <p className="text-sm text-[#1B1D1A]">{sec.body}</p>
          </div>
        ))}
      </div>

      {/* Source list */}
      <div className={card}>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="font-semibold">Sources behind these numbers</h2>
          {!isPublic && (
            <Link to={`/ideas/${id}/sources`} className="text-sm text-[#2F6F5E] underline">
              Open full sources table
            </Link>
          )}
        </div>
        <ul className="space-y-2 text-sm">
          {data.sources.map((src) => (
            <li key={src.number} className="flex flex-wrap items-baseline gap-2 border-t border-[#E3E1D8] pt-2">
              <span className={tagCls}>Source {src.number}</span>
              <span className="rounded bg-[#F6F5F0] px-2 py-0.5 text-xs text-[#5F625B]">{src.kind}</span>
              <span className="font-medium">{src.title}</span>
              {src.url && (
                <a href={src.url} target="_blank" rel="noreferrer" className="text-xs text-[#2F6F5E] underline">
                  {src.url}
                </a>
              )}
              <span className="text-xs text-[#5F625B]">— {src.used_for}</span>
            </li>
          ))}
        </ul>
      </div>

      {!isPublic && shareUrl && (
        <div className={`${card} flex flex-wrap items-center justify-between gap-3`}>
          <div>
            <p className="text-sm font-medium">Read-only share link</p>
            <a href={`/s/${data.share_token}`} target="_blank" rel="noreferrer" className="text-xs text-[#2F6F5E] underline">
              {shareUrl}
            </a>
          </div>
          <button
            type="button"
            onClick={copyShare}
            className="rounded-lg border border-[#2F6F5E] px-3 py-1.5 text-sm text-[#2F6F5E]"
          >
            {copied ? "Copied!" : "Copy share link"}
          </button>
        </div>
      )}
    </div>
  );
}

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronDown,
  Clock,
  Copy,
  Download,
  FileText,
  History,
  Info,
  Link2,
  Loader2,
  RefreshCw,
  RotateCcw,
  Share2,
  ShieldAlert,
  Sparkles,
  Trash2,
} from "lucide-react";
import { api, getToken } from "../lib/api";
import { formatInr } from "../lib/pricing";
import {
  ALERT_DANGER,
} from "../lib/semanticTokens";

const BASE = (import.meta.env.VITE_API_URL || "http://127.0.0.1:8000").replace(/\/+$/, "");
const card =
  "rounded-xl border border-[var(--border-subtle)] bg-[var(--surface)] p-6 sm:p-7 shadow-[0_1px_2px_rgba(0,0,0,0.03)]";

const DEPTH_CHOICES = [
  { key: "brief", label: "Brief", desc: "5 chapters · ~5 body pages (+ cover & appendix)" },
  { key: "standard", label: "Standard", desc: "10 chapters · 8–10 body pages (+ cover & appendix)" },
  { key: "detailed", label: "Detailed", desc: "14 chapters · 12–16 body pages (Monte Carlo, gates & ML guide)" },
];

const MODEL_CHOICES = [
  { key: "flash", label: "Gemini Flash", desc: "Fast & low-cost", note: "(default)", badge: null },
  { key: "pro", label: "Gemini Pro", desc: "Deep reasoning mode", note: null, badge: "Slower · higher cost" },
];

function VerdictBadge({ label }) {
  const low = (label || "").toLowerCase();
  let cls = "border-[var(--danger)]/30 bg-[var(--danger-bg)] text-[var(--danger)]";
  if (low === "go") cls = "border-[var(--success-border)] bg-[var(--success-strong-bg)] text-[var(--success)]";
  else if (low.includes("conditional"))
    cls = "border-[var(--warning)]/30 bg-[var(--warning-bg)] text-[var(--warning)]";
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold tracking-wide ${cls}`}
    >
      <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
      <span>{label || "Conditional Go"}</span>
    </span>
  );
}

function cleanFactArtifacts(str) {
  return String(str || "").replace(/\s*\[?\bF_[A-Z0-9_]{3,}\b\]?/g, "").trim();
}

function FactCitationBar({ factIds, factsMap, refIndexMap, activeFactId, onToggle }) {
  const cappedIds = (factIds || []).slice(0, 3);
  if (!cappedIds.length) return null;
  const activeMeta = activeFactId ? factsMap?.[activeFactId] : null;
  const belongsHere = activeFactId && cappedIds.includes(activeFactId);

  return (
    <div className="mt-1.5">
      <div className="flex flex-wrap items-center gap-1">
        {cappedIds.map((fid) => {
          const isOpen = activeFactId === fid;
          const num = refIndexMap?.[fid];
          const lbl = factsMap?.[fid]?.label;
          return (
            <button
              key={fid}
              type="button"
              onClick={() => onToggle(isOpen ? null : fid)}
              className={`rounded px-1.5 py-0.5 text-[10px] font-semibold transition-colors ${
                isOpen
                  ? "bg-[var(--brand)] text-white"
                  : "bg-[var(--page)] text-[var(--muted)] hover:bg-[var(--danger-bg)] hover:text-[var(--brand-hover)]"
              }`}
              title={lbl ? `${lbl} — click to verify` : `Click to inspect ${fid}`}
            >
              [{num || fid}]
            </button>
          );
        })}
      </div>
      {belongsHere && activeMeta && (
        <div className="mt-2 rounded-lg border border-[var(--brand)]/20 bg-[var(--brand-tint)]/70 px-3 py-2 text-xs text-[var(--text)]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-semibold text-[var(--brand-hover)]">{activeMeta.label}</span>
            <span className="rounded bg-white px-2 py-0.5 text-[11px] font-medium text-[var(--muted)]">
              {activeMeta.source_step} · {activeMeta.status}
            </span>
          </div>
          <p className="mt-1 font-medium text-[var(--text)]">{activeMeta.display}</p>
        </div>
      )}
    </div>
  );
}

function ReportBlock({ block, factsMap, refIndexMap, activeFactId, onToggleFact }) {
  if (block.type === "paragraph") {
    return (
      <div className="space-y-1">
        <p className="text-sm leading-7 text-[#262626]">{cleanFactArtifacts(block.text)}</p>
        <FactCitationBar
          factIds={block.fact_ids}
          factsMap={factsMap}
          refIndexMap={refIndexMap}
          activeFactId={activeFactId}
          onToggle={onToggleFact}
        />
      </div>
    );
  }

  if (block.type === "bullets") {
    return (
      <div>
        <ul className="space-y-2 text-sm text-[#262626]">
          {(block.items || []).map((item, idx) => (
            <li key={idx} className="flex items-start gap-2.5">
              <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--brand)]" />
              <span className="leading-relaxed">{cleanFactArtifacts(item)}</span>
            </li>
          ))}
        </ul>
        <FactCitationBar
          factIds={block.fact_ids}
          factsMap={factsMap}
          refIndexMap={refIndexMap}
          activeFactId={activeFactId}
          onToggle={onToggleFact}
        />
      </div>
    );
  }

  if (block.type === "table") {
    const headers = block.headers || [];
    const rows = block.rows || [];
    return (
      <div>
        {block.title && (
          <h4 className="mb-1.5 text-xs font-bold uppercase tracking-wide text-[var(--text)]">
            {block.title}
          </h4>
        )}
        <div className="overflow-x-auto rounded-lg border border-[var(--border-subtle)]">
          <table className="min-w-full divide-y divide-[var(--border-subtle)] text-left text-xs sm:text-sm">
            <thead className="bg-[var(--text)] text-white">
              <tr>
                {headers.map((h, i) => (
                  <th key={i} className="px-3.5 py-2.5 font-semibold whitespace-nowrap">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-subtle)] bg-white">
              {rows.map((row, rIdx) => (
                <tr key={rIdx} className={rIdx % 2 === 1 ? "bg-[var(--page)]" : "bg-white"}>
                  {row.map((cell, cIdx) => (
                    <td
                      key={cIdx}
                      className={`px-3.5 py-2.5 align-top ${
                        cIdx === 0 ? "font-medium text-[var(--text)]" : "text-[#404040]"
                      }`}
                    >
                      {cleanFactArtifacts(cell)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {block.note && (
          <p className="mt-1.5 text-[11px] italic text-[var(--muted)]">
            {cleanFactArtifacts(block.note)}
          </p>
        )}
        {block.takeaway && (
          <div className="mt-2 rounded-r-lg border-l-3 border-[var(--brand)] bg-[var(--brand-tint)]/70 px-3 py-2 text-xs text-[var(--text)]">
            <span className="font-semibold text-[var(--brand-hover)]">Takeaway: </span>
            <span>{cleanFactArtifacts(block.takeaway)}</span>
            {block.takeaway_fact_ids?.length > 0 && (
              <FactCitationBar
                factIds={block.takeaway_fact_ids}
                factsMap={factsMap}
                refIndexMap={refIndexMap}
                activeFactId={activeFactId}
                onToggle={onToggleFact}
              />
            )}
          </div>
        )}
        <FactCitationBar
          factIds={block.fact_ids}
          factsMap={factsMap}
          refIndexMap={refIndexMap}
          activeFactId={activeFactId}
          onToggle={onToggleFact}
        />
      </div>
    );
  }

  if (block.type === "callout") {
    const toneMap = {
      positive: "border-[var(--success)] bg-[#F0FDF4] text-[#166534]",
      warning: "border-[var(--warning)] bg-[#FFFBEB] text-[#92400E]",
      critical: "border-[var(--brand)] bg-[var(--brand-tint)] text-[var(--brand-hover)]",
      info: "border-[var(--brand)] bg-[var(--page)] text-[var(--text)]",
    };
    const cls = toneMap[block.tone] || toneMap.info;
    return (
      <div className={`rounded-lg border border-l-4 p-4 ${cls}`}>
        <div className="flex items-center gap-2 text-sm font-bold">
          <Info className="h-4 w-4 shrink-0" />
          <span>{cleanFactArtifacts(block.title)}</span>
        </div>
        <p className="mt-1.5 text-sm leading-relaxed text-[#262626]">{cleanFactArtifacts(block.text)}</p>
        <FactCitationBar
          factIds={block.fact_ids}
          factsMap={factsMap}
          refIndexMap={refIndexMap}
          activeFactId={activeFactId}
          onToggle={onToggleFact}
        />
      </div>
    );
  }

  return null;
}

export default function AiReportDashboard({
  ideaId = null,
  publicData = null,
  publicToken = null,
}) {
  const isPublic = Boolean(publicData || publicToken);

  const [depth, setDepth] = useState("standard");
  const [modelTier, setModelTier] = useState("flash");
  const [reportState, setReport] = useState(null);
  const report = isPublic ? publicData : reportState;
  const [versions, setVersions] = useState([]);
  const [jobStatus, setJobStatus] = useState(null);
  const [loading, setLoading] = useState(!isPublic);
  const [generating, setGenerating] = useState(false);
  const [regenBusyId, setRegenBusyId] = useState(null);
  const [downloadingPdf, setDownloadingPdf] = useState(false);
  const [shareBusy, setShareBusy] = useState(false);
  const [copiedShare, setCopiedShare] = useState(false);
  const [error, setError] = useState("");
  const [activeChapter, setActiveChapter] = useState(1);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [activeFactId, setActiveFactId] = useState(null);

  const pollTimerRef = useRef(null);

  const stopPolling = useCallback(() => {
    if (pollTimerRef.current) {
      clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  }, []);

  const loadSpecificReport = useCallback(
    async (reportId) => {
      if (!ideaId || !reportId) return;
      const detail = await api(`/api/ideas/${ideaId}/reports/${reportId}`);
      setReport(detail);
      setDepth(detail.depth || "standard");
      setModelTier((detail.model_name || "").toLowerCase().includes("pro") ? "pro" : "flash");
    },
    [ideaId]
  );

  const pollJobStatus = useCallback(
    (targetReportId) => {
      stopPolling();
      setGenerating(true);
      const tick = async () => {
        try {
          const st = await api(`/api/ideas/${ideaId}/reports/${targetReportId}/status`);
          setJobStatus(st);
          if (!["pending", "processing"].includes(st.status)) {
            stopPolling();
            setGenerating(false);
            const [latestList, detail] = await Promise.all([
              api(`/api/ideas/${ideaId}/reports`),
              api(`/api/ideas/${ideaId}/reports/${targetReportId}`),
            ]);
            setVersions(latestList);
            setReport(detail);
          }
        } catch (err) {
          stopPolling();
          setGenerating(false);
          setError(err.message || "Failed polling report status.");
        }
      };
      tick();
      pollTimerRef.current = setInterval(tick, 1800);
    },
    [ideaId, stopPolling]
  );

  useEffect(() => () => stopPolling(), [stopPolling]);

  useEffect(() => {
    if (isPublic) return undefined;
    let cancelled = false;
    (async () => {
      try {
        const list = await api(`/api/ideas/${ideaId}/reports`);
        if (cancelled) return;
        setError("");
        setVersions(list || []);

        const activeJob = (list || []).find((v) =>
          ["pending", "processing"].includes(v.status)
        );
        try {
          const latest = await api(`/api/ideas/${ideaId}/reports/latest`);
          if (!cancelled) {
            setReport(latest);
            setDepth(latest.depth || "standard");
            setModelTier(
              (latest.model_name || "").toLowerCase().includes("pro") ? "pro" : "flash"
            );
          }
        } catch {
          // No completed report yet — that's expected for first visit
        }
        if (activeJob && !cancelled) {
          pollJobStatus(activeJob.id);
        }
      } catch (e) {
        if (!cancelled) setError(e.message || "Could not load AI report history.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
      stopPolling();
    };
  }, [ideaId, isPublic, pollJobStatus, stopPolling]);

  const handleGenerate = async (force = false) => {
    setError("");
    setGenerating(true);
    try {
      const res = await api(`/api/ideas/${ideaId}/reports/generate`, {
        method: "POST",
        body: { depth, language: "English", model_tier: modelTier, force, sync: false },
      });
      if (["pending", "processing"].includes(res.status)) {
        pollJobStatus(res.id);
      } else {
        setReport(res);
        setGenerating(false);
        const list = await api(`/api/ideas/${ideaId}/reports`);
        setVersions(list);
      }
    } catch (e) {
      setGenerating(false);
      setError(e.message || "Could not start AI report generation.");
    }
  };

  const handleRegenerate = async (scope) => {
    if (!report?.id) return;
    setError("");
    setGenerating(true);
    try {
      const res = await api(`/api/ideas/${ideaId}/reports/${report.id}/regenerate`, {
        method: "POST",
        body: { scope, depth, model_tier: modelTier, sync: false },
      });
      if (["pending", "processing"].includes(res.status)) {
        pollJobStatus(res.id);
      } else {
        setReport(res);
        setGenerating(false);
        const list = await api(`/api/ideas/${ideaId}/reports`);
        setVersions(list);
      }
    } catch (e) {
      setGenerating(false);
      setError(e.message || "Regeneration failed.");
    }
  };

  const handleRegenerateChapter = async (sectionId, targetReportId = report?.id) => {
    if (!targetReportId) return;
    setError("");
    setRegenBusyId(sectionId);
    try {
      const updated = await api(
        `/api/ideas/${ideaId}/reports/${targetReportId}/sections/${sectionId}/regenerate`,
        {
          method: "POST",
          body: { model_tier: modelTier },
        }
      );
      setReport(updated);
    } catch (e) {
      setError(e.message || "Failed regenerating chapter.");
    } finally {
      setRegenBusyId(null);
    }
  };

  const handleDownloadPdf = async () => {
    setDownloadingPdf(true);
    setError("");
    try {
      const urlPath = isPublic
        ? `${BASE}/api/public/reports/${publicToken}/pdf`
        : `${BASE}/api/ideas/${ideaId}/reports/${report.id}/pdf`;
      const headers = isPublic ? {} : { Authorization: `Bearer ${getToken()}` };
      const res = await fetch(urlPath, { headers });
      if (!res.ok) throw new Error("Failed downloading report PDF.");
      const blob = await res.blob();
      const objUrl = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = objUrl;
      a.download = isPublic
        ? `evarisk-shared-report-v${report.report_version}.pdf`
        : `evarisk-report-idea-${ideaId}-v${report.report_version}.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(objUrl);
    } catch (e) {
      setError(e.message);
    } finally {
      setDownloadingPdf(false);
    }
  };

  const handleShareToggle = async (enable, rotate = false) => {
    if (!report?.id) return;
    setShareBusy(true);
    setError("");
    try {
      if (!enable) {
        await api(`/api/ideas/${ideaId}/reports/${report.id}/share`, {
          method: "DELETE",
        });
        setReport((prev) => ({ ...prev, is_shared: false, share_token: null }));
      } else {
        const updated = await api(
          `/api/ideas/${ideaId}/reports/${report.id}/share`,
          { method: "POST", body: { regenerate_token: rotate } }
        );
        setReport(updated);
      }
    } catch (e) {
      setError(e.message || "Could not update sharing settings.");
    } finally {
      setShareBusy(false);
    }
  };

  const repPayload = useMemo(() => report?.report || {}, [report]);
  const sections = useMemo(() => repPayload?.sections || [], [repPayload]);
  const factsMap = useMemo(
    () => (isPublic ? report?.facts : report?.fact_pack?.facts) || {},
    [isPublic, report]
  );
  const verdict = useMemo(
    () => (isPublic ? report?.verdict : report?.fact_pack?.verdict) || repPayload?.verdict || {},
    [isPublic, report, repPayload]
  );
  const pricing = useMemo(
    () => repPayload?.pricing_snapshot || report?.fact_pack?.pricing || {},
    [repPayload, report]
  );
  const sensitivity = useMemo(() => pricing?.sensitivity || [], [pricing]);
  const expenses = useMemo(
    () => repPayload?.expenses_snapshot || report?.fact_pack?.expenses || {},
    [repPayload, report]
  );
  const derivedChecks = useMemo(
    () => repPayload?.derived_cross_checks || report?.fact_pack?.derived_cross_checks || {},
    [repPayload, report]
  );
  const dimensions = useMemo(
    () =>
      repPayload?.assessment_dimensions ||
      report?.fact_pack?.assessment?.dimensions ||
      [],
    [repPayload, report]
  );
  const sources = useMemo(
    () => (isPublic ? report?.sources : repPayload?.sources || report?.fact_pack?.sources) || [],
    [isPublic, repPayload, report]
  );

  const { refIndexMap, orderedRefFids } = useMemo(() => {
    const map = {};
    const list = [];
    for (const sec of sections) {
      for (const blk of sec.blocks || []) {
        const combined = [
          ...(blk.fact_ids || []).slice(0, 3),
          ...(blk.takeaway_fact_ids || []).slice(0, 3),
        ];
        for (const fid of combined) {
          if (factsMap[fid] && !map[fid]) {
            list.push(fid);
            map[fid] = list.length;
          }
        }
      }
    }
    return { refIndexMap: map, orderedRefFids: list };
  }, [sections, factsMap]);

  const shareUrl =
    !isPublic && report?.is_shared && report?.share_token
      ? `${window.location.origin}/r/${report.share_token}`
      : "";

  const copyShareUrl = () => {
    if (!shareUrl) return;
    navigator.clipboard
      ?.writeText(shareUrl)
      .then(() => {
        setCopiedShare(true);
        setTimeout(() => setCopiedShare(false), 2000);
      })
      .catch(() => {});
  };

  const scrollToChapter = (chNum) => {
    setActiveChapter(chNum);
    setMobileNavOpen(false);
    const el = document.getElementById(`ai-chapter-${chNum}`);
    if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  if (loading) {
    return (
      <div className={card}>
        <div className="flex items-center gap-2 text-sm text-[var(--muted)]">
          <Loader2 className="h-4 w-4 animate-spin text-[var(--brand)]" />
          <span>Loading saved AI validation report...</span>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-7">
      {/* Control Bar (Owner Only) */}
      {!isPublic && (
        <div className={`${card} space-y-6`}>
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#F3F4F6] text-[var(--text)]">
                <Sparkles className="h-4 w-4" aria-hidden="true" />
              </span>
              <div>
                <h2 className="text-lg font-bold leading-snug text-[var(--text)]">
                  AI Business Validation Report Generator
                </h2>
                <p className="mt-0.5 text-xs text-[var(--muted)]">
                  Generates a structured 5–15 page founder dossier grounded strictly in your verified Steps 1–7 records.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {versions.length > 0 && (() => {
                const curVer = versions.find((v) => v.id === report?.id) || versions[0];
                const curStatus = curVer?.status || report?.status || "completed";
                return (
                  <div className="relative inline-flex h-10 items-center gap-2 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 text-xs text-[var(--text)] transition-colors hover:border-[var(--muted)] focus-within:border-[var(--brand)] focus-within:ring-2 focus-within:ring-[var(--brand)]/25">
                    <History className="h-3.5 w-3.5 shrink-0 text-[var(--muted)]" aria-hidden="true" />
                    <span className="inline-flex h-3.5 w-3.5 shrink-0 items-center justify-center" aria-hidden="true">
                      {curStatus === "completed" ? (
                        <Check className="h-3.5 w-3.5 text-[var(--success)]" />
                      ) : curStatus === "failed" ? (
                        <span className="inline-block h-2 w-2 rounded-full bg-[var(--danger)]" />
                      ) : (
                        <span className="inline-block h-2 w-2 rounded-full bg-[var(--muted)]" />
                      )}
                    </span>
                    <span className="font-medium leading-none text-[var(--text)]">
                      v{curVer.report_version} · {curVer.depth} ({curStatus})
                    </span>
                    <ChevronDown
                      className="ml-0.5 h-3.5 w-3.5 shrink-0 text-[var(--muted)]"
                      aria-hidden="true"
                    />
                    <select
                      aria-label="Report version history"
                      value={report?.id || curVer.id}
                      onChange={(e) => loadSpecificReport(Number(e.target.value))}
                      className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                    >
                      {versions.map((v) => (
                        <option key={v.id} value={v.id}>
                          v{v.report_version} · {v.depth} ({v.status})
                        </option>
                      ))}
                    </select>
                  </div>
                );
              })()}

              {report?.status === "completed" || report?.status === "partially_completed" ? (
                <button
                  type="button"
                  onClick={handleDownloadPdf}
                  disabled={downloadingPdf}
                  className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-4 text-sm font-medium text-[var(--text)] transition-colors hover:border-[var(--muted)] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <Download className="h-4 w-4 text-[var(--muted)]" aria-hidden="true" />
                  <span>{downloadingPdf ? "Exporting..." : "Download Full PDF"}</span>
                </button>
              ) : null}

              <button
                type="button"
                onClick={() => handleGenerate(Boolean(report))}
                disabled={generating}
                className="inline-flex h-10 items-center justify-center gap-1.5 rounded-lg bg-[var(--brand)] px-5 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-[#B91C1C] disabled:cursor-not-allowed disabled:bg-[#FCA5A5] disabled:text-[#7F1D1D]"
              >
                {generating ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Sparkles className="h-4 w-4" aria-hidden="true" />
                )}
                <span>
                  {generating
                    ? depth === "detailed"
                      ? "Generating 14 Chapters..."
                      : depth === "brief"
                      ? "Generating 5 Chapters..."
                      : "Generating 10 Chapters..."
                    : report
                    ? "Generate New Version"
                    : "Generate AI Report"}
                </span>
              </button>
            </div>
          </div>

          {/* Depth & Model selectors */}
          <div className="grid gap-5 border-t border-[var(--border-subtle)] pt-5 md:grid-cols-2">
            <div>
              <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-[var(--muted)]">
                REPORT DEPTH
              </p>
              <div role="radiogroup" aria-label="Report Depth" className="grid grid-cols-3 gap-3">
                {DEPTH_CHOICES.map((d) => {
                  const active = depth === d.key;
                  return (
                    <button
                      key={d.key}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      onClick={() => setDepth(d.key)}
                      className={`relative rounded-lg px-3.5 py-3 text-left transition-colors ${
                        active
                          ? "border-2 border-[var(--brand)] bg-[var(--brand-tint)]"
                          : "border border-[var(--border)] bg-[var(--surface)] hover:border-[var(--muted)] hover:bg-[var(--page)]"
                      }`}
                    >
                      {active && (
                        <span
                          aria-hidden="true"
                          className="absolute right-2 top-2 inline-flex h-4 w-4 items-center justify-center rounded-full bg-[var(--brand)] text-white"
                        >
                          <Check className="h-2.5 w-2.5" />
                        </span>
                      )}
                      <div className="pr-5 text-xs font-bold text-[var(--text)]">{d.label}</div>
                      <div className={`mt-1 text-[11px] leading-snug ${active ? "text-[var(--muted-chip)]" : "text-[var(--muted)]"}`}>{d.desc}</div>
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-[var(--muted)]">
                AI REASONING MODEL TIER
              </p>
              <div role="radiogroup" aria-label="AI Reasoning Model Tier" className="grid grid-cols-2 gap-3">
                {MODEL_CHOICES.map((m) => {
                  const active = modelTier === m.key;
                  return (
                    <button
                      key={m.key}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      onClick={() => setModelTier(m.key)}
                      className={`relative rounded-lg px-3.5 py-3 text-left transition-colors ${
                        active
                          ? "border-2 border-[var(--brand)] bg-[var(--brand-tint)]"
                          : "border border-[var(--border)] bg-[var(--surface)] hover:border-[var(--muted)] hover:bg-[var(--page)]"
                      }`}
                    >
                      {active && (
                        <span
                          aria-hidden="true"
                          className="absolute right-2 top-2 inline-flex h-4 w-4 items-center justify-center rounded-full bg-[var(--brand)] text-white"
                        >
                          <Check className="h-2.5 w-2.5" />
                        </span>
                      )}
                      <div className="flex flex-wrap items-center gap-1.5 pr-5">
                        <span className="text-xs font-bold text-[var(--text)]">{m.label}</span>
                        {m.badge && (
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${
                              active
                                ? "border border-[#FECACA] bg-white text-[var(--muted-chip)]"
                                : "bg-[#F3F4F6] text-[var(--muted)]"
                            }`}
                          >
                            {m.badge}
                          </span>
                        )}
                      </div>
                      <div className={`mt-1 text-[11px] leading-snug ${active ? "text-[var(--muted-chip)]" : "text-[var(--muted)]"}`}>
                        {m.desc}
                        {m.note && <span className={`ml-1 ${active ? "text-[var(--muted-chip)]" : "text-[var(--muted)]"}`}>{m.note}</span>}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Live Polling Progress */}
          {generating && jobStatus && (
            <div className="rounded-xl border border-[#FECACA] bg-[#FEF2F2]/40 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-sm font-semibold text-[var(--text)]">
                  <Loader2 className="h-4 w-4 animate-spin text-[#EF4444]" aria-hidden="true" />
                  <span>
                    Running AI synthesis ({jobStatus.completed_calls}/{jobStatus.total_calls || 5} calls ·{" "}
                    {jobStatus.completed_sections}/{jobStatus.total_sections} chapters)
                  </span>
                </div>
                <span className="text-xs font-medium text-[var(--muted)]">
                  You can navigate away and return without losing progress.
                </span>
              </div>
              <div
                className="mt-2.5 h-2.5 w-full overflow-hidden rounded-full bg-[#FEE2E2]/80"
                role="progressbar"
                aria-label="AI synthesis progress"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={Math.max(
                  8,
                  Math.round(
                    ((jobStatus.completed_sections || 0) /
                      (jobStatus.total_sections || 10)) *
                      100
                  )
                )}
              >
                <div
                  className="synthesis-progress-bar h-full rounded-full transition-all duration-500 ease-out"
                  style={{
                    width: `${Math.max(
                      8,
                      Math.round(
                        ((jobStatus.completed_sections || 0) /
                          (jobStatus.total_sections || 10)) *
                          100
                      )
                    )}%`,
                  }}
                />
              </div>
              <div className="mt-3 flex flex-wrap gap-1.5">
                {(jobStatus.sections || []).map((s, idx) => {
                  const isCompleted = s.status === "completed";
                  const isProcessing = s.status === "processing";
                  const isFailed = s.status === "failed" || s.status === "error";
                  if (isFailed) {
                    return (
                      <span
                        key={s.section_id}
                        className="inline-flex items-center gap-1 rounded-md border border-[var(--danger)] bg-[var(--surface)] px-2 py-0.5 text-[11px] font-medium text-[var(--danger)]"
                      >
                        <AlertTriangle className="h-3 w-3 shrink-0" aria-hidden="true" />
                        <span>Ch {idx + 1}</span>
                        <button
                          type="button"
                          onClick={() => handleRegenerateChapter(s.section_id, jobStatus.id)}
                          disabled={regenBusyId === s.section_id}
                          className="ml-0.5 rounded font-semibold text-[var(--danger)] underline hover:opacity-80 disabled:opacity-50"
                        >
                          {regenBusyId === s.section_id ? "Retrying..." : "Retry"}
                        </button>
                      </span>
                    );
                  }
                  return (
                    <span
                      key={s.section_id}
                      aria-current={isProcessing ? "step" : undefined}
                      className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-medium transition-all duration-300 ${
                        isCompleted
                          ? "border-[var(--success-border)] bg-[var(--success-strong-bg)] text-[var(--success)]"
                          : isProcessing
                          ? "synthesis-chip-active border-[#FCA5A5] bg-[#FEE2E2] font-semibold text-[#B91C1C]"
                          : "border-[var(--border-subtle)] bg-[var(--track)] text-[var(--muted-chip)]"
                      }`}
                    >
                      {isCompleted ? (
                        <Check className="h-3 w-3 shrink-0" aria-hidden="true" />
                      ) : isProcessing ? (
                        <Loader2 className="h-3 w-3 shrink-0 animate-spin" aria-hidden="true" />
                      ) : (
                        <Clock className="h-3 w-3 shrink-0" aria-hidden="true" />
                      )}
                      <span>Ch {idx + 1}</span>
                    </span>
                  );
                })}
              </div>
            </div>
          )}

          {/* Stale Report Warning Banner */}
          {!generating && report?.is_stale && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#F59E0B]/40 bg-[#FFFBEB] p-4 text-sm">
              <div className="flex items-start gap-2.5 text-[#92400E]">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[var(--warning)]" />
                <div>
                  <p className="font-semibold">Newer business data detected since v{report.report_version}</p>
                  <p className="text-xs opacity-90">{report.stale_reason}</p>
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => handleRegenerate("affected")}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[var(--warning)] bg-white px-3 text-xs font-semibold text-[#92400E] hover:bg-[var(--warning-bg)]/40"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  <span>Update Affected Chapters</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleRegenerate("full")}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#DC2626]/65 bg-[#FEE2E2] px-3 text-xs font-semibold text-[#991B1B] hover:border-[#B91C1C] hover:bg-[#FECACA]"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>Rebuild Full Report</span>
                </button>
              </div>
            </div>
          )}

          {error && (
            <div className={`text-sm font-medium ${ALERT_DANGER}`}>
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}
        </div>
      )}

      {/* Empty State if no report generated yet */}
      {!report || !sections.length ? (
        <div className={`${card} py-14 text-center`}>
          <FileText className="mx-auto h-10 w-10 text-[var(--brand)]/70" />
          <h3 className="mt-3 text-base font-bold text-[var(--text)]">
            No AI Validation Dossier Generated Yet
          </h3>
          <p className="mx-auto mt-1.5 max-w-md text-sm text-[var(--muted)]">
            Choose Brief (5 chapters), Standard (10 chapters), or Detailed (14 chapters) above and click{" "}
            <strong className="text-[var(--text)]">Generate AI Report</strong> to produce your verified report, PDF, and investor share link.
          </p>
        </div>
      ) : (
        <>
          {/* Dossier Overview Card */}
          <div className={`${card} border-t-4 border-t-[var(--brand)]`}>
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <VerdictBadge label={verdict.label} />
                  <span className="rounded-full border border-[var(--border-subtle)] bg-[var(--page)] px-2.5 py-0.5 text-xs font-medium text-[var(--muted)]">
                    v{report.report_version} · {report.depth} ({repPayload.page_estimate || "8–10 pages"})
                  </span>
                  {report.reused_from_cache && !isPublic && (
                    <span className="rounded-full bg-[var(--page)] px-2.5 py-0.5 text-[11px] text-[var(--muted)]">
                      Saved snapshot
                    </span>
                  )}
                </div>
                <h2 className="mt-2.5 text-2xl font-bold tracking-tight text-[var(--text)]">
                  {isPublic
                    ? report.idea_title
                    : report.fact_pack?.idea_profile?.title || "Business Validation Dossier"}
                </h2>
                <p className="mt-1 text-sm text-[var(--muted)]">
                  {verdict.reason ||
                    "Full feasibility verdict synthesized strictly from deterministic EvaRisk calculations and customer validation tests."}
                </p>
              </div>

              {isPublic && (
                <button
                  type="button"
                  onClick={handleDownloadPdf}
                  disabled={downloadingPdf}
                  className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-[var(--brand)] px-4 text-sm font-semibold text-white hover:bg-[var(--brand-hover)]"
                >
                  <Download className="h-4 w-4" />
                  <span>{downloadingPdf ? "Downloading..." : "Download PDF Copy"}</span>
                </button>
              )}
            </div>

            {/* Key KPI Strip */}
            <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
              <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--page)] p-4">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-[var(--muted)]">
                  Success Rate
                </p>
                <p className="mt-1.5 text-2xl font-bold text-[var(--text)]">
                  {verdict.success_rate ?? "—"}%
                </p>
                <p className="mt-1 text-[11px] text-[var(--muted)]">{verdict.confidence} confidence</p>
              </div>
              <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--page)] p-4">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-[var(--muted)]">
                  Potential Score
                </p>
                <p className="mt-1.5 text-2xl font-bold text-[var(--text)]">
                  {verdict.potential_score ?? "—"}/100
                </p>
                <p className="mt-1 text-[11px] text-[var(--muted)]">{verdict.potential_band || "Evaluated"}</p>
              </div>
              <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--page)] p-4">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-[var(--muted)]">
                  Unit Price / Profit
                </p>
                <p className="mt-1.5 text-xl font-bold text-[var(--text)]">
                  ₹{formatInr(pricing.final_price || 0)}
                </p>
                <p className="mt-1 text-[11px] text-[var(--muted)]">
                  Margin {pricing.gross_margin_percent ?? 0}% (₹{formatInr(pricing.profit_per_unit || 0)})
                </p>
              </div>
              <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--page)] p-4">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-[var(--muted)]">
                  Total Cash Needed
                </p>
                <p className="mt-1.5 text-xl font-bold text-[var(--text)]">
                  ₹{formatInr(pricing.cash_needed || 0)}
                </p>
                <p className="mt-1 text-[11px] text-[var(--muted)]">
                  Break-even: {pricing.impossible ? "Impossible" : `${pricing.break_even_units}/mo`}
                </p>
              </div>
              <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--page)] p-4">
                <div className="flex items-center justify-between gap-1">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-[var(--muted)]">
                    Full Payback
                  </p>
                  {pricing.payback_month && pricing.payback_month <= 12 && (
                    <span className="inline-flex items-center gap-0.5 rounded-full border border-[var(--success-border)] bg-[var(--success-bg)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--success)]">
                      <Check className="h-2.5 w-2.5" aria-hidden="true" />
                      <span>&le;12m</span>
                    </span>
                  )}
                </div>
                <p className="mt-1.5 text-xl font-bold text-[var(--text)]">
                  {pricing.payback_month ? `Month ${pricing.payback_month}` : ">36 months"}
                </p>
                <p className="mt-1 text-[11px] text-[var(--muted)]">
                  {repPayload.total_words ? `${repPayload.total_words} words` : "Structured dossier"}
                </p>
              </div>
            </div>

            {/* Visual Overview Charts (Dimensions, Operating Burn & Cash Sensitivity) */}
            {(dimensions.length > 0 || expenses.has_saved || sensitivity.length > 0) && (
              <div className="mt-6 grid gap-5 lg:grid-cols-2">
                {dimensions.length > 0 && (
                  <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--page)] p-4 sm:p-5">
                    <p className="mb-3 text-xs font-bold uppercase tracking-wide text-[var(--text)]">
                      Step 2 Potential Dimensions
                    </p>
                    <div className="space-y-2.5">
                      {dimensions.map((d, idx) => {
                        const val = Number(d.value || 0);
                        const wt = Math.round(Number(d.weight || 0) * 100);
                        const barColor = val >= 65 ? "bg-[var(--success)]" : val >= 45 ? "bg-[var(--warning)]" : "bg-[var(--danger)]";
                        return (
                          <div key={idx} className="grid grid-cols-[120px_1fr_50px] items-center gap-2 text-xs">
                            <span className="truncate font-medium capitalize text-[var(--text)]">
                              {d.name} ({wt}%)
                            </span>
                            <div className="h-2.5 overflow-hidden rounded-full bg-[var(--track)]">
                              <div
                                className={`h-full rounded-full ${barColor}`}
                                style={{ width: `${Math.max(4, Math.min(100, val))}%` }}
                              />
                            </div>
                            <span className="text-right font-semibold text-[var(--text)]">{Math.round(val)}/100</span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {expenses.has_saved && (
                  <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--page)] p-4 sm:p-5">
                    <div className="mb-3 flex items-center justify-between gap-2">
                      <p className="text-xs font-bold uppercase tracking-wide text-[var(--text)]">
                        Monthly Operating Burn
                      </p>
                      <span className="text-xs font-semibold text-[var(--text)]">
                        ₹{formatInr(expenses.grand_monthly_burn || 0)}/mo
                      </span>
                    </div>
                    <div className="space-y-2.5">
                      {[
                        { label: "Team & Payroll", val: Number(expenses.team_total || 0), cls: "bg-[var(--brand)]" },
                        { label: "Rent & Space", val: Number(expenses.rent_total || 0), cls: "bg-[var(--muted)]" },
                        { label: "Servers & Tools", val: Number(expenses.server_total || 0), cls: "bg-[var(--muted)]" },
                        { label: "Other Fixed", val: Number(expenses.other_total || 0), cls: "bg-[var(--muted)]" },
                      ].map((row) => {
                        const maxB = Math.max(
                          Number(expenses.team_total || 0),
                          Number(expenses.rent_total || 0),
                          Number(expenses.server_total || 0),
                          Number(expenses.other_total || 0),
                          1
                        );
                        const pct = row.val > 0 ? Math.max(4, (row.val / maxB) * 100) : 2;
                        return (
                          <div key={row.label} className="grid grid-cols-[120px_1fr_68px] items-center gap-2 text-xs">
                            <span className="truncate font-medium text-[var(--text)]">{row.label}</span>
                            <div className="h-2.5 overflow-hidden rounded-full bg-[var(--border-subtle)]">
                              <div className={`h-full rounded-full ${row.cls}`} style={{ width: `${pct}%` }} />
                            </div>
                            <span className="text-right font-semibold text-[var(--text)]">₹{formatInr(row.val)}</span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {sensitivity.length > 0 && (
                  <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--page)] p-4 sm:p-5 lg:col-span-2">
                    <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                      <p className="text-xs font-bold uppercase tracking-wide text-[var(--brand-hover)]">
                        Sensitivity Cash Exposure
                      </p>
                      {derivedChecks.budget_cap ? (
                        <span className="rounded-full border border-[var(--success)]/40 bg-[var(--success-bg)] px-2.5 py-0.5 text-[11px] font-semibold text-[#166534]">
                          Stated Budget Cap: ₹{formatInr(derivedChecks.budget_cap)}
                        </span>
                      ) : null}
                    </div>
                    <div className="space-y-2">
                      {sensitivity.slice(0, 5).map((sc) => {
                        const maxCash = Math.max(
                          ...sensitivity.map((s) => Number(s.cash_needed || 0)),
                          Number(derivedChecks.budget_cap || 0),
                          1
                        );
                        const cash = sc.cash_needed;
                        const w = cash != null ? Math.max(4, Math.min(100, (Number(cash) / maxCash) * 100)) : 0;
                        const barCls =
                          sc.key === "best" ? "bg-[var(--success)]" : sc.key === "worst" ? "bg-[var(--brand)]" : "bg-[var(--muted)]";
                        return (
                          <div key={sc.key} className="grid grid-cols-[160px_1fr_80px] items-center gap-2 text-xs">
                            <span className="truncate font-medium text-[var(--text)]">{sc.label}</span>
                            {cash != null ? (
                              <div className="h-2.5 overflow-hidden rounded-full bg-[var(--border-subtle)]">
                                <div className={`h-full rounded-full ${barCls}`} style={{ width: `${w}%` }} />
                              </div>
                            ) : (
                              <span className="text-[11px] font-semibold text-[var(--brand)]">Impossible (price &lt;= cost)</span>
                            )}
                            <span className="text-right font-semibold text-[var(--text)]">
                              {cash != null ? `₹${formatInr(cash)}` : "—"}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Private Sharing Controls */}
            {!isPublic && (
              <div className="mt-6 flex flex-wrap items-center justify-between gap-4 rounded-lg border border-[var(--border-subtle)] bg-[var(--page)] p-4 sm:p-5">
                <div className="flex items-start gap-2.5">
                  <Share2 className="mt-0.5 h-4 w-4 text-[var(--brand)]" />
                  <div>
                    <p className="text-xs font-bold text-[var(--text)]">
                      Read-Only Partner & Investor Share Link
                    </p>
                    <p className="text-[11px] text-[var(--muted)]">
                      Strips respondent emails, contact numbers, device hashes, and API cost telemetry automatically.
                    </p>
                    {shareUrl && (
                      <a
                        href={`/r/${report.share_token}`}
                        target="_blank"
                        rel="noreferrer"
                        className="mt-1 inline-block break-all text-xs font-medium text-[var(--brand)] underline"
                      >
                        {shareUrl}
                      </a>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {shareUrl ? (
                    <>
                      <button
                        type="button"
                        onClick={copyShareUrl}
                        className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[var(--brand)] bg-white px-3 text-xs font-semibold text-[var(--brand)] hover:bg-[var(--danger-bg)]/50"
                      >
                        {copiedShare ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                        <span>{copiedShare ? "Copied" : "Copy Link"}</span>
                      </button>
                      <button
                        type="button"
                        disabled={shareBusy}
                        onClick={() => handleShareToggle(true, true)}
                        className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-white px-3 text-xs font-medium text-[var(--text)] hover:bg-[var(--page)]"
                      >
                        <RefreshCw className="h-3.5 w-3.5" />
                        <span>Rotate</span>
                      </button>
                      <button
                        type="button"
                        disabled={shareBusy}
                        onClick={() => handleShareToggle(false)}
                        className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-white px-3 text-xs font-medium text-[var(--brand)] hover:bg-[var(--brand-tint)]"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        <span>Revoke</span>
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      disabled={shareBusy}
                      onClick={() => handleShareToggle(true, false)}
                      className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[var(--brand)] bg-white px-3.5 text-xs font-semibold text-[var(--brand)] hover:bg-[var(--danger-bg)]/50"
                    >
                      <Link2 className="h-3.5 w-3.5" />
                      <span>{shareBusy ? "Creating..." : "Create Share Link"}</span>
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Mobile Chapter Dropdown Selector */}
          <div className="lg:hidden">
            <button
              type="button"
              onClick={() => setMobileNavOpen((o) => !o)}
              className="flex w-full items-center justify-between rounded-xl border border-[var(--border-subtle)] bg-white px-4 py-3 text-sm font-semibold text-[var(--text)]"
            >
              <span>
                Jump to Chapter ({Math.max(1, sections.findIndex((s) => s.chapter_number === activeChapter) + 1)}/{sections.length})
              </span>
              <ChevronDown className={`h-4 w-4 transition-transform ${mobileNavOpen ? "rotate-180" : ""}`} />
            </button>
            {mobileNavOpen && (
              <div className="mt-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface)] p-2 shadow-sm">
                {sections.map((s, idx) => (
                  <button
                    key={s.section_id}
                    type="button"
                    onClick={() => scrollToChapter(s.chapter_number)}
                    className={`flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-xs font-medium ${
                      activeChapter === s.chapter_number
                        ? "bg-[var(--brand)] font-semibold text-white"
                        : "text-[var(--muted)] hover:bg-[var(--page)] hover:text-[var(--text)]"
                    }`}
                  >
                    <span className={`w-6 shrink-0 font-bold ${activeChapter === s.chapter_number ? "text-white" : "text-[var(--muted)]"}`}>
                      {idx + 1}.
                    </span>
                    <span className="truncate">{s.title}</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Main 2-Column Dossier Layout */}
          <div className="grid gap-7 lg:grid-cols-[270px_minmax(0,1fr)]">
            {/* Sticky Left Chapter Navigation (Desktop) */}
            <aside className="hidden lg:block">
              <div className="sticky top-6 space-y-5">
                <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface)] p-4 shadow-[0_1px_2px_rgba(0,0,0,0.03)]">
                  <p className="mb-2.5 px-2 text-xs font-bold uppercase tracking-wide text-[var(--muted)]">
                    Report Chapters
                  </p>
                  <nav className="space-y-1">
                    {sections.map((s, idx) => {
                      const active = activeChapter === s.chapter_number;
                      return (
                        <button
                          key={s.section_id}
                          type="button"
                          onClick={() => scrollToChapter(s.chapter_number)}
                          className={`flex w-full items-start gap-2 rounded-lg px-2.5 py-2 text-left text-xs transition-colors ${
                            active
                              ? "bg-[var(--brand)] font-semibold text-white"
                              : "text-[var(--muted)] hover:bg-[var(--page)] hover:text-[var(--text)]"
                          }`}
                        >
                          <span className={`mt-0.5 w-5 shrink-0 font-bold ${active ? "text-white" : "text-[var(--muted)]"}`}>
                            {idx + 1}.
                          </span>
                          <span className="leading-snug">{s.title}</span>
                        </button>
                      );
                    })}
                  </nav>
                </div>

                {!isPublic && report.estimated_cost_inr >= 0 && (
                  <div className="rounded-xl border border-[var(--border-subtle)] bg-white p-3.5 text-xs text-[var(--muted)]">
                    <p className="font-semibold text-[var(--text)]">Run Telemetry</p>
                    <p className="mt-1">Model: {report.model_name}</p>
                    <p>
                      Tokens: {(report.input_tokens || 0).toLocaleString()} in /{" "}
                      {(report.output_tokens || 0).toLocaleString()} out
                    </p>
                    <p>
                      Duration: {((report.duration_ms || 0) / 1000).toFixed(1)}s · Retries:{" "}
                      {report.retries || 0}
                    </p>
                  </div>
                )}
              </div>
            </aside>

            {/* Right Reading Column */}
            <div className="space-y-6">
              {sections.map((sec, idx) => {
                const isBusy = regenBusyId === sec.section_id;
                return (
                  <article
                    key={sec.section_id}
                    id={`ai-chapter-${sec.chapter_number}`}
                    className={`${card} scroll-mt-6 space-y-5`}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--border-subtle)] pb-3.5">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-bold uppercase tracking-wider text-[var(--brand)]">
                            Chapter {idx + 1}
                          </span>
                        </div>
                        <h3 className="mt-0.5 text-xl font-bold text-[var(--text)]">
                          {sec.title}
                        </h3>
                      </div>

                      {!isPublic && (
                        <button
                          type="button"
                          disabled={isBusy || generating}
                          onClick={() => handleRegenerateChapter(sec.section_id)}
                          className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--page)] px-2.5 text-xs font-medium text-[var(--muted)] hover:border-[var(--brand)]/40 hover:text-[var(--brand)] disabled:opacity-50"
                          title="Regenerate only this chapter"
                        >
                          {isBusy ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin text-[var(--brand)]" />
                          ) : (
                            <RefreshCw className="h-3.5 w-3.5" />
                          )}
                          <span>{isBusy ? "Refreshing..." : "Regenerate Chapter"}</span>
                        </button>
                      )}
                    </div>

                    {/* Headline takeaway */}
                    <div className="rounded-lg border-l-4 border-[var(--brand)] bg-[var(--brand-tint)] px-4 py-2.5 text-sm font-semibold text-[var(--brand-hover)]">
                      {sec.headline}
                    </div>

                    {/* Content Blocks */}
                    <div className="space-y-4">
                      {(sec.blocks || []).map((blk, idx) => (
                        <ReportBlock
                          key={idx}
                          block={blk}
                          factsMap={factsMap}
                          refIndexMap={refIndexMap}
                          activeFactId={activeFactId}
                          onToggleFact={setActiveFactId}
                        />
                      ))}
                      {(sec.chapter_number === (sections.some((s) => s.chapter_number === 11) ? 11 : 6)) && pricing?.cash_curve_36?.length > 0 && (() => {
                        const curve = pricing.cash_curve_36;
                        const vals = curve.map((p) => Number(p.cumulative_net || 0));
                        const minV = Math.min(...vals, 0);
                        const maxV = Math.max(...vals, 0);
                        const span = Math.max(maxV - minV, 1);
                        const padL = 56, padR = 16, padT = 16, padB = 24, w = 540, h = 155;
                        const plotW = w - padL - padR;
                        const plotH = h - padT - padB;
                        const xAt = (i) => padL + (i / Math.max(1, curve.length - 1)) * plotW;
                        const yAt = (v) => padT + ((maxV - v) / span) * plotH;
                        const zeroY = yAt(0);
                        const pts = vals.map((v, i) => `${xAt(i).toFixed(1)},${yAt(v).toFixed(1)}`).join(" ");
                        return (
                          <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--page)] p-3.5">
                            <p className="mb-2 text-xs font-bold uppercase tracking-wide text-[var(--brand-hover)]">
                              36-Month Cumulative Net Cash Trajectory
                            </p>
                            <svg viewBox={`0 0 ${w} ${h}`} className="block w-full h-auto">
                              <line x1={padL} y1={zeroY} x2={w - padR} y2={zeroY} stroke="#A3A3A3" strokeWidth="1" strokeDasharray="3 2" />
                              <polyline fill="none" stroke="#DC2626" strokeWidth="2" points={pts} />
                              <text x={padL - 6} y={zeroY + 3} textAnchor="end" fontSize="9" fill="#525252" fontWeight="600">₹0</text>
                              <text x={padL - 6} y={padT + 7} textAnchor="end" fontSize="8.5" fill="#166534">₹{formatInr(maxV)}</text>
                              <text x={padL - 6} y={padT + plotH} textAnchor="end" fontSize="8.5" fill="#991B1B">₹{formatInr(minV)}</text>
                              <text x={xAt(0)} y={h - 6} textAnchor="middle" fontSize="8.5" fill="#737373">M1</text>
                              <text x={xAt(11)} y={h - 6} textAnchor="middle" fontSize="8.5" fill="#737373">M12</text>
                              <text x={xAt(23)} y={h - 6} textAnchor="middle" fontSize="8.5" fill="#737373">M24</text>
                              <text x={xAt(curve.length - 1)} y={h - 6} textAnchor="middle" fontSize="8.5" fill="#737373">M{curve.length}</text>
                            </svg>
                          </div>
                        );
                      })()}
                    </div>

                    {/* Consolidated Data Gaps & Priority Action */}
                    {sec.chapter_number === 1 && sec.data_gaps?.length > 0 && (
                      <div className="rounded-lg border border-dashed border-[var(--border)] bg-[var(--page)] p-3 text-xs text-[var(--muted)]">
                        <span className="font-semibold text-[var(--text)]">Consolidated data gaps: </span>
                        {sec.data_gaps.join(" · ")}
                      </div>
                    )}

                    {(sec.chapter_number === 1 || sec.chapter_number === 10 || sec.chapter_number === 12) && sec.next_action && (
                      <div className="flex items-start gap-2 rounded-lg bg-[var(--danger-bg)]/60 px-3.5 py-2.5 text-xs font-medium text-[var(--brand-hover)]">
                        <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-[var(--brand)]" />
                        <span>
                          <strong>Priority action:</strong> {sec.next_action}
                        </span>
                      </div>
                    )}
                  </article>
                );
              })}

              {/* Sensitivity & Risk Appendix Panel */}
              {sensitivity.length > 0 && (
                <section className={`${card} space-y-3`}>
                  <h3 className="text-base font-bold text-[var(--text)]">
                    Deterministic Sensitivity Matrix (Step 5 Scenarios)
                  </h3>
                  <div className="overflow-x-auto rounded-lg border border-[var(--border-subtle)]">
                    <table className="min-w-full divide-y divide-[var(--border-subtle)] text-left text-xs sm:text-sm">
                      <thead className="bg-[var(--text)] text-white">
                        <tr>
                          <th className="px-3.5 py-2">Scenario</th>
                          <th className="px-3.5 py-2">Break-Even</th>
                          <th className="px-3.5 py-2">First Profit</th>
                          <th className="px-3.5 py-2">Payback</th>
                          <th className="px-3.5 py-2">Cash Needed</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--border-subtle)]">
                        {sensitivity.map((sc) => (
                          <tr key={sc.key} className="bg-white">
                            <td className="px-3.5 py-2 font-medium text-[var(--text)]">
                              {sc.label}
                            </td>
                            <td className="px-3.5 py-2 text-[var(--muted)]">
                              {sc.impossible ? "Impossible" : `${sc.break_even_units} units/mo`}
                            </td>
                            <td className="px-3.5 py-2 text-[var(--muted)]">
                              {sc.first_profit_month ? `Month ${sc.first_profit_month}` : ">36 mo"}
                            </td>
                            <td className="px-3.5 py-2 text-[var(--muted)]">
                              {sc.payback_month ? `Month ${sc.payback_month}` : ">36 mo"}
                            </td>
                            <td className="px-3.5 py-2 font-semibold text-[var(--text)]">
                              {sc.cash_needed !== null ? `₹${formatInr(sc.cash_needed)}` : "Impossible"}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </section>
              )}

              {/* Sources, Confidence Legend & Fact Reference Key */}
              <section className={`${card} space-y-4`}>
                <div className="flex items-center gap-2 text-base font-bold text-[var(--text)]">
                  <BookOpen className="h-4 w-4 text-[var(--brand)]" />
                  <span>Traceable Data Sources, Confidence Legend &amp; Reference Key</span>
                </div>
                <p className="text-xs leading-relaxed text-[var(--muted)]">
                  <strong>Input completeness:</strong> {verdict.input_completeness || verdict.confidence} ·{" "}
                  <strong>Evidence strength:</strong> {verdict.evidence_strength || "Low"} ·{" "}
                  <strong>Overall verdict confidence:</strong> {verdict.confidence}
                </p>
                <ul className="space-y-1.5 text-xs text-[var(--muted)]">
                  {sources.map((src) => (
                    <li key={src.number} className="flex flex-wrap items-center gap-2 border-t border-[var(--border-subtle)] pt-2">
                      <span className="rounded bg-[var(--page)] px-2 py-0.5 font-mono font-semibold text-[var(--text)]">
                        S{src.number}
                      </span>
                      <span className="rounded bg-[var(--page)] px-2 py-0.5 text-[11px]">{src.kind}</span>
                      <span className="font-medium text-[var(--text)]">{src.title}</span>
                      {src.url && (
                        <a
                          href={src.url}
                          target="_blank"
                          rel="noreferrer"
                          className="text-[var(--brand)] underline"
                        >
                          {src.url}
                        </a>
                      )}
                    </li>
                  ))}
                </ul>
                {orderedRefFids.length > 0 && (
                  <div className="overflow-x-auto rounded-lg border border-[var(--border-subtle)]">
                    <table className="min-w-full divide-y divide-[var(--border-subtle)] text-left text-xs">
                      <thead className="bg-[var(--page)] text-[var(--muted)]">
                        <tr>
                          <th className="px-3 py-2">#</th>
                          <th className="px-3 py-2">Metric</th>
                          <th className="px-3 py-2">Verified Value</th>
                          <th className="px-3 py-2">Origin</th>
                          <th className="px-3 py-2">Fact ID</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--border-subtle)]">
                        {orderedRefFids.map((fid) => (
                          <tr key={fid}>
                            <td className="px-3 py-1.5 font-semibold text-[var(--brand-hover)]">[{refIndexMap[fid]}]</td>
                            <td className="px-3 py-1.5 text-[var(--text)]">{factsMap[fid].label}</td>
                            <td className="px-3 py-1.5 font-medium text-[var(--text)]">{factsMap[fid].display}</td>
                            <td className="px-3 py-1.5 text-[var(--muted)]">{factsMap[fid].source_step}</td>
                            <td className="px-3 py-1.5 font-mono text-[11px] text-[var(--muted)]">{fid}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
                <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--page)] p-4 text-xs space-y-2">
                  <p className="font-bold text-[var(--text)]">How AI &amp; ML Techniques Work (Plain-English Guide)</p>
                  <ul className="space-y-1.5 text-[var(--muted)]">
                    <li><strong className="text-[var(--text)]">Monte Carlo Risk Simulation:</strong> Runs 1,000 random &ldquo;what-if&rdquo; scenarios where sales and costs vary up/down so you know your real break-even odds and safe cash reserve.</li>
                    <li><strong className="text-[var(--text)]">Semantic Feature Embeddings:</strong> Compares the actual meaning of your features against competitors (even with different wording) to check whether you truly stand out.</li>
                    <li><strong className="text-[var(--text)]">Bayesian Proof &amp; Clustering:</strong> Adjusts small or friend-biased survey samples toward a realistic baseline (with a 95% confidence range) and groups customer comments into themes.</li>
                    <li><strong className="text-[var(--text)]">Grounded AI + Validator:</strong> Gemini writes this dossier strictly from your verified Fact Pack, and deterministic rules block unsupported numbers.</li>
                  </ul>
                </div>
                <p className="border-t border-[var(--border-subtle)] pt-3 text-xs leading-relaxed text-[var(--muted)]">
                  {repPayload.methodology_disclaimer}
                </p>
              </section>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

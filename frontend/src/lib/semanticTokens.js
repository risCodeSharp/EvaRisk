// Single source of truth for semantic UI thresholds, token classes, and signed money formatting.
import { formatInr } from "./format";

export const RISK_THRESHOLDS = {
  profit12m: { healthyMin: 70, borderlineMin: 40 },
  payback24m: { healthyMin: 70, borderlineMin: 40 },
  overrunPct: { healthyMax: 25, borderlineMax: 50 },
  safeBufferRatio: { healthyMax: 1.15, borderlineMax: 1.35 },
};

export const BTN_PRIMARY =
  "inline-flex min-h-10 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg bg-[var(--brand)] px-5 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-[var(--brand-hover)] disabled:cursor-not-allowed disabled:opacity-50";

export const BTN_PRIMARY_SM =
  "inline-flex min-h-8 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border border-[#DC2626]/65 bg-[#FEE2E2] px-3 text-xs font-semibold text-[#991B1B] shadow-2xs transition-colors hover:border-[#B91C1C] hover:bg-[#FECACA] disabled:cursor-not-allowed disabled:opacity-50";

export const BTN_SECONDARY =
  "inline-flex min-h-10 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border border-[var(--border)] bg-[var(--surface)] px-4 text-sm font-medium text-[var(--text)] transition-colors hover:border-[var(--brand)] hover:bg-[var(--brand-tint)] disabled:cursor-not-allowed disabled:opacity-50";

export const BTN_SECONDARY_SM =
  "inline-flex min-h-8 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 text-xs font-medium text-[var(--text)] transition-colors hover:border-[var(--brand)] hover:bg-[var(--brand-tint)] disabled:cursor-not-allowed disabled:opacity-50";

export const BTN_SECONDARY_XS =
  "inline-flex min-h-7 shrink-0 items-center justify-center gap-1 whitespace-nowrap rounded-md border border-[var(--border)] bg-[var(--surface)] px-2.5 text-[11px] font-medium text-[var(--text)] transition-colors hover:border-[var(--brand)] hover:bg-[var(--brand-tint)] disabled:cursor-not-allowed disabled:opacity-50";

export const SCENARIO_BTN_SELECTED =
  "inline-flex min-h-8 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border border-[#DC2626]/75 bg-[#FEE2E2] px-3 text-xs font-semibold text-[#991B1B] shadow-2xs transition-colors hover:border-[#B91C1C] hover:bg-[#FECACA]";

export const SCENARIO_BTN_XS_SELECTED =
  "inline-flex min-h-7 shrink-0 items-center justify-center gap-1 whitespace-nowrap rounded-md border border-[#DC2626]/75 bg-[#FEE2E2] px-2.5 text-[11px] font-semibold text-[#991B1B] shadow-2xs transition-colors hover:border-[#B91C1C] hover:bg-[#FECACA]";

export const CHIP_SELECTED =
  "border-[var(--brand)] bg-[var(--brand)] font-semibold text-white";

export const CHIP_UNSELECTED =
  "border-[var(--border)] bg-[var(--surface)] text-[var(--text)] hover:border-[var(--muted)] hover:bg-[var(--page)]";

export const CARD_SELECTED =
  "border-2 border-[var(--brand)] bg-[var(--brand-tint)]";

export const CARD_UNSELECTED =
  "border border-[var(--border)] bg-[var(--surface)] hover:border-[var(--muted)]";

export const ALERT_DANGER =
  "flex items-start gap-2 rounded-lg border border-[var(--danger)]/40 bg-[var(--danger-bg)] px-3 py-2 text-[var(--danger)]";

export const ALERT_WARNING =
  "flex items-start gap-2 rounded-lg border border-[var(--warning)]/40 bg-[var(--warning-bg)] px-3 py-2 text-[var(--warning)]";

export const ALERT_INFO =
  "rounded-lg border border-[var(--border)] bg-[var(--page)] px-3 py-2 text-[var(--text)]";

export function getRiskBadgeMeta(riskLabel, paybackProb24m, runwayRiskPct) {
  const low = (riskLabel || "").toLowerCase();
  if (low.includes("low") || (paybackProb24m >= RISK_THRESHOLDS.payback24m.healthyMin && runwayRiskPct <= RISK_THRESHOLDS.overrunPct.healthyMax)) {
    return {
      tone: "success",
      badgeCls: "border border-[var(--success-border)] bg-[var(--success-strong-bg)] text-[var(--success)]",
      textCls: "text-[var(--success)]",
      statusText: "Healthy",
    };
  }
  if (low.includes("moderate") || paybackProb24m >= RISK_THRESHOLDS.payback24m.borderlineMin) {
    return {
      tone: "warning",
      badgeCls: "bg-[var(--warning-bg)] text-[var(--warning)]",
      textCls: "text-[var(--warning)]",
      statusText: "Borderline",
    };
  }
  return {
    tone: "danger",
    badgeCls: "bg-[var(--danger-bg)] text-[var(--danger)]",
    textCls: "text-[var(--danger)]",
    statusText: "High risk",
  };
}

export function getRiskMetricMeta(kind, value, plannedCash = 0) {
  const v = Number(value) || 0;
  let tone = "success";

  if (kind === "profit12m") {
    tone =
      v >= RISK_THRESHOLDS.profit12m.healthyMin
        ? "success"
        : v >= RISK_THRESHOLDS.profit12m.borderlineMin
        ? "warning"
        : "danger";
  } else if (kind === "payback24m") {
    tone =
      v >= RISK_THRESHOLDS.payback24m.healthyMin
        ? "success"
        : v >= RISK_THRESHOLDS.payback24m.borderlineMin
        ? "warning"
        : "danger";
  } else if (kind === "overrunPct") {
    tone =
      v <= RISK_THRESHOLDS.overrunPct.healthyMax
        ? "success"
        : v <= RISK_THRESHOLDS.overrunPct.borderlineMax
        ? "warning"
        : "danger";
  } else if (kind === "safeBuffer") {
    if (plannedCash <= 0) {
      tone = "neutral";
    } else {
      const ratio = v / plannedCash;
      tone =
        ratio <= RISK_THRESHOLDS.safeBufferRatio.healthyMax
          ? "success"
          : ratio <= RISK_THRESHOLDS.safeBufferRatio.borderlineMax
          ? "warning"
          : "danger";
    }
  }

  if (tone === "success") {
    return { tone, textCls: "text-[var(--text)]", pillCls: "border border-[var(--success-border)] bg-[var(--success-bg)] text-[var(--success)]", label: "Healthy" };
  }
  if (tone === "warning") {
    return { tone, textCls: "text-[var(--text)]", pillCls: "bg-[var(--warning-bg)] text-[var(--warning)]", label: "Watch" };
  }
  if (tone === "neutral") {
    return { tone, textCls: "text-[var(--text)]", pillCls: "bg-[var(--page)] text-[var(--muted)]", label: "Buffer" };
  }
  return { tone, textCls: "text-[var(--text)]", pillCls: "bg-[var(--danger-bg)] text-[var(--danger)]", label: "High risk" };
}

export function getSignedAmountMeta(amount) {
  const n = Math.round(Number(amount) || 0);
  if (n > 0) {
    return {
      text: `+₹${formatInr(n)}`,
      textCls: "text-[var(--success)]",
    };
  }
  if (n < 0) {
    return {
      text: `−₹${formatInr(Math.abs(n))}`,
      textCls: "text-[var(--danger)]",
    };
  }
  return {
    text: "₹0",
    textCls: "text-[var(--muted)]",
  };
}

import { Link, useLocation } from "react-router-dom";
import { ArrowUp, Check } from "lucide-react";
import { getRole, getToken } from "../lib/api";

const ENGINE_PILLS = [
  "Deterministic Rules",
  "1,000-Run Monte Carlo",
  "TF-IDF Novelty Check",
];

export default function Footer() {
  const { pathname } = useLocation();
  const loggedIn = Boolean(getToken());
  const isAdmin = getRole() === "admin";
  const ideaMatch = pathname.match(/^\/ideas\/(\d+)(?:\/|$)/);
  const currentIdeaId = ideaMatch?.[1] || null;
  const year = new Date().getFullYear();

  const linkCls =
    "inline-flex items-center gap-1.5 text-xs font-medium text-[var(--muted-chip)] transition-colors hover:text-[var(--brand-hover)]";

  return (
    <footer className="mt-16 border-t border-[var(--border-subtle)] bg-[var(--surface)]">
      <div className="mx-auto max-w-[1120px] px-4 py-9 sm:px-6">
        <div className="grid gap-8 md:grid-cols-12">
          {/* Brand & Engine Overview */}
          <div className="space-y-3 md:col-span-5">
            <div className="flex flex-wrap items-center gap-2.5">
              <img src="/evarisk-logo.png" alt="EvaRisk" className="h-6 w-6 object-contain" />
              <span className="text-sm font-bold tracking-tight text-[var(--text)]">EvaRisk</span>
              <span className="inline-flex items-center rounded-full border border-[var(--success-border)] bg-[var(--success-bg)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--success)]">
                Rule-Engine First
              </span>
            </div>
            <p className="max-w-sm text-xs leading-relaxed text-[var(--muted-chip)]">
              Inspectable unit economics, survival runway modeling, and real customer proof — calculated from written formulas before AI commentary.
            </p>
            <div className="flex flex-wrap gap-1.5 pt-0.5">
              {ENGINE_PILLS.map((pill) => (
                <span
                  key={pill}
                  className="inline-flex items-center rounded-md border border-[var(--border-subtle)] bg-[var(--page)] px-2 py-0.5 text-[11px] font-medium text-[var(--muted-chip)]"
                >
                  {pill}
                </span>
              ))}
            </div>
          </div>

          {/* Workspace / Idea Deep Links (distinct from primary header nav) */}
          <div className="space-y-2.5 md:col-span-4">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--muted)]">
              {currentIdeaId ? `Idea #${currentIdeaId} Deep Tools` : "Workspace & Account"}
            </p>
            <ul className="space-y-2">
              {currentIdeaId ? (
                <>
                  <li>
                    <Link to={`/ideas/${currentIdeaId}/pricing`} className={linkCls}>
                      Break-Even &amp; Pricing Lab
                    </Link>
                  </li>
                  <li>
                    <Link to={`/ideas/${currentIdeaId}/expenses`} className={linkCls}>
                      Monthly Burn &amp; Team Costs
                    </Link>
                  </li>
                  <li>
                    <Link to={`/ideas/${currentIdeaId}/tests`} className={linkCls}>
                      Customer Poll &amp; QR Evidence
                    </Link>
                  </li>
                  <li>
                    <Link to={`/ideas/${currentIdeaId}/sources`} className={linkCls}>
                      Cited Sources &amp; Rule Ledger
                    </Link>
                  </li>
                </>
              ) : loggedIn ? (
                <>
                  <li>
                    <Link to="/settings" className={linkCls}>
                      Profile, Security &amp; JSON Export
                    </Link>
                  </li>
                  <li>
                    <Link to="/guide" className={linkCls}>
                      8-Step Formula &amp; ML Methodology
                    </Link>
                  </li>
                  <li>
                    <Link to="/forgot-password" className={linkCls}>
                      Password Reset &amp; Recovery
                    </Link>
                  </li>
                  {isAdmin && (
                    <li>
                      <Link to="/admin" className={linkCls}>
                        Admin Operations Console
                      </Link>
                    </li>
                  )}
                </>
              ) : (
                <>
                  <li>
                    <Link to="/register" className={linkCls}>
                      Create Founder Account
                    </Link>
                  </li>
                  <li>
                    <Link to="/login" className={linkCls}>
                      Sign In to Workspace
                    </Link>
                  </li>
                  <li>
                    <Link to="/forgot-password" className={linkCls}>
                      Reset Account Password
                    </Link>
                  </li>
                  <li>
                    <Link to="/guide" className={linkCls}>
                      8-Step Formula &amp; ML Methodology
                    </Link>
                  </li>
                </>
              )}
            </ul>
          </div>

          {/* Auditability & Back to Top */}
          <div className="flex flex-col justify-between gap-4 md:col-span-3 md:items-end md:text-right">
            <div className="space-y-2">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--muted)]">
                Auditability
              </p>
              <ul className="space-y-1.5 text-xs text-[var(--muted-chip)]">
                <li className="flex items-center gap-1.5 md:justify-end">
                  <Check className="h-3.5 w-3.5 shrink-0 text-[var(--success)]" aria-hidden="true" />
                  <span>Scores trace to saved inputs</span>
                </li>
                <li className="flex items-center gap-1.5 md:justify-end">
                  <Check className="h-3.5 w-3.5 shrink-0 text-[var(--success)]" aria-hidden="true" />
                  <span>AI commentary separated from math</span>
                </li>
              </ul>
            </div>

            <div>
              <button
                type="button"
                onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 text-xs font-medium text-[var(--text)] transition-colors hover:border-[var(--muted)] hover:bg-[var(--page)]"
              >
                <ArrowUp className="h-3.5 w-3.5 text-[var(--muted)]" aria-hidden="true" />
                <span>Back to top</span>
              </button>
            </div>
          </div>
        </div>

        <div className="mt-7 flex flex-col gap-2 border-t border-[var(--border-subtle)] pt-4 text-[11px] text-[var(--muted-chip)] sm:flex-row sm:items-center sm:justify-between">
          <p>&copy; {year} EvaRisk &middot; Built for founders testing ideas before spending capital</p>
          <p className="font-medium text-[var(--muted)]">
            INR (&#8377;) Cashflow Engine &middot; Rules + Evidence + AI
          </p>
        </div>
      </div>
    </footer>
  );
}

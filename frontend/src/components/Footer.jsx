import { Link, useLocation } from "react-router-dom";
import { ArrowUp } from "lucide-react";
import { getToken } from "../lib/api";

export default function Footer() {
  const { pathname } = useLocation();
  const loggedIn = Boolean(getToken());
  const ideaMatch = pathname.match(/^\/ideas\/(\d+)(?:\/|$)/);
  const currentIdeaId = ideaMatch?.[1] || null;
  const year = new Date().getFullYear();

  const linkCls =
    "text-xs font-medium text-[var(--muted-chip)] transition-colors hover:text-[var(--brand-hover)]";

  return (
    <footer className="mt-16 border-t border-[var(--border-subtle)] bg-[var(--surface)]">
      <div className="mx-auto flex max-w-[1120px] flex-col gap-3 px-4 py-6 text-xs text-[var(--muted-chip)] sm:flex-row sm:items-center sm:justify-between sm:px-6">
        <div className="flex flex-wrap items-center gap-2">
          <img src="/evarisk-logo.png" alt="EvaRisk" className="h-5 w-5 object-contain" />
          <span className="font-semibold text-[var(--text)]">EvaRisk</span>
          <span aria-hidden="true">&middot;</span>
          <span className="text-[var(--muted)]">
            Rule-first startup validation &middot; INR (&#8377;) &middot; &copy; {year}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-4">
          {currentIdeaId && (
            <Link to={`/ideas/${currentIdeaId}/sources`} className={linkCls}>
              Cited sources
            </Link>
          )}
          {loggedIn ? (
            <Link to="/settings" className={linkCls}>
              Account &amp; export
            </Link>
          ) : (
            <Link to="/forgot-password" className={linkCls}>
              Password reset
            </Link>
          )}
          <button
            type="button"
            onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}
            className="inline-flex items-center gap-1 rounded-md border border-[var(--border)] bg-[var(--page)] px-2.5 py-1 text-xs font-medium text-[var(--text)] transition-colors hover:border-[var(--muted)] hover:bg-[var(--surface)]"
          >
            <ArrowUp className="h-3 w-3 text-[var(--muted)]" aria-hidden="true" />
            <span>Top</span>
          </button>
        </div>
      </div>
    </footer>
  );
}

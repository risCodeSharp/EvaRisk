import { useEffect, useRef, useState } from "react";
import { Link, NavLink, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import {
  BookOpen,
  GitCompareArrows,
  Home as HomeIcon,
  Lightbulb,
  LogIn,
  LogOut,
  Menu,
  Settings,
  ShieldCheck,
  X,
} from "lucide-react";
import { clearSession, getRole, getToken } from "../lib/api";

function getInitials(name) {
  const parts = (name || "U").replace(/[^a-zA-Z0-9\s]/g, "").trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "U";
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
  return parts[0].slice(0, 2).toUpperCase();
}

export default function Navbar() {
  const { t } = useTranslation();
  const nav = useNavigate();
  const [open, setOpen] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const menuRef = useRef(null);

  const loggedIn = Boolean(getToken());
  const isAdmin = getRole() === "admin";
  const userName = localStorage.getItem("name") || "Account";

  useEffect(() => {
    const onOutside = (e) => {
      if (menuRef.current && !menuRef.current.contains(e.target)) setOpen(false);
    };
    const onEsc = (e) => {
      if (e.key === "Escape") {
        setOpen(false);
        setMobileOpen(false);
      }
    };
    document.addEventListener("mousedown", onOutside);
    document.addEventListener("keydown", onEsc);
    return () => {
      document.removeEventListener("mousedown", onOutside);
      document.removeEventListener("keydown", onEsc);
    };
  }, []);

  const logout = () => {
    setOpen(false);
    setMobileOpen(false);
    clearSession();
    nav("/login");
  };

  const navCls = ({ isActive }) =>
    `inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium transition ${
      isActive
        ? "bg-[#FEE2E2] text-[#991B1B] font-semibold"
        : "text-[#525252] hover:bg-[#F5F5F5] hover:text-[#171717]"
    }`;

  return (
    <header className="sticky top-0 z-30 border-b border-[#E5E5E5] bg-white/95 backdrop-blur-sm">
      <nav className="mx-auto flex h-16 max-w-[1120px] items-center justify-between gap-4 px-4 sm:px-6">
        <Link to="/" className="flex items-center gap-2.5 text-base font-bold tracking-tight text-[#171717]">
          <img src="/evarisk-logo.png" alt="EvaRisk logo" className="h-8 w-8 object-contain" />
          <span>{t("nav.brand")}</span>
        </Link>

        {/* Desktop navigation */}
        <div className="hidden items-center gap-1 md:flex">
          <NavLink to="/" end className={navCls}>
            <HomeIcon className="h-4 w-4" />
            <span>{t("nav.home")}</span>
          </NavLink>
          <NavLink to="/guide" className={navCls}>
            <BookOpen className="h-4 w-4" />
            <span>{t("nav.guide")}</span>
          </NavLink>
          {loggedIn && (
            <>
              <NavLink to="/ideas" className={navCls}>
                <Lightbulb className="h-4 w-4" />
                <span>{t("nav.ideas")}</span>
              </NavLink>
              <NavLink to="/compare" className={navCls}>
                <GitCompareArrows className="h-4 w-4" />
                <span>{t("nav.compare")}</span>
              </NavLink>
            </>
          )}
        </div>

        {/* Right actions */}
        <div className="flex items-center gap-2">
          {loggedIn ? (
            <div className="relative" ref={menuRef}>
              <button
                type="button"
                onClick={() => setOpen((v) => !v)}
                aria-expanded={open}
                aria-haspopup="menu"
                aria-label="Open profile menu"
                className="flex h-9 w-9 items-center justify-center rounded-full bg-[#DC2626] text-xs font-bold text-white ring-2 ring-[#FEE2E2] transition hover:bg-[#991B1B]"
              >
                {getInitials(userName)}
              </button>

              {open && (
                <div
                  role="menu"
                  className="animate-fade-in absolute right-0 mt-2 w-56 origin-top-right rounded-xl border border-[#E5E5E5] bg-white py-1.5 shadow-lg"
                >
                  <div className="border-b border-[#E5E5E5] px-4 py-2.5">
                    <p className="truncate text-sm font-semibold text-[#171717]">{userName}</p>
                    <p className="text-xs text-[#737373]">
                      {isAdmin ? "Administrator" : "Founder workspace"}
                    </p>
                  </div>

                  <div className="py-1">
                    <Link
                      to="/settings"
                      role="menuitem"
                      onClick={() => setOpen(false)}
                      className="flex items-center gap-2.5 px-4 py-2 text-sm font-medium text-[#171717] hover:bg-[#FAFAFA]"
                    >
                      <Settings className="h-4 w-4 text-[#737373]" />
                      <span>Profile &amp; settings</span>
                    </Link>
                    {isAdmin && (
                      <Link
                        to="/admin"
                        role="menuitem"
                        onClick={() => setOpen(false)}
                        className="flex items-center gap-2.5 px-4 py-2 text-sm font-medium text-[#171717] hover:bg-[#FAFAFA]"
                      >
                        <ShieldCheck className="h-4 w-4 text-[#DC2626]" />
                        <span>Admin panel</span>
                      </Link>
                    )}
                  </div>

                  <div className="border-t border-[#E5E5E5] pt-1">
                    <button
                      type="button"
                      role="menuitem"
                      onClick={logout}
                      className="flex w-full items-center gap-2.5 px-4 py-2 text-left text-sm font-semibold text-[#DC2626] hover:bg-[#FEE2E2]/50"
                    >
                      <LogOut className="h-4 w-4" />
                      <span>{t("nav.logout")}</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="hidden items-center gap-2 md:flex">
              <Link
                to="/login"
                className="inline-flex h-9 items-center gap-1.5 rounded-lg px-3 text-sm font-medium text-[#525252] hover:bg-[#F5F5F5] hover:text-[#171717]"
              >
                <LogIn className="h-4 w-4" />
                <span>{t("nav.login")}</span>
              </Link>
              <Link
                to="/register"
                className="inline-flex h-9 items-center rounded-lg bg-[#DC2626] px-4 text-sm font-semibold text-white hover:bg-[#991B1B]"
              >
                Get started
              </Link>
            </div>
          )}

          {/* Mobile menu button */}
          <button
            type="button"
            onClick={() => setMobileOpen((v) => !v)}
            aria-label="Toggle navigation menu"
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[#E5E5E5] bg-white text-[#171717] md:hidden"
          >
            {mobileOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
          </button>
        </div>
      </nav>

      {/* Mobile Navigation Drawer */}
      {mobileOpen && (
        <div className="animate-fade-in border-t border-[#E5E5E5] bg-white px-4 py-3 md:hidden">
          <div className="flex flex-col space-y-1">
            <NavLink to="/" end onClick={() => setMobileOpen(false)} className={navCls}>
              <HomeIcon className="h-4 w-4" />
              <span>{t("nav.home")}</span>
            </NavLink>
            <NavLink to="/guide" onClick={() => setMobileOpen(false)} className={navCls}>
              <BookOpen className="h-4 w-4" />
              <span>{t("nav.guide")}</span>
            </NavLink>
            {loggedIn ? (
              <>
                <NavLink to="/ideas" onClick={() => setMobileOpen(false)} className={navCls}>
                  <Lightbulb className="h-4 w-4" />
                  <span>{t("nav.ideas")}</span>
                </NavLink>
                <NavLink to="/compare" onClick={() => setMobileOpen(false)} className={navCls}>
                  <GitCompareArrows className="h-4 w-4" />
                  <span>{t("nav.compare")}</span>
                </NavLink>
              </>
            ) : (
              <div className="mt-2 flex gap-2 border-t border-[#E5E5E5] pt-3">
                <Link
                  to="/login"
                  onClick={() => setMobileOpen(false)}
                  className="flex-1 rounded-lg border border-[#E5E5E5] py-2 text-center text-sm font-medium text-[#171717]"
                >
                  {t("nav.login")}
                </Link>
                <Link
                  to="/register"
                  onClick={() => setMobileOpen(false)}
                  className="flex-1 rounded-lg bg-[#DC2626] py-2 text-center text-sm font-semibold text-white"
                >
                  Get started
                </Link>
              </div>
            )}
          </div>
        </div>
      )}
    </header>
  );
}

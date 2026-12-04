import { Link, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { clearSession, getRole, getToken } from "../lib/api";

const LANGS = [
  ["en", "EN"],
  ["hi", "हिन्दी"],
  ["mr", "मराठी"],
];

function Navbar() {
  const { t, i18n } = useTranslation();
  const nav = useNavigate();
  const loggedIn = Boolean(getToken());
  const isAdmin = getRole() === "admin";

  const switchLang = (code) => {
    i18n.changeLanguage(code);
    localStorage.setItem("lang", code);
  };

  const logout = () => {
    clearSession();
    nav("/login");
  };

  return (
    <nav className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E3E1D8] bg-white px-6 py-3">
      <Link to="/" className="text-xl font-bold text-[#2F6F5E]">
        {t("nav.brand")}
      </Link>

      <div className="flex flex-wrap items-center gap-4 text-sm">
        <Link to="/" className="hover:text-[#2F6F5E]">{t("nav.home")}</Link>
        <Link to="/guide" className="hover:text-[#2F6F5E]">{t("nav.guide")}</Link>
        {loggedIn && (
          <>
            <Link to="/ideas" className="hover:text-[#2F6F5E]">{t("nav.ideas")}</Link>
            <Link to="/compare" className="hover:text-[#2F6F5E]">{t("nav.compare")}</Link>
            <Link to="/settings" className="hover:text-[#2F6F5E]">{t("nav.settings")}</Link>
          </>
        )}
        {loggedIn && isAdmin && (
          <Link to="/admin" className="font-medium text-[#2F6F5E] hover:underline">{t("nav.admin")}</Link>
        )}

        <div className="flex items-center gap-1 rounded-full border border-[#E3E1D8] p-0.5 text-xs" aria-label="Language">
          {LANGS.map(([code, label]) => (
            <button
              key={code}
              type="button"
              onClick={() => switchLang(code)}
              className={`rounded-full px-2 py-0.5 ${
                i18n.language === code ? "bg-[#2F6F5E] text-white" : "text-[#5F625B]"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {loggedIn ? (
          <button type="button" onClick={logout} className="text-[#C0463A] hover:underline">
            {t("nav.logout")}
          </button>
        ) : (
          <Link to="/login" className="text-[#2F6F5E] font-medium hover:underline">{t("nav.login")}</Link>
        )}
      </div>
    </nav>
  );
}

export default Navbar;

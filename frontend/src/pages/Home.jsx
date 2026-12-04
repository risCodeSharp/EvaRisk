import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { api, getToken } from "../lib/api";

export default function Home() {
  const { t } = useTranslation();
  const [serverStatus, setServerStatus] = useState("Connecting...");
  const [error, setError] = useState("");
  const loggedIn = Boolean(getToken());

  useEffect(() => {
    api("/api/health")
      .then((data) => setServerStatus(data.status === "ok" ? "Connected" : "Offline"))
      .catch(() => {
        setServerStatus("Offline");
        setError("Cannot connect to backend");
      });
  }, []);

  return (
    <main className="mx-auto max-w-[1120px] p-6 space-y-6">
      <section className="rounded-xl border border-[#E3E1D8] bg-white p-6">
        <h1 className="text-3xl font-bold text-[#1B1D1A]">{t("home.title")}</h1>
        <p className="mt-2 max-w-2xl text-[#5F625B]">{t("home.subtitle")}</p>
        <p className="mt-2 text-xs text-[#5F625B]">{t("home.sampleNote")}</p>

        <div className="mt-5 flex flex-wrap items-center gap-3">
          <Link
            to={loggedIn ? "/ideas" : "/register"}
            className="rounded-lg bg-[#2F6F5E] px-5 py-2.5 font-medium text-white"
          >
            {t("home.getStarted")}
          </Link>
          {!loggedIn && (
            <Link
              to="/login"
              className="rounded-lg border border-[#CFCDC2] px-4 py-2.5 text-sm font-medium"
            >
              {t("nav.login")}
            </Link>
          )}
          <span className="text-xs text-[#5F625B]">API: {serverStatus}</span>
          {error && <span className="text-xs text-[#C0463A]">{error}</span>}
        </div>
      </section>

      <section className="rounded-xl border border-[#E3E1D8] bg-white p-6 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-semibold">Sample report: Weekly local vegetable box</h2>
          <span className="rounded-full bg-[#E4EBF4] px-2.5 py-0.5 text-xs">Demo preview</span>
        </div>
        <div className="grid gap-3 sm:grid-cols-4 text-sm">
          <div className="rounded-lg bg-[#F6F5F0] p-3">
            <p className="text-xs text-[#5F625B]">Estimated success rate</p>
            <p className="text-2xl font-semibold text-[#2F6F5E]">78%</p>
          </div>
          <div className="rounded-lg bg-[#F6F5F0] p-3">
            <p className="text-xs text-[#5F625B]">Cost to start</p>
            <p className="text-2xl font-semibold">₹1,30,000</p>
          </div>
          <div className="rounded-lg bg-[#F6F5F0] p-3">
            <p className="text-xs text-[#5F625B]">First profit</p>
            <p className="text-2xl font-semibold text-[#2F6F5E]">Month 6</p>
          </div>
          <div className="rounded-lg bg-[#F6F5F0] p-3">
            <p className="text-xs text-[#5F625B]">Payback</p>
            <p className="text-2xl font-semibold text-[#2F6F5E]">Month 12</p>
          </div>
        </div>
        <p className="rounded-lg bg-[#F7ECD9] p-2.5 text-xs text-[#1B1D1A]">{t("home.disclaimer")}</p>
      </section>
    </main>
  );
}

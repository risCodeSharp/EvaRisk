import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import {
  ArrowRight,
  Calculator,
  CalendarCheck,
  Clock,
  IndianRupee,
  Info,
  ShieldAlert,
  Sparkles,
  TrendingUp,
  Users,
} from "lucide-react";
import { api, getToken } from "../lib/api";

const PILLARS = [
  ["Rule-based core", "Scores, break-even, and timelines come from written formulas you can inspect — never an AI guess.", Calculator],
  ["Reality checks", "Unrealistic claims like selling below cost or 80% buy share trigger automatic warnings.", ShieldAlert],
  ["Real customer proof", "Share a 1-minute mobile test link with real people and feed their responses straight into your score.", Users],
];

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
    <main className="mx-auto max-w-[1120px] space-y-8 px-4 py-8 sm:px-6 sm:py-12">
      {/* Hero */}
      <section className="rounded-2xl border border-[#E5E5E5] bg-white p-6 shadow-[0_1px_3px_rgba(0,0,0,0.04)] sm:p-10">
        <div className="inline-flex items-center gap-2 rounded-full bg-[#FEE2E2] px-3 py-1 text-xs font-semibold text-[#991B1B]">
          <Sparkles className="h-3.5 w-3.5 text-[#DC2626]" />
          <span>8-step business idea validation</span>
          <span>&middot;</span>
          <span>Transparent formulas</span>
        </div>

        <h1 className="mt-4 max-w-3xl text-3xl font-extrabold tracking-tight text-[#171717] sm:text-4xl">
          {t("home.title")}
        </h1>
        <p className="mt-3 max-w-2xl text-base leading-relaxed text-[#525252]">
          {t("home.subtitle")}
        </p>
        <p className="mt-1.5 text-sm text-[#737373]">{t("home.sampleNote")}</p>

        <div className="mt-6 flex flex-wrap items-center gap-3">
          <Link
            to={loggedIn ? "/ideas" : "/register"}
            className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#DC2626] px-5 text-sm font-semibold text-white shadow-xs hover:bg-[#991B1B]"
          >
            <span>{t("home.getStarted")}</span>
            <ArrowRight className="h-4 w-4" />
          </Link>
          {!loggedIn && (
            <Link
              to="/login"
              className="inline-flex h-10 items-center rounded-lg border border-[#E5E5E5] bg-white px-4 text-sm font-medium text-[#171717] hover:bg-[#FAFAFA]"
            >
              {t("nav.login")}
            </Link>
          )}
          <Link
            to="/guide"
            className="inline-flex h-10 items-center gap-1.5 rounded-lg px-3.5 text-sm font-semibold text-[#DC2626] hover:bg-[#FEE2E2]/50"
          >
            <span>How it works</span>
            <ArrowRight className="h-4 w-4" />
          </Link>
          <span className="ml-auto flex items-center gap-2 text-xs font-medium text-[#737373]">
            <span className={`h-2 w-2 rounded-full ${serverStatus === "Connected" ? "bg-[#16A34A]" : "bg-[#D97706]"}`} />
            API: {serverStatus}
          </span>
          {error && <span className="text-xs font-medium text-[#DC2626]">{error}</span>}
        </div>
      </section>

      {/* Value Pillars */}
      <section className="grid gap-6 md:grid-cols-3">
        {PILLARS.map(([title, desc, Icon]) => (
          <div key={title} className="rounded-xl border border-[#E5E5E5] bg-white p-6 shadow-[0_1px_2px_rgba(0,0,0,0.03)]">
            <div className="mb-3 inline-flex h-10 w-10 items-center justify-center rounded-lg bg-[#FEE2E2] text-[#DC2626]">
              <Icon className="h-5 w-5" />
            </div>
            <h2 className="text-base font-semibold text-[#171717]">{title}</h2>
            <p className="mt-1.5 text-sm leading-relaxed text-[#737373]">{desc}</p>
          </div>
        ))}
      </section>

      {/* Sample Report Showcase */}
      <section className="space-y-5 rounded-2xl border border-[#E5E5E5] bg-white p-6 shadow-[0_1px_2px_rgba(0,0,0,0.03)] sm:p-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-[#737373]">Sample report</p>
            <h2 className="mt-0.5 text-lg font-bold text-[#171717]">Weekly local vegetable box</h2>
          </div>
          <span className="rounded-full border border-[#E5E5E5] bg-[#FAFAFA] px-3 py-1 text-xs font-semibold text-[#525252]">
            Demo preview
          </span>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-xl border border-[#E5E5E5] bg-[#FAFAFA] p-4">
            <div className="flex items-center justify-between text-xs font-medium text-[#737373]">
              <span>Estimated success rate</span>
              <TrendingUp className="h-4 w-4 text-[#DC2626]" />
            </div>
            <p className="mt-2 text-2xl font-bold text-[#DC2626]">78%</p>
            <p className="mt-1 text-xs text-[#737373]">High confidence</p>
          </div>
          <div className="rounded-xl border border-[#E5E5E5] bg-[#FAFAFA] p-4">
            <div className="flex items-center justify-between text-xs font-medium text-[#737373]">
              <span>Cost to start</span>
              <IndianRupee className="h-4 w-4 text-[#525252]" />
            </div>
            <p className="mt-2 text-2xl font-bold text-[#171717]">₹1,30,000</p>
            <p className="mt-1 text-xs text-[#737373]">Break-even: 400 units/mo</p>
          </div>
          <div className="rounded-xl border border-[#E5E5E5] bg-[#FAFAFA] p-4">
            <div className="flex items-center justify-between text-xs font-medium text-[#737373]">
              <span>First profit</span>
              <CalendarCheck className="h-4 w-4 text-[#16A34A]" />
            </div>
            <p className="mt-2 text-2xl font-bold text-[#16A34A]">Month 6</p>
            <p className="mt-1 text-xs text-[#737373]">At 80 new buyers/mo</p>
          </div>
          <div className="rounded-xl border border-[#E5E5E5] bg-[#FAFAFA] p-4">
            <div className="flex items-center justify-between text-xs font-medium text-[#737373]">
              <span>Payback</span>
              <Clock className="h-4 w-4 text-[#525252]" />
            </div>
            <p className="mt-2 text-2xl font-bold text-[#171717]">Month 12</p>
            <p className="mt-1 text-xs text-[#737373]">Money needed: ₹2,10,000</p>
          </div>
        </div>

        <p className="flex items-center gap-2.5 rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] px-4 py-3 text-xs text-[#525252]">
          <Info className="h-4 w-4 shrink-0 text-[#DC2626]" />
          <span>{t("home.disclaimer")}</span>
        </p>
      </section>
    </main>
  );
}

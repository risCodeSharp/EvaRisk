// Frontend mirror of backend/app/services/pricing.py (sections 5.6, 6.6, 20.1, 20.6).
import { formatInr } from "./format";
export { formatInr };

export const QUALITY_OPTIONS = [
  { key: "budget", label: "Budget", desc: "Lower cost and lower price", price: 200, cost: 130 },
  { key: "standard", label: "Standard", desc: "Balanced quality and margin", price: 250, cost: 150 },
  { key: "premium", label: "Premium", desc: "Higher quality, higher price", price: 320, cost: 200 },
];

export const DEMO_STARTUP_ITEMS = [
  { item: "Equipment", amount: 40000, source: "Owner" },
  { item: "Packaging", amount: 15000, source: "Owner" },
  { item: "Website", amount: 20000, source: "Owner" },
  { item: "First stock", amount: 25000, source: "Owner" },
  { item: "Marketing", amount: 30000, source: "Owner" },
];

export const MAX_MONTHS = 36;

export function calculatePricing(finalPrice, costPerUnit, fixedMonthlyCost, monthlyGrowth, startupTotal) {
  const price = Number(finalPrice) || 0;
  const cost = Number(costPerUnit) || 0;
  const fixed = Math.max(0, Number(fixedMonthlyCost) || 0);
  const growth = Math.max(0, Number(monthlyGrowth) || 0);
  const startup = Math.max(0, Number(startupTotal) || 0);

  const profitPerUnit = Math.round((price - cost) * 100) / 100;
  if (price <= 0 || profitPerUnit <= 0) {
    return {
      profitPerUnit,
      impossible: true,
      message: "Break-even is impossible when price is at or below cost per unit.",
      startupTotal: Math.round(startup * 100) / 100,
      breakEvenUnits: null,
      firstProfitMonth: null,
      paybackMonth: null,
      cashNeeded: null,
      timeline: [],
    };
  }

  const breakEvenUnits = fixed <= 0 ? 0 : Math.ceil(fixed / profitPerUnit);
  let firstProfitMonth = null;
  let lossesBeforeProfit = 0;
  let totalProfitFromFirst = 0;
  let paybackMonth = null;
  let cashNeeded = null;
  let cumulativeNet = -startup;
  const timeline = [];

  for (let month = 1; month <= MAX_MONTHS; month += 1) {
    const units = growth * month;
    const monthlyProfit = units * profitPerUnit - fixed;
    cumulativeNet += monthlyProfit;

    if (firstProfitMonth === null) {
      if (monthlyProfit > 0) {
        firstProfitMonth = month;
        cashNeeded = Math.round((startup + lossesBeforeProfit) * 100) / 100;
        totalProfitFromFirst = monthlyProfit;
        if (totalProfitFromFirst >= cashNeeded) paybackMonth = month;
      } else {
        lossesBeforeProfit += Math.abs(monthlyProfit);
      }
    } else {
      totalProfitFromFirst += monthlyProfit;
      if (paybackMonth === null && cashNeeded !== null && totalProfitFromFirst >= cashNeeded) {
        paybackMonth = month;
      }
    }

    timeline.push({
      month,
      units: Math.round(units * 100) / 100,
      monthlyProfit: Math.round(monthlyProfit * 100) / 100,
      cumulativeNet: Math.round(cumulativeNet * 100) / 100,
    });
  }

  if (firstProfitMonth === null) {
    cashNeeded = Math.round((startup + lossesBeforeProfit) * 100) / 100;
  }

  return {
    profitPerUnit,
    impossible: false,
    message: "",
    startupTotal: Math.round(startup * 100) / 100,
    breakEvenUnits,
    firstProfitMonth,
    paybackMonth,
    cashNeeded,
    timeline,
  };
}

export function calculateSensitivity(finalPrice, costPerUnit, fixedMonthlyCost, monthlyGrowth, startupTotal) {
  const fixed = Math.max(0, Number(fixedMonthlyCost) || 0);
  const growth = Math.max(0, Number(monthlyGrowth) || 0);
  const scenarios = [
    ["best", "Best case", "+25% growth, -10% fixed cost", growth * 1.25, fixed * 0.9],
    ["realistic", "Realistic (yours)", "Your current numbers", growth, fixed],
    ["slow_growth", "50% lower growth", "Customer growth halved", Math.max(0.1, growth * 0.5), fixed],
    ["higher_cost", "20% higher fixed cost", "Fixed monthly cost +20%", growth, fixed * 1.2],
    ["worst", "Worst case", "-50% growth & +20% fixed cost", Math.max(0.1, growth * 0.5), fixed * 1.2],
  ];
  return scenarios.map(([key, label, note, gVal, fVal]) => {
    const r = calculatePricing(finalPrice, costPerUnit, fVal, gVal, startupTotal);
    return {
      key,
      label,
      note,
      impossible: r.impossible,
      breakEvenUnits: r.breakEvenUnits,
      firstProfitMonth: r.firstProfitMonth,
      paybackMonth: r.paybackMonth,
      cashNeeded: r.cashNeeded,
    };
  });
}

function makeSeededNormal(seed = 42) {
  let state = seed >>> 0;
  const nextUniform = () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return Math.max(1e-7, state / 4294967296);
  };
  return (mean = 1, std = 0.2) => {
    const u1 = nextUniform();
    const u2 = nextUniform();
    const z = Math.sqrt(-2.0 * Math.log(u1)) * Math.cos(2.0 * Math.PI * u2);
    return mean + std * z;
  };
}

function percentile(sortedVals, pct) {
  if (!sortedVals.length) return 0;
  const pos = (sortedVals.length - 1) * (pct / 100);
  const lo = Math.floor(pos);
  const hi = Math.min(sortedVals.length - 1, lo + 1);
  const frac = pos - lo;
  return Math.round((sortedVals[lo] * (1 - frac) + sortedVals[hi] * frac) * 100) / 100;
}

export function runMonteCarloSimulation(
  finalPrice,
  costPerUnit,
  fixedMonthlyCost,
  monthlyGrowth,
  startupTotal,
  trials = 1000,
) {
  const price = Number(finalPrice) || 0;
  const cost = Number(costPerUnit) || 0;
  const fixed = Math.max(0, Number(fixedMonthlyCost) || 0);
  const growth = Math.max(0, Number(monthlyGrowth) || 0);
  const startup = Math.max(0, Number(startupTotal) || 0);

  if (price <= 0 || price - cost <= 0) {
    return {
      trials,
      impossible: true,
      breakEvenProb12m: 0,
      paybackProb24m: 0,
      paybackProb36m: 0,
      runwayRiskPct: 100,
      p10Cash24m: -startup,
      p50Cash24m: -startup,
      p90Cash24m: -startup,
      recommendedCashBuffer: startup,
      riskLabel: "Unit economics negative",
    };
  }

  const det = calculatePricing(price, cost, fixed, growth, startup);
  const plannedCash = !det.impossible && det.cashNeeded ? det.cashNeeded : startup;

  const gauss = makeSeededNormal(42);
  let be12m = 0;
  let pb24m = 0;
  let pb36m = 0;
  let overrun = 0;
  const cash24m = [];
  const drawdowns = [];
  const safeCap = Math.max(1, plannedCash * 1.25);

  for (let t = 0; t < trials; t += 1) {
    const demandMult = Math.max(0.35, Math.min(1.85, gauss(1.0, 0.25)));
    const costMult = Math.max(0.75, Math.min(1.35, gauss(1.0, 0.08)));
    const fixedMult = Math.max(0.80, Math.min(1.35, gauss(1.0, 0.08)));

    let cum = -startup;
    let minCash = cum;
    let hitBe12 = false;
    let hitPb24 = false;
    let hitPb36 = false;
    let m24Val = cum;

    for (let m = 1; m <= MAX_MONTHS; m += 1) {
      const noise = Math.max(0.55, Math.min(1.55, gauss(1.0, 0.14)));
      const units = Math.max(0, growth * m * demandMult * noise);
      const mp = units * (price - cost * costMult) - fixed * fixedMult;
      cum += mp;
      if (cum < minCash) minCash = cum;
      if (m <= 12 && mp > 0) hitBe12 = true;
      if (m <= 24 && cum >= 0) hitPb24 = true;
      if (cum >= 0) hitPb36 = true;
      if (m === 24) m24Val = cum;
    }

    if (hitBe12) be12m += 1;
    if (hitPb24) pb24m += 1;
    if (hitPb36) pb36m += 1;
    const dd = Math.max(0, -minCash);
    if (startup > 0 && dd > safeCap) overrun += 1;
    cash24m.push(m24Val);
    drawdowns.push(dd);
  }

  cash24m.sort((a, b) => a - b);
  drawdowns.sort((a, b) => a - b);

  const paybackProb24m = Math.round((pb24m * 1000) / trials) / 10;
  const breakEvenProb12m = Math.round((be12m * 1000) / trials) / 10;
  const runwayRiskPct = Math.round((overrun * 1000) / trials) / 10;
  const riskLabel =
    paybackProb24m >= 70 && runwayRiskPct <= 25
      ? "Low financial risk"
      : paybackProb24m >= 40
      ? "Moderate execution risk"
      : "High runway risk";

  return {
    trials,
    impossible: false,
    breakEvenProb12m,
    paybackProb24m,
    paybackProb36m: Math.round((pb36m * 1000) / trials) / 10,
    runwayRiskPct,
    p10Cash24m: percentile(cash24m, 10),
    p50Cash24m: percentile(cash24m, 50),
    p90Cash24m: percentile(cash24m, 90),
    recommendedCashBuffer: percentile(drawdowns, 90),
    riskLabel,
  };
}

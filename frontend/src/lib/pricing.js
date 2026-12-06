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

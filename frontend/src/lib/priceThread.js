export function unitLabelForModel(revenueModel, pricingModel) {
  const pm = (pricingModel || "").trim().toLowerCase();
  const rm = (revenueModel || "").trim().toLowerCase();
  if (pm === "tiers" || pm === "license") return "/ month";
  if (pm === "projects") return "/ project";
  if (pm === "services") return "/ session or retainer";
  if (pm === "rental") return "/ booking";
  if (pm === "commission") return "/ transaction";
  if (pm === "usage") return "/ usage unit";
  if (rm.includes("weekly")) return "/ week";
  if (rm.includes("monthly") || rm.includes("retainer") || rm.includes("membership") || rm === "subscription") {
    return "/ month";
  }
  if (rm.includes("hourly")) return "/ hour";
  if (rm.includes("session")) return "/ session";
  if (rm.includes("course")) return "/ course";
  if (rm.includes("transaction") || rm.includes("order")) return "/ order";
  if (rm.includes("job") || rm.includes("package")) return "/ job";
  return "/ unit";
}

export function qualityOptionsForBase(basePrice, baseCost) {
  const p = Number(basePrice);
  if (!Number.isFinite(p) || p <= 0) {
    return [
      { key: "budget", label: "Budget", desc: "Lower cost and lower price", price: 200, cost: 130 },
      { key: "standard", label: "Standard", desc: "Balanced quality and margin", price: 250, cost: 150 },
      { key: "premium", label: "Premium", desc: "Higher quality, higher price", price: 320, cost: 200 },
    ];
  }
  const c = Number(baseCost);
  const validCost = Number.isFinite(c) && c >= 0 && c < p ? c : Math.round(p * 0.45);
  return [
    {
      key: "budget",
      label: "Budget",
      desc: "Entry-level price (-20% from your rate)",
      price: Math.max(1, Math.round(p * 0.8)),
      cost: Math.max(0, Math.round(validCost * 0.85)),
    },
    {
      key: "standard",
      label: "Standard",
      desc: "Matches your baseline price & margin",
      price: Math.round(p),
      cost: Math.round(validCost),
    },
    {
      key: "premium",
      label: "Premium",
      desc: "Value-add positioning (+30% from your rate)",
      price: Math.max(1, Math.round(p * 1.3)),
      cost: Math.max(0, Math.round(validCost * 1.2)),
    },
  ];
}

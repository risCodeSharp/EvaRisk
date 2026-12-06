// Frontend mirror of backend/app/services/scoring.py so the score updates while you type.
// The backend is the source of truth. Keep both in step (requirements section 20.3).
export const RULES = {
  weights: { margin: 0.3, demand: 0.15, competition: 0.15, affordability: 0.2, proof: 0.2 },
  defaults: { margin: 40, demand: 40, competition: 40, affordability: 40, proof: 30 },
  competitionScores: { none: 55, few: 75, many: 45, giant: 25 },
  proofScores: { idea: 20, talked: 55, prototype: 80, paying: 95 },
  baseNeeded: 100000,
  perCustomer: 60,
  digitalBaseNeeded: 35000,
  digitalPerCustomer: 25,
  flagPenaltyEach: 8,
  flagPenaltyMax: 30,
  marketPriceSample: 180,
  bands: [20, 40, 60, 75, 90],
};

const DIGITAL_TYPES = new Set(["app or software", "education", "media", "saas"]);
const PHYSICAL_TYPES = new Set([
  "food and grocery",
  "retail and shops",
  "travel and tourism",
  "fashion and clothing",
  "health and wellness",
]);

const CATEGORY_MARKET_SAMPLES = {
  "food and grocery": 180,
  "services": 800,
  "retail and shops": 450,
  "education": 1200,
  "app or software": 799,
  "health and wellness": 600,
  "travel and tourism": 2500,
  "fashion and clothing": 1200,
};

export function defaultMarketPrice(businessType) {
  const bt = (businessType || "").trim().toLowerCase();
  return CATEGORY_MARKET_SAMPLES[bt] ?? RULES.marketPriceSample;
}

export function isLeanDigitalIdea(idea) {
  if (!idea) return false;
  const bt = (idea.business_type || "").trim().toLowerCase();
  const rc = (idea.reach || "").trim().toLowerCase();
  const rm = (idea.revenue_model || "").trim().toLowerCase();
  if (DIGITAL_TYPES.has(bt) || rm.includes("software") || rm.includes("free with ads")) return true;
  if (PHYSICAL_TYPES.has(bt)) return false;
  return rc.includes("online") || rm.includes("subscription");
}

export const BAND_NAMES = ["Impossible", "Unlikely", "Possible", "Promising", "Strong", "Max success"];
// Section 20.2: colours and widths of the six-band scale
export const BAND_COLORS = ["#DC2626", "#EA580C", "#D97706", "#65A30D", "#22C55E", "#16A34A"];
export const BAND_WIDTHS = [20, 20, 20, 15, 15, 10];

const has = (v) => v !== null && v !== undefined;
const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
const roundHalfUp = (x) => Math.floor(x + 0.5);
const round1 = (x) => Math.round(x * 10) / 10;

export const moneyNeeded = (customers, isLeanDigital = false) =>
  (isLeanDigital ? RULES.digitalBaseNeeded : RULES.baseNeeded) +
  (isLeanDigital ? RULES.digitalPerCustomer : RULES.perCustomer) * (customers || 0);

export function bandIndex(score) {
  return RULES.bands.filter((edge) => score >= edge).length;
}

export function scorePotential(inp, marketPrice = null) {
  const R = RULES;
  const margin =
    !has(inp.price) || !has(inp.cost) || inp.price <= 0
      ? R.defaults.margin
      : inp.price <= inp.cost
        ? 0
        : Math.min(100, ((inp.price - inp.cost) / inp.price) * 200);

  const demand = !has(inp.buyShare)
    ? R.defaults.demand
    : inp.buyShare <= 25
      ? 40 + 2 * inp.buyShare
      : 90 - 1.2 * (inp.buyShare - 25);

  const competition = R.competitionScores[inp.competition] ?? R.defaults.competition;

  let affordability = R.defaults.affordability;
  if (has(inp.budget) && has(inp.customers)) {
    const needed = moneyNeeded(inp.customers, Boolean(inp.isLeanDigital ?? inp.is_lean_digital));
    affordability = inp.budget >= needed ? 90 : Math.max(5, (90 * inp.budget) / needed);
  }

  const proof = R.proofScores[inp.proof] ?? R.defaults.proof;

  const dims = { margin, demand, competition, affordability, proof };
  const weighted = Object.keys(dims).reduce((sum, k) => sum + dims[k] * R.weights[k], 0);

  const market = marketPrice ?? R.marketPriceSample;
  const grossMargin =
    has(inp.price) && has(inp.cost) && inp.price > 0 ? (inp.price - inp.cost) / inp.price : null;
  const sustainableDiscount =
    grossMargin !== null && grossMargin >= 0.65 && inp.price >= market * 0.35;

  const flags = [];
  if (has(inp.price) && has(inp.cost) && inp.price <= inp.cost)
    flags.push({ code: "PRICE_BELOW_COST", message: "Price is at or below cost." });
  if (has(inp.price) && inp.price < market / 2 && !sustainableDiscount)
    flags.push({ code: "PRICE_FAR_BELOW_MARKET", message: "Price is under half the typical market price." });
  if (has(inp.buyShare) && inp.buyShare > 60)
    flags.push({ code: "BUY_SHARE_TOO_HIGH", message: "More than 60% expected to buy. First tests usually show 5% to 20%." });
  if (has(inp.budget) && has(inp.customers) && moneyNeeded(inp.customers, Boolean(inp.isLeanDigital ?? inp.is_lean_digital)) > 2 * inp.budget)
    flags.push({ code: "BUDGET_TOO_LOW", message: "Money needed is more than double the budget." });
  if (inp.competition === "none")
    flags.push({ code: "NO_COMPETITION", message: "No competitors often means no proven demand." });

  const penalty = Math.min(R.flagPenaltyMax, R.flagPenaltyEach * flags.length);
  const total = roundHalfUp(clamp(weighted - penalty, 0, 100));

  const names = {
    price: inp.price, "cost per unit": inp.cost, budget: inp.budget,
    "customers per month": inp.customers, "buy share": inp.buyShare,
    competition: inp.competition, proof: inp.proof,
  };
  const unfilled = Object.keys(names).filter((k) => !has(names[k]));
  const filled = 7 - unfilled.length;
  const confidence =
    flags.length >= 2 || filled < 4 ? "Low" : filled >= 6 && flags.length === 0 ? "High" : "Medium";

  return {
    total,
    band: BAND_NAMES[bandIndex(total)],
    bandIndex: bandIndex(total),
    confidence,
    penalty,
    flags,
    unfilled,
    dimensions: Object.keys(dims).map((k) => ({ name: k, value: round1(dims[k]), weight: R.weights[k] })),
  };
}
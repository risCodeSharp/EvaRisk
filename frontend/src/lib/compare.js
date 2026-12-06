// Frontend mirror of backend/app/services/compare.py (requirements section 20.3).
export const FRESHNESS_OPTIONS = [
  ["", "Not sure"],
  ["3", "Harvested today"],
  ["2", "Within 2 days"],
  ["1", "3 or more days"],
];

export const DELIVERY_OPTIONS = [
  ["", "Not sure"],
  ["3", "On demand"],
  ["2", "Fixed weekly slot"],
  ["1", "None"],
];

export const LOCAL_OPTIONS = [
  ["", "Not sure"],
  ["true", "Yes"],
  ["false", "No"],
];

const FRESH_LABEL = { 1: "3 or more days", 2: "Within 2 days", 3: "Harvested today" };
const DELIV_LABEL = { 1: "None", 2: "Fixed weekly slot", 3: "On demand" };
const EPS = 1e-9;

export const toNum = (v) => {
  if (v === "" || v === null || v === undefined) return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

export const toInt = (v) => {
  const n = toNum(v);
  return n === null ? null : Math.trunc(n);
};

export const toBool = (v) => (v === "true" || v === true ? true : v === "false" || v === false ? false : null);

export function isBlankCompetitor(c) {
  return (
    !(c.name || "").trim() &&
    !(c.website_url || "").trim() &&
    toNum(c.price) === null &&
    toInt(c.freshness_level) === null &&
    toInt(c.delivery_level) === null &&
    toBool(c.local_sourcing) === null
  );
}

const fmtPrice = (v) => (v === null ? "Not filled" : Number.isInteger(v) ? `₹${v}` : `₹${v.toFixed(2)}`);

function compareAvg(ownVal, compVals) {
  if (ownVal === null || compVals.length === 0) return "not_filled";
  const avg = compVals.reduce((s, x) => s + x, 0) / compVals.length;
  if (ownVal > avg + EPS) return "win";
  if (ownVal < avg - EPS) return "loss";
  return "equal";
}

export function medianPrice(prices) {
  const valid = prices.filter((p) => p !== null && p > 0).sort((a, b) => a - b);
  if (valid.length === 0) return null;
  const m = Math.floor(valid.length / 2);
  return valid.length % 2 ? Math.round(valid[m] * 100) / 100 : Math.round(((valid[m - 1] + valid[m]) / 2) * 100) / 100;
}

export const CATEGORY_CRITERIA = {
  "Food and grocery": {
    quality: { label: "Freshness / quality", level_3: "Harvested today", level_2: "Within 2 days", level_1: "3 or more days" },
    speed: { label: "Delivery", level_3: "On demand", level_2: "Fixed weekly slot", level_1: "None" },
    local: { label: "Local sourcing", yes_label: "Yes", no_label: "No" },
  },
  "App or software": {
    quality: { label: "Features & reliability", level_3: "Full automation & UX", level_2: "Core workflow covered", level_1: "Basic / manual" },
    speed: { label: "Setup & support speed", level_3: "Instant self-serve", level_2: "Guided (1–2 days)", level_1: "Slow / offline setup" },
    local: { label: "India / local workflow fit", yes_label: "Yes", no_label: "No" },
  },
  "Education": {
    quality: { label: "Learning & practice depth", level_3: "Live practice + feedback", level_2: "Interactive lessons", level_1: "Pre-recorded only" },
    speed: { label: "Session access", level_3: "Daily / on-demand", level_2: "Fixed batch schedule", level_1: "Waitlist / rigid" },
    local: { label: "Regional / local context", yes_label: "Yes", no_label: "No" },
  },
  "Services": {
    quality: { label: "Service quality & care", level_3: "Verified pro + checklist", level_2: "Standard service", level_1: "Basic / inconsistent" },
    speed: { label: "Response & visit speed", level_3: "Same-day / doorstep", level_2: "Scheduled slot", level_1: "Drop-off / slow" },
    local: { label: "Dedicated local team", yes_label: "Yes", no_label: "No" },
  },
  "Retail and shops": {
    quality: { label: "Product quality", level_3: "Premium / clean ingredients", level_2: "Standard quality", level_1: "Basic budget" },
    speed: { label: "Shipping & availability", level_3: "Same / next-day delivery", level_2: "3–5 day shipping", level_1: "Pickup only" },
    local: { label: "Local / Indian-made", yes_label: "Yes", no_label: "No" },
  },
  "Health and wellness": {
    quality: { label: "Coaching & program depth", level_3: "Personalized + certified", level_2: "Guided group plan", level_1: "Generic self-serve" },
    speed: { label: "Schedule flexibility", level_3: "Anytime / daily slots", level_2: "Fixed weekly slots", level_1: "Limited hours" },
    local: { label: "In-person / local support", yes_label: "Yes", no_label: "No" },
  },
  "Travel and tourism": {
    quality: { label: "Trip & guide experience", level_3: "Curated + local host", level_2: "Standard package", level_1: "Basic transport only" },
    speed: { label: "Booking & flexibility", level_3: "Instant / flexible dates", level_2: "Fixed weekend departures", level_1: "Manual / rigid" },
    local: { label: "Authentic local hosts", yes_label: "Yes", no_label: "No" },
  },
  "Fashion and clothing": {
    quality: { label: "Fabric & craft quality", level_3: "Custom fit / artisan craft", level_2: "Good ready-made", level_1: "Mass-market basic" },
    speed: { label: "Delivery / tailoring speed", level_3: "Fast dispatch / custom", level_2: "1-week turnaround", level_1: "Slow / pickup only" },
    local: { label: "Local artisans & sourcing", yes_label: "Yes", no_label: "No" },
  },
  "Other": {
    quality: { label: "Product / service quality", level_3: "High / standout quality", level_2: "Standard quality", level_1: "Basic" },
    speed: { label: "Delivery / access speed", level_3: "Fast / on demand", level_2: "Scheduled", level_1: "Slow / none" },
    local: { label: "Local fit & support", yes_label: "Yes", no_label: "No" },
  },
};

export function resolveCriteria(businessType, aiCriteria = null) {
  const base = CATEGORY_CRITERIA[businessType] || CATEGORY_CRITERIA["Food and grocery"];
  const q = aiCriteria?.quality || base.quality;
  const s = aiCriteria?.speed || base.speed;
  const l = aiCriteria?.local || base.local;
  return {
    qualityLabel: q.label,
    speedLabel: s.label,
    localLabel: l.label,
    freshnessOptions: [["", "Not sure"], ["3", q.level_3], ["2", q.level_2], ["1", q.level_1]],
    deliveryOptions: [["", "Not sure"], ["3", s.level_3], ["2", s.level_2], ["1", s.level_1]],
    localOptions: [["", "Not sure"], ["true", l.yes_label || "Yes"], ["false", l.no_label || "No"]],
    freshMap: { 1: q.level_1, 2: q.level_2, 3: q.level_3 },
    delivMap: { 1: s.level_1, 2: s.level_2, 3: s.level_3 },
    boolMap: { yes: l.yes_label || "Yes", no: l.no_label || "No" },
  };
}

export function compareCompetitors(competitors, offer, criteria = null) {
  const active = competitors.filter((c) => !isBlankCompetitor(c));
  const ignoredBlankRows = competitors.length - active.length;

  const compPrices = active.map((c) => toNum(c.price)).filter((x) => x !== null);
  const compFresh = active.map((c) => toInt(c.freshness_level)).filter((x) => x !== null);
  const compDeliv = active.map((c) => toInt(c.delivery_level)).filter((x) => x !== null);
  const compLocal = active
    .map((c) => toBool(c.local_sourcing))
    .filter((x) => x !== null)
    .map((b) => (b ? 1 : 0));

  const ownPrice = toNum(offer.price);
  const ownPriceMax = toNum(offer.price_max);
  const hasRange = ownPrice !== null && ownPriceMax !== null && ownPriceMax > ownPrice;
  const ownFresh = toInt(offer.freshness_level);
  const ownDeliv = toInt(offer.delivery_level);
  const ownLocalBool = toBool(offer.local_sourcing);
  const ownLocal = ownLocalBool === null ? null : ownLocalBool ? 1 : 0;

  let priceStatus = "not_filled";
  if (ownPrice !== null && compPrices.length > 0) {
    const minP = Math.min(...compPrices);
    const maxP = Math.max(...compPrices);
    if (hasRange) {
      priceStatus = ownPriceMax < minP ? "win" : ownPrice <= maxP ? "equal" : "loss";
    } else {
      priceStatus = ownPrice < minP ? "win" : ownPrice <= maxP ? "equal" : "loss";
    }
  }

  const ownPriceDisplay = hasRange ? `${fmtPrice(ownPrice)}–${fmtPrice(ownPriceMax)}` : fmtPrice(ownPrice);

  const priceRangeStr =
    compPrices.length === 0
      ? "Not filled"
      : Math.min(...compPrices) === Math.max(...compPrices)
        ? fmtPrice(Math.min(...compPrices))
        : `${fmtPrice(Math.min(...compPrices))}–${fmtPrice(Math.max(...compPrices))}`;

  const freshStatus = compareAvg(ownFresh, compFresh);
  const delivStatus = compareAvg(ownDeliv, compDeliv);
  const localStatus = compareAvg(ownLocal, compLocal);

  const avgStr = (arr) =>
    arr.length === 0 ? "Not filled" : `Avg ${(arr.reduce((s, x) => s + x, 0) / arr.length).toFixed(1)}/3`;

  const cCrit = criteria || resolveCriteria("Food and grocery");
  const points = [
    {
      key: "price",
      label: "Price",
      status: priceStatus,
      own_display: ownPriceDisplay,
      competitor_display: priceRangeStr,
    },
    {
      key: "freshness",
      label: cCrit.qualityLabel,
      status: freshStatus,
      own_display: cCrit.freshMap[ownFresh] || FRESH_LABEL[ownFresh] || "Not filled",
      competitor_display: avgStr(compFresh),
    },
    {
      key: "delivery",
      label: cCrit.speedLabel,
      status: delivStatus,
      own_display: cCrit.delivMap[ownDeliv] || DELIV_LABEL[ownDeliv] || "Not filled",
      competitor_display: avgStr(compDeliv),
    },
    {
      key: "local",
      label: cCrit.localLabel,
      status: localStatus,
      own_display: ownLocalBool === null ? "Not filled" : ownLocalBool ? cCrit.boolMap.yes : cCrit.boolMap.no,
      competitor_display:
        compLocal.length === 0
          ? "Not filled"
          : `${compLocal.reduce((s, x) => s + x, 0)} of ${compLocal.length} yes`,
    },
  ];

  const comparable = points.filter((p) => p.status !== "not_filled").length;
  const wins = points.filter((p) => p.status === "win").length;

  let verdict =
    comparable < 2
      ? "Not enough data"
      : wins >= 3
        ? "Strong edge"
        : wins === 2
          ? "Even match"
          : "Hard to compete";

  const flags = [];
  const repPrice = hasRange ? (ownPrice + ownPriceMax) / 2 : ownPrice;
  if (repPrice !== null && compPrices.length > 0 && repPrice < 0.7 * Math.min(...compPrices)) {
    flags.push({
      code: "PRICE_BELOW_CHEAPEST_30",
      message: "Price is more than 30% below the cheapest competitor.",
    });
  }
  if (wins === 4) {
    flags.push({
      code: "WINS_ALL_FOUR",
      message: "Idea wins on all four comparison points.",
    });
  }
  if (flags.length > 0) verdict = "Check your claims";

  return {
    points,
    wins,
    comparable,
    verdict,
    flags,
    ignored_blank_rows: ignoredBlankRows,
    typical_market_price: medianPrice(compPrices),
  };
}

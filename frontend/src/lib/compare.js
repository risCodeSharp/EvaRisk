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

export function compareCompetitors(competitors, offer) {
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
  const ownFresh = toInt(offer.freshness_level);
  const ownDeliv = toInt(offer.delivery_level);
  const ownLocalBool = toBool(offer.local_sourcing);
  const ownLocal = ownLocalBool === null ? null : ownLocalBool ? 1 : 0;

  let priceStatus = "not_filled";
  if (ownPrice !== null && compPrices.length > 0) {
    const minP = Math.min(...compPrices);
    const maxP = Math.max(...compPrices);
    priceStatus = ownPrice < minP ? "win" : ownPrice <= maxP ? "equal" : "loss";
  }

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

  const points = [
    {
      key: "price",
      label: "Price",
      status: priceStatus,
      own_display: fmtPrice(ownPrice),
      competitor_display: priceRangeStr,
    },
    {
      key: "freshness",
      label: "Freshness / quality",
      status: freshStatus,
      own_display: FRESH_LABEL[ownFresh] || "Not filled",
      competitor_display: avgStr(compFresh),
    },
    {
      key: "delivery",
      label: "Delivery",
      status: delivStatus,
      own_display: DELIV_LABEL[ownDeliv] || "Not filled",
      competitor_display: avgStr(compDeliv),
    },
    {
      key: "local",
      label: "Local sourcing",
      status: localStatus,
      own_display: ownLocalBool === null ? "Not filled" : ownLocalBool ? "Yes" : "No",
      competitor_display:
        compLocal.length === 0
          ? "Not filled"
          : `${compLocal.reduce((s, x) => s + x, 0)} of ${compLocal.length} local`,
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
  if (ownPrice !== null && compPrices.length > 0 && ownPrice < 0.7 * Math.min(...compPrices)) {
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

// Frontend mirror of backend/app/services/evidence.py (sections 6.3, 6.4, 6.7, 20.5).
export const EVIDENCE_RULES = {
  weights: { interviews: 0.2, survey: 0.3, waitlist: 0.3, price_test: 0.2 },
  passCredit: 1.0,
  failCredit: 0.4,
  flagPenalty: 12,
  minInterviews: 10,
  minInterviewYesPct: 0.7,
  minSurveyAnswers: 30,
  minSurveyPayPct: 0.4,
  priceTestMinPct: 30,
  priceTestMaxPct: 80,
  biasSurveyPct: 0.85,
};

export const TEST_LABELS = {
  interviews: "Interviews",
  survey: "Survey",
  waitlist: "Waitlist",
  price_test: "Price test",
};

const toIntOrNull = (v) => {
  if (v === "" || v === null || v === undefined) return null;
  const n = Number(v);
  return Number.isFinite(n) ? Math.trunc(n) : null;
};

const toNumOrNull = (v) => {
  if (v === "" || v === null || v === undefined) return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

const roundHalfUp = (x) => Math.floor(x + 0.5);
const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));

export function bandForEvidence(score) {
  if (score < 25) return "Weak proof";
  if (score < 50) return "Some proof";
  if (score < 75) return "Good proof";
  return "Strong proof";
}

export function evaluateEvidence(inp, oldProofScore = 30) {
  const R = EVIDENCE_RULES;
  const chosen = new Set(inp.selectedTypes || []);
  const flags = [];
  const flagCodes = new Set();
  const addFlag = (code, message) => {
    if (!flagCodes.has(code)) {
      flagCodes.add(code);
      flags.push({ code, message });
    }
  };

  const statuses = [];
  let weightedCredit = 0;
  let weightsUsed = 0;
  let usableCount = 0;

  if (chosen.has("interviews")) {
    const p = toIntOrNull(inp.interviewsPeople);
    const y = toIntOrNull(inp.interviewsYes);
    if (p !== null && y !== null && y > p) {
      addFlag("MORE_YES_THAN_PEOPLE", "More yes answers than people — interview result ignored.");
      statuses.push({ testType: "interviews", hasResults: false, passed: null, credit: 0, summary: "Ignored (yes exceeds people)" });
    } else if (p !== null && p > 0) {
      const yesVal = y || 0;
      const passed = p >= R.minInterviews && yesVal / p >= R.minInterviewYesPct;
      const credit = passed ? R.passCredit : R.failCredit;
      weightedCredit += credit * R.weights.interviews;
      weightsUsed += R.weights.interviews;
      usableCount += 1;
      if (p < R.minInterviews) addFlag("SMALL_SAMPLE", "Fewer than 10 interviews or fewer than 30 survey answers.");
      if (yesVal === p) addFlag("POSSIBLE_BIAS", "Everyone said yes, or over 85% would pay — check for bias.");
      statuses.push({ testType: "interviews", hasResults: true, passed, credit, summary: `${yesVal} of ${p} yes` });
    } else {
      statuses.push({ testType: "interviews", hasResults: false, passed: null, credit: 0, summary: "No results yet" });
    }
  }

  if (chosen.has("survey")) {
    const ans = toIntOrNull(inp.surveyAnswers);
    const pay = toIntOrNull(inp.surveyWouldPay);
    if (ans !== null && ans > 0) {
      const payVal = Math.min(ans, pay || 0);
      const passed = ans >= R.minSurveyAnswers && payVal / ans >= R.minSurveyPayPct;
      const credit = passed ? R.passCredit : R.failCredit;
      weightedCredit += credit * R.weights.survey;
      weightsUsed += R.weights.survey;
      usableCount += 1;
      if (ans < R.minSurveyAnswers) addFlag("SMALL_SAMPLE", "Fewer than 10 interviews or fewer than 30 survey answers.");
      if (payVal / ans > R.biasSurveyPct) addFlag("POSSIBLE_BIAS", "Everyone said yes, or over 85% would pay — check for bias.");
      statuses.push({ testType: "survey", hasResults: true, passed, credit, summary: `${payVal} of ${ans} would pay` });
    } else {
      statuses.push({ testType: "survey", hasResults: false, passed: null, credit: 0, summary: "No results yet" });
    }
  }

  if (chosen.has("waitlist")) {
    const sig = toIntOrNull(inp.waitlistSignups);
    const tgt = toIntOrNull(inp.waitlistTarget);
    if (sig !== null && tgt !== null && tgt > 0) {
      const passed = sig >= tgt;
      const credit = passed ? R.passCredit : R.failCredit;
      weightedCredit += credit * R.weights.waitlist;
      weightsUsed += R.weights.waitlist;
      usableCount += 1;
      statuses.push({ testType: "waitlist", hasResults: true, passed, credit, summary: `${sig} of ${tgt} signups` });
    } else {
      statuses.push({ testType: "waitlist", hasResults: false, passed: null, credit: 0, summary: "No results yet" });
    }
  }

  if (chosen.has("price_test")) {
    const pct = toNumOrNull(inp.priceTestAcceptedPercent);
    if (pct !== null) {
      const passed = pct >= R.priceTestMinPct && pct <= R.priceTestMaxPct;
      const credit = passed ? R.passCredit : R.failCredit;
      weightedCredit += credit * R.weights.price_test;
      weightsUsed += R.weights.price_test;
      usableCount += 1;
      if (pct > R.priceTestMaxPct) {
        addFlag("PRICE_TOO_LOW", "Over 80% accepted the tested price — your price may be too low.");
      }
      statuses.push({ testType: "price_test", hasResults: true, passed, credit, summary: `${pct}% accepted price` });
    } else {
      statuses.push({ testType: "price_test", hasResults: false, passed: null, credit: 0, summary: "No results yet" });
    }
  }

  const hasResults = weightsUsed > 0;
  const evidenceScore = hasResults
    ? roundHalfUp(clamp((weightedCredit / weightsUsed) * 100 - R.flagPenalty * flags.length, 0, 100))
    : 0;
  const unreliable = flags.length >= 2;
  const confidence =
    flags.length >= 2 || usableCount === 0 ? "Low" : usableCount >= 3 && flags.length === 0 ? "High" : "Medium";

  const newValidationScore = hasResults
    ? roundHalfUp(0.4 * oldProofScore + 0.6 * evidenceScore)
    : oldProofScore;

  return {
    hasResults,
    evidenceScore,
    band: bandForEvidence(evidenceScore),
    confidence,
    unreliable,
    oldValidationScore: oldProofScore,
    newValidationScore,
    validationChange: newValidationScore - oldProofScore,
    statuses,
    flags,
  };
}

// Frontend mirror of backend/app/services/standout.py (sections 19, 20.5).
export const STANDOUT_RULES = {
  pointsCap: 15,
  scoreFactor: 0.5,
  scoreCap: 95,
  uniquenessBase: 35,
  uniquenessPerPoint: 4,
  hardToCopyBonus: 2,
  defaultOneTimeBudget: 30000,
  defaultMonthlyBudget: 5000,
};

export const GOALS = ["All", "Quality", "Convenience", "Price", "Trust", "Growth"];

export function formatInr(amount) {
  const n = Math.round(Number(amount) || 0);
  return new Intl.NumberFormat("en-IN").format(n);
}

export function evaluateStandout(
  items,
  currentScore = 76,
  oneTimeBudget = STANDOUT_RULES.defaultOneTimeBudget,
  monthlyBudget = STANDOUT_RULES.defaultMonthlyBudget,
) {
  const R = STANDOUT_RULES;
  const libraryItems = items.filter((it) => !it.is_custom);

  const rawPoints = libraryItems.reduce(
    (sum, it) => sum + (!it.needs_proof || it.proven ? it.points : 0),
    0,
  );
  const pointsCounted = Math.min(R.pointsCap, rawPoints);

  const boost = Math.floor(pointsCounted * R.scoreFactor + 0.5);
  const newScore = Math.min(R.scoreCap, currentScore + boost);

  const countedHardToCopy = libraryItems.filter(
    (it) => it.hard_to_copy && (!it.needs_proof || it.proven),
  ).length;
  const uniqueness = Math.min(
    R.scoreCap,
    R.uniquenessBase + R.uniquenessPerPoint * pointsCounted + R.hardToCopyBonus * countedHardToCopy,
  );

  const oneTimeCost = items.reduce((s, it) => s + (Number(it.one_time_cost) || 0), 0);
  const monthlyCost = items.reduce((s, it) => s + (Number(it.monthly_cost) || 0), 0);

  const warnings = [];
  if (items.length === 0) {
    warnings.push({
      code: "NOTHING_PICKED",
      message: "Nothing picked yet. Add at least one way to stand out.",
    });
  }
  if (items.length > 4) {
    warnings.push({
      code: "TOO_MANY_IDEAS",
      message: "More than 4 ideas chosen. Pick your top three first so your plan stays focused.",
    });
  }
  if (oneTimeBudget !== null && oneTimeBudget !== "" && oneTimeCost > Number(oneTimeBudget)) {
    warnings.push({
      code: "OVER_ONE_TIME_BUDGET",
      message: `Over one-time budget by ₹${formatInr(oneTimeCost - Number(oneTimeBudget))}.`,
    });
  }
  if (monthlyBudget !== null && monthlyBudget !== "" && monthlyCost > Number(monthlyBudget)) {
    warnings.push({
      code: "OVER_MONTHLY_BUDGET",
      message: `Over monthly budget by ₹${formatInr(monthlyCost - Number(monthlyBudget))}.`,
    });
  }
  if (libraryItems.some((it) => it.needs_proof && !it.proven)) {
    warnings.push({
      code: "UNPROVEN_PROMISES",
      message: 'Some promises are not proven yet. Tick "I can prove this" or they add no points.',
    });
  }
  if (libraryItems.length > 0 && !libraryItems.some((it) => it.hard_to_copy)) {
    warnings.push({
      code: "NO_HARD_TO_COPY",
      message: "None of your chosen ideas is hard to copy.",
    });
  }

  return {
    pointsCounted,
    currentScore,
    newScore,
    uniqueness,
    oneTimeCost,
    monthlyCost,
    warnings,
  };
}

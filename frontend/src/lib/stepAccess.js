export const STEP_ROUTES = {
  1: "idea",
  2: "potential",
  3: "competitors",
  4: "standout",
  5: "pricing",
  6: "expenses",
  7: "tests",
  8: "summary",
};

export const STEP_TITLES = {
  1: "Your idea",
  2: "Potential",
  3: "Competitors",
  4: "Stand out",
  5: "Pricing & profit",
  6: "Expenses & team",
  7: "Tests",
  8: "Final summary",
};

export function isStep1Complete(idea) {
  if (!idea) return false;
  if (idea.status === "finished" || Number(idea.current_step || 1) >= 2) return true;
  const isOnlineOnly = (idea.reach || "").trim() === "Online anywhere";
  const hasIdea = String(idea.idea_text ?? "").trim().length >= 15;
  const hasWho = String(idea.who_for ?? "").trim().length >= 3;
  const hasProblem = String(idea.problem ?? "").trim().length >= 10;
  const hasRev = String(idea.revenue_model ?? "").trim().length >= 1;
  const hasCity = isOnlineOnly || String(idea.city ?? "").trim().length >= 2;
  return hasIdea && hasWho && hasProblem && hasRev && hasCity;
}

export function isStep6Done(ideaId) {
  try {
    return Boolean(sessionStorage.getItem(`evarisk_step6_done_${ideaId}`));
  } catch {
    return false;
  }
}

export function markStep6Done(ideaId) {
  try {
    sessionStorage.setItem(`evarisk_step6_done_${ideaId}`, "1");
  } catch {
    // ignore storage limits
  }
}

export function notifyStepProgress() {
  window.dispatchEvent(new Event("evarisk:step-updated"));
}

export function computeMaxUnlockedStep(idea, hasSavedExpenses = false) {
  if (!idea) return 1;
  if (idea.status === "finished" || Number(idea.current_step || 1) >= 7) return 8;
  const s = Number(idea.current_step || 1);
  if (s === 6) return 8;
  if (s === 5) return hasSavedExpenses || isStep6Done(idea.id) ? 7 : 6;
  if (s === 4) return 5;
  if (s === 3) return 4;
  if (s === 2) return 3;
  return isStep1Complete(idea) ? 2 : 1;
}

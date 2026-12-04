// Rule-based clarity hints for the idea text (requirements section 5.3).
// Checks: length, a word about money, how often customers buy, who the customers are.
const CHECKS = [
  {
    key: "length",
    test: (t) => t.trim().length >= 40,
    hint: "Write a little more. Two or three sentences work best.",
  },
  {
    key: "money",
    test: (t) => /(₹|\brs\.?\b|rupee|price|pay|charge|fee|subscription|sell|earn|cost|free|rent|commission)/.test(t),
    hint: "Say how you will earn money or what customers pay.",
  },
  {
    key: "often",
    test: (t) => /(daily|weekly|monthly|yearly|every|each|\bper\b|once|twice|week|month|\bday\b|year)/.test(t),
    hint: "Say how often customers buy, for example every week.",
  },
  {
    key: "who",
    test: (t) => /(customer|famil|student|people|women|\bmen\b|farmer|shop|owner|user|kids|child|parent|client|buyer|patient|tourist|travel|resident|\bfor\b)/.test(t),
    hint: "Say who your customers are.",
  },
];

export function clarity(text) {
  const t = (text || "").toLowerCase();
  const results = CHECKS.map((c) => ({ key: c.key, ok: c.test(t), hint: c.hint }));
  const met = results.filter((r) => r.ok).length;
  const level = met <= 1 ? "Vague" : met < 4 ? "Okay" : "Clear";
  return { level, met, total: CHECKS.length, missing: results.filter((r) => !r.ok) };
}
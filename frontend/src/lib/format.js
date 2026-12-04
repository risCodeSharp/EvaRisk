// Shared Indian currency and number formatting helper (requirements section 16).
export function formatInr(amount) {
  const n = Math.round(Number(amount) || 0);
  return new Intl.NumberFormat("en-IN").format(n);
}

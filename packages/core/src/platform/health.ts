// How healthy a shop is (docs/phase-B §5.7): one score from counts, never from what it sells.

/** What a new shop does to get going. The job that counts a shop's use writes the ones that are done. */
export const SETUP_STEPS = ["details", "product", "stock", "sale", "customer", "staff", "website"] as const;
export type SetupStep = (typeof SETUP_STEPS)[number];
export const SETUP_LABEL: Record<SetupStep, string> = {
  details: "Shop details saved", product: "First product added", stock: "Stock put in", sale: "First sale made", customer: "First customer added", staff: "A second person works here", website: "Website is live",
};

/** Days with a sale, a stock change or any other work, out of the last 14. */
export const ACTIVE_WINDOW_DAYS = 14;

/** A shop gets no score in its first week: nobody has had time to work in it, and it would look critical. */
export const HEALTH_FROM_DAYS = 7;
export const oldEnoughForHealth = (openedAt: string, now: Date): boolean => now.getTime() - new Date(openedAt).getTime() >= HEALTH_FROM_DAYS * 86_400_000;

export function healthScore(input: { activeDays14: number; sales7d: number; setupDone: number; setupTotal: number; paymentOk: boolean; openTickets: number }): number {
  const s =
    30 * Math.min(1, input.activeDays14 / ACTIVE_WINDOW_DAYS) +
    25 * Math.min(1, input.sales7d / 50) +
    15 * (input.setupTotal ? input.setupDone / input.setupTotal : 0) +
    15 * (input.paymentOk ? 1 : 0) +
    15 * (1 - Math.min(1, input.openTickets / 3));
  return Math.round(s);
}
export function healthBand(score: number): "healthy" | "at_risk" | "critical" {
  return score >= 70 ? "healthy" : score >= 40 ? "at_risk" : "critical";
}

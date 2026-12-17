// Monthly sales targets and commission, shared by the web app and the backend. Pure: no I/O.

export type TargetRule = { target: number; base: "sales" | "profit"; rate: number; aboveOnly: boolean; inPayroll: boolean };
/** What somebody sold in a month without VAT, less what came back in it, and the profit on it. */
export type Sold = { sales: number; profit: number };
export const NO_RULE: TargetRule = { target: 0, base: "sales", rate: 0, aboveOnly: false, inPayroll: true };

/** A month without its own row goes on with the last one before it. */
export function ruleFor<T extends { memberId: string; month: string }>(rows: T[], memberId: string, month: string): T | undefined {
  return rows.filter(r => r.memberId === memberId && r.month <= month).sort((a, b) => b.month.localeCompare(a.month))[0];
}

/**
 * Commission = rate × what was sold (or the profit on it). "Only above the target" pays for the share of the sales that
 * went over it: at a target of 1,00,000 and sales of 1,25,000 one fifth of the sales (or profit) counts. Never below zero.
 */
export function commissionOf(r: Pick<TargetRule, "target" | "base" | "rate" | "aboveOnly">, s: Sold): number {
  const of = r.base === "profit" ? s.profit : s.sales;
  if (r.rate <= 0 || of <= 0) return 0;
  const share = !r.aboveOnly ? 1 : s.sales > r.target && s.sales > 0 ? (s.sales - r.target) / s.sales : 0;
  return Math.max(0, Math.round((of * share * r.rate) / 100));
}
/** How far along, in whole %; null without a target. */
export const progressPct = (target: number, sales: number): number | null => (target > 0 ? Math.max(0, Math.round((sales / target) * 100)) : null);

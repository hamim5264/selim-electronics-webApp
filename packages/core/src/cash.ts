// The cash drawer and the Z-report (docs/phase-D §5.4), shared by the web app and the backend. Pure: no I/O.
export type Denoms = Record<string, number>;
export const DENOMINATIONS = [1000, 500, 200, 100, 50, 20, 10, 5, 2, 1];
/** Σ note value × count, in paisa. */
export const denomTotal = (d: Denoms | undefined | null) => Object.entries(d ?? {}).reduce((s, [v, n]) => s + Number(v) * 100 * (n || 0), 0);

export const CASH_REASONS = ["bank_deposit", "petty_expense", "owner_withdrawal", "change_float", "other"] as const;
export type CashMoveReason = (typeof CASH_REASONS)[number];
/** "Other" and "petty expense" say nothing on their own. */
export const cashNoteNeeded = (r: CashMoveReason) => r === "other" || r === "petty_expense";
/** A bigger difference than this (৳100) needs a reason at closing, until the shop sets its own. */
export const DEFAULT_VARIANCE_REASON_OVER = 10_000;

export type SessionSummary = {
  float: number; cashSales: number; cashRefunds: number; voidRefunds: number; collections: number; giftCardCash: number;
  cashIn: number; cashOut: number; expenses: number; supplierPayments: number; expected: number;
  salesCount: number; salesTotal: number; byTender: Record<string, number>; returnsCount: number; returnsTotal: number;
  discounts: number; vat: number; sd: number; voids: number; voidsCount: number;
};
type Money = { method: string; amount: number };
type SaleIn = { status: string; total: number; discountTotal: number; vatTotal: number; sdTotal: number; payments: Money[] };
export type SessionInput = {
  float: number;
  /** sales made in the session, also those voided since */ sales: SaleIn[];
  /** sales voided in this session, whenever they were made */ voided: SaleIn[];
  returns: { total: number; refunds: Money[] }[];
  moves: { kind: string; amount: number }[];
  /** khata cash collected minus given, gift cards sold for cash, expenses and suppliers paid from the drawer */
  collections?: number; giftCardCash?: number; expenses?: number; supplierPayments?: number;
};

const sum = <T>(xs: T[], f: (x: T) => number) => xs.reduce((s, x) => s + f(x), 0);
const cash = (ps: Money[]) => sum(ps.filter((p) => p.method === "cash"), (p) => p.amount);

/**
 * Expected cash = float + Σ cash sales − Σ cash refunds + khata cash collected + gift cards sold for cash
 *                 + Σ cash in − Σ cash out − Σ expenses paid from the drawer − Σ suppliers paid from the drawer.
 * Each figure comes from its source document, so nothing is counted twice.
 */
export function summarizeSession(i: SessionInput): SessionSummary {
  const { float, collections = 0, giftCardCash = 0, expenses = 0, supplierPayments = 0 } = i;
  const byTender: Record<string, number> = {};
  for (const s of i.sales) for (const p of s.payments) byTender[p.method] = (byTender[p.method] ?? 0) + p.amount;
  const cashSales = sum(i.sales, (s) => cash(s.payments));
  const voidRefunds = sum(i.voided, (s) => cash(s.payments));
  const cashRefunds = sum(i.returns, (r) => cash(r.refunds));
  const cashIn = sum(i.moves.filter((m) => m.kind === "cash_in"), (m) => m.amount);
  const cashOut = sum(i.moves.filter((m) => m.kind === "cash_out"), (m) => m.amount);
  const live = i.sales.filter((s) => s.status !== "void");
  return {
    float, cashSales, cashRefunds, voidRefunds, collections, giftCardCash, cashIn, cashOut, expenses, supplierPayments,
    expected: float + cashSales - cashRefunds - voidRefunds + collections + giftCardCash + cashIn - cashOut - expenses - supplierPayments,
    salesCount: live.length, salesTotal: sum(live, (s) => s.total), byTender, returnsCount: i.returns.length, returnsTotal: sum(i.returns, (r) => r.total),
    discounts: sum(live, (s) => s.discountTotal), vat: sum(live, (s) => s.vatTotal), sd: sum(live, (s) => s.sdTotal),
    voids: sum(i.voided, (s) => s.total), voidsCount: i.voided.length,
  };
}

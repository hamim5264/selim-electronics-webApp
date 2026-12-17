// VAT rules of Bangladesh as data, so a new Finance Act is a change in this one file. Each rule names its source.
// Checked on 16 Dec 2026 against the text of the VAT and SD Act 2012 on bdlaws.minlaw.gov.bd (act 1106). The shop's own
// VAT adviser still has the last word: see docs/phase-D §9.
import { pct, sumBy } from "./reports/kit.ts";

const LAKH = 100_000 * 100;
export const VAT_RULES = {
  /** s.15(3) */ standardRate: 15,
  /** Third Schedule, para 3: goods sold by a local trader; s.15(3) lets a shop choose 15% instead, with input credit */ tradeRate: 7.5,
  /** the same paragraph: medicine; diesel, kerosene, octane, petrol, furnace oil */ medicineRate: 3, fuelRate: 2,
  /** s.2(48): enlist for turnover tax above this in 12 months */ enlistAt: 30 * LAKH,
  /** s.2(57): register for VAT above this (Tk 50 lakh since 9 Jan 2025) */ registerAt: 50 * LAKH,
  /** s.63(1): until fixed amounts per area and trade are gazetted (those may not pass Tk 2 lakh) */ turnoverTaxPct: 4,
  /** rule 42(1), Mushak-6.10 */ bigInvoice: 2 * LAKH,
  /** s.46(1)(ka): a bigger supply is creditable only when all of it was paid through a bank or mobile banking */ bankRule: 1 * LAKH,
  /** s.46(1)(ga): the period of purchase and the next six */ creditPeriods: 6,
  /** s.64 (from 1 Oct 2026): within 15 days after the month; on a holiday, the next working day */ dueDay: 15,
} as const;
/** Rates a product can have. 0 = exempt. 10, 5 and 1.5 are schedule rates of some goods and services. */
export const VAT_RATES = [15, 10, 7.5, 5, 3, 2.4, 2, 1.5, 0];
export type VatStatus = "none" | "turnover" | "vat";

/** The day the return of the month that ends at `to` is due. */
export function returnDue(to: Date): string {
  const last = new Date(to.getTime() - 1 + 6 * 3_600_000);
  return new Date(Date.UTC(last.getUTCFullYear(), last.getUTCMonth() + 1, VAT_RULES.dueDay)).toISOString().slice(0, 10);
}

// ── input credit of one purchase ─────────────────────────────────────────────────
export type PurchaseVat = {
  /** what the supplier billed for the goods, VAT included */ gross: number;
  /** the part of it for goods this shop sells at 15% */ standardGross: number;
  /** from the supplier's Mushak-6.3; null: none recorded */ invoice: { vat: number; paidByBank: boolean } | null;
  supplierBin: string | null;
};
export type NoCredit = "no_bin" | "no_invoice" | "not_bank" | "reduced_rate";
export const NO_CREDIT: Record<NoCredit, [string, string]> = {
  no_bin: ["Supplier has no BIN", "সরবরাহকারীর বিআইএন নেই"],
  no_invoice: ["No Mushak-6.3 recorded", "মূসক-৬.৩ লেখা হয়নি"],
  not_bank: ["Over ৳1 lakh, not paid through a bank", "১ লাখের বেশি, ব্যাংকে পরিশোধ নয়"],
  reduced_rate: ["Goods sold below 15%", "১৫%-এর কম হারে বিক্রির পণ্য"],
};
/** What may be deducted from the VAT on sales (s.46). VAT on goods sold below 15% never may. */
export function inputCredit(p: PurchaseVat): { value: number; vat: number; credit: number; reason: NoCredit | null } {
  const vat = p.invoice?.vat ?? 0, value = p.gross - vat;
  const none = (reason: NoCredit) => ({ value, vat, credit: 0, reason });
  if (!p.supplierBin) return none("no_bin");
  if (!p.invoice) return none("no_invoice");
  if (p.gross > VAT_RULES.bankRule && !p.invoice.paidByBank) return none("not_bank");
  const credit = p.gross ? Math.round((vat * p.standardGross) / p.gross) : 0;
  return { value, vat, credit, reason: credit < vat ? "reduced_rate" : null };
}

/** The same for a goods receipt: its lines with the rate each product is sold at. */
export function purchaseVat(lines: { gross: number; rate: number }[], invoice: PurchaseVat["invoice"], supplierBin: string | null) {
  return inputCredit({ gross: sumBy(lines, (l) => l.gross), standardGross: sumBy(lines.filter((l) => l.rate >= VAT_RULES.standardRate), (l) => l.gross), invoice, supplierBin });
}

// ── turnover monitor ─────────────────────────────────────────────────────────────
export type Turnover = {
  months: { month: string; sales: number; before: number; total: number }[]; total: number; next: number | null; crossed: number[]; near: boolean; pctOfNext: number;
};
/** The 12 months that end with this one, oldest first: "YYYY-MM". */
export function turnoverMonths(now: Date): string[] {
  const l = new Date(now.getTime() + 6 * 3_600_000);
  return Array.from({ length: 12 }, (_, i) => new Date(Date.UTC(l.getUTCFullYear(), l.getUTCMonth() - 11 + i, 15)).toISOString().slice(0, 7));
}
/** Sales less returns per month, plus what the shop sold before it used DevEngine. */
export function turnoverOf(now: Date, sales: Record<string, number>, before: Record<string, number>): Turnover {
  const months = turnoverMonths(now).map((month) => ({ month, sales: sales[month] ?? 0, before: before[month] ?? 0, total: (sales[month] ?? 0) + (before[month] ?? 0) }));
  const total = sumBy(months, (m) => m.total), marks = [VAT_RULES.enlistAt, VAT_RULES.registerAt];
  const next = marks.find((t) => total < t) ?? null;
  return { months, total, next, crossed: marks.filter((t) => total >= t), near: next !== null && total >= next * 0.9, pctOfNext: next ? pct(total, next) : 100 };
}
export type TurnoverAlert = { level: "near" | "over"; total: number; threshold: number };
/** What Home warns about. A shop that is registered for VAT has nothing more to cross. */
export function alertOf(t: Turnover, status: VatStatus): TurnoverAlert | null {
  if (status === "vat") return null;
  const over = t.crossed.at(-1);
  if (over && (status === "none" || over === VAT_RULES.registerAt)) return { level: "over", total: t.total, threshold: over };
  return t.near && t.next ? { level: "near", total: t.total, threshold: t.next } : null;
}

/** Extra VAT inside an extra VAT-inclusive amount on a sale, at the sale's own average rate. */
export const debitVat = (amount: number, sale: { total: number; vatTotal: number }) => (sale.total ? Math.round((amount * sale.vatTotal) / sale.total) : 0);

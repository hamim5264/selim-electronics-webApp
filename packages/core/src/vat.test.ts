import { describe, expect, it } from "vitest";
import { bookFact, shareOut, type BookLine, type BookMove } from "./reports/book.ts";
import type { Facts } from "./reports/facts.ts";
import { hide, type ReportOut } from "./reports/kit.ts";
import { monthlyReturn, tradeBook, vatSummary } from "./reports/vat.ts";
import { VAT_RULES, alertOf, debitVat, inputCredit, returnDue, turnoverMonths, turnoverOf } from "./vat.ts";

const LAKH = 10_000_000; // paisa
const bill = (o: Partial<Parameters<typeof inputCredit>[0]> = {}) => inputCredit({ gross: 115_000, standardGross: 115_000, invoice: { vat: 15_000, paidByBank: false }, supplierBin: "000111222-0101", ...o });

describe("input credit (VAT Act s.46)", () => {
  it("gives the whole VAT on goods sold at 15%", () => expect(bill()).toEqual({ value: 100_000, vat: 15_000, credit: 15_000, reason: null }));
  it("gives nothing without a BIN or a Mushak-6.3", () => {
    expect(bill({ supplierBin: null })).toMatchObject({ credit: 0, reason: "no_bin" });
    expect(bill({ invoice: null })).toEqual({ value: 115_000, vat: 0, credit: 0, reason: "no_invoice" });
  });
  it("needs a bank payment only above ৳1 lakh", () => {
    const big = (gross: number, paidByBank: boolean) => bill({ gross, standardGross: gross, invoice: { vat: 100, paidByBank } });
    expect(big(LAKH, false).credit).toBe(100);
    expect(big(LAKH + 1, false)).toMatchObject({ credit: 0, reason: "not_bank" });
    expect(big(LAKH + 1, true).credit).toBe(100);
  });
  it("leaves out the part for goods sold below 15%", () => expect(bill({ standardGross: 46_000 })).toMatchObject({ credit: 6000, reason: "reduced_rate" }));
});

describe("turnover limits", () => {
  const now = new Date("2026-12-16T06:00:00Z");
  const at = (total: number) => turnoverOf(now, { "2026-12": total }, {});
  it("counts the 12 months that end with this one, with the sales from before", () => {
    expect(turnoverMonths(now)).toHaveLength(12);
    expect(turnoverMonths(now)[0]).toBe("2026-01");
    expect(turnoverOf(now, { "2026-12": 5, "2025-12": 900 }, { "2026-01": 7 }).total).toBe(12);
  });
  it("warns at 90% and when a limit is passed, by what the shop is registered for", () => {
    expect(alertOf(at(26 * LAKH), "none")).toBeNull();
    expect(alertOf(at(27 * LAKH), "none")).toMatchObject({ level: "near", threshold: VAT_RULES.enlistAt });
    expect(alertOf(at(30 * LAKH), "none")).toMatchObject({ level: "over", threshold: VAT_RULES.enlistAt });
    expect(alertOf(at(31 * LAKH), "turnover")).toBeNull();
    expect(alertOf(at(50 * LAKH), "turnover")).toMatchObject({ level: "over", threshold: VAT_RULES.registerAt });
    expect(alertOf(at(90 * LAKH), "vat")).toBeNull();
  });
});

describe("the monthly return", () => {
  const facts = (o: Partial<Facts["vat-9.1"]> = {}): Facts["vat-9.1"] => ({
    status: "vat", sales: [{ rate: 15, value: 100_000, sd: 0, vat: 15_000 }, { rate: 7.5, value: 40_000, sd: 0, vat: 3000 }, { rate: 0, value: 9000, sd: 0, vat: 0 }],
    credit: { value: 10_000, sd: 0, vat: 1500 }, debit: { value: 2000, vat: 300 }, purchases: [bill({ standardGross: 46_000 })], ...o,
  });
  const to = new Date("2026-11-30T18:00:00Z"); // 1 December in Dhaka
  it("is due on the 15th of the next month", () => {
    expect(returnDue(to)).toBe("2026-12-15");
    expect(returnDue(new Date("2026-12-31T18:00:00Z"))).toBe("2027-01-15");
  });
  it("is sales VAT − credit + debit notes − credit notes", () => expect(vatSummary(facts(), to)).toMatchObject({ output: 18_000, creditable: 6000, input: 15_000, net: 10_800, turnoverTax: 5640 }));
  it("puts every sale and purchase on one note of the form", () => {
    const rows = monthlyReturn(facts(), to).rows, note = (n: number) => rows.find((r) => r[0] === n)!.slice(3, 5);
    expect([note(3), note(4), note(8), note(9)]).toEqual([[9000, 0], [100_000, 15_000], [40_000, 3000], [149_000, 18_000]]);
    expect([note(14), note(22), note(24), note(36)]).toEqual([[40_000, 6000], [60_000, 9000], [null, 6000], [null, 10_800]]);
  });
  it("has no credit for a shop on turnover tax", () => expect(monthlyReturn(facts({ status: "turnover" }), to).kpis.map((k) => k.value)).toEqual([141_000, 5640]));
});

describe("the purchase and sales book", () => {
  const line = (o: Partial<BookLine>): BookLine => ({ kind: "sale", ref: "s1", productId: "p", product: "Fan", at: "2026-12-02", qty: 2, value: 300, sd: 0, vat: 45, cost: 200, kept: true, party: { name: "", address: "", id: "" }, doc: "INV-1", docAt: "2026-12-02", remark: "", ...o });
  const move = (o: Partial<BookMove>): BookMove => ({ ref: "s1", productId: "p", product: "Fan", at: "2026-12-02", reason: "sale", doc: "INV-1", qty: -2, value: -200, ...o });
  it("accounts for every unit: opening + lines = closing", () => {
    const f = bookFact({ p: { qty: 5, value: 500 } }, [line({}), line({ kind: "purchase", ref: "g1", at: "2026-12-01", qty: 10, value: 1000, vat: 150, cost: 1000, doc: "6.3-1" })],
      [move({}), move({ ref: "g1", reason: "grn", at: "2026-12-01", qty: 10, value: 1000 }), move({ ref: "a1", reason: "damaged", at: "2026-12-03", qty: -1, value: -100, doc: "ADJ-1" })]);
    const out = tradeBook(f), closing = out.rows.map((r) => r.at(-3));
    expect(out.rows).toHaveLength(3);
    expect(closing).toEqual([15, 13, 12]);
    expect(out.rows[2].at(-1)).toContain("damaged");
    out.rows.forEach((r) => expect(r).toHaveLength(out.cols.length));
  });
  it("shares an amount over lines to the last paisa", () => {
    expect(shareOut(100, [1, 1, 1])).toEqual([33, 33, 34]);
    expect(shareOut(0, [])).toEqual([]);
  });
});

it("leaves out what a person may not see, column by column", () => {
  const out: ReportOut = { kpis: [{ en: "Sales", bn: "", value: 1, kind: "money" }, { en: "Profit", bn: "", value: 2, kind: "money", need: "profit" }], cols: [{ en: "A", bn: "" }, { en: "Cost", bn: "", need: "cost" }, { en: "B", bn: "" }], rows: [["a", 5, "b"]], totals: [null, 5, 1] };
  expect(hide(out, () => true)).toBe(out);
  expect(hide(out, () => false)).toMatchObject({ kpis: [{ en: "Sales" }], rows: [["a", "b"]], totals: [null, 1] });
});

it("finds the VAT inside an extra amount at the sale's own rate", () => {
  expect(debitVat(21_000, { total: 105_000, vatTotal: 5000 })).toBe(1000);
  expect(debitVat(500, { total: 0, vatTotal: 0 })).toBe(0);
});

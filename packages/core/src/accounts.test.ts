// Accounts, quotations and challans, targets, reorder: the rules both sides share.
import { describe, expect, it } from "vitest";
import { balanceOverview, incomeLabel, loanLeft, signOf } from "./accounts.ts";
import { challanLeft, notAsQuoted, priceQuote, quoteCanMove, quoteStatus } from "./quotes.ts";
import { reorderLine } from "./reorder.ts";
import { commissionOf, progressPct, ruleFor } from "./targets.ts";

describe("accounts", () => {
  it("a loan taken comes in and goes back out; one given is the other way round", () => {
    expect([signOf("loan", "taken"), signOf("loan_back", "taken"), signOf("loan", "given"), signOf("loan_back", "given"), signOf("income"), signOf("drawing")]).toEqual([1, -1, -1, 1, 1, -1]);
    expect(loanLeft("taken", 5000 - 2000)).toBe(3000);
    expect(loanLeft("given", -5000 + 2000)).toBe(3000);
  });
  it("what the shop has less what it owes", () => {
    const o = balanceOverview({ accounts: 100, stock: 500, dues: 50, supplierAdvance: 0, loansGiven: 10, suppliers: 200, loansTaken: 60, customerAdvance: 5, cards: 5 });
    expect([o.haveTotal, o.oweTotal, o.net]).toEqual([660, 270, 390]);
  });
  it("own words for income stay as typed", () => expect([incomeLabel("rent"), incomeLabel("rent", true), incomeLabel("Photocopy")]).toEqual(["Rent received", "ভাড়া পাওয়া", "Photocopy"]));
});

describe("quotations", () => {
  const none = { kind: "fixed" as const, value: 0 };
  it("expires by itself, but not once it is decided", () => {
    const at = (status: string) => quoteStatus({ status, validUntil: "2026-12-10" }, "2026-12-11");
    expect([at("draft"), at("accepted"), at("refused"), at("converted")]).toEqual(["expired", "expired", "refused", "converted"]);
    expect(quoteStatus({ status: "sent", validUntil: "2026-12-11" }, "2026-12-11")).toBe("sent");
    expect([quoteCanMove("expired", "accepted"), quoteCanMove("converted", "refused"), quoteCanMove("refused", "accepted")]).toEqual([false, false, true]);
  });
  it("adds up like a sale", () => {
    const c = priceQuote([{ qty: 2, unitPrice: 10_000, discount: { kind: "pct", value: 10 }, vatRate: 5, sdRate: 0, inclusive: true }, { qty: 1, unitPrice: 5_000, discount: none, vatRate: 10, sdRate: 0, inclusive: false }], { kind: "fixed", value: 1_000 }, 1);
    expect([c.subtotal, c.discountTotal, c.total % 100, c.total]).toEqual([25_000, 3_000, 0, 22_500]);
  });
  it("only the same lines get the quoted price", () => {
    const l = { productId: "a", qty: 2, unitPrice: 100, discount: none }, q = { lines: [l], cartDiscount: none };
    expect(notAsQuoted(q, { lines: [{ ...l, discount: { kind: "pct", value: 0 } }], cartDiscount: none })).toBeNull();
    expect(notAsQuoted(q, { lines: [{ ...l, qty: 3 }], cartDiscount: none })).toBe(0);
    expect(notAsQuoted(q, { lines: [{ ...l, unitPrice: 90 }], cartDiscount: none })).toBe(0);
    expect(notAsQuoted(q, { lines: [l, l], cartDiscount: none })).toBe(-1);
    expect(notAsQuoted(q, { lines: [l], cartDiscount: { kind: "fixed", value: 5 } })).toBe(-1);
  });
  it("a challan takes only what is left", () => {
    const left = challanLeft([{ pos: 0, qty: 10, returned: 1 }, { pos: 1, qty: 1.5 }], [{ pos: 0, qty: 4 }, { pos: 0, qty: 2.5 }]);
    expect([left.get(0), left.get(1)]).toEqual([2.5, 1.5]);
  });
});

describe("targets", () => {
  const sold = { sales: 12_500_000, profit: 2_500_000 };
  it("percent of sales or profit, all of it or only above the target", () => {
    expect(commissionOf({ target: 10_000_000, base: "sales", rate: 2, aboveOnly: false }, sold)).toBe(250_000);
    expect(commissionOf({ target: 10_000_000, base: "sales", rate: 2, aboveOnly: true }, sold)).toBe(50_000);
    expect(commissionOf({ target: 10_000_000, base: "profit", rate: 10, aboveOnly: true }, sold)).toBe(50_000);
    expect(commissionOf({ target: 20_000_000, base: "sales", rate: 2, aboveOnly: true }, sold)).toBe(0);
    expect(commissionOf({ target: 0, base: "sales", rate: 2, aboveOnly: false }, { sales: -500, profit: -500 })).toBe(0);
  });
  it("a month goes on with the last rule before it", () => {
    const rows = [{ memberId: "a", month: "2026-10", n: 1 }, { memberId: "a", month: "2026-12", n: 2 }, { memberId: "b", month: "2026-11", n: 3 }];
    expect([ruleFor(rows, "a", "2026-09")?.n, ruleFor(rows, "a", "2026-11")?.n, ruleFor(rows, "a", "2027-01")?.n]).toEqual([undefined, 1, 2]);
    expect([progressPct(0, 5), progressPct(200, 50)]).toEqual([null, 25]);
  });
});

describe("reorder", () => {
  const base = { onHand: 10, reserved: 0, onOrder: 0, reorderLevel: null, decimals: 0, days: 30 };
  it("sales per day, days left and what to buy", () => {
    const r = reorderLine({ ...base, moves: [{ n: 0, net: -30, into: 0, sold: 30 }, { n: 20, net: -30, into: 0, sold: 30 }] }, 30);
    expect(r).toMatchObject({ sold: 60, daysOut: 0, perDay: 2, daysLeft: 5, suggested: 50 });
  });
  it("days without stock don't make a product look slow", () => {
    // sold out on day 9, filled up again on day 20
    const r = reorderLine({ ...base, moves: [{ n: 9, net: -20, into: 0, sold: 20 }, { n: 20, net: 10, into: 10, sold: 0 }] }, 10);
    expect(r).toMatchObject({ daysOut: 10, perDay: 1, daysLeft: 10, suggested: 0 });
  });
  it("what is on order counts, what is promised to online orders doesn't", () => {
    const moves = [{ n: 5, net: -30, into: 0, sold: 30 }];
    expect(reorderLine({ ...base, onOrder: 15, reserved: 4, moves }, 30)).toMatchObject({ daysLeft: 6, suggested: 9 });
    expect(reorderLine({ ...base, reorderLevel: 25, moves: [] }, 30)).toMatchObject({ perDay: 0, daysLeft: null, suggested: 15 });
    expect(reorderLine({ ...base, onHand: 0.2, decimals: 2, moves: [{ n: 1, net: -1, into: 0, sold: 1 }] }, 30).suggested).toBe(0.8);
  });
});

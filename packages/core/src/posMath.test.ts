// docs/phase-C §8: posMath covers VAT-inclusive and exclusive prices, cart discount spread, rounding and SD.
import { describe, expect, it } from "vitest";
import { computeCart, landedPerUnit, parseScaleBarcode, quickCash, settle, spreadLargestRemainder, taxLine, weightedAvgCost } from "./posMath.ts";

describe("posMath", () => {
  it("VAT-inclusive: backs VAT out of the price", () => {
    // ৳105 incl. 5% VAT → ৳100 + ৳5
    expect(taxLine(10500, 5, 0, true)).toEqual({ base: 10000, sd: 0, vat: 500, total: 10500 });
    const r = computeCart([{ unitPrice: 10500, qty: 2, vatRate: 5, priceIncludesVat: true }]);
    expect(r.total).toBe(21000);
    expect(r.vatTotal).toBe(1000);
  });

  it("VAT-exclusive: adds VAT on top", () => {
    const r = computeCart([{ unitPrice: 10000, qty: 3, vatRate: 15, priceIncludesVat: false }]);
    expect(r.vatTotal).toBe(4500);
    expect(r.total).toBe(34500);
  });

  it("SD is applied before VAT (vat base = net + sd)", () => {
    // exclusive: 1000 net, SD 10% = 100, VAT 15% of 1100 = 165
    expect(taxLine(100000, 15, 10, false)).toEqual({ base: 100000, sd: 10000, vat: 16500, total: 126500 });
    // inclusive: the same total splits back into the same parts
    expect(taxLine(126500, 15, 10, true)).toEqual({ base: 100000, sd: 10000, vat: 16500, total: 126500 });
  });

  it("line discounts (fixed and %) are capped at the line value", () => {
    const r = computeCart([
      { unitPrice: 15000, qty: 2, discount: { kind: "pct", value: 10 }, vatRate: 0, priceIncludesVat: true },
      { unitPrice: 5000, qty: 1, discount: { kind: "fixed", value: 99999 }, vatRate: 0, priceIncludesVat: true },
    ]);
    expect(r.lines[0].lineDiscount).toBe(3000);
    expect(r.lines[1].lineDiscount).toBe(5000);
    expect(r.total).toBe(27000);
  });

  it("cart discount is spread pro rata with largest remainder, before VAT", () => {
    expect(spreadLargestRemainder(100, [1, 1, 1])).toEqual([34, 33, 33]);
    expect(spreadLargestRemainder(7, [50, 30, 20]).reduce((s, x) => s + x, 0)).toBe(7);
    const r = computeCart(
      [
        { unitPrice: 20000, qty: 1, vatRate: 5, priceIncludesVat: false },
        { unitPrice: 10000, qty: 1, vatRate: 0, priceIncludesVat: false },
      ],
      { kind: "fixed", value: 3000 },
    );
    expect(r.lines.map(l => l.cartDiscount)).toEqual([2000, 1000]);
    expect(r.lines[0].vat).toBe(900); // 5% of (200 - 20)
    expect(r.total).toBe(18000 + 900 + 9000);
    expect(r.discountTotal).toBe(3000);
  });

  it("rounds the total to the nearest taka when asked and stores the difference", () => {
    const r = computeCart([{ unitPrice: 12345, qty: 1, vatRate: 0, priceIncludesVat: true }], undefined, { rounding: true });
    expect(r.total).toBe(12300);
    expect(r.rounding).toBe(-45);
    const up = computeCart([{ unitPrice: 12350, qty: 1, vatRate: 0, priceIncludesVat: true }], undefined, { rounding: true });
    expect(up.total).toBe(12400);
  });

  it("fractional quantities round half up to a paisa", () => {
    const r = computeCart([{ unitPrice: 7800, qty: 1.255, vatRate: 0, priceIncludesVat: true }]);
    expect(r.subtotal).toBe(9789);
  });

  it("settles split tenders: only cash gives change", () => {
    expect(settle(25000, [{ method: "cash", amount: 10000 }, { method: "bkash", amount: 15000 }])).toMatchObject({ remaining: 0, change: 0, valid: true });
    expect(settle(25000, [{ method: "cash", amount: 50000 }])).toMatchObject({ change: 25000, valid: true });
    expect(settle(25000, [{ method: "bkash", amount: 30000 }]).valid).toBe(false);
    expect(quickCash(24500)).toEqual([24500, 25000, 30000, 40000, 50000]);
  });

  it("weighted average cost, landed cost and scale barcodes", () => {
    expect(weightedAvgCost(10, 1000, 10, 2000)).toBe(1500);
    expect(weightedAvgCost(-3, 1000, 5, 2000)).toBe(2000);
    const per = landedPerUnit([{ qty: 10, cost: 1000 }, { qty: 5, cost: 4000 }], 900);
    expect(per[0] * 10 + per[1] * 5).toBe(900);
    expect(parseScaleBarcode("200105012508", { prefix: "2", itemDigits: 5, valueDigits: 5, mode: "weight" })).toEqual({ item: "00105", qty: 1.25 });
    expect(parseScaleBarcode("990105012508", { prefix: "2", itemDigits: 5, valueDigits: 5, mode: "weight" })).toBeNull();
  });
});

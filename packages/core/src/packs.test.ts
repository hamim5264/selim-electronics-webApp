import { describe, expect, it } from "vitest";
import { buyAmount, buyTotal, landedCosts, packPrice, packText, packToBase, packsProblem, pieceCost, resolvePackPrice, splitPacks } from "./packs.ts";
import { computeCart, landedPerUnit, lineGross, type MathLine } from "./posMath.ts";
import { priceItems } from "./promotions.ts";
import { effectiveDiscountPct, isBelowFloor, refundFor } from "./sales.ts";
import { round3 } from "./stock.ts";

/** The same numbers every run, so a failure can be repeated. */
const random = (seed: number) => () => ((seed = (seed * 1_103_515_245 + 12_345) % 2_147_483_648), seed / 2_147_483_648);
const int = (r: () => number, from: number, to: number) => from + Math.floor(r() * (to - from + 1));

describe("packs", () => {
  it("prices a carton: its own price, or factor × the piece", () => {
    expect(packPrice({ factor: 24, price: 110_000 }, { price: 5_000, priceListId: null })).toEqual({ price: 110_000, priceListId: null });
    expect(packPrice({ factor: 24 }, { price: 5_000, priceListId: null })).toEqual({ price: 120_000, priceListId: null });
    // a kilo at ৳33.33, a half-kilo pack: rounded once
    expect(packPrice({ factor: 0.5 }, { price: 3_333, priceListId: null }).price).toBe(1_667);
  });

  it("with a price list the customer pays the cheaper of the two", () => {
    const lists = [{ id: "w", kind: "wholesale", minQty: 48, prices: { p: 4_500 } }];
    const p = { id: "p", price: 5_000 };
    expect(resolvePackPrice(p, { factor: 24, price: 110_000 }, 1, null, lists)).toEqual({ price: 110_000, priceListId: null });
    // two cartons are 48 pieces, so the wholesale price counts
    expect(resolvePackPrice(p, { factor: 24, price: 110_000 }, 2, null, lists)).toEqual({ price: 108_000, priceListId: "w" });
    expect(resolvePackPrice(p, { factor: 24, price: 100_000 }, 2, null, lists)).toEqual({ price: 100_000, priceListId: null });
  });

  it("splits and prints", () => {
    expect(splitPacks(54, 24)).toEqual({ packs: 2, rest: 6 });
    expect(packText(48, { name: "Carton", factor: 24 }, "pcs")).toBe("2 Carton (48 pcs)");
    expect(packText(54, { name: "Carton", factor: 24 }, "pcs")).toBe("2 Carton + 6 pcs");
    expect(packText(6, { name: "Carton", factor: 24 }, "pcs")).toBe("6 pcs");
    expect(packText(-24, { name: "Carton", factor: 24 }, "pcs")).toBe("-1 Carton (24 pcs)");
    expect(packText(2.5, { name: "Pack", factor: 0.5 }, "kg")).toBe("5 Pack (2.5 kg)");
  });

  it("refuses units that can't be right", () => {
    const base = { unitId: "pcs", decimals: 0 };
    expect(packsProblem([{ unitId: "c", factor: 24, barcode: "1" }, { unitId: "d", factor: 12, barcode: "2", buyDefault: true }], base)).toBeNull();
    for (const bad of [[{ unitId: "pcs", factor: 24 }], [{ unitId: "c", factor: 1 }], [{ unitId: "c", factor: 0 }], [{ unitId: "c", factor: 2.5 }], [{ unitId: "c", factor: 2 }, { unitId: "c", factor: 3 }],
      [{ unitId: "c", factor: 2, barcode: "1" }, { unitId: "d", factor: 3, barcode: "1" }], [{ unitId: "c", factor: 2, buyDefault: true }, { unitId: "d", factor: 3, buyDefault: true }]]) expect(packsProblem(bad, base)).not.toBeNull();
    expect(packsProblem([{ unitId: "c", factor: 2.5 }], { unitId: "kg", decimals: 3 })).toBeNull();
  });
});

describe("carton lines keep every paisa", () => {
  it("the line is cartons × the carton's price, whatever a piece would round to", () => {
    const r = random(7);
    for (let i = 0; i < 2_000; i++) {
      const factor = int(r, 2, 144), qty = int(r, 1, 40), price = int(r, 1, 500_000);
      const line: MathLine = { unitPrice: Math.round(price / factor), qty: packToBase(factor, qty), pack: { qty, price }, vatRate: [0, 5, 7.5, 15][int(r, 0, 3)], sdRate: int(r, 0, 1) * 10, priceIncludesVat: r() < 0.5, discount: { kind: "pct", value: int(r, 0, 30) } };
      expect(lineGross(line)).toBe(qty * price);
      const other: MathLine = { unitPrice: int(r, 1, 90_000), qty: int(r, 1, 9), vatRate: 5, priceIncludesVat: true };
      const c = computeCart([line, other], { kind: "fixed", value: int(r, 0, 5_000) }, { rounding: r() < 0.5 });
      expect(c.subtotal).toBe(qty * price + other.unitPrice * other.qty);
      expect(c.lines.reduce((s, l) => s + l.base + l.sd + l.vat, 0) + c.rounding).toBe(c.total);
      expect(c.subtotal - c.discountTotal).toBe(c.lines.reduce((s, l) => s + l.net, 0));
      // returns in any mix of pieces and cartons give back exactly what the line cost
      let back = 0, money = 0;
      while (back < line.qty) {
        const take = Math.min(line.qty - back, r() < 0.5 ? factor : int(r, 1, factor));
        money += refundFor({ total: c.lines[0].total, qty: line.qty, returnedQty: back }, take);
        back = round3(back + take);
      }
      expect(money).toBe(c.lines[0].total);
    }
  });

  it("a carton at factor × the piece costs the same as the pieces", () => {
    const r = random(11);
    for (let i = 0; i < 1_000; i++) {
      const factor = int(r, 2, 100), qty = int(r, 1, 20), unitPrice = int(r, 1, 80_000), tax = { vatRate: 5, priceIncludesVat: false };
      const pack = { qty, price: packPrice({ factor }, { price: unitPrice, priceListId: null }).price };
      expect(computeCart([{ unitPrice, qty: factor * qty, pack, ...tax }]).total).toBe(computeCart([{ unitPrice, qty: factor * qty, ...tax }]).total);
    }
  });

  it("an offer takes its percentage from the carton's price and counts pieces", () => {
    const offer = { id: "o", name: "10%", type: "percent_off", value: 10, scope: { all: true }, channels: ["pos"], startsAt: "2026-01-01T00:00:00Z", stackable: false, priority: 0, active: true, createdAt: "", archivedAt: null } as never;
    const item = { productId: "p", qty: 24, unitPrice: 4_583, pack: { qty: 1, price: 110_000 }, vatRate: 0, priceIncludesVat: true };
    const c = priceItems([item], undefined, {}, { promotions: [offer], channel: "pos", now: new Date("2026-06-01T00:00:00Z"), enabled: { rules: true, coupons: false, groups: false } } as never);
    expect(c.total).toBe(99_000);
  });

  it("the minimum price and the discount limit look at what a piece really costs", () => {
    const line = { qty: 24, unitPrice: 4_583, discount: { kind: "fixed" as const, value: 0 }, pack: { qty: 1, price: 110_000, listPrice: 120_000 } };
    expect(isBelowFloor(line, { kind: "standard", minPrice: 4_584, avgCost: 0 })).toBe(true); // 4583.33
    expect(isBelowFloor(line, { kind: "standard", minPrice: 4_583, avgCost: 0 })).toBe(false);
    expect(effectiveDiscountPct([line])).toBeCloseTo((10_000 / 120_000) * 100, 6);
  });
});

describe("buying by the carton", () => {
  it("the bill is cartons × the carton's price; a piece's cost is rounded once", () => {
    const l = { qty: 24, cost: pieceCost(10_000, 24), pack: { qty: 1, cost: 10_000 } };
    expect(l.cost).toBe(417); // 416.67
    expect(buyAmount(l)).toBe(10_000); // not 24 × 4.17 = ৳100.08
    expect(buyTotal([l, { qty: 3, cost: 250 }])).toBe(10_750);
  });

  it("a piece's cost is never more than half a paisa from the exact one, charges included", () => {
    const r = random(23);
    for (let i = 0; i < 2_000; i++) {
      const lines = Array.from({ length: int(r, 1, 6) }, () => {
        const factor = int(r, 2, 96), qty = int(r, 1, 30), cost = int(r, 1, 900_000);
        return { qty: factor * qty, cost: pieceCost(cost, factor), pack: { qty, cost } };
      });
      const charges = int(r, 0, 200_000), landed = landedCosts(lines, charges);
      const paid = buyTotal(lines) + charges, valued = lines.reduce((s, l, k) => s + l.qty * landed[k], 0), pieces = lines.reduce((s, l) => s + l.qty, 0);
      expect(buyTotal(lines)).toBe(lines.reduce((s, l) => s + l.pack.qty * l.pack.cost, 0));
      expect(Math.abs(valued - paid)).toBeLessThanOrEqual(pieces / 2 + 1e-6);
    }
  });

  it("without cartons it is what it always was", () => {
    const r = random(5);
    for (let i = 0; i < 500; i++) {
      const lines = Array.from({ length: int(r, 1, 5) }, () => ({ qty: int(r, 1, 50), cost: int(r, 1, 100_000) })), charges = int(r, 0, 50_000);
      const extra = landedPerUnit(lines, charges);
      expect(landedCosts(lines, charges)).toEqual(lines.map((l, k) => l.cost + extra[k]));
    }
  });
});

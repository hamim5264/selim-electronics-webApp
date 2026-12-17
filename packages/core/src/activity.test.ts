import { describe, expect, it } from "vitest";
import { activityText, ACTIVITY_AREAS, areaOf, areaPrefixes, factsOf } from "./activity.ts";

describe("activity in plain words", () => {
  it("says who did what with the number and the amount, in both languages", () => {
    const f = factsOf("sale.void", "sale:1", { invoiceNo: "INV-12", total: 125_000, approved: true });
    expect(activityText("sale.void", f, false)).toEqual({ text: "Voided invoice INV-12", more: "৳1,250" });
    expect(activityText("sale.void", f, true)).toEqual({ text: "চালান INV-12 বাতিল করেছেন", more: "৳১,২৫০" });
    expect(activityText("settings.update", factsOf("settings.update", "settings:menu", {}), false).text).toBe("Changed the menu");
    expect(activityText("stock.adjust", {}, false).text).toBe("Adjusted stock");
  });
  it("never shows what isn't on the list: costs, salaries, expected cash, secrets", () => {
    expect(factsOf("product.update", "product:1", { from: { price: 1, cost: 2 }, to: { price: 5000, cost: 4000 } })).toEqual({ price: 5000 });
    expect(factsOf("cash.session_close", "session:1", { number: "S-1", expected: 500, counted: 400, variance: -100, token: "x" })).toEqual({ number: "S-1" });
    expect(factsOf("x.y", null, null)).toEqual({});
  });
  it("makes a sentence of an action it has never seen", () => {
    expect(activityText("quotation.create", { number: "Q-9" }, false).text).toBe("Made quotation Q-9");
    expect(activityText("quotation.create", {}, true).text).toBe("কোটেশন করেছেন");
    expect(activityText("something.half_done", {}, false).text).toBe("Something: half done");
    expect(areaOf("something.new")).toBe("data");
    expect(activityText("constructor.toString", {}, false).text).toBe("Constructor: toString");
  });
  it("puts every action in one area", () => {
    const all = ACTIVITY_AREAS.flatMap(areaPrefixes);
    expect(new Set(all).size).toBe(all.length);
    expect(areaOf("khata.got")).toBe("customers");
  });
});

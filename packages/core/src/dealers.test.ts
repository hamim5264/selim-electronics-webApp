import { describe, expect, it } from "vitest";
import { dealerProblems, nextAllowedQty, suggestedLevel } from "./dealers.ts";

const A = { id: "a", dealer: true, minOrder: 500_000, rules: [{ productId: "p", minQty: 12, step: 6 }, { productId: "shirt", minQty: 10 }], suggestMonths: 3, suggestSpent: 10_000_000 };

describe("dealer levels", () => {
  it("12, then multiples of 6", () => {
    expect([1, 12, 13, 18, 19].map((q) => nextAllowedQty({ minQty: 12, step: 6 }, q))).toEqual([12, 12, 18, 18, 24]);
    expect(nextAllowedQty({ minQty: 0.5, step: 0.25 }, 0.75)).toBe(0.75);
    expect(nextAllowedQty({ minQty: 12 }, 13)).toBe(13);
  });
  it("says what is missing, and nothing for other customers", () => {
    expect(dealerProblems(A, [{ productId: "p", qty: 14 }], 400_000)).toEqual([{ code: "step", productId: "p", min: 12, step: 6, have: 14, next: 18 }, { code: "min_order", min: 500_000, have: 400_000 }]);
    expect(dealerProblems(A, [{ productId: "p", qty: 8 }], 600_000)).toMatchObject([{ code: "min_qty", next: 12 }]);
    expect(dealerProblems(A, [{ productId: "other", qty: 1 }], 600_000)).toEqual([]);
    expect(dealerProblems({ ...A, dealer: false }, [{ productId: "p", qty: 1 }], 1)).toEqual([]);
    expect(dealerProblems(undefined, [{ productId: "p", qty: 1 }], 1)).toEqual([]);
  });
  it("adds up the lines of one product and the variants of a parent", () => {
    expect(dealerProblems(A, [{ productId: "p", qty: 6 }, { productId: "p", qty: 6 }, { productId: "m", parentId: "shirt", qty: 4 }, { productId: "l", parentId: "shirt", qty: 6 }], 600_000)).toEqual([]);
  });
  it("suggests the highest level that is reached", () => {
    const B = { id: "b", dealer: true, suggestMonths: 6, suggestSpent: 5_000_000 };
    const spent = (months: number) => (months === 3 ? 9_000_000 : 12_000_000);
    expect(suggestedLevel([A, B], spent)?.id).toBe("b");
    expect(suggestedLevel([A, B], () => 10_000_000)?.id).toBe("a");
    expect(suggestedLevel([A, B], () => 1)).toBeNull();
  });
});

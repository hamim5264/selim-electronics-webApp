// Dealer levels: which prices a dealer gets, the least one sale must come to, and the least of each product. Pure: no I/O.
import { round3 } from "./stock.ts";

/** `step` left out: any quantity from the minimum on. A rule on a product with variants counts all of them together. */
export type DealerRule = { productId: string; minQty: number; step?: number };
export type DealerLevel = { id: string; dealer?: boolean; minOrder?: number; rules?: DealerRule[]; suggestMonths?: number; suggestSpent?: number };
export type DealerProblem = { code: "min_order"; min: number; have: number } | { code: "min_qty" | "step"; productId: string; min: number; step?: number; have: number; next: number };

/** The next allowed quantity at or above `qty`: 12, then 18, 24… */
export function nextAllowedQty(r: Pick<DealerRule, "minQty" | "step">, qty: number): number {
  if (qty <= r.minQty) return r.minQty;
  return r.step ? round3(r.minQty + Math.ceil(round3(qty - r.minQty) / r.step - 1e-9) * r.step) : qty;
}

/** Why this sale doesn't fit the customer's level. Empty: it does. `amount`: the goods after discounts, in paisa. */
export function dealerProblems(level: DealerLevel | undefined | null, lines: { productId: string; parentId?: string | null; qty: number }[], amount: number): DealerProblem[] {
  if (!level?.dealer) return [];
  const out: DealerProblem[] = [];
  for (const r of level.rules ?? []) {
    const have = round3(lines.reduce((s, l) => s + (l.productId === r.productId || l.parentId === r.productId ? l.qty : 0), 0));
    if (!have) continue;
    const next = nextAllowedQty(r, have);
    if (next !== have) out.push({ code: have < r.minQty ? "min_qty" : "step", productId: r.productId, min: r.minQty, step: r.step, have, next });
  }
  if (level.minOrder && amount < level.minOrder) out.push({ code: "min_order", min: level.minOrder, have: amount });
  return out;
}

/** The best level a customer's purchases earn: the one that asks for the most and is reached. */
export function suggestedLevel<L extends DealerLevel>(levels: L[], spent: (months: number) => number): L | null {
  return levels.filter((l) => l.dealer && l.suggestMonths && l.suggestSpent && spent(l.suggestMonths) >= l.suggestSpent).sort((a, b) => b.suggestSpent! - a.suggestSpent!)[0] ?? null;
}

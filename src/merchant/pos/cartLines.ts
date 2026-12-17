// Cart lines in another unit (1 carton = 24): pure, so the till and its tests share it. A line's qty and unitPrice
// always count pieces; `pack` holds how many cartons and the exact price of one, and the money comes from that.
import { dealerProblems, type DealerLevel, type DealerProblem } from "@devengine/core/dealers";
import { packToBase, piecePrice, resolvePackPrice } from "@devengine/core/packs";
import { resolvePrice } from "@devengine/core/sales";
import type { CartLine, Customer, CustomerGroup, Product, ShopDb } from "../../data/shop/types";

type Shop = Pick<ShopDb, "products" | "priceLists" | "customerGroups" | "units">;
const r3 = (n: number) => Math.round(n * 1000) / 1000;

/** The units this product can be sold in besides its own. A serial number belongs to one piece, so those have none. */
export const packsOf = (p: Product | undefined) => (p && p.tracking !== "serial" && p.kind !== "variant_parent" ? p.packs ?? [] : []);
/** The customer's own price list, else their group's (when the plan has groups). */
export const listIdOf = (db: Pick<ShopDb, "customerGroups">, c: Customer | null, groupsOn: boolean) =>
  c?.priceListId ?? (groupsOn && c?.groupId ? db.customerGroups.find(g => g.id === c.groupId)?.priceListId : null);

/** `n` cartons of a product, still to be priced. Null when it isn't sold in that unit. */
export function packFor(db: Pick<ShopDb, "units">, p: Product, unitId: string, n: number): Pick<CartLine, "qty" | "pack"> | null {
  const pack = packsOf(p).find(x => x.unitId === unitId);
  const unit = db.units.find(u => u.id === unitId);
  return pack && unit ? { qty: packToBase(pack.factor, n), pack: { unitId, name: unit.name, nameBn: unit.nameBn, factor: pack.factor, qty: n, price: 0 } } : null;
}

/** Today's prices for every line. A typed price stays, compared with what the product sells for. */
export function repriceLines(db: Shop, ls: CartLine[], customer: Customer | null, listsOn: boolean, groupsOn: boolean): CartLine[] {
  const listId = listIdOf(db, customer, groupsOn), lists = listsOn ? db.priceLists : [];
  return ls.map(l => {
    const p = db.products.find(x => x.id === l.productId);
    if (!p) return l;
    const pack = l.pack && packsOf(p).find(x => x.unitId === l.pack!.unitId);
    if (l.pack && pack) {
      const r = resolvePackPrice(p, pack, l.pack.qty, listId, lists);
      const price = l.priceOverride ? l.pack.price : r.price;
      return {
        ...l, qty: packToBase(pack.factor, l.pack.qty), unitPrice: piecePrice(price, pack.factor), listPrice: piecePrice(r.price, pack.factor), priceListId: l.priceOverride ? null : r.priceListId,
        pack: { ...l.pack, factor: pack.factor, price, listPrice: r.price },
      };
    }
    // the shop stopped selling it in this unit: the same goods go on as pieces, at the price of a piece
    const { pack: gone, ...rest } = l;
    const line: CartLine = gone ? { ...rest, priceOverride: undefined } : l;
    const r = resolvePrice(p, line.qty, listId, lists);
    return line.priceOverride ? { ...line, listPrice: r.price } : { ...line, unitPrice: r.price, listPrice: r.price, priceListId: r.priceListId };
  });
}

/** How many the cashier sees on a line: cartons, or pieces. */
export const lineCount = (l: CartLine) => l.pack?.qty ?? l.qty;
/** Pieces in one step of the line's quantity. */
export const stepPieces = (l: CartLine) => l.pack?.factor ?? 1;
export const withCount = (l: CartLine, n: number): CartLine => {
  const qty = Math.max(0.001, r3(n));
  return l.pack ? { ...l, qty: packToBase(l.pack.factor, qty), pack: { ...l.pack, qty } } : { ...l, qty };
};
/** Piece ↔ carton. 48 pieces become 2 cartons; 3 pieces become 3 cartons, as the cashier only picked the wrong unit. */
export function switchUnit(db: Pick<ShopDb, "units">, p: Product, l: CartLine, unitId: string | null): CartLine {
  const { pack: _, ...plain } = l;
  const count = lineCount(l), was = l.pack ? null : l.qty;
  if (!unitId) return { ...plain, qty: count, priceOverride: undefined };
  const factor = packsOf(p).find(x => x.unitId === unitId)?.factor;
  if (!factor) return l;
  const whole = was !== null && r3(was / factor) >= 1 && Number.isInteger(r3(was / factor));
  const next = packFor(db, p, unitId, whole ? r3(was / factor) : count);
  return next ? { ...plain, ...next, priceOverride: undefined } : l;
}

/** The level of this customer as the rules take it. */
export const dealerLevelOf = (g: CustomerGroup | undefined | null): DealerLevel | null => (g?.level ? { id: g.id, dealer: true, minOrder: g.level.minOrder, rules: g.level.rules } : null);
/** What doesn't fit the customer's dealer level. `goods`: after discounts, in paisa. */
export function levelProblems(db: Pick<ShopDb, "products" | "customerGroups">, customer: Customer | null, lines: CartLine[], goods: number): DealerProblem[] {
  const level = dealerLevelOf(customer?.groupId ? db.customerGroups.find(g => g.id === customer.groupId) : null);
  if (!level || !lines.length) return [];
  return dealerProblems(level, lines.map(l => ({ productId: l.productId, parentId: db.products.find(p => p.id === l.productId)?.parentId, qty: l.qty })), goods);
}
/** One problem as text to compare: an approval covers the ones it was given for. */
export const problemKey = (x: DealerProblem) => (x.code === "min_order" ? x.code : `${x.code}:${x.productId}:${x.have}`);

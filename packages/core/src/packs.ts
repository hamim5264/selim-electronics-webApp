// Selling and buying in another unit: 1 carton = 24 pieces. Stock, offers, VAT and reports always count the product's
// own unit; a line only remembers the carton it was sold in and the exact price of one. Pure: no I/O.
import { roundHalfUp, spreadLargestRemainder } from "./posMath.ts";
import type { PriceListRule } from "./sales.ts";
import { resolvePrice } from "./sales.ts";
import { round3 } from "./stock.ts";

/** Another unit of a product. `price` left out: factor × the product's price. */
export type Pack = { unitId: string; factor: number; price?: number; barcode?: string; buyDefault?: boolean };
/** The unit a line was sold or bought in, as it was then. */
export type SoldPack = { name: string; nameBn?: string; factor: number; qty: number };

/** Pieces in `qty` cartons. */
export const packToBase = (factor: number, qty: number) => round3(factor * qty);
/** Whole cartons in `qty` pieces, and the pieces left over. */
export function splitPacks(qty: number, factor: number): { packs: number; rest: number } {
  const packs = Math.floor(round3(qty) / factor + 1e-9);
  return { packs, rest: round3(qty - packs * factor) };
}

/** What is wrong with a product's other units, or null. `decimals`: 0 when the product's own unit only comes whole. */
export function packsProblem(packs: Pack[], base: { unitId: string; decimals: number }): string | null {
  if (new Set(packs.map((p) => p.unitId)).size !== packs.length) return "Use each unit once";
  if (packs.some((p) => p.unitId === base.unitId)) return "The product's own unit can't be another unit of itself";
  if (packs.some((p) => !(p.factor > 0) || p.factor === 1 || round3(p.factor) !== p.factor)) return "Say how many are in one, such as 24";
  if (!base.decimals && packs.some((p) => !Number.isInteger(p.factor))) return "This product is counted in whole numbers, so one unit must hold a whole number of them";
  if (packs.filter((p) => p.buyDefault).length > 1) return "Only one unit can be used for buying by default";
  const codes = packs.flatMap((p) => (p.barcode ? [p.barcode] : []));
  return new Set(codes).size !== codes.length ? "Each unit needs its own barcode" : null;
}

/**
 * The price of one carton. Its own price, or factor × the price of a piece (rounded once, to the paisa).
 * With a price list (the customer's, or wholesale from a quantity on) the customer pays the cheaper of the two.
 */
export function packPrice(pack: Pick<Pack, "factor" | "price">, piece: { price: number; priceListId: string | null }): { price: number; priceListId: string | null } {
  const byPiece = roundHalfUp(pack.factor * piece.price);
  if (pack.price === undefined) return { price: byPiece, priceListId: piece.priceListId };
  return piece.priceListId && byPiece < pack.price ? { price: byPiece, priceListId: piece.priceListId } : { price: pack.price, priceListId: null };
}
/** What one carton sells for to this customer. The lists' minimum quantities count pieces, so 2 cartons of 24 are 48. */
export const resolvePackPrice = (p: { id: string; price: number }, pack: Pick<Pack, "factor" | "price">, packs: number, customerListId: string | null | undefined, lists: PriceListRule[]) =>
  packPrice(pack, resolvePrice(p, packToBase(pack.factor, packs), customerListId, lists));
/** For showing only: the money of a line always comes from the carton's price. */
export const piecePrice = (price: number, factor: number) => roundHalfUp(price / factor);

const n = (x: number) => String(round3(x));
/** "2 Carton (48 pcs)"; part of a carton reads "1 Carton + 6 pcs". `qty` counts pieces. */
export function packText(qty: number, pack: Pick<SoldPack, "name" | "factor">, piece: string, num: (s: string) => string = (s) => s): string {
  const { packs, rest } = splitPacks(Math.abs(qty), pack.factor), sign = qty < 0 ? "-" : "";
  if (!packs) return `${sign}${num(n(rest))} ${piece}`;
  return rest ? `${sign}${num(n(packs))} ${pack.name} + ${num(n(rest))} ${piece}` : `${sign}${num(n(packs))} ${pack.name} (${num(n(Math.abs(qty)))} ${piece})`;
}

// ── buying ───────────────────────────────────────────────────────────────────────
export type BuyLine = { qty: number; cost: number; pack?: { qty: number; cost: number } };
/**
 * What is paid for a line. Rule: the supplier's bill is cartons × the price of a carton, to the paisa. The cost of one
 * piece is that amount divided and rounded once; it only values stock and is never multiplied back into a bill.
 */
export const buyAmount = (l: BuyLine) => (l.pack ? l.pack.qty * l.pack.cost : l.qty * l.cost);
export const buyTotal = (lines: BuyLine[]) => Math.round(lines.reduce((s, l) => s + buyAmount(l), 0));
/** Cost of one piece from the price of a carton. */
export const pieceCost = (packCost: number, factor: number) => roundHalfUp(packCost / factor);
/** Cost of one piece of each line with its share of transport and other charges, rounded once from the exact amounts. */
export function landedCosts(lines: BuyLine[], charges: number): number[] {
  const shares = spreadLargestRemainder(charges, lines.map(buyAmount));
  return lines.map((l, i) => (l.qty > 0 ? roundHalfUp((buyAmount(l) + shares[i]) / l.qty) : 0));
}

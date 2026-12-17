import type { CartItem } from "@devengine/core/promotions";
import { resolvePackPrice } from "@devengine/core/packs";
import { resolvePrice, type PriceListRule } from "@devengine/core/sales";
import type { SaleLineInput } from "@devengine/contracts/sales";
import { AppError } from "../../common/errors/app-error.js";
import type { Tx } from "../../db/tenant-db.js";
import type { Who } from "../tenancy/who.js";

const WITH = { packs: { include: { unit: { select: { name: true, nameBn: true, decimals: true } } } }, bundleItems: { orderBy: { productId: "asc" as const } }, parent: { select: { nameEn: true, categoryId: true, brandId: true } } };
const load = (tx: Tx, ids: string[]) => tx.product.findMany({ where: { id: { in: ids } }, include: WITH });
export type SoldProduct = Awaited<ReturnType<typeof load>>[number];
export type Goods = Map<string, SoldProduct>;

/** The products on a sale, and the parts of its bundles. */
export async function loadGoods(tx: Tx, ids: string[]): Promise<Goods> {
  const goods: Goods = new Map((await load(tx, [...new Set(ids)])).map((p) => [p.id, p]));
  const parts = [...goods.values()].flatMap((p) => p.bundleItems.map((b) => b.productId)).filter((id) => !goods.has(id));
  if (parts.length) for (const p of await load(tx, [...new Set(parts)])) goods.set(p.id, p);
  return goods;
}
export function need(goods: Goods, id: string): SoldProduct {
  const p = goods.get(id);
  if (!p) throw new AppError("not_found", "A product on this sale no longer exists.", { productId: id });
  return p;
}
export const keepsStock = (p: SoldProduct) => p.kind === "standard" && p.trackStock;
/** Products whose stock a line of `id` moves: itself, or the parts of a bundle. */
export const stockOf = (goods: Goods, id: string): string[] => {
  const p = need(goods, id);
  return p.kind === "bundle" ? p.bundleItems.map((b) => b.productId).filter((x) => keepsStock(need(goods, x))) : keepsStock(p) ? [p.id] : [];
};
/** "T-shirt (M / Red)", as receipts print it. */
export const nameOf = (p: Pick<SoldProduct, "nameEn" | "attributes"> & { parent: { nameEn: string } | null }) => {
  const a = Object.values((p.attributes as Record<string, string> | null) ?? {});
  return p.parent && a.length && !p.nameEn.includes(a[0]) ? `${p.parent.nameEn} (${a.join(" / ")})` : p.nameEn;
};
export const categoryOf = (p: SoldProduct) => p.categoryId ?? p.parent?.categoryId ?? null;
export const brandOf = (p: SoldProduct) => p.brandId ?? p.parent?.brandId ?? null;

export async function priceLists(tx: Tx, who: Who, productIds: string[]): Promise<PriceListRule[]> {
  if (!who.has("catalog.price_lists")) return [];
  const rows = await tx.priceList.findMany({ include: { items: { where: { productId: { in: productIds } } } } });
  return rows.map((l) => ({ id: l.id, kind: l.kind, minQty: l.minQty === null ? undefined : Number(l.minQty), prices: Object.fromEntries(l.items.map((i) => [i.productId, Number(i.price)])) }));
}

/** A cart line as the offers engine wants it. */
export const promoItem = (p: SoldProduct, l: Pick<SaleLineInput, "qty" | "unitPrice" | "discount" | "pack">): CartItem => ({
  productId: p.id, parentId: p.parentId, categoryId: categoryOf(p), brandId: brandOf(p), qty: l.qty, unitPrice: l.unitPrice, pack: l.pack, discount: l.discount, minPrice: p.minPrice === null ? undefined : Number(p.minPrice),
  vatRate: Number(p.vatRate), sdRate: Number(p.sdRate), priceIncludesVat: p.priceIncludesVat,
});

/**
 * What a line sells for to this customer. For a carton: the price of one, and how many it holds today. `pack: null`:
 * the product isn't sold in that unit any more.
 */
export function listedPrice(p: SoldProduct, l: Pick<SaleLineInput, "qty" | "pack">, customerListId: string | null | undefined, lists: PriceListRule[]): { price: number; priceListId: string | null; pack?: { factor: number } | null } {
  const piece = { id: p.id, price: Number(p.price) };
  if (!l.pack) return resolvePrice(piece, l.qty, customerListId, lists);
  const pack = p.packs.find((x) => x.unitId === l.pack!.unitId);
  if (!pack) return { price: 0, priceListId: null, pack: null };
  const factor = Number(pack.factor);
  return { ...resolvePackPrice(piece, { factor, price: pack.price === null ? undefined : Number(pack.price) }, l.pack.qty, customerListId, lists), pack: { factor } };
}

import { DEFAULT_ZONES, deliveryCharge, zoneFor } from "@devengine/core/delivery";
import { orderPayment, type OrderPayment } from "@devengine/core/orders";
import { priceItems, type AppliedPromo, type CouponState, type PromoInput } from "@devengine/core/promotions";
import { effectiveDiscountPct, isBelowFloor, overDiscountCap, resolvePrice } from "@devengine/core/sales";
import { round3 } from "@devengine/core/stock";
import type { OrderEditInput, ShipToInput } from "@devengine/contracts/orders";
import { roundingStep, type ShopSettingsView } from "@devengine/contracts/shop-settings";
import { AppError } from "../../common/errors/app-error.js";
import type { Tx } from "../../db/tenant-db.js";
import { findGroups } from "../customers/customers.service.js";
import { brandOf, categoryOf, keepsStock, loadGoods, nameOf, need, priceLists, promoItem, stockOf, type Goods } from "../sales/goods.js";
import type { Who } from "../tenancy/who.js";

/** Stock one line holds or took. Batches are known once the goods have left. */
export type LineStock = { productId: string; qty: number; batches?: { batchId: string; qty: number }[] };
export type PricedOrder = {
  goods: Goods; subtotal: number; discount: number; vatTotal: number; sdTotal: number; rounding: number; deliveryCharge: number; total: number; payment: OrderPayment; promos: AppliedPromo[]; coupon: CouponState | null;
  lines: { productId: string; name: string; unitId: string; categoryId: string | null; brandId: string | null; priceListId: string | null; qty: number; unitPrice: number; priceOverride: boolean; cartDiscount: number; vatRate: number; vatAmount: number; sdAmount: number; total: number; stock: LineStock[] }[];
};
type Zone = { id: string; name: string; nameBn: string; districts: string[]; upazilas: string[]; baseCharge: number; baseKg: number; perExtraKg: number; codFeePct: number; freeAbove: number | null; etaText: string };
export async function readZones(tx: Tx): Promise<Zone[]> {
  const rows = await tx.deliveryZone.findMany({ orderBy: [{ createdAt: "asc" }, { id: "asc" }] });
  return rows.map((z) => ({
    id: z.id, name: z.name, nameBn: z.nameBn, districts: z.districts, upazilas: z.upazilas, baseCharge: Number(z.baseCharge), baseKg: Number(z.baseKg), perExtraKg: Number(z.perExtraKg), codFeePct: Number(z.codFeePct), freeAbove: z.freeAbove === null ? null : Number(z.freeAbove), etaText: z.etaText,
  }));
}
/** The delivery zone of an address; the usual ones if the shop has none. */
export async function zoneOf(tx: Tx, to: { district: string; upazila: string }) {
  const zones = await readZones(tx);
  return zoneFor(zones.length ? zones : DEFAULT_ZONES.map((z) => ({ ...z, id: "", upazilas: z.upazilas ?? [], freeAbove: z.freeAbove ?? null })), to);
}

type Items = Pick<OrderEditInput, "items" | "discount" | "deliveryCharge" | "weightKg" | "advance" | "method" | "trxId" | "total">;
/** `agreed`: prices and discount an order already has. They stay good when the product's price changes later. */
export type Agreed = { prices: Map<string, number>; discount: number };

/** The shop's website: its own price list for everybody, and the offers that run online. Nobody typed these prices. */
export type StorePrices = { listId: string | null; promo: Omit<PromoInput, "lines"> };

/** Works an order out: prices as the till would, tax, rounding, the zone's charge, and what is left for the courier to collect. */
export async function priceOrder(tx: Tx, who: Who, i: Items, o: { shipTo: Pick<ShipToInput, "district" | "upazila">; branchId: string; customerId: string | null; settings: ShopSettingsView; agreed?: Agreed; store?: StorePrices }): Promise<PricedOrder> {
  const goods = await loadGoods(tx, i.items.map((l) => l.productId));
  const bad = (message: string, n: number) => new AppError("validation_failed", message, [{ path: `items.${n}`, message }]);
  i.items.forEach((l, n) => {
    const p = need(goods, l.productId);
    if (p.kind === "variant_parent") throw bad(`Pick a size or colour for ${p.nameEn}.`, n);
    if (p.archivedAt && !o.agreed?.prices.has(p.id)) throw bad(`${p.nameEn} is no longer sold.`, n);
    if (p.tracking === "serial" && !Number.isInteger(l.qty)) throw bad(`${p.nameEn} is sold in whole pieces.`, n);
    const part = p.kind === "bundle" ? p.bundleItems.map((b) => need(goods, b.productId)).find((x) => x.tracking === "serial") : undefined;
    if (part) throw bad(`${part.nameEn} has serial numbers, so it can't be sold inside a bundle.`, n);
  });

  const online = o.store?.listId ? new Map((await tx.priceListItem.findMany({ where: { priceListId: o.store.listId, productId: { in: i.items.map((l) => l.productId) } } })).map((x) => [x.productId, Number(x.price)])) : null;
  const customer = o.customerId && !o.store ? await tx.customer.findFirst({ where: { id: o.customerId }, select: { priceListId: true, groupId: true } }) : null;
  const group = customer?.groupId && who.has("customers.groups") ? ((await findGroups(tx)).find((g) => g.id === customer.groupId) ?? null) : null;
  const lists = o.store ? [] : await priceLists(tx, who, i.items.map((l) => l.productId));
  const listed = i.items.map((l) => {
    const p = need(goods, l.productId), web = online?.get(p.id);
    if (web !== undefined) return { price: web, priceListId: o.store!.listId };
    return resolvePrice({ id: p.id, price: Number(p.price) }, l.qty, customer?.priceListId ?? group?.priceListId, lists);
  });
  const isAgreed = (l: { productId: string; unitPrice: number }) => o.agreed?.prices.get(l.productId) === l.unitPrice;
  const changed = i.items.flatMap((l, index) => (!l.priceOverride && l.unitPrice !== listed[index].price && !isAgreed(l) ? [{ index, productId: l.productId, price: listed[index].price }] : []));
  if (changed.length) throw new AppError("price_changed", `The price of ${need(goods, changed[0].productId).nameEn} changed. Check the order and try again.`, { lines: changed });

  // Somebody can't give away more here than at the till.
  const lines = i.items.map((l) => ({ ...l, discount: { kind: "fixed" as const, value: 0 } }));
  const cartDiscount = i.discount ? { kind: "fixed" as const, value: i.discount } : undefined;
  const isNew = !o.store && (i.discount > (o.agreed?.discount ?? 0) || i.items.some((l) => !isAgreed(l)));
  if (isNew) {
    const pct = effectiveDiscountPct(lines.map((l, n) => ({ ...l, listPrice: isAgreed(l) ? l.unitPrice : listed[n].price })), cartDiscount);
    if (overDiscountCap(pct, who.discountLimitPct) && !who.can("sales.discount.above_limit")) throw new AppError("forbidden", `Your role can give at most ${who.discountLimitPct}% off.`, { permission: "sales.discount.above_limit" });
    const levels = new Map((await tx.stockLevel.findMany({ where: { branchId: o.branchId, productId: { in: i.items.map((l) => l.productId) } } })).map((x) => [x.productId, Number(x.avgCost)]));
    const low = lines.find((l) => {
      const p = need(goods, l.productId);
      return !isAgreed(l) && isBelowFloor(l, { kind: p.kind, minPrice: p.minPrice === null ? null : Number(p.minPrice), avgCost: p.kind === "bundle" ? 0 : levels.get(p.id) || Number(p.cost) });
    });
    if (low && !who.can("sales.price.below_min")) throw new AppError("forbidden", `${need(goods, low.productId).nameEn} is below its lowest price.`, { permission: "sales.price.below_min" });
  }

  const step = roundingStep(o.settings.language.value);
  const cart = priceItems(lines.map((l) => promoItem(need(goods, l.productId), l)), cartDiscount, { rounding: step > 0, step: step === 5 ? 5 : 1 }, o.store?.promo ?? null);
  // A page that asks before the address is known shows no charge yet.
  const charge = i.deliveryCharge ?? (o.shipTo.district ? deliveryCharge(await zoneOf(tx, o.shipTo), i.weightKg, cart.subtotal) : 0);
  const total = cart.total + charge;
  // A coupon that stopped working says so itself; "the total changed" would leave the buyer guessing.
  if (o.store && i.total !== undefined && cart.coupon && !cart.coupon.valid) throw new AppError("validation_failed", cart.coupon.reason || "This coupon doesn't work.", [{ path: "coupon", message: "invalid" }]);
  if (i.total !== undefined && i.total !== total) throw new AppError("price_changed", "The total changed. Check the order and try again.", { total, deliveryCharge: charge });
  const payment = orderPayment(total, i.advance, i.method, i.trxId);
  if ("code" in payment) throw new AppError("validation_failed", `${payment.message}.`, [{ path: payment.code === "trx" ? "trxId" : payment.code === "payment" ? "method" : "advance", message: payment.code }]);
  return {
    goods, subtotal: cart.subtotal, discount: cart.discountTotal, vatTotal: cart.vatTotal, sdTotal: cart.sdTotal, rounding: cart.rounding, deliveryCharge: charge, total, payment, promos: cart.promos, coupon: cart.coupon,
    lines: i.items.map((l, n) => {
      const p = need(goods, l.productId), r = cart.lines[n];
      return {
        productId: p.id, name: nameOf(p), unitId: p.unitId, categoryId: categoryOf(p), brandId: brandOf(p), priceListId: l.priceOverride ? null : listed[n].priceListId, qty: l.qty, unitPrice: l.unitPrice, priceOverride: l.priceOverride,
        cartDiscount: r.cartDiscount + r.promoDiscount, vatRate: Number(p.vatRate), vatAmount: r.vat, sdAmount: r.sd, total: r.total, stock: holds(goods, p.id, l.qty),
      };
    }),
  };
}

/** What `qty` of a product takes from the shelf: itself, the parts of a bundle, or nothing. */
function holds(goods: Goods, id: string, qty: number): LineStock[] {
  const p = need(goods, id);
  if (p.kind === "bundle") return stockOf(goods, id).map((x) => ({ productId: x, qty: round3(Number(p.bundleItems.find((b) => b.productId === x)!.qty) * qty) }));
  return keepsStock(p) ? [{ productId: id, qty }] : [];
}

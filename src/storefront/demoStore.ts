// The demo's store: the same answers the API gives a shop's website, worked out from the browser's own shop data.
import type {
  DeliveryQuote, ProductDetail, PublicProduct, StoreHome, StoreInfo, StoreOrderView, StoreProducts, StoreQuery, StoreQuote,
} from "@devengine/contracts/storefront";
import { divisionOf } from "@devengine/core/address";
import { STORE_PAGE_SIZE, checkoutRule, type CartItem, type SectionInstance, type ThemeDoc } from "@devengine/core/storefront";
import { StoreError, type StoreClient } from "@devengine/storefront-ui/client";
import { mockNow } from "../data/mock/store";
import { runShop } from "../data/shop/actions";
import { chargeFor, courierMeta } from "../data/shop/couriers";
import { riskFor } from "../data/shop/risk";
import { normalizePhone } from "../data/shop/smartPaste";
import { shopStore } from "../data/shop/store";
import {
  accountOrders, bestSellers, countVisitTx, orderByToken, placeStoreOrderTx, priceRange, productBySlug, publicTimeline, quoteCheckout, removeAddressTx, ruleMet, searchCatalog, stockInfo, storeLoginTx, storePrice,
  toggleWishlistTx, trackOrder, validateCart, variantsOf, visibleProducts,
} from "../data/shop/storefront";
import type { SaleFeatures } from "../data/shop/core";
import type { OrderLimit } from "../data/shop/orders";
import type { Order, Product, ShopDb } from "../data/shop/types";
import type { Tenant } from "../data/types";
import { brand } from "../brand";

const img = (url?: string) => (url ? { md: url, lg: url } : null);
const stockOf = (db: ShopDb, p: Product) => { const s = stockInfo(db, p, mockNow()); return { state: s.state, left: s.state === "low" ? s.qty : null }; };
export function toPublic(db: ShopDb, p: Product): PublicProduct {
  const r = priceRange(db, p);
  return {
    id: p.id, slug: p.online.slug, nameEn: p.nameEn, nameBn: p.nameBn ?? null, img: img(p.img ?? db.products.find(c => c.parentId === p.id && c.img)?.img), brand: db.brands.find(b => b.id === p.brandId)?.name ?? null, categoryId: p.categoryId ?? null,
    price: { min: r.min, max: r.max, mrp: r.mrp ?? null }, stock: stockOf(db, p), hasVariants: p.kind === "variant_parent", warrantyMonths: p.warrantyMonths ?? null,
  };
}

export function demoInfo(tenant: Tenant, db: ShopDb, o: { theme?: ThemeDoc; locked: boolean; online: boolean; accounts: boolean; paused: boolean }): StoreInfo {
  const st = db.store, s = st.settings, shown = visibleProducts(db), cats = new Set(shown.map(p => p.categoryId)), brands = new Set(shown.map(p => p.brandId));
  return {
    slug: tenant.slug, name: db.settings.nameEn, nameBn: db.settings.nameBn ?? "", logo: tenant.logo ?? db.settings.logo ?? null, favicon: tenant.favicon ?? db.settings.favicon ?? null, platform: brand.name, status: o.locked ? "closed" : st.status === "live" ? "live" : "draft", theme: o.theme ?? st.published ?? st.draft, menus: st.menus,
    settings: { ...s, accounts: s.accounts && o.accounts, checkout: { cod: s.checkout.cod, online: s.checkout.online && o.online, minOrder: s.checkout.minOrder } },
    categories: db.categories.filter(c => !c.archivedAt).sort((a, b) => a.sort - b.sort).map(c => ({ id: c.id, nameEn: c.nameEn, nameBn: c.nameBn, icon: c.icon ?? "", parentId: c.parentId ?? null, used: cats.has(c.id) })), brands: db.brands.map(b => ({ id: b.id, name: b.name, used: brands.has(b.id) })),
    pages: st.pages.filter(p => p.published).map(p => ({ slug: p.slug, title: p.title, titleBn: p.titleBn ?? null })), canPay: o.online && s.checkout.online, branded: !tenant.overrides.some(x => x.key === "branding.remove_devengine" && x.value === true), paused: o.paused, captchaKey: null, url: "",
  };
}

type S = Record<string, unknown>;
function pick(db: ShopDb, s: SectionInstance): Product[] {
  const set = s.settings as S, all = visibleProducts(db), count = typeof set.count === "number" ? set.count : s.type === "products" ? 8 : 4;
  if (s.type === "flash_sale") return all.filter(p => priceRange(db, p).mrp).slice(0, count);
  if (set.source === "manual") return (Array.isArray(set.ids) ? set.ids : []).map(id => all.find(p => p.id === id)).filter(p => !!p).slice(0, count);
  if (set.source === "category") return all.filter(p => p.categoryId === set.categoryId).slice(0, count);
  if (set.source === "new") return [...all].sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.sku.localeCompare(a.sku)).slice(0, count);
  const sold = bestSellers(db, mockNow()), best = (a: Product, b: Product) => (sold.get(b.id) ?? 0) - (sold.get(a.id) ?? 0);
  if (set.source === "best") return [...all].sort(best).slice(0, count);
  return [...all].sort((a, b) => Number(!!priceRange(db, b).mrp) - Number(!!priceRange(db, a).mrp) || best(a, b)).slice(0, count); // featured: discounts first
}
export const demoHome = (db: ShopDb, home: SectionInstance[]): StoreHome => ({ sections: Object.fromEntries(home.filter(s => !s.hidden && (s.type === "products" || s.type === "flash_sale" || s.type === "menu")).map(s => [s.id, pick(db, s).map(p => toPublic(db, p))])) });
export function demoProducts(db: ShopDb, q: StoreQuery): StoreProducts {
  const all = searchCatalog(db, { q: q.q, cat: q.cat, brand: q.brand, min: q.min, max: q.max, sort: q.sort, inStock: !!q.stock }, mockNow());
  return { items: all.slice((q.page - 1) * STORE_PAGE_SIZE, q.page * STORE_PAGE_SIZE).map(p => toPublic(db, p)), total: all.length, page: q.page, pages: Math.max(1, Math.ceil(all.length / STORE_PAGE_SIZE)) };
}
export function demoProduct(db: ShopDb, slug: string): ProductDetail | null {
  const p = productBySlug(db, slug);
  if (!p) return null;
  const most = (x: Product) => Math.max(0, Math.min(99, stockInfo(db, x, mockNow()).qty));
  return {
    ...toPublic(db, p), description: p.online.description ?? "", options: p.options ?? [], maxQty: p.kind === "variant_parent" ? 0 : most(p), updatedAt: p.updatedAt, related: visibleProducts(db).filter(x => x.categoryId === p.categoryId && x.id !== p.id).slice(0, 4).map(x => toPublic(db, x)),
    variants: variantsOf(db, p).map(v => { const price = storePrice(db, v); return { id: v.id, attributes: v.attributes ?? {}, img: img(v.img), price, mrp: v.mrp && v.mrp > price ? v.mrp : null, stock: stockOf(db, v), max: most(v) }; }),
  };
}
export function demoDelivery(db: ShopDb, q: { district: string; upazila?: string; amount: number }): DeliveryQuote | null {
  if (!db.zones.length) return null;
  const r = chargeFor(db, { district: q.district, upazila: q.upazila ?? "" }, 0.5, q.amount);
  return { charge: r.charge, eta: r.zone.etaText, zone: r.zone.name, zoneBn: r.zone.nameBn };
}
function orderView(o: Order): StoreOrderView {
  const s = o.shipment, pp = o.pendingPayment;
  return {
    orderNo: o.orderNo, token: o.trackToken ?? "", status: o.status, firstName: o.shipTo.name.split(/\s+/)[0], area: [o.shipTo.upazila, o.shipTo.district].filter(Boolean).join(", "), placedAt: o.createdAt, items: o.items.map(l => ({ name: l.nameSnapshot, qty: l.qty, total: l.total })),
    subtotal: o.items.reduce((t, l) => t + l.total, 0), discount: o.discount, deliveryCharge: o.deliveryCharge, total: o.total, paid: o.payment.advance, cod: o.payment.codAmount, steps: publicTimeline(o), courier: s ? { name: courierMeta(s.courier).name, trackingCode: s.trackingCode, url: null } : null,
    payment: o.status === "pending_payment" && pp ? { amount: pp.amount, until: pp.expiresAt, attempts: pp.attempts, lastFailed: pp.attempts > 0 } : null,
  };
}
export const demoOrder = (db: ShopDb, token: string): StoreOrderView | null => { const o = orderByToken(db, token); return o && orderView(o); };

const sessionKey = (t: string) => `devengine_store_session_${t}`;
export type DemoRights = { features: SaleFeatures; online: boolean; limit: OrderLimit };
/** `rights`: what the shop's plan allows right now. */
export function demoClient(tenant: Tenant, rights: () => DemoRights): StoreClient {
  const db = () => shopStore.get(tenant), run = <T extends ShopDb | { db: ShopDb }>(fn: (d: ShopDb, c: { now: Date; by: string }) => T) => runShop(tenant, "storefront", fn);
  const ctx = () => ({ now: mockNow(), by: "storefront" });
  const me = () => { try { return localStorage.getItem(sessionKey(tenant.id))?.replace(/"/g, "") || null; } catch { return null; } };
  const mine = () => me() ?? (() => { throw new StoreError("unauthenticated", "Please sign in."); })();
  let code: { phone: string; code: string } | null = null;
  const found = (o: Order | null) => { if (!o) throw new StoreError("not_found", "Order not found."); return orderView(o); };
  const lines = (items: CartItem[]) => validateCart(db(), items, mockNow());
  return {
    delivery: async q => demoDelivery(db(), q) ?? { charge: 0, eta: "", zone: "", zoneBn: "" },
    cart: async items => lines(items).map(l => {
      const d = db(), parent = l.product?.parentId ? d.products.find(x => x.id === l.product!.parentId) ?? null : l.product, gone = l.issue === "unavailable" && l.unitPrice === 0;
      return { productId: l.item.productId, qty: l.qty, max: l.max, unitPrice: l.unitPrice, issue: l.issue, product: parent && !gone ? { slug: parent.online.slug, nameEn: parent.nameEn, nameBn: parent.nameBn ?? null, img: toPublic(d, parent).img, attributes: l.product?.attributes ?? null } : null };
    }),
    quote: async i => {
      const d = db(), q = quoteCheckout(d, { lines: lines(i.items), district: i.district, upazila: i.upazila, coupon: i.coupon, features: rights().features, pay: i.pay, now: mockNow() }), p = normalizePhone(i.phone), verified = !!p && p === me();
      const rule = checkoutRule(d.store.settings, p ? riskFor(d, p, mockNow()) : null, i.pay), min = d.store.settings.checkout.minOrder;
      return { ...q, zone: i.district ? q.zone : null, coupon: i.coupon ? { ok: !!q.couponOk, reason: null } : null, rule, met: ruleMet(rule, verified, i.pay), verified, underMin: min && q.goods < min ? min : null } satisfies StoreQuote;
    },
    checkout: async i => {
      const r = rights();
      const { order: o } = run(d => placeStoreOrderTx(d, {
        idempotencyKey: i.id, name: i.shipTo.name, phone: i.shipTo.phone, shipTo: { division: divisionOf(i.shipTo.district), district: i.shipTo.district, upazila: i.shipTo.upazila, line: i.shipTo.line }, lines: validateCart(d, i.items, mockNow()), note: i.note, coupon: i.coupon || undefined,
        pay: i.pay, method: "bkash", otpVerified: i.ticket === `demo:${i.shipTo.phone}` || me() === i.shipTo.phone, features: r.features, online: r.online,
      }, ctx(), r.limit));
      return { orderNo: o.orderNo, token: o.trackToken!, status: o.status, payNow: o.pendingPayment?.amount ?? 0 };
    },
    order: async token => found(orderByToken(db(), token)),
    track: async q => found(trackOrder(db(), q.phone, q.orderNo)),
    pay: async () => null,
    otp: async i => { code = { phone: i.phone, code: String(100000 + Math.floor(Math.random() * 900000)) }; return { retryAfter: 30, devCode: code.code }; },
    verify: async i => {
      if (!code || code.phone !== i.phone || code.code !== i.code) throw new StoreError("validation_failed", "That code doesn't match", [{ path: "code", message: "That code doesn't match" }]);
      if (i.purpose === "login") { run(d => storeLoginTx(d, i.phone, ctx())); localStorage.setItem(sessionKey(tenant.id), i.phone); }
      return { ticket: i.purpose === "checkout" ? `demo:${i.phone}` : null };
    },
    logout: async () => localStorage.removeItem(sessionKey(tenant.id)),
    account: async () => {
      const d = db(), phone = me(), acc = phone ? d.store.customers.find(c => c.phone === phone) : null;
      if (!acc) return null;
      const c = acc.customerId ? d.customers.find(x => x.id === acc.customerId) : null;
      return {
        phone: acc.phone, avatar: null, name: c?.nameEn ?? null, nameBn: c?.nameBn ?? null, points: c?.loyaltyPoints ?? null, addresses: acc.addresses.map((a, i) => ({ id: String(i), name: a.name, phone: a.phone, district: a.district, upazila: a.upazila, line: a.line })),
        wishlist: acc.wishlist.flatMap(id => { const p = visibleProducts(d).find(x => x.id === id); return p ? [toPublic(d, p)] : []; }),
        orders: accountOrders(d, acc.phone).filter(o => o.trackToken).map(o => { const steps = publicTimeline(o), s = steps.filter(x => x.done).at(-1) ?? steps[0]; return { orderNo: o.orderNo, token: o.trackToken!, placedAt: o.createdAt, pieces: o.items.reduce((n, l) => n + l.qty, 0), total: o.total, status: o.status, step: { en: s.en, bn: s.bn } }; }),
      };
    },
    wish: async (id, on) => { const p = mine(), has = db().store.customers.find(c => c.phone === p)?.wishlist.includes(id); if (!!has !== on) run(d => toggleWishlistTx(d, p, id)); },
    forget: async id => { run(d => removeAddressTx(d, mine(), Number(id))); },
    visit: async () => { run(d => countVisitTx(d, mockNow())); },
  };
}

// Phase F acceptance rules (docs/phase-F §8) on the storefront data layer.
import { describe, expect, it } from "vitest";
import { buildSeed } from "../mock/seed";
import type { Tenant } from "../types";
import { migrateShop } from "./migrate";
import { expirePendingTx, paymentResultTx } from "./orders";
import { RISK_TEST_NUMBERS } from "./risk";
import { buildShopSeed } from "./seed";
import { reservedQty, sellable } from "./stock";
import {
  accountOrders, checkDomainTx, checkoutRule, orderByToken, placeStoreOrderTx, priceRange, productBySlug, publishTx, quoteCheckout, rollbackTx,
  ruleMet, saveDraftTx, searchCatalog, setDomainTx, stockInfo, storeBranch, storeLoginTx, storePrice, toggleWishlistTx, trackOrder, validateCart,
  variantsOf, visibleProducts, type CartItem, type StoreOrderInput,
} from "./storefront";
import type { ShopDb } from "./types";

const NOW = new Date("2026-12-10T10:00:00Z");
const tenants = buildSeed().tenants;
const T = (slug: string) => tenants.find(t => t.slug === slug) as Tenant;
const ctx = { now: NOW, by: "customer" };
const shops: Record<string, ShopDb> = {};
const shop = (slug: string) => (shops[slug] ??= buildShopSeed(T(slug), NOW));
const features = { promotions: true, coupons: true };
const inStock = (db: ShopDb) => visibleProducts(db).find(p => p.kind === "standard" && p.tracking === "none" && sellable(db, p, storeBranch(db), NOW) >= 4)!;
let k = 0;
const input = (db: ShopDb, extra: Partial<StoreOrderInput> = {}): StoreOrderInput => {
  const p = inStock(db);
  const lines = validateCart(db, [{ productId: p.id, qty: 2, price: storePrice(db, p) }], NOW);
  return { idempotencyKey: `sf${k++}`, name: "Web Buyer", phone: "01755000111", shipTo: { division: "Dhaka", district: "Dhaka", upazila: "Mirpur", line: "House 3, Road 1" }, lines, pay: "cod", otpVerified: true, features, online: true, ...extra };
};

describe("catalogue", () => {
  it("shows only published products, and variant parents instead of their children", () => {
    const db = shop("rang-fashion");
    const vis = visibleProducts(db);
    expect(vis.every(p => p.online.published && !p.archivedAt && !p.parentId)).toBe(true);
    const parent = vis.find(p => p.kind === "variant_parent")!;
    expect(variantsOf(db, parent).length).toBeGreaterThan(1);
    expect(productBySlug(db, parent.online.slug)?.id).toBe(parent.id);
    const hidden = db.products.find(p => !p.online.published && !p.parentId)!;
    expect(productBySlug(db, hidden.online.slug)).toBeUndefined();
  });
  it("a variant parent's stock and price range come from its variants", () => {
    const db = shop("rang-fashion");
    const parent = visibleProducts(db).find(p => p.kind === "variant_parent")!;
    const r = priceRange(db, parent);
    expect(r.min).toBeLessThanOrEqual(r.max);
    expect(stockInfo(db, parent, NOW).qty).toBe(variantsOf(db, parent).reduce((t, c) => t + Math.max(0, sellable(db, c, storeBranch(db), NOW)), 0));
  });
  it("uses the Online price list when there is one", () => {
    const db = shop("selim-electronics");
    const p = inStock(db);
    const withList = { ...db, priceLists: [...db.priceLists, { id: "pl_on", name: "Online", nameBn: "অনলাইন", kind: "online" as const, prices: { [p.id]: p.price - 1000 } }] };
    expect(storePrice(withList, p)).toBe(p.price - 1000);
  });
  it("search, filters and sorting", () => {
    const db = shop("selim-electronics");
    const p = inStock(db);
    expect(searchCatalog(db, { q: p.nameEn.slice(0, 6) }, NOW).some(x => x.id === p.id)).toBe(true);
    const asc = searchCatalog(db, { sort: "price_asc" }, NOW);
    expect(priceRange(db, asc[0]).min).toBeLessThanOrEqual(priceRange(db, asc[asc.length - 1]).min);
    expect(searchCatalog(db, { cat: p.categoryId! }, NOW).every(x => x.categoryId === p.categoryId || db.categories.find(c => c.id === x.categoryId)?.parentId === p.categoryId)).toBe(true);
  });
});

describe("cart", () => {
  it("re-validates price and stock", () => {
    const db = shop("selim-electronics");
    const p = inStock(db);
    const free = sellable(db, p, storeBranch(db), NOW);
    const items: CartItem[] = [{ productId: p.id, qty: 1, price: p.price + 500 }, { productId: p.id, qty: free + 5, price: p.price }, { productId: "nope", qty: 1, price: 1 }];
    const v = validateCart(db, items, NOW);
    expect(v.map(x => x.issue)).toEqual(["price_changed", "reduced", "unavailable"]);
    expect(v[1].qty).toBe(Math.min(99, free));
  });
});

describe("checkout", () => {
  it("quotes the zone charge and the online-only advance", () => {
    const db = shop("selim-electronics");
    const lines = input(db).lines;
    const dhaka = quoteCheckout(db, { lines, district: "Dhaka", upazila: "Mirpur", features, pay: "cod", now: NOW });
    const raj = quoteCheckout(db, { lines, district: "Rajshahi", upazila: "Boalia", features, pay: "cod_advance", now: NOW });
    expect(dhaka.deliveryCharge).toBe(7000);
    expect(raj.deliveryCharge).toBe(13000);
    expect(raj.payNow).toBe(13000);
    expect(raj.cod).toBe(raj.total - 13000);
    expect(quoteCheckout(db, { lines, district: "Dhaka", upazila: "Mirpur", features, pay: "online", now: NOW }).cod).toBe(0);
  });
  it("a high-risk phone must verify by OTP or pay the delivery charge", () => {
    const db = shop("selim-electronics");
    const rule = checkoutRule(db.store.settings, { level: "high" } as never, "cod");
    expect(rule.reason).toBe("risk");
    expect(ruleMet(rule, false, "cod")).toBe(false);
    expect(ruleMet(rule, true, "cod")).toBe(true);
    expect(ruleMet(checkoutRule(db.store.settings, { level: "high" } as never, "cod_advance"), false, "cod_advance")).toBe(true);
    expect(() => placeStoreOrderTx(db, input(db, { phone: RISK_TEST_NUMBERS[2], otpVerified: false }), ctx)).toThrow(/Verify your phone or pay/);
  });
  it("a COD order lands in the inbox as New with source storefront", () => {
    const db = shop("selim-electronics");
    const r = placeStoreOrderTx(db, input(db), ctx);
    expect(r.order).toMatchObject({ source: "storefront", status: "new" });
    expect(r.order.payment.mode).toBe("cod");
    expect(orderByToken(r.db, r.order.orderNo, r.order.trackToken!)?.id).toBe(r.order.id);
    expect(placeStoreOrderTx(r.db, { ...input(db), idempotencyKey: r.order.idempotencyKey }, ctx).order.id).toBe(r.order.id);
  });
  it("an advance is pending until paid, then shows as paid", () => {
    const db = shop("selim-electronics");
    const r = placeStoreOrderTx(db, input(db, { pay: "cod_advance", method: "bkash" }), ctx);
    expect(r.order.status).toBe("pending_payment");
    const pid = r.order.items[0].productId;
    expect(reservedQty(r.db, pid, storeBranch(db))).toBeGreaterThanOrEqual(2);
    const failed = paymentResultTx(r.db, r.order.id, { ok: false, reason: "cancelled" }, ctx);
    expect(failed.orders.find(o => o.id === r.order.id)!.status).toBe("pending_payment");
    const paid = paymentResultTx(failed, r.order.id, { ok: true, trxId: "BK123" }, ctx).orders.find(o => o.id === r.order.id)!;
    expect(paid.status).toBe("new");
    expect(paid.payment).toMatchObject({ mode: "advance_cod", advance: r.order.deliveryCharge, method: "bkash", trxId: "BK123" });
  });
  it("a failed online payment expires after 30 minutes and releases the stock", () => {
    const db = shop("selim-electronics");
    const r = placeStoreOrderTx(db, input(db, { pay: "online", method: "card" }), ctx);
    const pid = r.order.items[0].productId, br = storeBranch(db);
    const before = reservedQty(db, pid, br);
    const late = { now: new Date(NOW.getTime() + 31 * 60000), by: "job" };
    expect(() => paymentResultTx(r.db, r.order.id, { ok: true }, late)).toThrow(/closed/);
    const ex = expirePendingTx(r.db, late);
    expect(ex.expired).toBe(1);
    expect(ex.db.orders.find(o => o.id === r.order.id)!.status).toBe("cancelled");
    expect(reservedQty(ex.db, pid, br)).toBe(before);
  });
  it("a closed store and the minimum order are enforced", () => {
    const db = shop("selim-electronics");
    const closed = { ...db, store: { ...db.store, settings: { ...db.store.settings, closed: { on: true, message: "" } } } };
    expect(() => placeStoreOrderTx(closed, input(db), ctx)).toThrow(/isn't taking orders/);
    const min = { ...db, store: { ...db.store, settings: { ...db.store.settings, checkout: { ...db.store.settings.checkout, minOrder: 100_000_000 } } } };
    expect(() => placeStoreOrderTx(min, input(db), ctx)).toThrow(/minimum/);
  });
});

describe("tracking and accounts", () => {
  it("tracking needs the right phone and order number", () => {
    const db = shop("selim-electronics");
    const r = placeStoreOrderTx(db, input(db), ctx);
    expect(trackOrder(r.db, "+8801755000111", r.order.orderNo)?.id).toBe(r.order.id);
    expect(trackOrder(r.db, "01755000999", r.order.orderNo)).toBeNull();
    expect(trackOrder(r.db, "01755000111", "ORD-NOPE")).toBeNull();
  });
  it("an account sees only its own orders, keeps a wishlist and remembers the address", () => {
    const db = shop("selim-electronics");
    let d = storeLoginTx(db, "01755000111", ctx);
    d = placeStoreOrderTx(d, input(d), ctx).db;
    expect(accountOrders(d, "01755000111").every(o => o.shipTo.phone === "01755000111")).toBe(true);
    expect(accountOrders(d, "01755000111").length).toBeGreaterThan(0);
    d = toggleWishlistTx(d, "01755000111", inStock(d).id);
    const acc = d.store.customers.find(c => c.phone === "01755000111")!;
    expect(acc.wishlist.length).toBe(1);
    expect(acc.addresses[0].district).toBe("Dhaka");
    expect(accountOrders(shop("rang-fashion"), "01755000111")).toEqual([]);
  });
});

describe("theme, domain, seeds", () => {
  it("publish updates the live theme and a rollback restores an older version", () => {
    const db = shop("selim-electronics");
    const old = db.store.published!;
    let d = saveDraftTx(db, { ...db.store.draft, tokens: { ...db.store.draft.tokens, primary: "#123456" } }, ctx);
    expect(d.store.published!.tokens.primary).toBe(old.tokens.primary);
    d = publishTx(d, ctx, "blue");
    expect(d.store.published!.tokens.primary).toBe("#123456");
    d = rollbackTx(d, db.store.versions[db.store.versions.length - 1].id, ctx);
    expect(d.store.published!.tokens.primary).toBe(db.store.versions[db.store.versions.length - 1].doc.tokens.primary);
  });
  it("custom domain goes pending DNS → verifying → SSL → live", () => {
    const db = shop("selim-electronics");
    expect(() => setDomainTx(db, "not a domain", ctx)).toThrow();
    let d = setDomainTx(db, "https://Selim.com.bd/", ctx);
    expect(d.store.domain).toMatchObject({ hostname: "selim.com.bd", status: "pending_dns" });
    for (const s of ["verifying", "ssl", "live"]) { d = checkDomainTx(d, ctx); expect(d.store.domain!.status).toBe(s); }
  });
  it.each(["selim-electronics", "rang-fashion", "shifa-pharmacy"])("%s: the demo store is live with its vertical's theme", slug => {
    const db = shop(slug);
    expect(db.store.status).toBe("live");
    expect(db.store.published?.themeKey).toBe(slug === "selim-electronics" ? "gadget" : slug === "rang-fashion" ? "bou" : "bazaar");
    expect(db.store.versions.length).toBe(2);
    expect(visibleProducts(db).length).toBeGreaterThan(3);
  });
  it("a schema 3 shop gets a draft store", () => {
    const { store: _s, ...rest } = shop("selim-electronics");
    void _s;
    const up = migrateShop({ ...rest, schema: 3 })!;
    expect(up.schema).toBe(6);
    expect(up.store.status).toBe("draft");
    expect(up.store.draft.home.length).toBeGreaterThan(4);
  });
});

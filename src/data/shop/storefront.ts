// The shop's public website (docs/phase-F §5): what is visible, online prices and stock, cart validation, the
// checkout quote and rules (OTP / advance), placing the order through the phase E order engine, tracking,
// customer accounts, and the store's own settings, theme drafts, versions, pages, menus and domain.
import { audit, fail, uid, type Ctx } from "./base";
import type { PromoCtx, SaleFeatures } from "./core";
import { chargeFor, zoneFor } from "./couriers";
import { createOrderTx, fulfilmentBranch, priceOrder, type OrderLimit } from "./orders";
import { riskFor } from "./risk";
import { normalizePhone } from "./smartPaste";
import { sellable } from "./stock";
import { defaultThemeDoc, themeForVertical } from "./themes";
import type {
  AdvanceMethod, MenuItem, Order, PolicyKind, Product, RiskSnapshot, ShipTo, ShopDb, StoreCustomer, StorePage, StoreSettings, StoreState, ThemeDoc,
} from "./types";

const iso = (d: Date) => d.toISOString();
const dhakaDay = (d: Date) => new Date(d.getTime() + 6 * 3600000).toISOString().slice(0, 10);

// ── defaults ─────────────────────────────────────────────────────────────────────
export function defaultStoreSettings(shop: { nameEn: string; phone: string }): StoreSettings {
  const wa = normalizePhone(shop.phone) ?? "";
  return {
    logoText: shop.nameEn, tagline: "Genuine products · Cash on delivery",
    checkout: { cod: true, advanceDeliveryCharge: "risk_based", online: true, otpRequired: "cod_only", minOrder: null, guestCheckout: true },
    accounts: true, whatsapp: wa, messengerUrl: "", phone: shop.phone,
    social: { facebook: "", instagram: "", youtube: "" },
    seo: { title: `${shop.nameEn} | Shop online`, description: `Order from ${shop.nameEn} with cash on delivery anywhere in Bangladesh.`, ogImage: "" },
    pixelId: "", ga4Id: "", closed: { on: false, message: "We're taking a short break. Message us on WhatsApp to order." },
    policies: {
      privacy: "We use your name, phone and address only to deliver your order and contact you about it. We never sell your data.",
      returns: "Unused items in their original packaging can be returned within 7 days. Call or WhatsApp us to arrange it.",
      shipping: "Inside Dhaka 1–2 days, outside Dhaka 2–4 days. The delivery charge is shown at checkout before you order.",
      terms: "Prices include VAT where it applies. Orders are confirmed by phone before they ship.",
    },
  };
}
export function defaultStore(shop: { nameEn: string; phone: string }, vertical: string): StoreState {
  const doc = defaultThemeDoc(themeForVertical(vertical), shop.nameEn);
  return {
    status: "draft", settings: defaultStoreSettings(shop), draft: doc, published: null, versions: [],
    pages: [{ id: uid("pg"), slug: "about", title: "About us", titleBn: "আমাদের সম্পর্কে", body: `${shop.nameEn} sells genuine products with cash on delivery across Bangladesh.\n\nVisit our shop or order here: we confirm every order by phone before it ships.`, published: true, updatedAt: new Date(0).toISOString() }],
    menus: {
      header: [{ id: "m1", label: "Shop", labelBn: "পণ্য", href: "products" }, { id: "m2", label: "Track order", labelBn: "অর্ডার ট্র্যাক", href: "track" }, { id: "m3", label: "About", labelBn: "আমাদের সম্পর্কে", href: "pages/about" }],
      footer: [{ id: "f1", label: "Shipping", labelBn: "ডেলিভারি", href: "policies/shipping" }, { id: "f2", label: "Returns", labelBn: "ফেরত", href: "policies/returns" }, { id: "f3", label: "Privacy", labelBn: "গোপনীয়তা", href: "policies/privacy" }, { id: "f4", label: "Terms", labelBn: "শর্তাবলি", href: "policies/terms" }],
    },
    domain: null, customers: [], visits: {}, draftSavedAt: null,
  };
}

// ── catalogue ────────────────────────────────────────────────────────────────────
export const storeBranch = (db: ShopDb) => fulfilmentBranch(db);
const onlineList = (db: ShopDb) => db.priceLists.find(l => l.kind === "online");
/** Online price: the "Online" price list when the shop has one, else the retail price. */
export const storePrice = (db: ShopDb, p: Product) => onlineList(db)?.prices[p.id] ?? p.price;
export const variantsOf = (db: ShopDb, p: Product) => db.products.filter(c => c.parentId === p.id && !c.archivedAt);
/** Published, not archived, not a variant child (children are shown through their parent). */
export const visibleProducts = (db: ShopDb) => db.products.filter(p => p.online.published && !p.archivedAt && !p.parentId && (p.kind !== "variant_parent" || variantsOf(db, p).length > 0));
export const productBySlug = (db: ShopDb, slug: string) => visibleProducts(db).find(p => p.online.slug === slug);

export type StockState = "in" | "low" | "out";
export function stockInfo(db: ShopDb, p: Product, now: Date): { qty: number; state: StockState } {
  const br = storeBranch(db);
  const qty = p.kind === "variant_parent" ? variantsOf(db, p).reduce((t, c) => t + Math.max(0, Math.min(999, sellable(db, c, br, now))), 0) : Math.max(0, sellable(db, p, br, now));
  if (qty <= 0) return { qty: 0, state: "out" };
  const low = p.reorderLevel ?? 0;
  return { qty, state: qty !== Infinity && low > 0 && qty <= low ? "low" : "in" };
}
export function priceRange(db: ShopDb, p: Product): { min: number; max: number; mrp?: number } {
  if (p.kind !== "variant_parent") return { min: storePrice(db, p), max: storePrice(db, p), mrp: p.mrp && p.mrp > storePrice(db, p) ? p.mrp : undefined };
  const prices = variantsOf(db, p).map(c => storePrice(db, c));
  return { min: Math.min(...prices), max: Math.max(...prices), mrp: p.mrp && p.mrp > Math.min(...prices) ? p.mrp : undefined };
}
/** Units sold per product (parents count their variants) over the last 90 days. */
export function bestSellers(db: ShopDb, now: Date): Map<string, number> {
  const m = new Map<string, number>();
  const from = now.getTime() - 90 * 86400000;
  for (const s of db.sales) {
    if (s.status === "void" || new Date(s.createdAt).getTime() < from) continue;
    for (const l of s.lines) {
      const p = db.products.find(x => x.id === l.productId);
      const key = p?.parentId ?? l.productId;
      m.set(key, (m.get(key) ?? 0) + l.qty);
    }
  }
  return m;
}
export type CatalogQuery = { q?: string; cat?: string; brand?: string; min?: number; max?: number; sort?: "popular" | "new" | "price_asc" | "price_desc"; inStock?: boolean };
export function searchCatalog(db: ShopDb, qy: CatalogQuery, now: Date): Product[] {
  const s = (qy.q ?? "").trim().toLowerCase();
  const sold = qy.sort === "popular" || !qy.sort ? bestSellers(db, now) : null;
  const catIds = qy.cat ? new Set([qy.cat, ...db.categories.filter(c => c.parentId === qy.cat).map(c => c.id)]) : null;
  return visibleProducts(db)
    .filter(p => !s || `${p.nameEn} ${p.nameBn ?? ""} ${p.sku} ${db.brands.find(b => b.id === p.brandId)?.name ?? ""}`.toLowerCase().includes(s))
    .filter(p => !catIds || catIds.has(p.categoryId ?? ""))
    .filter(p => !qy.brand || p.brandId === qy.brand)
    .filter(p => { const r = priceRange(db, p); return (qy.min == null || r.max >= qy.min) && (qy.max == null || r.min <= qy.max); })
    .filter(p => !qy.inStock || stockInfo(db, p, now).state !== "out")
    .sort((a, b) => {
      if (qy.sort === "price_asc") return priceRange(db, a).min - priceRange(db, b).min;
      if (qy.sort === "price_desc") return priceRange(db, b).min - priceRange(db, a).min;
      if (qy.sort === "new") return b.createdAt.localeCompare(a.createdAt);
      return (sold!.get(b.id) ?? 0) - (sold!.get(a.id) ?? 0) || a.nameEn.localeCompare(b.nameEn);
    });
}

// ── cart ─────────────────────────────────────────────────────────────────────────
export type CartItem = { productId: string; qty: number; /** price when it was added: to show "price changed" */ price: number };
export type CartIssue = "price_changed" | "reduced" | "unavailable";
export type CartLineView = { item: CartItem; product: Product | null; unitPrice: number; qty: number; max: number; issue: CartIssue | null };
/** Re-check every line against today's price and stock (on load and at checkout). */
export function validateCart(db: ShopDb, items: CartItem[], now: Date): CartLineView[] {
  return items.map(item => {
    const p = db.products.find(x => x.id === item.productId);
    const parent = p?.parentId ? db.products.find(x => x.id === p.parentId) : p;
    if (!p || p.archivedAt || !parent?.online.published || p.kind === "variant_parent") return { item, product: p ?? null, unitPrice: 0, qty: 0, max: 0, issue: "unavailable" as const };
    const max = Math.max(0, Math.min(99, sellable(db, p, storeBranch(db), now)));
    const unitPrice = storePrice(db, p);
    const qty = Math.min(item.qty, max);
    const issue: CartIssue | null = max === 0 ? "unavailable" : qty < item.qty ? "reduced" : unitPrice !== item.price ? "price_changed" : null;
    return { item, product: p, unitPrice, qty, max, issue };
  });
}

// ── checkout ─────────────────────────────────────────────────────────────────────
export type PayChoice = "cod" | "cod_advance" | "online";
export type CheckoutQuote = {
  lines: { productId: string; name: string; qty: number; unitPrice: number; total: number }[];
  subtotal: number; discount: number; goods: number; vat: number; deliveryCharge: number; total: number;
  zone: { name: string; nameBn: string; eta: string }; promos: { id: string; name: string; amount: number }[]; couponOk: boolean | null;
  /** paid online now: the full total (online) or the delivery charge (COD + advance) */ payNow: number; cod: number;
};
export function quoteCheckout(db: ShopDb, a: { lines: CartLineView[]; district: string; upazila: string; coupon?: string; features: SaleFeatures; pay: PayChoice; now: Date }): CheckoutQuote {
  const ok = a.lines.filter(l => l.product && l.qty > 0);
  const items = ok.map(l => ({ productId: l.product!.id, qty: l.qty, unitPrice: l.unitPrice }));
  const promo: PromoCtx = { now: a.now, coupon: a.coupon?.trim() || null, features: a.features, channel: "online" };
  const pr = items.length ? priceOrder(db, items, 0, promo) : null;
  const weight = Math.max(0.5, ok.reduce((t, l) => t + l.qty, 0) * 0.5);
  const zone = zoneFor(db.zones, { district: a.district, upazila: a.upazila });
  const deliveryCharge = a.district ? chargeFor(db, { district: a.district, upazila: a.upazila }, weight, pr?.subtotal ?? 0).charge : 0;
  const goods = pr?.goods ?? 0;
  const total = goods + deliveryCharge;
  const payNow = a.pay === "online" ? total : a.pay === "cod_advance" ? Math.min(total, deliveryCharge) : 0;
  return {
    lines: (pr?.lines ?? []).map(l => ({ productId: l.productId, name: l.nameSnapshot, qty: l.qty, unitPrice: l.unitPrice, total: l.total })),
    subtotal: pr?.subtotal ?? 0, discount: pr?.discount ?? 0, goods, vat: pr?.priced.vatTotal ?? 0, deliveryCharge, total,
    zone: { name: zone.name, nameBn: zone.nameBn, eta: zone.etaText }, promos: (pr?.priced.promos ?? []).map(p => ({ id: p.id, name: p.name, amount: p.amount })),
    couponOk: a.coupon?.trim() ? !!pr?.priced.coupon : null, payNow, cod: total - payNow,
  };
}

export type CheckoutRule = { otp: boolean; advance: boolean; reason: "" | "always_otp" | "cod_otp" | "always_advance" | "risk" };
/** What this buyer must do before the order is accepted: verify by OTP, pay the delivery charge first, or nothing. */
export function checkoutRule(s: StoreSettings, risk: RiskSnapshot | null, pay: PayChoice): CheckoutRule {
  const c = s.checkout;
  if (pay === "online") return { otp: c.otpRequired === "always", advance: false, reason: c.otpRequired === "always" ? "always_otp" : "" };
  if (pay === "cod" && c.advanceDeliveryCharge === "always") return { otp: false, advance: true, reason: "always_advance" };
  const risky = risk?.level === "high" || risk?.level === "watch";
  if (pay === "cod" && risky && c.advanceDeliveryCharge === "risk_based") return { otp: true, advance: true, reason: "risk" }; // OTP *or* advance
  const otp = c.otpRequired === "always" || (c.otpRequired === "cod_only" && pay !== "cod_advance");
  return { otp, advance: false, reason: otp ? (c.otpRequired === "always" ? "always_otp" : "cod_otp") : "" };
}
/** True when the rule is met: OTP verified, or (for risk) the advance is being paid. */
export function ruleMet(rule: CheckoutRule, otpVerified: boolean, pay: PayChoice): boolean {
  if (rule.reason === "risk") return otpVerified || pay === "cod_advance";
  if (rule.advance && pay === "cod") return false;
  return !rule.otp || otpVerified;
}

export type StoreOrderInput = {
  idempotencyKey: string; name: string; phone: string; shipTo: Omit<ShipTo, "name" | "phone">; lines: CartLineView[]; note?: string; coupon?: string;
  pay: PayChoice; method?: AdvanceMethod; otpVerified: boolean; features: SaleFeatures; online: boolean;
};
export function placeStoreOrderTx(db: ShopDb, i: StoreOrderInput, ctx: Ctx, limit?: OrderLimit): { db: ShopDb; order: Order } {
  const st = db.store;
  if (st.settings.closed.on) fail("state", "The shop isn't taking orders right now");
  const phone = normalizePhone(i.phone) ?? fail("invalid", "Enter a valid mobile number (01XXXXXXXXX)");
  const bad = i.lines.find(l => l.issue === "unavailable" || l.issue === "reduced");
  if (bad) fail("stock", `${bad.product?.nameEn ?? "An item"}: ${bad.issue === "reduced" ? `only ${bad.max} left` : "no longer available"}`);
  if (i.pay === "online" && (!i.online || !st.settings.checkout.online)) fail("payment", "Online payment isn't available");
  if (i.pay !== "online" && !st.settings.checkout.cod) fail("payment", "Cash on delivery isn't available");
  const quote = quoteCheckout(db, { lines: i.lines, district: i.shipTo.district, upazila: i.shipTo.upazila, coupon: i.coupon, features: i.features, pay: i.pay, now: ctx.now });
  if (st.settings.checkout.minOrder && quote.goods < st.settings.checkout.minOrder) fail("invalid", `The minimum order is ৳${(st.settings.checkout.minOrder / 100).toLocaleString("en-IN")}`);
  const rule = checkoutRule(st.settings, riskFor(db, phone, ctx.now), i.pay);
  if (!ruleMet(rule, i.otpVerified, i.pay)) fail("approval", rule.reason === "risk" ? "Verify your phone or pay the delivery charge first" : rule.advance ? "Pay the delivery charge in advance" : "Verify your phone number first");
  const r = createOrderTx(db, {
    idempotencyKey: i.idempotencyKey, source: "storefront", shipTo: { ...i.shipTo, name: i.name, phone }, notes: i.note,
    items: quote.lines.map(l => ({ productId: l.productId, qty: l.qty, unitPrice: l.unitPrice })),
    weightKg: Math.max(0.5, quote.lines.reduce((t, l) => t + l.qty, 0) * 0.5), deliveryCharge: quote.deliveryCharge,
    promo: { now: ctx.now, coupon: i.coupon?.trim() || null, features: i.features, channel: "online" },
    awaitingPayment: quote.payNow > 0 ? { amount: quote.payNow, method: i.method ?? (i.pay === "online" ? "card" : "bkash") } : undefined,
    trackToken: uid("tk").slice(3), verified: i.otpVerified, tags: i.otpVerified ? ["otp_verified"] : [], branchId: storeBranch(db),
  }, ctx, limit);
  // remember the address for a signed-in customer
  let d = r.db;
  const acc = d.store.customers.find(c => c.phone === phone);
  if (acc && !acc.addresses.some(a => a.line === i.shipTo.line && a.district === i.shipTo.district)) {
    d = { ...d, store: { ...d.store, customers: d.store.customers.map(c => (c === acc ? { ...c, customerId: c.customerId ?? r.order.customerId, addresses: [{ ...i.shipTo, name: i.name, phone }, ...c.addresses].slice(0, 5) } : c)) } };
  }
  return { db: d, order: r.order };
}

/** Public tracking: phone + order number must both match (a wrong pair is just "not found"). */
export function trackOrder(db: ShopDb, phone: string, orderNo: string): Order | null {
  const p = normalizePhone(phone);
  const o = db.orders.find(x => x.orderNo.toLowerCase() === orderNo.trim().toLowerCase());
  return p && o && normalizePhone(o.shipTo.phone) === p ? o : null;
}
export const orderByToken = (db: ShopDb, orderNo: string, token: string) => db.orders.find(o => o.orderNo === orderNo && !!o.trackToken && o.trackToken === token) ?? null;
/** The customer-facing steps (no internal notes, no other people). */
export function publicTimeline(o: Order): { key: string; en: string; bn: string; at: string | null; done: boolean }[] {
  const at = (s: string) => o.events.find(e => e.to === s)?.at ?? null;
  const ship = o.shipment;
  const steps = [
    { key: "placed", en: "Order placed", bn: "অর্ডার করা হয়েছে", at: o.createdAt },
    { key: "confirmed", en: "Confirmed", bn: "কনফার্ম হয়েছে", at: at("confirmed") },
    { key: "packed", en: "Packed", bn: "প্যাক হয়েছে", at: at("packed") },
    { key: "shipped", en: ship ? `With the courier (${ship.trackingCode})` : "With the courier", bn: ship ? `কুরিয়ারে (${ship.trackingCode})` : "কুরিয়ারে", at: at("shipped") },
    { key: "out", en: "Out for delivery", bn: "ডেলিভারিতে বের হয়েছে", at: ship?.events.find(e => e.status === "out_for_delivery")?.at ?? null },
    { key: "delivered", en: "Delivered", bn: "ডেলিভারি হয়েছে", at: at("delivered") },
  ];
  if (o.status === "cancelled") return [steps[0], { key: "cancelled", en: "Cancelled", bn: "বাতিল", at: at("cancelled") }].map(s => ({ ...s, done: !!s.at }));
  if (o.status === "returned") return [...steps.slice(0, 4), { key: "returned", en: "Returned to the shop", bn: "দোকানে ফেরত", at: at("returned") }].map(s => ({ ...s, done: !!s.at }));
  if (o.status === "pending_payment") return [{ ...steps[0], en: "Waiting for payment", bn: "পেমেন্টের অপেক্ষায়" }, ...steps.slice(1)].map((s, i) => ({ ...s, done: i === 0 }));
  return steps.map(s => ({ ...s, done: !!s.at }));
}

// ── customer accounts (per shop) ─────────────────────────────────────────────────
export function storeLoginTx(db: ShopDb, phone: string, ctx: Ctx): ShopDb {
  const p = normalizePhone(phone) ?? fail("invalid", "Enter a valid mobile number");
  if (!db.store.settings.accounts) fail("state", "Customer accounts are off");
  const cust = db.customers.find(c => normalizePhone(c.phone) === p);
  const ex = db.store.customers.find(c => c.phone === p);
  const acc: StoreCustomer = ex ? { ...ex, lastLogin: iso(ctx.now), customerId: ex.customerId ?? cust?.id ?? null } : { phone: p, customerId: cust?.id ?? null, wishlist: [], addresses: [], createdAt: iso(ctx.now), lastLogin: iso(ctx.now) };
  return { ...db, store: { ...db.store, customers: ex ? db.store.customers.map(c => (c === ex ? acc : c)) : [acc, ...db.store.customers] } };
}
const updAcc = (db: ShopDb, phone: string, f: (c: StoreCustomer) => StoreCustomer): ShopDb => {
  if (!db.store.customers.some(c => c.phone === phone)) fail("not_found", "Sign in first");
  return { ...db, store: { ...db.store, customers: db.store.customers.map(c => (c.phone === phone ? f(c) : c)) } };
};
export const toggleWishlistTx = (db: ShopDb, phone: string, productId: string): ShopDb =>
  updAcc(db, phone, c => ({ ...c, wishlist: c.wishlist.includes(productId) ? c.wishlist.filter(x => x !== productId) : [productId, ...c.wishlist] }));
export const removeAddressTx = (db: ShopDb, phone: string, index: number): ShopDb => updAcc(db, phone, c => ({ ...c, addresses: c.addresses.filter((_, i) => i !== index) }));
/** This shop's orders for the signed-in phone (another shop's orders are in another shop's data). */
export const accountOrders = (db: ShopDb, phone: string) => db.orders.filter(o => normalizePhone(o.shipTo.phone) === phone).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
export const countVisitTx = (db: ShopDb, now: Date): ShopDb => {
  const k = dhakaDay(now);
  return { ...db, store: { ...db.store, visits: { ...db.store.visits, [k]: (db.store.visits[k] ?? 0) + 1 } } };
};

// ── admin: theme, settings, pages, menus, domain ─────────────────────────────────
const setStore = (db: ShopDb, f: (s: StoreState) => StoreState) => ({ ...db, store: f(db.store) });
export function saveDraftTx(db: ShopDb, doc: ThemeDoc, ctx: Ctx): ShopDb {
  return setStore(db, s => ({ ...s, draft: doc, draftSavedAt: iso(ctx.now) }));
}
export function publishTx(db: ShopDb, ctx: Ctx, note?: string): ShopDb {
  const d = setStore(db, s => ({ ...s, status: "live", published: s.draft, versions: [{ id: uid("tv"), doc: s.draft, at: iso(ctx.now), by: ctx.by, note }, ...s.versions].slice(0, 20) }));
  audit(d, ctx, "store.publish", "theme", { detail: note });
  return d;
}
export function rollbackTx(db: ShopDb, versionId: string, ctx: Ctx): ShopDb {
  const v = db.store.versions.find(x => x.id === versionId) ?? fail("not_found", "Version not found");
  const d = setStore(db, s => ({ ...s, draft: v.doc, published: v.doc, status: "live", versions: [{ id: uid("tv"), doc: v.doc, at: iso(ctx.now), by: ctx.by, note: `Restored the ${v.at.slice(0, 10)} version` }, ...s.versions].slice(0, 20) }));
  audit(d, ctx, "store.rollback", "theme", { detail: v.at });
  return d;
}
export function unpublishTx(db: ShopDb, ctx: Ctx): ShopDb {
  const d = setStore(db, s => ({ ...s, status: "draft" }));
  audit(d, ctx, "store.unpublish", "store");
  return d;
}
export function saveStoreSettingsTx(db: ShopDb, settings: StoreSettings, ctx: Ctx): ShopDb {
  if (!settings.logoText.trim()) fail("invalid", "Enter the store name");
  if (settings.whatsapp && !normalizePhone(settings.whatsapp)) fail("invalid", "Enter a valid WhatsApp number");
  if (!settings.checkout.cod && !settings.checkout.online) fail("invalid", "Keep at least one way to pay");
  const d = setStore(db, s => ({ ...s, settings }));
  audit(d, ctx, "store.settings", "store");
  return d;
}
export function savePageTx(db: ShopDb, p: Omit<StorePage, "id" | "updatedAt"> & { id?: string }, ctx: Ctx): ShopDb {
  const slug = p.slug.trim().toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/^-|-$/g, "");
  if (!p.title.trim() || !slug) fail("invalid", "Enter a title and a link name");
  if (db.store.pages.some(x => x.slug === slug && x.id !== p.id)) fail("duplicate", "Another page uses that link");
  const page: StorePage = { ...p, id: p.id ?? uid("pg"), slug, title: p.title.trim(), updatedAt: iso(ctx.now) };
  return setStore(db, s => ({ ...s, pages: p.id ? s.pages.map(x => (x.id === p.id ? page : x)) : [...s.pages, page] }));
}
export const deletePageTx = (db: ShopDb, id: string): ShopDb => setStore(db, s => ({ ...s, pages: s.pages.filter(x => x.id !== id) }));
export function saveMenusTx(db: ShopDb, menus: { header: MenuItem[]; footer: MenuItem[] }): ShopDb {
  for (const m of [...menus.header, ...menus.footer]) if (!m.label.trim() || !m.href.trim()) fail("invalid", "Every menu item needs a label and a link");
  return setStore(db, s => ({ ...s, menus }));
}
export const POLICY_KINDS: PolicyKind[] = ["shipping", "returns", "privacy", "terms"];

const HOST = /^(?!-)([a-z0-9-]{1,63}\.)+[a-z]{2,}$/;
export function setDomainTx(db: ShopDb, hostname: string, ctx: Ctx): ShopDb {
  const h = hostname.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/\/.*$/, "");
  if (!HOST.test(h)) fail("invalid", "Enter a domain like myshop.com.bd");
  if (h.endsWith("devengine.app")) fail("invalid", "Use your own domain");
  return setStore(db, s => ({ ...s, domain: { hostname: h, status: "pending_dns", token: `devengine-verify=${uid("dv").slice(3)}`, addedAt: iso(ctx.now), checkedAt: null, checks: 0 } }));
}
/** Mock DNS check: each check moves one step (pending DNS → verifying → SSL issuing → live). */
export function checkDomainTx(db: ShopDb, ctx: Ctx): ShopDb {
  const dm = db.store.domain ?? fail("not_found", "Add a domain first");
  const next = dm.status === "pending_dns" ? "verifying" : dm.status === "verifying" ? "ssl" : dm.status === "ssl" ? "live" : dm.status;
  return setStore(db, s => ({ ...s, domain: { ...dm, status: next, checkedAt: iso(ctx.now), checks: dm.checks + 1 } }));
}
export const removeDomainTx = (db: ShopDb): ShopDb => setStore(db, s => ({ ...s, domain: null }));

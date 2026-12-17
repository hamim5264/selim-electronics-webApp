import { Inject, Injectable } from "@nestjs/common";
import { trackingLink } from "@devengine/core/couriers/definition";
import type { OrderStatus } from "@devengine/core/orders";
import { normalizePhone } from "@devengine/core/smartPaste";
import { checkCartLine, checkoutGate, defaultStoreSettings, isWallet, payNowOf, publicSteps, type StoreSettings } from "@devengine/core/storefront";
import type { DraftInput, StoreEventInput } from "@devengine/contracts/growth";
import type { CartInput, CartLine, CheckoutDone, CheckoutInput, QuoteInput, StoreOrderView, StoreQuote, StoreTrackInput } from "@devengine/contracts/storefront";
import { TokenService } from "../../common/auth/token.service.js";
import { AppError } from "../../common/errors/app-error.js";
import { newId } from "../../common/ids.js";
import { TenantDb, type Tx } from "../../db/tenant-db.js";
import { FileStorage } from "../../storage/storage.js";
import { DraftsService } from "../growth/drafts.service.js";
import { readGrowth, storeGrowth } from "../growth/settings.js";
import { TrackingService } from "../growth/tracking.service.js";
import { WalletService } from "../growth/wallet.service.js";
import { OnlineOrders, priceStore } from "../orders/online.service.js";
import { findOrders, parcelOf, readCouriers, type Couriers, type OrderRow } from "../orders/order-view.js";
import { zoneOf } from "../orders/pricing.js";
import { Risk } from "../orders/risk.js";
import { readSettings } from "../shop-settings/shop-settings.service.js";
import { freeOf, itemImage, listShown, readItems, shelfOf, type Item, type Shelf } from "./catalogue.js";
import { reviewable } from "./reviews.js";
import type { Buyer, StoreVisit } from "./store-guard.js";

const KEEP_ADDRESSES = 5;
export const readStore = async (tx: Tx): Promise<StoreSettings | null> => ((await tx.storefront.findFirst({ select: { settings: true } }))?.settings as StoreSettings | undefined) ?? null;
/** "T-shirt (M / Red)" the way the shop's own papers print it. */
const itemName = (i: Item) => { const a = Object.values(i.attributes ?? {}); return i.parent_en && a.length && !i.name_en.includes(a[0]) ? `${i.parent_en} (${a.join(" / ")})` : i.name_en; };
const bad = (message: string, reason: string) => new AppError("validation_failed", message, { reason });

/** From the cart to an order. The browser's prices are only compared: everything is worked out again here. */
@Injectable()
export class CheckoutService {
  constructor(
    @Inject(TenantDb) private readonly db: TenantDb, @Inject(FileStorage) private readonly storage: FileStorage, @Inject(OnlineOrders) private readonly online: OnlineOrders, @Inject(Risk) private readonly risks: Risk, @Inject(TokenService) private readonly tokens: TokenService,
    @Inject(DraftsService) private readonly drafts: DraftsService, @Inject(TrackingService) private readonly tracking: TrackingService, @Inject(WalletService) private readonly wallets: WalletService,
  ) {}

  cart(v: StoreVisit, i: CartInput): Promise<CartLine[]> {
    return this.db.run(async (tx) => {
      const items = await this.items(tx, await shelfOf(tx, v.who, await readSettings(tx, v.tenantId)), i.items);
      return i.items.map((l) => {
        const p = items.get(l.productId), c = checkCartLine(l, p ? { price: Number(p.price), free: freeOf(p) } : null);
        return { productId: l.productId, qty: c.qty, max: c.max, unitPrice: c.unitPrice, issue: c.issue, product: p ? { slug: p.slug, nameEn: p.parent_en ?? p.name_en, nameBn: p.parent_en ? p.parent_bn : p.name_bn, img: itemImage(this.storage, p), attributes: p.attributes } : null };
      });
    });
  }

  quote(v: StoreVisit, i: QuoteInput): Promise<StoreQuote> {
    return this.db.run(async (tx) => {
      const settings = await readSettings(tx, v.tenantId), store = (await readStore(tx)) ?? defaultStoreSettings(settings.business.value), shelf = await shelfOf(tx, v.who, settings), items = await this.items(tx, shelf, i.items);
      const lines = i.items.flatMap((l) => {
        const p = items.get(l.productId), c = checkCartLine(l, p ? { price: Number(p.price), free: freeOf(p) } : null);
        return c.qty > 0 ? [{ productId: l.productId, qty: c.qty, price: c.unitPrice }] : [];
      });
      const phone = normalizePhone(i.phone), verified = !!phone && v.buyer?.phone === phone, now = new Date();
      const customerId = verified ? ((await tx.customer.findFirst({ where: { phone: `+88${phone}` }, select: { id: true } }))?.id ?? null) : null;
      const p = lines.length ? await priceStore(tx, v.who, { items: lines, district: i.district, upazila: i.upazila, coupon: i.coupon, pay: i.pay, ...shelf, customerId, settings, now, lock: false }) : null;
      const risk = phone && v.who.has("delivery.cod_risk") ? await this.risks.of(tx, phone, { network: settings.orders.value.orders.networkSharing, now }) : null;
      const total = p?.total ?? 0, charge = p?.deliveryCharge ?? 0, payNow = payNowOf(i.pay, total, charge), z = i.district ? await zoneOf(tx, i) : null, min = store.checkout.minOrder;
      return {
        lines: (p?.lines ?? []).map((l) => ({ productId: l.productId, name: l.name, qty: l.qty, unitPrice: l.unitPrice, total: l.total })), subtotal: p?.subtotal ?? 0, discount: p?.discount ?? 0, vat: p?.vatTotal ?? 0, deliveryCharge: charge, total, zone: z ? { name: z.name, nameBn: z.nameBn, eta: z.etaText } : null,
        promos: p?.promos ?? [], coupon: i.coupon ? { ok: !!p?.coupon?.valid, reason: p?.coupon?.reason ?? null } : null, payNow, cod: total - payNow, ...checkoutGate(store, risk, i.pay, { verified, payNow, deliveryCharge: charge }), verified, underMin: min && total - charge < min ? min : null,
      };
    });
  }

  async place(v: StoreVisit, i: CheckoutInput, from: { ip?: string; agent?: string } = {}): Promise<CheckoutDone> {
    const { who } = v, phone = i.shipTo.phone;
    const verified = v.buyer?.phone === phone || (!!i.ticket && (await this.proves(i.ticket, v.tenantId, phone)));
    if (v.state.effective.mode !== "full") throw bad("The shop isn't taking orders right now.", "closed");
    let store!: StoreSettings;
    const done = await this.online.place(who, {
      id: i.id, items: i.items, shipTo: i.shipTo, note: i.note, coupon: i.coupon, pay: i.pay, total: i.total, verified,
      check: async (tx, settings) => {
        store = (await readStore(tx)) ?? defaultStoreSettings(settings.business.value);
        if (store.closed.on) throw bad(store.closed.message || "The shop isn't taking orders right now.", "closed");
        if (!store.checkout.guestCheckout && !v.buyer) throw bad("Sign in first to order from this shop.", "sign_in");
        const canPay = who.has("storefront.online_payment") && (await tx.paymentGateway.count()) > 0;
        const g = storeGrowth(await readGrowth(tx), who, settings);
        if (isWallet(i.pay) && !(i.pay === "wallet" ? g.walletFull : g.walletDelivery && store.checkout.cod)) throw bad("Choose another way to pay.", "payment");
        if (!isWallet(i.pay) && (i.pay === "online" ? !store.checkout.online || !canPay : !store.checkout.cod)) throw bad("Choose another way to pay.", "payment");
        if (i.pay === "cod_advance" && !canPay) throw bad("Online payment isn't available. Call the shop to order.", "payment");
        const shelf = await shelfOf(tx, who, settings), items = await this.items(tx, shelf, i.items);
        for (const l of i.items) {
          const p = items.get(l.productId), c = checkCartLine(l, p ? { price: Number(p.price), free: freeOf(p) } : null);
          if (c.issue === "unavailable" || c.issue === "reduced") throw new AppError("out_of_stock", c.issue === "reduced" ? `${itemName(p!)}: only ${c.max} left.` : `${p ? itemName(p) : "An item in your cart"} is no longer available.`, { productId: l.productId, max: c.max });
        }
        return shelf;
      },
      allow: (p, risk, payNow) => {
        if (i.coupon && !p.coupon?.valid) throw new AppError("validation_failed", p.coupon?.reason || "This coupon doesn't work.", [{ path: "coupon", message: "invalid" }]);
        const min = store.checkout.minOrder;
        if (min && p.total - p.deliveryCharge < min) throw bad(`The smallest order is ৳${(min / 100).toLocaleString("en-IN")}.`, "min_order");
        const { rule, met } = checkoutGate(store, risk, i.pay, { verified, payNow, deliveryCharge: p.deliveryCharge });
        if (!met) throw new AppError("approval_required", rule.reason === "risk" ? "Verify your phone number, or pay the delivery charge first." : rule.advance ? "Pay the delivery charge first." : "Verify your phone number first.", { rule });
      },
      also: async (tx, o) => {
        if (isWallet(i.pay) && o.payNow > 0) await this.wallets.write(tx, who, { orderId: o.id, pay: i.pay, total: o.p.total, deliveryCharge: o.p.deliveryCharge, number: await this.wallets.check(tx, o.settings, i.pay, i.wallet) }, i.wallet!);
        await this.drafts.finished(tx, { orderId: o.id, phone, visitor: i.visitor }, o.now);
        const g = await readGrowth(tx), items = o.p.lines.map((l) => ({ id: l.productId, name: l.name, qty: Number(l.qty), price: l.unitPrice }));
        await this.tracking.note(tx, who, g, { event: "Purchase", eventId: o.orderNo, value: o.p.total, items, orderId: o.id, orderNo: o.orderNo }, { ...i.ad, ...from, phone, name: i.shipTo.name }, g.tracking.purchase === "confirmed" || o.status === "pending_payment", o.now);
      },
    });
    if (v.buyer) await this.remember(v.buyer, v.tenantId, i);
    return { orderNo: done.orderNo, token: done.trackToken, status: done.status as OrderStatus, payNow: done.payDue };
  }

  order(token: string): Promise<StoreOrderView> {
    return this.db.run(async (tx) => {
      const [o] = /^[A-Za-z0-9]{16,64}$/.test(token) ? await findOrders(tx, { trackToken: token }, 1) : [];
      if (!o) throw new AppError("not_found", "Order not found.");
      return this.view(tx, o);
    });
  }
  /** Number and order number must belong together; a wrong pair says no more than "not found". */
  track(i: StoreTrackInput): Promise<StoreOrderView> {
    return this.db.run(async (tx) => {
      const phone = normalizePhone(i.phone), [o] = phone ? await findOrders(tx, { phone, orderNo: { equals: i.orderNo.replace(/[%_\\]/g, ""), mode: "insensitive" } }, 1) : [];
      if (!o) throw new AppError("not_found", "We couldn't find an order with this phone number and order number.");
      return this.view(tx, o);
    });
  }

  private async view(tx: Tx, o: OrderRow): Promise<StoreOrderView> {
    const pays = o.status === "pending_payment" ? await tx.paymentSession.findMany({ where: { orderId: o.id }, orderBy: { id: "desc" }, select: { status: true } }) : [];
    const w = await tx.walletPayment.findFirst({ where: { orderId: o.id }, orderBy: [{ at: "desc" }, { id: "desc" }], select: { status: true, method: true, trxId: true } }), reviews = await reviewable(tx, o);
    return { ...orderView(o, pays, await readCouriers(tx)), wallet: w && { state: w.status as "waiting" | "confirmed" | "refused", method: w.method, trxId: w.trxId }, ...(reviews.length ? { reviews } : {}) };
  }
  /** A checkout somebody started: kept for the shop to call back. */
  keep(v: StoreVisit, i: DraftInput, isNew: () => Promise<void>): Promise<void> {
    return this.drafts.keep(v.who, i, async (tx) => {
      const items = await this.items(tx, await shelfOf(tx, v.who, await readSettings(tx, v.tenantId)), i.items);
      return i.items.flatMap((l) => { const p = items.get(l.productId); return p ? [{ productId: l.productId, name: itemName(p), qty: l.qty, price: Number(p.price) }] : []; });
    }, isNew);
  }
  /** Looked at, put in the cart, started the checkout: for the ad networks the shop tells. */
  seen(v: StoreVisit, e: StoreEventInput, from: { ip?: string; agent?: string }): Promise<void> {
    return this.db.run(async (tx) => {
      const g = await readGrowth(tx), shelf = e.productId ? await shelfOf(tx, v.who, await readSettings(tx, v.tenantId)) : null;
      const [p] = shelf ? await listShown(tx, shelf, { ids: [e.productId!], limit: 1 }) : [], item = shelf && !p ? (await this.items(tx, shelf, [{ productId: e.productId! }])).get(e.productId!) : undefined;
      if (e.productId && !p && !item) return;
      const price = Number(p?.min ?? item?.price ?? 0);
      await this.tracking.note(tx, v.who, g, { event: e.name, eventId: e.eventId, value: e.value ?? price, items: e.productId ? [{ id: e.productId, name: p?.name_en ?? itemName(item!), qty: 1, price }] : [], group: p?.kind === "variant_parent" }, { fbp: e.fbp, fbc: e.fbc, ttp: e.ttp, ttclid: e.ttclid, url: e.url, ...from });
    });
  }
  private async items(tx: Tx, shelf: Shelf, l: { productId: string }[]): Promise<Map<string, Item>> {
    return new Map((await readItems(tx, shelf, { ids: l.map((x) => x.productId) })).map((x) => [x.id, x]));
  }
  private async proves(ticket: string, tenantId: string, phone: string): Promise<boolean> {
    const t = await this.tokens.verify(ticket, "store_otp").catch(() => null);
    if (!t) throw new AppError("approval_required", "The phone check ran out. Ask for a new code.", { rule: { otp: true, advance: false, reason: "cod_otp" } });
    return t.sub === phone && t.sid === tenantId;
  }
  private async remember(b: Buyer, tenantId: string, i: CheckoutInput): Promise<void> {
    const { name, phone, division, district, upazila, line } = i.shipTo, at = { storeCustomerId: b.id, phone, district, upazila, line };
    await this.db.run(async (tx) => {
      await tx.storeAddress.upsert({ where: { tenantId_storeCustomerId_phone_district_upazila_line: { tenantId, ...at } }, create: { id: newId(), tenantId, ...at, name, division }, update: { name, usedAt: new Date() } });
      const old = await tx.storeAddress.findMany({ where: { storeCustomerId: b.id }, orderBy: [{ usedAt: "desc" }, { id: "desc" }], skip: KEEP_ADDRESSES, select: { id: true } });
      if (old.length) await tx.storeAddress.deleteMany({ where: { id: { in: old.map((x) => x.id) } } });
    });
  }
}

/** For anyone with the link: what was bought and where it is, but no phone number and no street. */
export function orderView(o: OrderRow, pays: { status: string }[], couriers: Couriers): StoreOrderView {
  const p = parcelOf(o), d = p && couriers.get(p.courier), code = p?.trackingCode ?? p?.consignmentId ?? "", iso = (x: Date) => x.toISOString();
  return {
    orderNo: o.orderNo, token: o.trackToken, status: o.status as OrderStatus, firstName: o.name.split(/\s+/)[0], area: [o.upazila, o.district].filter(Boolean).join(", "), placedAt: iso(o.createdAt), items: o.lines.map((l) => ({ name: l.name, qty: Number(l.qty), total: Number(l.total) })),
    subtotal: Number(o.subtotal), discount: Number(o.discount), deliveryCharge: Number(o.deliveryCharge), total: Number(o.total), paid: Number(o.advance), cod: Number(o.codAmount) - (o.status === "pending_payment" ? Number(o.payDue) : 0),
    steps: publicSteps({ status: o.status as OrderStatus, createdAt: iso(o.createdAt), events: o.events.filter((e) => e.kind === "status").map((e) => ({ to: e.to as OrderStatus, at: iso(e.at) })), parcel: p ? { trackingCode: code, events: p.events.map((e) => ({ status: e.status, at: iso(e.at) })) } : null }),
    courier: p ? { name: p.courier === "manual" ? "" : (d?.name ?? p.courier), trackingCode: code, url: d ? trackingLink(d, { trackingCode: code, consignmentId: p.consignmentId ?? "" }) : null } : null,
    payment: o.status === "pending_payment" && o.payUntil ? { amount: Number(o.payDue), until: iso(o.payUntil), attempts: pays.length, lastFailed: ["failed", "cancelled"].includes(pays[0]?.status ?? "") } : null,
  };
}
export const latestStep = (v: StoreOrderView) => { const s = v.steps.filter((x) => x.done).at(-1) ?? v.steps[0]; return { en: s.en, bn: s.bn }; };

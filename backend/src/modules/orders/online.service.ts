import { Inject, Injectable } from "@nestjs/common";
import { PAYMENT_MINUTES, type AdvanceMethod, type RiskSnapshot } from "@devengine/core/orders";
import { cartWeight, isWallet, payNowOf, type PayChoice } from "@devengine/core/storefront";
import type { ShipToInput } from "@devengine/contracts/orders";
import type { ShopSettingsView } from "@devengine/contracts/shop-settings";
import { AppError } from "../../common/errors/app-error.js";
import { newId } from "../../common/ids.js";
import { nextBranchNumber } from "../../db/doc-number.js";
import { TenantDb, type JsonInput, type Tx } from "../../db/tenant-db.js";
import { setUsage } from "../../db/usage.js";
import { newToken } from "../khata/messages.service.js";
import { promoContext } from "../promotions/offers.js";
import { loadGoods, stockOf } from "../sales/goods.js";
import { readSettings } from "../shop-settings/shop-settings.service.js";
import { auditAs, type Who } from "../tenancy/who.js";
import { heldBy, hold, letGo, openBook } from "./holding.js";
import { findOrders, type OrderRow } from "./order-view.js";
import { OrdersService, TX, ordersThisMonth } from "./orders.service.js";
import { lockOrder, note } from "./parcels.js";
import { orderNotice } from "@devengine/core/notices";
import { Notices } from "../notices/notices.service.js";
import { priceOrder, type PricedOrder } from "./pricing.js";
import { Risk } from "./risk.js";

export type StoreItems = { productId: string; qty: number; price: number }[];
export type StorePricing = { items: StoreItems; district: string; upazila: string; coupon: string; pay: PayChoice; listId: string | null; branchId: string; customerId: string | null; settings: ShopSettingsView; now: Date; lock: boolean; total?: number };
export type OnlineOrder = {
  id: string; items: StoreItems; shipTo: ShipToInput; note?: string; coupon: string; pay: PayChoice; total: number; /** the phone number was proved with a code */ verified: boolean;
  /** where it is packed and at which prices; also the place to refuse: stock, rules, minimum order */ check: (tx: Tx, settings: ShopSettingsView) => Promise<{ branchId: string; listId: string | null }>;
  allow: (p: PricedOrder, risk: RiskSnapshot | null, payNow: number) => void;
  /** what else belongs to this order, in its own transaction: if it throws, there is no order */ also?: (tx: Tx, o: { id: string; orderNo: string; p: PricedOrder; payNow: number; status: string; settings: ShopSettingsView; now: Date }) => Promise<void>;
};
export type Placed = { id: string; orderNo: string; trackToken: string; status: string; payDue: number };
const placed = (o: OrderRow): Placed => ({ id: o.id, orderNo: o.orderNo, trackToken: o.trackToken, status: o.status, payDue: o.status === "pending_payment" ? Number(o.payDue) : 0 });

/** What a cart on the website costs: online prices, online offers, the zone's delivery charge. */
export async function priceStore(tx: Tx, who: Who, i: StorePricing): Promise<PricedOrder> {
  const promo = await promoContext(tx, who, { customerId: i.customerId, group: null, coupon: i.coupon || null, channel: "online", now: i.now, lock: i.lock });
  const pieces = i.items.reduce((n, l) => n + l.qty, 0);
  return priceOrder(tx, who, {
    items: i.items.map((l) => ({ productId: l.productId, qty: l.qty, unitPrice: l.price, priceOverride: false })), discount: 0, deliveryCharge: null, weightKg: cartWeight(pieces), advance: 0, method: null, trxId: undefined, total: i.total,
  }, { shipTo: { district: i.district, upazila: i.upazila }, branchId: i.branchId, customerId: i.customerId, settings: i.settings, store: { listId: i.listId, promo } });
}

/**
 * Orders customers place themselves. Locks in the same order as everywhere: stock → limited offers → a document number.
 * One that is paid online holds its stock for half an hour; only the gateway's confirmation makes it an order to pack.
 */
@Injectable()
export class OnlineOrders {
  constructor(@Inject(TenantDb) private readonly db: TenantDb, @Inject(OrdersService) private readonly orders: OrdersService, @Inject(Risk) private readonly risks: Risk, @Inject(Notices) private readonly notices: Notices) {}

  async place(who: Who, i: OnlineOrder): Promise<Placed> {
    let branchId: string | null = null;
    const done = await this.db.run(async (tx): Promise<Placed> => {
      await tx.$queryRaw`select pg_advisory_xact_lock(hashtextextended(${`order:${i.id}`}, 0))::text`;
      const [again] = await findOrders(tx, { id: i.id }, 1);
      if (again) return placed(again);
      const now = new Date();
      await this.orders.withinPlan(tx, who, now);
      const settings = await readSettings(tx, who.tenantId), s = settings.orders.value.orders;
      const at = await i.check(tx, settings);
      const wantsHold = i.pay === "online" || i.pay === "cod_advance", goods = wantsHold ? await loadGoods(tx, i.items.map((l) => l.productId)) : null;
      const book = goods ? await openBook(tx, who, at.branchId, i.items.flatMap((l) => stockOf(goods, l.productId)).map((productId) => ({ productId, qty: 0 }))) : null;
      const customerId = await this.orders.customer(tx, who, i.shipTo, null);
      const p = await priceStore(tx, who, { ...i, ...at, district: i.shipTo.district, upazila: i.shipTo.upazila, customerId, settings, now, lock: true });
      const risk = who.has("delivery.cod_risk") ? await this.risks.of(tx, i.shipTo.phone, { network: s.networkSharing, now }) : null;
      const payNow = payNowOf(i.pay, p.total, p.deliveryCharge);
      i.allow(p, risk, payNow);
      if (book && payNow > 0) hold(book, at.branchId, p.lines.flatMap((l) => l.stock), settings);
      await book?.close();
      // Sent to the shop's own number: nobody but the shop can see it, so the order waits until it has looked.
      const toCheck = payNow > 0 && isWallet(i.pay), gateway = payNow > 0 && !toCheck;
      const held = payNow === 0 && s.autoHoldHigh && risk?.level === "high";
      const status = gateway ? "pending_payment" : held || toCheck ? "on_hold" : "new";
      const advance = s.advanceAbove !== null && payNow === 0 && p.payment.codAmount > s.advanceAbove;
      const orderNo = await nextBranchNumber(tx, who.tenantId, "order", at.branchId, now);
      const trackToken = newToken();
      await tx.order.create({
        data: {
          id: i.id, tenantId: who.tenantId, orderNo, source: "storefront", customerId, branchId: at.branchId, ...this.orders.columns({ shipTo: i.shipTo, notes: i.note, weightKg: cartWeight(i.items.reduce((n, l) => n + l.qty, 0)) }, p, orderNo), status, holdFrom: held || toCheck ? "new" : null,
          tags: [...(i.verified ? ["otp_verified"] : []), ...(advance ? ["needs_advance"] : []), ...(toCheck ? ["check_payment"] : [])], risk: (risk ?? undefined) as JsonInput | undefined, riskLevel: risk?.level ?? null, trackToken, byId: null, byName: who.name,
          payDue: BigInt(gateway ? payNow : 0), payUntil: gateway ? new Date(now.getTime() + PAYMENT_MINUTES * 60_000) : null,
        },
      });
      await this.orders.saveLines(tx, who, i.id, p);
      const offers = p.promos.filter((x) => !x.id.startsWith("group:"));
      if (offers.length) await tx.promotionRedemption.createMany({ data: offers.map((x) => ({ tenantId: who.tenantId, promotionId: x.id, orderId: i.id, customerId, amount: BigInt(x.amount), at: now })) });
      await note(tx, who, i, { from: null, to: gateway ? "pending_payment" : "new" });
      if (held) await note(tx, who, i, { from: "new", to: "on_hold", note: "Held automatically: high COD risk" });
      if (toCheck) await note(tx, who, i, { from: "new", to: "on_hold", note: "Waits until the payment is checked" });
      await i.also?.(tx, { id: i.id, orderNo, p, payNow, status, settings, now });
      await setUsage(tx, who.tenantId, "limit.orders_month", await ordersThisMonth(tx, now));
      await auditAs(tx, who, "order.create", `order:${i.id}`, { orderNo, source: "storefront", total: p.total, risk: risk?.level ?? null, payNow });
      if (status === "new" || toCheck) await this.notices.raise(tx, who.tenantId, orderNotice({ id: i.id, orderNo, name: i.shipTo.name, total: p.total }), { branchId: at.branchId, now });
      branchId = at.branchId;
      return { id: i.id, orderNo, trackToken, status, payDue: gateway ? payNow : 0 };
    }, TX);
    if (branchId) this.orders.tell(who.tenantId, "order.created", { id: done.id, branchId });
    return done;
  }

  /**
   * The gateway confirmed the money. Runs in the payment's transaction. `risky`: the gateway asks to look at the buyer
   * first, so the order waits. Returns false when the order was cancelled or expired meanwhile: the shop pays it back.
   */
  async paid(tx: Tx, who: Who, orderId: string, p: { amount: number; method: AdvanceMethod; trxId: string; risky: boolean }): Promise<{ ok: boolean; order: OrderRow }> {
    const o = await lockOrder(tx, who, orderId);
    if (o.status !== "pending_payment") {
      await tx.orderEvent.create({ data: { id: newId(), tenantId: who.tenantId, orderId, kind: "comment", byName: who.name, note: `The customer paid ৳${(p.amount / 100).toFixed(2)} (${p.trxId}) after this order was ${o.status === "cancelled" ? "cancelled" : "settled"}. Pay it back, or take the order again.` } });
      await tx.order.update({ where: { id: orderId }, data: { tags: [...o.tags.filter((t) => t !== "refund_due"), "refund_due"] } });
      return { ok: false, order: o };
    }
    const stock = heldBy(o.lines), book = await openBook(tx, who, o.branchId, stock);
    letGo(book, o.branchId, stock);
    await book.close();
    await tx.order.update({
      where: { id: orderId }, data: { status: p.risky ? "on_hold" : "new", holdFrom: p.risky ? "new" : null, payUntil: null, advance: BigInt(p.amount), codAmount: o.total - BigInt(p.amount), payMethod: p.method, trxId: p.trxId },
    });
    await note(tx, who, o, { from: "pending_payment", to: "new", note: "Paid online" });
    if (p.risky) await note(tx, who, o, { from: "new", to: "on_hold", note: "The payment gateway marked this payment as risky: check it before sending the goods" });
    await auditAs(tx, who, "order.paid", `order:${orderId}`, { orderNo: o.orderNo, amount: p.amount, method: p.method, risky: p.risky });
    await this.notices.raise(tx, who.tenantId, orderNotice({ id: orderId, orderNo: o.orderNo, name: o.name, total: Number(o.total) }), { branchId: o.branchId });
    return { ok: true, order: o };
  }

  /** Nobody paid in time: the goods are free again. */
  async expire(who: Who, orderId: string): Promise<boolean> {
    try {
      await this.orders.cancel(who, orderId, "Not paid in time", "pending_payment");
      return true;
    } catch (e) {
      if (e instanceof AppError) return false; // paid or cancelled a moment ago
      throw e;
    }
  }
}

import { Inject, Injectable } from "@nestjs/common";
import type { WalletInput, WalletPaymentQuery, WalletPaymentView } from "@devengine/contracts/growth";
import type { OrderDone } from "@devengine/contracts/orders";
import { payNowOf, type PayChoice } from "@devengine/core/storefront";
import { AppError } from "../../common/errors/app-error.js";
import { newId } from "../../common/ids.js";
import { isUniqueClash } from "../../db/errors.js";
import { TenantDb, type Tx } from "../../db/tenant-db.js";
import { OrdersService } from "../orders/orders.service.js";
import { note, without } from "../orders/parcels.js";
import type { ShopSettingsView } from "@devengine/contracts/shop-settings";
import { auditAs, inScope, type Who } from "../tenancy/who.js";
import { readGrowth, walletNumbers } from "./settings.js";

const USED = () => new AppError("already_exists", "This TrxID was already used for an order. Check the number, or call the shop.", [{ path: "wallet.trxId", message: "invalid" }]);

/** Money a buyer sent to the shop's own bKash, Nagad or Rocket number. Nobody can look it up for the shop: it looks itself and says yes or no. */
@Injectable()
export class WalletService {
  constructor(@Inject(TenantDb) private readonly db: TenantDb, @Inject(OrdersService) private readonly orders: OrdersService) {}

  /** May this be paid like this? Returns the number the money has to be at. */
  async check(tx: Tx, settings: ShopSettingsView, pay: PayChoice, w: WalletInput | undefined): Promise<string> {
    const g = await readGrowth(tx), to = w && walletNumbers(settings).find((n) => n.method === w.method);
    if (!w) throw new AppError("validation_failed", "Type the TrxID of the money you sent.", [{ path: "wallet.trxId", message: "invalid" }]);
    if (!to || !(pay === "wallet" ? g.wallet.full : g.wallet.delivery)) throw new AppError("validation_failed", "Choose another way to pay.", { reason: "payment" });
    // Also one that somebody of the shop typed into an order.
    if ((await tx.walletPayment.count({ where: { trxId: w.trxId, status: { not: "refused" } } })) || (await tx.order.count({ where: { trxId: { equals: w.trxId, mode: "insensitive" }, status: { not: "cancelled" } } }))) throw USED();
    return to.number;
  }
  /** In the order's own transaction: two orders with one TrxID can't both get in. */
  async write(tx: Tx, who: Who, o: { orderId: string; pay: PayChoice; total: number; deliveryCharge: number; number: string }, w: WalletInput): Promise<void> {
    try {
      await tx.walletPayment.create({ data: { id: newId(), tenantId: who.tenantId, orderId: o.orderId, method: w.method, number: o.number, trxId: w.trxId, sender: w.sender, amount: BigInt(payNowOf(o.pay, o.total, o.deliveryCharge)) } });
    } catch (e) {
      throw isUniqueClash(e) ? USED() : e;
    }
  }

  list(who: Who, q: WalletPaymentQuery): Promise<WalletPaymentView[]> {
    return this.db.run(async (tx) => {
      const rows = await tx.walletPayment.findMany({ where: { ...(q.status ? { status: q.status } : {}), ...(q.orderId ? { orderId: q.orderId } : {}), order: inScope(who) }, include: { order: { select: { orderNo: true, name: true, phone: true, total: true } } }, orderBy: [{ at: "desc" }, { id: "desc" }], take: 200 });
      return rows.map((p) => ({
        id: p.id, orderId: p.orderId, orderNo: p.order.orderNo, name: p.order.name, phone: p.order.phone, method: p.method as WalletPaymentView["method"], number: p.number, trxId: p.trxId, sender: p.sender, amount: Number(p.amount), orderTotal: Number(p.order.total),
        status: p.status as WalletPaymentView["status"], reason: p.reason, by: p.byName, at: p.at.toISOString(), decidedAt: p.decidedAt?.toISOString() ?? null,
      }));
    });
  }

  /** The order is locked first, so two people can't both decide. */
  private async decide(who: Who, id: string, f: (tx: Tx, o: Parameters<Parameters<OrdersService["change"]>[2]>[1], p: { id: string; amount: bigint; method: string; trxId: string }) => Promise<void>, to: "confirmed" | "refused", reason: string | null): Promise<OrderDone> {
    const at = await this.db.run((tx) => tx.walletPayment.findFirst({ where: { id, order: inScope(who) }, select: { orderId: true } }));
    if (!at) throw new AppError("not_found", "Payment not found.");
    return this.orders.change(who, at.orderId, async (tx, o, now) => {
      const p = await tx.walletPayment.findFirstOrThrow({ where: { id } });
      if (p.status === to) return null; // pressed twice
      if (p.status !== "waiting") throw new AppError("version_conflict", p.status === "confirmed" ? "This payment was already confirmed." : "This payment was already refused.");
      await tx.walletPayment.update({ where: { id }, data: { status: to, reason, byId: who.userId, byName: who.name, decidedAt: now } });
      await f(tx, o, p);
      await auditAs(tx, who, `order.wallet_${to}`, `order:${o.id}`, { orderNo: o.orderNo, amount: Number(p.amount), method: p.method });
      return null;
    });
  }

  confirm(who: Who, id: string): Promise<OrderDone> {
    return this.decide(who, id, async (tx, o, p) => {
      const tags = without(o.tags, "check_payment", "needs_advance");
      if (o.status === "cancelled") {
        // The money did come, but the order is gone: it has to go back.
        await tx.order.update({ where: { id: o.id }, data: { tags: [...without(tags, "refund_due"), "refund_due"] } });
        return;
      }
      const advance = p.amount > o.total ? o.total : p.amount, go = o.status === "on_hold" && o.tags.includes("check_payment");
      await tx.order.update({ where: { id: o.id }, data: { tags, advance, codAmount: o.total - advance, payMethod: p.method, trxId: p.trxId, ...(go ? { status: o.holdFrom!, holdFrom: null } : {}) } });
      if (go) await note(tx, who, o, { from: "on_hold", to: o.holdFrom!, note: `Payment checked: ${p.trxId}` });
    }, "confirmed", null);
  }

  /** The money isn't there. The order waits on hold, as cash on delivery, for the shop to call. */
  refuse(who: Who, id: string, reason: string | undefined): Promise<OrderDone> {
    return this.decide(who, id, async (tx, o, p) => {
      const tags = without(o.tags, "check_payment", "needs_advance");
      await tx.order.update({ where: { id: o.id }, data: { tags: o.status === "cancelled" ? tags : [...tags, "needs_advance"] } });
      await tx.orderEvent.create({ data: { id: newId(), tenantId: who.tenantId, orderId: o.id, kind: "comment", byName: who.name, note: `Payment not found: ${p.trxId}${reason ? `. ${reason}` : ""}` } });
    }, "refused", reason ?? null);
  }
}

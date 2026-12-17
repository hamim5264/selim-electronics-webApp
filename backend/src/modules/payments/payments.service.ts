import { noteProblem } from "../../common/errors/problems.js";
import { Inject, Injectable, Logger } from "@nestjs/common";
import type { PayStart } from "@devengine/contracts/storefront";
import type { GatewayInput, GatewayView } from "@devengine/contracts/online-store";
import { newOpaqueToken } from "../../common/crypto/tokens.js";
import { AppError } from "../../common/errors/app-error.js";
import { newId } from "../../common/ids.js";
import { ENV, type Env } from "../../config/env.js";
import { TenantDb, type JsonInput, type Tx } from "../../db/tenant-db.js";
import { TenantVault } from "../couriers/vault.js";
import { newToken } from "../khata/messages.service.js";
import { OnlineOrders } from "../orders/online.service.js";
import { OrdersService } from "../orders/orders.service.js";
import { readSettings } from "../shop-settings/shop-settings.service.js";
import { EntitlementsService } from "../tenancy/entitlements.service.js";
import { auditAs, storeWho, type Who } from "../tenancy/who.js";
import { SslCommerz, type Keys, type Verdict } from "./sslcommerz.js";

const SECRET = "gateway:sslcommerz";
const MAX_TRIES = 10, MIN = 60_000;
/** A gateway that doesn't answer can't say whether somebody paid: the order waits this long for it. */
const GIVE_UP_MS = 6 * 60 * MIN;
type Gateway = NonNullable<Awaited<ReturnType<Tx["paymentGateway"]["findFirst"]>>>;
export const gatewayView = (g: Gateway | null): GatewayView | null => (g ? { storeId: g.storeId, sandbox: g.sandbox, connectedAt: g.connectedAt.toISOString() } : null);
export type Settled = "paid" | "late" | "open";

/**
 * Online payments of a shop through its own SSLCommerz store (design §11.1). Money counts only after the gateway's
 * validation API said so to this server, with our reference, the right amount and in taka. Redirects and reports are
 * just a hint to go and ask.
 */
@Injectable()
export class PaymentsService {
  private readonly log = new Logger("Payments");

  constructor(
    @Inject(TenantDb) private readonly db: TenantDb, @Inject(TenantVault) private readonly vault: TenantVault, @Inject(SslCommerz) private readonly ssl: SslCommerz, @Inject(OnlineOrders) private readonly online: OnlineOrders,
    @Inject(OrdersService) private readonly orders: OrdersService, @Inject(EntitlementsService) private readonly entitlements: EntitlementsService, @Inject(ENV) private readonly env: Env,
  ) {}

  // ── the shop's keys ───────────────────────────────────────────────────────────────────
  async connect(who: Who, i: GatewayInput): Promise<GatewayView> {
    const old = i.password ? null : await this.db.run((tx) => this.vault.get<{ password: string }>(tx, who.tenantId, SECRET));
    const password = i.password || old?.password;
    if (!password) throw new AppError("validation_failed", "Enter the store password.", [{ path: "password", message: "required" }]);
    await this.ssl.test({ storeId: i.storeId, password, sandbox: i.sandbox });
    return this.db.run(async (tx) => {
      await this.vault.put(tx, who.tenantId, SECRET, { password });
      const data = { storeId: i.storeId, sandbox: i.sandbox, connectedAt: new Date() };
      const g = await tx.paymentGateway.upsert({ where: { tenantId: who.tenantId }, create: { tenantId: who.tenantId, hookToken: newOpaqueToken(), ...data }, update: data });
      await auditAs(tx, who, "store.gateway_connect", "gateway:sslcommerz", { sandbox: i.sandbox });
      return gatewayView(g)!;
    });
  }
  disconnect(who: Who): Promise<void> {
    return this.db.run(async (tx) => {
      if (await tx.order.count({ where: { status: "pending_payment" } })) throw new AppError("validation_failed", "A customer is paying right now. Try again in half an hour, or turn online payment off in the store's settings first.", { reason: "paying" });
      await this.vault.remove(tx, who.tenantId, SECRET);
      const { count } = await tx.paymentGateway.deleteMany({ where: { tenantId: who.tenantId } });
      if (count) await auditAs(tx, who, "store.gateway_disconnect", "gateway:sslcommerz");
    });
  }
  private async keys(tx: Tx, tenantId: string): Promise<{ g: Gateway; k: Keys }> {
    const g = await tx.paymentGateway.findFirst(), s = g && (await this.vault.get<{ password: string }>(tx, tenantId, SECRET));
    if (!g || !s) throw new AppError("unavailable", "Online payment isn't available at this shop right now.");
    return { g, k: { storeId: g.storeId, password: s.password, sandbox: g.sandbox } };
  }

  // ── paying ────────────────────────────────────────────────────────────────────────────
  /** A payment page for an order that waits for its money. Every try gets a reference of its own. */
  async start(tenantId: string, slug: string, orderToken: string): Promise<PayStart> {
    const now = new Date();
    const s = await this.db.runAs(tenantId, async (tx) => {
      const found = await tx.order.findFirst({ where: { trackToken: orderToken }, select: { id: true } });
      if (!found) throw new AppError("not_found", "Order not found.");
      await tx.$queryRaw`select id from orders where id = ${found.id}::uuid for update`;
      const o = await tx.order.findFirstOrThrow({ where: { id: found.id }, include: { lines: { orderBy: { pos: "asc" } }, payments: true } });
      if (o.status !== "pending_payment" || !o.payUntil || o.payUntil <= now) throw new AppError("validation_failed", "This order isn't waiting for a payment any more.", { reason: "status" });
      if (o.payments.length >= MAX_TRIES) throw new AppError("rate_limited", "Too many tries for this order. Please order again or call the shop.");
      const { g, k } = await this.keys(tx, tenantId);
      const tranId = `DE${newToken()}`;
      const row = await tx.paymentSession.create({ data: { id: newId(), tenantId, orderId: o.id, tranId, amount: o.payDue } });
      const email = (await readSettings(tx, tenantId)).business.value.business.email || `no-reply@${this.env.STORE_DOMAIN === "localhost" ? "example.com" : this.env.STORE_DOMAIN}`;
      return { row, k, hook: g.hookToken, o, email };
    });
    const base = `${this.env.API_ORIGIN.replace(/\/+$/, "")}/api/v1`, { o } = s;
    let r: Awaited<ReturnType<SslCommerz["start"]>>;
    try {
      r = await this.ssl.start(s.k, {
        tranId: s.row.tranId, amount: Number(s.row.amount), returnUrl: `${base}/store/${slug}/payments/${s.row.tranId}/return`, ipnUrl: `${base}/hooks/sslcommerz/${s.hook}`, product: o.lines.map((l) => l.name).join(", "), pieces: Math.max(1, Math.ceil(o.lines.reduce((n, l) => n + Number(l.qty), 0))),
        customer: { name: o.name, phone: o.phone, email: s.email, address: o.line, city: o.district },
      });
    } catch (e) {
      await this.end(tenantId, s.row.id, "failed", "unreachable");
      throw e;
    }
    if ("url" in r) return r;
    await this.end(tenantId, s.row.id, "failed", r.problem);
    this.log.warn({ tenantId, session: s.row.id }, "the gateway refused to start a payment");
    throw new AppError("unavailable", "The payment page couldn't be opened. Try again, or choose another way to pay.");
  }

  /**
   * Finds out what became of a payment and books it, once, however often and from wherever this is called. `valId`: the
   * confirmation number somebody claims; without it the gateway is asked by our own reference.
   */
  async settle(tenantId: string, tranId: string, valId: string | null): Promise<Settled> {
    const s = await this.db.runAs(tenantId, async (tx) => {
      const row = await tx.paymentSession.findFirst({ where: { tranId } });
      if (!row) throw new AppError("not_found", "Payment not found.");
      return { row, k: row.status === "paid" || row.status === "late" ? null : (await this.keys(tx, tenantId)).k };
    });
    if (!s.k) return s.row.status as Settled;
    let v: Verdict | null = null;
    if (valId) {
      v = await this.ssl.validate(s.k, valId);
      if (!fits(v, s.row)) v = null;
    }
    if (!v) {
      const found = await this.ssl.find(s.k, tranId);
      if (!found) return "open";
      v = await this.ssl.validate(s.k, found);
    }
    if (!fits(v, s.row)) {
      if (v.valid) {
        this.log.error({ tenantId, session: s.row.id }, "a confirmed payment doesn't match what was asked for");
        noteProblem({ source: "server", place: "Online payment of a customer", err: "A confirmed payment doesn't match what was asked for", tenantId });
      }
      return "open";
    }
    const verdict = v, who = storeWho(await this.entitlements.load(tenantId));
    const done = await this.db.runAs(tenantId, async (tx) => {
      await tx.$queryRaw`select id from payment_sessions where id = ${s.row.id}::uuid for update`;
      const now = await tx.paymentSession.findFirstOrThrow({ where: { id: s.row.id } });
      if (now.status === "paid" || now.status === "late") return { status: now.status as Settled, order: null };
      const r = await this.online.paid(tx, who, s.row.orderId, { amount: Number(s.row.amount), method: verdict.method, trxId: verdict.bankTranId || verdict.valId, risky: verdict.risky });
      const status = r.ok ? "paid" : "late";
      await tx.paymentSession.update({ where: { id: s.row.id }, data: { status, valId: verdict.valId, bankTranId: verdict.bankTranId || null, method: verdict.method, risk: verdict.risky ? 1 : 0, problem: null, raw: verdict.raw as JsonInput, endedAt: new Date() } });
      return { status: status as Settled, order: r.order };
    }, { timeout: 30_000 });
    if (done.order) this.orders.tell(tenantId, "order.updated", done.order);
    return done.status;
  }

  /** The customer is back from the gateway. Whatever the address says, the gateway is asked. Returns the order's link. */
  async back(tenantId: string, tranId: string, result: string, valId: string | null): Promise<string> {
    const row = await this.db.runAs(tenantId, (tx) => tx.paymentSession.findFirst({ where: { tranId }, include: { order: { select: { trackToken: true } } } }));
    if (!row) throw new AppError("not_found", "Payment not found.");
    const settled = await this.settle(tenantId, tranId, valId).catch((err: unknown) => {
      this.log.warn({ tenantId, session: row.id, err: (err as Error).name }, "couldn't check a payment yet");
      return null;
    });
    if (settled === "open" && result !== "success") await this.end(tenantId, row.id, result === "cancel" ? "cancelled" : "failed", null);
    return row.order.trackToken;
  }

  /**
   * payments.expire (every 5 minutes): asks about payments whose report may have got lost, and gives up on orders that
   * weren't paid in time. The gateway is asked first, so nobody's paid order is cancelled.
   */
  async expire(tenantId: string, now = new Date()): Promise<number> {
    const waiting = await this.db.runAs(tenantId, (tx) => tx.order.findMany({ where: { status: "pending_payment" }, select: { id: true, payUntil: true, payments: { where: { status: { not: "paid" }, createdAt: { lt: new Date(now.getTime() - 2 * MIN) } }, orderBy: { id: "asc" } } }, orderBy: { id: "asc" }, take: 500 }));
    let n = 0, who: Who | null = null;
    for (const o of waiting) {
      let paid = false, silent = false;
      for (const p of o.payments) {
        try {
          paid = (await this.settle(tenantId, p.tranId, null)) !== "open" || paid;
        } catch {
          silent = true;
        }
      }
      const over = o.payUntil!.getTime();
      if (paid || over > now.getTime() || (silent && now.getTime() - over < GIVE_UP_MS)) continue;
      who ??= storeWho(await this.entitlements.load(tenantId));
      if (!(await this.online.expire(who, o.id))) continue;
      await this.db.runAs(tenantId, (tx) => tx.paymentSession.updateMany({ where: { orderId: o.id, status: "started" }, data: { status: "expired", endedAt: now } }));
      n++;
    }
    return n;
  }

  private end(tenantId: string, id: string, status: string, problem: string | null): Promise<unknown> {
    return this.db.runAs(tenantId, (tx) => tx.paymentSession.updateMany({ where: { id, status: "started" }, data: { status, problem, endedAt: new Date() } }));
  }
}

const fits = (v: Verdict, s: { tranId: string; amount: bigint }) => v.valid && !!v.valId && v.tranId === s.tranId && v.currency === "BDT" && v.amount >= Number(s.amount);

import { noteProblem } from "../../common/errors/problems.js";
import { Inject, Injectable, Logger } from "@nestjs/common";
import type { ClaimDecision, ClaimInput, PayLink } from "@devengine/contracts/billing";
import { newOpaqueToken } from "../../common/crypto/tokens.js";
import { AppError } from "../../common/errors/app-error.js";
import { newId } from "../../common/ids.js";
import { ENV, type Env } from "../../config/env.js";
import { PlatformDb } from "../../db/platform-db.js";
import { TenantDb, type Tx } from "../../db/tenant-db.js";
import { SslCommerz, type Keys, type Verdict } from "../payments/sslcommerz.js";
import { SYSTEM, logBilling, openAccount, type Account, type By } from "./account.js";
import { BillingEngine, needs } from "./engine.js";
import { brandShort } from "../../common/brand.js";

const DAY = 86_400_000, MAX_TRIES = 20;
export type Outcome = "paid" | "late" | "open";
export const gatewayMode = (env: Env): "live" | "test" | null => (env.BILLING_SSLCOMMERZ_STORE_ID ? (env.BILLING_SSLCOMMERZ_SANDBOX ? "test" : "live") : null);

/**
 * How shops pay DevEngine: online through DevEngine's own SSLCommerz store (bKash, Nagad, Rocket, cards), or by hand
 * with a transaction number that DevEngine checks. Online money counts only after the gateway itself confirmed it.
 */
@Injectable()
export class BillingPayService {
  private readonly log = new Logger("BillingPay");
  constructor(@Inject(TenantDb) private readonly db: TenantDb, @Inject(PlatformDb) private readonly platform: PlatformDb, @Inject(BillingEngine) private readonly engine: BillingEngine, @Inject(SslCommerz) private readonly ssl: SslCommerz, @Inject(ENV) private readonly env: Env) {}

  private keys(): Keys {
    const e = this.env;
    if (!e.BILLING_SSLCOMMERZ_STORE_ID || !e.BILLING_SSLCOMMERZ_PASSWORD) throw new AppError("unavailable", "Paying online isn't set up yet. Please pay by hand and enter the transaction number.", { reason: "no_gateway" });
    return { storeId: e.BILLING_SSLCOMMERZ_STORE_ID, password: e.BILLING_SSLCOMMERZ_PASSWORD, sandbox: e.BILLING_SSLCOMMERZ_SANDBOX };
  }

  // ── online ────────────────────────────────────────────────────────────────────────────
  async start(tenantId: string, by: By, invoiceId: string, now = new Date()): Promise<PayLink> {
    const k = this.keys();
    const s = await this.db.runBilling(tenantId, async (tx) => {
      const a = await openAccount(tx, tenantId, now), i = this.openBill(a, invoiceId), amount = needs(a, i);
      if (!amount) throw new AppError("validation_failed", "Your credit covers this bill.", { reason: "use_credit" });
      if ((await tx.paymentAttempt.count({ where: { tenantId, createdAt: { gt: new Date(now.getTime() - DAY) } } })) >= MAX_TRIES) throw new AppError("rate_limited", "Too many tries today. Please write to us.");
      const row = await tx.paymentAttempt.create({ data: { id: newId(), tenantId, invoiceId: i.id, kind: "gateway", tranId: `DB${newOpaqueToken().replace(/[^\w]/g, "").slice(0, 26)}`, method: "card", amount: BigInt(amount), byName: by.name, createdAt: now } });
      return { row, i, t: a.tenant, email: a.settings.general.supportEmail };
    });
    const base = `${this.env.API_ORIGIN.replace(/\/+$/, "")}/api/v1`, tranId = s.row.tranId!;
    const end = (status: string, reason: string) => this.end(tenantId, s.row.id, status, reason);
    let r: Awaited<ReturnType<SslCommerz["start"]>>;
    try {
      r = await this.ssl.start(k, {
        tranId, amount: Number(s.row.amount), returnUrl: `${base}/billing-payments/${tranId}/return`, ipnUrl: `${base}/hooks/sslcommerz-billing`, product: `${brandShort()} invoice ${s.i.number}`, pieces: 1,
        customer: { name: s.t.ownerName || s.t.nameEn, phone: s.t.ownerPhone || "01700000000", email: s.email || "no-reply@example.com", address: s.t.nameEn, city: s.t.district || "Dhaka" },
      });
    } catch (e) {
      await end("failed", "unreachable");
      throw e;
    }
    if ("url" in r) return r;
    await end("failed", r.problem);
    this.log.warn({ tenantId, attempt: s.row.id }, "the gateway refused to start a billing payment");
    throw new AppError("unavailable", "The payment page couldn't be opened. Try again, or pay by hand.");
  }
  private openBill(a: Account, invoiceId: string) {
    const i = a.open.find((x) => x.id === invoiceId);
    if (!i) throw new AppError("version_conflict", "This bill isn't open any more.", { reason: "closed" });
    return i;
  }

  /** Our reference is long and random: whoever has it is the gateway or the payer. */
  private find(tranId: string) {
    return this.platform.run("billing.attempt", (tx) => tx.paymentAttempt.findUnique({ where: { tranId }, include: { tenant: { select: { slug: true } } } }));
  }
  /** Asks the gateway what became of a payment and books it once, however often and from wherever this is called. */
  async settle(tranId: string, valId: string | null, now = new Date()): Promise<Outcome> {
    const row = await this.find(tranId);
    if (!row) throw new AppError("not_found", "Payment not found.");
    if (row.status === "paid" || row.status === "late") return row.status;
    const k = this.keys(), amount = Number(row.amount), fits = (v: Verdict) => v.valid && !!v.valId && v.tranId === tranId && v.currency === "BDT" && v.amount >= amount;
    let v = valId ? await this.ssl.validate(k, valId) : null;
    if (!v || !fits(v)) {
      const found = await this.ssl.find(k, tranId);
      if (!found) return "open";
      v = await this.ssl.validate(k, found);
    }
    if (!fits(v)) {
      if (v.valid) {
        this.log.error({ tenantId: row.tenantId, attempt: row.id }, "a confirmed billing payment doesn't match what was asked for");
        noteProblem({ source: "server", place: "Online payment of a bill", err: "A confirmed payment doesn't match what was asked for", tenantId: row.tenantId });
      }
      return "open";
    }
    const verdict = v, { tenantId } = row;
    return this.db.runBilling(tenantId, async (tx) => {
      const a = await openAccount(tx, tenantId, now), at = await tx.paymentAttempt.findFirstOrThrow({ where: { tenantId, id: row.id } });
      if (at.status === "paid" || at.status === "late") return at.status as Outcome;
      const i = await tx.platformInvoice.findFirstOrThrow({ where: { tenantId, id: row.invoiceId } }), ref = verdict.bankTranId || verdict.valId;
      const r = await this.engine.receive(tx, a, i, { method: verdict.method, ref, amount, note: "Online" }, { ...SYSTEM, name: row.byName });
      const status: Outcome = r.invoice?.id === i.id ? "paid" : "late";
      await tx.paymentAttempt.update({ where: { id: row.id }, data: { status, method: verdict.method, ref, endedAt: now, reason: verdict.risky ? "The gateway marked this payment as risky" : null } });
      if (verdict.risky) this.log.warn({ tenantId, attempt: row.id }, "the gateway marked a billing payment as risky");
      return status;
    }, { timeout: 30_000 });
  }

  /** The payer is back. Whatever the address says, the gateway is asked. Returns where to send the browser. */
  async back(tranId: string, result: string, valId: string | null): Promise<string> {
    const row = await this.find(tranId);
    if (!row) throw new AppError("not_found", "Payment not found.");
    const got = await this.settle(tranId, valId).catch((err: unknown) => {
      this.log.warn({ tenantId: row.tenantId, attempt: row.id, err: (err as Error).name }, "couldn't check a billing payment yet");
      return null;
    });
    if (got === "open" && result !== "success") await this.end(row.tenantId, row.id, result === "cancel" ? "cancelled" : "failed", "");
    const state = got === "paid" || got === "late" ? got : result === "success" ? "checking" : result === "cancel" ? "cancelled" : "failed";
    return `${this.env.WEB_ORIGIN.replace(/\/+$/, "")}/${row.tenant.slug}/admin/billing?payment=${state}`;
  }

  /** billing.payments (every 5 minutes): payments whose report got lost. After a day nobody pays on an old page any more. */
  async sweep(now = new Date()): Promise<number> {
    if (!gatewayMode(this.env)) return 0;
    const open = await this.platform.run("jobs.billing_payments", (tx) => tx.paymentAttempt.findMany({ where: { kind: "gateway", OR: [{ status: "open" }, { status: { in: ["failed", "cancelled"] }, createdAt: { gt: new Date(now.getTime() - 60 * 60_000) } }], createdAt: { lt: new Date(now.getTime() - 120_000) } }, orderBy: { createdAt: "asc" }, take: 200 }));
    let n = 0;
    for (const p of open) {
      const got = await this.settle(p.tranId!, null, now).catch(() => null);
      if (got === "paid" || got === "late") n++;
      else if (got === "open" && p.status === "open" && now.getTime() - p.createdAt.getTime() > DAY) await this.end(p.tenantId, p.id, "expired", "");
    }
    return n;
  }
  private end(tenantId: string, id: string, status: string, reason: string): Promise<unknown> {
    return this.db.runBilling(tenantId, (tx) => tx.paymentAttempt.updateMany({ where: { tenantId, id, status: "open" }, data: { status, reason: reason || null, endedAt: new Date() } }));
  }

  // ── by hand ───────────────────────────────────────────────────────────────────────────
  /** "I have paid": DevEngine looks for the money and says yes or no. Meanwhile the shop isn't locked. */
  claim(tenantId: string, by: By, invoiceId: string, i: ClaimInput, now = new Date()): Promise<void> {
    return this.db.runBilling(tenantId, async (tx) => {
      const a = await openAccount(tx, tenantId, now), bill = this.openBill(a, invoiceId), amount = needs(a, bill);
      if (!amount) throw new AppError("validation_failed", "Your credit covers this bill.", { reason: "use_credit" });
      if (await tx.paymentAttempt.count({ where: { tenantId, invoiceId, kind: "claim", status: "open" } })) throw new AppError("already_exists", "We are already checking a payment for this bill.", { reason: "waiting" });
      const ref = i.ref.toUpperCase(), used = await tx.$queryRaw<{ n: number }[]>`select ((select count(*) from platform_payments where method = ${i.method} and upper(ref) = ${ref} and amount > 0) + (select count(*) from payment_attempts where kind = 'claim' and status = 'open' and method = ${i.method} and upper(ref) = ${ref}))::int as n`;
      if (used[0].n) throw new AppError("already_exists", "This transaction number was already used.", [{ path: "ref", message: "taken" }]);
      if ((await tx.paymentAttempt.count({ where: { tenantId, kind: "claim", status: "rejected", createdAt: { gt: new Date(now.getTime() - 7 * DAY) } } })) >= 3) throw new AppError("rate_limited", "Three payments couldn't be found this week. Please write to us.");
      await tx.paymentAttempt.create({ data: { id: newId(), tenantId, invoiceId, kind: "claim", method: i.method, ref, amount: BigInt(amount), note: i.note || null, byName: by.name, createdAt: now } });
      await logBilling(tx, tenantId, by, "billing.claim", `Says ${bill.number} was paid with ${i.method}`, { invoiceId, method: i.method });
    });
  }
  dropClaim(tenantId: string, by: By, invoiceId: string, now = new Date()): Promise<void> {
    return this.db.runBilling(tenantId, async (tx) => {
      await openAccount(tx, tenantId, now);
      const { count } = await tx.paymentAttempt.updateMany({ where: { tenantId, invoiceId, status: "open" }, data: { status: "cancelled", endedAt: now, endedBy: by.name } });
      if (count) await logBilling(tx, tenantId, by, "billing.claim", "Took back a payment report", { invoiceId });
    });
  }
  /** DevEngine found the money, or didn't. */
  async decide(tx: Tx, tenantId: string, id: string, d: ClaimDecision, by: By, now: Date): Promise<void> {
    const a = await openAccount(tx, tenantId, now), c = await tx.paymentAttempt.findFirst({ where: { tenantId, id, kind: "claim" } });
    if (!c) throw new AppError("not_found", "Payment report not found.");
    if (c.status !== "open") throw new AppError("version_conflict", "Somebody has already decided on this.", { reason: "decided" });
    const i = await tx.platformInvoice.findFirstOrThrow({ where: { tenantId, id: c.invoiceId } });
    if (!d.ok) {
      await tx.paymentAttempt.update({ where: { id }, data: { status: "rejected", reason: d.reason, endedAt: now, endedBy: by.name } });
      await logBilling(tx, tenantId, by, "billing.claim_rejected", `Couldn't find the payment for ${i.number}`, { invoiceId: i.id, reason: d.reason });
      await this.engine.say(tx, a, `claim:${id}`, { title: "We couldn't find your payment", titleBn: "আপনার পেমেন্ট খুঁজে পাইনি", body: `${i.number}: ${d.reason}`, bodyBn: `${i.number}: ${d.reason}` });
      return;
    }
    const r = await this.engine.receive(tx, a, i, { method: c.method, ref: c.ref!, amount: d.amount, note: c.note }, by);
    await tx.paymentAttempt.update({ where: { id }, data: { status: r.invoice?.id === i.id ? "paid" : "late", endedAt: now, endedBy: by.name } });
  }
}

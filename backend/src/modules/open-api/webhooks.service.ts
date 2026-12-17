import { createHmac } from "node:crypto";
import { isIP } from "node:net";
import { Inject, Injectable } from "@nestjs/common";
import type { DeliveryView, EndpointInput, EndpointMade, EndpointView, WebhookBody } from "@devengine/contracts/open-data";
import { webhookOffNotice } from "@devengine/core/notices";
import { MAX_ENDPOINTS, OFF_AFTER, nextTry, signedText, type WebhookEvent } from "@devengine/core/openData";
import { newOpaqueToken } from "../../common/crypto/tokens.js";
import { readTimeCursor, timeCursor } from "../../common/cursor.js";
import { AppError } from "../../common/errors/app-error.js";
import { newId } from "../../common/ids.js";
import { RateLimiter } from "../../common/rate-limit.js";
import { TenantDb, type JsonInput, type Tx } from "../../db/tenant-db.js";
import { ShopQueue } from "../../jobs/shop-queue.js";
import { CourierHttp, NoAnswer, isInside } from "../couriers/http.js";
import { TenantVault } from "../couriers/vault.js";
import { Notices } from "../notices/notices.service.js";
import { EntitlementsService } from "../tenancy/entitlements.service.js";
import { ShopLookup } from "../tenancy/shop-lookup.js";
import { auditAs, systemWho, type Who } from "../tenancy/who.js";
import { onHappened } from "./emit.js";
import { openOrders, openProducts, openSales } from "./views.js";

type Endpoint = NonNullable<Awaited<ReturnType<Tx["webhookEndpoint"]["findFirst"]>>>;
type Delivery = NonNullable<Awaited<ReturnType<Tx["webhookDelivery"]["findFirst"]>>>;
/** A claimed delivery whose server went down is tried again after this. */
const LEASE_MS = 2 * 60_000;
const KEEP_MS = 30 * 24 * 3600_000, AT_ONCE = 10, WAKE_MS = 250;
const secretName = (id: string) => `webhook:${id}`;
const newSecret = () => `whsec_${newOpaqueToken()}`;
const view = (e: Endpoint): EndpointView => ({ id: e.id, url: e.url, events: e.events as WebhookEvent[], active: e.active, offAt: e.offAt?.toISOString() ?? null, failures: e.failures, createdAt: e.createdAt.toISOString(), lastOkAt: e.lastOkAt?.toISOString() ?? null });
const deliveryView = (d: Delivery): DeliveryView => ({ id: d.id, endpointId: d.endpointId, event: d.event as DeliveryView["event"], status: d.status as DeliveryView["status"], tries: d.tries, httpStatus: d.httpStatus, error: d.error, createdAt: d.createdAt.toISOString(), lastTryAt: d.lastTryAt?.toISOString() ?? null, nextTryAt: d.status === "waiting" ? (d.nextTryAt?.toISOString() ?? null) : null });

/**
 * Tells a shop's other software what happened. Events are written with the change itself (emit.ts); here they are
 * signed and sent, tried again with longer and longer pauses, and an address that never answers is switched off.
 * Only to public https addresses, checked again at every send, and never along a redirect.
 */
@Injectable()
export class WebhooksService {
  private readonly waking = new Set<string>();

  constructor(
    @Inject(TenantDb) private readonly db: TenantDb,
    @Inject(TenantVault) private readonly vault: TenantVault,
    @Inject(CourierHttp) private readonly http: CourierHttp,
    @Inject(ShopQueue) private readonly queue: ShopQueue,
    @Inject(Notices) private readonly notices: Notices,
    @Inject(EntitlementsService) private readonly entitlements: EntitlementsService,
    @Inject(ShopLookup) private readonly shops: ShopLookup,
    @Inject(RateLimiter) private readonly limits: RateLimiter,
  ) {
    // Many events at once (an import) become one job. If the queue is away, the sweep sends them within a minute.
    onHappened((tenantId) => {
      if (this.waking.has(tenantId)) return;
      this.waking.add(tenantId);
      setTimeout(() => { this.waking.delete(tenantId); void this.queue.add("webhook.send", { tenantId, id: newId() }).catch(() => undefined); }, WAKE_MS).unref();
    });
  }

  // ── addresses ─────────────────────────────────────────────────────────────────────────
  endpoints = async (tx: Tx): Promise<EndpointView[]> => (await tx.webhookEndpoint.findMany({ orderBy: { id: "asc" } })).map(view);

  private publicUrl(url: string): void {
    const host = new URL(url).hostname.replace(/^\[|\]$/g, "").toLowerCase();
    if ((isIP(host) && isInside(host)) || !/[.:]/.test(host) || /(^|\.)(localhost|local|internal|lan|home|test|invalid|onion)$/.test(host)) throw new AppError("validation_failed", "This address isn't on the public internet.", [{ path: "url", message: "inside" }]);
  }

  save(who: Who, i: EndpointInput, id?: string): Promise<EndpointMade | EndpointView> {
    this.publicUrl(i.url);
    return this.db.run(async (tx) => {
      await tx.$queryRaw`select pg_advisory_xact_lock(hashtextextended(${`webhooks:${who.tenantId}`}, 0))::text`;
      const host = new URL(i.url).host;
      if (id) {
        if (!(await tx.webhookEndpoint.count({ where: { id } }))) throw new AppError("not_found", "Address not found.");
        const row = await tx.webhookEndpoint.update({ where: { id }, data: { url: i.url, events: i.events, active: i.active, ...(i.active ? { failures: 0, offAt: null } : {}) } });
        await auditAs(tx, who, "webhook.update", `webhook:${id}`, { name: host });
        return view(row);
      }
      if ((await tx.webhookEndpoint.count()) >= MAX_ENDPOINTS) throw new AppError("validation_failed", `A shop can have ${MAX_ENDPOINTS} addresses.`);
      const made = newId(), secret = newSecret();
      const row = await tx.webhookEndpoint.create({ data: { id: made, tenantId: who.tenantId, url: i.url, events: i.events, active: i.active } });
      await this.vault.put(tx, who.tenantId, secretName(made), { secret });
      await auditAs(tx, who, "webhook.create", `webhook:${made}`, { name: host });
      return { item: view(row), secret };
    });
  }

  /** A new secret; the old one stops at once. */
  renew(who: Who, id: string): Promise<EndpointMade> {
    return this.db.run(async (tx) => {
      const row = await this.one(tx, id), secret = newSecret();
      await this.vault.put(tx, who.tenantId, secretName(id), { secret });
      await auditAs(tx, who, "webhook.secret", `webhook:${id}`, { name: new URL(row.url).host });
      return { item: view(row), secret };
    });
  }

  remove(who: Who, id: string): Promise<void> {
    return this.db.run(async (tx) => {
      const row = await this.one(tx, id);
      await tx.webhookDelivery.deleteMany({ where: { endpointId: id } });
      await tx.webhookEndpoint.deleteMany({ where: { id } });
      await this.vault.remove(tx, who.tenantId, secretName(id));
      await auditAs(tx, who, "webhook.remove", `webhook:${id}`, { name: new URL(row.url).host });
    });
  }
  private async one(tx: Tx, id: string): Promise<Endpoint> {
    const e = await tx.webhookEndpoint.findFirst({ where: { id } });
    if (!e) throw new AppError("not_found", "Address not found.");
    return e;
  }

  deliveries(id: string, cursor?: string, limit = 30): Promise<{ items: DeliveryView[]; nextCursor: string | null }> {
    return this.db.run(async (tx) => {
      await this.one(tx, id);
      const after = cursor ? readTimeCursor(cursor) : null;
      const rows = await tx.webhookDelivery.findMany({ where: { endpointId: id, ...(after ? { OR: [{ createdAt: { lt: after.at } }, { createdAt: after.at, id: { lt: after.id } }] } : {}) }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: limit + 1 }), last = rows[limit - 1];
      return { items: rows.slice(0, limit).map(deliveryView), nextCursor: rows.length > limit ? timeCursor(last.createdAt, last.id) : null };
    });
  }

  /** The test button: sent at once, tried once, also while the address is off. */
  async test(who: Who, endpointId: string): Promise<DeliveryView> {
    await this.limits.hit(`webhook-test:${who.tenantId}`, 10, 60, "Wait a minute before the next test.");
    const id = newId(), now = new Date();
    await this.db.run(async (tx) => {
      await this.one(tx, endpointId);
      await tx.webhookDelivery.create({ data: { id, tenantId: who.tenantId, endpointId, event: "test", tries: 1, nextTryAt: new Date(now.getTime() + LEASE_MS), lastTryAt: now } });
    });
    await this.deliver(who.tenantId, id, now);
    return this.db.run(async (tx) => deliveryView(await tx.webhookDelivery.findFirstOrThrow({ where: { id } })));
  }

  /** Once more by hand, after the address was repaired. */
  async again(who: Who, id: string): Promise<DeliveryView> {
    const d = await this.db.run(async (tx) => {
      const { count } = await tx.webhookDelivery.updateMany({ where: { id, status: "failed", event: { not: "test" } }, data: { status: "waiting", tries: 0, nextTryAt: new Date(), error: null } });
      if (!count) throw new AppError("version_conflict", "Only what failed can be sent again.");
      return tx.webhookDelivery.findFirstOrThrow({ where: { id } });
    });
    await this.queue.add("webhook.send", { tenantId: who.tenantId, id: newId() });
    return deliveryView(d);
  }

  // ── sending ───────────────────────────────────────────────────────────────────────────
  /** webhook.send: everything of this shop that is due. Two workers never take the same delivery. */
  async send(tenantId: string, now = new Date()): Promise<number> {
    const state = await this.entitlements.load(tenantId, now);
    if (!state.effective.features.has("api.access") || state.effective.mode === "locked") {
      await this.db.runAs(tenantId, (tx) => tx.webhookDelivery.updateMany({ where: { status: "waiting" }, data: { status: "failed", error: "The shop's plan doesn't include webhooks now.", nextTryAt: null } }));
      return 0;
    }
    let sent = 0;
    for (;;) {
      const ids = await this.db.runAs(tenantId, (tx) => tx.$queryRaw<{ id: string }[]>`
        update webhook_deliveries d set tries = d.tries + 1, last_try_at = ${now}::timestamptz, next_try_at = ${new Date(now.getTime() + LEASE_MS)}::timestamptz
         where d.id in (select w.id from webhook_deliveries w join webhook_endpoints e on e.id = w.endpoint_id where w.status = 'waiting' and w.next_try_at <= ${now}::timestamptz and e.active order by w.created_at, w.id limit ${AT_ONCE} for update of w skip locked)
        returning d.id`);
      await Promise.all(ids.map((d) => this.deliver(tenantId, d.id, now)));
      sent += ids.length;
      if (ids.length < AT_ONCE) break;
    }
    await this.db.runAs(tenantId, (tx) => tx.webhookDelivery.deleteMany({ where: { createdAt: { lt: new Date(now.getTime() - KEEP_MS) } } }));
    return sent;
  }

  /** webhooks.retry: shops with something that is due. */
  async sweep(now = new Date()): Promise<number> {
    let n = 0;
    for (const id of await this.shops.webhooksDue(now)) n += await this.send(id, now).catch(() => 0);
    return n;
  }

  private async deliver(tenantId: string, id: string, now: Date): Promise<void> {
    const job = await this.db.runAs(tenantId, async (tx) => {
      const d = await tx.webhookDelivery.findFirst({ where: { id } }), e = d && (await tx.webhookEndpoint.findFirst({ where: { id: d.endpointId } }));
      if (!d || !e) return null;
      // Written down at the first try, so every later try sends the same.
      const body = d.body ?? (await this.body(tx, tenantId, d));
      if (body && !d.body) await tx.webhookDelivery.update({ where: { id }, data: { body } });
      return { d, e, body, secret: (await this.vault.get<{ secret: string }>(tx, tenantId, secretName(e.id)))?.secret };
    });
    if (!job) return;
    if (!job.body || !job.secret) return this.over(tenantId, job.d, job.e, { error: job.body ? "The secret is missing. Make a new one." : "This record is gone.", final: true }, now);
    const t = Math.floor(Date.now() / 1000), signature = createHmac("sha256", job.secret).update(signedText(t, job.body)).digest("hex");
    let http: number | null = null, error: string | null = null;
    try {
      const a = await this.http.send({ method: "POST", url: job.e.url, headers: { "Content-Type": "application/json", "X-Webhook-Event": job.d.event, "X-Webhook-Id": id, "X-Webhook-Signature": `t=${t},v1=${signature}` }, body: job.body });
      http = a.status;
      if (http >= 300 && http < 400) error = "It sends on to another address. Use that one instead.";
      else if (http < 200 || http >= 300) error = `It answered with ${http}.`;
    } catch (e) {
      if (!(e instanceof NoAnswer)) throw e;
      error = /public/.test(e.message) ? "This address isn't on the public internet." : e.sent ? "It didn't answer in time." : "It can't be reached.";
    }
    await this.over(tenantId, job.d, job.e, { http, error, final: job.d.event === "test" }, now);
  }

  private async over(tenantId: string, d: Delivery, e: Endpoint, r: { http?: number | null; error: string | null; final?: boolean }, now: Date): Promise<void> {
    await this.db.runAs(tenantId, async (tx) => {
      const base = { httpStatus: r.http ?? null, error: r.error };
      if (!r.error) {
        await tx.webhookDelivery.updateMany({ where: { id: d.id }, data: { ...base, status: "sent", nextTryAt: null } });
        await tx.webhookEndpoint.updateMany({ where: { id: e.id }, data: { failures: 0, lastOkAt: now } });
        return;
      }
      const next = r.final ? null : nextTry(d.tries, now);
      await tx.webhookDelivery.updateMany({ where: { id: d.id }, data: { ...base, status: next ? "waiting" : "failed", nextTryAt: next } });
      if (next || d.event === "test") return;
      const after = await tx.webhookEndpoint.update({ where: { id: e.id }, data: { failures: { increment: 1 } } });
      if (after.failures < OFF_AFTER || !(await tx.webhookEndpoint.updateMany({ where: { id: e.id, active: true }, data: { active: false, offAt: now } })).count) return;
      const host = new URL(e.url).host;
      await auditAs(tx, systemWho(await this.entitlements.load(tenantId, now)), "webhook.off", `webhook:${e.id}`, { name: host });
      await this.notices.raise(tx, tenantId, webhookOffNotice(e.id, host, now), { now });
    });
  }

  private async body(tx: Tx, tenantId: string, d: Delivery): Promise<string | null> {
    const meta = d.meta as Record<string, JsonInput>, id = d.entityId ?? undefined;
    let data: object | undefined;
    if (d.event === "test") data = { message: "This is a test." };
    else if (d.event === "sale.created") [data] = await openSales(tx, { id });
    else if (d.event.startsWith("order.")) { const [o] = await openOrders(tx, { id }); data = o && (d.event === "order.status_changed" ? { ...o, status: meta.to ?? o.status, previousStatus: meta.from ?? null } : o); }
    else { const [p] = await openProducts(tx, { id }); data = p && (d.event === "stock.low" ? { ...p, onHand: meta.onHand, reorderLevel: meta.reorderLevel } : p); }
    if (!data) return null;
    const shop = await tx.tenant.findFirstOrThrow({ where: { id: tenantId }, select: { slug: true } });
    return JSON.stringify({ id: d.id, event: d.event as WebhookBody["event"], createdAt: d.createdAt.toISOString(), shop: shop.slug, data } satisfies WebhookBody);
  }
}

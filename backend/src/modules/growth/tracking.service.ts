import { Inject, Injectable } from "@nestjs/common";
import { metaName, metaPhone, tiktokPhone, type AdEvent, type GrowthSettings } from "@devengine/core/growth";
import type { StoreSettings } from "@devengine/core/storefront";
import type { AdClick, TrackingEventView, TrackingLog } from "@devengine/contracts/growth";
import { sha256 } from "../../common/crypto/tokens.js";
import { newId } from "../../common/ids.js";
import { ENV, type Env } from "../../config/env.js";
import { TenantDb, type JsonInput, type Tx } from "../../db/tenant-db.js";
import { TenantVault } from "../couriers/vault.js";
import type { Who } from "../tenancy/who.js";
import { TOKEN_OF } from "./growth.service.js";
import { readGrowth } from "./settings.js";
import { wake } from "./wake.js";
import { MetaError, graphUrl, metaCall } from "./whatsapp-api.js";

type Provider = "facebook" | "tiktok";
/** Who did it, as far as the browser and the form told. */
export type AdPerson = AdClick & { ip?: string; agent?: string; phone?: string; name?: string };
export type AdThing = { event: AdEvent; eventId: string; /** paisa */ value: number; items: { id: string; name?: string; qty: number; price: number }[]; /** the parent of sizes and colours was looked at */ group?: boolean; orderId?: string; orderNo?: string };

const MINUTE = 60_000, DAY = 86_400_000;
/** Waits after the 1st, 2nd … try. After the last one it is given up and the shop sees why. */
const WAIT = [1, 5, 30, 120, 480].map((m) => m * MINUTE);
/** Both networks refuse what is a week old. */
const TOO_OLD = 6.5 * DAY, BATCH = 50, KEEP_DAYS = 14;
const taka = (paisa: number) => Math.round(paisa) / 100;
const clean = (o: Record<string, unknown>) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== ""));

/** One event in Meta's words (Conversions API). Phone and name leave only as hashes; addresses and browser names must not be hashed. */
export function metaEvent(t: AdThing, p: AdPerson, at: Date) {
  const n = p.name ? metaName(p.name) : null, h = (v?: string) => (v ? [sha256(v)] : undefined);
  return {
    event_name: t.event, event_time: Math.floor(at.getTime() / 1000), event_id: t.eventId, action_source: "website", ...(p.url ? { event_source_url: p.url } : {}),
    user_data: clean({ client_ip_address: p.ip, client_user_agent: p.agent, fbp: p.fbp, fbc: p.fbc, ph: p.phone ? h(metaPhone(p.phone)) : undefined, fn: h(n?.fn), ln: h(n?.ln), country: p.phone ? h("bd") : undefined }),
    custom_data: clean({ value: taka(t.value), currency: "BDT", content_type: t.group ? "product_group" : "product", content_ids: t.items.map((i) => i.id), contents: t.items.map((i) => ({ id: i.id, quantity: i.qty, item_price: taka(i.price) })), order_id: t.orderNo }),
  };
}
/** The same for TikTok's Events API. */
export function tiktokEvent(t: AdThing, p: AdPerson, at: Date) {
  return {
    event: t.event, event_time: Math.floor(at.getTime() / 1000), event_id: t.eventId, user: clean({ ip: p.ip, user_agent: p.agent, ttp: p.ttp, ttclid: p.ttclid, phone: p.phone ? sha256(tiktokPhone(p.phone)) : undefined }), page: clean({ url: p.url }),
    properties: { currency: "BDT", value: taka(t.value), contents: t.items.map((i) => clean({ content_id: i.id, content_type: t.group ? "product_group" : "product", content_name: i.name, quantity: i.qty, price: taka(i.price) })) },
  };
}

/** What Facebook and TikTok hear from the server. Written down with what happened, sent later by a job: a buyer never waits for an ad network. */
@Injectable()
export class TrackingService {
  constructor(@Inject(TenantDb) private readonly db: TenantDb, @Inject(TenantVault) private readonly vault: TenantVault, @Inject(ENV) private readonly env: Env) {}

  /** In the caller's transaction. `held`: waits for the order to be paid or confirmed (moments.ts lets it go). */
  async note(tx: Tx, who: Who, g: GrowthSettings, t: AdThing, p: AdPerson, held = false, now = new Date()): Promise<void> {
    if (!who.has("storefront.server_tracking")) return;
    const to = (["facebook", "tiktok"] as const).filter((x) => g.tracking[x].on);
    if (!to.length) return;
    await tx.trackingEvent.createMany({
      data: to.map((provider) => ({ id: newId(), tenantId: who.tenantId, provider, event: t.event, eventId: t.eventId, orderId: t.orderId ?? null, payload: (provider === "facebook" ? metaEvent : tiktokEvent)(t, p, now) as JsonInput, status: held ? "held" : "waiting", nextAt: now, at: now })), skipDuplicates: true,
    });
    if (!held) wake(tx, who.tenantId);
  }

  async run(tenantId: string, now = new Date()): Promise<number> {
    let n = 0;
    for (const p of ["facebook", "tiktok"] as const) for (let more = true; more; ) {
      const r = await this.batch(tenantId, p, now);
      n += r.sent;
      more = r.taken === BATCH && r.sent > 0;
    }
    return n;
  }

  private async batch(tenantId: string, provider: Provider, now: Date): Promise<{ taken: number; sent: number }> {
    const job = await this.db.runAs(tenantId, async (tx) => {
      await tx.trackingEvent.updateMany({ where: { provider, status: "waiting", at: { lt: new Date(now.getTime() - TOO_OLD) } }, data: { status: "failed", error: "Older than a week: ad networks don't take it any more." } });
      // Leased: until `next_at` nobody else takes it, and a crash only means it goes again.
      const rows = await tx.$queryRaw<{ id: string; payload: unknown; attempts: number }[]>`
        update store_tracking_events set attempts = attempts + 1, next_at = ${new Date(now.getTime() + 2 * MINUTE)} where id in (
          select id from store_tracking_events where provider = ${provider} and status = 'waiting' and next_at <= ${now} order by next_at, id limit ${BATCH} for update skip locked) returning id, payload, attempts`;
      if (!rows.length) return null;
      const g = await readGrowth(tx), s = (await tx.storefront.findFirst({ select: { settings: true } }))?.settings as StoreSettings | undefined;
      return { rows, pixel: provider === "facebook" ? (s?.pixelId ?? "") : g.tracking.tiktokPixelId, test: g.tracking[provider].testCode, token: (await this.vault.get<{ token: string }>(tx, tenantId, TOKEN_OF[provider]))?.token ?? "" };
    });
    if (!job) return { taken: 0, sent: 0 };
    const send = (rows: typeof job.rows) => this.send(provider, job, rows.map((r) => r.payload));
    const sent: string[] = [], bad: { id: string; attempts: number; error: string; retry: boolean }[] = [];
    const fail = (rows: typeof job.rows, e: unknown) => bad.push(...rows.map((r) => ({ id: r.id, attempts: r.attempts, error: e instanceof MetaError ? e.message : "Couldn't be sent.", retry: !(e instanceof MetaError) || e.retry })));
    try {
      if (!job.pixel || !job.token) throw new MetaError("The pixel ID or the access token is missing.", false);
      await send(job.rows);
      sent.push(...job.rows.map((r) => r.id));
    } catch (e) {
      // One bad event makes the network refuse all of them: try them one by one, unless it is the key or the network itself.
      if (job.rows.length === 1 || !(e instanceof MetaError) || e.retry || !job.token || !job.pixel) fail(job.rows, e);
      else for (const r of job.rows) await send([r]).then(() => sent.push(r.id), (x) => fail([r], x));
    }
    await this.db.runAs(tenantId, async (tx) => {
      // Sent: the payload with its hashes and address isn't needed any more.
      if (sent.length) await tx.$executeRaw`update store_tracking_events set status = 'sent', sent_at = now(), error = null, payload = null where id = any(${sent}::uuid[])`;
      for (const b of bad) {
        const over = !b.retry || b.attempts > WAIT.length;
        await tx.trackingEvent.updateMany({ where: { id: b.id }, data: { error: b.error, status: over ? "failed" : "waiting", nextAt: new Date(now.getTime() + (WAIT[b.attempts - 1] ?? 0)) } });
      }
    });
    return { taken: job.rows.length, sent: sent.length };
  }

  private async send(provider: Provider, to: { pixel: string; token: string; test: string }, data: unknown[]): Promise<void> {
    if (provider === "facebook") {
      try {
        await metaCall(`${graphUrl(this.env)}/${to.pixel}/events`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ data, access_token: to.token, ...(to.test ? { test_event_code: to.test } : {}) }) });
      } catch (e) {
        // 190: the access token ran out or was taken back. Worth keeping until the shop puts a new one in.
        throw e instanceof MetaError && e.code === 190 ? new MetaError(e.message, true, 190) : e;
      }
      return;
    }
    let res: Response;
    try {
      res = await fetch(`${(this.env.TIKTOK_API_URL ?? "https://business-api.tiktok.com").replace(/\/$/, "")}/open_api/v1.3/event/track/`, {
        method: "POST", redirect: "error", signal: AbortSignal.timeout(15_000), headers: { "content-type": "application/json", "access-token": to.token },
        body: JSON.stringify({ event_source: "web", event_source_id: to.pixel, ...(to.test ? { test_event_code: to.test } : {}), data }),
      });
    } catch {
      throw new MetaError("TikTok can't be reached right now.", true);
    }
    const body = (await res.json().catch(() => null)) as { code?: number; message?: string } | null;
    if (!body) throw new MetaError(`TikTok answered with error ${res.status}.`, res.status >= 500 || res.status === 429);
    if (body.code !== 0) throw new MetaError(`TikTok: ${(body.message ?? "it didn't take the event").slice(0, 250)}`, res.status >= 500 || res.status === 429);
  }

  log(now = new Date()): Promise<TrackingLog> {
    return this.db.run(async (tx) => {
      const rows = await tx.trackingEvent.findMany({ orderBy: [{ at: "desc" }, { id: "desc" }], take: 100, select: { id: true, provider: true, event: true, status: true, attempts: true, error: true, at: true, sentAt: true, order: { select: { orderNo: true } } } });
      const by = await tx.trackingEvent.groupBy({ by: ["status"], where: { at: { gte: new Date(now.getTime() - DAY) } }, _count: true }), n = (s: string) => by.find((b) => b.status === s)?._count ?? 0;
      return { items: rows.map(({ order, at, sentAt, ...r }) => ({ ...r, orderNo: order?.orderNo ?? null, at: at.toISOString(), sentAt: sentAt?.toISOString() ?? null }) as TrackingEventView), day: { sent: n("sent"), failed: n("failed"), waiting: n("waiting") + n("held") } };
    });
  }

  /** The log is kept for two weeks; what still waits for its order a month. */
  async sweep(tenantId: string, now = new Date()): Promise<number> {
    const days = (d: number) => new Date(now.getTime() - d * DAY);
    return this.db.runAs(tenantId, async (tx) => (await tx.trackingEvent.deleteMany({ where: { OR: [{ status: { in: ["sent", "failed"] }, at: { lt: days(KEEP_DAYS) } }, { at: { lt: days(30) } }] } })).count);
  }
}

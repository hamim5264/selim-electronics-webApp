import { noteProblem } from "../../common/errors/problems.js";
import { createHmac, timingSafeEqual } from "node:crypto";
import type { IncomingHttpHeaders } from "node:http";
import { Inject, Injectable, Logger } from "@nestjs/common";
import { readWebhook, type CourierDefinition, type CourierReport } from "@devengine/core/couriers/definition";
import { sha256 } from "../../common/crypto/tokens.js";
import { AppError } from "../../common/errors/app-error.js";
import { newId } from "../../common/ids.js";
import { RateLimiter } from "../../common/rate-limit.js";
import { TenantDb, type JsonInput } from "../../db/tenant-db.js";
import { CouriersService } from "../couriers/couriers.service.js";
import { BookingService } from "../orders/booking.service.js";
import { ShopLookup } from "../tenancy/shop-lookup.js";

const DAY = 86_400_000;
/** Kept this long to look into what a courier said; then gone, because it can name the customer. */
const KEEP_DAYS = 90;
/** A parcel the courier knows before we do (its webhook overtook its answer) is looked for again this often. */
const TRIES = 12;

export type HookReply = { status: number; headers: Record<string, string>; body: unknown };
export function replyOf(d: CourierDefinition): HookReply {
  const r = d.webhook?.reply;
  return { status: r?.status ?? 200, headers: r?.headers ?? {}, body: r?.body ?? { ok: true } };
}
const same = (a: string, b: string) => { const x = Buffer.from(sha256(a)), y = Buffer.from(sha256(b)); return timingSafeEqual(x, y); };

/** Whether a call really comes from the courier, by the way its definition says. */
export function isGenuine(d: CourierDefinition, secret: string, raw: Buffer, headers: IncomingHttpHeaders): boolean {
  const auth = d.webhook!.auth;
  if (auth.kind === "url") return true; // the secret address is the proof
  if (!secret) return false;
  const given = String(headers[(auth.kind === "bearer" ? "authorization" : (auth.header ?? "")).toLowerCase()] ?? "").trim();
  if (auth.kind === "bearer") return same(given.replace(/^bearer\s+/i, ""), secret);
  if (auth.kind === "header") return same(given, secret);
  return same(given.replace(/^sha256=/i, ""), createHmac("sha256", secret).update(raw).digest(auth.encoding ?? "hex"));
}
export function parseBody(raw: Buffer, type: string): unknown {
  const text = raw.toString("utf8");
  if (/x-www-form-urlencoded/i.test(type)) return Object.fromEntries(new URLSearchParams(text));
  try { return JSON.parse(text); } catch { return undefined; }
}

/**
 * Couriers telling about parcels. Stored first, once per event, then worked on: a courier that sends something twice,
 * late or in the wrong order can't move a parcel twice or backwards, and nothing is lost when working on it fails.
 */
@Injectable()
export class HooksService {
  private readonly log = new Logger("Hooks");

  constructor(@Inject(TenantDb) private readonly db: TenantDb, @Inject(ShopLookup) private readonly shops: ShopLookup, @Inject(CouriersService) private readonly couriers: CouriersService, @Inject(BookingService) private readonly booking: BookingService) {}

  async receive(limits: RateLimiter, courier: string, token: string, raw: Buffer, headers: IncomingHttpHeaders): Promise<HookReply> {
    const account = /^[\w-]{20,100}$/.test(token) ? await this.shops.byHook(token) : null;
    if (!account || account.courier !== courier) throw new AppError("not_found", "Unknown address.");
    await limits.hit(`hook:${token}`, 1200, 60);
    const { tenantId } = account;
    const session = await this.db.runAs(tenantId, (tx) => this.couriers.session(tx, tenantId, courier));
    if (!session.def.webhook) throw new AppError("not_found", "Unknown address.");
    if (!isGenuine(session.def, session.hookSecret, raw, headers)) throw new AppError("unauthenticated", "Wrong webhook secret.");
    const payload = parseBody(raw, String(headers["content-type"] ?? ""));
    if (payload === undefined) throw new AppError("validation_failed", "The body isn't JSON.");
    const report = readWebhook(session.def, payload);
    const id = newId();
    const isNew = await this.db.runAs(tenantId, async (tx) => {
      await tx.courierAccount.updateMany({ where: { courier }, data: { lastHookAt: new Date() } });
      if (!report) return false; // a test call from the courier's panel
      const { count } = await tx.webhookEvent.createMany({ data: [{ id, tenantId, courier, dedupe: report.eventId ? `id:${report.eventId}`.slice(0, 200) : `body:${sha256(raw.toString("utf8"))}`, payload: payload as JsonInput }], skipDuplicates: true });
      return count === 1;
    });
    if (isNew) {
      // The courier is answered either way: the event is stored, and the sweep tries again.
      await this.work(tenantId, { id, courier, attempts: 0 }, session.def, report!).catch((err: unknown) => this.log.error({ err, tenantId, event: id }, "webhook event failed, will be tried again"));
    }
    return replyOf(session.def);
  }

  private async work(tenantId: string, e: { id: string; courier: string; attempts: number }, def: CourierDefinition, r: CourierReport): Promise<boolean> {
    await this.db.runAs(tenantId, (tx) => tx.webhookEvent.update({ where: { id: e.id }, data: { attempts: { increment: 1 } } }));
    const result = await this.booking.apply({ def, tenantId }, tenantId, r.consignmentId, { word: r.word, note: r.note, at: r.at, fee: r.fee, collected: r.collected }, r.action);
    const over = result !== null || e.attempts + 1 >= TRIES;
    await this.db.runAs(tenantId, (tx) => tx.webhookEvent.update({ where: { id: e.id }, data: { result: result ?? "unknown_parcel", processedAt: over ? new Date() : null } }));
    return result !== null;
  }

  /** Job: what couldn't be worked on yet, in the order it came. Old events are deleted. */
  async sweep(tenantId: string, now = new Date()): Promise<number> {
    const { waiting, defs } = await this.db.runAs(tenantId, async (tx) => {
      await tx.webhookEvent.deleteMany({ where: { receivedAt: { lt: new Date(now.getTime() - KEEP_DAYS * DAY) } } });
      const waiting = await tx.webhookEvent.findMany({ where: { processedAt: null, attempts: { lt: TRIES * 2 }, receivedAt: { lt: new Date(now.getTime() - 30_000) } }, orderBy: { id: "asc" }, take: 200 });
      const defs = new Map<string, CourierDefinition>();
      for (const c of new Set(waiting.map((w) => w.courier))) defs.set(c, (await this.couriers.definition(tx, c)).def);
      return { waiting, defs };
    });
    let n = 0;
    for (const e of waiting) {
      const def = defs.get(e.courier)!, r = readWebhook(def, e.payload);
      try {
        if (r && (await this.work(tenantId, e, def, r))) n++;
      } catch (err) {
        this.log.error({ err, tenantId, event: e.id }, "webhook event failed again");
        noteProblem({ source: "job", place: "hooks.sweep", err, tenantId });
      }
    }
    return n;
  }
}

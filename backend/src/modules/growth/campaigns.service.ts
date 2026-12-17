import { randomInt } from "node:crypto";
import { Inject, Injectable, Logger } from "@nestjs/common";
import type { Audience, CampaignActInput, CampaignDraft, CampaignInput, CampaignPage, CampaignPreview, CampaignQuery, CampaignStatus, CampaignView, OfferStop } from "@devengine/contracts/campaigns";
import { campaignText, nextOfferTime, offersAllowed, OFFER_HOURS } from "@devengine/core/growth";
import { smsSegments } from "@devengine/core/khata";
import { readTimeCursor, timeCursor } from "../../common/cursor.js";
import { AppError } from "../../common/errors/app-error.js";
import { ENV, type Env } from "../../config/env.js";
import { TenantDb, type JsonInput, type Tx } from "../../db/tenant-db.js";
import { lockSms, priceSms, smsUsage } from "../khata/sms-credit.js";
import { Messages } from "../khata/messages.service.js";
import { readSettings } from "../shop-settings/shop-settings.service.js";
import { EntitlementsService } from "../tenancy/entitlements.service.js";
import { ShopLookup } from "../tenancy/shop-lookup.js";
import { auditAs, type Who } from "../tenancy/who.js";
import { smsLimit } from "./order-messages.js";
import { wake } from "./wake.js";

const DAY = 86_400_000, BATCH = 100, ROUNDS = 5, AT_ONCE = 5;
/** More at once would fill a whole day: send it to a smaller group. */
const MOST = 20_000;
const CODE = "abcdefghjkmnpqrstuvwxyz23456789";
const newCode = () => Array.from({ length: 10 }, () => CODE[randomInt(CODE.length)]).join("");
type Person = { id: string; name_en: string; phone: string; stop_code: string | null; out: boolean };
type Row = NonNullable<Awaited<ReturnType<Tx["smsCampaign"]["findFirst"]>>>;

/** Offers by SMS to a group of customers. Prices are the same as of any other SMS; people who said no never get one. */
@Injectable()
export class CampaignsService {
  private readonly log = new Logger("Campaigns");
  constructor(
    @Inject(TenantDb) private readonly db: TenantDb, @Inject(Messages) private readonly messages: Messages, @Inject(EntitlementsService) private readonly entitlements: EntitlementsService, @Inject(ShopLookup) private readonly shops: ShopLookup, @Inject(ENV) private readonly env: Env,
  ) {}

  private link = (slug: string, code: string) => `${this.env.WEB_ORIGIN.replace(/\/$/, "")}/${slug}/stop/${code}`;

  /** Everybody the conditions fit. `out`: they said no, to offers or to all SMS. */
  private people(tx: Tx, a: Audience, now: Date): Promise<Person[]> {
    const ago = (days: number | null | undefined) => (days ? new Date(now.getTime() - days * DAY) : null), bought = ago(a.boughtDays), quiet = ago(a.quietDays), like = (v: string | undefined) => v?.replace(/[\\%_]/g, "\\$&") ?? null;
    const district = like(a.district), area = like(a.area);
    return tx.$queryRaw<Person[]>`
      select c.id, c.name_en, c.phone, c.stop_code, (c.no_offers or not c.opt_in_sms) as out from customers c
       where c.archived_at is null and c.phone ~ '^\\+8801[3-9][0-9]{8}$'
         and (${a.groupId ?? null}::uuid is null or c.group_id = ${a.groupId ?? null}::uuid) and (${a.tag ?? null}::text is null or ${a.tag ?? null}::text = any(c.tags))
         and (${bought}::timestamptz is null or exists (select 1 from sales s where s.customer_id = c.id and s.status <> 'void' and s.sold_at >= ${bought}))
         and (${quiet}::timestamptz is null or not exists (select 1 from sales s where s.customer_id = c.id and s.status <> 'void' and s.sold_at >= ${quiet}))
         and (${a.spentOver ?? null}::bigint is null or (select coalesce(sum(s.total - coalesce((select sum(r.total) from returns r where r.sale_id = s.id), 0)), 0) from sales s where s.customer_id = c.id and s.status <> 'void') >= ${a.spentOver ?? null}::bigint)
         and (not ${a.hasDue} or exists (select 1 from customer_balances b where b.customer_id = c.id and b.due > 0))
         and (${district}::text is null or exists (select 1 from customer_addresses x where x.customer_id = c.id and x.district ilike ${district}) or exists (select 1 from orders o where o.customer_id = c.id and o.district ilike ${district}))
         and (${area}::text is null or exists (select 1 from customer_addresses x where x.customer_id = c.id and x.area ilike ${area}) or exists (select 1 from orders o where o.customer_id = c.id and o.upazila ilike ${area}))
       order by c.id limit ${MOST + 1}`;
  }

  private async plan(tx: Tx, who: Who, slug: string, i: CampaignDraft, now: Date) {
    const promo = i.promotionId ? await tx.promotion.findFirst({ where: { id: i.promotionId } }) : null;
    if (i.promotionId && (!promo?.couponCode || promo.archivedAt || !promo.active || (promo.endsAt && promo.endsAt <= now))) throw new AppError("validation_failed", "Choose a coupon that works now.", [{ path: "promotionId", message: "wrong" }]);
    if (/\{coupon\}/.test(i.body) && !promo) throw new AppError("validation_failed", "Choose the coupon that goes into the message.", [{ path: "promotionId", message: "wrong" }]);
    const all = await this.people(tx, i.audience, now);
    if (all.length > MOST) throw new AppError("validation_failed", `More than ${MOST.toLocaleString("en-IN")} people. Choose a smaller group.`, [{ path: "audience", message: "wrong" }]);
    const shop = (await readSettings(tx, who.tenantId)).business.value.nameEn, list = all.filter((p) => !p.out);
    const text = (p: Pick<Person, "name_en" | "stop_code">) => campaignText(i.body, { name: p.name_en, shop, coupon: promo?.couponCode ?? "", stop: this.link(slug, p.stop_code ?? "xxxxxxxxxx") });
    const people = list.map((p) => ({ ...p, parts: smsSegments(text(p)) }));
    return { promo, people, optedOut: all.length - list.length, parts: people.reduce((n, p) => n + p.parts, 0), sample: text(people[0] ?? { name_en: "Rahim Uddin", stop_code: null }) };
  }

  preview(who: Who, slug: string, i: CampaignDraft, now = new Date()): Promise<CampaignPreview> {
    return this.db.run(async (tx) => {
      const p = await this.plan(tx, who, slug, i, now), sms = await smsUsage(tx, who.max("limit.sms_month"));
      const each = p.people.map((x) => x.parts);
      return {
        people: p.people.length, parts: p.parts, each: each.length ? { min: each.reduce((a, b) => Math.min(a, b)), max: each.reduce((a, b) => Math.max(a, b)) } : { min: smsSegments(p.sample), max: smsSegments(p.sample) }, optedOut: p.optedOut, sample: p.sample, sms,
        enough: sms.limit === null || p.parts <= Math.max(0, sms.limit - sms.used) + sms.credits, firstAt: nextOfferTime(now).toISOString(),
      };
    }, { timeout: 30_000 });
  }

  /** What the person agreed to is what is stored: if the list or the price is another by now, nothing is sent. */
  create(who: Who, slug: string, i: CampaignInput, now = new Date()): Promise<CampaignView> {
    return this.db.run(async (tx) => {
      await tx.$queryRaw`select pg_advisory_xact_lock(hashtextextended(${`campaign:${i.id}`}, 0))::text`;
      const had = await tx.smsCampaign.findFirst({ where: { id: i.id } });
      if (had) return (await this.views(tx, [had]))[0];
      const p = await this.plan(tx, who, slug, i, now), sms = await smsUsage(tx, who.max("limit.sms_month"));
      if (!p.people.length) throw new AppError("validation_failed", "Nobody fits these conditions.", [{ path: "audience", message: "wrong" }]);
      if (p.people.length !== i.people || p.parts !== i.parts) throw new AppError("price_changed", "The list changed. Look at the number and the cost again.", { people: p.people.length, parts: p.parts });
      if (sms.limit !== null && p.parts > Math.max(0, sms.limit - sms.used) + sms.credits) throw new AppError("limit_reached", "Not enough SMS credit for everybody. Buy SMS or choose a smaller group.", { limit: "limit.sms_month", used: sms.used, max: sms.limit });
      const want = i.sendAt ? new Date(i.sendAt) : now;
      if (want.getTime() > now.getTime() + 90 * DAY) throw new AppError("validation_failed", "Choose a time within 90 days.", [{ path: "sendAt", message: "wrong" }]);
      const row = await tx.smsCampaign.create({
        data: { id: i.id, tenantId: who.tenantId, name: i.name, audience: i.audience as JsonInput, body: i.body, promotionId: p.promo?.id ?? null, coupon: p.promo?.couponCode ?? null, status: "scheduled", sendAt: nextOfferTime(want > now ? want : now), people: p.people.length, parts: p.parts, byId: who.userId, byName: who.name, createdAt: now },
      });
      const fresh = p.people.filter((x) => !x.stop_code);
      if (fresh.length) await tx.$executeRaw`update customers c set stop_code = x.code from unnest(${fresh.map((x) => x.id)}::uuid[], ${fresh.map(newCode)}::text[]) as x(id, code) where c.id = x.id and c.stop_code is null`;
      await tx.$executeRaw`insert into sms_campaign_people (tenant_id, campaign_id, customer_id, parts) select ${who.tenantId}::uuid, ${i.id}::uuid, x.id, x.parts from unnest(${p.people.map((x) => x.id)}::uuid[], ${p.people.map((x) => x.parts)}::int[]) as x(id, parts)`;
      await auditAs(tx, who, "campaign.create", `campaign:${i.id}`, { people: p.people.length, parts: p.parts });
      wake(tx, who.tenantId);
      return (await this.views(tx, [row]))[0];
    }, { timeout: 60_000 });
  }

  list(who: Who, q: CampaignQuery): Promise<CampaignPage> {
    return this.db.run(async (tx) => {
      const after = q.cursor ? readTimeCursor(q.cursor) : null;
      const rows = await tx.smsCampaign.findMany({ where: after ? { OR: [{ createdAt: { lt: after.at } }, { createdAt: after.at, id: { lt: after.id } }] } : {}, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: q.limit + 1 });
      const page = rows.slice(0, q.limit), last = page.at(-1);
      return { items: await this.views(tx, page), nextCursor: rows.length > q.limit && last ? timeCursor(last.createdAt, last.id) : null, sms: q.cursor ? null : await smsUsage(tx, who.max("limit.sms_month")) };
    });
  }

  act(who: Who, id: string, i: CampaignActInput, now = new Date()): Promise<CampaignView> {
    return this.db.run(async (tx) => {
      const c = await this.locked(tx, id);
      if (!c) throw new AppError("not_found", "Campaign not found.");
      const to: CampaignStatus = i.action === "pause" ? "paused" : i.action === "cancel" ? "cancelled" : c.startedAt ? "sending" : "scheduled";
      if (c.status === to) return (await this.views(tx, [c]))[0];
      if (c.status === "done" || c.status === "cancelled" || (i.action === "resume" && c.status !== "paused")) throw new AppError("validation_failed", "This campaign is over.", { reason: "over" });
      const row = await tx.smsCampaign.update({ where: { id }, data: { status: to, reason: null, ...(to === "cancelled" ? { endedAt: now } : {}) } });
      if (to === "cancelled") await tx.smsCampaignPerson.updateMany({ where: { campaignId: id, status: "waiting" }, data: { status: "skipped" } });
      await auditAs(tx, who, `campaign.${i.action}`, `campaign:${id}`);
      if (i.action === "resume") wake(tx, who.tenantId);
      return (await this.views(tx, [row]))[0];
    });
  }

  private async locked(tx: Tx, id: string): Promise<Row | null> {
    await tx.$queryRaw`select id from sms_campaigns where id = ${id}::uuid for update`;
    return tx.smsCampaign.findFirst({ where: { id } });
  }

  private async views(tx: Tx, rows: Row[]): Promise<CampaignView[]> {
    if (!rows.length) return [];
    const ids = rows.map((r) => r.id);
    const done = await tx.$queryRaw<{ id: string; waiting: number; sent: number; delivered: number; failed: number; skipped: number; parts: number }[]>`
      select p.campaign_id as id, count(*) filter (where p.status = 'waiting' or m.status in ('queued', 'held_dnd'))::int as waiting, count(*) filter (where m.status = 'sent')::int as sent, count(*) filter (where m.status = 'delivered')::int as delivered,
             count(*) filter (where m.status in ('failed', 'blocked_limit'))::int as failed, count(*) filter (where p.status = 'skipped' or m.status = 'blocked_opt_out')::int as skipped, coalesce(sum(m.segments) filter (where m.status in ('queued', 'held_dnd', 'sent', 'delivered')), 0)::int as parts
        from sms_campaign_people p left join messages m on m.id = p.message_id where p.campaign_id = any(${ids}::uuid[]) group by 1`;
    // Counted from the moment it began, by people who really got it. An order that was cancelled gave its coupon back.
    const sales = await tx.$queryRaw<{ id: string; count: number; amount: bigint; discount: bigint }[]>`
      select c.id, count(*)::int as count, coalesce(sum(coalesce(s.total, o.total)), 0)::bigint as amount, coalesce(sum(r.amount), 0)::bigint as discount
        from sms_campaigns c join promotion_redemptions r on r.promotion_id = c.promotion_id and r.released_at is null and r.at >= c.started_at
        join sms_campaign_people p on p.campaign_id = c.id and p.customer_id = r.customer_id and p.status = 'done'
        left join sales s on s.id = r.sale_id left join orders o on o.id = r.order_id where c.id = any(${ids}::uuid[]) group by 1`;
    const none = { waiting: 0, sent: 0, delivered: 0, failed: 0, skipped: 0, parts: 0 };
    return rows.map((c) => {
      const { id: _, ...result } = done.find((d) => d.id === c.id) ?? { id: c.id, ...none }, s = sales.find((x) => x.id === c.id);
      return {
        id: c.id, name: c.name, body: c.body, audience: c.audience as Audience, coupon: c.coupon, status: c.status as CampaignStatus, reason: c.reason as CampaignView["reason"], sendAt: c.sendAt.toISOString(), people: c.people, parts: c.parts, by: c.byName, createdAt: c.createdAt.toISOString(),
        startedAt: c.startedAt?.toISOString() ?? null, endedAt: c.endedAt?.toISOString() ?? null, result, sales: c.promotionId ? { count: s?.count ?? 0, amount: Number(s?.amount ?? 0), discount: Number(s?.discount ?? 0) } : null,
      };
    });
  }

  // ── sending ───────────────────────────────────────────────────────────────────────────
  /** Job: some batches of what is due. Returns true when there is more to do right now. */
  async run(tenantId: string, now = new Date()): Promise<boolean> {
    if (!offersAllowed(now)) return false;
    const due = await this.db.runAs(tenantId, (tx) => tx.smsCampaign.findMany({ where: { OR: [{ status: "sending" }, { status: "scheduled", sendAt: { lte: now } }] }, select: { id: true }, orderBy: { sendAt: "asc" }, take: 20 }));
    let rounds = 0;
    for (const { id } of due) {
      for (let more = true; more; rounds++) {
        if (rounds >= ROUNDS) return true; // other shops are waiting too
        const r = await this.batch(tenantId, id, now);
        more = r.more;
        for (let i = 0; i < r.queued.length; i += AT_ONCE) await Promise.all(r.queued.slice(i, i + AT_ONCE).map((m) => this.messages.deliver(tenantId, m)));
      }
    }
    return false;
  }

  private async batch(tenantId: string, id: string, now: Date): Promise<{ more: boolean; queued: string[] }> {
    const state = await this.entitlements.load(tenantId, now), slug = state.tenant.slug;
    return this.db.runAs(tenantId, async (tx) => {
      // The campaign is locked for the batch: "pause" takes hold between two batches, and nobody else sends it meanwhile.
      const c = await this.locked(tx, id);
      if (!c || (c.status !== "sending" && c.status !== "scheduled")) return { more: false, queued: [] };
      const pause = async (reason: "credits" | "plan") => void (await tx.smsCampaign.update({ where: { id }, data: { status: "paused", reason } }));
      if (state.effective.mode !== "full" || !state.effective.features.has("promo.sms_campaigns")) { await pause("plan"); return { more: false, queued: [] }; }
      await tx.smsCampaign.update({ where: { id }, data: { status: "sending", startedAt: c.startedAt ?? now } });
      const list = await tx.smsCampaignPerson.findMany({ where: { campaignId: id, status: "waiting" }, include: { customer: true }, orderBy: { customerId: "asc" }, take: BATCH });
      const shop = (await readSettings(tx, tenantId)).business.value.nameEn, limit = smsLimit(state), queued: string[] = [];
      await lockSms(tx, tenantId);
      for (const p of list) {
        const u = p.customer, mark = (status: string, messageId: string | null = null) => tx.smsCampaignPerson.updateMany({ where: { campaignId: id, customerId: p.customerId }, data: { status, messageId } });
        if (u.noOffers || !u.optInSms || u.archivedAt) { await mark("skipped"); continue; }
        const body = campaignText(c.body, { name: u.nameEn, shop, coupon: c.coupon ?? "", stop: this.link(slug, u.stopCode ?? "") });
        if (!(await priceSms(tx, smsSegments(body), limit, now))) {
          await pause("credits"); // nobody is lost: it goes on from here when there is credit again
          this.log.log({ tenantId, campaignId: id }, "campaign paused: no SMS credit");
          return { more: false, queued };
        }
        const m = await this.messages.queue(tx, { tenantId, byId: c.byId, byName: c.byName }, { channel: "sms", to: u.phone, kind: "offer", body, customer: u, campaignId: id }, { limit, quiet: OFFER_HOURS, now });
        await mark("done", m.id);
        queued.push(m.id);
      }
      const left = await tx.smsCampaignPerson.count({ where: { campaignId: id, status: "waiting" } });
      if (!left) await tx.smsCampaign.update({ where: { id }, data: { status: "done", endedAt: now } });
      return { more: left > 0, queued };
    }, { timeout: 60_000 });
  }

  // ── "don't send me offers" ────────────────────────────────────────────────────────────
  private async byCode<T>(slug: string, code: string, f: (tx: Tx, tenantId: string, c: { id: string; noOffers: boolean }) => Promise<T>): Promise<T> {
    const tenantId = /^[a-z0-9]{10}$/.test(code) ? await this.shops.idOf(slug) : null;
    if (!tenantId) throw new AppError("not_found", "This link doesn't work.");
    return this.db.runAs(tenantId, async (tx) => {
      const c = await tx.customer.findFirst({ where: { stopCode: code }, select: { id: true, noOffers: true } });
      if (!c) throw new AppError("not_found", "This link doesn't work.");
      return f(tx, tenantId, c);
    });
  }
  /** No name and no number: whoever has the link sees only the shop and the choice. */
  stopView(slug: string, code: string): Promise<OfferStop> {
    return this.byCode(slug, code, async (tx, tenantId, c) => { const b = (await readSettings(tx, tenantId)).business.value; return { shop: b.nameEn, shopBn: b.nameBn || b.nameEn, stopped: c.noOffers }; });
  }
  stop(slug: string, code: string, stop: boolean): Promise<OfferStop> {
    return this.byCode(slug, code, async (tx, tenantId, c) => {
      await tx.customer.update({ where: { id: c.id }, data: { noOffers: stop } });
      const b = (await readSettings(tx, tenantId)).business.value;
      return { shop: b.nameEn, shopBn: b.nameBn || b.nameEn, stopped: stop };
    });
  }
}

import { Inject, Injectable } from "@nestjs/common";
import { fillText } from "@devengine/core/growth";
import type { DraftInput, DraftPage, DraftQuery, DraftStatus, DraftUpdateInput, DraftView } from "@devengine/contracts/growth";
import { DRAFT_STATUS } from "@devengine/contracts/growth";
import { AppError } from "../../common/errors/app-error.js";
import { newId } from "../../common/ids.js";
import { readTimeCursor, timeCursor } from "../../common/cursor.js";
import { ENV, type Env } from "../../config/env.js";
import { TenantDb, type JsonInput, type Tx } from "../../db/tenant-db.js";
import { Messages } from "../khata/messages.service.js";
import { bySystem } from "../money/ledgers.js";
import { readSettings } from "../shop-settings/shop-settings.service.js";
import { EntitlementsService } from "../tenancy/entitlements.service.js";
import { publicUrl } from "../tenancy/store-reader.js";
import { auditAs, type Who } from "../tenancy/who.js";
import { smsLimit } from "./order-messages.js";
import { readGrowth } from "./settings.js";

const DAY = 86_400_000;
/** At most this many are kept for a shop: a flood of made-up numbers can't fill the database. */
const MOST = 5_000;
const WITH = { order: { select: { orderNo: true } } } as const;
type Row = Awaited<ReturnType<Tx["checkoutDraft"]["findMany"]>>[number] & { order: { orderNo: string } | null };
const view = (d: Row): DraftView => ({
  id: d.id, name: d.name, phone: d.phone, district: d.district, upazila: d.upazila, line: d.line, items: d.items as DraftView["items"], value: Number(d.value), status: d.status as DraftStatus, note: d.note, orderId: d.orderId, orderNo: d.order?.orderNo ?? null,
  smsAt: d.smsAt?.toISOString() ?? null, by: d.byName, createdAt: d.createdAt.toISOString(), seenAt: d.seenAt.toISOString(),
});

/** Checkouts that were started and left. */
@Injectable()
export class DraftsService {
  constructor(@Inject(TenantDb) private readonly db: TenantDb, @Inject(Messages) private readonly messages: Messages, @Inject(EntitlementsService) private readonly entitlements: EntitlementsService, @Inject(ENV) private readonly env: Env) {}

  /** From the website. Names and prices come from the shop, never from the browser. `isNew` may refuse another number. */
  async keep(who: Who, i: DraftInput, price: (tx: Tx) => Promise<DraftView["items"]>, isNew: () => Promise<void>, now = new Date()): Promise<void> {
    if (!who.has("orders.incomplete")) return;
    await this.db.run(async (tx) => {
      if (!(await readGrowth(tx)).unfinished.on) return;
      const items = await price(tx);
      if (!items.length) return;
      const at = { name: i.name, phone: i.phone, district: i.district, upazila: i.upazila, line: i.line, items: items as unknown as JsonInput, value: BigInt(items.reduce((n, l) => n + l.price * l.qty, 0)), seenAt: now };
      const old = await tx.checkoutDraft.findFirst({ where: { visitor: i.visitor }, select: { id: true, phone: true } });
      if (old?.phone !== i.phone) await isNew();
      if (old) await tx.checkoutDraft.updateMany({ where: { id: old.id }, data: at });
      else if ((await tx.checkoutDraft.count()) < MOST) await tx.checkoutDraft.createMany({ data: [{ id: newId(), tenantId: who.tenantId, visitor: i.visitor, ...at }], skipDuplicates: true });
    });
  }

  /** The order was placed. A draft somebody called about is a win for the list; the others are just gone. */
  async finished(tx: Tx, o: { orderId: string; phone: string; visitor?: string }, now = new Date()): Promise<void> {
    const mine = { OR: [{ phone: o.phone }, ...(o.visitor ? [{ visitor: o.visitor }] : [])], status: { in: ["new", "called", "lost"] }, orderId: null };
    const touched = await tx.checkoutDraft.findFirst({ where: { ...mine, touchedAt: { not: null } }, orderBy: { seenAt: "desc" }, select: { id: true } });
    if (touched) await tx.checkoutDraft.update({ where: { id: touched.id }, data: { status: "won", orderId: o.orderId, touchedAt: now } });
    await tx.checkoutDraft.deleteMany({ where: mine });
  }

  list(q: DraftQuery, now = new Date()): Promise<DraftPage> {
    return this.db.run(async (tx) => {
      const after = q.cursor ? readTimeCursor(q.cursor) : null, digits = q.q?.replace(/\D/g, "").replace(/^88/, "");
      const rows = await tx.checkoutDraft.findMany({
        where: { AND: [q.status ? { status: q.status } : {}, q.q ? { OR: [{ name: { contains: q.q, mode: "insensitive" } }, ...(digits ? [{ phone: { contains: digits } }] : [])] } : {}, after ? { OR: [{ seenAt: { lt: after.at } }, { seenAt: after.at, id: { lt: after.id } }] } : {}] },
        include: WITH, orderBy: [{ seenAt: "desc" }, { id: "desc" }], take: q.limit + 1,
      });
      const page = rows.slice(0, q.limit), last = page.at(-1);
      let summary: DraftPage["summary"] = null;
      if (!q.cursor) {
        const all = await tx.checkoutDraft.groupBy({ by: ["status"], _count: true, _sum: { value: true } }), month = await tx.checkoutDraft.groupBy({ by: ["status"], where: { seenAt: { gte: new Date(now.getTime() - 30 * DAY) } }, _sum: { value: true } });
        const sum = (of: { status: string; _sum: { value: bigint | null } }[], ...s: string[]) => of.filter((x) => s.includes(x.status)).reduce((n, x) => n + Number(x._sum.value ?? 0), 0);
        summary = { counts: Object.fromEntries(DRAFT_STATUS.map((s) => [s, all.find((x) => x.status === s)?._count ?? 0])) as Record<DraftStatus, number>, open: sum(all, "new", "called"), lost: sum(month, "lost"), won: sum(month, "won") };
      }
      return { items: page.map(view), nextCursor: rows.length > q.limit && last ? timeCursor(last.seenAt, last.id) : null, summary };
    });
  }

  one(id: string): Promise<DraftView> {
    return this.db.run((tx) => this.read(tx, id));
  }
  private async read(tx: Tx, id: string): Promise<DraftView> {
    const d = await tx.checkoutDraft.findFirst({ where: { id }, include: WITH });
    if (!d) throw new AppError("not_found", "This unfinished order is gone: the customer ordered, or it got too old.");
    return view(d);
  }

  update(who: Who, id: string, i: DraftUpdateInput, now = new Date()): Promise<DraftView> {
    return this.db.run(async (tx) => {
      await this.read(tx, id);
      if (i.orderId && (i.status !== "won" || !(await tx.order.count({ where: { id: i.orderId } })))) throw new AppError("not_found", "Order not found.");
      await tx.checkoutDraft.update({ where: { id }, data: { status: i.status, note: i.note ?? null, byName: who.name, touchedAt: now, ...(i.orderId ? { orderId: i.orderId } : i.status === "won" ? {} : { orderId: null }) } });
      await auditAs(tx, who, "unfinished.update", `unfinished:${id}`, { status: i.status });
      return this.read(tx, id);
    });
  }

  /** Job: the one automatic SMS. Only drafts from after it was switched on, once each, and once a day per number. */
  async remind(tenantId: string, now = new Date()): Promise<number> {
    const state = await this.entitlements.load(tenantId, now);
    if (state.effective.mode !== "full" || !state.effective.features.has("orders.incomplete")) return 0;
    const ids = await this.db.runAs(tenantId, async (tx) => {
      const { on, sms } = (await readGrowth(tx)).unfinished;
      if (!on || !sms.on || !sms.since) return [];
      const live = (await tx.storefront.count({ where: { status: "live" } })) > 0;
      if (!live) return [];
      const rows = await tx.$queryRaw<{ id: string; phone: string; name: string }[]>`
        select id, phone, name from store_checkout_drafts where status = 'new' and sms_at is null and created_at >= ${new Date(sms.since)}
           and seen_at <= ${new Date(now.getTime() - sms.afterMinutes * 60_000)} and seen_at > ${new Date(now.getTime() - DAY)} order by seen_at, id limit 200 for update skip locked`;
      const settings = await readSettings(tx, tenantId), url = await publicUrl(tx, this.env, (f) => state.effective.features.has(f), state.tenant.slug), queued: string[] = [], told = new Set<string>();
      for (const d of rows) {
        const to = `+88${d.phone}`, customer = await tx.customer.findFirst({ where: { phone: to }, select: { id: true, optInSms: true, noOffers: true } });
        const quiet = told.has(d.phone) || customer?.optInSms === false || customer?.noOffers || (await tx.message.count({ where: { to, kind: "unfinished", at: { gt: new Date(now.getTime() - DAY) } } })) > 0;
        told.add(d.phone);
        await tx.checkoutDraft.update({ where: { id: d.id }, data: quiet ? { smsAt: now } : { smsAt: now, touchedAt: now } });
        if (quiet) continue;
        const m = await this.messages.queue(tx, bySystem(tenantId), { channel: "sms", to, kind: "unfinished", body: fillText(sms.text, { customer: d.name.split(/\s+/)[0] ?? "", shop: settings.business.value.nameEn, link: `${url}/checkout` }), customer }, { limit: smsLimit(state), quiet: settings.khata.value.khata, now });
        if (m.status === "queued") queued.push(m.id);
      }
      return queued;
    }, { timeout: 60_000 });
    for (const id of ids) await this.messages.deliver(tenantId, id);
    return ids.length;
  }

  /** Job: too old to keep. */
  async sweep(tenantId: string, now = new Date()): Promise<number> {
    return this.db.runAs(tenantId, async (tx) => (await tx.checkoutDraft.deleteMany({ where: { seenAt: { lt: new Date(now.getTime() - (await readGrowth(tx)).unfinished.keepDays * DAY) } } })).count);
  }
}

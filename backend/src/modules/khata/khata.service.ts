import { Inject, Injectable } from "@nestjs/common";
import type {
  KhataDone, KhataEntryInput, KhataEntryView, KhataOverview, KhataPage, KhataQuery, MessageDone, MessageInput, ReminderInput, ReminderView, ShareLinkInput, ShareLinkView, StatementView,
} from "@devengine/contracts/khata";
import { REVERSIBLE, nextReminderAt, takaText, type KhataRef } from "@devengine/core/khata";
import { dhakaDay, entryTime } from "@devengine/core/time";
import { normPhone } from "@devengine/core/team/permissions";
import { AppError } from "../../common/errors/app-error.js";
import { RateLimiter } from "../../common/rate-limit.js";
import { newId } from "../../common/ids.js";
import { isUniqueClash } from "../../db/errors.js";
import { TenantDb, type Tx } from "../../db/tenant-db.js";
import { FileStorage } from "../../storage/storage.js";
import { drawerFor, lockSession } from "../cash/sessions.js";
import { byWho, lockBalance, postKhata } from "../money/ledgers.js";
import { readPhoto, withPhoto } from "../money/photos.js";
import { readSettings } from "../shop-settings/shop-settings.service.js";
import { cursorId } from "../stock/stock.service.js";
import { EntitlementsService } from "../tenancy/entitlements.service.js";
import { ShopLookup } from "../tenancy/shop-lookup.js";
import { assertBranches, auditAs, type Who } from "../tenancy/who.js";
import { khataAges } from "./ageing.js";
import { Messages, messageView, newToken } from "./messages.service.js";
import { smsUsage } from "./sms-credit.js";

const WITH = { reversal: { select: { id: true } } };
const find = (tx: Tx, where: object, take: number) => tx.khataEntry.findMany({ where, include: WITH, orderBy: [{ at: "desc" }, { id: "desc" }], take });
type Row = Awaited<ReturnType<typeof find>>[number];
const view = (e: Row, balance?: number): KhataEntryView => ({
  id: e.id, customerId: e.customerId, kind: e.kind as KhataEntryView["kind"], amount: Number(e.amount), refType: e.refType as KhataRef, refId: e.refId, method: e.method as KhataEntryView["method"], trxId: e.trxId ?? undefined,
  branchId: e.branchId, sessionId: e.sessionId, note: e.note ?? undefined, hasPhoto: !!e.photoKey, at: e.at.toISOString(), by: e.byName, reverses: e.reverses, reversedBy: e.reversal?.id ?? null, reason: e.reason ?? undefined, balance,
});
export const reminderView = (r: NonNullable<Awaited<ReturnType<Tx["reminder"]["findFirst"]>>>): ReminderView => ({
  id: r.id, customerId: r.customerId, channel: r.channel as ReminderView["channel"], everyDays: r.everyDays, nextAt: r.nextAt.toISOString(), active: r.active, createdAt: r.createdAt.toISOString(), by: r.byName,
});
export const linkView = (l: NonNullable<Awaited<ReturnType<Tx["shareLink"]["findFirst"]>>>): ShareLinkView => ({
  token: l.token, customerId: l.customerId, createdAt: l.createdAt.toISOString(), expiresAt: l.expiresAt.toISOString(), views: l.views, by: l.byName, revokedAt: l.revokedAt?.toISOString() ?? null,
});
const DAY = 86_400_000;
const STATEMENT_ROWS = 200;

/** Khata: money owed by customers. Entries are only ever added; a mistake is undone by its reversal. */
@Injectable()
export class KhataService {
  constructor(
    @Inject(TenantDb) private readonly db: TenantDb, @Inject(FileStorage) private readonly files: FileStorage, @Inject(Messages) private readonly messages: Messages,
    @Inject(RateLimiter) private readonly limiter: RateLimiter, @Inject(ShopLookup) private readonly shops: ShopLookup, @Inject(EntitlementsService) private readonly entitlements: EntitlementsService,
  ) {}

  overview(who: Who): Promise<KhataOverview> {
    return this.db.run(async (tx) => {
      const balances = await tx.customerBalance.findMany({ where: { due: { not: 0 } }, select: { customerId: true, due: true }, orderBy: { due: "desc" } });
      const ages = await khataAges(tx, balances.map((b) => b.customerId));
      const accounts = balances.map((b) => {
        const a = ages.get(b.customerId)!;
        return { customerId: b.customerId, due: Number(b.due), lastAt: a?.lastAt ?? null, ageing: a?.ageing ?? { b0: 0, b30: 0, b60: 0, b90: 0, total: 0, oldestDays: 0 } };
      });
      const owing = accounts.filter((a) => a.due > 0);
      const since = new Date(`${dhakaDay(new Date())}T00:00:00+06:00`);
      const reminders = await tx.reminder.findMany({ where: { active: true }, orderBy: { nextAt: "asc" }, take: 2000 });
      const held = await tx.message.findMany({ where: { status: "held_dnd" }, orderBy: { sendAt: "asc" }, take: 500 });
      return {
        get: owing.reduce((s, a) => s + a.due, 0), give: accounts.filter((a) => a.due < 0).reduce((s, a) => s - a.due, 0), owing: owing.length, accounts,
        today: (await find(tx, { at: { gte: since } }, 1000)).map((e) => view(e)), recent: (await find(tx, {}, 30)).map((e) => view(e)), reminders: reminders.map(reminderView), held: held.map(messageView), sms: await smsUsage(tx, who.max("limit.sms_month")),
      };
    });
  }

  ledger(customerId: string, q: KhataQuery): Promise<KhataPage> {
    return this.db.run(async (tx) => {
      await this.customer(tx, customerId);
      const after = q.cursor ? await tx.khataEntry.findFirst({ where: { id: cursorId(q.cursor), customerId }, select: { id: true, at: true } }) : null;
      if (q.cursor && !after) throw new AppError("validation_failed", "Bad cursor.", [{ path: "cursor", message: "invalid" }]);
      const rows = await find(tx, { customerId, ...(after ? { OR: [{ at: { lt: after.at } }, { at: after.at, id: { lt: after.id } }] } : {}) }, q.limit + 1);
      const page = rows.slice(0, q.limit);
      return { items: await this.withBalance(tx, customerId, page), nextCursor: rows.length > q.limit ? page[page.length - 1].id : null };
    });
  }

  /** The balance after each row: everything up to the newest one shown, then back down the page. */
  private async withBalance(tx: Tx, customerId: string, page: Row[]): Promise<KhataEntryView[]> {
    if (!page.length) return [];
    const [{ upto }] = await tx.$queryRaw<{ upto: bigint }[]>`
      select coalesce(sum(case when kind = 'gave' then amount else -amount end), 0)::bigint as upto from khata_entries where customer_id = ${customerId}::uuid and (at, id) <= (${page[0].at}::timestamptz, ${page[0].id}::uuid)`;
    let balance = Number(upto);
    return page.map((e) => {
      const v = view(e, balance);
      balance -= e.kind === "gave" ? v.amount : -v.amount;
      return v;
    });
  }

  add(who: Who, customerId: string, i: KhataEntryInput): Promise<KhataDone> {
    const at = entryTime(i.date, new Date());
    if (!at) throw new AppError("validation_failed", "The date can't be in the future.", [{ path: "date", message: "future" }]);
    return withPhoto(this.files, who.tenantId, i.photo, (photoKey) => this.db.run(async (tx) => {
      const c = await this.customer(tx, customerId);
      if (c.archivedAt) throw new AppError("validation_failed", "This customer was removed. Restore them first.");
      const session = i.sessionId ? await drawerFor(tx, who, i.sessionId) : null;
      if (i.branchId) await assertBranches(tx, who, [i.branchId]);
      const method = i.kind === "got" ? i.method : null;
      const id = await postKhata(tx, byWho(who), {
        customerId, kind: i.kind, amount: i.amount, refType: i.kind === "got" && method ? "collection" : "manual", method, trxId: i.kind === "got" ? i.trxId : null, branchId: session?.branch_id ?? i.branchId, sessionId: session?.id,
        note: i.note, photoKey, at,
      });
      await auditAs(tx, who, i.kind === "got" ? "khata.got" : "khata.gave", `customer:${customerId}`, { amount: i.amount, method });
      return this.done(tx, who, customerId, id);
    }));
  }

  /** "Delete" = an entry of the other kind. What a sale wrote is undone by voiding or returning the sale. */
  async reverse(who: Who, id: string, i: { reason: string; sessionId?: string | null }): Promise<KhataDone> {
    try {
      return await this.db.run(async (tx) => {
        const [e] = await find(tx, { id }, 1);
        if (!e) throw new AppError("not_found", "Entry not found.");
        if (e.reversal) throw new AppError("version_conflict", "This entry is already reversed.");
        if (e.reverses) throw new AppError("validation_failed", "A reversal can't be reversed: add a new entry instead.");
        if (!REVERSIBLE.includes(e.refType as KhataRef)) throw new AppError("validation_failed", "This entry belongs to a sale: void or return the sale instead.");
        const sessionId = await reversalSession(tx, who, e.sessionId, i.sessionId);
        const kind = e.kind === "gave" ? "got" : "gave";
        const rev = await postKhata(tx, byWho(who), {
          customerId: e.customerId, kind, amount: Number(e.amount), refType: e.refType as KhataRef, refId: e.refId, method: e.method, branchId: e.branchId, sessionId, note: e.note, reverses: e.id, reason: i.reason, at: new Date(),
        });
        await auditAs(tx, who, "khata.reverse", `customer:${e.customerId}`, { kind: e.kind, amount: Number(e.amount) });
        return this.done(tx, who, e.customerId, rev);
      });
    } catch (e) {
      if (isUniqueClash(e)) throw new AppError("version_conflict", "This entry is already reversed.");
      throw e;
    }
  }

  async photo(id: string): Promise<Buffer> {
    return readPhoto(this.files, (await this.db.run((tx) => tx.khataEntry.findFirst({ where: { id }, select: { photoKey: true } })))?.photoKey);
  }

  // ── reminders and messages ────────────────────────────────────────────────────────────
  setReminder(who: Who, customerId: string, i: ReminderInput): Promise<ReminderView | null> {
    return this.db.run(async (tx) => {
      await this.customer(tx, customerId);
      const have = await tx.reminder.findFirst({ where: { customerId } });
      if (!i.everyDays) {
        if (!have?.active) return have && reminderView(have);
        await auditAs(tx, who, "khata.reminder_stop", `customer:${customerId}`);
        return reminderView(await tx.reminder.update({ where: { id: have.id }, data: { active: false } }));
      }
      const data = { channel: i.channel, everyDays: i.everyDays, nextAt: nextReminderAt(new Date(), i.everyDays), active: true, byId: who.userId, byName: who.name };
      const row = await tx.reminder.upsert({ where: { tenantId_customerId: { tenantId: who.tenantId, customerId } }, create: { id: newId(), tenantId: who.tenantId, customerId, ...data }, update: data });
      await auditAs(tx, who, "khata.reminder_schedule", `customer:${customerId}`, { everyDays: i.everyDays, channel: i.channel });
      return reminderView(row);
    });
  }

  async send(who: Who, i: MessageInput): Promise<MessageDone> {
    await this.limiter.hit(`msg:${who.tenantId}:${who.userId}`, 120, 3600, "That's a lot of messages. Wait a little and try again.");
    const { message, sms } = await this.db.run(async (tx) => {
      const c = i.customerId ? await this.customer(tx, i.customerId) : null;
      const to = c?.phone ?? normPhone(i.to ?? "");
      if (!to) throw new AppError("validation_failed", "Not a Bangladesh mobile number.", [{ path: "to", message: "phone" }]);
      const set = await readSettings(tx, who.tenantId), quiet = set.khata.value.khata, shop = set.business.value.nameEn;
      const due = c && i.kind === "reminder" ? ((await tx.customerBalance.findFirst({ where: { customerId: c.id }, select: { due: true } }))?.due ?? 0n) : 0n;
      // What is sent from here goes over the shop's own WhatsApp number when it chose that; SMS stays the way behind it.
      const m = i.channel === "sms" && i.kind !== "statement"
        ? await this.messages.send(tx, byWho(who), { use: i.kind, to, kind: i.kind, body: i.body, vars: { customer: c?.nameEn ?? "", shop, amount: takaText(Number(due)), pay_link: /https?:\/\/\S+/.exec(i.body)?.[0] ?? "" }, customer: c }, { limit: who.max("limit.sms_month"), quiet, whatsapp: who.has("messages.whatsapp_api") })
        : await this.messages.queue(tx, byWho(who), { channel: i.channel, to, kind: i.kind, body: i.body, customer: c }, { limit: who.max("limit.sms_month"), quiet });
      if (c && i.kind === "reminder") {
        // Reminded by hand: the next one counts from today.
        const r = await tx.reminder.findFirst({ where: { customerId: c.id, active: true } });
        if (r && !m.status.startsWith("blocked")) await tx.reminder.update({ where: { id: r.id }, data: { nextAt: nextReminderAt(new Date(), r.everyDays) } });
        await auditAs(tx, who, `khata.remind_${i.channel}`, `customer:${c.id}`, { status: m.status });
      }
      return { message: m, sms: await smsUsage(tx, who.max("limit.sms_month")) };
    });
    return { message: message.status === "queued" ? ((await this.messages.deliver(who.tenantId, message.id)) ?? message) : message, sms };
  }

  // ── statement links ───────────────────────────────────────────────────────────────────
  createLink(who: Who, customerId: string, i: ShareLinkInput): Promise<ShareLinkView> {
    return this.db.run(async (tx) => {
      await this.customer(tx, customerId);
      const days = i.days ?? (await readSettings(tx, who.tenantId)).khata.value.khata.statementDays;
      const row = await tx.shareLink.create({ data: { ...byWho(who), token: newToken(), customerId, expiresAt: new Date(Date.now() + days * DAY) } });
      await auditAs(tx, who, "khata.share_link", `customer:${customerId}`, { days });
      return linkView(row);
    });
  }

  revokeLink(who: Who, token: string): Promise<ShareLinkView> {
    return this.db.run(async (tx) => {
      const l = await tx.shareLink.findFirst({ where: { token } });
      if (!l) throw new AppError("not_found", "Link not found.");
      if (l.revokedAt) return linkView(l);
      await auditAs(tx, who, "khata.share_link_revoke", `customer:${l.customerId}`);
      return linkView(await tx.shareLink.update({ where: { tenantId_token: { tenantId: who.tenantId, token } }, data: { revokedAt: new Date() } }));
    });
  }

  /** The public page behind a link: this customer's statement, for anyone who has the link, until it expires. */
  async statement(slug: string, token: string, ip: string): Promise<StatementView> {
    await this.limiter.hit(`statement:${ip}`, 60, 60, "Too many requests. Please slow down.");
    const gone = (reason: string) => new AppError("not_found", reason === "expired" ? "This link has expired. Ask the shop for a new one." : "This link doesn't work any more. Ask the shop for a new one.", { reason });
    const tenantId = /^[a-z0-9]{10,64}$/.test(token) ? await this.shops.idOf(slug) : null;
    if (!tenantId || (await this.entitlements.load(tenantId)).effective.mode === "locked") throw gone("unknown");
    return this.db.runAs(tenantId, async (tx) => {
      const link = await tx.shareLink.findFirst({ where: { token }, include: { customer: { include: { balance: true } } } });
      if (!link) throw gone("unknown");
      if (link.revokedAt) throw gone("revoked");
      if (link.expiresAt.getTime() <= Date.now()) throw gone("expired");
      await tx.shareLink.update({ where: { tenantId_token: { tenantId, token } }, data: { views: { increment: 1 } } });
      const rows = await find(tx, { customerId: link.customerId }, STATEMENT_ROWS);
      const entries = (await this.withBalance(tx, link.customerId, rows)).reverse();
      const refs = entries.flatMap((e) => (e.refId ? [e.refId] : []));
      const sales = new Map((await tx.sale.findMany({ where: { id: { in: refs } }, select: { id: true, invoiceNo: true } })).map((s) => [s.id, s.invoiceNo]));
      for (const r of await tx.saleReturn.findMany({ where: { id: { in: refs } }, select: { id: true, number: true } })) sales.set(r.id, r.number);
      const s = await readSettings(tx, tenantId);
      const b = s.business.value, pay = s.payments.value;
      const first = entries[0];
      const WHAT: Record<KhataRef, StatementView["entries"][number]["what"]> = { sale: "sale", return: "return", void: "void", opening: "opening", collection: "payment", payment_link: "payment", manual: "credit" };
      return {
        shop: { nameEn: b.nameEn, nameBn: b.nameBn, logo: b.logo ?? null, phone: b.phone, address: [b.address.area, b.address.upazila, b.address.district].filter(Boolean).join(", ") },
        customer: { nameEn: link.customer.nameEn, nameBn: link.customer.nameBn }, due: Number(link.customer.balance?.due ?? 0), before: first ? first.balance! - (first.kind === "gave" ? first.amount : -first.amount) : 0,
        entries: entries.map((e) => ({
          at: e.at, kind: e.kind, amount: e.amount, balance: e.balance!, what: e.reverses ? "correction" : e.refType === "manual" && e.kind === "got" ? "payment" : WHAT[e.refType], ref: (e.refId && sales.get(e.refId)) || null, method: e.method,
        })),
        expiresAt: link.expiresAt.toISOString(),
        wallets: (Object.keys(pay.pay.wallets) as (keyof typeof pay.pay.wallets)[]).filter((k) => pay.payments[k] && pay.pay.wallets[k].number).map((k) => ({ method: k, ...pay.pay.wallets[k] })),
      };
    });
  }

  private async customer(tx: Tx, id: string) {
    const c = await tx.customer.findFirst({ where: { id } });
    if (!c) throw new AppError("not_found", "Customer not found.");
    return c;
  }

  private async done(tx: Tx, who: Who, customerId: string, id: string): Promise<KhataDone> {
    const [e] = await find(tx, { id }, 1);
    const [entry] = await this.withBalance(tx, customerId, [e]);
    return { entry, balance: { customerId, ...(await lockBalance(tx, who.tenantId, customerId)) } };
  }
}

/** Cash goes back out of the drawer it went into; once that is closed, out of the one that is open now. */
export async function reversalSession(tx: Tx, who: Who, original: string | null, now: string | null | undefined): Promise<string | null> {
  if (!original) return null;
  if ((await lockSession(tx, original, "share")).status === "open") return original;
  if (!now) throw new AppError("validation_failed", "The register this cash went through is closed. Open one to give the cash back.", { reason: "session_closed" });
  return (await drawerFor(tx, who, now)).id;
}

import { Inject, Injectable } from "@nestjs/common";
import type { KistiChange, KistiCloseInput, KistiDetail, KistiInput, KistiOffer, KistiPage, KistiPayInput, KistiQuery, KistiRow } from "@devengine/contracts/kisti";
import type { MessageDone } from "@devengine/contracts/khata";
import type { ShopSettingsView } from "@devengine/contracts/shop-settings";
import { UNLIMITED } from "@devengine/core/entitlements/catalogue";
import { renderTemplate, takaText } from "@devengine/core/khata";
import { kistiRemind, kistiState, schedule } from "@devengine/core/kisti";
import { searchText } from "@devengine/core/stock";
import { dhakaDay } from "@devengine/core/time";
import { normPhone } from "@devengine/core/team/permissions";
import { readTimeCursor, timeCursor } from "../../common/cursor.js";
import { AppError } from "../../common/errors/app-error.js";
import { newId } from "../../common/ids.js";
import { RateLimiter } from "../../common/rate-limit.js";
import { nextDocNumber } from "../../db/doc-number.js";
import { sql } from "../../db/sql.js";
import { TenantDb, type Tx } from "../../db/tenant-db.js";
import { FileStorage } from "../../storage/storage.js";
import { drawerFor } from "../cash/sessions.js";
import { Messages } from "../khata/messages.service.js";
import { smsUsage } from "../khata/sms-credit.js";
import { bySystem, byWho, lockBalance, postKhata } from "../money/ledgers.js";
import { readPhoto, withPhoto } from "../money/photos.js";
import { readSettings } from "../shop-settings/shop-settings.service.js";
import { EntitlementsService } from "../tenancy/entitlements.service.js";
import { assertBranches, auditAs, inScope, type Who } from "../tenancy/who.js";
import { takeChargeOff } from "./closing.js";
import { isoDay } from "./plan-money.js";

const WITH = {
  dues: { orderBy: { pos: "asc" as const } }, customer: { select: { nameEn: true, phone: true, optInSms: true, archivedAt: true } },
  sale: { select: { invoiceNo: true, total: true, soldAt: true, payments: { where: { kind: "payment", method: "khata" }, select: { amount: true } } } },
};
const find = (tx: Tx, where: object, take = 1) => tx.kistiPlan.findMany({ where, include: WITH, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take });
type Row = Awaited<ReturnType<typeof find>>[number];
const duesOf = (p: Row) => p.dues.map((d) => ({ dueOn: isoDay(d.dueOn), amount: Number(d.amount) }));
const stateOf = (p: Row, today: string) => kistiState(duesOf(p), Number(p.paid), Number(p.returned), today);

function rowView(p: Row, today: string): KistiRow {
  const s = stateOf(p, today), live = p.status === "running";
  return {
    id: p.id, number: p.number, status: p.status as KistiRow["status"], customerId: p.customerId, name: p.customer.nameEn, phone: p.customer.phone, saleId: p.saleId, invoiceNo: p.sale.invoiceNo, branchId: p.branchId, every: p.every as KistiRow["every"], count: p.count,
    total: Number(p.principal + p.charge), paid: Number(p.paid), left: live ? s.left : 0, late: live ? s.late : 0, dueToday: live ? s.dueToday : 0, nextDue: live ? s.nextDue : null, nextAmount: live ? s.nextAmount : 0, daysLate: live ? s.daysLate : 0, remind: p.remind, createdAt: p.createdAt.toISOString(),
  };
}

/** What the customer is told: how much is missing on the instalment, or all that is late. */
function reminderText(settings: ShopSettingsView, p: Row, today: string, late: boolean): string {
  const s = stateOf(p, today), k = settings.kisti.value.kisti;
  const date = new Date(`${s.nextDue ?? today}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
  return renderTemplate(late ? k.templateLate : k.template, { shop: settings.business.value.nameEn, customer: p.customer.nameEn, amount: takaText(late ? s.late : s.nextAmount), date, number: p.number });
}

/** Instalments. Money only ever moves through the khata; a plan says when it should come in. */
@Injectable()
export class KistiService {
  constructor(
    @Inject(TenantDb) private readonly db: TenantDb, @Inject(FileStorage) private readonly files: FileStorage, @Inject(Messages) private readonly messages: Messages,
    @Inject(EntitlementsService) private readonly entitlements: EntitlementsService, @Inject(RateLimiter) private readonly limiter: RateLimiter,
  ) {}

  // ── reading ───────────────────────────────────────────────────────────────────────────
  list(who: Who, q: KistiQuery): Promise<KistiPage> {
    if (q.branchId && who.branchIds && !who.branchIds.includes(q.branchId)) throw new AppError("forbidden", "You don't work at this branch.", { reason: "branch_scope" });
    const today = dhakaDay(new Date()), day = new Date(today);
    const mine = { ...inScope(who), ...(q.branchId ? { branchId: q.branchId } : {}) };
    const tab = { today: { status: "running", nextDue: day }, late: { status: "running", nextDue: { lt: day } }, running: { status: "running" }, finished: { status: { in: ["finished", "cancelled"] } } }[q.tab];
    const words = searchText(q.q ?? "").split(" ").filter(Boolean);
    const and: object[] = [mine, q.customerId ? { customerId: q.customerId } : tab];
    if (words.length) and.push({ OR: [{ number: { contains: like(q.q!), mode: "insensitive" } }, { sale: { invoiceNo: { contains: like(q.q!), mode: "insensitive" } } }, { customer: { AND: words.map((w) => ({ searchText: { contains: w } })) } }] });
    return this.db.run(async (tx) => {
      const after = q.cursor ? readTimeCursor(q.cursor) : null;
      const soonest = !q.customerId && (q.tab === "late" || q.tab === "running");
      // Open lists start with whoever is latest; their cursor is the due day. Finished ones start with the newest.
      const field = soonest ? "nextDue" : "createdAt", up = soonest;
      if (after) and.push({ OR: [{ [field]: up ? { gt: after.at } : { lt: after.at } }, { [field]: after.at, id: up ? { gt: after.id } : { lt: after.id } }] });
      const rows = await tx.kistiPlan.findMany({ where: { AND: and }, include: WITH, orderBy: [{ [field]: up ? "asc" : "desc" }, { id: up ? "asc" : "desc" }], take: q.limit + 1 });
      const page = rows.slice(0, q.limit), last = page.at(-1);
      return { items: page.map((p) => rowView(p, today)), nextCursor: rows.length > q.limit && last ? timeCursor(last[field] ?? last.createdAt, last.id) : null, summary: after ? null : await this.summary(tx, who, today, q.branchId) };
    });
  }

  /** How much should have come in, per plan up to a day: the instalments until then, no more than the plan still holds. */
  private async summary(tx: Tx, who: Who, today: string, branchId?: string): Promise<NonNullable<KistiPage["summary"]>> {
    const here = branchId ? [branchId] : who.branchIds;
    const [r] = await tx.$queryRaw<{ plans: number; open: bigint; late_n: number; late: bigint; today_n: number; today: bigint }[]>(sql`
      with p as (
        select greatest(0, least(coalesce(d.before, 0), k.principal + k.charge - k.returned) - k.paid) as late, greatest(0, least(coalesce(d.upto, 0), k.principal + k.charge - k.returned) - k.paid) as upto, k.principal + k.charge - k.returned - k.paid as open
          from kisti_plans k left join lateral (select sum(amount) filter (where due_on < ${today}::date) as before, sum(amount) filter (where due_on <= ${today}::date) as upto from kisti_dues where tenant_id = k.tenant_id and plan_id = k.id) d on true
         where k.status = 'running' and (${here}::uuid[] is null or k.branch_id = any(${here}::uuid[])))
      select count(*)::int as plans, coalesce(sum(open), 0)::bigint as open, count(*) filter (where late > 0)::int as late_n, coalesce(sum(late), 0)::bigint as late, count(*) filter (where upto > late)::int as today_n, coalesce(sum(upto - late), 0)::bigint as today from p`);
    return { running: { plans: r.plans, amount: Number(r.open) }, late: { plans: r.late_n, amount: Number(r.late) }, today: { plans: r.today_n, amount: Number(r.today) } };
  }

  detail(who: Who, id: string): Promise<KistiDetail> {
    return this.db.run((tx) => this.one(tx, who, id));
  }

  private async one(tx: Tx, who: Who, id: string): Promise<KistiDetail> {
    const [p] = await find(tx, { id, ...inScope(who) });
    if (!p) throw new AppError("not_found", "Kisti plan not found.");
    const today = dhakaDay(new Date()), s = stateOf(p, today);
    const rows = await tx.kistiPayment.findMany({ where: { planId: id }, include: { entry: { select: { method: true, note: true, byName: true } } }, orderBy: [{ at: "desc" }, { id: "desc" }] });
    const sees = who.can("installments.create") || who.can("installments.edit");
    const down = Number(p.sale.total) - p.sale.payments.reduce((n, x) => n + Number(x.amount), 0);
    return {
      ...rowView(p, today), saleTotal: Number(p.sale.total), soldAt: p.sale.soldAt.toISOString(), down, principal: Number(p.principal), charge: Number(p.charge), returned: Number(p.returned), dues: s.rows,
      payments: rows.map((r) => ({ id: r.id, entryId: r.entryId, at: r.at.toISOString(), amount: Number(r.amount), kind: r.kind as "paid" | "returned", method: r.entry.method, note: r.entry.note, by: r.entry.byName })),
      guarantor: { name: p.guarantorName, phone: p.guarantorPhone, nid: sees ? p.guarantorNid : null, address: p.guarantorAddress, hasPhoto: !!p.guarantorPhoto }, note: p.note, closeReason: p.closeReason, closedAt: p.closedAt?.toISOString() ?? null, by: p.byName,
      due: Number((await tx.customerBalance.findFirst({ where: { customerId: p.customerId } }))?.due ?? 0),
    };
  }

  async photo(who: Who, id: string): Promise<Buffer> {
    const key = await this.db.run(async (tx) => {
      const p = await tx.kistiPlan.findFirst({ where: { id, ...inScope(who) }, select: { guarantorPhoto: true } });
      if (p?.guarantorPhoto) await auditAs(tx, who, "kisti.photo_open", `kisti:${id}`);
      return p?.guarantorPhoto;
    });
    return readPhoto(this.files, key);
  }

  /** What is still on credit for this sale and not promised to another plan. */
  offer(who: Who, saleId: string): Promise<KistiOffer> {
    return this.db.run(async (tx) => {
      const sale = await tx.sale.findFirst({ where: { id: saleId, ...inScope(who) }, select: { customerId: true, total: true } });
      if (!sale) throw new AppError("not_found", "Sale not found.");
      const plan = await tx.kistiPlan.findFirst({ where: { saleId, status: { not: "cancelled" } }, select: { id: true } });
      const onKhata = await this.onKhata(tx, saleId);
      const due = sale.customerId ? Number((await tx.customerBalance.findFirst({ where: { customerId: sale.customerId } }))?.due ?? 0) : 0;
      return { planId: plan?.id ?? null, customerId: sale.customerId, amount: plan || !sale.customerId ? 0 : await this.free(tx, sale.customerId, due, onKhata.left), down: Number(sale.total) - onKhata.paid };
    });
  }
  private async onKhata(tx: Tx, saleId: string): Promise<{ paid: number; left: number }> {
    const rows = await tx.salePayment.findMany({ where: { saleId, method: "khata" }, select: { amount: true, kind: true } });
    const sum = (kind?: string) => rows.filter((r) => !kind || r.kind === kind).reduce((s, r) => s + Number(r.amount), 0);
    return { paid: sum("payment"), left: sum() };
  }
  /** The customer may have paid since, or owe the rest to another plan: a plan never asks for more than what is owed. */
  private async free(tx: Tx, customerId: string, due: number, onSale: number): Promise<number> {
    const plans = await tx.kistiPlan.aggregate({ where: { customerId, status: "running" }, _sum: { principal: true, charge: true, paid: true, returned: true } });
    const s = plans._sum, promised = Number((s.principal ?? 0n) + (s.charge ?? 0n) - (s.paid ?? 0n) - (s.returned ?? 0n));
    return Math.max(0, Math.min(onSale, due - promised));
  }

  // ── making and changing ───────────────────────────────────────────────────────────────
  create(who: Who, i: KistiInput): Promise<KistiDetail> {
    const today = dhakaDay(new Date());
    if (i.first < today) throw new AppError("validation_failed", "The first instalment can't be in the past.", [{ path: "first", message: "wrong" }]);
    return withPhoto(this.files, who.tenantId, i.guarantorPhoto, (photoKey) => this.db.run(async (tx) => {
      // The sale first, then the balance: the same order as a return of this sale.
      await tx.$queryRaw`select id from sales where id = ${i.saleId}::uuid for update`;
      const sale = await tx.sale.findFirst({ where: { id: i.saleId, ...inScope(who) } });
      if (!sale) throw new AppError("not_found", "Sale not found.");
      if (!sale.customerId || sale.status === "void" || sale.status === "returned") throw new AppError("validation_failed", "Kisti needs a sale that was made on khata to a saved customer.", { reason: "no_credit" });
      const { due } = await lockBalance(tx, who.tenantId, sale.customerId);
      if (await tx.kistiPlan.count({ where: { saleId: sale.id, status: { not: "cancelled" } } })) throw new AppError("already_exists", "This sale is already on kisti.");
      const principal = await this.free(tx, sale.customerId, due, (await this.onKhata(tx, sale.id)).left);
      if (!principal) throw new AppError("validation_failed", "Nothing is owed for this sale.", { reason: "no_credit" });
      if (i.charge && !(await readSettings(tx, who.tenantId)).kisti.value.kisti.charge) throw new AppError("validation_failed", "This shop doesn't add a kisti charge.", [{ path: "charge", message: "wrong" }]);
      const dues = schedule({ total: principal + i.charge, count: i.count, every: i.every, first: i.first });
      if (!dues.length) throw new AppError("validation_failed", "Too many instalments for this amount.", [{ path: "count", message: "wrong" }]);
      const id = newId(), at = new Date(), number = await nextDocNumber(tx, who.tenantId, "kisti", at);
      // The charge is money for waiting, agreed after the invoice: it is owed in the khata and isn't on the VAT invoice.
      // Whether VAT is due on such a charge is for the shop and its VAT adviser: with the charge switched off in Settings,
      // the shop puts it on the invoice instead, as a service product with its own VAT rate.
      const chargeEntryId = i.charge ? await postKhata(tx, byWho(who), { customerId: sale.customerId, kind: "gave", amount: i.charge, refType: "manual", refId: id, branchId: sale.branchId, note: `Kisti charge ${number}`, at }) : null;
      const g = i.guarantor;
      await tx.kistiPlan.create({
        data: {
          id, tenantId: who.tenantId, number, customerId: sale.customerId, saleId: sale.id, branchId: sale.branchId, principal: BigInt(principal), charge: BigInt(i.charge), chargeEntryId, every: i.every, count: i.count, nextDue: new Date(dues[0].dueOn),
          guarantorName: g.name ?? null, guarantorPhone: phone(g.phone), guarantorNid: g.nid ?? null, guarantorAddress: g.address ?? null, guarantorPhoto: photoKey, remind: i.remind, note: i.note ?? null, byId: who.userId, byName: who.name, createdAt: at,
        },
      });
      await tx.kistiDue.createMany({ data: dues.map((d, pos) => ({ tenantId: who.tenantId, planId: id, pos, dueOn: new Date(d.dueOn), amount: BigInt(d.amount) })) });
      await auditAs(tx, who, "kisti.create", `kisti:${id}`, { number, principal, charge: i.charge, count: i.count, every: i.every });
      return this.one(tx, who, id);
    }));
  }

  async change(who: Who, id: string, i: KistiChange): Promise<KistiDetail> {
    let old: string | null = null;
    const done = await withPhoto(this.files, who.tenantId, i.guarantorPhoto, (photoKey) => this.db.run(async (tx) => {
      const p = await tx.kistiPlan.findFirst({ where: { id, ...inScope(who) } });
      if (!p) throw new AppError("not_found", "Kisti plan not found.");
      old = photoKey ? p.guarantorPhoto : null;
      const g = i.guarantor;
      await tx.kistiPlan.update({
        where: { id }, data: { guarantorName: g.name ?? null, guarantorPhone: phone(g.phone), guarantorNid: g.nid ?? null, guarantorAddress: g.address ?? null, ...(photoKey ? { guarantorPhoto: photoKey } : {}), remind: i.remind, note: i.note ?? null },
      });
      await auditAs(tx, who, "kisti.change", `kisti:${id}`, { number: p.number, remind: i.remind });
      return this.one(tx, who, id);
    }));
    if (old) await this.files.remove(old).catch(() => undefined);
    return done;
  }

  /** An instalment is a khata collection with this plan's name on it: the drawer, the receipt and the reports see one entry. */
  pay(who: Who, id: string, i: KistiPayInput): Promise<KistiDetail> {
    return this.db.run(async (tx) => {
      const p = await this.open(tx, who, id);
      const session = i.sessionId ? await drawerFor(tx, who, i.sessionId) : null;
      if (i.branchId) await assertBranches(tx, who, [i.branchId]);
      await lockBalance(tx, who.tenantId, p.customerId);
      const now = await this.open(tx, who, id), left = Number(now.principal + now.charge - now.paid - now.returned);
      if (i.amount > left) throw new AppError("validation_failed", `Only ${takaText(left)} is left on this plan.`, [{ path: "amount", message: "wrong" }]);
      await postKhata(tx, byWho(who), {
        customerId: p.customerId, kind: "got", amount: i.amount, refType: "collection", refId: id, planId: id, method: i.method, trxId: i.trxId, branchId: session?.branch_id ?? i.branchId ?? p.branchId, sessionId: session?.id, note: i.note ?? `Kisti ${p.number}`, at: new Date(),
      });
      await auditAs(tx, who, "kisti.pay", `kisti:${id}`, { number: p.number, amount: i.amount, method: i.method });
      return this.one(tx, who, id);
    });
  }

  close(who: Who, id: string, i: KistiCloseInput): Promise<KistiDetail> {
    return this.db.run(async (tx) => {
      const p = await this.open(tx, who, id);
      await lockBalance(tx, who.tenantId, p.customerId);
      const now = await this.open(tx, who, id), at = new Date();
      const chargeOff = i.chargeOff && (await takeChargeOff(tx, byWho(who), now, i.reason, at));
      await tx.kistiPlan.update({ where: { id }, data: { status: "cancelled", nextDue: null, closedAt: at, closeReason: i.reason } });
      await auditAs(tx, who, "kisti.close", `kisti:${id}`, { number: p.number, left: Number(now.principal + now.charge - now.paid - now.returned), chargeOff });
      return this.one(tx, who, id);
    });
  }

  private async open(tx: Tx, who: Who, id: string) {
    const p = await tx.kistiPlan.findFirst({ where: { id, ...inScope(who) } });
    if (!p) throw new AppError("not_found", "Kisti plan not found.");
    if (p.status !== "running") throw new AppError("version_conflict", p.status === "finished" ? "This plan is fully paid." : "This plan is closed.", { status: p.status });
    return p;
  }

  // ── reminders ─────────────────────────────────────────────────────────────────────────
  /** By hand. WhatsApp opens on the person's own phone with this text; the server only writes it down. */
  async remindNow(who: Who, id: string, channel: "sms" | "whatsapp"): Promise<MessageDone> {
    await this.limiter.hit(`msg:${who.tenantId}:${who.userId}`, 120, 3600, "That's a lot of messages. Wait a little and try again.");
    const { message, sms } = await this.db.run(async (tx) => {
      const [p] = await find(tx, { id, ...inScope(who), status: "running" });
      if (!p) throw new AppError("not_found", "Kisti plan not found.");
      const settings = await readSettings(tx, who.tenantId), now = new Date(), today = dhakaDay(now), late = stateOf(p, today).late > 0;
      const message = await this.messages.queue(tx, byWho(who), { channel, to: p.customer.phone, kind: "reminder", body: reminderText(settings, p, today, late), customer: { id: p.customerId, optInSms: p.customer.optInSms } }, { limit: who.max("limit.sms_month"), quiet: settings.khata.value.khata, now });
      if (!message.status.startsWith("blocked")) await tx.kistiPlan.update({ where: { id }, data: { remindedDue: p.nextDue, remindedOn: new Date(today) } });
      await auditAs(tx, who, `kisti.remind_${channel}`, `kisti:${id}`, { number: p.number, status: message.status });
      return { message, sms: await smsUsage(tx, who.max("limit.sms_month")) };
    });
    return { message: message.status === "queued" ? ((await this.messages.deliver(who.tenantId, message.id)) ?? message) : message, sms };
  }

  /** khata.remind, 10:00: an SMS before an instalment is due and while it is late, as the shop set it. */
  async remind(tenantId: string, now = new Date()): Promise<number> {
    const state = await this.entitlements.load(tenantId, now), has = (f: "sales.installments" | "khata.reminders_sms") => state.effective.features.has(f);
    if (state.effective.mode !== "full" || !has("sales.installments") || !has("khata.reminders_sms")) return 0;
    const max = state.effective.limits["limit.sms_month"] ?? 0, today = dhakaDay(now);
    const ids = await this.db.runAs(tenantId, async (tx) => {
      const settings = await readSettings(tx, tenantId), k = settings.kisti.value.kisti;
      if (!k.remind) return [];
      const until = new Date(new Date(today).getTime() + k.beforeDays * 86_400_000);
      const due = await tx.kistiPlan.findMany({ where: { status: "running", remind: true, nextDue: { lte: until }, customer: { archivedAt: null } }, include: WITH, orderBy: { id: "asc" }, take: 2000 });
      const queued: string[] = [];
      for (const p of due) {
        const why = kistiRemind({ enabled: true, beforeDays: k.beforeDays, lateEvery: k.lateEvery }, { nextDue: p.nextDue && isoDay(p.nextDue), about: p.remindedDue && isoDay(p.remindedDue), on: p.remindedOn && isoDay(p.remindedOn) }, today);
        if (!why) continue;
        const m = await this.messages.queue(tx, bySystem(tenantId), { channel: "sms", to: p.customer.phone, kind: "reminder", body: reminderText(settings, p, today, why === "late"), customer: { id: p.customerId, optInSms: p.customer.optInSms } }, { limit: max === UNLIMITED ? undefined : max, quiet: settings.khata.value.khata, now });
        if (m.status === "queued") queued.push(m.id);
        await tx.kistiPlan.update({ where: { id: p.id }, data: { remindedDue: p.nextDue, remindedOn: new Date(today) } });
      }
      return queued;
    }, { timeout: 120_000 });
    for (const id of ids) await this.messages.deliver(tenantId, id);
    return ids.length;
  }
}

const like = (q: string) => q.trim().replace(/[\\%_]/g, "\\$&");
/** A guarantor's number is kept the way customers' are when it is a Bangladesh mobile, else as it was written. */
const phone = (p: string | undefined): string | null => (p ? (normPhone(p) ?? p) : null);

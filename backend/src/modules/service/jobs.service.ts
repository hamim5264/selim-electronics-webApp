import { Inject, Injectable } from "@nestjs/common";
import type { MessageDone } from "@devengine/contracts/khata";
import { MAX_JOB_PHOTOS, type JobAdvanceInput, type JobChange, type JobDetail, type JobInput, type JobMoveInput, type JobPage, type JobQuery, type JobTechnician, type WarrantyHit } from "@devengine/contracts/service";
import { OPEN_STATUS, jobCanMove, warrantyState } from "@devengine/core/service";
import { searchText } from "@devengine/core/stock";
import { normPhone } from "@devengine/core/team/permissions";
import { dhakaDay } from "@devengine/core/time";
import { readTimeCursor, timeCursor } from "../../common/cursor.js";
import { AppError } from "../../common/errors/app-error.js";
import { newId } from "../../common/ids.js";
import { RateLimiter } from "../../common/rate-limit.js";
import { nextDocNumber } from "../../db/doc-number.js";
import { isUniqueClash } from "../../db/errors.js";
import { TenantDb, type Tx } from "../../db/tenant-db.js";
import { FileStorage } from "../../storage/storage.js";
import { drawerFor } from "../cash/sessions.js";
import { Messages } from "../khata/messages.service.js";
import { smsUsage } from "../khata/sms-credit.js";
import { byWho, postKhata } from "../money/ledgers.js";
import { readPhoto, withPhoto } from "../money/photos.js";
import { nameOf } from "../sales/goods.js";
import { readSettings } from "../shop-settings/shop-settings.service.js";
import { findSerials, sameNumber } from "../stock/serials.service.js";
import { People } from "../tenancy/people.js";
import { assertBranches, auditAs, inScope, type Who } from "../tenancy/who.js";
import { advanceOf, jobDetail, jobRow, lockOpenJob, log } from "./job-view.js";

const NOT_DONE = ["received", "checking", "waiting_parts", "with_supplier", "at_brand"];
const like = (q: string) => ({ contains: q.replace(/[\\%_]/g, "\\$&"), mode: "insensitive" as const });

/** Claims and repairs from the counter to the hand-over. Parts, results and the bill are in JobWork. */
@Injectable()
export class JobsService {
  constructor(@Inject(TenantDb) private readonly db: TenantDb, @Inject(FileStorage) private readonly files: FileStorage, @Inject(Messages) private readonly messages: Messages, @Inject(RateLimiter) private readonly limiter: RateLimiter, @Inject(People) private readonly names: People) {}

  // ── reading ───────────────────────────────────────────────────────────────────────────
  list(who: Who, q: JobQuery): Promise<JobPage> {
    if (q.branchId && who.branchIds && !who.branchIds.includes(q.branchId)) throw new AppError("forbidden", "You don't work at this branch.", { reason: "branch_scope" });
    const late = { status: { in: NOT_DONE }, promisedOn: { lt: new Date(dhakaDay(new Date())) } };
    const base: object[] = [inScope(who), ...(["branchId", "kind", "technicianId", "customerId", "saleId", "serialId"] as const).flatMap((k) => (q[k] ? [{ [k]: q[k] }] : []))];
    const and = [...base];
    if (q.status) and.push({ status: q.status });
    else if (q.open) and.push({ status: { in: [...OPEN_STATUS] } });
    if (q.late) and.push(late);
    for (const w of searchText(q.q ?? "").split(" ").filter(Boolean)) and.push({ searchText: { contains: w } });
    return this.db.run(async (tx) => {
      const after = q.cursor ? readTimeCursor(q.cursor) : null;
      const rows = await tx.serviceJob.findMany({ where: { AND: after ? [...and, { OR: [{ createdAt: { lt: after.at } }, { createdAt: after.at, id: { lt: after.id } }] }] : and }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: q.limit + 1 });
      const last = rows.length > q.limit ? rows[q.limit - 1] : null;
      return {
        items: rows.slice(0, q.limit).map(jobRow), nextCursor: last && timeCursor(last.createdAt, last.id),
        counts: after ? null : {
          status: Object.fromEntries((await tx.serviceJob.groupBy({ by: ["status"], where: { AND: base }, _count: true })).map((c) => [c.status, c._count])), late: await tx.serviceJob.count({ where: { AND: [...base, late] } }),
        },
      };
    });
  }

  detail(who: Who, id: string): Promise<JobDetail> {
    return this.db.run((tx) => jobDetail(tx, who, id));
  }

  /** Is it under warranty? A serial first; otherwise the text is an invoice number. */
  warranty(who: Who, text: string): Promise<WarrantyHit[]> {
    const q = text.trim();
    if (q.length < 3) return Promise.resolve([]);
    const now = new Date(), names = who.can("customers.view");
    return this.db.run(async (tx) => {
      const ids = await sameNumber(tx, q);
      const rows = await findSerials(tx, { AND: [inScope(who), ids.length ? { id: { in: ids } } : { serial: like(q) }] }, 20);
      const hits: WarrantyHit[] = rows.map((s) => ({
        serialId: s.id, serialNo: s.serial, productId: s.productId, productName: nameOf(s.product), state: warrantyState(s.warrantyUntil, now), warrantyUntil: s.warrantyUntil?.toISOString() ?? null, saleId: s.saleId, saleLine: null, invoiceNo: s.sale?.invoiceNo ?? null,
        soldAt: s.sale?.soldAt.toISOString() ?? null, customer: names && s.sale?.customer ? { id: s.sale.customer.id, name: s.sale.customer.nameEn, phone: s.sale.customer.phone } : null, openJob: null,
      }));
      if (!hits.length) {
        const sales = await tx.sale.findMany({ where: { AND: [inScope(who), { status: { not: "void" } }, { OR: [{ invoiceNo: like(q) }, { receiptNo: like(q) }] }] }, include: { customer: true, lines: { orderBy: { pos: "asc" } } }, orderBy: { soldAt: "desc" }, take: 5 });
        for (const s of sales) for (const l of s.lines) {
          const base = {
            productId: l.productId, productName: l.name, state: warrantyState(l.warrantyUntil, now), warrantyUntil: l.warrantyUntil?.toISOString() ?? null, saleId: s.id, saleLine: l.pos, invoiceNo: s.invoiceNo, soldAt: s.soldAt.toISOString(),
            customer: names && s.customer ? { id: s.customer.id, name: s.customer.nameEn, phone: s.customer.phone } : null, openJob: null,
          };
          if (l.serialIds.length) l.serialIds.forEach((id, i) => hits.push({ ...base, serialId: id, serialNo: l.serialNos[i] ?? null }));
          else hits.push({ ...base, serialId: null, serialNo: null });
        }
      }
      const open = await tx.serviceJob.findMany({ where: { serialId: { in: hits.flatMap((h) => h.serialId ?? []) }, status: { in: [...OPEN_STATUS] } }, select: { id: true, number: true, serialId: true } });
      return hits.slice(0, 60).map((h) => { const j = open.find((o) => o.serialId && o.serialId === h.serialId); return { ...h, openJob: j ? { id: j.id, number: j.number } : null }; });
    });
  }

  // ── taking something in ───────────────────────────────────────────────────────────────
  async create(who: Who, i: JobInput): Promise<JobDetail> {
    const technicianName = await this.technician(i.technicianId);
    try {
      return await this.db.run(async (tx) => {
        await assertBranches(tx, who, [i.branchId]);
        const known = await this.bought(tx, who, i);
        const person = await this.person(tx, who, { customerId: i.customerId ?? known.customerId, name: i.name, phone: i.phone }, !!i.advance);
        await this.supplier(tx, i.supplierId);
        const device = i.device || known.device, serialNo = known.serialNo ?? i.serialNo ?? null;
        if (!device) throw new AppError("validation_failed", "Write down what was brought in.", [{ path: "device", message: "wrong" }]);
        const id = newId(), at = new Date(), session = i.advance?.sessionId ? await drawerFor(tx, who, i.advance.sessionId) : null;
        if (i.advance) await this.takeAdvance(tx, who, { id, branchId: session?.branch_id ?? i.branchId, customerId: person.customerId! }, i.advance, at);
        const number = await nextDocNumber(tx, who.tenantId, "job", at);
        await tx.serviceJob.create({
          data: {
            id, tenantId: who.tenantId, number, kind: i.kind, branchId: i.branchId, ...person, productId: known.productId, serialId: i.serialId, saleId: known.saleId, saleLine: i.saleLine, device, serialNo, warrantyUntil: known.warrantyUntil,
            ...fields(i), technicianName, searchText: searchText(number, person.name, person.phone, device, serialNo), byId: who.userId, byName: who.name, createdAt: at,
          },
        });
        await log(tx, who, id, "created", { to: "received", at });
        if (i.advance) await log(tx, who, id, "advance", { note: String(i.advance.amount) });
        await auditAs(tx, who, "service.create", `job:${id}`, { number, kind: i.kind, ...(i.advance ? { amount: i.advance.amount, method: i.advance.method } : {}) });
        return jobDetail(tx, who, id);
      });
    } catch (e) {
      if (isUniqueClash(e)) throw new AppError("already_exists", "There is already an open job for this piece.", [{ path: "serialId", message: "open" }]);
      throw e;
    }
  }

  /** What the shop knows about a piece it sold: the product, the invoice, the customer and the warranty. */
  private async bought(tx: Tx, who: Who, i: JobInput) {
    const none = { productId: i.productId, saleId: i.saleId, customerId: null as string | null, device: "", serialNo: null as string | null, warrantyUntil: null as Date | null };
    if (i.serialId) {
      const [s] = await findSerials(tx, { id: i.serialId, ...inScope(who) }, 1);
      if (!s) throw new AppError("not_found", "Serial not found.");
      if (s.status === "in_stock" || s.status === "in_transfer" || s.status === "picked") throw new AppError("validation_failed", "This piece is in stock, so it isn't a customer's.", [{ path: "serialId", message: "wrong" }]);
      return { productId: s.productId, saleId: s.saleId ?? i.saleId, customerId: s.sale?.customer?.id ?? null, device: nameOf(s.product), serialNo: s.serial, warrantyUntil: s.warrantyUntil };
    }
    if (i.saleId) {
      const sale = await tx.sale.findFirst({ where: { id: i.saleId, ...inScope(who) }, include: { lines: true } });
      if (!sale) throw new AppError("not_found", "Sale not found.");
      const l = sale.lines.find((x) => x.pos === i.saleLine);
      if (!l) throw new AppError("validation_failed", "Pick the item of this sale.", [{ path: "saleLine", message: "wrong" }]);
      return { ...none, productId: l.productId, customerId: sale.customerId, device: l.name, warrantyUntil: l.warrantyUntil };
    }
    if (i.productId) {
      const p = await tx.product.findFirst({ where: { id: i.productId }, select: { nameEn: true, attributes: true, parent: { select: { nameEn: true } } } });
      if (!p) throw new AppError("not_found", "Product not found.");
      return { ...none, device: nameOf(p) };
    }
    return none;
  }

  /** The customer as saved, or the name and phone they gave. An advance needs a khata, so then they are saved. */
  private async person(tx: Tx, who: Who, i: { customerId: string | null; name: string; phone: string }, khata: boolean): Promise<{ customerId: string | null; name: string; phone: string }> {
    const phone = i.phone ? (normPhone(i.phone) ?? i.phone) : "";
    if (i.customerId) {
      const c = await tx.customer.findFirst({ where: { id: i.customerId } });
      if (!c) throw new AppError("not_found", "Customer not found.");
      return { customerId: c.id, name: i.name || c.nameEn, phone: phone || c.phone };
    }
    if (!phone && !i.name) throw new AppError("validation_failed", "Write down whose it is: a name or a phone number.", [{ path: "phone", message: "wrong" }]);
    const have = normPhone(phone) ? await tx.customer.findFirst({ where: { phone } }) : null;
    if (have && !have.archivedAt) return { customerId: have.id, name: i.name || have.nameEn, phone };
    if (!khata) return { customerId: null, name: i.name, phone };
    if (!normPhone(phone)) throw new AppError("validation_failed", "An advance needs the customer's mobile number.", [{ path: "phone", message: "wrong" }]);
    if (!who.can("customers.create")) throw new AppError("forbidden", "Your role can't add customers. Pick a saved one for the advance.", { permission: "customers.create" });
    const name = i.name || phone;
    const row = have ? await tx.customer.update({ where: { id: have.id }, data: { archivedAt: null } }) : await tx.customer.create({ data: { id: newId(), tenantId: who.tenantId, nameEn: name, phone, searchText: searchText(name, phone) } });
    await auditAs(tx, who, have ? "customer.restore" : "customer.create", `customer:${row.id}`);
    return { customerId: row.id, name, phone };
  }

  private async supplier(tx: Tx, id: string | null): Promise<void> {
    if (id && !(await tx.supplier.count({ where: { id } }))) throw new AppError("not_found", "Supplier not found.", [{ path: "supplierId", message: "unknown" }]);
  }
  /** Somebody who works here, by name: the job keeps it, so reports still say who did it after they leave. */
  private async technician(memberId: string | null): Promise<string | null> {
    if (!memberId) return null;
    const m = await this.db.run((tx) => tx.tenantMember.findFirst({ where: { id: memberId }, select: { userId: true } }));
    if (!m) throw new AppError("not_found", "Pick somebody who works here.", [{ path: "technicianId", message: "unknown" }]);
    return (await this.names.names([m.userId])).get(m.userId) ?? null;
  }

  /** Who a job can be given to. Names only, for people who don't see the staff list. */
  async technicians(): Promise<JobTechnician[]> {
    const members = await this.db.run((tx) => tx.tenantMember.findMany({ where: { status: "active" }, select: { id: true, userId: true } }));
    const names = await this.names.names(members.map((m) => m.userId));
    return members.map((m) => ({ id: m.id, name: names.get(m.userId) ?? "" })).filter((m) => m.name).sort((a, b) => a.name.localeCompare(b.name));
  }

  async change(who: Who, id: string, i: JobChange): Promise<JobDetail> {
    const technicianName = await this.technician(i.technicianId);
    return this.db.run(async (tx) => {
      const j = await lockOpenJob(tx, who, id);
      if (j.version !== i.version) throw new AppError("version_conflict", "Someone else changed this job. Reload and try again.", { version: j.version });
      await this.supplier(tx, i.supplierId);
      const person = await this.person(tx, who, i, false);
      if (j.customerId && person.customerId !== j.customerId && (await advanceOf(tx, id))) throw new AppError("validation_failed", "An advance was taken from this customer. Give it back in their khata first.", [{ path: "customerId", message: "wrong" }]);
      const device = i.device || j.device, serialNo = j.serialId ? j.serialNo : (i.serialNo ?? null);
      await tx.serviceJob.update({ where: { id }, data: { ...person, ...fields(i), technicianName, device, serialNo, searchText: searchText(j.number, person.name, person.phone, device, serialNo), version: { increment: 1 } } });
      await log(tx, who, id, "changed");
      await auditAs(tx, who, "service.change", `job:${id}`, { number: j.number });
      return jobDetail(tx, who, id);
    });
  }

  move(who: Who, id: string, i: JobMoveInput): Promise<JobDetail> {
    return this.db.run(async (tx) => {
      const j = await lockOpenJob(tx, who, id);
      if (!jobCanMove(j.status, i.to)) throw new AppError("validation_failed", i.to === j.status ? "The job is already there." : "Hand the job over, or cancel it, with its own button.", [{ path: "to", message: "wrong" }]);
      await this.supplier(tx, i.supplierId);
      await tx.serviceJob.update({ where: { id }, data: { status: i.to, ...(i.supplierId ? { supplierId: i.supplierId } : {}), version: { increment: 1 } } });
      await log(tx, who, id, "status", { from: j.status, to: i.to, note: i.note });
      await auditAs(tx, who, "service.move", `job:${id}`, { number: j.number, from: j.status, to: i.to });
      return jobDetail(tx, who, id);
    });
  }

  /** Allowed after the hand-over too: the customer may call again about it. */
  note(who: Who, id: string, note: string): Promise<JobDetail> {
    return this.db.run(async (tx) => {
      const before = await jobDetail(tx, who, id);
      await log(tx, who, before.id, "note", { note });
      return jobDetail(tx, who, id);
    });
  }

  advance(who: Who, id: string, i: JobAdvanceInput): Promise<JobDetail> {
    return this.db.run(async (tx) => {
      const j = await lockOpenJob(tx, who, id);
      const person = await this.person(tx, who, j, true), session = i.sessionId ? await drawerFor(tx, who, i.sessionId) : null;
      if (person.customerId !== j.customerId) await tx.serviceJob.update({ where: { id }, data: { customerId: person.customerId, version: { increment: 1 } } });
      await this.takeAdvance(tx, who, { id, branchId: session?.branch_id ?? j.branchId, customerId: person.customerId! }, i, new Date());
      await log(tx, who, id, "advance", { note: String(i.amount) });
      await auditAs(tx, who, "service.advance", `job:${id}`, { number: j.number, amount: i.amount, method: i.method });
      return jobDetail(tx, who, id);
    });
  }
  /** The money is a khata collection: the customer is in credit until the bill uses it. */
  private async takeAdvance(tx: Tx, who: Who, j: { id: string; branchId: string; customerId: string }, i: JobAdvanceInput, at: Date): Promise<void> {
    if (!who.has("khata.core")) throw new AppError("feature_locked", "Your plan doesn't include khata, which holds the advance.", { feature: "khata.core" });
    await postKhata(tx, byWho(who), { customerId: j.customerId, kind: "got", amount: i.amount, refType: "collection", refId: j.id, method: i.method, trxId: i.trxId, branchId: j.branchId, sessionId: i.sessionId, note: "Advance for a repair", at });
  }

  // ── photos ────────────────────────────────────────────────────────────────────────────
  addPhoto(who: Who, id: string, photo: string): Promise<JobDetail> {
    return withPhoto(this.files, who.tenantId, photo, (photoKey) => this.db.run(async (tx) => {
      await lockOpenJob(tx, who, id);
      if ((await tx.serviceJobPhoto.count({ where: { jobId: id } })) >= MAX_JOB_PHOTOS) throw new AppError("validation_failed", `A job can have ${MAX_JOB_PHOTOS} photos.`, [{ path: "photo", message: "wrong" }]);
      await tx.serviceJobPhoto.create({ data: { id: newId(), tenantId: who.tenantId, jobId: id, photoKey: photoKey! } });
      await log(tx, who, id, "photo");
      return jobDetail(tx, who, id);
    }));
  }
  async photo(who: Who, id: string, photoId: string): Promise<Buffer> {
    return readPhoto(this.files, (await this.db.run((tx) => tx.serviceJobPhoto.findFirst({ where: { id: photoId, jobId: id, job: inScope(who) }, select: { photoKey: true } })))?.photoKey);
  }
  async removePhoto(who: Who, id: string, photoId: string): Promise<JobDetail> {
    const { key, job } = await this.db.run(async (tx) => {
      await lockOpenJob(tx, who, id);
      const p = await tx.serviceJobPhoto.findFirst({ where: { id: photoId, jobId: id } });
      if (p) await tx.serviceJobPhoto.delete({ where: { id: p.id } });
      return { key: p?.photoKey, job: await jobDetail(tx, who, id) };
    });
    if (key) await this.files.remove(key).catch(() => undefined);
    return job;
  }

  // ── telling the customer ──────────────────────────────────────────────────────────────
  /** "It's ready" by SMS from the shop's credits, or the same text for WhatsApp on the person's own phone. */
  async tell(who: Who, id: string, channel: "sms" | "whatsapp"): Promise<MessageDone> {
    await this.limiter.hit(`msg:${who.tenantId}:${who.userId}`, 120, 3600, "That's a lot of messages. Wait a little and try again.");
    const { message, sms } = await this.db.run(async (tx) => {
      const j = await lockOpenJob(tx, who, id);
      if (j.status !== "ready" && j.status !== "not_repairable") throw new AppError("validation_failed", "Mark the job as ready first.", { status: j.status });
      const to = normPhone(j.phone);
      if (!to) throw new AppError("validation_failed", "Not a Bangladesh mobile number.", [{ path: "phone", message: "wrong" }]);
      const s = await readSettings(tx, who.tenantId), b = s.business.value, bn = s.language.value.language.uiLang === "bn";
      const shop = (bn && b.nameBn) || b.nameEn, fixed = j.status === "ready";
      const body = bn ? `${shop}: আপনার ${j.device} ${fixed ? "তৈরি" : "ঠিক করা যায়নি"}। নিয়ে যান। জব নং ${j.number}।` : `${shop}: your ${j.device} ${fixed ? "is ready" : "could not be repaired"}. Please collect it. Job no. ${j.number}.`;
      const c = j.customerId ? await tx.customer.findFirst({ where: { id: j.customerId }, select: { id: true, optInSms: true } }) : null;
      const message = await this.messages.queue(tx, byWho(who), { channel, to, kind: "notice", body, customer: c }, { limit: who.max("limit.sms_month"), quiet: s.khata.value.khata });
      if (!message.status.startsWith("blocked")) await log(tx, who, id, "told", { note: channel });
      await auditAs(tx, who, `service.tell_${channel}`, `job:${id}`, { number: j.number, status: message.status });
      return { message, sms: await smsUsage(tx, who.max("limit.sms_month")) };
    });
    return { message: message.status === "queued" ? ((await this.messages.deliver(who.tenantId, message.id)) ?? message) : message, sms };
  }
}

/** What a form sets, the same for a new job and a change. */
const fields = (i: JobInput | JobChange) => ({
  problem: i.problem, condition: i.condition ?? null, accessories: i.accessories ?? null, technicianId: i.technicianId, promisedOn: i.promisedOn ? new Date(i.promisedOn) : null, estimate: i.estimate === null ? null : BigInt(i.estimate), serviceCharge: BigInt(i.serviceCharge), supplierId: i.supplierId,
});

import { Inject, Injectable } from "@nestjs/common";
import type { ChallanInput, ChallanPage, ChallanQuery, ChallanSource, ChallanView } from "@devengine/contracts/quotations";
import { challanLeft } from "@devengine/core/quotes";
import { readTimeCursor, timeCursor } from "../../common/cursor.js";
import { AppError } from "../../common/errors/app-error.js";
import { newId } from "../../common/ids.js";
import { nextBranchNumber } from "../../db/doc-number.js";
import { TenantDb, type Tx } from "../../db/tenant-db.js";
import { assertBranches, auditAs, inScope, type Who } from "../tenancy/who.js";
import { findQuotes, statusOf } from "./quote-view.js";

const find = (tx: Tx, where: object, take = 200) => tx.challan.findMany({ where, include: { lines: { orderBy: { pos: "asc" } }, sale: { select: { invoiceNo: true } }, quotation: { select: { number: true } } }, orderBy: [{ at: "desc" }, { id: "desc" }], take });
type Row = Awaited<ReturnType<typeof find>>[number];
const view = (c: Row): ChallanView => ({
  id: c.id, number: c.number, branchId: c.branchId, saleId: c.saleId, quotationId: c.quotationId, from: c.sale?.invoiceNo ?? c.quotation?.number ?? "", name: c.name, phone: c.phone, address: c.address, vehicle: c.vehicle, driver: c.driver, driverPhone: c.driverPhone, note: c.note,
  at: c.at.toISOString(), by: c.byName, cancelledAt: c.cancelledAt?.toISOString() ?? null, cancelReason: c.cancelReason, lines: c.lines.map((l) => ({ pos: l.pos, name: l.name, qty: Number(l.qty), serialNos: l.serialNos })),
});
type Source = { saleId: string | null; quotationId: string | null; from: string; branchId: string; name: string; phone: string | null; address: string | null; lines: { pos: number; name: string; qty: number; returned: number; serialNos: string[] }[] };

/**
 * Delivery challans: the paper that goes with the goods. Stock left with the sale, so a challan moves nothing; it only
 * counts what has gone out, so the same goods can't be sent twice. What went out on the quotation's own challans still
 * counts after it became a sale.
 */
@Injectable()
export class ChallansService {
  constructor(@Inject(TenantDb) private readonly db: TenantDb) {}

  list(who: Who, q: ChallanQuery): Promise<ChallanPage> {
    if (q.branchId && who.branchIds && !who.branchIds.includes(q.branchId)) throw new AppError("forbidden", "You don't work at this branch.", { reason: "branch_scope" });
    const and: object[] = [inScope(who)];
    if (q.branchId) and.push({ branchId: q.branchId });
    if (q.saleId) and.push(ofSale(q.saleId));
    if (q.quotationId) and.push({ quotationId: q.quotationId });
    if (q.q) {
      const like = { contains: q.q.replace(/[\\%_]/g, "\\$&"), mode: "insensitive" as const };
      and.push({ OR: [{ number: like }, { name: like }, { phone: like }, { sale: { invoiceNo: like } }, { quotation: { number: like } }] });
    }
    return this.db.run(async (tx) => {
      const after = q.cursor ? readTimeCursor(q.cursor) : null;
      const found = await find(tx, { AND: after ? [...and, { OR: [{ at: { lt: after.at } }, { at: after.at, id: { lt: after.id } }] }] : and }, q.limit + 1), page = found.slice(0, q.limit), last = page.at(-1);
      return { items: page.map(view), nextCursor: found.length > q.limit && last ? timeCursor(last.at, last.id) : null };
    });
  }

  one(who: Who, id: string): Promise<ChallanView> {
    return this.db.run(async (tx) => view(await this.row(tx, who, id)));
  }

  source(who: Who, from: { saleId?: string; quotationId?: string }): Promise<ChallanSource> {
    return this.db.run(async (tx) => {
      const s = await this.from(tx, who, from.saleId ?? null, from.quotationId ?? null), challans = await this.earlier(tx, s), sent = challans.filter((c) => !c.cancelledAt).flatMap((c) => c.lines), left = leftOf(s, sent);
      return { ...s, lines: s.lines.map(({ serialNos: _, ...l }) => ({ ...l, delivered: Math.round(sent.filter((x) => x.pos === l.pos).reduce((n, x) => n + x.qty, 0) * 1000) / 1000, left: left.get(l.pos) ?? 0 })), challans };
    });
  }

  create(who: Who, i: ChallanInput): Promise<ChallanView> {
    return this.db.run(async (tx) => {
      // Two challans for the same goods wait for each other here. The quotation first: that is the order a sale takes them in.
      if (i.quotationId) await tx.$queryRaw`select id from quotations where id = ${i.quotationId}::uuid for update`;
      const s = await this.from(tx, who, i.saleId, i.quotationId);
      if (s.saleId) await tx.$queryRaw`select id from sales where id = ${s.saleId}::uuid for update`;
      const now = await this.from(tx, who, s.saleId, s.saleId ? null : s.quotationId);
      await assertBranches(tx, who, [now.branchId]);
      const sent = (await this.earlier(tx, now)).filter((c) => !c.cancelledAt).flatMap((c) => c.lines), left = leftOf(now, sent), seen = new Set<number>();
      const lines = i.lines.map((l, n) => {
        const of = now.lines.find((x) => x.pos === l.pos), bad = (m: string) => new AppError("validation_failed", m, [{ path: `lines.${n}`, message: m }]);
        if (!of || seen.has(l.pos)) throw bad("A line is wrong or there twice.");
        seen.add(l.pos);
        if (l.qty > left.get(l.pos)!) throw new AppError("validation_failed", `Only ${left.get(l.pos)} of ${of.name} is left to deliver.`, { reason: "too_much", pos: l.pos, left: left.get(l.pos)! });
        const gone = new Set(sent.filter((x) => x.pos === l.pos).flatMap((x) => x.serialNos));
        return { pos: l.pos, name: of.name, qty: l.qty, serialNos: of.serialNos.filter((x) => !gone.has(x)).slice(0, Math.floor(l.qty)) };
      });
      const id = newId(), number = await nextBranchNumber(tx, who.tenantId, "challan", now.branchId);
      await tx.challan.create({
        data: { id, tenantId: who.tenantId, number, branchId: now.branchId, saleId: now.saleId, quotationId: now.quotationId, name: i.name, phone: i.phone ?? null, address: i.address, vehicle: i.vehicle ?? null, driver: i.driver ?? null, driverPhone: i.driverPhone ?? null, note: i.note ?? null, byId: who.userId, byName: who.name },
      });
      await tx.challanLine.createMany({ data: lines.map((l) => ({ tenantId: who.tenantId, challanId: id, ...l })) });
      await auditAs(tx, who, "challan.create", `challan:${id}`, { number, from: now.from, lines: lines.length });
      return view((await find(tx, { id }, 1))[0]);
    });
  }

  /** The goods didn't leave after all: they can go on the next one. */
  cancel(who: Who, id: string, reason: string): Promise<ChallanView> {
    return this.db.run(async (tx) => {
      const c = await this.row(tx, who, id);
      const { count } = await tx.challan.updateMany({ where: { id, cancelledAt: null }, data: { cancelledAt: new Date(), cancelReason: reason, cancelledBy: who.name } });
      if (!count) throw new AppError("version_conflict", "This challan is already cancelled.");
      await auditAs(tx, who, "challan.cancel", `challan:${id}`, { number: c.number });
      return view(await this.row(tx, who, id));
    });
  }

  // ── parts ─────────────────────────────────────────────────────────────────────────────
  private async row(tx: Tx, who: Who, id: string): Promise<Row> {
    const [c] = await find(tx, { id, ...inScope(who) }, 1);
    if (!c) throw new AppError("not_found", "Challan not found.");
    return c;
  }
  private earlier = async (tx: Tx, s: Pick<Source, "saleId" | "quotationId">): Promise<ChallanView[]> => (await find(tx, s.saleId ? ofSale(s.saleId) : { quotationId: s.quotationId })).map(view);

  private async from(tx: Tx, who: Who, saleId: string | null, quotationId: string | null): Promise<Source> {
    const no = (message: string, reason: string) => new AppError("validation_failed", message, { reason });
    if (quotationId) {
      const [q] = await findQuotes(tx, { id: quotationId, ...inScope(who) }, 1);
      if (!q) throw new AppError("not_found", "Quotation not found.");
      const status = statusOf(q);
      if (status !== "converted") {
        // Goods may already be going out when the last day of an accepted offer passes.
        if (status !== "accepted" && !(status === "expired" && ["accepted", "converted"].includes(q.status))) throw no("A challan needs a sale, or a quotation the customer accepted.", "not_accepted");
        return { saleId: null, quotationId: q.id, from: q.number, branchId: q.branchId, name: q.name, phone: q.phone, address: q.address, lines: q.lines.map((l) => ({ pos: l.pos, name: l.name, qty: Number(l.qty), returned: 0, serialNos: [] })) };
      }
      saleId = q.saleId;
    }
    const s = saleId ? await tx.sale.findFirst({ where: { id: saleId, ...inScope(who) }, include: { lines: { orderBy: { pos: "asc" } }, quotation: { select: { name: true, phone: true, address: true } }, customer: { select: { nameEn: true, phone: true, addresses: { take: 1 } } }, order: { select: { name: true, phone: true, line: true, area: true, upazila: true, district: true } } } }) : null;
    if (!s) throw new AppError("not_found", "Sale not found.");
    if (s.status === "void") throw no("This sale was cancelled.", "sale_closed");
    const home = s.customer?.addresses[0], to = s.order ?? (home && { ...home, upazila: null });
    return {
      saleId: s.id, quotationId: null, from: s.invoiceNo, branchId: s.branchId, name: s.quotation?.name ?? s.order?.name ?? s.customer?.nameEn ?? "", phone: s.quotation?.phone ?? s.order?.phone ?? s.customer?.phone ?? null,
      address: s.quotation?.address ?? (to ? [to.line, to.area, to.upazila, to.district].filter(Boolean).join(", ") : null), lines: s.lines.map((l) => ({ pos: l.pos, name: l.name, qty: Number(l.qty), returned: Number(l.returnedQty), serialNos: l.serialNos })),
    };
  }
}
const ofSale = (saleId: string) => ({ OR: [{ saleId }, { quotation: { saleId } }] });
const leftOf = (s: Source, sent: { pos: number; qty: number }[]) => challanLeft(s.lines, sent);

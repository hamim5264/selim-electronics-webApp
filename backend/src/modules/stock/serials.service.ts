import { Controller, Get, Inject, Injectable, Param, ParseUUIDPipe, Query, Req } from "@nestjs/common";
import { SerialQuery, type SerialEvent, type SerialEventKind, type SerialPage, type SerialRow, type SerialStory } from "@devengine/contracts/serials";
import { warrantyState } from "@devengine/core/service";
import { AppError } from "../../common/errors/app-error.js";
import { ZodPipe } from "../../common/validation/zod.pipe.js";
import { TenantDb, type Tx } from "../../db/tenant-db.js";
import { nameOf } from "../sales/goods.js";
import { TenantRoute, type TenantRequest } from "../tenancy/tenant.guard.js";
import { inScope, whoIs, type Who } from "../tenancy/who.js";
import { cursorId } from "./stock.service.js";

const NAME = { select: { nameEn: true, attributes: true, parent: { select: { nameEn: true } } } };
const WITH = { product: NAME, sale: { select: { invoiceNo: true, soldAt: true, customer: { select: { id: true, nameEn: true, phone: true } } } } };
export const findSerials = (tx: Tx, where: object, take = 50) => tx.serial.findMany({ where, include: WITH, orderBy: { id: "desc" }, take });
type Row = Awaited<ReturnType<typeof findSerials>>[number];
export const serialRow = (who: Who, s: Row): SerialRow => ({
  id: s.id, serial: s.serial, productId: s.productId, productName: nameOf(s.product), status: s.status as SerialRow["status"], branchId: s.branchId, saleId: s.saleId, invoiceNo: s.sale?.invoiceNo ?? null,
  customerName: who.can("customers.view") ? (s.sale?.customer?.nameEn ?? null) : null, soldAt: s.sale?.soldAt.toISOString() ?? null, warrantyUntil: s.warrantyUntil?.toISOString() ?? null,
});
/** The serials with exactly this number, whatever the product and however it was typed. Uses the index on upper(serial). */
export async function sameNumber(tx: Tx, serial: string): Promise<string[]> {
  return (await tx.$queryRaw<{ id: string }[]>`select id from serials where upper(serial) = upper(${serial.trim()}) order by id desc limit 50`).map((r) => r.id);
}

/** One piece of goods at a time: finding its number in any state, and everything that happened to it. */
@Injectable()
export class SerialsService {
  constructor(@Inject(TenantDb) private readonly db: TenantDb) {}

  list(who: Who, q: SerialQuery): Promise<SerialPage> {
    if (q.branchId && who.branchIds && !who.branchIds.includes(q.branchId)) throw new AppError("forbidden", "You don't work at this branch.", { reason: "branch_scope" });
    const text = (q.q ?? "").replace(/[\\%_]/g, "\\$&"), like = { contains: text, mode: "insensitive" as const };
    const base = {
      AND: [inScope(who), q.branchId ? { branchId: q.branchId } : {}, q.productId ? { productId: q.productId } : {}, text ? { OR: [{ serial: like }, { product: { OR: [{ nameEn: like }, { sku: like }] } }, { sale: { invoiceNo: like } }] } : {}],
    };
    return this.db.run(async (tx) => {
      const rows = await findSerials(tx, { ...base, ...(q.status ? { status: q.status } : {}), ...(q.cursor ? { id: { lt: cursorId(q.cursor) } } : {}) }, q.limit + 1);
      const counts = q.cursor ? null : Object.fromEntries((await tx.serial.groupBy({ by: ["status"], where: base, _count: true })).map((c) => [c.status, c._count]));
      return { items: rows.slice(0, q.limit).map((s) => serialRow(who, s)), nextCursor: rows.length > q.limit ? rows[q.limit - 1].id : null, counts };
    });
  }

  story(who: Who, id: string): Promise<SerialStory> {
    return this.db.run(async (tx) => {
      const [s] = await findSerials(tx, { id, ...inScope(who) }, 1);
      if (!s) throw new AppError("not_found", "Serial not found.");
      const others = (await sameNumber(tx, s.serial)).filter((x) => x !== id);
      const openJob = await tx.serviceJob.findFirst({ where: { serialId: id, status: { notIn: ["delivered", "cancelled"] } }, select: { id: true, number: true } });
      const c = who.can("customers.view") ? s.sale?.customer : null;
      return {
        item: serialRow(who, s), warranty: warrantyState(s.warrantyUntil, new Date()), customer: c ? { id: c.id, name: c.nameEn, phone: c.phone } : null, events: await this.events(tx, who, s), openJob,
        others: others.length ? (await findSerials(tx, { id: { in: others }, ...inScope(who) })).map((o) => serialRow(who, o)) : [],
      };
    });
  }

  /** The stock movements that carried this piece, each with its document, and what happened without a movement. */
  private async events(tx: Tx, who: Who, s: Row): Promise<SerialEvent[]> {
    const has = { serialIds: { has: s.id } };
    const moves = await tx.stockMovement.findMany({ where: { productId: s.productId, ...has }, orderBy: { id: "asc" } });
    const of = (...types: string[]) => ({ id: { in: [...new Set(moves.filter((m) => types.includes(m.refType)).map((m) => m.refId))] } });
    const buyer = { select: { nameEn: true } };
    const soldLines = await tx.saleLine.findMany({ where: { productId: s.productId, ...has }, select: { saleId: true, unitPrice: true } });
    const jobs = await tx.serviceJob.findMany({ where: { OR: [{ serialId: s.id }, { newSerialId: s.id }, of("service")] }, include: { serial: { select: { serial: true } }, newSerial: { select: { serial: true } } } });
    const broken = await tx.returnLine.findMany({ where: { productId: s.productId, restock: false, ...has }, select: { returnId: true } });
    const grns = byId(await tx.grn.findMany({ where: of("grn"), select: { id: true, number: true, supplierId: true, supplier: { select: { name: true } }, usedPurchase: { select: { id: true, number: true, sellerName: true } } } }));
    const sales = byId(await tx.sale.findMany({ where: { id: { in: [...of("sale", "void").id.in, ...soldLines.map((l) => l.saleId)] } }, select: { id: true, invoiceNo: true, branchId: true, soldAt: true, cashierName: true, orderId: true, customer: buyer } }));
    const returns = byId(await tx.saleReturn.findMany({ where: { id: { in: [...of("return").id.in, ...broken.map((b) => b.returnId)] } }, select: { id: true, number: true, saleId: true, reason: true, branchId: true, at: true, byName: true, sale: { select: { customer: buyer } } } }));
    const transfers = byId(await tx.transfer.findMany({ where: of("transfer_out", "transfer_in"), select: { id: true, number: true } }));
    const adjusted = byId(await tx.stockAdjustment.findMany({ where: of("adjustment"), select: { id: true, number: true } }));
    const orders = byId(await tx.order.findMany({ where: of("order"), select: { id: true, orderNo: true, name: true } }));
    const sentBack = byId(await tx.supplierReturn.findMany({ where: of("supplier_return"), select: { id: true, number: true, supplierId: true, supplier: { select: { name: true } } } }));
    const work = byId(jobs);
    const names = who.can("customers.view"), costs = who.seesCost, suppliers = who.can("suppliers.view") || who.can("purchases.view");

    const out: SerialEvent[] = [];
    const add = (kind: SerialEventKind, at: Date, x: Partial<SerialEvent>) => out.push({ at: at.toISOString(), kind, number: null, open: null, branchId: null, party: null, cost: null, price: null, note: null, by: null, ...x });
    const priceOf = (saleId: string) => { const l = soldLines.find((x) => x.saleId === saleId); return l ? Number(l.unitPrice) : null; };
    for (const m of moves) {
      const base = { branchId: m.branchId, by: m.byName, note: m.note }, cost = costs ? Number(m.unitCost) : null;
      if (m.refType === "grn") {
        const g = grns.get(m.refId), u = g?.usedPurchase;
        if (u) add("bought_used", m.at, { ...base, cost, number: u.number, party: names ? u.sellerName : null, open: { what: "used", id: u.id } });
        else add("bought", m.at, { ...base, cost, number: g?.number ?? null, party: suppliers ? (g?.supplier.name ?? null) : null, open: g && suppliers ? { what: "supplier", id: g.supplierId } : null });
      } else if (m.refType === "opening") add("opening", m.at, { ...base, cost });
      else if (m.refType === "transfer_out" || m.refType === "transfer_in") add(m.reason === "transfer_loss" ? "transfer_loss" : m.qty.isNegative() ? "transfer_out" : "transfer_in", m.at, { ...base, number: transfers.get(m.refId)?.number ?? null });
      else if (m.refType === "sale" || m.refType === "void") {
        const x = sales.get(m.refId);
        add(m.refType === "void" ? "void" : "sold", m.at, { ...base, number: x?.invoiceNo ?? null, party: names ? (x?.customer?.nameEn ?? null) : null, price: m.refType === "sale" ? priceOf(m.refId) : null, open: { what: "sale", id: m.refId } });
      } else if (m.refType === "return") {
        const x = returns.get(m.refId);
        add("returned", m.at, { ...base, number: x?.number ?? null, note: x?.reason ?? null, party: names ? (x?.sale.customer?.nameEn ?? null) : null, open: x ? { what: "sale", id: x.saleId } : null });
      } else if (m.refType === "order") {
        const x = orders.get(m.refId);
        add("order", m.at, { ...base, number: x?.orderNo ?? null, note: m.reason, party: names ? (x?.name ?? null) : null, open: { what: "order", id: m.refId } });
      } else if (m.refType === "supplier_return") {
        const x = sentBack.get(m.refId);
        add("supplier_return", m.at, { ...base, number: x?.number ?? null, party: suppliers ? (x?.supplier.name ?? null) : null, open: x && suppliers ? { what: "supplier", id: x.supplierId } : null });
      } else if (m.refType === "service") {
        const j = work.get(m.refId);
        if (j?.newSerialId !== s.id) add(m.qty.isNegative() ? "used_in_job" : "back_from_job", m.at, { ...base, number: j?.number ?? null, open: { what: "job", id: m.refId } });
      } else add("adjusted", m.at, { ...base, number: adjusted.get(m.refId)?.number ?? null, note: [m.reason.replace(/_/g, " "), m.note].filter(Boolean).join(": ") });
    }
    // An online order's invoice, and a sale from before movements carried serials, have no movement of their own here.
    for (const l of soldLines) {
      const x = sales.get(l.saleId);
      if (!x || moves.some((m) => m.refId === l.saleId) || jobs.some((j) => j.newSerialId === s.id && j.saleId === l.saleId)) continue;
      add("sold", x.soldAt, { number: x.invoiceNo, branchId: x.branchId, by: x.cashierName, party: names ? (x.customer?.nameEn ?? null) : null, price: Number(l.unitPrice), open: { what: "sale", id: x.id } });
    }
    for (const b of broken) {
      const x = returns.get(b.returnId);
      if (x) add("returned", x.at, { number: x.number, branchId: x.branchId, by: x.byName, note: x.reason, party: names ? (x.sale.customer?.nameEn ?? null) : null, open: { what: "sale", id: x.saleId } });
    }
    for (const j of jobs) {
      const base = { number: j.number, branchId: j.branchId, by: j.byName, open: { what: "job" as const, id: j.id } };
      if (j.serialId === s.id) add(j.kind === "claim" ? "claim" : "repair", j.createdAt, { ...base, note: j.problem, party: names ? j.name || null : null });
      if (j.newSerialId && (j.serialId === s.id || j.newSerialId === s.id)) {
        const e = await tx.serviceJobEvent.findFirst({ where: { jobId: j.id, kind: "result" }, orderBy: { at: "desc" } }), at = e?.at ?? j.updatedAt;
        if (j.serialId === s.id) add("replaced", at, { ...base, note: j.newSerial!.serial });
        else add("replacement", at, { ...base, note: j.serial?.serial ?? null });
      }
    }
    return out.sort((a, b) => b.at.localeCompare(a.at));
  }
}
const byId = <T extends { id: string }>(rows: T[]) => new Map(rows.map((r) => [r.id, r]));

@Controller("t/:slug/stock/serials")
export class SerialsController {
  constructor(@Inject(SerialsService) private readonly svc: SerialsService) {}

  @TenantRoute({ feature: "pack.electronics", permission: "stock.view" })
  @Get()
  list(@Req() req: TenantRequest, @Query(new ZodPipe(SerialQuery)) q: SerialQuery) {
    return this.svc.list(whoIs(req), q);
  }

  @TenantRoute({ feature: "pack.electronics", permission: "stock.view" })
  @Get(":id")
  story(@Req() req: TenantRequest, @Param("id", ParseUUIDPipe) id: string) {
    return this.svc.story(whoIs(req), id);
  }
}

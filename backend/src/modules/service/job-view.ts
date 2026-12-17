import type { JobDetail, JobEventView, JobRow } from "@devengine/contracts/service";
import { jobLate, warrantyState } from "@devengine/core/service";
import { dhakaDay } from "@devengine/core/time";
import { AppError } from "../../common/errors/app-error.js";
import { newId } from "../../common/ids.js";
import type { Tx } from "../../db/tenant-db.js";
import { inScope, type Who } from "../tenancy/who.js";

type Job = NonNullable<Awaited<ReturnType<Tx["serviceJob"]["findFirst"]>>>;
export const isoDay = (d: Date | null) => d && d.toISOString().slice(0, 10);

export function jobRow(j: Job): JobRow {
  const promisedOn = isoDay(j.promisedOn);
  return {
    id: j.id, number: j.number, kind: j.kind as JobRow["kind"], status: j.status as JobRow["status"], branchId: j.branchId, customerId: j.customerId, name: j.name, phone: j.phone, device: j.device, serialNo: j.serialNo, problem: j.problem,
    technicianId: j.technicianId, technicianName: j.technicianName, promisedOn, late: jobLate({ status: j.status, promisedOn }, dhakaDay(new Date())), estimate: j.estimate === null ? null : Number(j.estimate), createdAt: j.createdAt.toISOString(), closedAt: j.closedAt?.toISOString() ?? null,
  };
}

const WITH = {
  sale: { select: { invoiceNo: true, soldAt: true } }, billSale: { select: { id: true, invoiceNo: true, total: true } }, supplier: { select: { name: true } }, newSerial: { select: { id: true, serial: true } },
  parts: { where: { removedAt: null }, orderBy: { id: "asc" as const } }, events: { orderBy: [{ at: "desc" as const }, { id: "desc" as const }] }, photos: { orderBy: { id: "asc" as const }, select: { id: true } },
};

/** Advances taken for a job, less what was given back. They are khata entries: the customer's balance holds the money. */
export async function advanceOf(tx: Tx, jobId: string): Promise<number> {
  const rows = await tx.khataEntry.groupBy({ by: ["kind"], where: { refId: jobId, refType: "collection" }, _sum: { amount: true } });
  const of = (kind: string) => Number(rows.find((r) => r.kind === kind)?._sum.amount ?? 0);
  return of("got") - of("gave");
}
/** What the customer has in hand at the shop: their khata is below zero. */
export async function creditOf(tx: Tx, customerId: string | null): Promise<number> {
  return customerId ? Math.max(0, -Number((await tx.customerBalance.findFirst({ where: { customerId } }))?.due ?? 0)) : 0;
}

export async function jobDetail(tx: Tx, who: Who, id: string): Promise<JobDetail> {
  const j = await tx.serviceJob.findFirst({ where: { id, ...inScope(who) }, include: WITH });
  if (!j) throw new AppError("not_found", "Job not found.");
  return {
    ...jobRow(j), condition: j.condition, accessories: j.accessories, productId: j.productId, serialId: j.serialId, saleId: j.saleId, invoiceNo: j.sale?.invoiceNo ?? null, soldAt: j.sale?.soldAt.toISOString() ?? null,
    warrantyUntil: j.warrantyUntil?.toISOString() ?? null, warranty: warrantyState(j.warrantyUntil, j.createdAt), supplierId: j.supplierId, supplierName: j.supplier?.name ?? null, serviceCharge: Number(j.serviceCharge),
    result: j.result as JobDetail["result"], resultNote: j.resultNote, replacement: j.newSerial && { serialId: j.newSerial.id, serialNo: j.newSerial.serial },
    parts: j.parts.map((p) => ({ id: p.id, productId: p.productId, name: p.name, qty: Number(p.qty), price: Number(p.price), free: p.free, serialNos: p.serialNos, cost: who.seesCost ? Number(p.cost) : null, by: p.byName, at: p.at.toISOString() })),
    events: j.events.map((e) => ({ id: e.id, kind: e.kind as JobEventView["kind"], from: e.from, to: e.to, note: e.note, at: e.at.toISOString(), by: e.byName })), photos: j.photos.map((p) => p.id),
    advance: await advanceOf(tx, id), credit: await creditOf(tx, j.customerId), bill: j.billSale && { saleId: j.billSale.id, invoiceNo: j.billSale.invoiceNo, total: Number(j.billSale.total) }, by: j.byName, version: j.version,
  };
}

/** One line on the job's timeline. */
export const log = (tx: Tx, who: Who, jobId: string, kind: JobEventView["kind"], x: { from?: string; to?: string; note?: string | null; at?: Date } = {}) =>
  tx.serviceJobEvent.create({ data: { id: newId(), tenantId: who.tenantId, jobId, kind, from: x.from ?? null, to: x.to ?? null, note: x.note ?? null, byName: who.name, ...(x.at ? { at: x.at } : {}) } });

/** The job, held until the transaction ends: two people can't hand over, cancel or add parts at once. */
export async function lockJob(tx: Tx, who: Who, id: string): Promise<Job> {
  await tx.$queryRaw`select id from service_jobs where id = ${id}::uuid for update`;
  const j = await tx.serviceJob.findFirst({ where: { id, ...inScope(who) } });
  if (!j) throw new AppError("not_found", "Job not found.");
  return j;
}
export async function lockOpenJob(tx: Tx, who: Who, id: string): Promise<Job> {
  const j = await lockJob(tx, who, id);
  if (j.status === "delivered" || j.status === "cancelled") throw new AppError("version_conflict", j.status === "delivered" ? "This job was already handed over." : "This job was cancelled.", { status: j.status });
  return j;
}

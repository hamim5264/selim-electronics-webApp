import { Inject, Injectable } from "@nestjs/common";
import type { GrnInput, GrnView, VatInvoiceInput, PurchaseInput, PurchaseStatusInput, PurchasesView, PurchaseView } from "@devengine/contracts/purchases";
import { buyTotal, landedCosts, packToBase, pieceCost, type BuyLine } from "@devengine/core/packs";
import { poCanMove, receiveProgress } from "@devengine/core/stock";
import { AppError } from "../../common/errors/app-error.js";
import { newId } from "../../common/ids.js";
import { nextDocNumber } from "../../db/doc-number.js";
import { isUniqueClash } from "../../db/errors.js";
import { TenantDb, type Tx } from "../../db/tenant-db.js";
import { byWho, postSupplier } from "../money/ledgers.js";
import { StockBook } from "../stock/stock-book.js";
import { assertBranches, auditAs, inScope, type Who } from "../tenancy/who.js";
import { findSuppliers } from "./suppliers.service.js";

const LINES = { lines: { orderBy: { pos: "asc" as const } } };
const findOrders = (tx: Tx, where: object) => tx.purchaseOrder.findMany({ where, include: LINES, orderBy: { id: "desc" }, take: 1000 });
const findGrns = (tx: Tx, where: object) => tx.grn.findMany({ where, include: LINES, orderBy: { id: "desc" }, take: 1000 });
type Order = Awaited<ReturnType<typeof findOrders>>[number];
const day = (d: Date | null) => d?.toISOString().slice(0, 10);

type PackRow = { packUnitId: string | null; packName: string | null; packFactor: unknown; packQty: unknown; packCost: bigint | null };
const packView = (l: PackRow) => (l.packUnitId ? { unitId: l.packUnitId, name: l.packName!, factor: Number(l.packFactor), qty: Number(l.packQty), cost: Number(l.packCost) } : undefined);
const packColumns = (l: Bought) => (l.pack ? { packUnitId: l.pack.unitId, packName: l.pack.name, packFactor: l.pack.factor, packQty: l.pack.qty, packCost: BigInt(l.pack.cost) } : {});
type Bought = BuyLine & { pack?: NonNullable<PurchaseView["lines"][number]["pack"]> };

/**
 * Lines bought by the carton: how many pieces, and what one costs. The carton holds what it held when it was ordered
 * (`ordered`), otherwise what the product says today. A screen that counted differently is told, never corrected silently.
 */
async function bought<L extends PurchaseInput["lines"][number]>(tx: Tx, who: Who, lines: L[], ordered?: PurchaseView["lines"]): Promise<(Omit<L, "pack"> & Bought)[]> {
  const packed = lines.filter((l) => l.pack), units = packed.length ? await tx.productUnit.findMany({ where: { productId: { in: packed.map((l) => l.productId) } }, include: { unit: true } }) : [];
  return lines.map((l, i) => {
    if (!l.pack) return { ...l, pack: undefined };
    const then = ordered?.find((o) => o.productId === l.productId)?.pack, u = units.find((x) => x.productId === l.productId && x.unitId === l.pack!.unitId);
    const unit = then?.unitId === l.pack.unitId ? then : u && { name: u.unit.name, factor: Number(u.factor) };
    if (!then && !who.has("catalog.units")) throw new AppError("feature_locked", "Your plan doesn't include other units.", { feature: "catalog.units" });
    if (!unit) throw new AppError("validation_failed", "This product isn't bought in that unit any more. Check the line.", [{ path: `lines.${i}.pack`, message: "gone" }]);
    if (packToBase(unit.factor, l.pack.qty) !== l.qty) throw new AppError("validation_failed", `One ${unit.name} holds ${unit.factor} now. Check the line.`, [{ path: `lines.${i}.qty`, message: "factor" }]);
    return { ...l, cost: pieceCost(l.pack.cost, unit.factor), pack: { unitId: l.pack.unitId, name: unit.name, factor: unit.factor, qty: l.pack.qty, cost: l.pack.cost } };
  });
}

const orderView = (o: Order): PurchaseView => ({
  id: o.id, number: o.number, supplierId: o.supplierId, branchId: o.branchId, status: o.status as PurchaseView["status"],
  lines: o.lines.map((l) => ({ productId: l.productId, qty: Number(l.qty), cost: Number(l.cost), receivedQty: Number(l.receivedQty), pack: packView(l) })),
  note: o.note ?? undefined, expectedAt: day(o.expectedAt) ?? null, createdAt: o.createdAt.toISOString(), orderedAt: o.orderedAt?.toISOString() ?? null, closedAt: o.closedAt?.toISOString() ?? null,
});
const grnView = (g: Awaited<ReturnType<typeof findGrns>>[number]): GrnView => ({
  id: g.id, number: g.number, poId: g.poId, supplierId: g.supplierId, branchId: g.branchId, charges: g.charges as GrnView["charges"], total: Number(g.total), at: g.at.toISOString(), by: g.byName, note: g.note ?? undefined,
  vatInvoice: g.vatInvoiceNo === null ? null : { no: g.vatInvoiceNo, date: day(g.vatInvoiceDate)!, vat: Number(g.vatAmount), paidByBank: !!g.vatPaidByBank },
  lines: g.lines.map((l) => ({
    productId: l.productId, qty: Number(l.qty), cost: Number(l.cost), landedCost: Number(l.landedCost), serials: l.serials.length ? l.serials : undefined,
    batchNo: l.batchNo ?? undefined, expiryDate: day(l.expiryDate), mfgDate: day(l.mfgDate), pack: packView(l),
  })),
});

/** The supplier's Mushak-6.3 as the receipt keeps it. Its VAT lowers what the shop pays, so it can't be more than the goods cost. */
function vatColumns(v: VatInvoiceInput | null, goods: number) {
  if (!v) return { vatInvoiceNo: null, vatInvoiceDate: null, vatAmount: null, vatPaidByBank: null };
  if (v.vat >= goods) throw new AppError("validation_failed", "The VAT can't be more than the goods cost.", [{ path: "vatInvoice.vat", message: "too much" }]);
  if (Date.parse(`${v.date}T00:00:00+06:00`) > Date.now()) throw new AppError("validation_failed", "The invoice date can't be in the future.", [{ path: "vatInvoice.date", message: "future" }]);
  return { vatInvoiceNo: v.no, vatInvoiceDate: new Date(v.date), vatAmount: BigInt(v.vat), vatPaidByBank: v.paidByBank };
}
const sameInvoice = (e: unknown): never => {
  if (isUniqueClash(e)) throw new AppError("already_exists", "This supplier invoice is already on another goods receipt.", [{ path: "vatInvoice.no", message: "taken" }]);
  throw e;
};

/** Purchase orders and goods received. */
@Injectable()
export class PurchasesService {
  constructor(@Inject(TenantDb) private readonly db: TenantDb) {}

  all(who: Who): Promise<PurchasesView> {
    return this.db.run(async (tx) => ({
      suppliers: await findSuppliers(tx),
      orders: (await findOrders(tx, inScope(who))).map(orderView),
      grns: (await findGrns(tx, inScope(who))).map(grnView),
    }));
  }

  /** `within`: as part of a bigger transaction (reorder.service.ts). */
  saveOrder(who: Who, input: PurchaseInput, id?: string, within?: Tx): Promise<PurchaseView> {
    const products = input.lines.map((l) => l.productId);
    if (new Set(products).size !== products.length) throw new AppError("validation_failed", "A product is on this order twice. Put it on one line.", [{ path: "lines", message: "repeated" }]);
    const write = async (tx: Tx): Promise<PurchaseView> => {
      await assertBranches(tx, who, [input.branchId]);
      await this.supplierExists(tx, input.supplierId);
      if ((await tx.product.count({ where: { id: { in: products }, kind: "standard", trackStock: true } })) !== products.length) throw new AppError("validation_failed", "Only products that keep stock can be ordered.", [{ path: "lines", message: "not stocked" }]);
      const head = { supplierId: input.supplierId, branchId: input.branchId, note: input.note ?? null, expectedAt: input.expectedAt ? new Date(input.expectedAt) : null };
      const poId = id ?? newId();
      if (id) {
        const po = await this.lockOrder(tx, who, id);
        if (po.status !== "draft") throw new AppError("version_conflict", "Only a draft can be edited.");
        await tx.purchaseOrder.update({ where: { id }, data: head });
        await tx.poLine.deleteMany({ where: { poId: id } });
      } else {
        const number = await nextDocNumber(tx, who.tenantId, "po");
        await tx.purchaseOrder.create({ data: { id: poId, tenantId: who.tenantId, number, ...head, byId: who.userId, byName: who.name } });
      }
      const lines = await bought(tx, who, input.lines);
      await tx.poLine.createMany({ data: lines.map((l, pos) => ({ tenantId: who.tenantId, poId, pos, productId: l.productId, qty: l.qty, cost: BigInt(l.cost), ...packColumns(l) })) });
      await auditAs(tx, who, id ? "purchase.update" : "purchase.create", `purchase:${poId}`, { lines: input.lines.length });
      return orderView((await findOrders(tx, { id: poId }))[0]);
    };
    return within ? write(within) : this.db.run(write);
  }

  setStatus(who: Who, id: string, { to }: PurchaseStatusInput): Promise<PurchaseView> {
    return this.db.run(async (tx) => {
      const po = await this.lockOrder(tx, who, id);
      if (!poCanMove(po.status as PurchaseView["status"], to)) throw new AppError("version_conflict", `Can't move a ${po.status.replace("_", " ")} order to ${to}.`, { status: po.status });
      const now = new Date();
      await tx.purchaseOrder.update({ where: { id }, data: { status: to, ...(to === "ordered" ? { orderedAt: now } : to === "closed" ? { closedAt: now } : {}) } });
      await auditAs(tx, who, `purchase.${to}`, `purchase:${id}`, { number: po.number });
      return orderView((await findOrders(tx, { id }))[0]);
    });
  }

  /** Goods received: stock in at landed cost, serials and batches, order progress, and what the shop owes the supplier for them, all in one transaction. */
  receive(who: Who, input: GrnInput): Promise<GrnView> {
    return this.db.run(async (tx) => {
      await assertBranches(tx, who, [input.branchId]);
      await this.supplierExists(tx, input.supplierId);
      const po = input.poId ? await this.lockOrder(tx, who, input.poId) : null;
      if (po) {
        if (po.status !== "ordered" && po.status !== "partially_received") throw new AppError("version_conflict", "Mark the order as ordered before receiving.", { status: po.status });
        if (po.supplierId !== input.supplierId || po.branchId !== input.branchId) throw new AppError("validation_failed", "The supplier and branch must be those of the order.");
        await this.progress(tx, who, po, input);
      }
      const charges = input.charges.filter((c) => c.amount > 0);
      const goods = await bought(tx, who, input.lines, po ? orderView(po).lines : undefined);
      const landed = landedCosts(goods, charges.reduce((s, c) => s + c.amount, 0));
      const lines = goods.map((l, i) => ({ ...l, landedCost: landed[i] }));
      const total = buyTotal(lines) + charges.reduce((s, c) => s + c.amount, 0);

      const book = await StockBook.open(tx, who, lines.map((l) => l.productId), [input.branchId]);
      const id = newId();
      const number = await nextDocNumber(tx, who.tenantId, "grn", book.now);
      await tx.grn.create({
        data: { id, tenantId: who.tenantId, number, poId: po?.id ?? null, supplierId: input.supplierId, branchId: input.branchId, charges, total: BigInt(total), note: input.note ?? null, ...vatColumns(input.vatInvoice, buyTotal(lines)), byId: who.userId, byName: who.name, at: book.now },
      });
      for (const l of lines) {
        const p = book.product(l.productId);
        const base = { productId: p.id, branchId: input.branchId, qty: l.qty, unitCost: l.landedCost, reason: "grn" as const, refType: "grn" as const, refId: id };
        if (p.tracking === "serial") {
          const serials = l.serials ?? [];
          if (serials.length !== l.qty) throw new AppError("validation_failed", `Enter ${l.qty} serial number(s) for ${p.nameEn} (have ${serials.length}).`);
          book.post({ ...base, serialIds: await book.addSerials(p.id, input.branchId, serials, id) });
        } else if (p.tracking === "batch") {
          if (!l.batchNo || !l.expiryDate) throw new AppError("validation_failed", `Enter batch number and expiry for ${p.nameEn}.`);
          book.post({ ...base, batchId: await book.ensureBatch({ productId: p.id, branchId: input.branchId, batchNo: l.batchNo, expiryDate: l.expiryDate, mfgDate: l.mfgDate }) });
        } else book.post(base);
      }
      await book.close();
      await tx.grnLine.createMany({
        data: lines.map((l, pos) => {
          const { tracking } = book.product(l.productId);
          const batch = tracking === "batch";
          return {
            tenantId: who.tenantId, grnId: id, pos, productId: l.productId, qty: l.qty, cost: BigInt(l.cost), landedCost: BigInt(l.landedCost), serials: tracking === "serial" ? (l.serials ?? []) : [],
            batchNo: batch ? l.batchNo : null, expiryDate: batch && l.expiryDate ? new Date(l.expiryDate) : null, mfgDate: batch && l.mfgDate ? new Date(l.mfgDate) : null, ...packColumns(l),
          };
        }),
      });
      // The product's cost follows the latest purchase price, without the charges. Sorted, so two receipts can't deadlock.
      const costs = new Map(lines.map((l) => [l.productId, l.cost]));
      for (const productId of [...costs.keys()].sort()) {
        const next = BigInt(costs.get(productId)!);
        await tx.product.updateMany({ where: { id: productId, cost: { not: next } }, data: { cost: next, version: { increment: 1 }, updatedAt: new Date() } });
      }
      if (total) await postSupplier(tx, byWho(who), { supplierId: input.supplierId, kind: "bill", amount: total, number, refId: id, branchId: input.branchId, at: book.now });
      await auditAs(tx, who, "purchase.receive", `grn:${id}`, { number, total, lines: lines.length, order: po?.number ?? null });
      return grnView((await findGrns(tx, { id }))[0]);
    }, { timeout: 30_000 }).catch(sameInvoice);
  }

  /** The supplier's tax invoice often comes after the goods, and a wrong one must be fixable. */
  setVatInvoice(who: Who, id: string, v: VatInvoiceInput | null): Promise<GrnView> {
    return this.db.run(async (tx) => {
      const [g] = await findGrns(tx, { id, ...inScope(who) });
      if (!g) throw new AppError("not_found", "Goods receipt not found.");
      await tx.grn.update({ where: { id }, data: vatColumns(v, buyTotal(g.lines.map((l) => ({ qty: Number(l.qty), cost: Number(l.cost), pack: packView(l) })))) });
      await auditAs(tx, who, "purchase.vat_invoice", `grn:${id}`, { number: g.number, from: g.vatAmount === null ? null : Number(g.vatAmount), to: v?.vat ?? null });
      return grnView((await findGrns(tx, { id }))[0]);
    }).catch(sameInvoice);
  }

  private async progress(tx: Tx, who: Who, po: Order, input: GrnInput): Promise<void> {
    const p = receiveProgress(orderView(po).lines, input.lines);
    if (p.unknown) throw new AppError("validation_failed", "A product isn't on this order.");
    if (p.over) throw new AppError("validation_failed", "More received than ordered.");
    if (!p.done && !who.has("purchases.partial_receive")) throw new AppError("feature_locked", "Partial receiving isn't on your plan: receive the full order.", { feature: "purchases.partial_receive" });
    for (const l of p.lines) await tx.poLine.updateMany({ where: { poId: po.id, productId: l.productId }, data: { receivedQty: l.receivedQty } });
    await tx.purchaseOrder.update({ where: { id: po.id }, data: { status: p.done ? "received" : "partially_received" } });
  }

  private async supplierExists(tx: Tx, id: string): Promise<void> {
    if (!(await tx.supplier.count({ where: { id, archivedAt: null } }))) throw new AppError("not_found", "Supplier not found.");
  }

  /** The row lock makes two receipts of the same order wait for each other. */
  private async lockOrder(tx: Tx, who: Who, id: string): Promise<Order> {
    await tx.$queryRaw`select id from purchase_orders where id = ${id}::uuid for update`;
    const po = (await findOrders(tx, { id, ...inScope(who) }))[0];
    if (!po) throw new AppError("not_found", "Order not found.");
    return po;
  }
}

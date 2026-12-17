import { Inject, Injectable } from "@nestjs/common";
import type { ReversalInput } from "@devengine/contracts/khata";
import type {
  SupplierEntryDone, SupplierEntryView, SupplierInput, SupplierLedgerPage, SupplierLedgerQuery, SupplierPaymentInput, SupplierReturnDone, SupplierReturnInput, SupplierView,
} from "@devengine/contracts/purchases";
import { takaText } from "@devengine/core/khata";
import { monthStart } from "@devengine/core/time";
import { normPhone } from "@devengine/core/team/permissions";
import { AppError } from "../../common/errors/app-error.js";
import { newId } from "../../common/ids.js";
import { nextDocNumber } from "../../db/doc-number.js";
import { isUniqueClash } from "../../db/errors.js";
import { TenantDb, type Tx } from "../../db/tenant-db.js";
import { takeFromDrawer } from "../cash/sessions.js";
import { supplierAges, type Age } from "../khata/ageing.js";
import { reversalSession } from "../khata/khata.service.js";
import { byWho, lockPayable, postSupplier } from "../money/ledgers.js";
import { StockBook } from "../stock/stock-book.js";
import { cursorId } from "../stock/stock.service.js";
import { assertBranches, auditAs, type Who } from "../tenancy/who.js";

const WITH = { balance: true } as const;
const load = (tx: Tx, where: object) => tx.supplier.findMany({ where, include: WITH, orderBy: { name: "asc" } });
type Row = Awaited<ReturnType<typeof load>>[number];
const supplierView = (s: Row, age: Age | undefined, paidThisMonth: number): SupplierView => ({
  id: s.id, name: s.name, phone: s.phone, contact: s.contact ?? undefined, bin: s.bin ?? undefined, address: s.address ?? undefined, createdAt: s.createdAt.toISOString(), payable: Number(s.balance?.payable ?? 0), ageing: age?.ageing, paidThisMonth,
});
export async function findSuppliers(tx: Tx, where: object = { archivedAt: null }): Promise<SupplierView[]> {
  const rows = await load(tx, where);
  const ages = await supplierAges(tx, rows.filter((s) => s.balance?.payable).map((s) => s.id));
  const paid = new Map((await tx.supplierEntry.groupBy({ by: ["supplierId"], where: { supplierId: { in: rows.map((s) => s.id) }, kind: "payment", reversal: null, at: { gte: monthStart(new Date()) } }, _sum: { amount: true } })).map((p) => [p.supplierId, Number(p._sum.amount ?? 0)]));
  return rows.map((s) => supplierView(s, ages.get(s.id), paid.get(s.id) ?? 0));
}

const ENTRY = { reversal: { select: { id: true } } };
const findEntries = (tx: Tx, where: object, take: number) => tx.supplierEntry.findMany({ where, include: ENTRY, orderBy: [{ at: "desc" }, { id: "desc" }], take });
type Entry = Awaited<ReturnType<typeof findEntries>>[number];
const entryView = (e: Entry, balance?: number): SupplierEntryView => ({
  id: e.id, supplierId: e.supplierId, number: e.number ?? undefined, kind: e.kind as SupplierEntryView["kind"], amount: Number(e.amount), refId: e.refId, method: e.method as SupplierEntryView["method"], reference: e.reference ?? undefined, branchId: e.branchId,
  sessionId: e.sessionId, note: e.note ?? undefined, at: e.at.toISOString(), by: e.byName, reverses: e.reverses, reversedBy: e.reversal?.id ?? null, reason: e.reason ?? undefined, balance,
});

/** Suppliers and what the shop owes them. Goods received add to it (purchases.service.ts); payments and goods sent back take away. */
@Injectable()
export class SuppliersService {
  constructor(@Inject(TenantDb) private readonly db: TenantDb) {}

  list(): Promise<SupplierView[]> {
    return this.db.run((tx) => findSuppliers(tx));
  }

  save(who: Who, input: SupplierInput, id?: string): Promise<SupplierView> {
    const data = { name: input.name, phone: normPhone(input.phone) ?? input.phone, contact: input.contact ?? null, bin: input.bin ?? null, address: input.address ?? null };
    return this.db.run(async (tx) => {
      if (id && !(await tx.supplier.count({ where: { id } }))) throw new AppError("not_found", "Supplier not found.");
      const row = id ? await tx.supplier.update({ where: { id }, data }) : await tx.supplier.create({ data: { id: newId(), tenantId: who.tenantId, ...data } });
      if (!id && input.opening) {
        await postSupplier(tx, byWho(who), { supplierId: row.id, kind: "opening", amount: input.opening, at: new Date() });
        await auditAs(tx, who, "supplier.opening", `supplier:${row.id}`, { amount: input.opening });
      }
      return this.one(tx, row.id);
    });
  }

  ledger(supplierId: string, q: SupplierLedgerQuery): Promise<SupplierLedgerPage> {
    return this.db.run(async (tx) => {
      await this.one(tx, supplierId);
      const after = q.cursor ? await tx.supplierEntry.findFirst({ where: { id: cursorId(q.cursor), supplierId }, select: { id: true, at: true } }) : null;
      if (q.cursor && !after) throw new AppError("validation_failed", "Bad cursor.", [{ path: "cursor", message: "invalid" }]);
      const rows = await findEntries(tx, { supplierId, ...(after ? { OR: [{ at: { lt: after.at } }, { at: after.at, id: { lt: after.id } }] } : {}) }, q.limit + 1);
      const page = rows.slice(0, q.limit);
      return { items: await this.withBalance(tx, supplierId, page), nextCursor: rows.length > q.limit ? page[page.length - 1].id : null };
    });
  }

  pay(who: Who, supplierId: string, i: SupplierPaymentInput): Promise<SupplierEntryDone> {
    return this.db.run(async (tx) => {
      const s = await this.one(tx, supplierId);
      await assertBranches(tx, who, [i.branchId]);
      if (i.sessionId && (await takeFromDrawer(tx, who, i.sessionId, i.amount)).branch_id !== i.branchId) throw new AppError("validation_failed", "That register is at another branch.", [{ path: "sessionId", message: "branch" }]);
      const payable = await lockPayable(tx, who.tenantId, supplierId);
      if (i.amount > payable) throw new AppError("validation_failed", `You owe ${s.name} only ${takaText(Math.max(0, payable))}.`, [{ path: "amount", message: "too much" }]);
      const number = await nextDocNumber(tx, who.tenantId, "supplier_payment");
      const id = await postSupplier(tx, byWho(who), { supplierId, kind: "payment", amount: i.amount, number, method: i.method, reference: i.reference, note: i.note, branchId: i.branchId, sessionId: i.sessionId, at: new Date() });
      await auditAs(tx, who, "supplier.payment", `supplier:${supplierId}`, { number, amount: i.amount, method: i.method });
      return this.done(tx, supplierId, id);
    });
  }

  /** A payment that came back: the shop owes the money again, and cash goes back into a drawer. */
  async reverse(who: Who, id: string, i: ReversalInput): Promise<SupplierEntryDone> {
    try {
      return await this.db.run(async (tx) => {
        const [e] = await findEntries(tx, { id }, 1);
        if (!e) throw new AppError("not_found", "Entry not found.");
        if (e.kind !== "payment") throw new AppError("validation_failed", "Only payments can be reversed here.");
        if (e.reversal) throw new AppError("version_conflict", "This payment is already reversed.");
        const sessionId = await reversalSession(tx, who, e.sessionId, i.sessionId);
        const rev = await postSupplier(tx, byWho(who), {
          supplierId: e.supplierId, kind: "bill", amount: Number(e.amount), refId: e.refId, method: e.method, branchId: e.branchId, sessionId, note: `Reversal of ${e.number ?? "payment"}`, reverses: e.id, reason: i.reason, at: new Date(),
        });
        await auditAs(tx, who, "supplier.payment_reverse", `supplier:${e.supplierId}`, { number: e.number, amount: Number(e.amount) });
        return this.done(tx, e.supplierId, rev);
      });
    } catch (e) {
      if (isUniqueClash(e)) throw new AppError("version_conflict", "This payment is already reversed.");
      throw e;
    }
  }

  /** Goods sent back: they leave the shelf and the shop owes that much less (below zero = the supplier owes the shop). */
  giveBack(who: Who, supplierId: string, i: SupplierReturnInput): Promise<SupplierReturnDone> {
    return this.db.run(async (tx) => {
      await this.one(tx, supplierId);
      await assertBranches(tx, who, [i.branchId]);
      const book = await StockBook.open(tx, who, i.lines.map((l) => l.productId), [i.branchId]);
      const id = newId();
      i.lines.forEach((l, n) => {
        const p = book.product(l.productId);
        const bad = (message: string) => new AppError("validation_failed", message, [{ path: `lines.${n}`, message }]);
        if (p.tracking === "serial") throw bad(`${p.nameEn} has serial numbers: take it out with a stock adjustment, then record the supplier's credit.`);
        if (p.tracking === "batch" && !l.batchId) throw bad(`Pick the batch of ${p.nameEn} that goes back.`);
        if (p.tracking !== "batch" && l.batchId) throw bad(`${p.nameEn} has no batches.`);
        if (l.qty > book.free(l.productId, i.branchId)) throw new AppError("out_of_stock", `Only ${Math.max(0, book.free(l.productId, i.branchId))} ${p.nameEn} in stock.`, { productId: l.productId });
        book.post({ productId: l.productId, branchId: i.branchId, qty: -l.qty, reason: "supplier_return", refType: "supplier_return", refId: id, batchId: l.batchId ?? undefined });
      });
      const total = i.lines.reduce((s, l) => s + Math.round(l.qty * l.cost), 0);
      const number = await nextDocNumber(tx, who.tenantId, "supplier_return", book.now);
      const head = { id, number, supplierId, branchId: i.branchId, reason: i.reason };
      await tx.supplierReturn.create({ data: { ...head, tenantId: who.tenantId, total: BigInt(total), byId: who.userId, byName: who.name, at: book.now } });
      await tx.supplierReturnLine.createMany({ data: i.lines.map((l, pos) => ({ tenantId: who.tenantId, returnId: id, pos, productId: l.productId, qty: l.qty, cost: BigInt(l.cost), batchId: l.batchId })) });
      if (total) await postSupplier(tx, byWho(who), { supplierId, kind: "return", amount: total, number, refId: id, branchId: i.branchId, note: i.reason, at: book.now });
      await book.close();
      await auditAs(tx, who, "supplier.return", `supplier:${supplierId}`, { number, total, lines: i.lines.length });
      return { ret: { ...head, lines: i.lines, total, at: book.now.toISOString(), by: who.name }, supplier: await this.one(tx, supplierId) };
    }, { timeout: 30_000 });
  }

  private async one(tx: Tx, id: string): Promise<SupplierView> {
    const [s] = await findSuppliers(tx, { id });
    if (!s) throw new AppError("not_found", "Supplier not found.");
    return s;
  }

  private async done(tx: Tx, supplierId: string, id: string): Promise<SupplierEntryDone> {
    return { entry: (await this.withBalance(tx, supplierId, await findEntries(tx, { id }, 1)))[0], supplier: await this.one(tx, supplierId) };
  }

  private async withBalance(tx: Tx, supplierId: string, page: Entry[]): Promise<SupplierEntryView[]> {
    if (!page.length) return [];
    const [{ upto }] = await tx.$queryRaw<{ upto: bigint }[]>`
      select coalesce(sum(case when kind in ('opening', 'bill') then amount else -amount end), 0)::bigint as upto from supplier_entries where supplier_id = ${supplierId}::uuid and (at, id) <= (${page[0].at}::timestamptz, ${page[0].id}::uuid)`;
    let balance = Number(upto);
    return page.map((e) => {
      const v = entryView(e, balance);
      balance -= e.kind === "bill" || e.kind === "opening" ? v.amount : -v.amount;
      return v;
    });
  }
}

import { Inject, Injectable } from "@nestjs/common";
import type { CountInput, CountLinesInput, CountView } from "@devengine/contracts/stock";
import { countVariance, round3 } from "@devengine/core/stock";
import { AppError } from "../../common/errors/app-error.js";
import { isUuid, newId } from "../../common/ids.js";
import { nextDocNumber } from "../../db/doc-number.js";
import { TenantDb, type Tx } from "../../db/tenant-db.js";
import { assertBranches, auditAs, inScope, type Who } from "../tenancy/who.js";
import { StockBook } from "./stock-book.js";

const LINES = { lines: { orderBy: { pos: "asc" as const } } };
type Row = NonNullable<Awaited<ReturnType<typeof find>>>;
const find = (tx: Tx, id: string) => tx.stockCount.findFirst({ where: { id }, include: LINES });

const view = (c: Row): CountView => ({
  id: c.id, number: c.number, branchId: c.branchId, scope: { kind: c.scopeKind as "all", value: c.scopeValue ?? undefined, label: c.scopeLabel }, status: c.status as CountView["status"],
  lines: c.lines.map((l) => ({ productId: l.productId, expected: Number(l.expected), counted: l.counted === null ? null : Number(l.counted) })),
  createdAt: c.createdAt.toISOString(), submittedAt: c.submittedAt?.toISOString() ?? null, approvedAt: c.approvedAt?.toISOString() ?? null, by: c.byName,
});

/** Stock counts: freeze what should be there, enter what is, approve the difference. */
@Injectable()
export class CountsService {
  constructor(@Inject(TenantDb) private readonly db: TenantDb) {}

  list(who: Who): Promise<CountView[]> {
    return this.db.run(async (tx) => (await tx.stockCount.findMany({ where: inScope(who), include: LINES, orderBy: { id: "desc" }, take: 200 })).map(view));
  }

  start(who: Who, input: CountInput): Promise<CountView> {
    const { kind, value } = input.scope;
    if (kind === "category" && !isUuid(value)) throw new AppError("validation_failed", "Pick a category.", [{ path: "scope.value", message: "required" }]);
    return this.db.run(async (tx) => {
      await assertBranches(tx, who, [input.branchId]);
      const scope = kind === "category" ? { OR: [{ categoryId: value }, { parent: { categoryId: value } }] } : kind === "shelf" ? { shelf: value ?? null } : {};
      const products = await tx.product.findMany({
        where: { archivedAt: null, trackStock: true, kind: "standard", tracking: { not: "serial" }, ...scope },
        select: { id: true }, orderBy: [{ nameEn: "asc" }, { id: "asc" }],
      });
      if (!products.length) throw new AppError("validation_failed", "No products in that scope.");
      const levels = new Map((await tx.stockLevel.findMany({ where: { branchId: input.branchId } })).map((l) => [l.productId, l.onHand]));
      const id = newId();
      const number = await nextDocNumber(tx, who.tenantId, "count");
      await tx.stockCount.create({
        data: { id, tenantId: who.tenantId, number, branchId: input.branchId, scopeKind: kind, scopeValue: value ?? null, scopeLabel: input.scope.label, byId: who.userId, byName: who.name },
      });
      await tx.stockCountLine.createMany({ data: products.map((p, pos) => ({ tenantId: who.tenantId, countId: id, productId: p.id, pos, expected: levels.get(p.id) ?? 0 })) });
      return view((await find(tx, id))!);
    });
  }

  enter(who: Who, id: string, input: CountLinesInput): Promise<CountView> {
    return this.db.run(async (tx) => {
      const c = await this.lock(tx, who, id);
      if (c.status !== "counting") throw new AppError("version_conflict", "This count was already submitted.");
      for (const l of input.lines) {
        const { count } = await tx.stockCountLine.updateMany({ where: { countId: id, productId: l.productId }, data: { counted: l.counted } });
        if (!count) throw new AppError("not_found", "That product isn't in this count.");
      }
      return view((await find(tx, id))!);
    });
  }

  submit(who: Who, id: string): Promise<CountView> {
    return this.db.run(async (tx) => {
      const c = await this.lock(tx, who, id);
      if (c.status !== "counting") throw new AppError("version_conflict", "This count was already submitted.");
      if (!c.lines.some((l) => l.counted !== null)) throw new AppError("validation_failed", "Count at least one product.");
      await tx.stockCount.update({ where: { id }, data: { status: "submitted", submittedAt: new Date() } });
      return view((await find(tx, id))!);
    });
  }

  cancel(who: Who, id: string): Promise<CountView> {
    return this.db.run(async (tx) => {
      const c = await this.lock(tx, who, id);
      if (c.status !== "counting" && c.status !== "submitted") throw new AppError("version_conflict", "This count is already finished.");
      await tx.stockCount.update({ where: { id }, data: { status: "cancelled" } });
      return view((await find(tx, id))!);
    });
  }

  /** Posts one movement per difference. Sales made while counting stay: the difference is added, not the total. */
  approve(who: Who, id: string): Promise<CountView> {
    return this.db.run(async (tx) => {
      const c = await this.lock(tx, who, id);
      if (c.status !== "submitted") throw new AppError("version_conflict", "Submit the count first.");
      const diffs = countVariance(view(c));
      const now = new Date();
      if (diffs.length) {
        const book = await StockBook.open(tx, who, diffs.map((d) => d.productId), [c.branchId]);
        for (const d of diffs) {
          const p = book.product(d.productId);
          const base = { productId: p.id, branchId: c.branchId, reason: "count" as const, refType: "count" as const, refId: c.id };
          if (p.tracking !== "batch") {
            book.post({ ...base, qty: d.diff });
            continue;
          }
          const batches = book.batchesAt(p.id, c.branchId);
          const stocked = batches.filter((b) => b.qty > 0);
          if (d.diff > 0) {
            const target = stocked.at(-1) ?? batches.at(-1);
            if (!target) throw new AppError("validation_failed", `${p.nameEn} has no batch to count into.`);
            book.post({ ...base, qty: d.diff, batchId: target.id });
          } else {
            let left = -d.diff;
            for (const b of stocked) {
              if (left <= 0) break;
              const take = Math.min(b.qty, left);
              book.post({ ...base, qty: -take, batchId: b.id });
              left = round3(left - take);
            }
            if (left > 0) throw new AppError("out_of_stock", `${p.nameEn} was sold or moved since the count. Count it again.`, { productId: p.id });
          }
        }
        await book.close();
      }
      await tx.stockCount.update({ where: { id }, data: { status: "approved", approvedAt: now, approvedBy: who.name } });
      await auditAs(tx, who, "stock.count_approve", `count:${id}`, { number: c.number, differences: diffs.length });
      return view((await find(tx, id))!);
    });
  }

  private async lock(tx: Tx, who: Who, id: string): Promise<Row> {
    await tx.$queryRaw`select id from stock_counts where id = ${id}::uuid for update`;
    const c = await find(tx, id);
    if (!c || (who.branchIds && !who.branchIds.includes(c.branchId))) throw new AppError("not_found", "Count not found.");
    return c;
  }
}

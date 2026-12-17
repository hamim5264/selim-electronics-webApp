import { Inject, Injectable } from "@nestjs/common";
import type { TransferInput, TransferReceiveInput, TransferView } from "@devengine/contracts/stock";
import { round3 } from "@devengine/core/stock";
import { AppError } from "../../common/errors/app-error.js";
import { newId } from "../../common/ids.js";
import { nextDocNumber } from "../../db/doc-number.js";
import { TenantDb, type Tx } from "../../db/tenant-db.js";
import { assertBranches, auditAs, type Who } from "../tenancy/who.js";
import { StockBook } from "./stock-book.js";

const LINES = { lines: { orderBy: { pos: "asc" as const } } };
type Row = NonNullable<Awaited<ReturnType<typeof find>>>;
const find = (tx: Tx, id: string) => tx.transfer.findFirst({ where: { id }, include: LINES });

const view = (t: Row): TransferView => ({
  id: t.id, number: t.number, fromBranchId: t.fromBranchId, toBranchId: t.toBranchId, status: t.status as TransferView["status"],
  lines: t.lines.map((l) => ({ productId: l.productId, qty: Number(l.qty), receivedQty: l.receivedQty === null ? undefined : Number(l.receivedQty), serialIds: l.serialIds.length ? l.serialIds : undefined, batchId: l.batchId })),
  note: t.note ?? undefined, lossReason: t.lossReason ?? undefined, createdAt: t.createdAt.toISOString(), sentAt: t.sentAt?.toISOString() ?? null, receivedAt: t.receivedAt?.toISOString() ?? null, by: t.byName,
});

/** Stock moving between two branches: draft → sent (leaves the source) → received (arrives). */
@Injectable()
export class TransfersService {
  constructor(@Inject(TenantDb) private readonly db: TenantDb) {}

  list(who: Who): Promise<TransferView[]> {
    const scope = who.branchIds ? { OR: [{ fromBranchId: { in: who.branchIds } }, { toBranchId: { in: who.branchIds } }] } : {};
    return this.db.run(async (tx) => (await tx.transfer.findMany({ where: scope, include: LINES, orderBy: { id: "desc" }, take: 500 })).map(view));
  }

  save(who: Who, input: TransferInput, id?: string): Promise<TransferView> {
    if (input.fromBranchId === input.toBranchId) throw new AppError("validation_failed", "Pick two different branches.");
    return this.db.run(async (tx) => {
      // The sender works at the source; the destination can be any branch of the shop.
      await assertBranches(tx, who, [input.fromBranchId]);
      await assertBranches(tx, who, [input.toBranchId], { anyScope: true });
      const lines = input.lines.filter((l) => l.qty > 0);
      const products = await tx.product.count({ where: { id: { in: lines.map((l) => l.productId) } } });
      if (products !== new Set(lines.map((l) => l.productId)).size) throw new AppError("not_found", "Product not found.");
      const head = { fromBranchId: input.fromBranchId, toBranchId: input.toBranchId, note: input.note ?? null };
      let transferId = id;
      if (transferId) {
        const t = await this.lock(tx, who, transferId);
        if (t.status !== "draft") throw new AppError("version_conflict", "Only a draft can be edited.");
        await tx.transfer.update({ where: { id: transferId }, data: head });
        await tx.transferLine.deleteMany({ where: { transferId } });
      } else {
        transferId = newId();
        const number = await nextDocNumber(tx, who.tenantId, "transfer");
        await tx.transfer.create({ data: { id: transferId, tenantId: who.tenantId, number, ...head, byId: who.userId, byName: who.name } });
      }
      const tid = transferId;
      await tx.transferLine.createMany({ data: lines.map((l, pos) => ({ tenantId: who.tenantId, transferId: tid, pos, productId: l.productId, qty: l.qty, serialIds: l.serialIds ?? [] })) });
      return view((await find(tx, tid))!);
    });
  }

  send(who: Who, id: string): Promise<TransferView> {
    return this.db.run(async (tx) => {
      const t = await this.lock(tx, who, id);
      if (t.status !== "draft") throw new AppError("version_conflict", "This transfer was already sent.");
      await assertBranches(tx, who, [t.fromBranchId]);
      if (!t.lines.length) throw new AppError("validation_failed", "Add at least one product.");
      const book = await StockBook.open(tx, who, t.lines.map((l) => l.productId), [t.fromBranchId]);
      const sent: { productId: string; qty: number; serialIds: string[]; batchId: string | null; unitCost: bigint }[] = [];
      for (const l of t.lines) {
        const p = book.product(l.productId);
        const qty = Number(l.qty);
        const unitCost = book.avgCost(p.id, t.fromBranchId);
        // What online orders wait for stays here.
        if (qty > book.free(p.id, t.fromBranchId) && book.free(p.id, t.fromBranchId) < book.onHand(p.id, t.fromBranchId)) {
          throw new AppError("out_of_stock", `Only ${Math.max(0, book.free(p.id, t.fromBranchId))} ${p.nameEn} free: online orders hold the rest.`, { productId: p.id, onHand: Math.max(0, book.free(p.id, t.fromBranchId)) });
        }
        const base = { productId: p.id, branchId: t.fromBranchId, qty: -qty, unitCost, reason: "transfer_out" as const, refType: "transfer_out" as const, refId: t.id };
        const line = { productId: p.id, qty, serialIds: l.serialIds, batchId: null, unitCost: BigInt(unitCost) };
        if (p.tracking === "serial") {
          if (l.serialIds.length !== qty) throw new AppError("validation_failed", `Pick ${qty} serial number(s) of ${p.nameEn}.`);
          await book.setSerials(p.id, l.serialIds, { status: "in_stock", branchId: t.fromBranchId }, { status: "in_transfer" });
          book.post({ ...base, serialIds: l.serialIds });
          sent.push(line);
        } else if (p.tracking === "batch") {
          const { allocations, shortfall } = book.fefo(p.id, t.fromBranchId, qty);
          if (shortfall > 0) throw new AppError("out_of_stock", `Only ${round3(qty - shortfall)} ${p.nameEn} in unexpired batches.`, { productId: p.id });
          for (const a of allocations) {
            book.post({ ...base, qty: -a.qty, batchId: a.batchId });
            sent.push({ ...line, qty: a.qty, batchId: a.batchId });
          }
        } else {
          book.post(base);
          sent.push(line);
        }
      }
      await book.close();
      await tx.transferLine.deleteMany({ where: { transferId: id } });
      await tx.transferLine.createMany({ data: sent.map((l, pos) => ({ tenantId: who.tenantId, transferId: id, pos, ...l })) });
      await tx.transfer.update({ where: { id }, data: { status: "sent", sentAt: book.now } });
      await auditAs(tx, who, "stock.transfer_send", `transfer:${id}`, { number: t.number });
      return view((await find(tx, id))!);
    });
  }

  /** Receive all or part. What didn't arrive stays off the books, with a reason on the transfer. */
  receive(who: Who, id: string, input: TransferReceiveInput): Promise<TransferView> {
    return this.db.run(async (tx) => {
      const t = await this.lock(tx, who, id);
      if (t.status !== "sent") throw new AppError("version_conflict", "Only a sent transfer can be received.");
      await assertBranches(tx, who, [t.toBranchId]);
      // Both branches: a batch is looked up at the source and created at the destination.
      const book = await StockBook.open(tx, who, t.lines.map((l) => l.productId), [t.fromBranchId, t.toBranchId]);
      let short = false;
      for (const l of t.lines) {
        const p = book.product(l.productId);
        const sent = Number(l.qty);
        const r = input.lines.find((x) => x.index === l.pos);
        let qty = Math.min(sent, r?.qty ?? sent);
        const base = { productId: p.id, branchId: t.toBranchId, unitCost: Number(l.unitCost ?? p.cost), reason: "transfer_in" as const, refType: "transfer_in" as const, refId: t.id };
        if (p.tracking === "serial") {
          const got = r?.serialIds ?? l.serialIds.slice(0, qty);
          if (got.some((s) => !l.serialIds.includes(s)) || new Set(got).size !== got.length) throw new AppError("validation_failed", `A serial of ${p.nameEn} isn't on this transfer.`);
          await book.setSerials(p.id, got, { status: "in_transfer" }, { status: "in_stock", branchId: t.toBranchId });
          await book.setSerials(p.id, l.serialIds.filter((s) => !got.includes(s)), { status: "in_transfer" }, { status: "defective" });
          qty = got.length;
          if (qty) book.post({ ...base, qty, serialIds: got });
        } else if (qty > 0) {
          let batchId: string | undefined;
          if (l.batchId) {
            const src = book.batch(l.batchId)!;
            batchId = await book.ensureBatch({
              productId: p.id, branchId: t.toBranchId, batchNo: src.batchNo, expiryDate: src.expiryDate.toISOString().slice(0, 10), mfgDate: src.mfgDate?.toISOString().slice(0, 10),
            });
          }
          book.post({ ...base, qty, batchId });
        }
        if (qty < sent) short = true;
        await tx.transferLine.updateMany({ where: { transferId: id, pos: l.pos }, data: { receivedQty: qty } });
      }
      if (short && !input.lossReason) throw new AppError("validation_failed", "Say why some stock didn't arrive.", [{ path: "lossReason", message: "required" }]);
      await book.close();
      await tx.transfer.update({ where: { id }, data: { status: short ? "partially_received" : "received", receivedAt: book.now, lossReason: short ? input.lossReason : null } });
      await auditAs(tx, who, "stock.transfer_receive", `transfer:${id}`, { number: t.number, short });
      return view((await find(tx, id))!);
    });
  }

  cancel(who: Who, id: string): Promise<TransferView> {
    return this.db.run(async (tx) => {
      const t = await this.lock(tx, who, id);
      if (t.status !== "draft") throw new AppError("version_conflict", "Only a draft can be cancelled.");
      await assertBranches(tx, who, [t.fromBranchId]);
      await tx.transfer.update({ where: { id }, data: { status: "cancelled" } });
      return view((await find(tx, id))!);
    });
  }

  /** Reads the transfer with its row locked, so two people can't send or receive it at once. */
  private async lock(tx: Tx, who: Who, id: string): Promise<Row> {
    await tx.$queryRaw`select id from transfers where id = ${id}::uuid for update`;
    const t = await find(tx, id);
    if (!t || (who.branchIds && !who.branchIds.includes(t.fromBranchId) && !who.branchIds.includes(t.toBranchId))) throw new AppError("not_found", "Transfer not found.");
    return t;
  }
}

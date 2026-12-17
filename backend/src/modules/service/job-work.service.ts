import { Inject, Injectable } from "@nestjs/common";
import type { ProductInput } from "@devengine/contracts/catalogue";
import type { SaleLineInput } from "@devengine/contracts/sales";
import type { JobBill, JobDeliverInput, JobDetail, JobPartInput, JobResultInput } from "@devengine/contracts/service";
import { roundingStep, type ShopSettingsView } from "@devengine/contracts/shop-settings";
import { priceItems, type CartItem } from "@devengine/core/promotions";
import { AppError } from "../../common/errors/app-error.js";
import { newId } from "../../common/ids.js";
import { TenantDb, type Tx } from "../../db/tenant-db.js";
import { ProductsService } from "../catalogue/products.service.js";
import { findGroups } from "../customers/customers.service.js";
import { promoContext } from "../promotions/offers.js";
import { loadGoods, nameOf, need, promoItem } from "../sales/goods.js";
import { SalesService } from "../sales/sales.service.js";
import { readSettings } from "../shop-settings/shop-settings.service.js";
import { StockBook } from "../stock/stock-book.js";
import { auditAs, inScope, type Who } from "../tenancy/who.js";
import { creditOf, jobDetail, lockOpenJob, log } from "./job-view.js";

const TX = { maxWait: 15_000, timeout: 30_000 };
/** The line a repair is billed on: an ordinary service product, so its VAT rate is set where every product's is. */
const SERVICE_SKU = "SERVICE-CHARGE";
const NO_DISCOUNT = { kind: "fixed" as const, value: 0 };
type Job = Awaited<ReturnType<typeof lockOpenJob>>;
type Part = Awaited<ReturnType<Tx["serviceJobPart"]["findMany"]>>[number];
type Batch = { batchId: string; qty: number };

/** What is done on a job: parts out of stock, the result of a claim, the bill and the hand-over. */
@Injectable()
export class JobWork {
  constructor(@Inject(TenantDb) private readonly db: TenantDb, @Inject(SalesService) private readonly sales: SalesService, @Inject(ProductsService) private readonly products: ProductsService) {}

  // ── parts ─────────────────────────────────────────────────────────────────────────────
  /** The part leaves stock now, so nobody else can sell it. What the customer pays for goes through the bill later. */
  addPart(who: Who, id: string, i: JobPartInput): Promise<JobDetail> {
    return this.db.run(async (tx) => {
      const j = await lockOpenJob(tx, who, id);
      const p = need(await loadGoods(tx, [i.productId]), i.productId);
      if (p.archivedAt) throw new AppError("validation_failed", `${p.nameEn} is no longer sold.`, [{ path: "productId", message: "wrong" }]);
      const book = await StockBook.open(tx, who, [p.id], [j.branchId]);
      const here = { productId: p.id, branchId: j.branchId }, base = { ...here, reason: "service" as const, refType: "service" as const, refId: id };
      book.product(p.id);
      const free = book.sellable(p.id, j.branchId);
      if (free < i.qty) throw new AppError("out_of_stock", free > 0 ? `Only ${free} ${p.nameEn} in stock.` : `${p.nameEn} is out of stock.`, { productId: p.id, onHand: Math.max(0, free) });
      const cost = book.avgCost(p.id, j.branchId);
      let serialNos: string[] = [], batches: Batch[] | undefined;
      if (p.tracking === "serial") {
        if (new Set(i.serialIds).size !== i.qty || i.serialIds.length !== i.qty) throw new AppError("validation_failed", `Pick ${i.qty} serial number${i.qty === 1 ? "" : "s"} for ${p.nameEn}.`, [{ path: "serialIds", message: "wrong" }]);
        await book.setSerials(p.id, i.serialIds, { status: "in_stock", branchId: j.branchId }, { status: "in_service" });
        serialNos = (await tx.serial.findMany({ where: { id: { in: i.serialIds } }, select: { serial: true } })).map((s) => s.serial);
        book.post({ ...base, qty: -i.qty, serialIds: i.serialIds });
      } else if (p.tracking === "batch") {
        batches = book.fefo(p.id, j.branchId, i.qty).allocations.map(({ batchId, qty }) => ({ batchId, qty }));
        for (const b of batches) book.post({ ...base, qty: -b.qty, batchId: b.batchId });
      } else book.post({ ...base, qty: -i.qty });
      await book.close();
      const name = nameOf(p);
      await tx.serviceJobPart.create({
        data: { id: newId(), tenantId: who.tenantId, jobId: id, productId: p.id, name, qty: i.qty, price: BigInt(i.free ? 0 : i.price), cost: BigInt(cost), free: i.free, serialIds: p.tracking === "serial" ? i.serialIds : [], serialNos, batches, byName: who.name, at: book.now },
      });
      await log(tx, who, id, "part_added", { note: `${i.qty} × ${name}` });
      await auditAs(tx, who, "service.part_add", `job:${id}`, { number: j.number, productId: p.id, qty: i.qty, free: i.free });
      return jobDetail(tx, who, id);
    }, TX);
  }

  removePart(who: Who, id: string, partId: string): Promise<JobDetail> {
    return this.db.run(async (tx) => {
      const j = await lockOpenJob(tx, who, id);
      const part = await tx.serviceJobPart.findFirst({ where: { id: partId, jobId: id, removedAt: null } });
      if (!part) throw new AppError("not_found", "This part was already taken off.");
      const book = await StockBook.open(tx, who, [part.productId], [j.branchId]);
      await this.putBack(book, j, [part]);
      await book.close();
      await tx.serviceJobPart.update({ where: { id: partId }, data: { removedAt: book.now } });
      await log(tx, who, id, "part_removed", { note: `${Number(part.qty)} × ${part.name}` });
      await auditAs(tx, who, "service.part_remove", `job:${id}`, { number: j.number, productId: part.productId, qty: Number(part.qty) });
      return jobDetail(tx, who, id);
    }, TX);
  }

  /** Back on the shelf at the cost they left with, into the batches and serials they came from. */
  private async putBack(book: StockBook, j: Job, parts: Part[]): Promise<void> {
    for (const p of parts) {
      const base = { productId: p.productId, branchId: j.branchId, reason: "service" as const, refType: "service" as const, refId: j.id, unitCost: Number(p.cost) };
      const batches = p.batches as Batch[] | null;
      if (batches) for (const b of batches) book.post({ ...base, qty: b.qty, batchId: b.batchId });
      else book.post({ ...base, qty: Number(p.qty), serialIds: p.serialIds });
      await book.setSerials(p.productId, p.serialIds, { status: "in_service" }, { status: "in_stock" });
    }
  }

  // ── the result of a claim ─────────────────────────────────────────────────────────────
  result(who: Who, id: string, i: JobResultInput): Promise<JobDetail> {
    return this.db.run(async (tx) => {
      const j = await lockOpenJob(tx, who, id);
      if (j.kind !== "claim") throw new AppError("validation_failed", "Only a warranty claim has a result.");
      if (j.newSerialId) throw new AppError("version_conflict", "The customer already got a new piece for this claim.");
      let newSerialId: string | null = null;
      if (i.result === "replaced") newSerialId = await this.replace(tx, who, j, i);
      else if (i.result === "money_back" && !(j.saleId && (await tx.saleReturn.count({ where: { saleId: j.saleId } })))) {
        // The money goes back through the sale's own return, where the drawer, the khata and VAT are put right.
        throw new AppError("validation_failed", "Give the money back with a return on the sale first. Then choose this.", { reason: "return_first", saleId: j.saleId });
      }
      await tx.serviceJob.update({ where: { id }, data: { result: i.result, resultNote: i.note ?? null, newSerialId, ...(j.status === "ready" || j.status === "not_repairable" ? {} : { status: "ready" }), version: { increment: 1 } } });
      await log(tx, who, id, "result", { from: j.status, to: "ready", note: [i.result, i.note].filter(Boolean).join(": ") });
      await auditAs(tx, who, "service.result", `job:${id}`, { number: j.number, result: i.result, newSerial: newSerialId });
      return jobDetail(tx, who, id);
    }, TX);
  }

  /**
   * The customer gets another piece. The old one is ours again but broken ("defective", for the supplier); the new one is
   * sold on the old invoice with the warranty that was left, so a later return or claim finds it.
   */
  private async replace(tx: Tx, who: Who, j: Job, i: JobResultInput): Promise<string | null> {
    if (!j.serialId) {
      if (i.serialId || i.serialNo) throw new AppError("validation_failed", "This item has no serial number here. Add the new piece as a free part instead.", [{ path: "serialId", message: "wrong" }]);
      return null;
    }
    if (!i.serialId && !i.serialNo) throw new AppError("validation_failed", "Pick the new piece, or type the number of the one the supplier gave.", [{ path: "serialId", message: "wrong" }]);
    if (j.saleId) await tx.$queryRaw`select id from sales where id = ${j.saleId}::uuid for update`;
    const productId = j.productId!, until = j.warrantyUntil;
    const book = await StockBook.open(tx, who, [productId], [j.branchId]);
    const { count } = await tx.serial.updateMany({ where: { id: j.serialId, status: "sold" }, data: { status: "defective", saleId: null, warrantyUntil: null } });
    if (!count) throw new AppError("validation_failed", "This piece isn't the customer's any more: it was returned or replaced.", [{ path: "serialId", message: "wrong" }]);
    const own = await tx.serial.findFirst({ where: i.serialId ? { id: i.serialId } : { productId, serial: { equals: i.serialNo!.replace(/[\\%_]/g, "\\$&"), mode: "insensitive" } } });
    let id: string;
    if (i.serialId) {
      if (own?.productId !== productId) throw new AppError("validation_failed", "The new piece must be the same product. For another one, take this back with a return and sell the other.", [{ path: "serialId", message: "wrong" }]);
      id = own.id;
      await book.setSerials(productId, [id], { status: "in_stock", branchId: j.branchId }, { status: "sold", saleId: j.saleId, warrantyUntil: until });
      book.post({ productId, branchId: j.branchId, qty: -1, reason: "service", refType: "service", refId: j.id, serialIds: [id], note: "Replacement under warranty" });
      await book.close();
    } else {
      // Straight from the supplier to the customer: it was never on our shelf, so no stock moves.
      if (own) throw new AppError("already_exists", `Serial ${own.serial} is already in the shop's books. Pick it from stock.`, [{ path: "serialNo", message: "exists" }]);
      id = newId();
      await tx.serial.create({ data: { id, tenantId: who.tenantId, productId, branchId: j.branchId, serial: i.serialNo!, status: "sold", saleId: j.saleId, warrantyUntil: until } });
    }
    if (j.saleId) {
      const line = await tx.saleLine.findFirst({ where: { saleId: j.saleId, serialIds: { has: j.serialId } } });
      const serial = i.serialNo ?? own!.serial;
      if (line) await tx.saleLine.updateMany({ where: { saleId: j.saleId, pos: line.pos }, data: { serialIds: line.serialIds.map((s) => (s === j.serialId ? id : s)), serialNos: line.serialNos.map((s) => (s === j.serialNo ? serial : s)) } });
    }
    return id;
  }

  // ── the bill ──────────────────────────────────────────────────────────────────────────
  /** What the customer will pay, priced like the till does it: the shop's offers, VAT and rounding count. Changes nothing. */
  bill(who: Who, id: string): Promise<JobBill> {
    return this.db.run(async (tx) => {
      const j = await tx.serviceJob.findFirst({ where: { id, ...inScope(who) } });
      if (!j) throw new AppError("not_found", "Job not found.");
      const credit = await creditOf(tx, j.customerId), settings = await readSettings(tx, who.tenantId);
      const parts = await this.charged(tx, id), goods = await loadGoods(tx, parts.map((p) => p.productId));
      const items = partLines(parts).map((l) => ({ name: nameOf(need(goods, l.productId)), item: promoItem(need(goods, l.productId), l) }));
      if (j.serviceCharge) items.push(await this.serviceItem(tx, settings, Number(j.serviceCharge)));
      if (!items.length) return { lines: [], subtotal: 0, discount: 0, vat: 0, rounding: 0, total: 0, credit };
      const c = j.customerId ? await tx.customer.findFirst({ where: { id: j.customerId }, select: { groupId: true } }) : null;
      const group = c?.groupId && who.has("customers.groups") ? ((await findGroups(tx)).find((g) => g.id === c.groupId) ?? null) : null;
      const step = roundingStep(settings.language.value);
      const cart = priceItems(items.map((x) => x.item), NO_DISCOUNT, { rounding: step > 0, step: step === 5 ? 5 : 1 }, await promoContext(tx, who, { customerId: j.customerId, group, coupon: null, channel: "pos", now: new Date(), lock: false }));
      return {
        lines: items.map((x, n) => ({ name: x.name, qty: x.item.qty, unitPrice: x.item.unitPrice, total: cart.lines[n].total })), subtotal: cart.subtotal, discount: cart.discountTotal, vat: cart.vatTotal, rounding: cart.rounding, total: cart.total, credit,
      };
    });
  }

  private charged(tx: Tx, jobId: string): Promise<Part[]> {
    return tx.serviceJobPart.findMany({ where: { jobId, removedAt: null, free: false }, orderBy: { id: "asc" } });
  }
  private async serviceItem(tx: Tx, settings: ShopSettingsView, price: number): Promise<{ name: string; item: CartItem }> {
    const have = await tx.product.findFirst({ where: { sku: SERVICE_SKU, kind: "service", archivedAt: null }, select: { id: true } });
    if (have) {
      const p = need(await loadGoods(tx, [have.id]), have.id);
      return { name: p.nameEn, item: promoItem(p, { qty: 1, unitPrice: price, discount: NO_DISCOUNT }) };
    }
    const p = serviceProduct(settings, "");
    return { name: p.nameEn, item: { productId: "", parentId: null, categoryId: null, brandId: null, qty: 1, unitPrice: price, discount: NO_DISCOUNT, minPrice: undefined, vatRate: p.vatRate, sdRate: p.sdRate, priceIncludesVat: p.priceIncludesVat } };
  }
  /** Made the first time a shop bills a repair. One at a time, so two counters can't make two. */
  private async serviceProductId(tx: Tx, who: Who): Promise<string> {
    await tx.$queryRaw`select pg_advisory_xact_lock(hashtextextended(${`service-product:${who.tenantId}`}, 0))::text`;
    const have = await tx.product.findFirst({ where: { sku: SERVICE_SKU, archivedAt: null }, select: { id: true, kind: true } });
    if (have?.kind === "service") return have.id;
    if (have) throw new AppError("validation_failed", `The SKU ${SERVICE_SKU} is used by a product. Give that product another SKU: repairs are billed with it.`, { productId: have.id });
    const unit = (await tx.unit.findFirst({ where: { base: true }, orderBy: { id: "asc" } })) ?? (await tx.unit.findFirst({ orderBy: { id: "asc" } }));
    if (!unit) throw new AppError("validation_failed", "Add a unit under Products first.");
    return this.products.createIn(tx, who, serviceProduct(await readSettings(tx, who.tenantId), unit.id));
  }

  /**
   * Gives the device back. When something is charged it becomes an ordinary sale in the same transaction: the parts go
   * back on the shelf for a moment and are sold, so stock, cost, VAT, the drawer, the khata and every report see one
   * sale. An advance sits in the khata and pays its part as a khata payment.
   */
  deliver(who: Who, id: string, i: JobDeliverInput): Promise<JobDetail> {
    return this.db.run(async (tx) => {
      const j = await lockOpenJob(tx, who, id);
      if (j.kind === "claim" && !j.result && j.status !== "not_repairable") throw new AppError("validation_failed", "Write down the result of the claim first.", { reason: "result" });
      const parts = await this.charged(tx, id), lines: SaleLineInput[] = partLines(parts);
      if (j.serviceCharge) lines.push({ productId: await this.serviceProductId(tx, who), qty: 1, unitPrice: Number(j.serviceCharge), discount: NO_DISCOUNT, priceOverride: true });
      if (lines.length) {
        if (!who.can("pos.create")) throw new AppError("forbidden", "Your role can't take the money. Ask somebody who sells.", { permission: "pos.create" });
        if (!i.registerId) throw new AppError("validation_failed", "Pick the register the bill goes through.", [{ path: "registerId", message: "wrong" }]);
        await this.sales.within(tx, who, {
          id: i.saleId, branchId: j.branchId, registerId: i.registerId, sessionId: i.sessionId, customerId: j.customerId, lines, cartDiscount: NO_DISCOUNT, payments: i.payments, total: i.total, note: `${j.number}: ${j.device}`.slice(0, 300), approvalIds: i.approvalIds,
        }, (book) => this.putBack(book, j, parts));
      } else if (i.total || i.payments.some((p) => p.amount > 0)) throw new AppError("price_changed", "There is nothing to pay on this job any more. Check it and try again.", { total: 0 });
      const at = new Date();
      await tx.serviceJob.update({ where: { id }, data: { status: "delivered", closedAt: at, billSaleId: lines.length ? i.saleId : null, version: { increment: 1 } } });
      await log(tx, who, id, "delivered", { from: j.status, to: "delivered", note: i.note });
      await auditAs(tx, who, "service.deliver", `job:${id}`, { number: j.number, total: i.total, ...(lines.length ? { saleId: i.saleId } : {}) });
      return jobDetail(tx, who, id);
    }, TX);
  }

  /** The customer takes it back undone. Parts return to the shelf; an advance stays in their khata until it is given back there. */
  cancel(who: Who, id: string, reason: string): Promise<JobDetail> {
    return this.db.run(async (tx) => {
      const j = await lockOpenJob(tx, who, id);
      if (j.newSerialId) throw new AppError("validation_failed", "The customer already got a new piece: hand the job over instead.", { reason: "replaced" });
      const parts = await tx.serviceJobPart.findMany({ where: { jobId: id, removedAt: null }, orderBy: { id: "asc" } });
      if (parts.length) {
        const book = await StockBook.open(tx, who, parts.map((p) => p.productId), [j.branchId]);
        await this.putBack(book, j, parts);
        await book.close();
        await tx.serviceJobPart.updateMany({ where: { jobId: id, removedAt: null }, data: { removedAt: book.now } });
      }
      await tx.serviceJob.update({ where: { id }, data: { status: "cancelled", closedAt: new Date(), version: { increment: 1 } } });
      await log(tx, who, id, "cancelled", { from: j.status, to: "cancelled", note: reason });
      await auditAs(tx, who, "service.cancel", `job:${id}`, { number: j.number, parts: parts.length });
      return jobDetail(tx, who, id);
    }, TX);
  }
}

/** One line per part. The price was agreed on the job, so it is a typed price: the till's rules about discounts still apply. */
const partLines = (parts: Part[]): SaleLineInput[] =>
  parts.map((p) => ({ productId: p.productId, qty: Number(p.qty), unitPrice: Number(p.price), discount: NO_DISCOUNT, priceOverride: true, ...(p.serialIds.length ? { serialIds: p.serialIds } : {}) }));

const serviceProduct = (s: ShopSettingsView, unitId: string): ProductInput => {
  const vat = s.tax.value.vat;
  return {
    kind: "service", nameEn: "Service charge", nameBn: "সার্ভিস চার্জ", sku: SERVICE_SKU, barcode: undefined, categoryId: null, brandId: null, unitId, imageId: null, trackStock: false, tracking: "none", vatRate: vat.status === "vat" ? vat.defaultRate : 0, sdRate: 0,
    priceIncludesVat: vat.pricesIncludeVat, cost: 0, price: 0, shelf: undefined, online: { published: false, slug: "" }, opening: [], variants: [],
  };
};

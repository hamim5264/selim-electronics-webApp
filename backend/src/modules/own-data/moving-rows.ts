import { Inject, Injectable } from "@nestjs/common";
import { ProductInput } from "@devengine/contracts/catalogue";
import type { CustomerRow, MovingKind, MovingRow, Problem, ProductRow, StockRow, SupplierRow } from "@devengine/core/moving";
import { round3, searchText, slugify } from "@devengine/core/stock";
import { AppError } from "../../common/errors/app-error.js";
import { newId } from "../../common/ids.js";
import type { Tx } from "../../db/tenant-db.js";
import { ImportService, norm } from "../catalogue/import.service.js";
import { ProductsService, type ProductPatch } from "../catalogue/products.service.js";
import { byWho, lockBalance, lockPayable, postKhata, postSupplier } from "../money/ledgers.js";
import { StockBook } from "../stock/stock-book.js";
import { auditAs, type Who } from "../tenancy/who.js";
import type { Options, Plan } from "./moving-plan.js";

/** What a row changed, kept to take it back. */
export type Undo = {
  created?: boolean; restored?: boolean;
  /** the khata or supplier entry it wrote */ entry?: string;
  /** fields it filled in, as they are after it */ filled?: Record<string, string | number | null>;
  address?: string;
  patch?: { before: ProductPatch; version: number };
  stock?: { branchId: string; qty: number; unitCost: number; avgBefore: number };
};
export type Done = { state: "created" | "updated" | "skipped"; entityId: string; undo: Undo; problem: Problem | null };
/** Why a row can't be taken back. */
export class Kept extends Error {
  constructor(readonly code: "used_since" | "changed_since") { super(code); }
}

/** Writes one row of an import, and takes it back: each in the caller's transaction, through the same ledgers as everything else. */
@Injectable()
export class MovingRows {
  constructor(@Inject(ProductsService) private readonly products: ProductsService, @Inject(ImportService) private readonly imports: ImportService) {}

  apply(tx: Tx, who: Who, kind: MovingKind, importId: string, o: Options, row: MovingRow[MovingKind] & { vatIn?: boolean }, p: Plan): Promise<Done> {
    if (kind === "customers") return this.customer(tx, who, row as CustomerRow, p);
    if (kind === "suppliers") return this.supplier(tx, who, row as SupplierRow, p);
    if (kind === "stock") return this.stockRow(tx, who, importId, o, row as StockRow, p.id!);
    return this.product(tx, who, importId, o, row as ProductRow & { vatIn?: boolean }, p);
  }

  private async customer(tx: Tx, who: Who, r: CustomerRow, p: Plan): Promise<Done> {
    const undo: Undo = {}, id = p.id ?? newId(), text = { email: r.email ?? null, notes: r.notes ?? null, creditLimit: r.creditLimit ?? null };
    const data = { email: text.email, notes: text.notes, creditLimit: r.creditLimit === undefined ? null : BigInt(r.creditLimit) };
    if (p.will === "create" && !p.id) {
      await tx.customer.create({ data: { id, tenantId: who.tenantId, nameEn: r.name, phone: r.phone, ...data, searchText: searchText(r.name, undefined, r.phone) } });
      undo.created = true;
    } else if (p.will === "create") {
      await tx.customer.update({ where: { id }, data: { archivedAt: null } });
      undo.restored = true;
    } else {
      // Somebody who is here already: only what is empty is filled in.
      const c = await tx.customer.findFirstOrThrow({ where: { id } }), filled: NonNullable<Undo["filled"]> = {};
      for (const k of ["email", "notes", "creditLimit"] as const) if (text[k] !== null && (c[k] === null || c[k] === "")) filled[k] = text[k];
      if (Object.keys(filled).length) { await tx.customer.update({ where: { id }, data: Object.fromEntries(Object.keys(filled).map((k) => [k, data[k as keyof typeof data]])) }); undo.filled = filled; }
    }
    if (r.address && !(await tx.customerAddress.count({ where: { customerId: id } }))) {
      undo.address = newId();
      await tx.customerAddress.create({ data: { id: undo.address, tenantId: who.tenantId, customerId: id, label: "Home", line: r.address } });
    }
    let problem = p.problem;
    if (r.due) {
      await lockBalance(tx, who.tenantId, id);
      // Asked again now that the balance is locked: a sale on credit may have come in between.
      if (await tx.khataEntry.count({ where: { customerId: id, reversal: null, reverses: null } })) problem = { code: "has_khata" };
      else undo.entry = await postKhata(tx, byWho(who), { customerId: id, kind: r.due > 0 ? "gave" : "got", amount: Math.abs(r.due), refType: "opening", at: new Date() });
    }
    if (p.will === "update" && !undo.entry && !undo.filled && !undo.address) return { state: "skipped", entityId: id, undo: {}, problem: problem ?? { code: "same" } };
    await auditAs(tx, who, p.will === "update" ? "customer.update" : undo.restored ? "customer.restore" : "customer.create", `customer:${id}`);
    return { state: p.will === "update" ? "updated" : "created", entityId: id, undo, problem };
  }

  private async supplier(tx: Tx, who: Who, r: SupplierRow, p: Plan): Promise<Done> {
    const undo: Undo = {}, id = p.id ?? newId(), data = { contact: r.contact ?? null, address: r.address ?? null, bin: r.bin ?? null };
    if (!p.id) {
      await tx.supplier.create({ data: { id, tenantId: who.tenantId, name: r.name, phone: r.phone, ...data } });
      undo.created = true;
    } else {
      const s = await tx.supplier.findFirstOrThrow({ where: { id } }), filled: NonNullable<Undo["filled"]> = {};
      for (const k of ["contact", "address", "bin"] as const) if (data[k] && !s[k]) filled[k] = data[k];
      if (Object.keys(filled).length) { await tx.supplier.update({ where: { id }, data: filled }); undo.filled = filled; }
    }
    let problem = p.problem;
    if (r.payable) {
      await lockPayable(tx, who.tenantId, id);
      if (await tx.supplierEntry.count({ where: { supplierId: id, reversal: null, reverses: null } })) problem = { code: "has_ledger" };
      else {
        undo.entry = await postSupplier(tx, byWho(who), { supplierId: id, kind: "opening", amount: r.payable, at: new Date() });
        await auditAs(tx, who, "supplier.opening", `supplier:${id}`, { amount: r.payable });
      }
    }
    if (p.id && !undo.entry && !undo.filled) return { state: "skipped", entityId: id, undo: {}, problem: problem ?? { code: "same" } };
    return { state: p.id ? "updated" : "created", entityId: id, undo, problem };
  }

  private async product(tx: Tx, who: Who, importId: string, o: Options, r: ProductRow & { vatIn?: boolean }, p: Plan): Promise<Done> {
    const categoryId = r.category ? await this.imports.category(tx, who, r.category) : undefined, brandId = r.brand ? await this.imports.brand(tx, who, r.brand) : undefined;
    if (p.id) {
      const undo: Undo = {}, child = !!(await tx.product.count({ where: { id: p.id, parentId: { not: null } } }));
      // A size or colour takes its name and group from the product it belongs to.
      const done = await this.products.patchIn(tx, who, p.id, { ...(child ? {} : { nameEn: r.name, nameBn: r.nameBn, categoryId, brandId }), barcode: r.barcode, price: r.price, cost: r.cost, mrp: r.mrp, vatRate: r.vatRate, reorderLevel: r.reorderLevel });
      if (done) undo.patch = { before: done.before, version: done.version };
      if (r.qty !== undefined) undo.stock = await this.stock(tx, who, importId, o, p.id, r.qty, r.cost);
      return done || undo.stock ? { state: "updated", entityId: p.id, undo, problem: null } : { state: "skipped", entityId: p.id, undo: {}, problem: { code: "same" } };
    }
    const units = await tx.unit.findMany({ orderBy: [{ base: "desc" }, { createdAt: "asc" }] }), unit = r.unit ? units.find((u) => norm(u.name) === norm(r.unit!) || norm(u.nameBn) === norm(r.unit!)) : units[0];
    // The same schema as the product form: an import can't put in what the form wouldn't accept.
    const id = await this.products.createIn(tx, who, ProductInput.parse({
      kind: "standard", nameEn: r.name, nameBn: r.nameBn, sku: r.sku ?? (await this.freeSku(tx, r.barcode ?? slugify(r.name!).toUpperCase())), barcode: r.barcode, unitId: unit?.id, categoryId: categoryId ?? null, brandId: brandId ?? null,
      trackStock: true, tracking: "none", vatRate: r.vatRate ?? 0, sdRate: 0, priceIncludesVat: r.vatIn ?? true, price: r.price, cost: r.cost ?? 0, mrp: r.mrp, reorderLevel: r.reorderLevel, online: { published: false, slug: slugify(r.name!).slice(0, 100) }, opening: [],
    }));
    return { state: "created", entityId: id, undo: { created: true, stock: r.qty ? await this.stock(tx, who, importId, o, id, r.qty, r.cost) : undefined }, problem: null };
  }
  private async freeSku(tx: Tx, from: string): Promise<string> {
    const base = from.slice(0, 40) || "ITEM", taken = new Set((await tx.product.findMany({ where: { archivedAt: null, sku: { startsWith: base, mode: "insensitive" } }, select: { sku: true } })).map((p) => p.sku.toUpperCase()));
    if (!taken.has(base.toUpperCase())) return base;
    for (let n = 2; ; n++) if (!taken.has(`${base}-${n}`.toUpperCase())) return `${base}-${n}`;
  }

  private async stockRow(tx: Tx, who: Who, importId: string, o: Options, r: StockRow, id: string): Promise<Done> {
    const stock = await this.stock(tx, who, importId, o, id, r.qty, r.cost);
    return stock ? { state: "updated", entityId: id, undo: { stock }, problem: null } : { state: "skipped", entityId: id, undo: {}, problem: { code: "same" } };
  }
  /** Brings the shelf to the number in the list (or adds to it) with one movement. */
  private async stock(tx: Tx, who: Who, importId: string, o: Options, productId: string, qty: number, cost?: number): Promise<Undo["stock"]> {
    const branchId = o.branchId!, book = await StockBook.open(tx, who, [productId], [branchId]), p = book.product(productId), had = book.onHand(productId, branchId);
    const diff = round3(o.stockMode === "set" ? qty - had : qty), avgBefore = book.avgCost(productId, branchId);
    if (!diff) return undefined;
    if (p.tracking !== "none") throw new AppError("validation_failed", "This product has serial numbers or batches.");
    if (diff < 0 && round3(had + diff) < round3(had - book.free(productId, branchId))) throw new AppError("validation_failed", "Online orders have promised more than this.");
    const unitCost = diff > 0 && cost ? cost : avgBefore;
    book.post({ productId, branchId, qty: diff, unitCost, reason: diff > 0 ? "opening" : "correction", refType: "opening", refId: importId });
    await book.close();
    return { branchId, qty: diff, unitCost, avgBefore };
  }

  // ── taking it back ────────────────────────────────────────────────────────────────────
  async undo(tx: Tx, who: Who, kind: MovingKind, importId: string, at: Date, entityId: string, u: Undo): Promise<void> {
    if (!this.safe(await touched(tx, kind, importId, at, [{ id: entityId, undo: u }]))) throw new Kept("used_since");
    const reason = "Import taken back", now = new Date();
    if (kind === "customers") {
      if (u.entry) {
        await lockBalance(tx, who.tenantId, entityId);
        if (!this.safe(await touched(tx, kind, importId, at, [{ id: entityId, undo: u }]))) throw new Kept("used_since");
        const e = await tx.khataEntry.findFirstOrThrow({ where: { id: u.entry } });
        await postKhata(tx, byWho(who), { customerId: entityId, kind: e.kind === "gave" ? "got" : "gave", amount: Number(e.amount), refType: "opening", reverses: e.id, reason, at: now });
      }
      if (u.address) await tx.customerAddress.deleteMany({ where: { id: u.address } });
      if (u.filled) {
        const c = await tx.customer.findFirstOrThrow({ where: { id: entityId } }), same = Object.entries(u.filled).filter(([k, v]) => { const is = c[k as "email" | "notes" | "creditLimit"]; return (typeof is === "bigint" ? Number(is) : is) === v; });
        if (same.length) await tx.customer.update({ where: { id: entityId }, data: Object.fromEntries(same.map(([k]) => [k, null])) });
      }
      if (u.created || u.restored) {
        await tx.customer.update({ where: { id: entityId }, data: { archivedAt: now } });
        await auditAs(tx, who, "customer.archive", `customer:${entityId}`);
      }
      return;
    }
    if (kind === "suppliers") {
      if (u.entry) {
        await lockPayable(tx, who.tenantId, entityId);
        if (!this.safe(await touched(tx, kind, importId, at, [{ id: entityId, undo: u }]))) throw new Kept("used_since");
        const e = await tx.supplierEntry.findFirstOrThrow({ where: { id: u.entry } });
        await postSupplier(tx, byWho(who), { supplierId: entityId, kind: "payment", amount: Number(e.amount), reverses: e.id, reason, at: now });
      }
      if (u.filled) {
        const s = await tx.supplier.findFirstOrThrow({ where: { id: entityId } }), same = Object.entries(u.filled).filter(([k, v]) => s[k as "contact" | "address" | "bin"] === v);
        if (same.length) await tx.supplier.update({ where: { id: entityId }, data: Object.fromEntries(same.map(([k]) => [k, null])) });
      }
      if (u.created) await tx.supplier.update({ where: { id: entityId }, data: { archivedAt: now } });
      return;
    }
    if (u.stock) {
      const s = u.stock, book = await StockBook.open(tx, who, [entityId], [s.branchId]);
      if (!this.safe(await touched(tx, kind, importId, at, [{ id: entityId, undo: u }])) || (s.qty > 0 && book.free(entityId, s.branchId) < s.qty)) throw new Kept("used_since");
      book.post({ productId: entityId, branchId: s.branchId, qty: -s.qty, unitCost: s.unitCost, reason: "correction", refType: "opening", refId: importId, note: reason });
      book.restoreCost(entityId, s.branchId, s.avgBefore);
      await book.close();
    }
    if (u.patch) {
      const p = await tx.product.findFirst({ where: { id: entityId }, select: { version: true } });
      if (p?.version !== u.patch.version) throw new Kept("changed_since");
      await this.products.patchIn(tx, who, entityId, u.patch.before);
    }
    if (u.created) await this.products.archiveIn(tx, who, entityId, true);
  }
  private safe = (hits: Map<string, Kept["code"]>) => !hits.size;
}

/** Which of these were used or changed after the import wrote them. */
export async function touched(tx: Tx, kind: MovingKind, importId: string, at: Date, rows: { id: string; undo: Undo }[]): Promise<Map<string, Kept["code"]>> {
  const out = new Map<string, Kept["code"]>(), ids = rows.map((r) => r.id), made = rows.filter((r) => r.undo.created).map((r) => r.id), entries = rows.flatMap((r) => (r.undo.entry ? [r.undo.entry] : []));
  const used = (found: { id: string }[]) => { for (const f of found) out.set(f.id, "used_since"); };
  if (kind === "customers") {
    used(await tx.$queryRaw`select distinct customer_id as id from khata_entries where customer_id = any(${ids}::uuid[]) and created_at >= ${at}::timestamptz and not (id = any(${entries}::uuid[]))`);
    used(await tx.$queryRaw`
      select c as id from unnest(${made}::uuid[]) c where exists (select 1 from sales s where s.customer_id = c) or exists (select 1 from orders o where o.customer_id = c)
         or exists (select 1 from loyalty_txns l where l.customer_id = c) or exists (select 1 from gift_cards g where g.customer_id = c)
         or exists (select 1 from quotations q where q.customer_id = c) or exists (select 1 from service_jobs j where j.customer_id = c) or exists (select 1 from kisti_plans k where k.customer_id = c)`);
  } else if (kind === "suppliers") {
    used(await tx.$queryRaw`select distinct supplier_id as id from supplier_entries where supplier_id = any(${ids}::uuid[]) and at >= ${at}::timestamptz and not (id = any(${entries}::uuid[]))`);
    used(await tx.$queryRaw`select c as id from unnest(${made}::uuid[]) c where exists (select 1 from grns g where g.supplier_id = c) or exists (select 1 from purchase_orders o where o.supplier_id = c) or exists (select 1 from used_purchases u where u.supplier_id = c) or exists (select 1 from service_jobs j where j.supplier_id = c)`);
  } else {
    const stock = rows.filter((r) => r.undo.stock);
    // Anything that moved at that branch since, but for what this import itself moved.
    used(await tx.$queryRaw`
      select distinct m.product_id as id from stock_movements m join unnest(${stock.map((r) => r.id)}::uuid[], ${stock.map((r) => r.undo.stock!.branchId)}::uuid[]) as v(product_id, branch_id) on v.product_id = m.product_id and v.branch_id = m.branch_id
       where m.at >= ${at}::timestamptz and not (m.ref_type = 'opening' and m.ref_id = ${importId}::uuid)`);
    used(await tx.$queryRaw`
      select c as id from unnest(${made}::uuid[]) c where exists (select 1 from sale_lines s where s.product_id = c) or exists (select 1 from order_lines o where o.product_id = c) or exists (select 1 from grn_lines g where g.product_id = c)
         or exists (select 1 from po_lines p where p.product_id = c) or exists (select 1 from bundle_items b where b.product_id = c) or exists (select 1 from products x where x.parent_id = c)
         or exists (select 1 from quotation_lines q where q.product_id = c) or exists (select 1 from service_jobs j where j.product_id = c) or exists (select 1 from service_job_parts j where j.product_id = c) or exists (select 1 from store_sales_pages w where w.product_id = c)
         or exists (select 1 from stock_movements m where m.product_id = c and m.ref_id <> ${importId}::uuid)`);
    const patched = new Map(rows.flatMap((r) => (r.undo.patch ? [[r.id, r.undo.patch.version] as const] : [])));
    if (patched.size) for (const p of await tx.product.findMany({ where: { id: { in: [...patched.keys()] } }, select: { id: true, version: true } })) if (!out.has(p.id) && p.version !== patched.get(p.id)) out.set(p.id, "changed_since");
  }
  return out;
}

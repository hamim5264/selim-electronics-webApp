import type { MovingVerdict } from "@devengine/contracts/open-data";
import type { CustomerRow, MovingKind, MovingProblem, MovingRow, ProductRow, StockRow, SupplierRow } from "@devengine/core/moving";
import type { Tx } from "../../db/tenant-db.js";
import { norm } from "../catalogue/import.service.js";

/**
 * What an import would do with a row, from what the shop has now. The preview asks for all rows at once; the job asks
 * again for each row just before it writes, so both follow the same rules.
 */
export type Options = { onExisting: string; stockMode: string; branchId: string | null };
export type Plan = { will: MovingVerdict["will"]; problem: MovingVerdict["problem"]; /** what it is about, when the shop has it */ id?: string };

const fail = (code: MovingProblem, v?: string): Plan => ({ will: "fail", problem: v === undefined ? { code } : { code, v } });
const skip = (code: MovingProblem, id?: string): Plan => ({ will: "skip", problem: { code }, id });

const PRODUCT = { id: true, nameEn: true, nameBn: true, sku: true, barcode: true, kind: true, trackStock: true, tracking: true, parentId: true } as const;
type Product = { id: string; nameEn: string; nameBn: string | null; sku: string; barcode: string | null; kind: string; trackStock: boolean; tracking: string; parentId: string | null };
export type Facts = {
  customers: Map<string, { id: string; archived: boolean; hasKhata: boolean }>;
  suppliers: Map<string, { id: string; hasLedger: boolean }>;
  bySku: Map<string, Product>; byBarcode: Map<string, Product>; byName: Map<string, Product[]>;
  units: string[]; reserved: Map<string, number>;
};

/** Entries that still count: not taken back, and not taking something back. */
const LIVE = { reversal: null, reverses: null } as const;

export async function factsFor(tx: Tx, kind: MovingKind, rows: MovingRow[MovingKind][], o: Options): Promise<Facts> {
  const f: Facts = { customers: new Map(), suppliers: new Map(), bySku: new Map(), byBarcode: new Map(), byName: new Map(), units: [], reserved: new Map() };
  if (kind === "customers") {
    for (const c of await tx.customer.findMany({ where: { phone: { in: (rows as CustomerRow[]).map((r) => r.phone) } }, select: { id: true, phone: true, archivedAt: true, khata: { where: LIVE, select: { id: true }, take: 1 } } })) f.customers.set(c.phone, { id: c.id, archived: !!c.archivedAt, hasKhata: !!c.khata.length });
  } else if (kind === "suppliers") {
    for (const s of await tx.supplier.findMany({ where: { archivedAt: null, phone: { in: (rows as SupplierRow[]).map((r) => r.phone) } }, orderBy: { id: "desc" }, select: { id: true, phone: true, entries: { where: LIVE, select: { id: true }, take: 1 } } })) f.suppliers.set(s.phone, { id: s.id, hasLedger: !!s.entries.length });
  } else {
    const list = rows as (ProductRow | StockRow)[], skus = list.flatMap((r) => (r.sku ? [r.sku.toLowerCase()] : [])), codes = list.flatMap((r) => (r.barcode ? [r.barcode] : [])), names = list.flatMap((r) => (!r.sku && !r.barcode && r.name ? [r.name.trim().toLowerCase()] : []));
    const ids = (await tx.$queryRaw<{ id: string }[]>`select id from products where archived_at is null and (lower(sku) = any(${skus}::text[]) or barcode = any(${codes}::text[]) or lower(name_en) = any(${names}::text[]) or lower(name_bn) = any(${names}::text[]))`).map((r) => r.id);
    const add = (p: Product, name: string | null) => { if (!name) return; const k = norm(name), have = f.byName.get(k) ?? []; if (!have.some((x) => x.id === p.id)) f.byName.set(k, [...have, p]); };
    for (const p of await tx.product.findMany({ where: { id: { in: ids } }, select: PRODUCT })) {
      f.bySku.set(p.sku.toLowerCase(), p);
      if (p.barcode) f.byBarcode.set(p.barcode, p);
      add(p, p.nameEn); add(p, p.nameBn);
    }
    if (o.branchId) for (const l of await tx.stockLevel.findMany({ where: { branchId: o.branchId, productId: { in: ids }, reserved: { gt: 0 } } })) f.reserved.set(l.productId, Number(l.reserved));
    if (kind === "products") f.units = (await tx.unit.findMany({ select: { name: true, nameBn: true } })).flatMap((u) => [norm(u.name), norm(u.nameBn)]);
  }
  return f;
}

function productOf(f: Facts, r: { sku?: string; barcode?: string; name?: string }): Product | "many" | null {
  const hit = (r.sku && f.bySku.get(r.sku.toLowerCase())) || (r.barcode && f.byBarcode.get(r.barcode)) || null;
  if (hit || r.sku || r.barcode) return hit;
  const named = r.name ? (f.byName.get(norm(r.name)) ?? []) : [];
  return named.length > 1 ? "many" : (named[0] ?? null);
}
/** Stock of this product can be typed in here. */
function stockProblem(f: Facts, o: Options, p: Product, qty: number): Plan | null {
  if (p.kind !== "standard" || !p.trackStock) return fail("no_stock_kept");
  if (p.tracking !== "none") return fail("tracked");
  return o.stockMode === "set" && qty < (f.reserved.get(p.id) ?? 0) ? fail("stock_reserved") : null;
}

export function planRow(kind: MovingKind, row: MovingRow[MovingKind], f: Facts, o: Options): Plan {
  const update = o.onExisting === "update";
  if (kind === "customers") {
    const r = row as CustomerRow, c = f.customers.get(r.phone);
    if (!c) return { will: "create", problem: null };
    if (c.archived) return { will: "create", problem: r.due && c.hasKhata ? { code: "has_khata" } : null, id: c.id };
    return update ? { will: "update", problem: r.due && c.hasKhata ? { code: "has_khata" } : null, id: c.id } : skip("exists", c.id);
  }
  if (kind === "suppliers") {
    const r = row as SupplierRow, s = f.suppliers.get(r.phone);
    if (!s) return { will: "create", problem: null };
    return update ? { will: "update", problem: r.payable && s.hasLedger ? { code: "has_ledger" } : null, id: s.id } : skip("exists", s.id);
  }
  const p = productOf(f, row as ProductRow);
  if (p === "many") return fail("product_many");
  if (kind === "stock") {
    const r = row as StockRow;
    return !p ? fail("product_unknown") : (stockProblem(f, o, p, r.qty) ?? { will: "update", problem: null, id: p.id });
  }
  const r = row as ProductRow;
  if (r.unit && !f.units.includes(norm(r.unit))) return fail("unit_unknown", r.unit);
  if (!p) return !r.name ? fail("name_missing") : r.price === undefined ? fail("price_missing") : { will: "create", problem: null };
  if (p.kind === "variant_parent") return fail("no_stock_kept");
  if (!update) return skip("exists", p.id);
  return (r.qty === undefined ? null : stockProblem(f, o, p, r.qty)) ?? { will: "update", problem: null, id: p.id };
}

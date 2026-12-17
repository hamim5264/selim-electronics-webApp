// What the demo's report facts share: the shop db filtered by a report's range and branch, and names looked up in it.
import type { Facts, ReportKey } from "@devengine/core/reports/facts";
import { hide, type Need, type Period, type ReportOut } from "@devengine/core/reports/kit";
import { present, type ReportInfo } from "@devengine/core/reports/catalogue";
import type { Sale, ShopDb } from "./types";

export * from "@devengine/core/reports/kit";
export type ReportParams = Period & {
  branchId: string;
  /** display names the db does not hold (tenant branches, staff) */
  names: { branch: (id: string) => string; staff: (id: string) => string; register: (id: string) => string };
  /** what the person may see; left out: everything */ sees?: (n: Need) => boolean;
};
export type ReportDef = ReportInfo & { build: (db: ShopDb, p: ReportParams) => ReportOut };
export type FactsOf = { [K in ReportKey]: (db: ShopDb, p: ReportParams) => Facts[K] };
export const buildWith = (facts: FactsOf) => <K extends ReportKey>(key: K) => (db: ShopDb, p: ReportParams) => hide(present(key, facts[key](db, p), p), p.sees ?? (() => true));

export const inRange = (iso: string, p: Period) => { const t = new Date(iso).getTime(); return t >= p.from.getTime() && t < p.to.getTime(); };
export const inBranch = (b: string | null | undefined, p: ReportParams) => p.branchId === "all" || b === p.branchId;
export const salesIn = (db: ShopDb, p: ReportParams) => db.sales.filter(s => s.status !== "void" && inRange(s.createdAt, p) && inBranch(s.branchId, p));
export const returnsIn = (db: ShopDb, p: ReportParams) => db.returns.filter(r => inRange(r.at, p) && inBranch(r.branchId, p));
export const pname = (db: ShopDb, id: string) => {
  const p = db.products.find(x => x.id === id);
  if (!p) return id;
  const parent = p.parentId ? db.products.find(x => x.id === p.parentId) : undefined;
  return parent && p.attributes ? `${parent.nameEn} (${Object.values(p.attributes).join(" / ")})` : p.nameEn;
};
export const catName = (db: ShopDb, id?: string | null) => db.categories.find(c => c.id === id)?.nameEn ?? "Uncategorised";
export const brandName = (db: ShopDb, id?: string | null) => db.brands.find(b => b.id === id)?.name ?? "No brand";
export const custName = (db: ShopDb, id?: string | null) => (id ? db.customers.find(c => c.id === id)?.nameEn ?? "—" : "Walk-in");
export const lineBase = (l: Sale["lines"][number]) => l.total - l.vatAmount - l.sdAmount;

/** A return's lines with the sale line each came from, and its share of tax and cost. Cost comes back with restocked goods. */
export function returnedLines(db: ShopDb, r: ShopDb["returns"][number]) {
  const sale = db.sales.find(s => s.id === r.saleId);
  return r.lines.map(rl => {
    const l = sale?.lines.find(x => x.productId === rl.productId);
    const part = (n: number) => (l?.total ? Math.round((n * rl.amount) / l.total) : 0);
    const vat = part(l?.vatAmount ?? 0), sd = part(l?.sdAmount ?? 0);
    return { l, rl, qty: rl.qty, amount: rl.amount, vat, sd, base: rl.amount - vat - sd, cost: l && rl.restock ? Math.round(l.costSnapshot * rl.qty) : 0 };
  });
}

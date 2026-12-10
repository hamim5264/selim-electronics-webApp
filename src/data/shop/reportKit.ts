// Shared shapes and helpers for the report builders (reports.ts, vat.ts).
import type { Sale, ShopDb, Tender } from "./types";

export type RKind = "text" | "money" | "num" | "pct" | "date" | "datetime";
export type RCol = { en: string; bn: string; kind?: RKind };
export type RCell = string | number | null;
export type Kpi = { en: string; bn: string; value: number; kind: "money" | "num" | "pct"; tone?: "success" | "danger" | "warning" };
export type Chart =
  | { kind: "line" | "bar"; money: boolean; points: { label: string; value: number }[] }
  | { kind: "heat"; rows: string[]; cols: string[]; cells: number[][] };
export type ReportOut = { kpis: Kpi[]; chart?: Chart; cols: RCol[]; rows: RCell[][]; totals?: RCell[]; note?: { en: string; bn: string } };

export type ReportParams = {
  from: Date; to: Date; branchId: string; now: Date;
  /** display names the db does not hold (tenant branches, staff) */
  names: { branch: (id: string) => string; staff: (id: string) => string; register: (id: string) => string };
};
export type ReportGroup = "sales" | "profit" | "inventory" | "customers" | "suppliers" | "cash" | "staff" | "delivery" | "vat";
export type ReportFeature = "reports.basic" | "reports.advanced" | "reports.vat_mushak" | "cash.register_reports";
export type ReportDef = {
  key: string; group: ReportGroup; en: string; bn: string; descEn: string; descBn: string;
  feature: ReportFeature; icon: string;
  /** false: a snapshot as of now (stock value, dues): the date range is ignored */ ranged: boolean;
  build: (db: ShopDb, p: ReportParams) => ReportOut;
};

// ── helpers ──────────────────────────────────────────────────────────────────────
export const DAY = 86400000;
export const DHAKA = 6 * 3600000;
export const dhakaDay = (iso: string | Date) => new Date(new Date(iso).getTime() + DHAKA).toISOString().slice(0, 10);
export const sumBy = <T,>(xs: T[], f: (x: T) => number) => xs.reduce((s, x) => s + f(x), 0);
export const inRange = (iso: string, p: ReportParams) => { const t = new Date(iso).getTime(); return t >= p.from.getTime() && t < p.to.getTime(); };
export const inBranch = (b: string | null | undefined, p: ReportParams) => p.branchId === "all" || b === p.branchId;
export const salesIn = (db: ShopDb, p: ReportParams) => db.sales.filter(s => s.status !== "void" && inRange(s.createdAt, p) && inBranch(s.branchId, p));
export const returnsIn = (db: ShopDb, p: ReportParams) => db.returns.filter(r => inRange(r.at, p) && inBranch(r.branchId, p));
/** Every Dhaka day in the range, oldest first (capped at 400 for safety). */
export function daysOf(p: ReportParams): string[] {
  const out: string[] = [];
  for (let t = p.from.getTime(); t < p.to.getTime() && out.length < 400; t += DAY) out.push(dhakaDay(new Date(t)));
  return [...new Set(out)];
}
export const shortDay = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;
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
export const pct = (a: number, b: number) => (b ? Math.round((a / b) * 1000) / 10 : 0);
export const TENDER_LABEL: Record<Tender, [string, string]> = {
  cash: ["Cash", "নগদ"], bkash: ["bKash", "বিকাশ"], nagad: ["Nagad", "নগদ (মোবাইল)"], rocket: ["Rocket", "রকেট"], upay: ["Upay", "উপায়"],
  card: ["Card", "কার্ড"], bangla_qr: ["Bangla QR", "বাংলা কিউআর"], khata: ["Khata (credit)", "খাতা (বাকি)"], gift_card: ["Gift card", "গিফট কার্ড"],
  loyalty: ["Loyalty points", "লয়্যালটি পয়েন্ট"], exchange: ["Exchange credit", "এক্সচেঞ্জ ক্রেডিট"], cod: ["Cash on delivery", "ক্যাশ অন ডেলিভারি"],
};
/** Returns valued ex-VAT, with their cost back when the goods were restocked. */
export function returnParts(db: ShopDb, r: ShopDb["returns"][number]) {
  const sale = db.sales.find(s => s.id === r.saleId);
  let base = 0, vat = 0, cost = 0;
  for (const rl of r.lines) {
    const sl = sale?.lines.find(l => l.productId === rl.productId);
    if (!sl || !sl.total) { base += rl.amount; continue; }
    vat += Math.round((sl.vatAmount * rl.amount) / sl.total);
    base += Math.round((lineBase(sl) * rl.amount) / sl.total);
    if (rl.restock) cost += Math.round(sl.costSnapshot * rl.qty);
  }
  return { base, vat, cost };
}

export const R = (key: string, group: ReportGroup, en: string, bn: string, descEn: string, descBn: string, feature: ReportFeature, icon: string, build: ReportDef["build"], ranged = true): ReportDef =>
  ({ key, group, en, bn, descEn, descBn, feature, icon, build, ranged });

// ── date presets (Dhaka days) ────────────────────────────────────────────────────
export type Preset = "today" | "yesterday" | "week" | "month" | "last_month" | "30d" | "custom";
/** Start of the Dhaka day `days` before `now`, as a UTC instant. */
export function dhakaStart(now: Date, days = 0): Date {
  const l = new Date(now.getTime() + DHAKA);
  return new Date(Date.UTC(l.getUTCFullYear(), l.getUTCMonth(), l.getUTCDate() - days) - DHAKA);
}
export function presetRange(preset: Exclude<Preset, "custom">, now: Date): { from: Date; to: Date } {
  const today = dhakaStart(now), tomorrow = new Date(today.getTime() + DAY);
  const l = new Date(now.getTime() + DHAKA);
  const monthStart = (y: number, m: number) => new Date(Date.UTC(y, m, 1) - DHAKA);
  switch (preset) {
    case "today": return { from: today, to: tomorrow };
    case "yesterday": return { from: new Date(today.getTime() - DAY), to: today };
    case "week": { const dow = (l.getUTCDay() + 1) % 7; return { from: new Date(today.getTime() - dow * DAY), to: tomorrow }; } // weeks start on Saturday
    case "month": return { from: monthStart(l.getUTCFullYear(), l.getUTCMonth()), to: tomorrow };
    case "last_month": return { from: monthStart(l.getUTCFullYear(), l.getUTCMonth() - 1), to: monthStart(l.getUTCFullYear(), l.getUTCMonth()) };
    case "30d": return { from: new Date(today.getTime() - 29 * DAY), to: tomorrow };
  }
}
/** "YYYY-MM-DD" (Dhaka) → the instant that day starts. */
export const dayStart = (ymd: string) => new Date(new Date(`${ymd}T00:00:00Z`).getTime() - DHAKA);

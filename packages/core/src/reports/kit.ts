// Shapes and helpers every report shares. A report has two halves: facts (totals gathered from the shop's ledgers: in
// the browser for the demo, in SQL on the server) and a presenter in this folder that turns the facts into figures, a
// chart and a table. Both sides use the same presenters, so a report can't say two different things.
import type { Tender } from "../sales.ts";

export type RKind = "text" | "money" | "num" | "pct" | "date" | "datetime";
/** What a person must be allowed to see for a figure to be shown: the rest of the report stays. */
export type Need = "profit" | "cost" | "expected";
export type RCol = { en: string; bn: string; kind?: RKind; need?: Need; /** heading over several columns, on the Mushak forms */ group?: [string, string] };
export type RCell = string | number | null;
export type Kpi = { en: string; bn: string; value: number; kind: "money" | "num" | "pct"; tone?: "success" | "danger" | "warning"; need?: Need };
export type Chart = ({ kind: "line" | "bar"; money: boolean; points: { label: string; value: number }[] } | { kind: "heat"; rows: string[]; cols: string[]; cells: number[][] }) & { need?: Need };
export type ReportOut = {
  kpis: Kpi[]; chart?: Chart; cols: RCol[]; rows: RCell[][]; totals?: RCell[]; note?: { en: string; bn: string };
  /** the document behind each row, when a form of it can be printed */ ids?: string[];
  /** an official NBR form: the columns follow it one by one */ form?: MushakForm;
  /** rows left out of this answer (the export has them all) */ more?: number;
};
export type MushakForm = { no: string; title: [string, string]; rule: string; foot?: string };

export type Period = { from: Date; to: Date; now: Date };
export type ReportGroup = "sales" | "profit" | "inventory" | "customers" | "suppliers" | "cash" | "staff" | "delivery" | "vat";
export type ReportFeature = "reports.basic" | "reports.advanced" | "reports.vat_mushak" | "cash.register_reports" | "money.accounts" | "service.repairs";

// ── helpers ──────────────────────────────────────────────────────────────────────
export const DAY = 86_400_000;
export const DHAKA = 6 * 3_600_000;
export const dhakaDay = (iso: string | Date) => new Date(new Date(iso).getTime() + DHAKA).toISOString().slice(0, 10);
export const sumBy = <T,>(xs: T[], f: (x: T) => number) => xs.reduce((s, x) => s + f(x), 0);
export const round3 = (n: number) => Math.round(n * 1000) / 1000;
export const pct = (a: number, b: number) => (b ? Math.round((a / b) * 1000) / 10 : 0);
export const shortDay = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;
/** Longest range a day-by-day report covers. */
export const MAX_DAYS = 400;
/** Every Dhaka day in the range, oldest first. */
export function daysOf(p: { from: Date; to: Date }): string[] {
  const out: string[] = [];
  for (let t = p.from.getTime(); t < p.to.getTime() && out.length < MAX_DAYS; t += DAY) out.push(dhakaDay(new Date(t)));
  return [...new Set(out)];
}

/** The report without what this person may not see. */
export function hide(out: ReportOut, sees: (n: Need) => boolean): ReportOut {
  const ok = (x: { need?: Need }) => !x.need || sees(x.need);
  const keep = out.cols.map(ok);
  if (keep.every(Boolean) && out.kpis.every(ok) && (!out.chart || ok(out.chart))) return out;
  const cut = (r: RCell[]) => r.filter((_, i) => keep[i]);
  return { ...out, kpis: out.kpis.filter(ok), chart: out.chart && ok(out.chart) ? out.chart : undefined, cols: out.cols.filter(ok), rows: out.rows.map(cut), totals: out.totals && cut(out.totals) };
}

export const TENDER_LABEL: Record<Tender, [string, string]> = {
  cash: ["Cash", "নগদ"], bkash: ["bKash", "বিকাশ"], nagad: ["Nagad", "নগদ (মোবাইল)"], rocket: ["Rocket", "রকেট"], upay: ["Upay", "উপায়"],
  card: ["Card", "কার্ড"], bangla_qr: ["Bangla QR", "বাংলা কিউআর"], khata: ["Khata (credit)", "খাতা (বাকি)"], gift_card: ["Gift card", "গিফট কার্ড"],
  loyalty: ["Loyalty points", "লয়্যালটি পয়েন্ট"], exchange: ["Exchange credit", "এক্সচেঞ্জ ক্রেডিট"], cod: ["Cash on delivery", "ক্যাশ অন ডেলিভারি"],
};
/** Tenders that bring no money in at that moment. */
export const NON_MONEY: Tender[] = ["khata", "gift_card", "loyalty", "exchange", "cod"];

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

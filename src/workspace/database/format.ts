// How names and values of the database are shown, and how a form field turns back into the database's text.
import type { TableColumn } from "@devengine/contracts/database";

export const plain = (name: string) => {
  const s = name.replace(/^tenant(s|_)/, "shop$1").replace(/_id$/, "").replace(/_en$/, " (English)").replace(/_bn$/, " (Bangla)").replace(/_/g, " ").replace(/\b(sku|mrp|vat|sd|sms|cod|bin|url|ip|pos|id)\b/g, w => w.toUpperCase());
  return s.charAt(0).toUpperCase() + s.slice(1);
};
export const size = (b: number) => (b < 1024 * 1024 ? `${Math.max(b ? 1 : 0, Math.round(b / 1024))} KB` : b < 1024 ** 3 ? `${(b / 1024 ** 2).toFixed(1)} MB` : `${(b / 1024 ** 3).toFixed(2)} GB`);
export const count = (n: number) => (n < 100_000 ? n.toLocaleString("en-US") : n < 1e6 ? `${Math.round(n / 1000)}k` : `${(n / 1e6).toFixed(1)}M`);

const DHAKA = 6 * 3600_000;
/** For a date-and-time field: Dhaka time without a zone. */
export const toLocal = (v: string) => (v ? new Date(Date.parse(v) + DHAKA).toISOString().slice(0, 16) : "");
export const fromLocal = (v: string) => (v ? `${v}:00+06:00` : "");

/** A list is edited one entry a line. */
export const listToText = (v: string | null) => { try { return v ? (JSON.parse(v) as unknown[]).map(String).join("\n") : ""; } catch { return v ?? ""; } };
export const textToList = (v: string) => JSON.stringify(v.split("\n").map(x => x.trim()).filter(Boolean));
export const prettyJson = (v: string | null) => { try { return v ? JSON.stringify(JSON.parse(v), null, 2) : ""; } catch { return v ?? ""; } };
/** The same JSON, whatever its spaces and line breaks. */
export const sameJson = (a: string | null, b: string | null) => { try { return JSON.stringify(JSON.parse(a ?? "null")) === JSON.stringify(JSON.parse(b ?? "null")); } catch { return a === b; } };

/** One cell of the list. `date` and `money` come from the language settings. */
export function cellText(c: TableColumn, v: string | null, date: (iso: string, time?: boolean) => string, money: (paisa: number) => string): string {
  if (v === null) return "—";
  if (c.secret) return "hidden";
  if (c.kind === "bool") return v === "true" ? "Yes" : "No";
  if (c.kind === "time") return Number.isNaN(Date.parse(v)) ? v : date(v, true);
  if (c.kind === "money") return money(Number(v));
  if (c.kind === "uuid") return `…${v.slice(-8)}`;
  if (c.kind === "list") return listToText(v).split("\n").join(", ");
  return v === "" ? "(empty text)" : v;
}

/** The column people know a row by, the best first. */
const NAMES = ["name_en", "name", "business_name", "label_en", "label", "title_en", "title", "subject", "invoice_no", "order_no", "number", "code", "hostname", "slug", "phone", "key"];
export const nameColumn = (columns: string[]): string | undefined => NAMES.find(n => columns.includes(n));

/** Ids are the least telling, so they go last, and the name goes first; a secret has nothing to show. */
export function listOrder(columns: TableColumn[], shopChosen: boolean): TableColumn[] {
  const shown = columns.filter(c => !c.secret && !(shopChosen && c.name === "tenant_id") && c.name !== "search_text");
  const name = nameColumn(shown.filter(c => c.kind === "text").map(c => c.name));
  const rank = (c: TableColumn) => (c.name === name ? -1 : c.kind === "uuid" ? 2 : c.kind === "json" ? 1 : 0);
  return [...shown].sort((a, b) => rank(a) - rank(b));
}

/** Only what really changed, as the server wants it: `after` to save, `before` so a newer change isn't lost. */
export function changes(columns: TableColumn[], old: Record<string, string | null>, now: Record<string, string | null>): { values: Record<string, string | null>; before: Record<string, string | null> } {
  const values: Record<string, string | null> = {}, before: Record<string, string | null> = {};
  for (const c of columns) {
    if (!(c.name in now) || now[c.name] === old[c.name]) continue;
    if ((c.kind === "json" || c.kind === "list") && sameJson(now[c.name], old[c.name])) continue;
    values[c.name] = now[c.name];
    before[c.name] = old[c.name] ?? null;
  }
  return { values, before };
}

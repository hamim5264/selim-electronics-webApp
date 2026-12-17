import { DHAKA, dhakaDay, type RCell, type RCol, type ReportOut } from "@devengine/core/reports/kit";

export type Lang = "en" | "bn";
export const head = (c: RCol, lang: Lang): string => { const i = lang === "bn" ? 1 : 0, name = lang === "bn" ? c.bn : c.en; return c.group ? `${c.group[i]}: ${name}` : name; };
const ISO = /^\d{4}-\d{2}-\d{2}T/;
/** 2026-12-16 or 2026-12-16 14:05, in Dhaka. */
export const when = (v: string, kind: RCol["kind"]): string => (!ISO.test(v) ? v.slice(0, kind === "date" ? 10 : undefined) : kind === "date" ? dhakaDay(v) : new Date(Date.parse(v) + DHAKA).toISOString().slice(0, 16).replace("T", " "));

const cell = (v: RCell, kind: RCol["kind"]): string => {
  if (v === null || v === "") return "";
  if (typeof v === "number") return kind === "money" ? (v / 100).toFixed(2) : String(v);
  if (kind === "date" || kind === "datetime") return when(v, kind);
  // A name that starts like a formula would run when the file is opened in Excel; a phone number is only a number.
  return /^[=+\-@\t\r]/.test(v) && !/^[+-]?[\d.]+$/.test(v) ? `'${v}` : v;
};
const quote = (s: string) => (/[",\r\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s);

/** UTF-8 with a mark at the start, so Excel reads Bangla. Money in taka with 2 decimals. */
export function toCsv(out: ReportOut, lang: Lang): Buffer {
  const line = (xs: string[]) => xs.map(quote).join(",");
  const lines = [line(out.cols.map((c) => head(c, lang) + (c.kind === "money" ? " (BDT)" : "")))];
  for (const r of out.totals ? [...out.rows, out.totals] : out.rows) lines.push(line(r.map((v, i) => cell(v, out.cols[i].kind))));
  return Buffer.from(`﻿${lines.join("\r\n")}\r\n`, "utf8");
}

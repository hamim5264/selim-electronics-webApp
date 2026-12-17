import type { XlsxCell } from "@devengine/core/xlsx";
import type { ReportOut, RCell, RCol } from "@devengine/core/reports/kit";
import { xlsxFile } from "../../common/xlsx.js";
import { head, when, type Lang } from "./file-csv.js";

const cell = (v: RCell, kind: RCol["kind"]): XlsxCell => (typeof v === "string" && kind === "datetime" ? when(v, kind) : v);

/** A report as an Excel file: money as numbers Excel can add up, dates as dates. */
export async function toXlsx(out: ReportOut, h: { shop: string; title: string; subtitle: string }, lang: Lang): Promise<Buffer> {
  const line = (r: RCell[]) => r.map((v, i) => cell(v, out.cols[i].kind));
  return (await xlsxFile([{
    name: h.title, intro: [[h.shop], [h.title], [h.subtitle]], totals: out.totals && line(out.totals), rows: [out.rows.map(line)],
    columns: out.cols.map((c) => ({ header: head(c, lang) + (c.kind === "money" ? " (BDT)" : ""), kind: c.kind === "money" ? "money" as const : c.kind === "num" || c.kind === "pct" ? "number" as const : c.kind === "date" ? "date" as const : "text" as const })),
  }])).bytes;
}

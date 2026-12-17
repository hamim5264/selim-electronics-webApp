// Excel and CSV files in the browser: saving tables as .xlsx, and reading what somebody picked. The file never leaves
// this computer: only the rows do. Loaded when first needed.
import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import { readXlsx, TooBigSheet, xlsxParts, xlsxWants, type ReadSheet, type XlsxSheet } from "@devengine/core/xlsx";
import { parseCsv } from "../merchant/products/csv";
import type { ReportTable } from "./export";

const MIME = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
export const MAX_FILE = 10 * 1024 * 1024;
/** What the sheets inside may grow to. A real list of 20,000 rows stays far below it; a trap doesn't. */
const MAX_INSIDE = 60 * 1024 * 1024;

export const xlsxBlob = (sheets: XlsxSheet[]): Blob =>
  new Blob([zipSync(Object.fromEntries(Object.entries(xlsxParts(sheets)).map(([name, text]) => [name, strToU8(text)])), { level: 6 }) as BlobPart], { type: MIME });

/** Report tables as sheets: money as numbers with two decimals, the period and the totals above and below. */
export const tablesToXlsx = (tables: ReportTable[]): Blob =>
  xlsxBlob(tables.map(t => ({
    name: t.title,
    columns: t.columns.map(c => ({ header: c.money ? `${c.header} (BDT)` : c.header, kind: c.money ? ("money" as const) : undefined, width: c.money || c.align === "right" ? 14 : 24 })),
    rows: t.rows, totals: t.totals,
    intro: [[t.title], ...(t.subtitle ? [[t.subtitle]] : []), ...(t.summary ?? []), []],
  })));

export type FileProblem = "big" | "rows" | "old" | "unreadable" | "empty";
export class FileError extends Error {
  constructor(readonly problem: FileProblem) { super(problem); }
}
export const fileProblem = (e: unknown, bn: boolean): string => {
  const p = e instanceof FileError ? e.problem : "unreadable";
  const text: Record<FileProblem, [string, string]> = {
    big: ["This file is too big. The largest is 10 MB.", "ফাইলটি বেশি বড়। সর্বোচ্চ ১০ MB।"],
    rows: ["This file has too many rows. Split it and bring the parts one after another.", "ফাইলে সারি বেশি। ভাগ করে একটির পর একটি আনুন।"],
    old: ["This is an old Excel file (.xls). Open it in Excel and save it as .xlsx.", "এটি পুরোনো Excel ফাইল (.xls)। Excel-এ খুলে .xlsx হিসেবে সেভ করুন।"],
    unreadable: ["This file can't be read. Use an Excel (.xlsx) or CSV file.", "ফাইলটি পড়া যাচ্ছে না। Excel (.xlsx) বা CSV ফাইল দিন।"],
    empty: ["This file has no rows.", "ফাইলে কোনো সারি নেই।"],
  };
  return text[p][bn ? 1 : 0];
};

/** The sheets of a picked file that hold something, first row first. */
export async function readTables(file: File, maxRows = 20_001): Promise<ReadSheet[]> {
  if (file.size > MAX_FILE) throw new FileError("big");
  const bytes = new Uint8Array(await file.arrayBuffer());
  const sheets = bytes[0] === 0x50 && bytes[1] === 0x4b ? fromZip(bytes, maxRows) : [{ name: file.name, rows: fromText(bytes) }];
  const full = sheets.map(s => ({ ...s, rows: s.rows.filter(r => r.some(c => c.trim() !== "")) })).filter(s => s.rows.length);
  if (!full.length) throw new FileError("empty");
  if (full.some(s => s.rows.length > maxRows)) throw new FileError("rows");
  return full;
}

function fromZip(bytes: Uint8Array, maxRows: number): ReadSheet[] {
  let inside = 0;
  try {
    const parts = unzipSync(bytes, {
      filter: f => {
        if (!xlsxWants(f.name)) return false;
        inside += f.originalSize;
        if (inside > MAX_INSIDE) throw new FileError("rows");
        return true;
      },
    });
    const names = Object.keys(parts);
    if (!names.includes("xl/workbook.xml")) throw new FileError("unreadable");
    return readXlsx(Object.fromEntries(names.map(n => [n, strFromU8(parts[n])])), { maxRows, maxCols: 200 });
  } catch (e) {
    throw e instanceof FileError ? e : new FileError(e instanceof TooBigSheet ? "rows" : "unreadable");
  }
}

function fromText(b: Uint8Array): string[][] {
  if (b[0] === 0xd0 && b[1] === 0xcf) throw new FileError("old");
  // "Unicode Text" from Excel is UTF-16
  const kind = b[0] === 0xff && b[1] === 0xfe ? "utf-16le" : b[0] === 0xfe && b[1] === 0xff ? "utf-16be" : "utf-8";
  const text = new TextDecoder(kind).decode(b);
  if (text.includes("\u0000")) throw new FileError("unreadable");
  return parseCsv(text);
}

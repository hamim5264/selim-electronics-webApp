import { XLSX_SHEET_END, xlsxFrame, xlsxRow, xlsxSheetStart, type XlsxCell, type XlsxColumn } from "@devengine/core/xlsx";
import { Zip } from "./zip.js";

export const XLSX_MIME = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
/** `rows` come in parts, so a table of a million lines is never in memory at once. */
export type SheetSource = { name: string; columns: XlsxColumn[]; intro?: XlsxCell[][]; rows: AsyncIterable<XlsxCell[][]> | Iterable<XlsxCell[][]>; totals?: XlsxCell[] };
/** Excel holds 1,048,576 rows on a sheet; what is over goes on the next one. */
const SHEET_ROWS = 1_000_000;

/** An Excel file, written while its rows are read. */
export async function xlsxFile(sheets: SheetSource[]): Promise<{ bytes: Buffer; rows: number }> {
  const zip = new Zip(), names: string[] = [];
  let all = 0;
  for (const s of sheets) {
    const parts = (Symbol.asyncIterator in s.rows ? s.rows[Symbol.asyncIterator]() : s.rows[Symbol.iterator]()) as AsyncIterator<XlsxCell[][]>;
    let rest: XlsxCell[][] = [], done = false, part = 0;
    do {
      names.push(part ? `${s.name.slice(0, 26)} ${part + 1}` : s.name);
      const sheet = async function* () {
        const start = xlsxSheetStart(s.columns, part ? [] : s.intro);
        yield start.xml;
        let n = start.next, used = 0;
        while (used < SHEET_ROWS) {
          if (!rest.length) {
            const next = await parts.next();
            if (next.done) { done = true; break; }
            rest = next.value;
          }
          const now = rest.slice(0, SHEET_ROWS - used);
          rest = rest.slice(now.length);
          used += now.length;
          all += now.length;
          yield now.map((r) => xlsxRow(n++, r, s.columns)).join("");
        }
        if (done && s.totals) yield xlsxRow(n, s.totals, s.columns, true);
        yield XLSX_SHEET_END;
      };
      await zip.add(`xl/worksheets/sheet${names.length}.xml`, sheet());
      part++;
    } while (!done);
  }
  for (const [name, text] of Object.entries(xlsxFrame(names))) await zip.add(name, [text]);
  return { bytes: zip.end(), rows: all };
}

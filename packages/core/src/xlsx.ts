// A small, safe writer and reader of Excel files (.xlsx). Pure text: whoever uses it zips and unzips (the browser with
// fflate, the server with its own Zip class). Text is written as text, so nothing in a name can run as a formula, and
// the reader never runs anything: it takes the saved values, not the formulas.

export type XlsxCell = string | number | null | undefined;
/** `money`: whole paisa, shown as taka with two decimals. `date`: an ISO time, shown as a Dhaka day. */
export type XlsxColumn = { header: string; kind?: "text" | "number" | "money" | "date"; width?: number };
export type XlsxSheet = {
  name: string;
  columns: XlsxColumn[];
  rows: Iterable<XlsxCell[]>;
  /** a bold last row */
  totals?: XlsxCell[];
  /** lines above the table: a title, the period */
  intro?: XlsxCell[][];
};

const MAX_TEXT = 32_000, MAX_SHEET_ROWS = 1_048_000;
// Characters XML can't hold, then the five that mean something in it.
// eslint-disable-next-line no-control-regex
const NOT_XML = /[\u0000-\u0008\u000b\u000c\u000e-\u001f￾￿]|[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g;
const esc = (s: string) => s.replace(NOT_XML, "").replace(/[&<>"]/g, c => (c === "&" ? "&amp;" : c === "<" ? "&lt;" : c === ">" ? "&gt;" : "&quot;"));

/** 0 → A, 26 → AA */
export function columnLetters(i: number): string {
  let s = "";
  for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
  return s;
}

/** Days since 30 December 1899, as Excel counts, for the Dhaka day of a moment. */
const serialOf = (iso: string): number | null => {
  const t = Date.parse(iso);
  return Number.isNaN(t) ? null : Math.floor((t + 6 * 3600_000) / 86_400_000) + 25_569;
};

// style numbers, as in STYLES below: 0 text · 1 heading · 2 money · 3 date · 4 bold · 5 bold money
const text = (ref: string, v: string, style: number) => `<c r="${ref}" s="${style}" t="inlineStr"><is><t xml:space="preserve">${esc(v.slice(0, MAX_TEXT))}</t></is></c>`;
function cell(ref: string, v: XlsxCell, kind: XlsxColumn["kind"], bold = false): string {
  if (v === null || v === undefined || v === "") return "";
  if (typeof v === "number") {
    if (!Number.isFinite(v)) return "";
    return kind === "money" ? `<c r="${ref}" s="${bold ? 5 : 2}"><v>${v / 100}</v></c>` : `<c r="${ref}" s="${bold ? 4 : 0}"><v>${v}</v></c>`;
  }
  if (kind === "date") {
    const d = serialOf(v);
    if (d !== null) return `<c r="${ref}" s="3"><v>${d}</v></c>`;
  }
  return text(ref, v, bold ? 4 : 0);
}

/** One row of a sheet. `n` counts from 1. */
export const xlsxRow = (n: number, cells: XlsxCell[], columns: XlsxColumn[], bold = false) => `<row r="${n}">${cells.map((v, i) => cell(`${columnLetters(i)}${n}`, v, columns[i]?.kind, bold)).join("")}</row>`;
/** What comes before the rows: the widths, the lines above the table, and the headings, which stay in view. */
export function xlsxSheetStart(columns: XlsxColumn[], intro: XlsxCell[][] = []): { xml: string; next: number } {
  const head = intro.length + 1;
  const widths = columns.map((c, i) => `<col min="${i + 1}" max="${i + 1}" width="${c.width ?? (c.kind === "money" || c.kind === "number" || c.kind === "date" ? 14 : 24)}" customWidth="1"/>`).join("");
  return {
    xml: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane ySplit="${head}" topLeftCell="A${head + 1}" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${widths}</cols><sheetData>`
      + intro.map((r, i) => xlsxRow(i + 1, r, [], i === 0)).join("")
      + `<row r="${head}">${columns.map((c, i) => text(`${columnLetters(i)}${head}`, c.header, 1)).join("")}</row>`,
    next: head + 1,
  };
}
export const XLSX_SHEET_END = "</sheetData></worksheet>";

const STYLES = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><numFmts count="2"><numFmt numFmtId="164" formatCode="#,##0.00"/><numFmt numFmtId="165" formatCode="dd\\ mmm\\ yyyy"/></numFmts><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFE8E8E8"/></patternFill></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="6"><xf xfId="0"/><xf xfId="0" fontId="1" fillId="2" applyFont="1" applyFill="1"/><xf xfId="0" numFmtId="164" applyNumberFormat="1"/><xf xfId="0" numFmtId="165" applyNumberFormat="1"/><xf xfId="0" fontId="1" applyFont="1"/><xf xfId="0" fontId="1" numFmtId="164" applyFont="1" applyNumberFormat="1"/></cellXfs></styleSheet>`;

/** Names Excel accepts: up to 31 characters, without []:*?/\ and each one once. */
export function sheetNames(names: string[]): string[] {
  const used = new Set<string>();
  return names.map((raw, i) => {
    const base = raw.replace(/[[\]:*?/\\']/g, " ").replace(/\s+/g, " ").trim().slice(0, 31) || `Sheet ${i + 1}`;
    let name = base;
    for (let n = 2; used.has(name.toLowerCase()); n++) name = `${base.slice(0, 28)} ${n}`;
    used.add(name.toLowerCase());
    return name;
  });
}
/** Every part of the file but the sheets themselves, which are xl/worksheets/sheet1.xml and up. */
export function xlsxFrame(names: string[]): Record<string, string> {
  const head = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n`, rel = "http://schemas.openxmlformats.org/officeDocument/2006/relationships", all = sheetNames(names);
  return {
    "[Content_Types].xml": `${head}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${all.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join("")}</Types>`,
    "_rels/.rels": `${head}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${rel}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    "xl/workbook.xml": `${head}<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="${rel}"><sheets>${all.map((n, i) => `<sheet name="${esc(n)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("")}</sheets></workbook>`,
    "xl/_rels/workbook.xml.rels": `${head}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${all.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${rel}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join("")}<Relationship Id="rId${all.length + 1}" Type="${rel}/styles" Target="styles.xml"/></Relationships>`,
    "xl/styles.xml": STYLES,
  };
}
export function xlsxSheetXml(s: XlsxSheet): string {
  const start = xlsxSheetStart(s.columns, s.intro), out = [start.xml];
  let n = start.next;
  for (const r of s.rows) {
    if (n > MAX_SHEET_ROWS) break;
    out.push(xlsxRow(n++, r, s.columns));
  }
  if (s.totals) out.push(xlsxRow(n, s.totals, s.columns, true));
  out.push(XLSX_SHEET_END);
  return out.join("");
}
/** A whole file as its parts: name → text. Zip them and it is an .xlsx. */
export const xlsxParts = (sheets: XlsxSheet[]): Record<string, string> => ({
  ...xlsxFrame(sheets.map(s => s.name)), ...Object.fromEntries(sheets.map((s, i) => [`xl/worksheets/sheet${i + 1}.xml`, xlsxSheetXml(s)])),
});

// ── reading ──────────────────────────────────────────────────────────────────────
/** The parts of an .xlsx the reader looks at. Anything else in the file (macros, pictures, links) is never unpacked. */
export const xlsxWants = (name: string) => /^xl\/(workbook\.xml|_rels\/workbook\.xml\.rels|sharedStrings\.xml|styles\.xml|worksheets\/[^/]+\.xml)$/i.test(name);
const unesc = (s: string) => s.replace(/&(?:#x([0-9a-f]{1,6})|#(\d{1,7})|amp|lt|gt|quot|apos);/gi, (m, hex: string | undefined, dec: string | undefined) => {
  const code = hex ? parseInt(hex, 16) : dec ? Number(dec) : null;
  if (code !== null) return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : "";
  return { "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": '"', "&apos;": "'" }[m.toLowerCase()] ?? m;
}).replace(/_x([0-9A-Fa-f]{4})_/g, (_, h: string) => String.fromCharCode(parseInt(h, 16)));
const attr = (tag: string, name: string): string | undefined => {
  const at = new RegExp(`\\s(?:\\w+:)?${name}="([^"]*)"`).exec(tag);
  return at ? unesc(at[1]) : undefined;
};
/** Every <name …>…</name> or <name …/> in some XML, one by one, without going back over the text. */
function* elements(xml: string, name: string): Generator<{ tag: string; body: string }> {
  const open = new RegExp(`<((?:\\w+:)?${name})(\\s[^>]*)?>`, "g");
  for (let m = open.exec(xml); m; m = open.exec(xml)) {
    const tag = m[2] ?? "";
    if (tag.endsWith("/")) { yield { tag, body: "" }; continue; }
    const close = `</${m[1]}>`, end = xml.indexOf(close, open.lastIndex);
    if (end < 0) return;
    yield { tag, body: xml.slice(open.lastIndex, end) };
    open.lastIndex = end + close.length;
  }
}
/** The text of a cell or a shared string, without the reading hints Excel keeps for Japanese. */
function texts(xml: string): string {
  let s = "";
  for (const t of elements(xml.replace(/<(?:\w+:)?rPh[\s\S]*?<\/(?:\w+:)?rPh>/g, ""), "t")) s += unesc(t.body);
  return s;
}
const columnOf = (ref: string): number => {
  let n = 0;
  for (const c of ref) { const k = c.charCodeAt(0) - 64; if (k < 1 || k > 26) break; n = n * 26 + k; }
  return n - 1;
};
/** Number formats that show a date. */
function dateStyles(xml: string | undefined): Set<number> {
  const out = new Set<number>();
  if (!xml) return out;
  const own = new Map<number, string>();
  for (const f of elements(xml, "numFmt")) own.set(Number(attr(f.tag, "numFmtId")), attr(f.tag, "formatCode") ?? "");
  const xfs = elements(xml, "cellXfs").next().value?.body ?? "";
  let i = 0;
  for (const x of elements(xfs, "xf")) {
    const id = Number(attr(x.tag, "numFmtId") ?? 0), code = (own.get(id) ?? "").replace(/"[^"]*"|\\.|\[[^\]]*\]/g, "");
    if ((id >= 14 && id <= 17) || id === 22 || /[yd]/i.test(code)) out.add(i);
    i++;
  }
  return out;
}
export type ReadSheet = { name: string; rows: string[][] };
export class TooBigSheet extends Error {}

/**
 * The rows of every sheet as text. Dates come out as 2026-12-31, yes and no as TRUE and FALSE, an error as nothing.
 * `maxRows`/`maxCols`: a sheet with more is refused (TooBigSheet) rather than cut in silence.
 */
export function readXlsx(parts: Record<string, string>, limits: { maxRows: number; maxCols: number } = { maxRows: 20_001, maxCols: 200 }): ReadSheet[] {
  const book = parts["xl/workbook.xml"];
  if (!book) throw new Error("not an Excel file");
  const strings = parts["xl/sharedStrings.xml"] ? [...elements(parts["xl/sharedStrings.xml"], "si")].map(s => texts(s.body)) : [];
  const dates = dateStyles(parts["xl/styles.xml"]), targets = new Map<string, string>();
  for (const r of elements(parts["xl/_rels/workbook.xml.rels"] ?? "", "Relationship")) targets.set(attr(r.tag, "Id") ?? "", attr(r.tag, "Target") ?? "");
  const from1904 = /date1904="(?:1|true)"/.test(book), out: ReadSheet[] = [];
  for (const s of elements(book, "sheet")) {
    const target = targets.get(/\s\w+:id="([^"]*)"/.exec(s.tag)?.[1] ?? "") ?? "", xml = parts[target.startsWith("/") ? target.slice(1) : `xl/${target}`];
    if (!xml || attr(s.tag, "state") === "veryHidden") continue;
    const rows: string[][] = [];
    for (const r of elements(xml, "row")) {
      const row: string[] = [];
      let at = -1;
      for (const c of elements(r.body, "c")) {
        const ref = attr(c.tag, "r");
        at = ref ? columnOf(ref) : at + 1;
        const t = attr(c.tag, "t"), v = elements(c.body, "v").next().value?.body;
        let value = "";
        if (t === "inlineStr") value = texts(c.body);
        else if (v === undefined) continue;
        else if (t === "s") value = strings[Number(v)] ?? "";
        else if (t === "b") value = v === "1" ? "TRUE" : "FALSE";
        else if (t === "e") continue;
        else if (t === "str" || t === "d") value = unesc(v);
        else {
          const n = Number(v);
          if (!Number.isFinite(n)) value = unesc(v);
          else if (dates.has(Number(attr(c.tag, "s") ?? -1))) value = new Date(Math.round((n - 25_569 + (from1904 ? 1462 : 0)) * 86_400_000)).toISOString().slice(0, 10);
          else value = plain(n);
        }
        if (value === "") continue;
        if (at >= limits.maxCols) throw new TooBigSheet("columns");
        row[at] = value.trim();
      }
      if (!row.some(Boolean)) continue;
      for (let i = 0; i < row.length; i++) row[i] ??= "";
      rows.push(row);
      if (rows.length > limits.maxRows) throw new TooBigSheet("rows");
    }
    out.push({ name: attr(s.tag, "name") ?? "", rows });
  }
  return out;
}
/** 0.1 + 0.2 as 0.3, and a barcode of thirteen digits in full. */
const plain = (n: number): string => {
  const v = Number(n.toPrecision(15));
  return Number.isInteger(v) && Math.abs(v) < 1e21 ? v.toFixed(0) : String(v);
};

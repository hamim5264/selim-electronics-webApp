// CSV + branded PDF export for the Super Admin workspace.
// jsPDF is loaded only when a PDF is actually requested, so it never weighs on page load.
import logoWhiteUrl from "../../asstes/images/devengine_pos_landscape_white.png";
import { DEFAULT_PLATFORM_NAME } from "@devengine/core/platform/brand";
import { brand, say } from "../brand";

export type Cell = string | number | null | undefined;
/** `money: true` columns hold paisa: CSV writes taka with 2 decimals, PDF writes "1,199.00". */
export type Col = { header: string; align?: "left" | "right"; money?: boolean; width?: number };
export type ReportTable = {
  title: string;
  subtitle?: string;
  columns: Col[];
  rows: Cell[][];
  /** bold footer row, same shape as a row */
  totals?: Cell[];
  /** headline figures printed above the table */
  summary?: [string, string][];
  note?: string;
};
export type ExportFormat = "csv" | "pdf" | "xlsx";

// ── formatting ───────────────────────────────────────────────────────────────────
const taka = (paisa: number) => (paisa / 100).toFixed(2);
/** "Tk 1,199.00": the standard PDF fonts have no ৳ glyph. */
export const tk = (paisa: number, decimals = 2) => `Tk ${(paisa / 100).toLocaleString("en-US", { minimumFractionDigits: decimals, maximumFractionDigits: decimals })}`;
const amount = (paisa: number) => (paisa / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const header = (c: Col) => (c.money ? `${c.header} (BDT)` : c.header);

/** Keep text inside the WinAnsi set the built-in PDF fonts can draw. */
export function pdfText(v: Cell): string {
  if (v === null || v === undefined) return "";
  return String(v)
    .replace(/৳\s?/g, "Tk ")
    .replace(/[−‒]/g, "-")
    .replace(/[^\x20-\x7E\n -ÿ–—‘’“”•…€]/g, "")
    .trim();
}

// ── CSV ──────────────────────────────────────────────────────────────────────────
export function toCsv(rows: Cell[][]): string {
  const esc = (v: Cell) => {
    let s = v === null || v === undefined ? "" : String(v);
    // a name that starts like a formula would run when the file is opened in Excel; a phone number is only a number
    if (typeof v === "string" && /^[=+\-@\t\r]/.test(s) && !/^[+-]?[\d.]+$/.test(s)) s = `'${s}`;
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return rows.map(r => r.map(esc).join(",")).join("\n");
}

/** Saves a file through the browser. */
export const saveFile = (filename: string, blob: Blob) => save(blob, filename);
function save(blob: Blob, filename: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1500);
}

export function downloadCsv(filename: string, rows: Cell[][]) {
  save(new Blob(["﻿" + toCsv(rows)], { type: "text/csv;charset=utf-8" }), filename);
}

/** One or more report tables as CSV rows (sections separated by a blank line). */
export function tablesToCsvRows(tables: ReportTable[]): Cell[][] {
  const out: Cell[][] = [];
  tables.forEach((t, i) => {
    if (tables.length > 1 || t.summary?.length) {
      if (i) out.push([]);
      out.push([t.title]);
      if (t.subtitle) out.push([t.subtitle]);
      t.summary?.forEach(([k, v]) => out.push([k, v]));
      if (t.summary?.length) out.push([]);
    }
    out.push(t.columns.map(header));
    const cell = (v: Cell, c: Col) => (c.money && typeof v === "number" ? taka(v) : v);
    t.rows.forEach(r => out.push(r.map((v, j) => cell(v, t.columns[j]))));
    if (t.totals) out.push(t.totals.map((v, j) => cell(v, t.columns[j])));
  });
  return out;
}

// ── PDF ──────────────────────────────────────────────────────────────────────────
type Doc = import("jspdf").jsPDF;
const BLACK: [number, number, number] = [10, 10, 10];
const CYAN: [number, number, number] = [0, 169, 204];
const GREY: [number, number, number] = [115, 115, 115];
let logoCache: { url: string; logo: Promise<{ data: string; w: number; h: number } | null> } | null = null;

/** The logo for dark backgrounds, scaled down so the PDF stays small. Without one of its own, a renamed platform shows its name. */
function loadLogo() {
  const url = brand.logoDark ?? (brand.name === DEFAULT_PLATFORM_NAME && !brand.logo ? logoWhiteUrl : "");
  if (!url) return Promise.resolve(null);
  if (logoCache?.url === url) return logoCache.logo;
  const logo = new Promise<{ data: string; w: number; h: number } | null>(resolve => {
    const img = new Image();
    img.onload = () => {
      try {
        const w = 640;
        const h = Math.round((img.height / img.width) * w);
        const c = document.createElement("canvas");
        c.width = w;
        c.height = h;
        c.getContext("2d")!.drawImage(img, 0, 0, w, h);
        resolve({ data: c.toDataURL("image/png"), w, h });
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = url;
  });
  logoCache = { url, logo };
  return logo;
}

async function newDoc(landscape: boolean) {
  const [{ jsPDF }, auto, logo] = await Promise.all([import("jspdf"), import("jspdf-autotable"), loadLogo()]);
  const doc = new jsPDF({ orientation: landscape ? "landscape" : "portrait", unit: "mm", format: "a4", compress: true });
  return { doc, autoTable: auto.autoTable, logo };
}

function band(doc: Doc, logo: { data: string; w: number; h: number } | null, kicker: string) {
  const W = doc.internal.pageSize.getWidth();
  doc.setFillColor(...BLACK);
  doc.rect(0, 0, W, 20, "F");
  doc.setFillColor(...CYAN);
  doc.rect(0, 20, W, 0.9, "F");
  if (logo) {
    const h = 7.5;
    doc.addImage(logo.data, "PNG", 14, 6.25, (logo.w / logo.h) * h, h);
  } else {
    doc.setTextColor(255, 255, 255);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(14);
    doc.text(say("DevEngine"), 14, 12.5);
  }
  doc.setTextColor(0, 212, 240);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8.5);
  doc.text(pdfText(kicker).toUpperCase(), W - 14, 12, { align: "right" });
}

function footers(doc: Doc, generated: string) {
  const n = doc.getNumberOfPages();
  const W = doc.internal.pageSize.getWidth();
  const H = doc.internal.pageSize.getHeight();
  for (let i = 1; i <= n; i++) {
    doc.setPage(i);
    doc.setDrawColor(229, 229, 229);
    doc.setLineWidth(0.2);
    doc.line(14, H - 12, W - 14, H - 12);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.5);
    doc.setTextColor(...GREY);
    doc.text(say(`DevEngine POS · Confidential · Generated ${generated}`), 14, H - 7.5);
    doc.text(`Page ${i} of ${n}`, W - 14, H - 7.5, { align: "right" });
  }
}

const stamp = (d: Date) => d.toLocaleString("en-GB", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });

/** Branded A4 report: black DevEngine band, title, headline figures, then one table per section. */
export async function downloadPdf(filename: string, tables: ReportTable[], opts: { kicker?: string; landscape?: boolean; now?: Date } = {}) {
  const wide = opts.landscape ?? tables.some(t => t.columns.length > 7);
  const { doc, autoTable, logo } = await newDoc(wide);
  const W = doc.internal.pageSize.getWidth();
  const generated = stamp(opts.now ?? new Date());
  let y = 0;
  const newPage = () => { band(doc, logo, opts.kicker ?? "Report"); y = 30; };
  newPage();

  tables.forEach((t, idx) => {
    if (idx > 0) {
      if (y > doc.internal.pageSize.getHeight() - 95) { doc.addPage(); newPage(); } else y += 6;
    }
    doc.setTextColor(...BLACK);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(idx === 0 ? 17 : 13);
    doc.text(pdfText(t.title), 14, y);
    y += idx === 0 ? 5.5 : 5;
    if (t.subtitle) {
      doc.setFont("helvetica", "normal");
      doc.setFontSize(9);
      doc.setTextColor(...GREY);
      doc.text(pdfText(t.subtitle), 14, y);
      y += 5;
    }
    if (t.summary?.length) {
      y += 2;
      const per = Math.min(4, t.summary.length);
      const gap = 3;
      const bw = (W - 28 - gap * (per - 1)) / per;
      t.summary.forEach(([k, v], i) => {
        const col = i % per;
        if (i && col === 0) y += 19;
        const x = 14 + col * (bw + gap);
        doc.setDrawColor(229, 229, 229);
        doc.setFillColor(250, 250, 250);
        doc.roundedRect(x, y, bw, 16, 2, 2, "FD");
        doc.setFillColor(...CYAN);
        doc.rect(x, y + 3, 0.8, 10, "F");
        doc.setFont("helvetica", "normal");
        doc.setFontSize(7.5);
        doc.setTextColor(...GREY);
        doc.text(pdfText(k).toUpperCase(), x + 4, y + 6);
        doc.setFont("helvetica", "bold");
        doc.setFontSize(11.5);
        doc.setTextColor(...BLACK);
        doc.text(pdfText(v), x + 4, y + 12.3, { maxWidth: bw - 6 });
      });
      y += 22;
    } else y += 2;

    const fmt = (v: Cell, c: Col) => (c.money && typeof v === "number" ? amount(v) : pdfText(v));
    const columnStyles: Record<number, { halign: "left" | "right"; cellWidth?: number }> = {};
    t.columns.forEach((c, i) => { columnStyles[i] = { halign: c.align ?? (c.money ? "right" : "left"), ...(c.width ? { cellWidth: c.width } : {}) }; });
    autoTable(doc, {
      startY: y,
      margin: { left: 14, right: 14, top: 28, bottom: 18 },
      head: [t.columns.map(c => pdfText(header(c)))],
      body: t.rows.length ? t.rows.map(r => r.map((v, j) => fmt(v, t.columns[j]))) : [[{ content: "No records for this period.", colSpan: t.columns.length, styles: { halign: "center", textColor: GREY } }]],
      foot: t.totals ? [t.totals.map((v, j) => fmt(v, t.columns[j]))] : undefined,
      showFoot: "lastPage",
      theme: "plain",
      styles: { font: "helvetica", fontSize: 8, cellPadding: { top: 2.2, bottom: 2.2, left: 2.5, right: 2.5 }, textColor: [30, 30, 30], lineColor: [235, 235, 235], overflow: "linebreak" },
      headStyles: { fillColor: BLACK, textColor: [255, 255, 255], fontStyle: "bold", fontSize: 7.8 },
      footStyles: { fillColor: [240, 252, 255], textColor: BLACK, fontStyle: "bold", lineWidth: { top: 0.5 }, lineColor: CYAN },
      bodyStyles: { lineWidth: { bottom: 0.1 } },
      alternateRowStyles: { fillColor: [249, 249, 249] },
      columnStyles,
      // head and foot ignore columnStyles: line them up with the numbers below
      didParseCell: d => { if (d.section !== "body") d.cell.styles.halign = columnStyles[d.column.index]?.halign ?? "left"; },
      didDrawPage: data => { if (data.pageNumber > 1 || idx > 0) band(doc, logo, opts.kicker ?? "Report"); },
    });
    y = ((doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? y) + 4;
    if (t.note) {
      doc.setFont("helvetica", "italic");
      doc.setFontSize(8);
      doc.setTextColor(...GREY);
      const lines = doc.splitTextToSize(pdfText(t.note), W - 28) as string[];
      doc.text(lines, 14, y + 2);
      y += lines.length * 3.6 + 2;
    }
  });
  footers(doc, generated);
  doc.save(filename);
}

/** Export one or more tables in the chosen format. Filename is given without extension. */
export async function exportTables(format: ExportFormat, basename: string, tables: ReportTable[], opts: { kicker?: string; landscape?: boolean; now?: Date } = {}) {
  if (format === "xlsx") save((await import("./sheets")).tablesToXlsx(tables), `${basename}.xlsx`);
  else if (format === "csv") downloadCsv(`${basename}.csv`, tablesToCsvRows(tables));
  else await downloadPdf(`${basename}.pdf`, tables, opts);
}

// ── single invoice ───────────────────────────────────────────────────────────────
export type InvoiceDoc = {
  number: string; status: string;
  issuedTo: { name: string; owner?: string; phone?: string; address?: string };
  issuer: { name: string; bin: string; address: string; email: string };
  period: string; issued: string; due: string; paid?: string | null;
  lines: { label: string; amount: number }[];
  subtotal: number; discount: number; couponCode?: string | null; vatPct: number; vat: number; total: number;
  payments: { date: string; method: string; ref: string; amount: number }[];
};

/** A printable tax invoice (Mushak-6.3 style layout) for one platform invoice. */
export async function downloadInvoicePdf(inv: InvoiceDoc, now = new Date()) {
  const { doc, autoTable, logo } = await newDoc(false);
  const W = doc.internal.pageSize.getWidth();
  band(doc, logo, "Tax invoice");
  let y = 32;
  doc.setTextColor(...BLACK);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(20);
  doc.text(pdfText(inv.number), 14, y);
  // status pill
  const st = inv.status.toUpperCase();
  doc.setFontSize(8);
  const pw = doc.getTextWidth(st) + 7;
  const paid = inv.status === "paid";
  doc.setFillColor(...(paid ? CYAN : inv.status === "open" ? ([10, 10, 10] as [number, number, number]) : ([200, 200, 200] as [number, number, number])));
  doc.roundedRect(W - 14 - pw, y - 5, pw, 7, 3.5, 3.5, "F");
  doc.setTextColor(255, 255, 255);
  doc.text(st, W - 14 - pw / 2, y - 0.4, { align: "center" });

  y += 10;
  const block = (x: number, title: string, lines: string[]) => {
    doc.setFont("helvetica", "bold");
    doc.setFontSize(7.5);
    doc.setTextColor(...GREY);
    doc.text(title.toUpperCase(), x, y);
    doc.setFontSize(10);
    doc.setTextColor(...BLACK);
    lines.filter(Boolean).forEach((l, i) => {
      doc.setFont("helvetica", i === 0 ? "bold" : "normal");
      doc.setFontSize(i === 0 ? 10.5 : 9);
      doc.text(pdfText(l), x, y + 5.5 + i * 4.6, { maxWidth: 80 });
    });
  };
  block(14, "From", [inv.issuer.name, inv.issuer.address, inv.issuer.bin ? `BIN ${inv.issuer.bin}` : "", inv.issuer.email]);
  block(W / 2 + 4, "Bill to", [inv.issuedTo.name, inv.issuedTo.owner ?? "", inv.issuedTo.phone ?? "", inv.issuedTo.address ?? ""]);
  y += 30;

  autoTable(doc, {
    startY: y,
    margin: { left: 14, right: 14 },
    theme: "plain",
    styles: { fontSize: 8.5, cellPadding: 2.4, textColor: BLACK },
    headStyles: { textColor: GREY, fontStyle: "bold", fontSize: 7.5 },
    head: [["Billing period", "Issued", "Due", inv.paid ? "Paid" : ""]],
    body: [[pdfText(inv.period), pdfText(inv.issued), pdfText(inv.due), pdfText(inv.paid ?? "")]],
    tableLineColor: [229, 229, 229], tableLineWidth: 0.2,
  });
  y = ((doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? y) + 6;

  const foot: string[][] = [["Subtotal", amount(inv.subtotal)]];
  if (inv.discount > 0) foot.push([`Discount${inv.couponCode ? ` (${inv.couponCode})` : ""}`, `-${amount(inv.discount)}`]);
  foot.push([`VAT ${inv.vatPct}%`, amount(inv.vat)], ["Total (BDT)", amount(inv.total)]);
  autoTable(doc, {
    startY: y,
    margin: { left: 14, right: 14 },
    theme: "plain",
    head: [["Description", "Amount (BDT)"]],
    body: inv.lines.map(l => [pdfText(l.label), amount(l.amount)]),
    foot,
    styles: { fontSize: 9, cellPadding: { top: 2.6, bottom: 2.6, left: 3, right: 3 }, textColor: [30, 30, 30] },
    headStyles: { fillColor: BLACK, textColor: [255, 255, 255], fontStyle: "bold", fontSize: 8 },
    bodyStyles: { lineWidth: { bottom: 0.1 }, lineColor: [235, 235, 235] },
    footStyles: { textColor: BLACK, fontStyle: "normal", fillColor: [255, 255, 255] },
    columnStyles: { 1: { halign: "right", cellWidth: 45 } },
    didParseCell: d => {
      if (d.section === "foot" && d.column.index === 1) d.cell.styles.halign = "right";
      if (d.section === "foot" && d.row.index === foot.length - 1) { d.cell.styles.fontStyle = "bold"; d.cell.styles.fontSize = 11; d.cell.styles.fillColor = [240, 252, 255]; }
    },
  });
  y = ((doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? y) + 8;

  if (inv.payments.length) {
    doc.setFont("helvetica", "bold");
    doc.setFontSize(10);
    doc.setTextColor(...BLACK);
    doc.text("Payments received", 14, y);
    autoTable(doc, {
      startY: y + 2,
      margin: { left: 14, right: 14 },
      theme: "plain",
      head: [["Date", "Method", "Reference", "Amount (BDT)"]],
      body: inv.payments.map(p => [pdfText(p.date), pdfText(p.method), pdfText(p.ref), amount(p.amount)]),
      styles: { fontSize: 8.5, cellPadding: 2.2 },
      headStyles: { textColor: GREY, fontStyle: "bold", fontSize: 7.5 },
      bodyStyles: { lineWidth: { bottom: 0.1 }, lineColor: [235, 235, 235] },
      columnStyles: { 3: { halign: "right" } },
    });
    y = ((doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? y) + 8;
  }

  doc.setFont("helvetica", "normal");
  doc.setFontSize(8);
  doc.setTextColor(...GREY);
  const note = inv.status === "open" ? say("Pay from Plan and billing in your DevEngine admin.") : "Thank you for your business.";
  doc.text(doc.splitTextToSize(`${note} Prices include VAT at ${inv.vatPct}% where shown. This is a computer-generated invoice and needs no signature.`, W - 28) as string[], 14, y);
  footers(doc, stamp(now));
  doc.save(`${inv.number}.pdf`);
}

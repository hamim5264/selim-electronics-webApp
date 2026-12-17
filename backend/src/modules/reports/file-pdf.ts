import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import PDFDocument from "pdfkit";
import type { Kpi, RCell, RCol, ReportOut } from "@devengine/core/reports/kit";
import { when, type Lang } from "./file-csv.js";
import { brandName } from "../../common/brand.js";

/** A PDF this long is nobody's to read: such a list goes out as CSV. */
export const PDF_ROWS = 10_000;
export type PdfHead = { shop: string; address: string; bin: string; title: string; subtitle: string };

// Bangla letters join and change shape; pdfkit's font engine does that from this font (checked by eye, see MEMORY.md).
const FONTS = join(dirname(createRequire(import.meta.url).resolve("@fontsource/noto-sans-bengali/package.json")), "files");
const file = (set: string, weight: 400 | 700) => join(FONTS, `noto-sans-bengali-${set}-${weight}-normal.woff`);
const BANGLA = /[।॥ঀ-৿‌‍]/;
type Run = { text: string; font: string; width: number };
type Word = { runs: Run[]; width: number };
type Doc = InstanceType<typeof PDFDocument>;

/** Text in two fonts (Bangla and the rest), broken into lines by hand: pdfkit itself draws one font at a time. */
class Writer {
  private readonly known = new Map<string, Word>();
  constructor(readonly doc: Doc) {
    doc.registerFont("bn", file("bengali", 400)).registerFont("bn-b", file("bengali", 700)).registerFont("en", file("latin", 400)).registerFont("en-b", file("latin", 700));
  }
  private word(text: string, size: number, bold: boolean): Word {
    const key = `${size}${bold ? "b" : ""}|${text}`, hit = this.known.get(key);
    if (hit) return hit;
    const parts: { text: string; bn: boolean }[] = [];
    for (const ch of text) {
      const bn = BANGLA.test(ch), last = parts.at(-1);
      if (last && last.bn === bn) last.text += ch;
      else parts.push({ text: ch, bn });
    }
    const runs = parts.map((p) => { const font = `${p.bn ? "bn" : "en"}${bold ? "-b" : ""}`; return { text: p.text, font, width: this.doc.font(font).fontSize(size).widthOfString(p.text) }; });
    const w = { runs, width: runs.reduce((n, r) => n + r.width, 0) };
    if (this.known.size < 50_000) this.known.set(key, w);
    return w;
  }
  /** Lines of `text` in this width; a word that is too long is cut. */
  lines(text: string, width: number, size: number, bold = false): Word[][] {
    const out: Word[][] = [];
    for (const part of text.split("\n")) {
      let line: Word[] = [], used = 0;
      const add = (w: Word) => { if (line.length && used + w.width > width) { out.push(line); line = []; used = 0; } line.push(w); used += w.width + size * 0.26; };
      for (const raw of part.split(/\s+/).filter(Boolean)) {
        const w = this.word(raw, size, bold);
        if (w.width <= width) { add(w); continue; }
        let bit = "";
        for (const ch of new Intl.Segmenter("bn").segment(raw)) { if (bit && this.word(bit + ch.segment, size, bold).width > width) { add(this.word(bit, size, bold)); bit = ""; } bit += ch.segment; }
        if (bit) add(this.word(bit, size, bold));
      }
      if (line.length) out.push(line);
    }
    return out;
  }
  put(lines: Word[][], x: number, y: number, width: number, size: number, align: "left" | "right" | "center" = "left"): number {
    for (const l of lines) {
      const used = l.reduce((n, w) => n + w.width, 0) + (l.length - 1) * size * 0.26;
      let at = align === "right" ? x + width - used : align === "center" ? x + (width - used) / 2 : x;
      for (const w of l) {
        for (const r of w.runs) { this.doc.font(r.font).fontSize(size).text(r.text, at, y, { lineBreak: false }); at += r.width; }
        at += size * 0.26;
      }
      y += size * 1.45;
    }
    return y;
  }
  text(s: string, x: number, y: number, width: number, size: number, o: { bold?: boolean; align?: "left" | "right" | "center" } = {}): number {
    return this.put(this.lines(s, width, size, o.bold), x, y, width, size, o.align);
  }
}

/** 2026-12-16 as the forms write it: 16/12/2026. */
export const dmy = (v: string) => v.replace(/^(\d{4})-(\d{2})-(\d{2})/, "$3/$2/$1");
const taka = (n: number) => (n / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const right = (k?: RCol["kind"]) => k === "money" || k === "num" || k === "pct";
const show = (v: RCell, kind: RCol["kind"]): string => (v === null || v === "" ? "" : typeof v === "number" ? (kind === "money" ? taka(v) : kind === "pct" ? `${v}%` : v.toLocaleString("en-US", { maximumFractionDigits: 3 })) : kind === "date" || kind === "datetime" ? dmy(when(v, kind)) : v);
const figure = (k: Kpi) => (k.kind === "money" ? `৳ ${taka(k.value)}` : k.kind === "pct" ? `${k.value}%` : k.value.toLocaleString("en-US"));
const breathe = () => new Promise<void>((r) => setImmediate(r));

/** A report as a printed document. An NBR form gets its own heading, number and numbered columns, always in Bangla. */
export async function toPdf(out: ReportOut, h: PdfHead, askedLang: Lang): Promise<Buffer> {
  const form = out.form, lang: Lang = form ? "bn" : askedLang, pick = (x: { en: string; bn: string }) => (lang === "bn" ? x.bn : x.en), n = out.cols.length;
  const doc = new PDFDocument({ size: n > 13 ? "A3" : "A4", layout: n > 6 ? "landscape" : "portrait", margin: 28, bufferPages: true, info: { Title: h.title, Producer: brandName(), Creator: brandName() } });
  const chunks: Buffer[] = [];
  doc.on("data", (c: Buffer) => chunks.push(c));
  const done = new Promise<void>((ok, no) => { doc.on("end", () => ok()); doc.on("error", no); });
  const w = new Writer(doc), left = 28, wide = doc.page.width - 56, bottom = doc.page.height - 44, size = n > 18 ? 6.2 : n > 13 ? 7 : n > 8 ? 7.5 : 8.5, pad = 3;

  let y = 28;
  if (form) {
    w.text(`মূসক-${form.no}`, left, y, wide, 10, { bold: true, align: "right" });
    y = w.text("গণপ্রজাতন্ত্রী বাংলাদেশ সরকার", left, y, wide, 10, { align: "center" });
    y = w.text("জাতীয় রাজস্ব বোর্ড", left, y, wide, 10, { align: "center" });
    y = w.text(form.title[1], left + wide * 0.1, y + 2, wide * 0.8, 12, { bold: true, align: "center" });
    y = w.text(`[${form.rule}]`, left, y, wide, 8, { align: "center" }) + 6;
    y = w.text(`প্রতিষ্ঠানের নাম: ${h.shop}`, left, y, wide, 9);
    if (h.address) y = w.text(`ঠিকানা: ${h.address}`, left, y, wide, 9);
    y = w.text(`বিআইএন: ${h.bin || "—"}`, left, y, wide, 9);
    y = w.text(h.subtitle, left, y, wide, 9) + 6;
  } else {
    w.text(h.title, left, y, wide, 14, { bold: true, align: "right" });
    y = w.text(h.shop, left, y, wide * 0.6, 14, { bold: true });
    w.text(h.subtitle, left, y, wide, 8.5, { align: "right" });
    y = w.text([h.address, h.bin && `BIN ${h.bin}`].filter(Boolean).join(" · ") || " ", left, y, wide * 0.6, 8.5) + 8;
    doc.moveTo(left, y).lineTo(left + wide, y).lineWidth(1).stroke("#000");
    y += 8;
    const each = wide / Math.max(1, out.kpis.length);
    let low = y;
    out.kpis.forEach((k, i) => { const a = w.text(pick(k), left + i * each, y, each - 8, 8); low = Math.max(low, w.text(figure(k), left + i * each, a, each - 8, 12, { bold: true })); });
    y = low + 8;
  }

  // Widths follow what is in the columns: numbers need their own width, text shares the rest.
  const sample = out.rows.slice(0, 300), want = out.cols.map((c, i) => {
    const longest = Math.max(...[...sample, ...(out.totals ? [out.totals] : [])].map((r) => w.lines(show(r[i], c.kind), Infinity, size)[0]?.reduce((s, x) => s + x.width + size * 0.26, 0) ?? 0), 0), word = Math.max(...pick(c).split(/\s+/).map((t) => w.lines(t, Infinity, size, true)[0]?.[0]?.width ?? 0));
    // an invoice number stays on one line
    const whole = right(c.kind) || c.kind === "date" ? longest : Math.max(0, ...sample.flatMap((r) => show(r[i], c.kind).split(/\s+/).filter((t) => /\d/.test(t))).map((t) => w.lines(t, Infinity, size)[0]?.[0]?.width ?? 0));
    return { min: Math.min(64, Math.max(word, whole, 14)) + pad * 2, best: Math.min(right(c.kind) ? 90 : 260, Math.max(longest, word)) + pad * 2 };
  });
  const mins = want.reduce((s, x) => s + x.min, 0), more = want.reduce((s, x) => s + Math.max(0, x.best - x.min), 0), spare = wide - mins;
  const cols = want.map((x) => (spare <= 0 ? (x.min * wide) / mins : x.min + (more ? (Math.max(0, x.best - x.min) * Math.min(spare, more)) / more : 0) + Math.max(0, spare - more) / n));
  const xs = cols.map((_, i) => left + cols.slice(0, i).reduce((s, x) => s + x, 0));

  const box = (x: number, top: number, width: number, height: number, fill?: string) => { if (fill) doc.rect(x, top, width, height).fill(fill); doc.rect(x, top, width, height).lineWidth(0.4).stroke("#888"); doc.fillColor("#000"); };
  const cells = (texts: string[], bold: boolean, align: (i: number) => "left" | "right" | "center") => {
    const ls = texts.map((t, i) => w.lines(t, cols[i] - pad * 2, size, bold)), height = Math.max(1, ...ls.map((l) => l.length)) * size * 1.45 + pad * 1.5;
    return { height, draw: (top: number, fill?: string) => ls.forEach((l, i) => { box(xs[i], top, cols[i], height, fill); w.put(l, xs[i] + pad, top + pad * 0.7, cols[i] - pad * 2, size, align(i)); }) };
  };
  const heading = () => {
    const groups: { label: string; from: number; count: number }[] = [];
    out.cols.forEach((c, i) => { const label = c.group ? c.group[lang === "bn" ? 1 : 0] : "", last = groups.at(-1); if (last && label && last.label === label) last.count++; else groups.push({ label, from: i, count: 1 }); });
    if (groups.some((g) => g.label)) {
      const ls = groups.map((g) => w.lines(g.label, cols.slice(g.from, g.from + g.count).reduce((s, x) => s + x, 0) - pad * 2, size, true)), height = Math.max(...ls.map((l) => l.length)) * size * 1.45 + pad * 1.5;
      groups.forEach((g, i) => { const width = cols.slice(g.from, g.from + g.count).reduce((s, x) => s + x, 0); box(xs[g.from], y, width, height, "#eee"); w.put(ls[i], xs[g.from] + pad, y + pad * 0.7, width - pad * 2, size, "center"); });
      y += height;
    }
    const r = cells(out.cols.map((c) => pick(c)), true, (i) => (form ? "center" : right(out.cols[i].kind) ? "right" : "left"));
    r.draw(y, "#eee"); y += r.height;
    if (form) { const m = cells(out.cols.map((_, i) => `(${(i + 1).toLocaleString("bn-BD")})`), false, () => "center"); m.draw(y); y += m.height; }
  };
  heading();
  const side = (i: number) => (right(out.cols[i].kind) ? "right" as const : "left" as const);
  for (const [i, r] of out.rows.slice(0, PDF_ROWS).entries()) {
    const c = cells(r.map((v, j) => show(v, out.cols[j].kind)), false, side);
    if (y + c.height > bottom) { doc.addPage(); y = 28; heading(); await breathe(); }
    c.draw(y); y += c.height;
    if (i % 200 === 199) await breathe();
  }
  if (!out.rows.length) y = w.text(lang === "bn" ? "এই সময়ে কিছু নেই" : "Nothing in this period", left, y + 8, wide, 9, { align: "center" }) + 8;
  if (out.totals) {
    const c = cells(out.totals.map((v, j) => show(v, out.cols[j].kind)), true, side);
    if (y + c.height > bottom) { doc.addPage(); y = 28; heading(); }
    c.draw(y, "#f5f5f5"); y += c.height;
  }
  const notes = [form?.foot, out.note && pick(out.note)].filter((x): x is string => !!x);
  for (const t of notes) {
    const ls = w.lines(t, wide, 8);
    if (y + ls.length * 12 + 8 > bottom) { doc.addPage(); y = 28; }
    y = w.put(ls, left, y + 8, wide, 8);
  }
  const { count } = doc.bufferedPageRange();
  for (let i = 0; i < count; i++) { doc.switchToPage(i); doc.page.margins.bottom = 0; w.text(`${i + 1} / ${count}`, left, doc.page.height - 30, wide, 7.5, { align: "right" }); w.text(brandName(), left, doc.page.height - 30, wide, 7.5); }
  doc.end();
  await done;
  return Buffer.concat(chunks);
}

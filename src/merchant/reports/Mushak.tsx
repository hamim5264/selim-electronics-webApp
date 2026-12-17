// NBR's VAT forms on paper: the heading every Mushak form has, its columns in the official order with their numbers, and
// the shop's details. Used for the registers (6.1, 6.2, 6.2.1, 6.10, workings of 9.1) and for one note or transfer.
import { DHAKA, type MushakForm, type RCell, type RCol, type ReportOut } from "@devengine/core/reports/kit";
import type { MushakDoc } from "@devengine/core/reports/vat";
import { printNode } from "../kit";

type Head = { bn: string; value: string }[];
type Sheet = { form: MushakForm; head: Head; right?: Head; cols: RCol[]; rows: RCell[][]; totals?: RCell[]; note?: string; sign?: boolean };

const bnNo = (n: number) => `(${n.toLocaleString("bn-BD", { useGrouping: false })})`;
const ISO = /^\d{4}-\d{2}-\d{2}/;
const dmy = (v: string, time = false) => { const d = v.length > 10 ? new Date(Date.parse(v) + DHAKA).toISOString() : v; return `${d.slice(0, 10).split("-").reverse().join("/")}${time && v.length > 10 ? ` ${d.slice(11, 16)}` : ""}`; };
const show = (v: RCell, kind: RCol["kind"]) => {
  if (v === null || v === "") return "";
  if (typeof v === "string") return (kind === "date" || kind === "datetime") && ISO.test(v) ? dmy(v, kind === "datetime") : v;
  return kind === "money" ? (v / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : v.toLocaleString("en-US", { maximumFractionDigits: 3 });
};
const number = (k: RCol["kind"]) => k === "money" || k === "num" || k === "pct";

function MushakSheet({ form, head, right, cols, rows, totals, note, sign }: Sheet) {
  const size = cols.length > 18 ? "6.6px" : cols.length > 12 ? "8px" : "10px", line = "0.6px solid #333";
  const cell: React.CSSProperties = { border: line, padding: "2px 3px", verticalAlign: "top", overflowWrap: "anywhere" };
  const groups: { label: string; span: number }[] = [];
  for (const c of cols) { const label = c.group?.[1] ?? "", last = groups.at(-1); if (last && label && last.label === label) last.span++; else groups.push({ label, span: 1 }); }
  const lines = (xs: Head) => xs.map(h => <div key={h.bn}>{h.bn}: <b>{h.value || "—"}</b></div>);
  return (
    <div lang="bn" style={{ fontFamily: "'Noto Sans Bengali', 'Hind Siliguri', Geist, system-ui, sans-serif", fontSize: "11px", lineHeight: 1.5, color: "#000", width: "100%" }}>
      <div style={{ textAlign: "right", fontWeight: 700 }}>মূসক-{form.no}</div>
      <div style={{ textAlign: "center" }}>
        <div>গণপ্রজাতন্ত্রী বাংলাদেশ সরকার</div>
        <div>জাতীয় রাজস্ব বোর্ড</div>
        <div style={{ fontSize: "14px", fontWeight: 700, margin: "4px 0 1px" }}>{form.title[1]}</div>
        <div style={{ fontSize: "9px" }}>[{form.rule}]</div>
      </div>
      <div style={{ display: "flex", justifyContent: "space-between", gap: "24px", margin: "10px 0" }}><div>{lines(head)}</div>{right && <div>{lines(right)}</div>}</div>
      <table style={{ width: "calc(100% - 1px)", borderCollapse: "collapse", fontSize: size, lineHeight: 1.35 }}>
        <thead>
          {groups.some(g => g.label) && <tr>{groups.map((g, i) => <th key={i} colSpan={g.span} style={{ ...cell, background: "#eee", textAlign: "center" }}>{g.label}</th>)}</tr>}
          <tr>{cols.map((c, i) => <th key={i} style={{ ...cell, background: "#eee", textAlign: "center", fontWeight: 600 }}>{c.bn}</th>)}</tr>
          <tr>{cols.map((_, i) => <th key={i} style={{ ...cell, textAlign: "center", fontWeight: 400 }}>{bnNo(i + 1)}</th>)}</tr>
        </thead>
        <tbody>
          {rows.map((r, i) => <tr key={i} style={{ breakInside: "avoid" }}>{r.map((v, j) => <td key={j} style={{ ...cell, whiteSpace: number(cols[j]?.kind) || cols[j]?.kind === "date" ? "nowrap" : undefined, textAlign: number(cols[j]?.kind) ? "right" : "left" }}>{show(v, cols[j]?.kind)}</td>)}</tr>)}
          {!rows.length && <tr><td colSpan={cols.length} style={{ ...cell, textAlign: "center", padding: "10px" }}>এই সময়ে কিছু নেই</td></tr>}
          {totals && <tr>{totals.map((v, j) => <td key={j} style={{ ...cell, fontWeight: 700, background: "#f5f5f5", textAlign: number(cols[j]?.kind) ? "right" : "left" }}>{show(v, cols[j]?.kind)}</td>)}</tr>}
        </tbody>
      </table>
      {form.foot && <p style={{ marginTop: "8px", fontSize: "9px" }}>{form.foot}</p>}
      {note && <p style={{ marginTop: "6px", fontSize: "9px" }}>{note}</p>}
      {sign && (
        <div style={{ marginTop: "40px", width: "70mm" }}>
          {["দায়িত্বপ্রাপ্ত ব্যক্তির নাম", "পদবি", "স্বাক্ষর", "সিল"].map(x => <div key={x} style={{ marginTop: "8px" }}>{x}: ........................................</div>)}
        </div>
      )}
    </div>
  );
}

export type FormShop = { name: string; bin: string; address: string };
/** A register or the monthly workings, for the days and branches on the screen. */
export function printRegister(out: ReportOut, shop: FormShop, period: string) {
  printNode(<MushakSheet form={out.form!} cols={out.cols} rows={out.rows} totals={out.totals} note={out.note?.bn} head={[{ bn: "প্রতিষ্ঠানের নাম", value: shop.name }, { bn: "ঠিকানা", value: shop.address }, { bn: "বিআইএন", value: shop.bin }, { bn: "সময়কাল", value: period }]} />,
    out.cols.length > 13 ? "A3 landscape" : out.cols.length > 6 ? "A4 landscape" : "A4", "10mm");
}
/** One credit note, debit note or transfer. */
export function printMushakDoc(d: MushakDoc) {
  printNode(<MushakSheet form={d.form} cols={d.cols} rows={d.rows} totals={d.totals} sign head={d.head.map(h => ({ bn: h.bn, value: h.value }))}
    right={[{ bn: "নম্বর", value: d.number }, { bn: "ইস্যুর তারিখ ও সময়", value: dmy(d.at, true) }]} />, d.cols.length > 6 ? "A4 landscape" : "A4", "12mm");
}

// Shared bits for the inventory and purchases modules: labels, status tones, printable A4 documents.
import { memberBranches } from "../../data/shop/team";
import { useActor } from "../access";
import { useEffect, useState } from "react";
import { useEntitlement } from "../../entitlements";
import { useLocale } from "../../i18n";
import { formatDate, formatMoney, formatNumber, toAsciiDigits } from "../../i18n/format";
import type { CountStatus, MovementReason, PoStatus, SerialStatus, ShopSettings, TransferStatus } from "../../data/shop/types";
import type { Tone } from "../../ui/Display";
import { Select } from "../../ui/Form";
import { Tabs, branchLabel, useMerchantNav } from "../kit";
import { brand } from "../../brand";

type Pair = [string, string];
export const REASON: Record<MovementReason, Pair> = {
  opening: ["Opening stock", "শুরুর স্টক"], sale: ["Sale", "বিক্রি"], return: ["Customer return", "গ্রাহক ফেরত"], grn: ["Purchase received", "ক্রয় গ্রহণ"],
  transfer_out: ["Transfer out", "ট্রান্সফার পাঠানো"], transfer_in: ["Transfer in", "ট্রান্সফার গ্রহণ"], transfer_loss: ["Lost in transit", "পথে হারানো"],
  damaged: ["Damaged", "নষ্ট"], lost: ["Lost", "হারানো"], found: ["Found", "পাওয়া গেছে"], expired: ["Expired", "মেয়াদোত্তীর্ণ"],
  internal_use: ["Internal use", "নিজস্ব ব্যবহার"], correction: ["Correction", "সংশোধন"], count: ["Stock count", "স্টক গণনা"], void: ["Sale voided", "বিক্রি বাতিল"],
  supplier_return: ["Returned to supplier", "সরবরাহকারীকে ফেরত"], service: ["Repair or claim", "মেরামত বা ক্লেইম"],
};
export const TRANSFER_STATUS: Record<TransferStatus, [string, string, Tone]> = {
  draft: ["Draft", "খসড়া", "neutral"], sent: ["In transit", "পথে আছে", "warning"], received: ["Received", "গৃহীত", "success"],
  partially_received: ["Partly received", "আংশিক গৃহীত", "danger"], cancelled: ["Cancelled", "বাতিল", "neutral"],
};
export const COUNT_STATUS: Record<CountStatus, [string, string, Tone]> = {
  counting: ["Counting", "গণনা চলছে", "warning"], submitted: ["Awaiting approval", "অনুমোদনের অপেক্ষায়", "brand"], approved: ["Approved", "অনুমোদিত", "success"], cancelled: ["Cancelled", "বাতিল", "neutral"],
};
export const PO_STATUS: Record<PoStatus, [string, string, Tone]> = {
  draft: ["Draft", "খসড়া", "neutral"], ordered: ["Ordered", "অর্ডার করা", "brand"], partially_received: ["Partly received", "আংশিক গৃহীত", "warning"],
  received: ["Received", "গৃহীত", "success"], closed: ["Closed", "বন্ধ", "dark"], cancelled: ["Cancelled", "বাতিল", "neutral"],
};
export const SERIAL_STATUS: Record<SerialStatus, [string, string, Tone]> = {
  in_stock: ["In stock", "স্টকে", "success"], sold: ["Sold", "বিক্রিত", "neutral"], returned: ["Returned", "ফেরত", "brand"], defective: ["Defective", "ত্রুটিপূর্ণ", "danger"], picked: ["Packed for an order", "অর্ডারে প্যাকড", "brand"], in_service: ["In a repair", "মেরামতে ব্যবহৃত", "warning"], in_transfer: ["In transfer", "ট্রান্সফারে", "warning"],
};

export const isStocked = (p: { kind: string; trackStock: boolean; archivedAt?: string | null }) => !p.archivedAt && p.trackStock && !["variant_parent", "bundle", "service"].includes(p.kind);

/** A4 document for the print root: transfer note, PO, GRN, count variance. */
export function PrintDoc({ shop, title, subtitle, meta, columns, rows, totals, notes, signatures }: {
  shop: { name: string; address: string; bin?: string };
  title: string; subtitle?: string; meta: [string, string][];
  columns: { header: string; right?: boolean }[]; rows: (string | number)[][]; totals?: (string | number)[]; notes?: string; signatures?: string[];
}) {
  return (
    <div style={{ fontFamily: "Inter, Arial, sans-serif", fontSize: "11px", color: "#000", width: "100%" }}>
      <div style={{ display: "flex", justifyContent: "space-between", borderBottom: "2px solid #000", paddingBottom: "8px", marginBottom: "10px" }}>
        <div>
          <div style={{ fontSize: "16px", fontWeight: 700 }}>{shop.name}</div>
          <div>{shop.address}</div>
          {shop.bin && <div>BIN: {shop.bin}</div>}
        </div>
        <div style={{ textAlign: "right" }}>
          <div style={{ fontSize: "15px", fontWeight: 700 }}>{title}</div>
          {subtitle && <div>{subtitle}</div>}
        </div>
      </div>
      <table style={{ width: "100%", marginBottom: "10px" }}>
        <tbody>
          {chunk(meta, 2).map((pair, i) => (
            <tr key={i}>{pair.map(([k, v]) => <td key={k} style={{ padding: "2px 0", width: "50%" }}><b>{k}:</b> {v}</td>)}</tr>
          ))}
        </tbody>
      </table>
      <table style={{ width: "100%", borderCollapse: "collapse" }}>
        <thead>
          <tr>{columns.map(c => <th key={c.header} style={{ textAlign: c.right ? "right" : "left", borderBottom: "1px solid #000", padding: "4px", background: "#eee" }}>{c.header}</th>)}</tr>
        </thead>
        <tbody>
          {rows.map((r, i) => <tr key={i}>{r.map((v, j) => <td key={j} style={{ textAlign: columns[j]?.right ? "right" : "left", borderBottom: "1px solid #ddd", padding: "4px" }}>{v}</td>)}</tr>)}
        </tbody>
        {totals && (
          <tfoot>
            <tr>{totals.map((v, j) => <td key={j} style={{ textAlign: columns[j]?.right ? "right" : "left", borderTop: "1.5px solid #000", padding: "4px", fontWeight: 700 }}>{v}</td>)}</tr>
          </tfoot>
        )}
      </table>
      {notes && <p style={{ marginTop: "10px" }}>{notes}</p>}
      {signatures && (
        <div style={{ display: "flex", gap: "24px", marginTop: "48px" }}>
          {signatures.map(s => <div key={s} style={{ flex: 1, borderTop: "1px solid #000", paddingTop: "4px", textAlign: "center" }}>{s}</div>)}
        </div>
      )}
      <div style={{ marginTop: "18px", fontSize: "9px", color: "#555" }}>Printed {formatDate(new Date(), { time: true })} · {brand.name}</div>
    </div>
  );
}
function chunk<T>(xs: T[], n: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < xs.length; i += n) out.push(xs.slice(i, i + n));
  return out;
}
export const pm = (p: number) => formatMoney(p);
export const pn = (n: number) => formatNumber(n, { decimals: Number.isInteger(n) ? 0 : 3 });
export const isoDay = (iso?: string | null) => (iso ? iso.slice(0, 10) : "");

// ── small shared UI ─────────────────────────────────────────────────────────────
/** Shop identity for printed documents. */
export function docShop(s: ShopSettings, bn = false) {
  const a = s.address;
  return { name: bn ? s.nameBn || s.nameEn : s.nameEn, address: [a.area, a.upazila, a.district].filter(Boolean).join(", "), bin: s.vat.bin };
}

/** Compact taka input for table rows; value is paisa. */
export function TakaInput({ paisa, onChange, label, className = "" }: { paisa: number; onChange: (p: number) => void; label: string; className?: string }) {
  const [text, setText] = useState(String(paisa / 100));
  useEffect(() => setText(String(paisa / 100)), [paisa]);
  return (
    <span className={`inline-flex h-10 items-center rounded-xl border border-neutral-200 bg-white px-2.5 focus-within:border-black ${className}`}>
      <span className="text-[13px] font-semibold text-neutral-500">৳</span>
      <input aria-label={label} inputMode="decimal" value={text}
        onChange={e => { const v = toAsciiDigits(e.target.value).replace(/[^0-9.]/g, ""); setText(v); const n = Number(v); if (v !== "" && !Number.isNaN(n)) onChange(Math.round(n * 100)); }}
        onBlur={() => setText(String(paisa / 100))}
        className="w-full min-w-0 bg-transparent pl-1 text-right text-[14px] font-semibold tabular-nums outline-none" />
    </span>
  );
}

export type InvSection = "stock" | "movements" | "adjustments" | "transfers" | "counts" | "serials" | "batches";
/** Section tabs shown on every inventory list screen. */
export function InventoryTabs({ value }: { value: InvSection }) {
  const { tr } = useLocale();
  const { go } = useMerchantNav();
  const { can } = useEntitlement();
  const tabs: { value: InvSection; label: string }[] = [
    { value: "stock", label: tr("Stock", "স্টক") },
    { value: "movements", label: tr("Movements", "চলাচল") },
    { value: "adjustments", label: tr("Adjustments", "সমন্বয়") },
    { value: "transfers", label: tr("Transfers", "ট্রান্সফার") },
    { value: "counts", label: tr("Counts", "গণনা") },
  ];
  if (can("pack.electronics")) tabs.push({ value: "serials", label: tr("Serials / IMEI", "সিরিয়াল / IMEI") });
  if (can("pack.pharmacy")) tabs.push({ value: "batches", label: tr("Batches & expiry", "ব্যাচ ও মেয়াদ") });
  return <Tabs value={value} onChange={v => go(v === "stock" ? "inventory" : `inventory/${v}`)} tabs={tabs} />;
}

/** Branch picker used by forms. It offers the branches the person works in; `anyBranch` offers all (both ends of a transfer). */
export function BranchSelect({ label, value, onChange, exclude, anyBranch }: { label: string; value: string; onChange: (v: string) => void; exclude?: string; anyBranch?: boolean }) {
  const { bn } = useLocale();
  const { branches } = useMerchantNav();
  const { member } = useActor();
  const mine = memberBranches(member, branches.map(b => b.id));
  return <Select label={label} value={value} onChange={onChange} options={branches.filter(b => b.id !== exclude && (anyBranch || mine.includes(b.id))).map(b => ({ value: b.id, label: branchLabel(b, bn) }))} />;
}

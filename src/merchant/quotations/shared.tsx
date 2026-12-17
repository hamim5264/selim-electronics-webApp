// Shared by quotations, challans and statements: labels, the A4 papers, and a search that waits until typing stops.
import { useEffect, useState } from "react";
import type { ChallanView, QuotationView } from "@devengine/contracts/quotations";
import type { QuoteStatus } from "@devengine/core/quotes";
import type { ShopSettings } from "../../data/shop/types";
import { useLocale } from "../../i18n";
import { formatDate, formatMoney, formatNumber } from "../../i18n/format";
import { StatusBadge, type Tone } from "../../ui/Display";
import { Tabs, useMerchantNav } from "../kit";
import { docShop } from "../inventory/shared";

export const QUOTE_LABEL: Record<QuoteStatus, [string, string, Tone]> = {
  draft: ["Draft", "খসড়া", "neutral"], sent: ["Sent", "পাঠানো", "brand"], accepted: ["Accepted", "গৃহীত", "success"], refused: ["Refused", "প্রত্যাখ্যাত", "danger"], converted: ["Sold", "বিক্রি হয়েছে", "dark"], expired: ["Expired", "মেয়াদ শেষ", "warning"],
};
export function QuoteBadge({ status }: { status: QuoteStatus }) {
  const { tr } = useLocale(), [en, bn, tone] = QUOTE_LABEL[status];
  return <StatusBadge tone={tone}>{tr(en, bn)}</StatusBadge>;
}
export function QuoteTabs({ value }: { value: "quotations" | "challans" }) {
  const { tr } = useLocale(), { go } = useMerchantNav();
  return <Tabs value={value} onChange={v => go(v === "challans" ? "quotations/challans" : "quotations")} tabs={[{ value: "quotations", label: tr("Quotations", "কোটেশন") }, { value: "challans", label: tr("Delivery challans", "ডেলিভারি চালান") }]} />;
}
export function useTyped(q: string): string {
  const [typed, setTyped] = useState(q);
  useEffect(() => { const id = setTimeout(() => setTyped(q.trim()), 300); return () => clearTimeout(id); }, [q]);
  return typed;
}

// ── A4 papers: printNode(node, "A4", "12mm"); the print window also saves them as PDF ──
const cell = "border border-black px-1.5 py-1 align-top", right = `${cell} text-right tabular-nums`;
const qty = (n: number) => formatNumber(n, { decimals: Number.isInteger(n) ? 0 : 3 });

function Head({ settings, branch, title, number, rows }: { settings: ShopSettings; branch: string; title: string; number: string; rows: [string, string][] }) {
  const shop = docShop(settings);
  return (
    <div className="flex items-start justify-between gap-6 border-b-2 border-black pb-3">
      <div className="flex items-start gap-3">
        {settings.logo && <img src={settings.logo} alt="" className="max-h-16 max-w-28 object-contain" />}
        <div><div className="text-[17px] font-bold">{shop.name}</div>{settings.nameBn && settings.nameBn !== settings.nameEn && <div className="text-[12px]">{settings.nameBn}</div>}<div>{branch}{shop.address ? `, ${shop.address}` : ""}</div><div>{settings.phone}</div>{shop.bin && <div>BIN: {shop.bin}</div>}</div>
      </div>
      <div className="text-right"><div className="text-[16px] font-bold">{title}</div><div className="font-mono font-bold">{number}</div>{rows.map(([k, v]) => <div key={k}>{k}: {v}</div>)}</div>
    </div>
  );
}
const Paper = ({ children }: { children: React.ReactNode }) => <div className="bg-white text-black" style={{ width: "186mm", fontSize: "11px", lineHeight: 1.45, fontFamily: "Geist, 'Noto Sans Bengali', 'Hind Siliguri', system-ui, sans-serif" }}>{children}</div>;
const Signatures = ({ names }: { names: string[] }) => <div className="mt-16 flex gap-8">{names.map(s => <div key={s} className="flex-1 border-t border-black pt-1 text-center">{s}</div>)}</div>;

export function QuotePaper({ q, settings, branch }: { q: QuotationView; settings: ShopSettings; branch: string }) {
  const m = (p: number) => formatMoney(p, { symbol: false }), off = q.lines.some(l => l.lineDiscount > 0);
  const sums: [string, number][] = [["Subtotal", q.subtotal], ...(q.discountTotal ? [["Discount", -q.discountTotal] as [string, number]] : []), ...(q.sdTotal ? [["SD", q.sdTotal] as [string, number]] : []), ...(q.vatTotal ? [[q.lines.every(l => l.inclusive || !l.vatRate) ? "VAT (included in the prices)" : "VAT", q.vatTotal] as [string, number]] : []), ...(q.rounding ? [["Rounding", q.rounding] as [string, number]] : [])];
  return (
    <Paper>
      <Head settings={settings} branch={branch} title="Quotation · কোটেশন" number={q.number} rows={[["Date", formatDate(q.createdAt)], ["Valid until", formatDate(q.validUntil)]]} />
      <div className="mt-3"><div>To: <b>{q.name}</b>{q.phone ? ` · ${q.phone}` : ""}</div>{q.address && <div>{q.address}</div>}</div>
      <table className="mt-3 w-full border-collapse">
        <thead><tr className="bg-neutral-100">{["No.", "Description", "Quantity", "Unit price", ...(off ? ["Discount"] : []), "Amount"].map((h, i) => <th key={h} className={`border border-black px-1.5 py-1 font-semibold ${i < 2 ? "text-left" : "text-right"}`}>{h}</th>)}</tr></thead>
        <tbody>{q.lines.map((l, i) => <tr key={l.pos}><td className={cell}>{i + 1}</td><td className={cell}>{l.name}</td><td className={right}>{qty(l.qty)}</td><td className={right}>{m(l.unitPrice)}</td>{off && <td className={right}>{l.lineDiscount ? m(l.lineDiscount) : ""}</td>}<td className={right}>{m(Math.round(l.qty * l.unitPrice) - l.lineDiscount)}</td></tr>)}</tbody>
      </table>
      <div className="ml-auto mt-2 w-[80mm]">{sums.map(([k, v]) => <div key={k} className="flex justify-between"><span>{k}</span><span className="tabular-nums">{m(v)}</span></div>)}<div className="mt-1 flex justify-between border-t border-black pt-1 text-[14px] font-bold"><span>Total</span><span className="tabular-nums">{formatMoney(q.total)}</span></div></div>
      {q.note && <p className="mt-4 whitespace-pre-line">{q.note}</p>}
      {q.terms && <div className="mt-4"><b>Terms · শর্ত</b><p className="whitespace-pre-line">{q.terms}</p></div>}
      <Signatures names={[`For ${settings.nameEn}`, "Accepted by the customer"]} />
      <p className="mt-6 text-[8.5px] text-neutral-600">A price offer, not a bill and not a tax invoice (Mushak-6.3).</p>
    </Paper>
  );
}

export function ChallanPaper({ c, settings, branch }: { c: ChallanView; settings: ShopSettings; branch: string }) {
  return (
    <Paper>
      <Head settings={settings} branch={branch} title="Delivery challan · ডেলিভারি চালান" number={c.number} rows={[["Date", formatDate(c.at, { time: true })], [c.saleId ? "Invoice" : "Quotation", c.from]]} />
      {c.cancelledAt && <div className="mt-2 text-center text-[14px] font-bold">CANCELLED · বাতিল</div>}
      <div className="mt-3 grid grid-cols-2 gap-6">
        <div><div>Delivered to: <b>{c.name}</b>{c.phone ? ` · ${c.phone}` : ""}</div><div>{c.address}</div></div>
        <div className="text-right"><div>Vehicle: {c.vehicle || "—"}</div><div>Driver: {[c.driver, c.driverPhone].filter(Boolean).join(" · ") || "—"}</div></div>
      </div>
      <table className="mt-3 w-full border-collapse">
        <thead><tr className="bg-neutral-100"><th className="border border-black px-1.5 py-1 text-left">No.</th><th className="border border-black px-1.5 py-1 text-left">Description</th><th className="border border-black px-1.5 py-1 text-right">Quantity</th></tr></thead>
        <tbody>{c.lines.map((l, i) => <tr key={l.pos}><td className={cell}>{i + 1}</td><td className={cell}>{l.name}{l.serialNos.length > 0 && <div className="font-mono text-[9px]">IMEI/SN: {l.serialNos.join(", ")}</div>}</td><td className={right}>{qty(l.qty)}</td></tr>)}</tbody>
      </table>
      {c.note && <p className="mt-3 whitespace-pre-line">{c.note}</p>}
      <p className="mt-6">Received the goods above complete and in good condition. · উপরের পণ্য বুঝে পেলাম।</p>
      <Signatures names={["Prepared by", "Driver", "Received by (name, signature, date)"]} />
      <p className="mt-6 text-[8.5px] text-neutral-600">A delivery paper of the shop. Not a Mushak form: the tax invoice (Mushak-6.3) is given separately. · এটি মূসক ফরম নয়।</p>
    </Paper>
  );
}

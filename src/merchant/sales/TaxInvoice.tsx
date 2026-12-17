// A4 tax invoice in the Mushak-6.3 layout (VAT & SD Act 2012, rule 40). Pure: printed through printNode(node, "A4", "12mm").
import { packText } from "@devengine/core/packs";
import { formatDate, formatMoney, formatNumber } from "../../i18n/format";
import type { Sale, ShopDb, ShopSettings } from "../../data/shop/types";
import { lineSerials } from "../../data/shop/useSales";
import { tenderLabel } from "./Receipt";
import { brand } from "../../brand";

type Props = { sale: Sale; db: Pick<ShopDb, "products" | "customers" | "serials" | "batches" | "units">; settings: ShopSettings; branchName: string; cashier: string };

export default function TaxInvoice({ sale, db, settings, branchName, cashier }: Props) {
  const m = (p: number) => formatMoney(p, { symbol: false });
  const n = (x: number) => formatNumber(x);
  const customer = db.customers.find(c => c.id === sale.customerId);
  const vatReg = settings.vat.status === "vat";
  const addr = [settings.address.area, settings.address.upazila, settings.address.district].filter(Boolean).join(", ");
  const a = customer?.addresses?.[0];
  const buyerAddress = a ? [a.line, a.area, a.district].filter(Boolean).join(", ") : "";
  const td = "border border-black px-1.5 py-1 align-top";
  const tdr = `${td} text-right tabular-nums`;
  // the columns of NBR's form (nbr.gov.bd, read 16 Dec 2026), in its order; a shop without VAT gets the same table in English only
  const head: [string, string][] = [["Sl", "ক্রমিক"], ["Description", "পণ্য বা সেবার বর্ণনা"], ["Unit", "সরবরাহের একক"], ["Quantity", "পরিমাণ"], ["Unit price without tax", "একক মূল্য (কর ব্যতীত)"], ["Value without tax", "মোট মূল্য (কর ব্যতীত)"], ["SD", "সম্পূরক শুল্কের পরিমাণ"], ["VAT rate", "মূসকের হার"], ["VAT", "মূসকের পরিমাণ"], ["Value with all taxes", "সকল শুল্ক ও করসহ মূল্য"]];
  const L = ({ en, bn: t }: { en: string; bn: string }) => (vatReg ? <>{t} <span className="text-[8.5px] text-neutral-600">({en})</span></> : <>{en}</>);
  const base = (l: Sale["lines"][number]) => l.total - l.vatAmount - l.sdAmount;
  return (
    <div className="bg-white text-black" style={{ width: "186mm", fontSize: "10.5px", lineHeight: 1.4, fontFamily: "Geist, 'Noto Sans Bengali', 'Hind Siliguri', system-ui, sans-serif" }}>
      {vatReg && <div className="text-right text-[11px] font-bold">মূসক-৬.৩</div>}
      <div className="text-center">
        {vatReg && <div className="text-[11px]">গণপ্রজাতন্ত্রী বাংলাদেশ সরকার<br />জাতীয় রাজস্ব বোর্ড</div>}
        <div className="mt-1 text-[16px] font-bold">{vatReg ? "কর চালানপত্র · Tax Invoice" : "Invoice"}</div>
        {vatReg && <div className="text-[9.5px]">[বিধি ৪০ এর উপ-বিধি (১) এর দফা (গ) ও দফা (চ) দ্রষ্টব্য]</div>}
      </div>

      <div className="mt-3 border-y border-black py-2 text-center">
        <div className="text-[14px] font-bold">{vatReg ? settings.business?.legalName || settings.nameEn : settings.nameEn}</div>
        {vatReg && <div><L en="BIN" bn="নিবন্ধিত ব্যক্তির বিআইএন" />: <b>{settings.vat.bin || "—"}</b></div>}
        <div><L en="Issued from" bn="চালানপত্র ইস্যুর ঠিকানা" />: {branchName}{addr ? `, ${addr}` : ""} · {settings.phone}</div>
      </div>
      <div className="mt-2 grid grid-cols-2 gap-6">
        <div>
          <div><L en="Buyer" bn="ক্রেতার নাম" />: <b>{customer?.nameEn ?? sale.customerName ?? "Walk-in customer"}</b>{customer ? ` · ${customer.phone}` : ""}</div>
          {(vatReg || customer?.taxId) && <div><L en="Buyer's BIN" bn="ক্রেতার বিআইএন" />: {customer?.taxId || "—"}</div>}
          <div><L en="Buyer's address" bn="ক্রেতার ঠিকানা" />: {buyerAddress || "—"}</div>
          <div><L en="Delivered to" bn="সরবরাহের গন্তব্যস্থল" />: {sale.orderId ? buyerAddress || "Customer's address" : "Over the counter"}</div>
        </div>
        <div className="text-right">
          <div><L en="Invoice no" bn="চালানপত্র নম্বর" />: <b className="font-mono">{sale.invoiceNo}</b></div>
          <div><L en="Issued" bn="ইস্যুর তারিখ ও সময়" />: {formatDate(sale.createdAt, { time: true })}</div>
          <div>Cashier: {cashier}</div>
          {sale.status === "void" && <div className="font-bold">VOID · বাতিল</div>}
        </div>
      </div>

      <table className="mt-3 w-full border-collapse text-[9.5px]">
        <thead>
          <tr className="bg-neutral-100">{head.map(([en, t], i) => <th key={en} className={`border border-black px-1.5 py-1 font-semibold ${i < 3 ? "text-left" : "text-right"}`}>{vatReg ? <>{t}<div className="text-[8px] font-normal">{en}</div></> : en}</th>)}</tr>
        </thead>
        <tbody>
          {sale.lines.map((l, i) => {
            const serials = lineSerials(db, l).map(s => s.serial).filter(Boolean);
            const batches = (l.batchAllocations ?? []).map(x => ({ no: db.batches.find(b => b.id === x.batchId)?.batchNo ?? x.batchNo, exp: db.batches.find(b => b.id === x.batchId)?.expiryDate })).filter(b => b.no);
            return (
              <tr key={i}>
                <td className={td}>{n(i + 1)}</td>
                <td className={td}>
                  {l.nameSnapshot}
                  {l.pack && <div className="text-[9px]">{packText(l.qty, l.pack, db.units.find(u => u.id === l.unitId)?.name ?? "")}</div>}
                  {serials.length > 0 && <div className="font-mono text-[9px]">IMEI/SN: {serials.join(", ")}</div>}
                  {batches.length > 0 && <div className="text-[9px]">Batch: {batches.map(b => `${b.no}${b.exp ? ` (exp ${formatDate(b.exp)})` : ""}`).join(", ")}</div>}
                  {(l.discount + l.cartDiscount) > 0 && <div className="text-[9px]">After discount of {m(l.discount + l.cartDiscount)}</div>}
                  {(l.returnedQty ?? 0) > 0 && <div className="text-[9px]">Returned: {n(l.returnedQty ?? 0)}</div>}
                </td>
                <td className={td}>{db.units.find(u => u.id === l.unitId)?.name ?? ""}</td>
                <td className={tdr}>{n(l.qty)}</td>
                <td className={tdr}>{m(l.qty ? Math.round(base(l) / l.qty) : 0)}</td>
                <td className={tdr}>{m(base(l))}</td>
                <td className={tdr}>{m(l.sdAmount)}</td>
                <td className={tdr}>{n(l.vatRate)}%</td>
                <td className={tdr}>{m(l.vatAmount)}</td>
                <td className={tdr}>{m(l.total)}</td>
              </tr>
            );
          })}
          <tr className="font-bold">
            <td className={td} colSpan={5}><L en="Total" bn="সর্বমোট" /></td>
            <td className={tdr}>{m(sale.lines.reduce((s, l) => s + base(l), 0))}</td>
            <td className={tdr}>{m(sale.sdTotal)}</td>
            <td className={td} />
            <td className={tdr}>{m(sale.vatTotal)}</td>
            <td className={tdr}>{m(sale.lines.reduce((s, l) => s + l.total, 0))}</td>
          </tr>
        </tbody>
      </table>

      <div className="mt-3 flex justify-end">
        <table className="border-collapse" style={{ width: "80mm" }}>
          <tbody>
            <tr><td className={td}>Subtotal</td><td className={tdr}>{m(sale.subtotal)}</td></tr>
            {sale.discountTotal > 0 && <tr><td className={td}>Discount</td><td className={tdr}>-{m(sale.discountTotal)}</td></tr>}
            {sale.sdTotal > 0 && <tr><td className={td}>Supplementary duty</td><td className={tdr}>{m(sale.sdTotal)}</td></tr>}
            <tr><td className={td}>VAT</td><td className={tdr}>{m(sale.vatTotal)}</td></tr>
            {!!sale.deliveryCharge && <tr><td className={td}>Delivery charge</td><td className={tdr}>{m(sale.deliveryCharge)}</td></tr>}
            {sale.rounding !== 0 && <tr><td className={td}>Rounding</td><td className={tdr}>{m(sale.rounding)}</td></tr>}
            <tr className="font-bold"><td className={td}>Total payable (BDT)</td><td className={tdr}>{m(sale.total)}</td></tr>
            {sale.payments.map((p, i) => (
              <tr key={i}><td className={td}>Paid · {tenderLabel(p.method, false)}{p.trxId ? ` (${p.trxId})` : ""}</td><td className={tdr}>{m(p.amount)}</td></tr>
            ))}
          </tbody>
        </table>
      </div>

      {vatReg ? (
        <>
          <div className="mt-10 w-[80mm] space-y-2.5">{["প্রতিষ্ঠান কর্তৃপক্ষের দায়িত্বপ্রাপ্ত ব্যক্তির নাম", "পদবি", "স্বাক্ষর", "সিল"].map(x => <div key={x}>{x}: ..............................</div>)}</div>
          <div className="mt-5 text-[9px]">* উৎসে কর্তনযোগ্য সরবরাহের ক্ষেত্রে ফরমটি সমন্বিত কর চালানপত্র ও উৎসে কর কর্তন সনদপত্র হিসাবে বিবেচিত হইবে এবং উহা উৎসে কর কর্তনযোগ্য সরবরাহের ক্ষেত্রে প্রযোজ্য হইবে।</div>
        </>
      ) : (
        <div className="mt-14 grid grid-cols-2 gap-10 text-[10px]"><div className="border-t border-black pt-1">Signature</div><div className="border-t border-black pt-1 text-right">Seal</div></div>
      )}
      <div className="mt-4 text-center text-[9px] text-neutral-600">Made with {brand.name}</div>
    </div>
  );
}

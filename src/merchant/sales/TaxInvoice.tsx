// A4 tax invoice in the Mushak-6.3 layout (VAT & SD Act 2012, rule 40). Pure: printed through printNode(node, "A4", "12mm").
import { formatDate, formatMoney, formatNumber } from "../../i18n/format";
import type { Sale, ShopDb, ShopSettings } from "../../data/shop/types";
import { tenderLabel } from "./Receipt";

type Props = { sale: Sale; db: Pick<ShopDb, "products" | "customers" | "serials" | "batches" | "units">; settings: ShopSettings; branchName: string; cashier: string };

export default function TaxInvoice({ sale, db, settings, branchName, cashier }: Props) {
  const m = (p: number) => formatMoney(p, { symbol: false });
  const n = (x: number) => formatNumber(x);
  const customer = db.customers.find(c => c.id === sale.customerId);
  const vatReg = settings.vat.status === "vat";
  const addr = [settings.address.area, settings.address.upazila, settings.address.district].filter(Boolean).join(", ");
  const th = "border border-black px-1.5 py-1 text-left font-semibold";
  const td = "border border-black px-1.5 py-1 align-top";
  const tdr = `${td} text-right tabular-nums`;
  return (
    <div className="bg-white text-black" style={{ width: "186mm", fontSize: "10.5px", lineHeight: 1.4, fontFamily: "Geist, system-ui, sans-serif" }}>
      <div className="flex items-start justify-between gap-4">
        <div className="text-[9.5px]">{vatReg ? "Mushak-6.3" : ""}</div>
        <div className="text-center">
          <div className="text-[11px]">Government of the People's Republic of Bangladesh · National Board of Revenue</div>
          <div className="mt-1 text-[16px] font-bold uppercase tracking-wide">{vatReg ? "Tax Invoice" : "Invoice"}</div>
          {vatReg && <div className="text-[9.5px]">[See clauses (c) and (f) of sub-rule (1) of rule 40]</div>}
        </div>
        <div className="w-[60px]" />
      </div>

      <div className="mt-4 grid grid-cols-2 gap-6 border-y border-black py-3">
        <div>
          <div className="text-[14px] font-bold">{settings.nameEn}</div>
          {vatReg && settings.vat.bin && <div>BIN: <b>{settings.vat.bin}</b></div>}
          <div>{addr}</div>
          <div>Branch: {branchName} · Phone: {settings.phone}</div>
        </div>
        <div className="text-right">
          <div>Invoice no: <b className="font-mono">{sale.invoiceNo}</b></div>
          <div>Date and time of issue: {formatDate(sale.createdAt, { time: true })}</div>
          <div>Cashier: {cashier}</div>
          {sale.status === "void" && <div className="font-bold">VOID</div>}
        </div>
      </div>

      <div className="mt-3">
        <div>Buyer: <b>{customer?.nameEn ?? "Walk-in customer"}</b>{customer ? ` · ${customer.phone}` : ""}</div>
        <div>Delivery: over the counter</div>
      </div>

      <table className="mt-3 w-full border-collapse">
        <thead>
          <tr className="bg-neutral-100">
            <th className={th} style={{ width: "6%" }}>Sl</th>
            <th className={th}>Description of goods</th>
            <th className={`${th} text-right`}>Qty</th>
            <th className={`${th} text-right`}>Unit price</th>
            <th className={`${th} text-right`}>Value (excl. VAT)</th>
            <th className={`${th} text-right`}>SD</th>
            <th className={`${th} text-right`}>VAT rate</th>
            <th className={`${th} text-right`}>VAT</th>
            <th className={`${th} text-right`}>Total incl. taxes</th>
          </tr>
        </thead>
        <tbody>
          {sale.lines.map((l, i) => {
            const serials = (l.serialIds ?? []).map(id => db.serials.find(s => s.id === id)?.serial).filter(Boolean);
            const batches = (l.batchAllocations ?? []).map(a => db.batches.find(b => b.id === a.batchId)).filter(Boolean);
            const unit = db.units.find(u => u.id === l.unitId)?.name ?? "";
            return (
              <tr key={i}>
                <td className={td}>{n(i + 1)}</td>
                <td className={td}>
                  {l.nameSnapshot}
                  {serials.length > 0 && <div className="font-mono text-[9px]">IMEI/SN: {serials.join(", ")}</div>}
                  {batches.length > 0 && <div className="text-[9px]">Batch: {batches.map(b => `${b!.batchNo} (exp ${formatDate(b!.expiryDate)})`).join(", ")}</div>}
                  {(l.discount + l.cartDiscount) > 0 && <div className="text-[9px]">Discount: {m(l.discount + l.cartDiscount)}</div>}
                  {(l.returnedQty ?? 0) > 0 && <div className="text-[9px]">Returned: {n(l.returnedQty ?? 0)}</div>}
                </td>
                <td className={tdr}>{n(l.qty)} {unit}</td>
                <td className={tdr}>{m(l.unitPrice)}</td>
                <td className={tdr}>{m(l.total - l.vatAmount - l.sdAmount)}</td>
                <td className={tdr}>{m(l.sdAmount)}</td>
                <td className={tdr}>{n(l.vatRate)}%</td>
                <td className={tdr}>{m(l.vatAmount)}</td>
                <td className={tdr}>{m(l.total)}</td>
              </tr>
            );
          })}
          <tr className="font-bold">
            <td className={td} colSpan={4}>Total</td>
            <td className={tdr}>{m(sale.lines.reduce((s, l) => s + l.total - l.vatAmount - l.sdAmount, 0))}</td>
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
            {sale.rounding !== 0 && <tr><td className={td}>Rounding</td><td className={tdr}>{m(sale.rounding)}</td></tr>}
            <tr className="font-bold"><td className={td}>Total payable (BDT)</td><td className={tdr}>{m(sale.total)}</td></tr>
            {sale.payments.map((p, i) => (
              <tr key={i}><td className={td}>Paid · {tenderLabel(p.method, false)}{p.trxId ? ` (${p.trxId})` : ""}</td><td className={tdr}>{m(p.amount)}</td></tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="mt-14 grid grid-cols-2 gap-10 text-[10px]">
        <div className="border-t border-black pt-1">Name, designation and signature of the authorised person</div>
        <div className="border-t border-black pt-1 text-right">Seal</div>
      </div>
      <div className="mt-6 text-center text-[9px] text-neutral-600">Prices include VAT where applicable. Generated by DevEngine POS.</div>
    </div>
  );
}

// Thermal receipt (58 or 80 mm). VAT-registered shops get the Mushak-6.3 heading and BIN.
// Shown on screen in the POS and printed through printNode().
import { packText } from "@devengine/core/packs";
import { useLocale } from "../../i18n";
import { formatDate, formatMoney, formatNumber } from "../../i18n/format";
import { useEntitlement } from "../../entitlements";
import { useShop } from "../../data/shop/store";
import type { Sale, SaleReturn, ShopDb, ShopSettings } from "../../data/shop/types";
import { printNode } from "../kit";
import { useReceiptPrinter } from "../print";
import { useDevice } from "../../hardware/device";
import { receiptTemplateFor } from "../../data/shop/config";
import { shopConnected } from "../../data/shop/connected";
import { lineSerials } from "../../data/shop/useSales";
import { brand } from "../../brand";

const TENDER: Record<string, [string, string]> = {
  cash: ["Cash", "নগদ"], bkash: ["bKash", "বিকাশ"], nagad: ["Nagad", "নগদ (মোবাইল)"], rocket: ["Rocket", "রকেট"], upay: ["Upay", "উপায়"],
  card: ["Card", "কার্ড"], bangla_qr: ["Bangla QR", "বাংলা QR"], khata: ["Credit (khata)", "বাকি (খাতা)"], gift_card: ["Gift card", "গিফট কার্ড"],
  loyalty: ["Loyalty points", "লয়্যালটি পয়েন্ট"], exchange: ["Exchange credit", "এক্সচেঞ্জ ক্রেডিট"], cod: ["Cash on delivery", "ক্যাশ অন ডেলিভারি"], store_credit: ["Store credit", "স্টোর ক্রেডিট"],
};
export const tenderLabel = (m: string, bn: boolean) => (TENDER[m] ? TENDER[m][bn ? 1 : 0] : m);

type Props = { sale: Sale; db: Pick<ShopDb, "products" | "customers" | "serials" | "units">; settings: ShopSettings; branchName: string; cashier: string; width?: 58 | 80; copy?: boolean; branded?: boolean };

/** Pure receipt body: no hooks, so it renders the same on screen and in the print root. */
export function ReceiptView({ sale, db, settings, branchName, cashier, width: widthIn, copy, branded = true }: Props) {
  // the template the sale was issued under: later template changes never alter an issued receipt (phase G §5.2)
  const tpl = receiptTemplateFor(settings, sale.receiptVersion);
  const R = tpl.receipt;
  const X = tpl.extra;
  const width = widthIn ?? R.width;
  const lang = R.lang;
  const dg = X?.digits ?? (lang === "bn" ? "bn" : "en");
  const L = (en: string, bn: string) => (lang === "bn" ? bn : lang === "both" ? `${en} / ${bn}` : en);
  const m = (p: number) => formatMoney(p, { digits: dg });
  const n = (x: number) => formatNumber(x, { digits: dg });
  const customer = db.customers.find(c => c.id === sale.customerId);
  const vatReg = settings.vat.status === "vat";
  const small = width === 58;
  return (
    <div className="receipt bg-white font-mono text-black" style={{ width: `${width}mm`, padding: small ? "3mm 2.5mm" : "4mm 4mm", fontSize: small ? "9.5px" : "11px", lineHeight: 1.35 }}>
      <div className="text-center">
        {X?.showLogo && settings.logo && <img src={settings.logo} alt="" className="mx-auto mb-1 max-h-12 object-contain grayscale" />}
        <div style={{ fontSize: small ? "13px" : "15px" }} className="font-bold">{lang === "bn" ? settings.nameBn : settings.nameEn}</div>
        {lang === "both" && <div className="font-semibold">{settings.nameBn}</div>}
        <div>{[settings.address.area, settings.address.district].filter(Boolean).join(", ")}</div>
        <div>{branchName}{settings.phone ? ` · ${settings.phone}` : ""}</div>
        {(X?.header || X?.headerBn) && <div className="mt-1">{lang === "bn" ? X.headerBn || X.header : lang === "both" ? [X.header, X.headerBn].filter(Boolean).join(" / ") : X.header || X.headerBn}</div>}
        {vatReg && (X?.showBin ?? true) && <div>BIN: {settings.vat.bin}</div>}
        {vatReg && (X?.mushak63 ?? true) && <div className="mt-1 font-bold">{L("Tax invoice (Mushak-6.3)", "কর চালানপত্র (মূসক-৬.৩)")}</div>}
        {copy && <div className="mt-1 font-bold">*** {L("COPY", "কপি")} ***</div>}
        {sale.status === "void" && <div className="mt-1 font-bold">*** {L("VOID", "বাতিল")} ***</div>}
      </div>
      <Rule />
      <Row a={L("Invoice", "চালান")} b={sale.invoiceNo} />
      {sale.receiptNo && sale.receiptNo !== sale.invoiceNo && <Row a={L("Receipt no.", "রসিদ নং")} b={sale.receiptNo} />}
      <Row a={L("Date", "তারিখ")} b={formatDate(sale.createdAt, { digits: dg, time: true })} />
      <Row a={L("Cashier", "ক্যাশিয়ার")} b={cashier} />
      {customer && <Row a={L("Customer", "গ্রাহক")} b={`${lang === "bn" && customer.nameBn ? customer.nameBn : customer.nameEn} ${customer.phone.replace("+880", "0")}`} />}
      {!customer && sale.customerName && <Row a={L("Customer", "গ্রাহক")} b={sale.customerName} />}
      <Rule />
      {sale.lines.map((l, i) => {
        const p = db.products.find(x => x.id === l.productId);
        const unit = db.units.find(u => u.id === l.unitId);
        return (
          <div key={i} className="mb-1">
            <div className="font-semibold">{lang === "bn" && p?.nameBn ? p.nameBn : l.nameSnapshot}</div>
            <Row a={l.pack ? `${packText(l.qty, { name: (lang === "bn" && l.pack.nameBn) || l.pack.name, factor: l.pack.factor }, unit?.[lang === "bn" ? "nameBn" : "name"] ?? "", x => formatNumber(Number(x), { digits: dg, decimals: x.includes(".") ? 3 : 0 }))} × ${m(l.pack.price)}` : `${n(l.qty)} ${unit?.[lang === "bn" ? "nameBn" : "name"] ?? ""} × ${m(l.unitPrice)}`} b={m(l.total)} />
            {l.discount + l.cartDiscount > 0 && <Row a={`  ${L("Discount", "ছাড়")}`} b={`-${m(l.discount + l.cartDiscount)}`} />}
            {lineSerials(db, l).map(s => <div key={s.id}>  IMEI/SN: {s.serial}</div>)}
            {p?.warrantyMonths ? <div>  {L("Warranty", "ওয়ারেন্টি")}: {n(p.warrantyMonths)} {L("months", "মাস")}</div> : null}
            {(l.returnedQty ?? 0) > 0 && <div>  {L("Returned", "ফেরত")}: {n(l.returnedQty ?? 0)}</div>}
          </div>
        );
      })}
      <Rule />
      <Row a={L("Subtotal", "উপমোট")} b={m(sale.subtotal)} />
      {sale.discountTotal > 0 && <Row a={L("Discount", "ছাড়")} b={`-${m(sale.discountTotal)}`} />}
      {(sale.promotions ?? []).map(p => <Row key={p.id} a={`  ${p.name}`} b={`-${m(p.amount)}`} />)}
      {sale.couponCode && <Row a={`  ${L("Coupon", "কুপন")}`} b={sale.couponCode} />}
      {R.showVatBreakdown && sale.sdTotal > 0 && <Row a={L("SD", "সম্পূরক শুল্ক")} b={m(sale.sdTotal)} />}
      {R.showVatBreakdown && sale.vatTotal > 0 && <Row a={`${L("VAT", "ভ্যাট")}${sale.lines.every(l => l.vatRate === sale.lines[0].vatRate) ? ` ${sale.lines[0].vatRate}%` : ""}${settings.vat.pricesIncludeVat ? ` (${L("incl.", "সহ")})` : ""}`} b={m(sale.vatTotal)} />}
      {!!sale.deliveryCharge && <Row a={L("Delivery charge", "ডেলিভারি চার্জ")} b={m(sale.deliveryCharge)} />}
      {sale.rounding !== 0 && <Row a={L("Rounding", "রাউন্ডিং")} b={m(sale.rounding)} />}
      <div style={{ fontSize: small ? "12px" : "14px" }}><Row a={L("TOTAL", "মোট")} b={m(sale.total)} bold /></div>
      <Rule />
      {sale.payments.map((p, i) => (
        <div key={i}>
          <Row a={`${tenderLabel(p.method, lang === "bn")}${p.trxId ? ` (${p.trxId})` : ""}`} b={m(p.tendered ?? p.amount)} />
          {p.change ? <Row a={L("Change", "ফেরত")} b={m(p.change)} /> : null}
        </div>
      ))}
      {sale.loyalty && (sale.loyalty.earned > 0 || sale.loyalty.redeemed > 0) && (
        <>
          <Rule />
          {sale.loyalty.redeemed > 0 && <Row a={L("Points used", "ব্যবহৃত পয়েন্ট")} b={n(sale.loyalty.redeemed)} />}
          {sale.loyalty.earned > 0 && <Row a={L("Points earned", "অর্জিত পয়েন্ট")} b={`+${n(sale.loyalty.earned)}`} />}
        </>
      )}
      {customer && sale.payments.some(p => p.method === "khata") && <Row a={L("Khata balance now", "এখন খাতায় বাকি")} b={m(customer.due)} bold />}
      <Rule />
      <div className="text-center">{lang === "bn" ? X?.footerBn || R.footer : R.footer}</div>
      {lang === "both" && X?.footerBn && <div className="text-center">{X.footerBn}</div>}
      {X?.returnPolicy && <div className="mt-1 text-center">{X.returnPolicy}</div>}
      {X?.qr && !shopConnected && <div className="mt-1 text-center">{L("Invoice online", "অনলাইনে চালান")}: devengine.app/r/{sale.invoiceNo}</div>}
      {branded && <div className="mt-1 text-center" style={{ fontSize: "9px" }}>Powered by {brand.name}</div>}
    </div>
  );
}
function Row({ a, b, bold }: { a: string; b: string; bold?: boolean }) {
  return <div className={`flex justify-between gap-2 ${bold ? "font-bold" : ""}`}><span className="min-w-0">{a}</span><span className="shrink-0 text-right">{b}</span></div>;
}
function Rule() {
  return <div className="my-1.5 border-t border-dashed border-black" />;
}

/** Credit note (Mushak-6.7 style heading) for a return. */
export function CreditNoteView({ ret, sale, settings, db }: { ret: SaleReturn; sale: Sale; settings: ShopSettings; db: Pick<ShopDb, "products"> }) {
  const m = (p: number) => formatMoney(p);
  return (
    <div className="bg-white font-mono text-black" style={{ width: `${settings.receipt.width}mm`, padding: "4mm", fontSize: "11px", lineHeight: 1.35 }}>
      <div className="text-center"><div className="text-[14px] font-bold">{settings.nameEn}</div>{settings.vat.status === "vat" && <div className="font-bold">Credit note (Mushak-6.7)</div>}</div>
      <Rule />
      <Row a="Credit note" b={ret.number} />
      <Row a="Against invoice" b={sale.invoiceNo} />
      <Row a="Date" b={formatDate(ret.at, { time: true })} />
      <Rule />
      {ret.lines.map((l, i) => <Row key={i} a={`${db.products.find(p => p.id === l.productId)?.nameEn ?? ""} × ${l.qty}${l.restock ? "" : " (defective)"}`} b={m(l.amount)} />)}
      <Rule />
      <Row a="TOTAL REFUND" b={m(ret.total)} bold />
      {ret.refunds.map((r, i) => <Row key={i} a={tenderLabel(r.method, false)} b={m(r.amount)} />)}
      <Rule />
      <div>Reason: {ret.reason}</div>
    </div>
  );
}

/** Hook: print a sale's receipt with the shop's settings. */
export function usePrintReceipt() {
  const db = useShop(d => d);
  const { tenant, can } = useEntitlement();
  const { bn } = useLocale();
  const printer = useReceiptPrinter(), set = !!useDevice().printer, own = set || printer.connection !== "dialog";
  return (sale: Sale, opts: { copy?: boolean; width?: 58 | 80; drawer?: boolean } = {}) => {
    const br = [...tenant.branches, ...(tenant.closedBranches ?? [])].find(b => b.id === sale.branchId);
    // this device's paper comes before the template's
    const width = opts.width ?? (own ? printer.paper : null) ?? receiptTemplateFor(db.settings, sale.receiptVersion).receipt.width;
    printNode(<ReceiptView sale={sale} db={db} settings={db.settings} branchName={(bn ? br?.nameBn : br?.nameEn) ?? ""} cashier={sellerName(sale, db)} width={width} copy={opts.copy} branded={!can("branding.remove_devengine")} />, `${width}mm auto`, "0", { drawer: opts.drawer });
  };
}

/** Staff name for a sale's cashier id (members since phase G; "online" for storefront orders). */
export const cashierName = (id: string, db?: Pick<ShopDb, "members">) => db?.members?.find(m => m.id === id || (!!m.userId && m.userId === id))?.name ?? (id === "online" ? "Online store" : id ?? "");
/** Who sold it: a sale from the server carries the name. */
export const sellerName = (sale: Pick<Sale, "cashierId" | "cashierName">, db?: Pick<ShopDb, "members">) => sale.cashierName || cashierName(sale.cashierId, db);

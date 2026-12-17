// The slips of a job: one when the device comes in, one when it goes out. The barcode is the job's number.
import type { JobDetail } from "@devengine/contracts/service";
import type { ShopSettings } from "../../data/shop/types";
import { formatDate, formatMoney } from "../../i18n/format";
import { BarcodeSvg } from "../products/Labels";
import { printNode } from "../print";
import { KIND, RESULT, localPhone } from "./shared";

const Rule = () => <div className="my-1 border-t border-dashed border-black" />;
const Row = ({ a, b, bold }: { a: string; b: string; bold?: boolean }) => <div className={`flex justify-between gap-2 ${bold ? "font-bold" : ""}`}><span className="shrink-0">{a}</span><span className="min-w-0 break-words text-right">{b}</span></div>;

/** No hooks, so it renders the same in the print root. */
export function JobSlip({ job: j, settings: s, branchName, what }: { job: JobDetail; settings: ShopSettings; branchName: string; what: "intake" | "delivery" }) {
  const lang = s.receipt.lang, width = s.receipt.width, small = width === 58, dg = s.receiptX?.digits ?? "en";
  const L = (en: string, bn: string) => (lang === "bn" ? bn : lang === "both" ? `${en} / ${bn}` : en);
  const m = (p: number) => formatMoney(p, { digits: dg }), d = (iso: string, time = false) => formatDate(iso, { digits: dg, time });
  const sold = j.parts.filter(p => !p.free), free = j.parts.filter(p => p.free);
  return (
    <div className="receipt bg-white font-mono text-black" style={{ width: `${width}mm`, padding: small ? "3mm 2.5mm" : "4mm 4mm", fontSize: small ? "9.5px" : "11px", lineHeight: 1.35 }}>
      <div className="text-center">
        <div style={{ fontSize: small ? "13px" : "15px" }} className="font-bold">{lang === "bn" ? s.nameBn || s.nameEn : s.nameEn}</div>
        <div>{[s.address.area, s.address.district].filter(Boolean).join(", ")}</div>
        <div>{branchName}{s.phone ? ` · ${s.phone}` : ""}</div>
        <div className="mt-1 font-bold">{what === "intake" ? L("Service slip", "সার্ভিস স্লিপ") : L("Delivery slip", "ডেলিভারি স্লিপ")}</div>
        <div className="mx-auto mt-1" style={{ height: "11mm", width: "90%" }}><BarcodeSvg code={j.number} symbology="code128" className="block h-full w-full" /></div>
        <div className="font-bold" style={{ fontSize: small ? "12px" : "14px" }}>{j.number}</div>
      </div>
      <Rule />
      <Row a={L("Kind", "ধরন")} b={L(KIND[j.kind][0], KIND[j.kind][1])} />
      <Row a={L("Received", "জমা")} b={d(j.createdAt, true)} />
      {what === "delivery" && j.closedAt && <Row a={L("Handed over", "হস্তান্তর")} b={d(j.closedAt, true)} />}
      <Row a={L("Customer", "গ্রাহক")} b={[j.name, localPhone(j.phone)].filter(Boolean).join(" ")} />
      <Rule />
      <div className="font-semibold">{j.device}</div>
      {j.serialNo && <div>IMEI/SN: {j.serialNo}</div>}
      <div>{L("Problem", "সমস্যা")}: {j.problem}</div>
      {j.condition && <div>{L("Condition", "অবস্থা")}: {j.condition}</div>}
      {j.accessories && <div>{L("Came with", "সাথে ছিল")}: {j.accessories}</div>}
      {what === "delivery" && j.result && <div>{L("Result", "ফলাফল")}: {L(RESULT[j.result][0], RESULT[j.result][1])}</div>}
      {what === "delivery" && j.replacement && <div>{L("New IMEI/SN", "নতুন IMEI/SN")}: {j.replacement.serialNo}</div>}
      <Rule />
      {what === "intake" ? <>
        {j.promisedOn && <Row a={L("Promised", "দেওয়ার কথা")} b={d(`${j.promisedOn}T12:00:00+06:00`)} />}
        {j.estimate !== null && <Row a={L("Estimate", "আনুমানিক খরচ")} b={m(j.estimate)} />}
        {j.advance > 0 && <Row a={L("Advance paid", "অগ্রিম")} b={m(j.advance)} bold />}
        <div className="mt-1">{L("Bring this slip to take the device back.", "জিনিস ফেরত নিতে এই স্লিপ আনুন।")}</div>
      </> : <>
        {[...sold, ...free].map(p => <Row key={p.id} a={`${p.qty} × ${p.name}`} b={p.free ? L("free", "ফ্রি") : m(Math.round(p.qty * p.price))} />)}
        {j.serviceCharge > 0 && <Row a={L("Service charge", "সার্ভিস চার্জ")} b={m(j.serviceCharge)} />}
        {j.bill ? <><Row a={L("Invoice", "চালান")} b={j.bill.invoiceNo} /><Row a={L("TOTAL", "মোট")} b={m(j.bill.total)} bold /></> : <Row a={L("To pay", "পরিশোধযোগ্য")} b={m(0)} bold />}
      </>}
      <div className="mt-8 flex justify-between gap-4"><span className="flex-1 border-t border-black pt-0.5 text-center">{L("Customer", "গ্রাহক")}</span><span className="flex-1 border-t border-black pt-0.5 text-center">{L("Shop", "দোকান")}</span></div>
    </div>
  );
}
export const printSlip = (job: JobDetail, settings: ShopSettings, branchName: string, what: "intake" | "delivery") =>
  printNode(<JobSlip job={job} settings={settings} branchName={branchName} what={what} />, `${settings.receipt.width}mm auto`);

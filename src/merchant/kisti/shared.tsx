// Names, the guarantor's fields and the printed agreement of kisti plans.
import type { KistiDetail, KistiRow } from "@devengine/contracts/kisti";
import type { DueState, KistiEvery } from "@devengine/core/kisti";
import type { ShopSettings } from "../../data/shop/types";
import { useLocale } from "../../i18n";
import { toAsciiDigits } from "../../i18n/format";
import { StatusBadge, type Tone } from "../../ui/Display";
import { TextInput } from "../../ui/Form";
import { PrintDoc, docShop } from "../inventory/shared";
import PhotoField from "../money/PhotoField";
import { printNode } from "../print";

export const EVERY: Record<KistiEvery, [string, string]> = { week: ["Every week", "প্রতি সপ্তাহে"], month: ["Every month", "প্রতি মাসে"] };
export const DUE: Record<DueState, [string, string, Tone]> = { paid: ["Paid", "পরিশোধিত", "success"], late: ["Late", "বকেয়া", "danger"], today: ["Today", "আজ", "warning"], coming: ["Coming", "আসছে", "neutral"] };
/** A plan's day is a date, not a moment: noon in Dhaka keeps it the same day everywhere. */
export const asDay = (d: string) => `${d}T12:00:00+06:00`;

export function PlanBadge({ k }: { k: Pick<KistiRow, "status" | "late" | "dueToday" | "daysLate"> }) {
  const { tr, num } = useLocale();
  if (k.status === "cancelled") return <StatusBadge>{tr("Closed", "বন্ধ")}</StatusBadge>;
  if (k.status === "finished") return <StatusBadge tone="success">{tr("Finished", "শেষ")}</StatusBadge>;
  if (k.late > 0) return <StatusBadge tone="danger">{k.daysLate === 1 ? tr("1 day late", "১ দিন দেরি") : tr("{n} days late", "{n} দিন দেরি", { n: num(k.daysLate) })}</StatusBadge>;
  return k.dueToday > 0 ? <StatusBadge tone="warning">{tr("Due today", "আজ দেওয়ার কথা")}</StatusBadge> : <StatusBadge tone="brand">{tr("Running", "চলছে")}</StatusBadge>;
}

export type GuarantorForm = { name: string; phone: string; nid: string; address: string };
const digits = (s: string) => toAsciiDigits(s).replace(/\D/g, "");
export const guarantorReady = (g: GuarantorForm) => (!g.nid.trim() || [10, 13, 17].includes(digits(g.nid).length)) && (!g.phone.trim() || digits(g.phone).length >= 11);
export const guarantorBody = (g: GuarantorForm) => ({ name: g.name.trim() || undefined, phone: toAsciiDigits(g.phone).trim() || undefined, nid: digits(g.nid) || undefined, address: g.address.trim() || undefined });

export function GuarantorFields({ value: g, onChange, photo, onPhoto, hasPhoto }: { value: GuarantorForm; onChange: (g: GuarantorForm) => void; photo: string | undefined; onPhoto: (p: string | undefined) => void; hasPhoto?: boolean }) {
  const { tr } = useLocale();
  const nid = digits(g.nid).length;
  return (
    <div className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <TextInput label={tr("Guarantor's name", "জামিনদারের নাম")} value={g.name} maxLength={160} onChange={e => onChange({ ...g, name: e.target.value })} />
        <TextInput label={tr("Mobile", "মোবাইল")} inputMode="tel" value={g.phone} maxLength={30} onChange={e => onChange({ ...g, phone: e.target.value })} />
        <TextInput label={tr("NID number", "NID নম্বর")} inputMode="numeric" value={g.nid} maxLength={20} onChange={e => onChange({ ...g, nid: e.target.value })} error={nid && ![10, 13, 17].includes(nid) ? tr("10, 13 or 17 digits", "১০, ১৩ বা ১৭ সংখ্যা") : undefined} />
        <TextInput label={tr("Address", "ঠিকানা")} value={g.address} maxLength={300} onChange={e => onChange({ ...g, address: e.target.value })} />
      </div>
      <PhotoField label={tr("Photo (optional)", "ছবি (ঐচ্ছিক)")} value={photo} onChange={onPhoto} hint={hasPhoto ? tr("A photo is saved already. A new one replaces it.", "একটি ছবি সংরক্ষিত আছে। নতুন দিলে বদলে যাবে।") : tr("Private: only your team can open it.", "ব্যক্তিগত: শুধু আপনার টিম খুলতে পারে।")} />
    </div>
  );
}

/** Prints the plan as an agreement: what was sold, every instalment and who signs. */
export function usePrintAgreement() {
  const { tr, bn, money, num, date } = useLocale();
  return (k: KistiDetail, settings: ShopSettings) => {
    const g = k.guarantor, row = (a: string | null | undefined) => a || "—";
    printNode(
      <PrintDoc shop={docShop(settings, bn)} title={tr("Kisti agreement", "কিস্তির চুক্তি")} subtitle={k.number}
        meta={[
          [tr("Customer", "গ্রাহক"), `${k.name}, ${k.phone.replace("+880", "0")}`], [tr("Invoice", "চালান"), `${k.invoiceNo}, ${date(k.soldAt)}`],
          [tr("Sale total", "বিক্রির মোট"), money(k.saleTotal)], [tr("Paid first", "শুরুতে দেওয়া"), money(k.down)],
          [tr("On kisti", "কিস্তিতে"), money(k.principal)], [tr("Kisti charge", "কিস্তি চার্জ"), money(k.charge)],
          ...(g.name || g.phone ? [[tr("Guarantor", "জামিনদার"), [g.name, g.phone?.replace("+880", "0")].filter(Boolean).join(", ")], ["NID", row(g.nid)]] as [string, string][] : []),
          ...(g.address ? [[tr("Guarantor's address", "জামিনদারের ঠিকানা"), g.address]] as [string, string][] : []),
        ]}
        columns={[{ header: "#" }, { header: tr("Date", "তারিখ") }, { header: tr("Amount", "পরিমাণ"), right: true }, { header: tr("Paid", "পরিশোধ"), right: true }, { header: tr("Signature", "স্বাক্ষর"), right: true }]}
        rows={k.dues.map((d, i) => [num(i + 1), date(asDay(d.dueOn)), money(d.amount), d.paid ? money(d.paid) : "", ""])}
        totals={["", tr("Total", "মোট"), money(k.dues.reduce((s, d) => s + d.amount, 0)), k.paid ? money(k.paid) : "", ""]}
        notes={tr("The customer pays the amounts above on or before their dates.", "গ্রাহক উপরের টাকা নির্ধারিত তারিখে বা তার আগে পরিশোধ করবেন।") + (k.note ? ` ${k.note}` : "")}
        signatures={[tr("Customer", "গ্রাহক"), tr("Guarantor", "জামিনদার"), tr("For the shop", "দোকানের পক্ষে")]} />, "A4", "12mm");
  };
}

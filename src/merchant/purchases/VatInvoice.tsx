// The supplier's tax invoice (Mushak-6.3) for goods received. Without it the VAT paid to the supplier can't be deducted
// from the VAT on sales (VAT Act s.46), so a VAT-registered shop types it here, when receiving or later.
import { useState } from "react";
import { NO_CREDIT, VAT_RULES } from "@devengine/core/vat";
import { saveVatInvoice } from "../../data/shop/useReports";
import { useSaving } from "../../data/shop/shopActions";
import { useShop, useShopTenant } from "../../data/shop/store";
import type { Grn, VatInvoice } from "../../data/shop/types";
import { grnVat } from "../../data/shop/vat";
import { useLocale } from "../../i18n";
import Button from "../../ui/Button";
import { TextInput, Toggle } from "../../ui/Form";
import { Dialog } from "../../ui/Sheet";
import { useToast } from "../../ui/Toast";
import { useRoleAllows } from "../access";
import { TakaInput } from "../inventory/shared";
import { Card, KV, useWritable } from "../kit";

export const emptyVatInvoice = (date: string): VatInvoice => ({ no: "", date, vat: 0, paidByBank: false });

/** `goods`: what the supplier billed, VAT included. */
export function VatInvoiceFields({ value: v, onChange, goods }: { value: VatInvoice; onChange: (v: VatInvoice) => void; goods: number }) {
  const { tr, money } = useLocale();
  const set = (x: Partial<VatInvoice>) => onChange({ ...v, ...x });
  return (
    <div className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-3">
        <TextInput label={tr("Invoice number", "চালান নম্বর")} value={v.no} maxLength={60} onChange={e => set({ no: e.target.value })} />
        <TextInput label={tr("Invoice date", "চালানের তারিখ")} type="date" value={v.date} onChange={e => set({ date: e.target.value })} />
        <label className="block"><span className="mb-1.5 block text-[12.5px] font-semibold text-neutral-800">{tr("VAT on it", "চালানের ভ্যাট")}</span><TakaInput className="w-full" paisa={v.vat} onChange={vat => set({ vat })} label={tr("VAT on the supplier's invoice", "সরবরাহকারীর চালানের ভ্যাট")} /></label>
      </div>
      {v.vat > 0 && v.vat >= goods && <p className="text-[12.5px] text-red-600">{tr("The VAT can't be more than the goods cost", "ভ্যাট পণ্যের দামের চেয়ে বেশি হতে পারে না")}</p>}
      {goods > VAT_RULES.bankRule && <Toggle checked={v.paidByBank} onChange={paidByBank => set({ paidByBank })} label={tr("Paid through a bank or mobile banking", "ব্যাংক বা মোবাইল ব্যাংকিংয়ে পরিশোধ")} description={tr("Above ৳1 lakh the VAT can be deducted only when the whole bill is paid this way", "১ লাখ টাকার বেশি হলে পুরো বিল এভাবে শোধ করলে তবেই ভ্যাট রেয়াত মেলে")} />}
      <p className="text-[12px] text-neutral-500">{tr(`Type the goods' costs with VAT, as on the supplier's bill (${money(goods)} now).`, `পণ্যের খরচ ভ্যাটসহ লিখুন, সরবরাহকারীর বিলে যেমন আছে (এখন ${money(goods)})।`)}</p>
    </div>
  );
}
export const vatInvoiceOk = (v: VatInvoice, goods: number) => !!v.no.trim() && !!v.date && v.vat < Math.max(1, goods);

export function VatInvoiceCard({ grn }: { grn: Grn }) {
  const { tr, bn, money, date } = useLocale();
  const t = useShopTenant();
  const db = useShop(d => d);
  const mayEdit = useRoleAllows()("purchases.edit"), writable = useWritable() && mayEdit;
  const [draft, setDraft] = useState<VatInvoice | null>(null);
  const [busy, saving] = useSaving();
  const toast = useToast();
  const goods = grn.lines.reduce((s, l) => s + Math.round(l.qty * l.cost), 0), v = grn.vatInvoice, credit = grnVat(db, grn);
  const save = (x: VatInvoice | null) => void saving(async () => { await saveVatInvoice(t, grn.id, x && { ...x, no: x.no.trim() }); toast(tr("Saved", "সংরক্ষিত")); setDraft(null); });
  return (
    <Card title={tr("Supplier's VAT invoice (Mushak-6.3)", "সরবরাহকারীর কর চালান (মূসক-৬.৩)")}
      actions={writable ? <Button size="sm" variant="secondary" onClick={() => setDraft(v ?? emptyVatInvoice(grn.at.slice(0, 10)))}>{v ? tr("Edit", "সম্পাদনা") : tr("Add invoice", "চালান যোগ")}</Button> : undefined}>
      {v ? (
        <div className="grid gap-x-8 sm:grid-cols-2">
          <KV k={tr("Number", "নম্বর")} v={v.no} /><KV k={tr("Date", "তারিখ")} v={date(v.date)} />
          <KV k={tr("VAT on it", "চালানের ভ্যাট")} v={money(v.vat)} /><KV k={tr("Can be deducted", "রেয়াতযোগ্য")} v={money(credit.credit)} />
        </div>
      ) : <p className="text-[13px] text-neutral-600">{tr("Not recorded. Without it, the VAT you paid on these goods can't be deducted.", "লেখা হয়নি। এটি ছাড়া এই পণ্যের ভ্যাট রেয়াত মিলবে না।")}</p>}
      {v && credit.reason && credit.credit < credit.vat && <p className="mt-2 text-[12.5px] text-amber-700">{tr("Not deducted:", "রেয়াত নেই:")} {NO_CREDIT[credit.reason][bn ? 1 : 0]}</p>}
      {draft && (
        <Dialog open onClose={() => setDraft(null)} title={tr("Supplier's VAT invoice", "সরবরাহকারীর কর চালান")}
          footer={<>{v && <Button variant="ghost" disabled={busy} onClick={() => save(null)}>{tr("Remove", "সরান")}</Button>}<Button variant="ghost" onClick={() => setDraft(null)}>{tr("Cancel", "বাতিল")}</Button><Button loading={busy} disabled={!vatInvoiceOk(draft, goods)} onClick={() => save(draft)}>{tr("Save", "সংরক্ষণ")}</Button></>}>
          <VatInvoiceFields value={draft} onChange={setDraft} goods={goods} />
        </Dialog>
      )}
    </Card>
  );
}

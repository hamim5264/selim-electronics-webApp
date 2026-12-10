// Add or edit a customer: contact, group and price list, credit limit, SMS opt-in, tags, opening balance.
import { useState } from "react";
import { useEntitlement } from "../../entitlements";
import { errorText, useShopRun } from "../../data/shop/actions";
import { saveCustomerTx } from "../../data/shop/core";
import { useShop } from "../../data/shop/store";
import type { Customer } from "../../data/shop/types";
import { useLocale } from "../../i18n";
import { toAsciiDigits } from "../../i18n/format";
import Button from "../../ui/Button";
import { Select, TextInput, Toggle } from "../../ui/Form";
import Sheet from "../../ui/Sheet";
import { useToast } from "../../ui/Toast";
import { Textarea } from "../kit";
import { TakaInput } from "../inventory/shared";

type Form = { nameEn: string; nameBn: string; phone: string; email: string; groupId: string; priceListId: string; limitOn: boolean; creditLimit: number; optInSms: boolean; tags: string; notes: string; opening: number; openingKind: "owes" | "advance" };
const toForm = (c?: Customer): Form => ({
  nameEn: c?.nameEn ?? "", nameBn: c?.nameBn ?? "", phone: c?.phone ?? "", email: c?.email ?? "", groupId: c?.groupId ?? "", priceListId: c?.priceListId ?? "",
  limitOn: c?.creditLimit != null, creditLimit: c?.creditLimit ?? 0, optInSms: c?.optInSms ?? true, tags: (c?.tags ?? (c?.tag ? [c.tag] : [])).join(", "), notes: c?.notes ?? "",
  opening: 0, openingKind: "owes",
});

/** `customer`: undefined = closed, null = new, a customer = edit. `onSaved` gets the saved customer. */
export default function CustomerForm({ customer, onClose, onSaved }: { customer: Customer | null | undefined; onClose: () => void; onSaved?: (c: Customer) => void }) {
  const { tr, bn } = useLocale();
  const { can } = useEntitlement();
  const run = useShopRun();
  const toast = useToast();
  const groups = useShop(d => d.customerGroups);
  const priceLists = useShop(d => d.priceLists);
  const [f, setF] = useState<Form>(toForm());
  const [seen, setSeen] = useState<Customer | null | undefined>(undefined);
  if (customer !== seen) { setSeen(customer); if (customer !== undefined) setF(toForm(customer ?? undefined)); }
  const set = <K extends keyof Form>(k: K, v: Form[K]) => setF(x => ({ ...x, [k]: v }));
  const isNew = customer === null;
  const valid = f.nameEn.trim().length > 1 && toAsciiDigits(f.phone).replace(/\D/g, "").length >= 11;

  const save = () => {
    try {
      const { customer: saved } = run((d, ctx) => saveCustomerTx(d, {
        id: customer?.id, nameEn: f.nameEn.trim(), nameBn: f.nameBn.trim() || undefined, phone: toAsciiDigits(f.phone).trim(), email: f.email.trim() || undefined,
        groupId: f.groupId || null, priceListId: f.priceListId || null, creditLimit: f.limitOn ? f.creditLimit : null, optInSms: f.optInSms,
        tags: f.tags.split(",").map(t => t.trim()).filter(Boolean), notes: f.notes.trim() || undefined,
      }, ctx, { openingDue: isNew && f.opening ? (f.openingKind === "owes" ? f.opening : -f.opening) : undefined }));
      toast(isNew ? tr(`${saved.nameEn} added`, `${saved.nameEn} যোগ হয়েছে`) : tr("Saved", "সংরক্ষিত"), "success");
      onSaved?.(saved);
      onClose();
    } catch (e) { toast(errorText(e), "error"); }
  };

  return (
    <Sheet open={customer !== undefined} onClose={onClose} width={460} title={isNew ? tr("Add customer", "গ্রাহক যোগ") : tr("Edit customer", "গ্রাহক সম্পাদনা")}
      footer={<div className="flex justify-end gap-2"><Button variant="ghost" onClick={onClose}>{tr("Cancel", "বাতিল")}</Button><Button disabled={!valid} onClick={save}>{tr("Save", "সংরক্ষণ")}</Button></div>}>
      <div className="space-y-3">
        <TextInput data-autofocus label={tr("Name", "নাম")} value={f.nameEn} onChange={e => set("nameEn", e.target.value)} />
        <TextInput label={tr("Name in Bangla (optional)", "বাংলায় নাম (ঐচ্ছিক)")} value={f.nameBn} onChange={e => set("nameBn", e.target.value)} />
        <TextInput label={tr("Mobile", "মোবাইল")} inputMode="tel" value={f.phone} onChange={e => set("phone", e.target.value)} placeholder="01XXXXXXXXX" />
        <TextInput label={tr("Email (optional)", "ইমেইল (ঐচ্ছিক)")} type="email" value={f.email} onChange={e => set("email", e.target.value)} />
        {can("customers.groups") && groups.length > 0 && (
          <Select label={tr("Group", "গ্রুপ")} value={f.groupId} onChange={v => set("groupId", v)}
            options={[{ value: "", label: tr("No group", "গ্রুপ নেই") }, ...groups.map(g => ({ value: g.id, label: `${bn ? g.nameBn : g.name}${g.discountPct ? ` · ${g.discountPct}%` : ""}` }))]} />
        )}
        {priceLists.length > 0 && (
          <Select label={tr("Price list", "মূল্য তালিকা")} value={f.priceListId} onChange={v => set("priceListId", v)}
            options={[{ value: "", label: tr("Retail price", "খুচরা মূল্য") }, ...priceLists.map(p => ({ value: p.id, label: bn ? p.nameBn : p.name }))]} />
        )}
        {can("khata.credit_limits") && (
          <div className="rounded-2xl border border-neutral-200 p-3">
            <Toggle checked={f.limitOn} onChange={v => set("limitOn", v)} label={tr("Credit limit", "বাকির সীমা")} description={tr("A khata sale above this needs a manager PIN", "এর বেশি বাকিতে ম্যানেজার পিন লাগবে")} />
            {f.limitOn && <TakaInput className="mt-2 w-full" paisa={f.creditLimit} onChange={v => set("creditLimit", v)} label={tr("Credit limit", "বাকির সীমা")} />}
          </div>
        )}
        <Toggle checked={f.optInSms} onChange={v => set("optInSms", v)} label={tr("SMS reminders and receipts", "এসএমএস রিমাইন্ডার ও রসিদ")} description={tr("Turn off if the customer asked not to get SMS", "গ্রাহক না চাইলে বন্ধ করুন")} />
        <TextInput label={tr("Tags (comma separated)", "ট্যাগ (কমা দিয়ে)")} value={f.tags} onChange={e => set("tags", e.target.value)} placeholder={tr("electrician, wholesale", "ইলেকট্রিশিয়ান, পাইকারি")} />
        <Textarea label={tr("Notes", "নোট")} value={f.notes} onChange={v => set("notes", v)} rows={2} />
        {isNew && (
          <div className="rounded-2xl bg-neutral-50 p-3">
            <span className="mb-1.5 block text-[12.5px] font-semibold text-neutral-800">{tr("Opening balance (from your old khata)", "শুরুর ব্যালান্স (পুরোনো খাতা থেকে)")}</span>
            <div className="flex flex-wrap items-center gap-2">
              <TakaInput className="w-40" paisa={f.opening} onChange={v => set("opening", v)} label={tr("Opening balance", "শুরুর ব্যালান্স")} />
              <Select label="" value={f.openingKind} onChange={v => set("openingKind", v as Form["openingKind"])} options={[{ value: "owes", label: tr("They owe you", "তিনি দেবেন") }, { value: "advance", label: tr("You owe them (advance)", "আপনি দেবেন (অগ্রিম)") }]} />
            </div>
          </div>
        )}
      </div>
    </Sheet>
  );
}

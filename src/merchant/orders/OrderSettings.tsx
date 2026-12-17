// Order settings (docs/phase-E §3.4): fulfilment branch, COD risk rules, auto-cancel and the blocklist.
import { useState } from "react";
import { useOrderActions } from "../../data/shop/orderActions";
import { useSaving } from "../../data/shop/shopActions";
import { useShop } from "../../data/shop/store";
import type { OrderSettings } from "../../data/shop/types";
import { useEntitlement } from "../../entitlements";
import { useLocale } from "../../i18n";
import Button from "../../ui/Button";
import { MoneyInput, Select, TextInput, Toggle } from "../../ui/Form";
import { Dialog } from "../../ui/Sheet";
import { useToast } from "../../ui/Toast";
import { PlanNote, branchLabel, useMerchantNav } from "../kit";
import { useOrderRights } from "./shared";

export default function OrderSettingsDialog({ onClose }: { onClose: () => void }) {
  const { tr, bn, date, num } = useLocale();
  const { can, planName } = useEntitlement();
  const toast = useToast();
  const actions = useOrderActions();
  const [busy, saving] = useSaving();
  const rights = useOrderRights();
  const { branches } = useMerchantNav();
  const saved = useShop(d => d.settings.orders);
  const blocklist = useShop(d => d.blocklist);
  const [s, setS] = useState<OrderSettings>(saved);
  const risk = can("delivery.cod_risk");
  const set = <K extends keyof OrderSettings>(k: K, v: OrderSettings[K]) => setS({ ...s, [k]: v });
  const save = () => void saving(async () => { await actions.saveSettings(s); toast(tr("Order settings saved", "অর্ডার সেটিংস সেভ হয়েছে"), "success"); onClose(); });
  return (
    <Dialog open onClose={onClose} size="lg" title={tr("Order settings", "অর্ডার সেটিংস")}
      footer={<div className="flex justify-end gap-2"><Button variant="secondary" onClick={onClose}>{tr("Cancel", "বাতিল")}</Button><Button disabled={!rights.settings} loading={busy} onClick={save}>{tr("Save", "সেভ")}</Button></div>}>
      <div className="space-y-4">
        {branches.length > 1 && (
          <Select label={tr("Ship online orders from", "অনলাইন অর্ডার পাঠানো হবে")} value={s.branchId ?? ""} onChange={v => set("branchId", v || null)}
            options={[{ value: "", label: tr("The first branch", "প্রথম শাখা") }, ...branches.map(b => ({ value: b.id, label: branchLabel(b, bn) }))]}
            hint={tr("Confirmed orders reserve stock at this branch.", "কনফার্ম হলে এই শাখায় স্টক সংরক্ষিত হয়।")} />
        )}
        <TextInput label={tr("Cancel unconfirmed orders after (days)", "কনফার্ম না হলে বাতিল (দিন পরে)")} inputMode="numeric" value={String(s.autoCancelDays)} onChange={e => set("autoCancelDays", Math.max(0, Number(e.target.value.replace(/\D/g, "")) || 0))} hint={tr("0 turns it off", "০ দিলে বন্ধ")} />
        <MoneyInput label={tr("Ask for an advance when COD is above", "সিওডি এর বেশি হলে অগ্রিম চাইবেন")} paisa={s.advanceAbove ?? 0} onChange={p => set("advanceAbove", p > 0 ? p : null)} hint={tr("Orders above this are tagged “Needs advance”. Empty = off.", "এর বেশি হলে “অগ্রিম দরকার” ট্যাগ পড়ে। খালি = বন্ধ।")} />
        {risk ? <>
          <Toggle checked={s.autoHoldHigh} onChange={v => set("autoHoldHigh", v)} label={tr("Hold high-risk orders automatically", "উচ্চ ঝুঁকির অর্ডার আপনাআপনি হোল্ডে রাখুন")} description={tr("They wait on hold until you release them.", "আপনি ছাড়া পর্যন্ত হোল্ডে থাকবে।")} />
          <Toggle checked={s.networkSharing} onChange={v => set("networkSharing", v)} label={tr("Use the DevEngine delivery network", "ডেভইঞ্জিন ডেলিভারি নেটওয়ার্ক ব্যবহার করুন")}
            description={tr("Share delivered/returned counts (only a one-way hash of the phone, never names or orders) and see other shops' counts in the risk badge.", "ডেলিভারড/ফেরতের সংখ্যা শেয়ার করুন (শুধু ফোনের একমুখী হ্যাশ, নাম বা অর্ডার নয়) এবং অন্য দোকানের সংখ্যা দেখুন।")} />
        </> : <PlanNote>{tr(`Network risk scores and auto-hold are in the ${planName("delivery.cod_risk", bn)} plan. Your own shop's history still shows on every order.`, `নেটওয়ার্ক ঝুঁকি স্কোর ও অটো-হোল্ড ${planName("delivery.cod_risk", bn)} প্ল্যানে। আপনার দোকানের ইতিহাস প্রতিটি অর্ডারে দেখাবে।`)}</PlanNote>}
        <div>
          <div className="mb-1.5 text-[13px] font-semibold text-black">{tr("Blocked numbers", "ব্লক করা নম্বর")} <span className="font-normal text-neutral-500">({num(blocklist.length)})</span></div>
          {blocklist.length ? (
            <ul className="divide-y divide-neutral-100 rounded-xl border border-neutral-200">
              {blocklist.map(b => (
                <li key={b.phone} className="flex items-center gap-2 px-3 py-2 text-[13px]">
                  <span className="min-w-0 flex-1"><span className="block font-semibold tabular-nums text-black">{b.phone}</span><span className="block truncate text-[12px] text-neutral-500">{b.reason} · {date(b.at)}</span></span>
                  <Button size="sm" variant="ghost" icon="undo" disabled={!rights.edit} onClick={() => void saving(() => actions.unblock(b.phone))}>{tr("Unblock", "আনব্লক")}</Button>
                </li>
              ))}
            </ul>
          ) : <p className="text-[12.5px] text-neutral-500">{tr("Block a number from an order's risk panel.", "অর্ডারের ঝুঁকি প্যানেল থেকে নম্বর ব্লক করুন।")}</p>}
        </div>
      </div>
    </Dialog>
  );
}

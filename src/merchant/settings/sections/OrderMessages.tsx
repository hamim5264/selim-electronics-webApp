// Settings → Order messages: which steps of an online order tell the buyer, and in what words.
import { useState } from "react";
import { MOMENT_TEXT, ORDER_MOMENTS, ORDER_VARS, fillText, smsTaka, type OrderMoment } from "@devengine/core/growth";
import type { GrowthInputs } from "@devengine/contracts/growth";
import { useShop } from "../../../data/shop/store";
import { FeatureGate } from "../../../entitlements/ui";
import { useLocale } from "../../../i18n";
import { SegmentedControl, StatusBadge } from "../../../ui/Display";
import { Toggle } from "../../../ui/Form";
import { useCan } from "../../access";
import { SaveRow, WithGrowth, WordList, useDraftOf, type Growth } from "../../growth/useGrowth";
import { Card, Textarea, useWritable } from "../../kit";
import { SegmentCount } from "./Messages";

const NAME: Record<OrderMoment, [string, string]> = {
  received: ["Order received", "অর্ডার পাওয়া গেছে"], confirmed: ["Order confirmed", "অর্ডার কনফার্ম"], shipped: ["Sent with the courier", "কুরিয়ারে পাঠানো"], delivered: ["Delivered", "ডেলিভারি হয়েছে"], cancelled: ["Cancelled", "বাতিল"],
};
export default function OrderMessagesSection() {
  return <FeatureGate feature="orders.status_sms"><WithGrowth>{g => <Form g={g} />}</WithGrowth></FeatureGate>;
}
function Form({ g }: { g: Growth }) {
  const { tr } = useLocale();
  const can = useCan(), writable = useWritable() && can("settings.manage", { write: true });
  const names = useShop(d => d.settings);
  const saved = g.view.settings.orders;
  const f = useDraftOf<GrowthInputs["orders"]>({ lang: saved.lang, moments: Object.fromEntries(ORDER_MOMENTS.map(m => [m, { on: saved.moments[m].on, bn: saved.moments[m].bn, en: saved.moments[m].en }])) as GrowthInputs["orders"]["moments"] });
  const [open, setOpen] = useState<OrderMoment | null>(null);
  const { lang, moments } = f.value, shop = (lang === "bn" && names.nameBn) || names.nameEn, sample = { customer: lang === "bn" ? "রহিম" : "Rahim", shop, order: "ORD-1042", amount: smsTaka(125000, lang), courier: "Steadfast", tracking: "https://example.com/t/1042" };
  const set = (m: OrderMoment, v: Partial<GrowthInputs["orders"]["moments"][OrderMoment]>) => f.set({ ...f.value, moments: { ...moments, [m]: { ...moments[m], ...v } } });
  const ok = ORDER_MOMENTS.every(m => moments[m].bn.trim().length >= 5 && moments[m].en.trim().length >= 5);
  return (
    <fieldset disabled={!writable} className="space-y-4">
      <Card title={tr("Tell the buyer by SMS", "ক্রেতাকে এসএমএসে জানান")} subtitle={tr("Each message uses your SMS credit, one time per order and step. Orders from before you switch it on get nothing.", "প্রতিটি মেসেজে আপনার এসএমএস ক্রেডিট লাগে, প্রতি অর্ডার ও ধাপে একবার। চালুর আগের অর্ডারে কিছু যাবে না।")}>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2"><span className="text-[13px] font-semibold">{tr("Language of the messages", "মেসেজের ভাষা")}</span><SegmentedControl value={lang} onChange={v => f.set({ ...f.value, lang: v })} options={[{ value: "bn", label: "বাংলা" }, { value: "en", label: "English" }]} size="sm" /></div>
        <ul className="divide-y divide-neutral-100">{ORDER_MOMENTS.map(m => (
          <li key={m} className="py-3">
            <Toggle checked={moments[m].on} onChange={on => set(m, { on })} label={tr(...NAME[m])} />
            <div className="mt-2 rounded-xl bg-neutral-50 px-3 py-2 text-[13px] text-neutral-700"><p className="whitespace-pre-line break-words">{fillText(moments[m][lang], sample)}</p><div className="mt-1 flex flex-wrap items-center justify-between gap-2"><SegmentCount text={fillText(moments[m][lang], sample)} />
              <button type="button" className="text-[12.5px] font-semibold underline" aria-expanded={open === m} onClick={() => setOpen(open === m ? null : m)}>{open === m ? tr("Close", "বন্ধ") : tr("Change the words", "লেখা বদলান")}</button></div></div>
            {open === m && (
              <div className="mt-3 space-y-3">
                <Textarea label="বাংলা" value={moments[m].bn} onChange={v => set(m, { bn: v.slice(0, 600) })} />
                <Textarea label="English" value={moments[m].en} onChange={v => set(m, { en: v.slice(0, 600) })} />
                <WordList words={ORDER_VARS} />
                <button type="button" className="text-[12.5px] font-semibold underline" onClick={() => set(m, MOMENT_TEXT[m])}>{tr("Use our words again", "আমাদের লেখা ফেরত আনুন")}</button>
              </div>
            )}
          </li>
        ))}</ul>
        <p className="text-[12.5px] text-neutral-500">{tr("An order number, a price or a long courier link can make a real message a little longer than this example. Messages wait while your quiet hours last.", "আসল মেসেজ এই নমুনার চেয়ে একটু বড় হতে পারে। নীরব সময়ে মেসেজ অপেক্ষা করে।")}</p>
        {g.view.whatsapp && g.view.settings.channels.order === "whatsapp" && <p className="mt-2"><StatusBadge tone="success">{tr("Goes over WhatsApp first", "আগে হোয়াটসঅ্যাপে যায়")}</StatusBadge></p>}
        <SaveRow dirty={f.dirty} busy={g.busy} ok={ok} onSave={() => void g.save("orders", f.value)} onReset={f.reset} />
      </Card>
    </fieldset>
  );
}

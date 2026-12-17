// Turns what a sale left in the khata into instalments. Opened from the till, the sale's page or the kisti list.
import { useState } from "react";
import type { KistiDetail, KistiOffer } from "@devengine/contracts/kisti";
import { firstDue, schedule, type KistiEvery } from "@devengine/core/kisti";
import { postOnce } from "../../data/shop/once";
import { useServerRecord } from "../../data/shop/serverList";
import { useSaving } from "../../data/shop/shopActions";
import { refreshAfter } from "../../data/shop/connected";
import { useShop, useShopTenant } from "../../data/shop/store";
import { reloadMoney } from "../../data/shop/useMoney";
import { useEntitlement } from "../../entitlements";
import { useLocale } from "../../i18n";
import Button from "../../ui/Button";
import { SegmentedControl } from "../../ui/Display";
import { MoneyInput, TextInput, Toggle } from "../../ui/Form";
import Sheet from "../../ui/Sheet";
import { EmptyState, ErrorState, Skeleton } from "../../ui/States";
import { useToast } from "../../ui/Toast";
import { QtyInput, Textarea, useMerchantNav } from "../kit";
import { dhakaToday } from "../money/shared";
import { EVERY, GuarantorFields, asDay, guarantorBody, guarantorReady, usePrintAgreement, type GuarantorForm } from "./shared";

export default function KistiStart({ saleId, onClose, onMade }: { saleId: string; onClose: () => void; onMade?: (k: KistiDetail) => void }) {
  const { tr, money, num, date } = useLocale(), { go } = useMerchantNav(), { can: plan } = useEntitlement();
  const t = useShopTenant(), toast = useToast(), settings = useShop(d => d.settings), printAgreement = usePrintAgreement();
  const [busy, saving] = useSaving();
  const { data: offer, error, reload } = useServerRecord<KistiOffer>(`/kisti/for-sale/${saleId}`);
  const today = dhakaToday(new Date());
  const [every, setEvery] = useState<KistiEvery>("month"), [count, setCount] = useState(6), [first, setFirst] = useState(firstDue(today, "month")), [charge, setCharge] = useState(0), [note, setNote] = useState("");
  const [g, setG] = useState<GuarantorForm>({ name: "", phone: "", nid: "", address: "" }), [photo, setPhoto] = useState<string>(), [more, setMore] = useState(false), [remind, setRemind] = useState(true), [print, setPrint] = useState(false);
  const total = (offer?.amount ?? 0) + charge, dues = first ? schedule({ total, count, every, first }) : [];
  const mayRemind = (settings.kisti?.remind ?? true) && (plan("khata.reminders_sms") || plan("khata.reminders_whatsapp"));
  const open = offer && !offer.planId && offer.amount > 0 && offer.customerId;
  const save = () => saving(async () => {
    const k = await postOnce<KistiDetail>(t, "/kisti", { saleId, count, every, first, charge, guarantor: guarantorBody(g), guarantorPhoto: photo, remind, note: note.trim() || undefined });
    if (charge) { void refreshAfter(t, ["customers"]); void reloadMoney(t, "khata", "customer"); }
    toast(tr("Kisti {n} started", "কিস্তি {n} শুরু হয়েছে", { n: k.number }));
    if (print) printAgreement(k, settings);
    onClose();
    onMade?.(k);
  });
  return (
    <Sheet open onClose={onClose} width={520} title={tr("Pay by kisti", "কিস্তিতে পরিশোধ")}
      footer={open ? <Button block size="lg" icon="check" loading={busy} disabled={!dues.length || first < today || !guarantorReady(g)} onClick={() => void save()}>{tr("Start the kisti", "কিস্তি শুরু করুন")}</Button> : undefined}>
      {!offer ? (error ? <ErrorState message={error} onRetry={reload} /> : <Skeleton className="h-48 w-full" />)
        : offer.planId ? <EmptyState icon="calendar" title={tr("This sale already has a kisti plan", "এই বিক্রির কিস্তি আগেই আছে")} action={<Button onClick={() => go(`kisti/${offer.planId}`)}>{tr("Open it", "খুলুন")}</Button>} />
        : !open ? <EmptyState icon="calendar" title={tr("Nothing is left to pay for this sale", "এই বিক্রির কোনো বাকি নেই")} body={tr("A kisti plan needs a sale with a saved customer and money on khata.", "কিস্তির জন্য সংরক্ষিত গ্রাহকের কাছে খাতায় বাকি বিক্রি লাগবে।")} />
        : (
          <div className="space-y-4">
            <div className="rounded-2xl bg-neutral-100 px-4 py-3">
              <div className="flex items-baseline justify-between gap-3"><span className="text-[13px] text-neutral-600">{tr("To pay by kisti", "কিস্তিতে দিতে হবে")}</span><span className="text-[22px] font-bold tabular-nums">{money(total)}</span></div>
              <p className="text-[12.5px] text-neutral-600">{tr("{a} left from the sale, {d} paid already", "বিক্রির বাকি {a}, আগে দেওয়া {d}", { a: money(offer.amount), d: money(offer.down) })}</p>
            </div>
            <SegmentedControl<KistiEvery> value={every} onChange={v => { setEvery(v); setFirst(firstDue(today, v)); }} options={[{ value: "month", label: tr(...EVERY.month) }, { value: "week", label: tr(...EVERY.week) }]} />
            <div className="grid grid-cols-2 gap-3">
              <div><span className="mb-1.5 block text-[12.5px] font-semibold text-neutral-800">{tr("How many", "কয়টি কিস্তি")}</span><QtyInput value={count} onChange={setCount} min={1} max={60} label={tr("instalments", "কিস্তি")} /></div>
              <TextInput type="date" label={tr("First one on", "প্রথমটির তারিখ")} value={first} min={today} onChange={e => setFirst(e.target.value)} />
            </div>
            {(settings.kisti?.charge ?? true) && <MoneyInput label={tr("Kisti charge (optional)", "কিস্তি চার্জ (ঐচ্ছিক)")} paisa={charge} onChange={setCharge} hint={tr("Added to the customer's khata as its own entry. It isn't on the VAT invoice: ask your accountant if VAT applies to it.", "গ্রাহকের খাতায় আলাদা এন্ট্রি হয়। ভ্যাট চালানে থাকে না: এতে ভ্যাট লাগবে কি না হিসাবরক্ষককে জিজ্ঞেস করুন।")} />}
            {dues.length ? (
              <ol className="max-h-56 divide-y divide-neutral-100 overflow-y-auto rounded-xl border border-neutral-200 text-[13px]">
                {dues.map((d, i) => <li key={i} className="flex justify-between gap-3 px-3.5 py-2"><span className="text-neutral-600"><span className="inline-block w-7 tabular-nums">{num(i + 1)}</span>{date(asDay(d.dueOn))}</span><span className="font-semibold tabular-nums">{money(d.amount)}</span></li>)}
              </ol>
            ) : <p className="text-[13px] text-amber-700">{first ? tr("Too many instalments for this amount.", "এই টাকার জন্য কিস্তির সংখ্যা বেশি।") : tr("Pick the first date.", "প্রথম তারিখ বাছুন।")}</p>}
            {mayRemind && <Toggle checked={remind} onChange={setRemind} label={tr("Remind the customer by itself", "গ্রাহককে নিজে থেকে মনে করিয়ে দিন")} description={tr("Before each instalment and while one is late.", "প্রতিটি কিস্তির আগে ও দেরি হলে।")} />}
            {more ? <><GuarantorFields value={g} onChange={setG} photo={photo} onPhoto={setPhoto} /><Textarea label={tr("Note (optional)", "নোট (ঐচ্ছিক)")} value={note} onChange={setNote} rows={2} /></>
              : <Button variant="ghost" icon="plus" onClick={() => setMore(true)}>{tr("Guarantor or note", "জামিনদার বা নোট")}</Button>}
            <Toggle checked={print} onChange={setPrint} label={tr("Print the agreement", "চুক্তি প্রিন্ট করুন")} />
          </div>
        )}
    </Sheet>
  );
}

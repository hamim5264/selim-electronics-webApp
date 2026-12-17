// When customers are reminded of an instalment, what the message says, and whether a kisti charge may be added.
import { useState } from "react";
import { DEFAULT_KISTI } from "@devengine/core/kisti";
import { ApiError } from "../../api/client";
import { sectionVersion } from "../../data/shop/config";
import { refreshAfter } from "../../data/shop/connected";
import { useSaving } from "../../data/shop/shopActions";
import { useShop, useShopTenant } from "../../data/shop/store";
import { saveSection } from "../../data/shop/tillActions";
import { useEntitlement } from "../../entitlements";
import { useLocale } from "../../i18n";
import Button from "../../ui/Button";
import { Select, Toggle } from "../../ui/Form";
import { Dialog } from "../../ui/Sheet";
import { useToast } from "../../ui/Toast";
import { PlanNote, Textarea } from "../kit";

export default function KistiSettings({ onClose }: { onClose: () => void }) {
  const { tr, num } = useLocale(), t = useShopTenant(), toast = useToast(), { can } = useEntitlement();
  const [busy, saving] = useSaving();
  const now = useShop(d => d.settings.kisti), version = useShop(d => sectionVersion(d, "kisti"));
  const [k, setK] = useState(now ?? DEFAULT_KISTI), [base] = useState(version);
  const ok = [k.template, k.templateLate].every(x => x.trim().length >= 10 && x.includes("{amount}"));
  const save = () => saving(async () => {
    try { await saveSection(t, "kisti", { kisti: k }, base); } catch (e) {
      if (e instanceof ApiError && e.code === "version_conflict") void refreshAfter(t, ["settings"]);
      throw e;
    }
    toast(tr("Settings saved", "সেটিংস সংরক্ষিত"));
    onClose();
  });
  return (
    <Dialog open onClose={onClose} size="lg" title={tr("Kisti settings", "কিস্তির সেটিংস")} footer={<><Button variant="ghost" onClick={onClose}>{tr("Cancel", "বাতিল")}</Button><Button loading={busy} disabled={!ok} onClick={() => void save()}>{tr("Save", "সংরক্ষণ")}</Button></>}>
      <div className="space-y-3">
        <Toggle checked={k.remind} onChange={remind => setK({ ...k, remind })} label={tr("Remind customers by SMS", "গ্রাহককে এসএমএসে মনে করান")} description={tr("Once a day, in the morning. It uses your SMS credits and respects customers who opted out.", "দিনে একবার, সকালে। আপনার এসএমএস ক্রেডিট লাগে; যারা বন্ধ রেখেছেন তাদের যায় না।")} />
        {!can("khata.reminders_sms") && <PlanNote>{tr("SMS reminders need a higher plan", "এসএমএস রিমাইন্ডারের জন্য উচ্চতর প্ল্যান লাগবে")}</PlanNote>}
        {k.remind && <>
          <div className="grid gap-3 sm:grid-cols-2">
            <Select label={tr("Before an instalment", "কিস্তির আগে")} value={String(k.beforeDays)} onChange={v => setK({ ...k, beforeDays: Number(v) })} options={[...new Set([0, 1, 2, 3, 5, 7, k.beforeDays])].sort((a, b) => a - b).map(n => ({ value: String(n), label: n === 0 ? tr("On the day", "ওই দিন") : n === 1 ? tr("1 day before", "১ দিন আগে") : tr("{n} days before", "{n} দিন আগে", { n: num(n) }) }))} />
            <Select label={tr("While it is late", "দেরি হলে")} value={String(k.lateEvery)} onChange={v => setK({ ...k, lateEvery: Number(v) })} options={[...new Set([0, 1, 3, 7, 15, k.lateEvery])].sort((a, b) => a - b).map(n => ({ value: String(n), label: n === 0 ? tr("Don't remind", "মনে করাবেন না") : n === 1 ? tr("Every day", "প্রতিদিন") : tr("Every {n} days", "প্রতি {n} দিনে", { n: num(n) }) }))} />
          </div>
          <Textarea label={tr("Message before the date", "তারিখের আগের বার্তা")} value={k.template} onChange={template => setK({ ...k, template })} rows={2} hint={tr("You can use {customer} {shop} {amount} {date} {number}", "{customer} {shop} {amount} {date} {number} ব্যবহার করতে পারেন")} />
          <Textarea label={tr("Message when it is late", "দেরি হলে বার্তা")} value={k.templateLate} onChange={templateLate => setK({ ...k, templateLate })} rows={2} />
          {!ok && <p className="text-[12.5px] text-red-600">{tr("Keep {amount} in both messages.", "দুই বার্তাতেই {amount} রাখুন।")}</p>}
        </>}
        <Toggle checked={k.charge} onChange={charge => setK({ ...k, charge })} label={tr("A kisti charge may be added", "কিস্তি চার্জ যোগ করা যাবে")} description={tr("An extra amount for paying later. It goes to the khata, not on the VAT invoice. Ask your accountant how VAT applies to it.", "পরে পরিশোধের জন্য বাড়তি টাকা। খাতায় যায়, ভ্যাট চালানে নয়। এতে ভ্যাট কীভাবে লাগে হিসাবরক্ষককে জিজ্ঞেস করুন।")} />
      </div>
    </Dialog>
  );
}

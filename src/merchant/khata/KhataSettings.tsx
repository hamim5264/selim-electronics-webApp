// Khata settings: the reminder message, quiet (DND) hours, how long statement links last, when a due is overdue,
// and the drawer variance that needs a reason.
import { useState } from "react";
import { errorText, useShopRun } from "../../data/shop/actions";
import { saveCashSettingsTx, saveKhataSettingsTx } from "../../data/shop/setup";
import { useShop } from "../../data/shop/store";
import { useLocale } from "../../i18n";
import Button from "../../ui/Button";
import { Select, TextInput } from "../../ui/Form";
import { Dialog } from "../../ui/Sheet";
import { useToast } from "../../ui/Toast";
import { Textarea } from "../kit";
import { TakaInput } from "../inventory/shared";

export default function KhataSettings({ onClose }: { onClose: () => void }) {
  const { tr, num } = useLocale();
  const run = useShopRun();
  const toast = useToast();
  const settings = useShop(d => d.settings);
  const [k, setK] = useState(settings.khata);
  const [variance, setVariance] = useState(settings.cash.varianceReasonOver);
  const hours = Array.from({ length: 24 }, (_, h) => ({ value: String(h), label: `${String(h).padStart(2, "0")}:00` }));
  const save = () => {
    try {
      run((d, ctx) => saveCashSettingsTx(saveKhataSettingsTx(d, k, ctx), { varianceReasonOver: variance }, ctx));
      toast(tr("Settings saved", "সেটিংস সংরক্ষিত"), "success");
      onClose();
    } catch (e) { toast(errorText(e), "error"); }
  };
  return (
    <Dialog open onClose={onClose} size="lg" title={tr("Khata and cash settings", "খাতা ও নগদ সেটিংস")}
      footer={<><Button variant="ghost" onClick={onClose}>{tr("Cancel", "বাতিল")}</Button><Button onClick={save}>{tr("Save", "সংরক্ষণ")}</Button></>}>
      <div className="space-y-3">
        <Textarea label={tr("Reminder message", "রিমাইন্ডার বার্তা")} value={k.reminderTemplate} onChange={v => setK({ ...k, reminderTemplate: v })} rows={3}
          hint={tr("Use {customer} {shop} {amount} {pay_link}", "{customer} {shop} {amount} {pay_link} ব্যবহার করুন")} />
        <div className="grid gap-3 sm:grid-cols-2">
          <Select label={tr("Quiet hours start", "নীরব সময় শুরু")} value={String(k.dndStart)} onChange={v => setK({ ...k, dndStart: Number(v) })} options={hours} />
          <Select label={tr("Quiet hours end", "নীরব সময় শেষ")} value={String(k.dndEnd)} onChange={v => setK({ ...k, dndEnd: Number(v) })} options={hours} />
          <TextInput label={tr("Overdue after (days)", "মেয়াদোত্তীর্ণ (দিন পর)")} inputMode="numeric" value={String(k.overdueDays)} onChange={e => setK({ ...k, overdueDays: Number(e.target.value.replace(/\D/g, "")) || 0 })} />
          <TextInput label={tr("Statement links last (days)", "স্টেটমেন্ট লিংকের মেয়াদ (দিন)")} inputMode="numeric" value={String(k.statementDays)} onChange={e => setK({ ...k, statementDays: Number(e.target.value.replace(/\D/g, "")) || 0 })} />
        </div>
        <label className="block">
          <span className="mb-1.5 block text-[12.5px] font-semibold">{tr("Drawer variance that needs a reason", "যে পার্থক্যে কারণ লাগবে")}</span>
          <TakaInput className="w-40" paisa={variance} onChange={setVariance} label={tr("Variance", "পার্থক্য")} />
        </label>
        <p className="text-[12px] text-neutral-500">{tr(`SMS is never sent between ${k.dndStart}:00 and ${k.dndEnd}:00 Bangladesh time; it waits until the morning.`, `বাংলাদেশ সময় ${num(k.dndStart)}টা থেকে ${num(k.dndEnd)}টা পর্যন্ত এসএমএস যায় না; সকালে যায়।`)}</p>
      </div>
    </Dialog>
  );
}

// Settings: what the till allows when stock is short, how long returns are accepted, when a cash count needs a reason.
import { saveSettingsTx } from "../../../data/shop/config";
import { shopConnected } from "../../../data/shop/connected";
import type { ShopSettings } from "../../../data/shop/types";
import { DEFAULT_HELD_DAYS } from "@devengine/core/sales";
import { useEntitlement } from "../../../entitlements";
import { useLocale } from "../../../i18n";
import { toAsciiDigits } from "../../../i18n/format";
import { MoneyInput, StickySaveBar, TextInput, Toggle } from "../../../ui/Form";
import { Card } from "../../kit";
import { useSectionForm } from "..";

type Rules = Pick<ShopSettings, "allowNegativeStock" | "returnWindowDays" | "cash" | "heldDays">;
export default function SellingRulesSection() {
  const { tr } = useLocale();
  const f = useSectionForm<Rules>("selling", s => ({ allowNegativeStock: s.allowNegativeStock, returnWindowDays: s.returnWindowDays, cash: s.cash, heldDays: s.heldDays }));
  const { can } = useEntitlement();
  const { value: v, setValue: setV } = f;
  return (
    <fieldset disabled={!f.writable} className="space-y-4">
      <Card title={tr("At the till", "ক্যাশ কাউন্টারে")}>
        <Toggle checked={v.allowNegativeStock} onChange={x => setV({ ...v, allowNegativeStock: x })} label={tr("Sell when stock shows zero", "স্টক শূন্য দেখালেও বিক্রি")} description={tr("The stock goes below zero until you receive or count it. Items with serial numbers or batches always need stock.", "মাল গ্রহণ বা গণনা না করা পর্যন্ত স্টক শূন্যের নিচে যাবে। সিরিয়াল বা ব্যাচের পণ্যে সবসময় স্টক লাগবে।")} />
      </Card>
      <Card title={tr("Returns", "ফেরত")}>
        <TextInput label={tr("Days a return is accepted", "কত দিন ফেরত নেওয়া হবে")} inputMode="numeric" className="max-w-[160px]" value={String(v.returnWindowDays)} hint={tr("Later returns need a manager's PIN.", "এর পরে ম্যানেজারের পিন লাগবে।")}
          onChange={e => setV({ ...v, returnWindowDays: Math.min(365, Number(toAsciiDigits(e.target.value).replace(/\D/g, "")) || 0) })} />
      </Card>
      {shopConnected && can("pos.hold_resume") && (
        <Card title={tr("Held sales", "হোল্ড করা বিক্রি")}>
          <TextInput label={tr("Days a held sale waits", "হোল্ড করা বিক্রি কত দিন থাকবে")} inputMode="numeric" className="max-w-[160px]" value={String(v.heldDays ?? DEFAULT_HELD_DAYS)} hint={tr("After that it leaves the list by itself. 1 to 90 days.", "এরপর তালিকা থেকে নিজে থেকেই চলে যাবে। ১ থেকে ৯০ দিন।")}
            onChange={e => setV({ ...v, heldDays: Math.max(1, Math.min(90, Number(toAsciiDigits(e.target.value).replace(/\D/g, "")) || 1)) })} />
        </Card>
      )}
      <Card title={tr("Closing the drawer", "ড্রয়ার বন্ধ")}>
        <MoneyInput label={tr("Ask for a reason when the count is off by more than", "গণনার পার্থক্য এর বেশি হলে কারণ চাই")} paisa={v.cash.varianceReasonOver} onChange={x => setV({ ...v, cash: { ...v.cash, varianceReasonOver: x } })} />
      </Card>
      <StickySaveBar dirty={f.dirty} saving={f.saving} onSave={() => void f.save((d, x, base, c) => saveSettingsTx(d, "selling", x, base, c), undefined, x => x)} onDiscard={f.discard} />
    </fieldset>
  );
}

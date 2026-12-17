// Customer groups (customers.groups): a group can carry a price list and/or an automatic % discount at the till.
import { useState } from "react";
import { useMoneyActions } from "../../data/shop/moneyActions";
import { useSaving } from "../../data/shop/shopActions";
import { useShop } from "../../data/shop/store";
import { shopConnected } from "../../data/shop/connected";
import { useEntitlement } from "../../entitlements";
import { LevelFields, LevelSuggestions, draftOf, levelOf, levelSummary, levelWrong, type LevelDraft } from "./DealerLevel";
import type { CustomerGroup } from "../../data/shop/types";
import { useLocale } from "../../i18n";
import Button from "../../ui/Button";
import { Select, TextInput } from "../../ui/Form";
import { Dialog } from "../../ui/Sheet";
import { useToast } from "../../ui/Toast";

type Form = { id?: string; name: string; nameBn: string; discountPct: string; priceListId: string; level: LevelDraft | null };
const blank: Form = { name: "", nameBn: "", discountPct: "", priceListId: "", level: null };

export default function GroupsDialog({ onClose }: { onClose: () => void }) {
  const { tr, bn, num, money } = useLocale();
  const { can } = useEntitlement();
  const levels = shopConnected && can("pack.wholesale");
  const actions = useMoneyActions();
  const [busy, saving] = useSaving();
  const toast = useToast();
  const groups = useShop(d => d.customerGroups);
  const customers = useShop(d => d.customers);
  const priceLists = useShop(d => d.priceLists);
  const [f, setF] = useState<Form>(blank);
  const edit = (g: CustomerGroup) => setF({ id: g.id, name: g.name, nameBn: g.nameBn, discountPct: g.discountPct ? String(g.discountPct) : "", priceListId: g.priceListId ?? "", level: g.level ? draftOf(g.level) : null });
  const save = () => saving(async () => {
    await actions.saveGroup({ id: f.id, name: f.name, nameBn: f.nameBn, discountPct: Number(f.discountPct) || undefined, priceListId: f.priceListId || null, ...(shopConnected ? { level: f.level ? levelOf(f.level) : null } : {}) });
    toast(tr("Group saved", "গ্রুপ সংরক্ষিত"), "success");
    setF(blank);
  });
  const remove = (g: CustomerGroup) => saving(async () => {
    await actions.removeGroup(g.id);
    if (f.id === g.id) setF(blank);
    toast(tr("Group removed", "গ্রুপ মুছে ফেলা হয়েছে"));
  });
  return (
    <Dialog open onClose={onClose} title={tr("Customer groups", "গ্রাহক গ্রুপ")} size="lg">
      <div className="space-y-4">
        {levels && groups.some(g => g.level?.suggest) && <LevelSuggestions />}
        <ul className="divide-y divide-neutral-100 rounded-2xl border border-neutral-200">
          {groups.map(g => (
            <li key={g.id} className="flex items-center gap-3 px-3 py-2.5">
              <span className="min-w-0 flex-1"><span className="block text-[13.5px] font-semibold">{bn ? g.nameBn : g.name}</span>
                <span className="block text-[12px] text-neutral-500">{[g.discountPct ? tr(`${g.discountPct}% off at the till`, `ক্যাশে ${g.discountPct}% ছাড়`) : null, g.priceListId ? priceLists.find(p => p.id === g.priceListId)?.name : null, g.level ? levelSummary(g.level, tr, num, money) : null, tr(`${customers.filter(c => c.groupId === g.id).length} customers`, `${num(customers.filter(c => c.groupId === g.id).length)} জন`)].filter(Boolean).join(" · ")}</span></span>
              <Button size="sm" variant="ghost" disabled={busy} onClick={() => edit(g)}>{tr("Edit", "সম্পাদনা")}</Button>
              <Button size="sm" variant="ghost" disabled={busy} onClick={() => void remove(g)}>{tr("Delete", "মুছুন")}</Button>
            </li>
          ))}
          {!groups.length && <li className="px-3 py-3 text-[13px] text-neutral-500">{tr("No groups yet", "এখনো কোনো গ্রুপ নেই")}</li>}
        </ul>
        <div className="rounded-2xl bg-neutral-50 p-3">
          <div className="mb-2 text-[13px] font-bold">{f.id ? tr("Edit group", "গ্রুপ সম্পাদনা") : tr("New group", "নতুন গ্রুপ")}</div>
          <div className="grid gap-2 sm:grid-cols-2">
            <TextInput label={tr("Name", "নাম")} value={f.name} onChange={e => setF({ ...f, name: e.target.value })} placeholder="VIP" />
            <TextInput label={tr("Name in Bangla", "বাংলায় নাম")} value={f.nameBn} onChange={e => setF({ ...f, nameBn: e.target.value })} />
            <TextInput label={tr("Automatic discount % (optional)", "স্বয়ংক্রিয় ছাড় % (ঐচ্ছিক)")} inputMode="decimal" value={f.discountPct} onChange={e => setF({ ...f, discountPct: e.target.value.replace(/[^0-9.]/g, "") })} />
            <Select label={tr("Price list (optional)", "মূল্য তালিকা (ঐচ্ছিক)")} value={f.priceListId} onChange={v => setF({ ...f, priceListId: v })} options={[{ value: "", label: tr("Retail price", "খুচরা মূল্য") }, ...priceLists.map(p => ({ value: p.id, label: bn ? p.nameBn : p.name }))]} />
          </div>
          {shopConnected && (levels || f.level) && <LevelFields key={f.id ?? "new"} value={f.level} onChange={level => setF({ ...f, level })} />}
          <div className="mt-2 flex gap-2">
            <Button size="sm" loading={busy} disabled={f.name.trim().length < 2 || (!!f.level && !!levelWrong(f.level))} onClick={() => void save()}>{tr("Save group", "গ্রুপ সংরক্ষণ")}</Button>
            {f.id && <Button size="sm" variant="ghost" onClick={() => setF(blank)}>{tr("New instead", "নতুন")}</Button>}
          </div>
        </div>
      </div>
    </Dialog>
  );
}

// How money was paid or given: the method, its reference, and which drawer cash goes into or comes out of.
import { drawerSession } from "../../data/shop/money";
import { useShop } from "../../data/shop/store";
import type { PayMethod } from "../../data/shop/types";
import { useLocale } from "../../i18n";
import { TextInput } from "../../ui/Form";
import Icon from "../../ui/Icon";
import { savedRegister } from "../../hardware/device";
import { useEntitlement } from "../../entitlements";
import { MethodChips, NEEDS_REF, useNames } from "./shared";

export type PayChoice = { method: PayMethod; ref: string };
export const CASH: PayChoice = { method: "cash", ref: "" };
export const payReady = (p: PayChoice) => !NEEDS_REF.includes(p.method) || p.ref.trim().length >= 4;

/** The open drawer of this counter, or any open one at the branch. Undefined for money that isn't cash. */
export function useDrawer(branchId: string, method: PayMethod) {
  const { tenant } = useEntitlement(), sessions = useShop(d => d.sessions);
  return method === "cash" ? drawerSession({ sessions }, branchId, savedRegister(tenant.id, branchId)) : undefined;
}

export default function PayFields({ value, onChange, branchId, label, out }: { value: PayChoice; onChange: (p: PayChoice) => void; branchId: string; label?: string; /** money goes out */ out?: boolean }) {
  const { tr } = useLocale(), names = useNames(), drawer = useDrawer(branchId, value.method);
  return (
    <div className="space-y-2">
      <span className="block text-[12.5px] font-semibold text-neutral-800">{label ?? tr("Paid by", "পরিশোধের মাধ্যম")}</span>
      <MethodChips value={value.method} onChange={method => onChange({ ...value, method })} options={["cash", "bkash", "nagad", "rocket", "bank", "card"]} />
      {NEEDS_REF.includes(value.method) && <TextInput label={tr("Transaction ID or reference", "ট্রানজেকশন আইডি বা রেফারেন্স")} value={value.ref} maxLength={80} onChange={e => onChange({ ...value, ref: e.target.value })} />}
      {value.method === "cash" && <p className="flex items-center gap-1.5 text-[12px] text-neutral-500"><Icon name="pos" size={13} />{drawer
        ? (out ? tr("Comes out of the {r} drawer", "{r} ড্রয়ার থেকে যাবে", { r: names.register(drawer.registerId) }) : tr("Goes into the {r} drawer", "{r} ড্রয়ারে যাবে", { r: names.register(drawer.registerId) }))
        : tr("No drawer is open here, so it isn't counted in one.", "এখানে কোনো ড্রয়ার খোলা নেই, তাই ড্রয়ারের হিসাবে আসবে না।")}</p>}
    </div>
  );
}

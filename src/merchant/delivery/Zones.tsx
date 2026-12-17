// Delivery zones and charges (docs/phase-E §4): base charge for the first kg(s), per extra kg, COD fee, free above.
// The zone with no districts is the fallback for everywhere else.
import { useState } from "react";
import { ALL_DISTRICTS } from "../../data/bdAddress";
import { useOrderActions } from "../../data/shop/orderActions";
import { useSaving } from "../../data/shop/shopActions";
import { useShop } from "../../data/shop/store";
import type { DeliveryZone } from "../../data/shop/types";
import { useLocale } from "../../i18n";
import Button from "../../ui/Button";
import { MoneyInput, TextInput } from "../../ui/Form";
import { Dialog } from "../../ui/Sheet";
import { useToast } from "../../ui/Toast";
import { useConfirm } from "../../ui/Confirm";
import { Card } from "../kit";
import { useOrderRights } from "../orders/shared";

export default function Zones() {
  const { tr, bn, money, num } = useLocale();
  const { settings: writable } = useOrderRights();
  const zones = useShop(d => d.zones);
  const [edit, setEdit] = useState<DeliveryZone | null | undefined>(undefined);
  return (
    <div className="space-y-4">
      <div className="flex justify-end"><Button icon="plus" disabled={!writable} onClick={() => setEdit(null)}>{tr("Add zone", "জোন যোগ")}</Button></div>
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {zones.map(z => (
          <Card key={z.id} title={(bn && z.nameBn) || z.name} subtitle={z.etaText} actions={<Button size="sm" variant="ghost" disabled={!writable} onClick={() => setEdit(z)}>{tr("Edit", "এডিট")}</Button>}>
            <dl className="space-y-1 text-[13px]">
              <div className="flex justify-between"><dt className="text-neutral-500">{tr(`First ${z.baseKg} kg`, `প্রথম ${num(z.baseKg)} কেজি`)}</dt><dd className="font-semibold tabular-nums">{money(z.baseCharge)}</dd></div>
              <div className="flex justify-between"><dt className="text-neutral-500">{tr("Each extra kg", "প্রতি অতিরিক্ত কেজি")}</dt><dd className="tabular-nums">{money(z.perExtraKg)}</dd></div>
              <div className="flex justify-between"><dt className="text-neutral-500">{tr("COD fee", "সিওডি ফি")}</dt><dd className="tabular-nums">{num(z.codFeePct)}%</dd></div>
              {z.freeAbove ? <div className="flex justify-between"><dt className="text-neutral-500">{tr("Free above", "এর বেশি হলে ফ্রি")}</dt><dd className="tabular-nums">{money(z.freeAbove)}</dd></div> : null}
            </dl>
            <p className="mt-2 text-[12px] text-neutral-500">{z.districts.length || z.upazilas?.length ? [...z.districts, ...(z.upazilas ?? [])].join(", ") : tr("Every other district", "অন্য সব জেলা")}</p>
          </Card>
        ))}
      </div>
      {edit !== undefined && <ZoneDialog zone={edit} onClose={() => setEdit(undefined)} />}
    </div>
  );
}

function ZoneDialog({ zone, onClose }: { zone: DeliveryZone | null; onClose: () => void }) {
  const { tr } = useLocale();
  const toast = useToast();
  const confirm = useConfirm();
  const actions = useOrderActions();
  const [busy, saving] = useSaving();
  const [z, setZ] = useState<Omit<DeliveryZone, "id"> & { id?: string }>(zone ?? { name: "", nameBn: "", districts: [], baseCharge: 12000, baseKg: 1, perExtraKg: 2000, codFeePct: 1, freeAbove: null, etaText: "2–3 days" });
  const fallback = zone && !zone.districts.length && !zone.upazilas?.length;
  const [districts, setDistricts] = useState(z.districts.join(", "));
  const save = () => {
    const list = districts.split(",").map(s => s.trim()).filter(Boolean);
    const bad = list.find(d => !ALL_DISTRICTS.includes(d));
    if (bad) { toast(tr(`Unknown district: ${bad}`, `অজানা জেলা: ${bad}`), "error"); return; }
    void saving(async () => { await actions.saveZone({ ...z, districts: fallback ? [] : list }); toast(tr("Zone saved", "জোন সেভ হয়েছে"), "success"); onClose(); });
  };
  const remove = () => void saving(async () => {
    if (!(await confirm({ title: tr(`Delete “${zone!.name}”?`, `“${zone!.nameBn || zone!.name}” মুছবেন?`), body: tr("Its districts then use the charges of the zone for everywhere else.", "এর জেলাগুলোতে অন্য সব জেলার চার্জ লাগবে।"), tone: "danger", confirmLabel: tr("Delete", "মুছুন") }))) return;
    await actions.removeZone(zone!.id);
    onClose();
  });
  return (
    <Dialog open onClose={onClose} title={zone ? tr("Edit zone", "জোন এডিট") : tr("New zone", "নতুন জোন")}
      footer={<div className="flex items-center gap-2">{zone && !fallback && <Button variant="ghost" icon="trash" onClick={remove}>{tr("Delete", "মুছুন")}</Button>}<span className="ml-auto flex gap-2"><Button variant="secondary" onClick={onClose}>{tr("Cancel", "বাতিল")}</Button><Button loading={busy} onClick={save}>{tr("Save", "সেভ")}</Button></span></div>}>
      <div className="grid gap-3 sm:grid-cols-2">
        <TextInput label={tr("Name", "নাম")} value={z.name} onChange={e => setZ({ ...z, name: e.target.value })} />
        <TextInput label={tr("Name (Bangla)", "নাম (বাংলা)")} value={z.nameBn} onChange={e => setZ({ ...z, nameBn: e.target.value })} />
        {!fallback && <div className="sm:col-span-2"><TextInput label={tr("Districts (comma separated)", "জেলা (কমা দিয়ে)")} value={districts} onChange={e => setDistricts(e.target.value)} placeholder="Gazipur, Narayanganj" /></div>}
        <MoneyInput label={tr("Base charge", "মূল চার্জ")} paisa={z.baseCharge} onChange={v => setZ({ ...z, baseCharge: v })} />
        <TextInput label={tr("Covers (kg)", "কত কেজি পর্যন্ত")} inputMode="decimal" value={String(z.baseKg)} onChange={e => setZ({ ...z, baseKg: Number(e.target.value) || 0 })} />
        <MoneyInput label={tr("Each extra kg", "প্রতি অতিরিক্ত কেজি")} paisa={z.perExtraKg} onChange={v => setZ({ ...z, perExtraKg: v })} />
        <TextInput label={tr("COD fee (%)", "সিওডি ফি (%)")} inputMode="decimal" value={String(z.codFeePct)} onChange={e => setZ({ ...z, codFeePct: Number(e.target.value) || 0 })} />
        <MoneyInput label={tr("Free delivery above (0 = never)", "এর বেশি হলে ফ্রি (০ = কখনো না)")} paisa={z.freeAbove ?? 0} onChange={v => setZ({ ...z, freeAbove: v || null })} />
        <TextInput label={tr("Delivery time", "ডেলিভারি সময়")} value={z.etaText} onChange={e => setZ({ ...z, etaText: e.target.value })} />
      </div>
    </Dialog>
  );
}

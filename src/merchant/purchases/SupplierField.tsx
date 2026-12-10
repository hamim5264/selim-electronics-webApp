// Supplier picker with quick add, shared by the PO editor and goods receipt.
import { useState } from "react";
import { saveSupplierTx } from "../../data/shop/core";
import { errorText, useShopRun } from "../../data/shop/actions";
import { useShop } from "../../data/shop/store";
import { useLocale } from "../../i18n";
import Button from "../../ui/Button";
import { TextInput } from "../../ui/Form";
import { Dialog } from "../../ui/Sheet";
import { useToast } from "../../ui/Toast";

// ── supplier quick add ──────────────────────────────────────────────────────────
export function QuickSupplier({ open, onClose, onAdded }: { open: boolean; onClose: () => void; onAdded: (id: string) => void }) {
  const { tr } = useLocale();
  const run = useShopRun();
  const toast = useToast();
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const save = () => {
    try {
      const { supplier } = run((d, ctx) => saveSupplierTx(d, { name: name.trim(), phone: phone.trim() }, ctx));
      toast(tr(`${supplier.name} added`, `${supplier.name} যোগ হয়েছে`));
      onAdded(supplier.id); setName(""); setPhone(""); onClose();
    } catch (e) { toast(errorText(e), "error"); }
  };
  return (
    <Dialog open={open} onClose={onClose} title={tr("Add supplier", "সরবরাহকারী যোগ")} size="sm"
      footer={<div className="flex justify-end gap-2"><Button variant="ghost" onClick={onClose}>{tr("Cancel", "বাতিল")}</Button><Button disabled={!name.trim() || phone.trim().length < 6} onClick={save}>{tr("Add", "যোগ")}</Button></div>}>
      <div className="space-y-3">
        <TextInput data-autofocus label={tr("Name", "নাম")} value={name} onChange={e => setName(e.target.value)} />
        <TextInput label={tr("Phone", "ফোন")} inputMode="tel" value={phone} onChange={e => setPhone(e.target.value)} placeholder="01XXXXXXXXX" />
      </div>
    </Dialog>
  );
}

/** Supplier select with "+ New supplier". */
export function SupplierField({ value, onChange }: { value: string; onChange: (id: string) => void }) {
  const { tr } = useLocale();
  const suppliers = useShop(d => d.suppliers);
  const [adding, setAdding] = useState(false);
  return (
    <div className="space-y-1.5">
      <span className="block text-[12.5px] font-semibold text-neutral-800">{tr("Supplier", "সরবরাহকারী")}</span>
      <div className="flex gap-2">
        <select aria-label={tr("Supplier", "সরবরাহকারী")} value={value} onChange={e => onChange(e.target.value)} className="h-11 min-w-0 flex-1 rounded-xl border border-neutral-200 bg-white px-3 text-[14px] focus:border-black focus:outline-none">
          <option value="">{tr("Pick a supplier", "সরবরাহকারী বাছুন")}</option>
          {suppliers.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
        <Button variant="secondary" icon="plus" className="h-11" onClick={() => setAdding(true)}>{tr("New", "নতুন")}</Button>
      </div>
      <QuickSupplier open={adding} onClose={() => setAdding(false)} onAdded={onChange} />
    </div>
  );
}

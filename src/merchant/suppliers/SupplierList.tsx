// Suppliers: list with what we owe (by age), add/edit with an opening balance. Each opens its ledger.
import { useState } from "react";
import { useEntitlement } from "../../entitlements";
import { mockNow } from "../../data/mock/store";
import { shopConnected } from "../../data/shop/connected";
import { useSaving, useShopActions } from "../../data/shop/shopActions";
import { supplierAgeing } from "../../data/shop/ledger";
import { useShop } from "../../data/shop/store";
import type { Supplier } from "../../data/shop/types";
import { useLocale } from "../../i18n";
import { toAsciiDigits } from "../../i18n/format";
import { exportTables } from "../../workspace/export";
import Avatar from "../../ui/Avatar";
import Button from "../../ui/Button";
import DataView, { type Column } from "../../ui/DataView";
import { StatCard, StatusBadge } from "../../ui/Display";
import { TextInput } from "../../ui/Form";
import Sheet from "../../ui/Sheet";
import { EmptyState } from "../../ui/States";
import { useToast } from "../../ui/Toast";
import { useCan } from "../access";
import { ExportMenu, FilterSelect, Page, SearchBox, Textarea, useMerchantNav } from "../kit";
import { TakaInput } from "../inventory/shared";

type Form = { id?: string; name: string; phone: string; contact: string; bin: string; address: string; opening: number };
const blank: Form = { name: "", phone: "", contact: "", bin: "", address: "", opening: 0 };

export default function SupplierList({ payablesOnly = false }: { payablesOnly?: boolean }) {
  const { tr, money, num } = useLocale();
  const { can } = useEntitlement();
  const writable = useCan()("suppliers.create", { write: true });
  const { go } = useMerchantNav();
  const db = useShop(d => d);
  const now = mockNow();
  const [q, setQ] = useState("");
  const [show, setShow] = useState(payablesOnly ? "owed" : "all");
  const [form, setForm] = useState<Form | null>(null);
  const s = toAsciiDigits(q).trim().toLowerCase();
  const rows = db.suppliers
    .filter(x => !s || `${x.name} ${x.phone} ${x.contact ?? ""}`.toLowerCase().includes(s))
    .filter(x => show === "all" || (show === "owed" ? x.payable > 0 : supplierAgeing(db, x.id, now).oldestDays > 30 && x.payable > 0))
    .sort((a, b) => b.payable - a.payable || a.name.localeCompare(b.name));
  const total = db.suppliers.reduce((t, x) => t + x.payable, 0);
  const over30 = db.suppliers.reduce((t, x) => { const a = supplierAgeing(db, x.id, now); return t + a.b30 + a.b60 + a.b90; }, 0);
  const paidMonth = shopConnected ? db.suppliers.reduce((t, x) => t + (x.paidThisMonth ?? 0), 0) : db.supplierEntries.filter(e => e.kind === "payment" && !e.reversedBy && e.at.slice(0, 7) === now.toISOString().slice(0, 7)).reduce((t, e) => t + e.amount, 0);
  const lastGrn = (id: string) => db.grns.filter(g => g.supplierId === id).reduce<string | null>((m, g) => (!m || g.at > m ? g.at : m), null);

  const exportList = async (format: "csv" | "pdf" | "xlsx") => {
    await exportTables(format, "suppliers", [{
      title: "Suppliers", subtitle: `${rows.length} suppliers`,
      columns: [{ header: "Supplier" }, { header: "Phone" }, { header: "BIN" }, { header: "0-30", align: "right", money: true }, { header: "31-60", align: "right", money: true }, { header: "60+", align: "right", money: true }, { header: "Payable", align: "right", money: true }],
      rows: rows.map(x => { const a = supplierAgeing(db, x.id, now); return [x.name, x.phone, x.bin ?? "", a.b0, a.b30, a.b60 + a.b90, x.payable]; }),
      totals: ["Total", "", "", null, null, null, rows.reduce((t, x) => t + x.payable, 0)],
    }], { kicker: "Suppliers", now });
  };

  const columns: Column<Supplier>[] = [
    { key: "n", header: tr("Supplier", "সরবরাহকারী"), render: x => <span className="flex items-center gap-3"><Avatar name={x.name} size={32} /><span className="min-w-0"><span className="block truncate font-semibold text-black">{x.name}</span>{x.contact && <span className="block text-[12px] text-neutral-500">{x.contact}</span>}</span></span> },
    { key: "p", header: tr("Phone", "ফোন"), render: x => <span className="tabular-nums text-neutral-700">{x.phone}</span> },
    { key: "b", header: "BIN", hideMd: true, render: x => <span className="font-mono text-[12.5px] text-neutral-600">{x.bin || "—"}</span> },
    { key: "g", header: tr("Last delivery", "শেষ ডেলিভারি"), hideMd: true, render: x => { const l = lastGrn(x.id); return <span className="text-neutral-600">{l ? l.slice(0, 10) : "—"}</span>; } },
    { key: "age", header: tr("Oldest", "পুরোনো"), align: "right", hideMd: true, render: x => { const a = supplierAgeing(db, x.id, now); return x.payable > 0 ? <StatusBadge tone={a.oldestDays > 60 ? "danger" : a.oldestDays > 30 ? "warning" : "neutral"}>{tr(`${a.oldestDays} days`, `${num(a.oldestDays)} দিন`)}</StatusBadge> : <span className="text-neutral-400">—</span>; } },
    { key: "pay", header: tr("We owe", "দেনা"), align: "right", render: x => <span className={`font-semibold tabular-nums ${x.payable > 0 ? "text-black" : "text-neutral-400"}`}>{money(x.payable)}</span> },
  ];

  return (
    <Page title={payablesOnly ? tr("Supplier payables", "সরবরাহকারী দেনা") : tr("Suppliers", "সরবরাহকারী")} subtitle={tr("Whom you buy from and what you owe them", "যাদের কাছ থেকে কেনেন ও কত দেনা")}
      actions={<>
        {can("reports.export") && <ExportMenu onExport={exportList} />}
        <Button icon="plus" disabled={!writable} onClick={() => setForm({ ...blank })}>{tr("Add supplier", "সরবরাহকারী যোগ")}</Button>
      </>}>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label={tr("You will give", "দেবেন")} value={money(total)} icon="wallet" sub={tr(`${db.suppliers.filter(x => x.payable > 0).length} suppliers`, `${num(db.suppliers.filter(x => x.payable > 0).length)} জন`)} />
        <StatCard label={tr("Older than 30 days", "৩০ দিনের বেশি")} value={money(over30)} icon="clock" trend={over30 ? "down" : undefined} sub={over30 ? tr("pay these first", "আগে এগুলো দিন") : undefined} />
        <StatCard label={tr("Paid this month", "এ মাসে পরিশোধ")} value={money(paidMonth)} icon="banknote" />
        <StatCard label={tr("Suppliers", "সরবরাহকারী")} value={num(db.suppliers.length)} icon="suppliers" />
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <SearchBox value={q} onChange={setQ} placeholder={tr("Search name or phone", "নাম বা ফোন খুঁজুন")} />
        <FilterSelect label={tr("Show", "দেখান")} value={show} onChange={setShow} options={[{ value: "all", label: tr("All", "সব") }, { value: "owed", label: tr("We owe them", "দেনা আছে") }, { value: "old", label: tr("Owed over 30 days", "৩০ দিনের বেশি দেনা") }]} />
        <span className="ml-auto text-[12.5px] text-neutral-500">{num(rows.length)} {tr("suppliers", "সরবরাহকারী")}</span>
      </div>
      <DataView rows={rows} columns={columns} rowKey={x => x.id} onRowClick={x => go(`suppliers/${x.id}`)}
        empty={<EmptyState icon="suppliers" title={tr("No suppliers here", "কোনো সরবরাহকারী নেই")} action={writable ? <Button icon="plus" onClick={() => setForm({ ...blank })}>{tr("Add supplier", "সরবরাহকারী যোগ")}</Button> : undefined} />}
        renderCard={x => (
          <div className="flex items-center gap-3">
            <Avatar name={x.name} size={38} />
            <span className="min-w-0 flex-1"><span className="block truncate text-[14px] font-semibold text-black">{x.name}</span><span className="block text-[12px] text-neutral-500">{x.phone}</span></span>
            <span className="shrink-0 text-right"><span className="block text-[11.5px] text-neutral-500">{tr("We owe", "দেনা")}</span><span className="block text-[14px] font-bold tabular-nums">{money(x.payable)}</span></span>
          </div>
        )} />
      <SupplierSheet form={form} onClose={() => setForm(null)} onSaved={id => go(`suppliers/${id}`)} />
    </Page>
  );
}

export function SupplierSheet({ form, onClose, onSaved }: { form: Form | null; onClose: () => void; onSaved?: (id: string) => void }) {
  const { tr } = useLocale();
  const act = useShopActions();
  const [busy, saving] = useSaving();
  const toast = useToast();
  const [f, setF] = useState<Form>(blank);
  const [seen, setSeen] = useState<Form | null>(null);
  if (form !== seen) { setSeen(form); if (form) setF(form); }
  const set = (k: keyof Form) => (e: React.ChangeEvent<HTMLInputElement>) => setF(x => ({ ...x, [k]: e.target.value }));
  const valid = f.name.trim().length > 1 && toAsciiDigits(f.phone).replace(/\D/g, "").length >= 6;
  const save = () => void saving(async () => {
    const supplier = await act.saveSupplier({
      id: f.id, name: f.name.trim(), phone: toAsciiDigits(f.phone).trim(), contact: f.contact.trim() || undefined, bin: f.bin.trim() || undefined, address: f.address.trim() || undefined,
      opening: f.id ? undefined : f.opening,
    });
    toast(f.id ? tr(`${supplier.name} updated`, `${supplier.name} হালনাগাদ হয়েছে`) : tr(`${supplier.name} added`, `${supplier.name} যোগ হয়েছে`), "success");
    onClose();
    if (!f.id) onSaved?.(supplier.id);
  });
  return (
    <Sheet open={!!form} onClose={onClose} title={f.id ? tr("Edit supplier", "সরবরাহকারী সম্পাদনা") : tr("Add supplier", "সরবরাহকারী যোগ")}
      footer={<div className="flex justify-end gap-2"><Button variant="ghost" onClick={onClose}>{tr("Cancel", "বাতিল")}</Button><Button loading={busy} disabled={!valid} onClick={save}>{tr("Save", "সংরক্ষণ")}</Button></div>}>
      <div className="space-y-3">
        <TextInput data-autofocus label={tr("Business name", "প্রতিষ্ঠানের নাম")} value={f.name} onChange={set("name")} />
        <TextInput label={tr("Phone", "ফোন")} inputMode="tel" value={f.phone} onChange={set("phone")} placeholder="01XXXXXXXXX" />
        <TextInput label={tr("Contact person (optional)", "যোগাযোগের ব্যক্তি (ঐচ্ছিক)")} value={f.contact} onChange={set("contact")} />
        <TextInput label={tr("BIN (optional)", "BIN (ঐচ্ছিক)")} value={f.bin} onChange={set("bin")} hint={tr("Needed to claim input VAT on their bills (Mushak-6.1)", "তাদের বিলে উপকরণ কর রেয়াতের জন্য প্রয়োজন")} />
        <Textarea label={tr("Address (optional)", "ঠিকানা (ঐচ্ছিক)")} value={f.address} onChange={v => setF(x => ({ ...x, address: v }))} rows={2} />
        {!f.id && (
          <label className="block">
            <span className="mb-1.5 block text-[12.5px] font-semibold text-neutral-800">{tr("You already owe them (opening balance)", "আগের দেনা (শুরুর ব্যালান্স)")}</span>
            <TakaInput className="w-48" paisa={f.opening} onChange={v => setF(x => ({ ...x, opening: v }))} label={tr("Opening balance", "শুরুর ব্যালান্স")} />
          </label>
        )}
      </div>
    </Sheet>
  );
}
export type SupplierForm = Form;

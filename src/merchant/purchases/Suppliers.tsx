// Suppliers: list, add/edit, what we owe them (from goods receipts) and their orders. Payments and the ledger come in phase D.
import { useState } from "react";
import { saveSupplierTx } from "../../data/shop/core";
import { errorText, useShopRun } from "../../data/shop/actions";
import { useShop } from "../../data/shop/store";
import type { Supplier } from "../../data/shop/types";
import { useLocale } from "../../i18n";
import { toAsciiDigits } from "../../i18n/format";
import Avatar from "../../ui/Avatar";
import Button from "../../ui/Button";
import DataView, { type Column } from "../../ui/DataView";
import { StatCard } from "../../ui/Display";
import { TextInput } from "../../ui/Form";
import Sheet from "../../ui/Sheet";
import { EmptyState } from "../../ui/States";
import { useToast } from "../../ui/Toast";
import { Page, SearchBox, Textarea, useWritable } from "../kit";

type Form = { id?: string; name: string; phone: string; contact: string; bin: string; address: string };
const blank: Form = { name: "", phone: "", contact: "", bin: "", address: "" };

export default function Suppliers() {
  const { tr, money, num } = useLocale();
  const writable = useWritable();
  const db = useShop(d => d);
  const [q, setQ] = useState("");
  const [form, setForm] = useState<Form | null>(null);
  const s = toAsciiDigits(q).trim().toLowerCase();
  const rows = db.suppliers.filter(x => !s || `${x.name} ${x.phone} ${x.contact ?? ""}`.toLowerCase().includes(s)).sort((a, b) => b.payable - a.payable || a.name.localeCompare(b.name));
  const pos = (id: string) => db.purchaseOrders.filter(p => p.supplierId === id);
  const open = (id: string) => pos(id).filter(p => p.status === "ordered" || p.status === "partially_received").length;
  const totalPayable = db.suppliers.reduce((t, x) => t + x.payable, 0);
  const edit = (x: Supplier) => setForm({ id: x.id, name: x.name, phone: x.phone, contact: x.contact ?? "", bin: x.bin ?? "", address: x.address ?? "" });

  const columns: Column<Supplier>[] = [
    { key: "n", header: tr("Supplier", "সরবরাহকারী"), render: x => <span className="flex items-center gap-3"><Avatar name={x.name} size={32} /><span className="min-w-0"><span className="block truncate font-semibold text-black">{x.name}</span>{x.contact && <span className="block text-[12px] text-neutral-500">{x.contact}</span>}</span></span> },
    { key: "p", header: tr("Phone", "ফোন"), render: x => <a href={`tel:${x.phone}`} onClick={e => e.stopPropagation()} className="tabular-nums text-neutral-700 hover:text-black">{x.phone}</a> },
    { key: "b", header: "BIN", hideMd: true, render: x => <span className="font-mono text-[12.5px] text-neutral-600">{x.bin || "—"}</span> },
    { key: "o", header: tr("Orders", "অর্ডার"), align: "right", render: x => <span className="tabular-nums">{num(pos(x.id).length)}{open(x.id) ? <span className="text-neutral-500"> · {num(open(x.id))} {tr("open", "খোলা")}</span> : null}</span> },
    { key: "pay", header: tr("We owe", "দেনা"), align: "right", render: x => <span className={`font-semibold tabular-nums ${x.payable > 0 ? "text-black" : "text-neutral-400"}`}>{money(x.payable)}</span> },
    { key: "a", header: "", align: "right", render: x => <span className="flex justify-end gap-1">
      <Button size="sm" variant="secondary" onClick={e => { e.stopPropagation(); edit(x); }} disabled={!writable}>{tr("Edit", "সম্পাদনা")}</Button>
    </span> },
  ];

  return (
    <Page title={tr("Suppliers", "সরবরাহকারী")} subtitle={tr("The people you buy stock from", "যাদের কাছ থেকে স্টক কেনেন")}
      actions={<Button icon="plus" disabled={!writable} onClick={() => setForm({ ...blank })}>{tr("Add supplier", "সরবরাহকারী যোগ")}</Button>}>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
        <StatCard label={tr("Suppliers", "সরবরাহকারী")} value={num(db.suppliers.length)} icon="suppliers" />
        <StatCard label={tr("Total we owe", "মোট দেনা")} value={money(totalPayable)} icon="wallet" />
        <StatCard label={tr("Open orders", "খোলা অর্ডার")} value={num(db.purchaseOrders.filter(p => p.status === "ordered" || p.status === "partially_received").length)} icon="truck" />
      </div>
      <p className="flex items-start gap-2 rounded-xl bg-neutral-100 px-3.5 py-2.5 text-[12.5px] text-neutral-600">
        {tr("Amounts owed go up when you receive goods. Paying suppliers and the full supplier ledger arrive in the next update (phase D).", "পণ্য গ্রহণ করলে দেনা বাড়ে। সরবরাহকারীকে পরিশোধ ও পূর্ণ লেজার পরবর্তী আপডেটে (ফেজ D) আসছে।")}
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <SearchBox value={q} onChange={setQ} placeholder={tr("Search name or phone", "নাম বা ফোন খুঁজুন")} />
        <span className="ml-auto text-[12.5px] text-neutral-500">{num(rows.length)} {tr("suppliers", "সরবরাহকারী")}</span>
      </div>
      <DataView rows={rows} columns={columns} rowKey={x => x.id} onRowClick={x => (writable ? edit(x) : undefined)}
        empty={<EmptyState icon="suppliers" title={tr("No suppliers yet", "এখনো কোনো সরবরাহকারী নেই")} action={writable ? <Button icon="plus" onClick={() => setForm({ ...blank })}>{tr("Add supplier", "সরবরাহকারী যোগ")}</Button> : undefined} />}
        renderCard={x => (
          <div className="flex items-center gap-3">
            <Avatar name={x.name} size={38} />
            <span className="min-w-0 flex-1"><span className="block truncate text-[14px] font-semibold text-black">{x.name}</span><span className="block text-[12px] text-neutral-500">{x.phone} · {num(pos(x.id).length)} {tr("orders", "অর্ডার")}</span></span>
            <span className="shrink-0 text-right"><span className="block text-[11.5px] text-neutral-500">{tr("We owe", "দেনা")}</span><span className="block text-[14px] font-bold tabular-nums">{money(x.payable)}</span></span>
          </div>
        )} />
      <SupplierSheet form={form} onClose={() => setForm(null)} />
    </Page>
  );
}

function SupplierSheet({ form, onClose }: { form: Form | null; onClose: () => void }) {
  const { tr } = useLocale();
  const run = useShopRun();
  const toast = useToast();
  const [f, setF] = useState<Form>(blank);
  const [seen, setSeen] = useState<Form | null>(null);
  if (form !== seen) { setSeen(form); if (form) setF(form); }
  const set = (k: keyof Form) => (e: React.ChangeEvent<HTMLInputElement>) => setF(x => ({ ...x, [k]: e.target.value }));
  const valid = f.name.trim().length > 1 && toAsciiDigits(f.phone).replace(/\D/g, "").length >= 6;
  const save = () => {
    try {
      const { supplier } = run((d, ctx) => saveSupplierTx(d, { id: f.id, name: f.name.trim(), phone: toAsciiDigits(f.phone).trim(), contact: f.contact.trim() || undefined, bin: f.bin.trim() || undefined, address: f.address.trim() || undefined }, ctx));
      toast(f.id ? tr(`${supplier.name} updated`, `${supplier.name} হালনাগাদ হয়েছে`) : tr(`${supplier.name} added`, `${supplier.name} যোগ হয়েছে`));
      onClose();
    } catch (e) { toast(errorText(e), "error"); }
  };
  return (
    <Sheet open={!!form} onClose={onClose} title={f.id ? tr("Edit supplier", "সরবরাহকারী সম্পাদনা") : tr("Add supplier", "সরবরাহকারী যোগ")}
      footer={<div className="flex justify-end gap-2"><Button variant="ghost" onClick={onClose}>{tr("Cancel", "বাতিল")}</Button><Button disabled={!valid} onClick={save}>{tr("Save", "সংরক্ষণ")}</Button></div>}>
      <div className="space-y-3">
        <TextInput data-autofocus label={tr("Business name", "প্রতিষ্ঠানের নাম")} value={f.name} onChange={set("name")} />
        <TextInput label={tr("Phone", "ফোন")} inputMode="tel" value={f.phone} onChange={set("phone")} placeholder="01XXXXXXXXX" />
        <TextInput label={tr("Contact person (optional)", "যোগাযোগের ব্যক্তি (ঐচ্ছিক)")} value={f.contact} onChange={set("contact")} />
        <TextInput label={tr("BIN (optional)", "BIN (ঐচ্ছিক)")} value={f.bin} onChange={set("bin")} hint={tr("Their VAT registration number, for Mushak-6.3 input credit", "মূসক-৬.৩ ইনপুট ক্রেডিটের জন্য তাদের ভ্যাট নিবন্ধন নম্বর")} />
        <Textarea label={tr("Address (optional)", "ঠিকানা (ঐচ্ছিক)")} value={f.address} onChange={v => setF(x => ({ ...x, address: v }))} rows={2} />
      </div>
    </Sheet>
  );
}

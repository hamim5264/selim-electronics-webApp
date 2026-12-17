// Dialogs used on the order page: pick serials when packing, receive a returned parcel, open a courier dispute.
import { useState } from "react";
import { useOrderActions } from "../../data/shop/orderActions";
import { useSaving } from "../../data/shop/shopActions";
import { shopConnected } from "../../data/shop/connected";
import { holdsStock } from "../../data/shop/stock";
import { useShop } from "../../data/shop/store";
import type { Dispute, Order } from "../../data/shop/types";
import { useLocale } from "../../i18n";
import Button from "../../ui/Button";
import { MoneyInput, Select } from "../../ui/Form";
import { Dialog } from "../../ui/Sheet";
import { useToast } from "../../ui/Toast";
import { QtyInput, Textarea, useMerchantNav } from "../kit";

export function PackDialog({ order, onClose }: { order: Order; onClose: () => void }) {
  const { tr, num } = useLocale();
  const toast = useToast();
  const actions = useOrderActions();
  const [busy, saving] = useSaving();
  const db = useShop(d => d);
  const taken = new Set(db.orders.filter(o => o.id !== order.id && holdsStock(o)).flatMap(o => o.items.flatMap(l => l.serialIds ?? [])));
  const serialLines = order.items.map((l, i) => ({ l, i, p: db.products.find(x => x.id === l.productId) })).filter(x => x.p?.tracking === "serial");
  const [picked, setPicked] = useState<Record<number, string[]>>(() => Object.fromEntries(serialLines.map(x => [x.i, x.l.serialIds ?? []])));
  const ok = serialLines.every(x => (picked[x.i] ?? []).length === x.l.qty);
  const pack = () => void saving(async () => { await actions.pack(order.id, picked); toast(tr("Packed", "প্যাকড"), "success"); onClose(); });
  return (
    <Dialog open onClose={onClose} title={tr(`Pack ${order.orderNo}`, `${order.orderNo} প্যাক`)}
      footer={<div className="flex justify-end gap-2"><Button variant="secondary" onClick={onClose}>{tr("Cancel", "বাতিল")}</Button><Button icon="package" loading={busy} disabled={!ok} onClick={pack}>{tr("Mark packed", "প্যাকড করুন")}</Button></div>}>
      <div className="space-y-4">
        {serialLines.length === 0 && <p className="text-[13.5px] text-neutral-600">{tr("Check every item against the packing slip, then mark the order packed.", "প্যাকিং স্লিপ মিলিয়ে প্রতিটি পণ্য দেখে নিন, তারপর প্যাকড করুন।")}</p>}
        {serialLines.map(({ l, i, p }) => {
          const free = db.serials.filter(s => s.productId === p!.id && s.branchId === order.branchId && s.status === "in_stock" && !taken.has(s.id));
          const mine = picked[i] ?? [];
          return (
            <div key={i}>
              <div className="mb-1.5 text-[13px] font-semibold text-black">{l.nameSnapshot} <span className="font-normal text-neutral-500">· {tr(`pick ${l.qty}`, `${num(l.qty)}টি বাছুন`)} ({num(mine.length)}/{num(l.qty)})</span></div>
              <div className="flex max-h-48 flex-wrap gap-1.5 overflow-y-auto">
                {free.map(s => {
                  const on = mine.includes(s.id);
                  return <button key={s.id} type="button" onClick={() => setPicked({ ...picked, [i]: on ? mine.filter(x => x !== s.id) : mine.length < l.qty ? [...mine, s.id] : mine })}
                    className={`rounded-lg border px-2.5 py-1.5 font-mono text-[12px] ${on ? "border-black bg-black text-white" : "border-neutral-200 text-neutral-700 hover:border-neutral-400"}`}>{s.serial}</button>;
                })}
                {free.length === 0 && <p className="text-[12.5px] font-semibold text-red-600">{tr("No free serials at this branch.", "এই শাখায় খালি সিরিয়াল নেই।")}</p>}
              </div>
            </div>
          );
        })}
      </div>
    </Dialog>
  );
}

export function RtoDialog({ order, onClose }: { order: Order; onClose: () => void }) {
  const { tr, num } = useLocale();
  const toast = useToast();
  const actions = useOrderActions();
  const [busy, saving] = useSaving();
  const [rows, setRows] = useState<{ good: number; damaged: number; damagedSerialIds?: string[] }[]>(order.items.map(l => ({ good: l.qty, damaged: 0 })));
  const set = (i: number, damaged: number, damagedSerialIds?: string[]) => setRows(rows.map((r, k) => (k === i ? { good: order.items[i].qty - damaged, damaged, damagedSerialIds } : r)));
  const receive = () => void saving(async () => { await actions.receiveReturn(order.id, rows); toast(tr("Return received: stock updated", "ফেরত গ্রহণ হয়েছে: স্টক আপডেট"), "success"); onClose(); });
  return (
    <Dialog open onClose={onClose} title={tr("Receive the returned parcel", "ফেরত পার্সেল গ্রহণ")}
      footer={<div className="flex justify-end gap-2"><Button variant="secondary" onClick={onClose}>{tr("Cancel", "বাতিল")}</Button><Button icon="checkCircle" loading={busy} onClick={receive}>{tr("Receive", "গ্রহণ")}</Button></div>}>
      <p className="mb-3 text-[13px] text-neutral-600">{tr("Open the parcel and check each item. Good items go back on the shelf; damaged ones are written off.", "পার্সেল খুলে প্রতিটি পণ্য দেখুন। ভালো পণ্য স্টকে ফিরবে; ক্ষতিগ্রস্ত পণ্য বাদ যাবে।")}</p>
      <ul className="divide-y divide-neutral-100 rounded-xl border border-neutral-200">
        {order.items.map((l, i) => (
          <li key={i} className="flex flex-wrap items-center gap-3 p-3">
            <span className="min-w-0 flex-1 text-[13.5px] font-semibold text-black">{l.nameSnapshot} <span className="font-normal text-neutral-500">× {num(l.qty)}</span></span>
            {shopConnected && l.serialIds?.length ? (
              <span className="flex flex-wrap items-center gap-1.5 text-[12.5px] text-neutral-600">{tr("Damaged:", "ক্ষতিগ্রস্ত:")}
                {l.serialIds.map((id, n) => { const bad = rows[i].damagedSerialIds ?? [], on = bad.includes(id), next = on ? bad.filter(x => x !== id) : [...bad, id]; return <button key={id} type="button" aria-pressed={on} onClick={() => set(i, next.length, next)} className={`rounded-lg border px-2 py-1 font-mono text-[12px] ${on ? "border-red-600 bg-red-600 text-white" : "border-neutral-200 text-neutral-700"}`}>{l.serialNos?.[n] ?? id.slice(-6)}</button>; })}
              </span>
            ) : Number.isInteger(l.qty) && l.qty <= 100 ? (
              <label className="flex items-center gap-1.5 text-[12.5px] text-neutral-600">{tr("Damaged", "ক্ষতিগ্রস্ত")}
                <select className="rounded-lg border border-neutral-200 px-2 py-1 text-[13px]" value={rows[i].damaged} onChange={e => set(i, Number(e.target.value))}>
                  {Array.from({ length: l.qty + 1 }, (_, k) => <option key={k} value={k}>{k}</option>)}
                </select>
              </label>
            ) : <QtyInput size="sm" value={rows[i].damaged} min={0} onChange={q => set(i, Math.round(Math.min(l.qty, q) * 1000) / 1000)} />}
            <span className="text-[12.5px] text-neutral-600">{tr("Good", "ভালো")}: <strong className="text-black">{num(rows[i].good)}</strong></span>
          </li>
        ))}
      </ul>
    </Dialog>
  );
}

export function DisputeDialog({ order, onClose }: { order: Order; onClose: () => void }) {
  const { tr, money } = useLocale();
  const toast = useToast();
  const actions = useOrderActions();
  const [busy, saving] = useSaving();
  const { activeBranch, go } = useMerchantNav();
  const sh = order.shipment!;
  const [kind, setKind] = useState<Dispute["kind"]>("weight");
  const [claimed, setClaimed] = useState(kind === "cod" ? sh.codAmount : sh.charge);
  const [charged, setCharged] = useState(kind === "cod" ? sh.collected ?? 0 : sh.charge);
  const [note, setNote] = useState("");
  const open = () => void saving(async () => { await actions.openDispute({ orderId: order.id, kind, claimed, charged, note: note.trim(), branchId: activeBranch.id }); toast(tr("Dispute opened", "বিরোধ খোলা হয়েছে"), "success"); onClose(); go("delivery/disputes"); });
  return (
    <Dialog open onClose={onClose} title={tr("Dispute with the courier", "কুরিয়ারের সাথে বিরোধ")}
      footer={<div className="flex justify-end gap-2"><Button variant="secondary" onClick={onClose}>{tr("Cancel", "বাতিল")}</Button><Button loading={busy} disabled={note.trim().length < 3} onClick={open}>{tr("Open dispute", "বিরোধ খুলুন")}</Button></div>}>
      <div className="space-y-3">
        <Select label={tr("What's wrong", "সমস্যা কী")} value={kind} onChange={v => { const k = v as Dispute["kind"]; setKind(k); setClaimed(k === "cod" ? sh.codAmount : sh.charge); setCharged(k === "cod" ? sh.collected ?? 0 : sh.charge); }}
          options={[{ value: "weight", label: tr("Wrong weight charged", "ভুল ওজনের চার্জ") }, { value: "charge", label: tr("Wrong delivery charge", "ভুল ডেলিভারি চার্জ") }, { value: "cod", label: tr("COD paid short", "সিওডি কম দিয়েছে") }]} />
        <div className="grid grid-cols-2 gap-3">
          <MoneyInput label={kind === "cod" ? tr("COD collected (should be)", "আদায় হওয়ার কথা") : tr("Should be", "হওয়ার কথা")} paisa={claimed} onChange={setClaimed} />
          <MoneyInput label={kind === "cod" ? tr("Paid to you", "আপনাকে দিয়েছে") : tr("Charged", "চার্জ করেছে")} paisa={charged} onChange={setCharged} />
        </div>
        <p className="text-[12.5px] text-neutral-500">{tr("Difference", "পার্থক্য")}: <strong className="text-black">{money(Math.abs(charged - claimed))}</strong> · {sh.consignmentId}</p>
        <Textarea label={tr("Details for the courier", "কুরিয়ারের জন্য বিবরণ")} rows={3} value={note} onChange={setNote} placeholder={tr("e.g. Weighed 1 kg at packing (photo), charged for 2 kg", "যেমন: প্যাকিংয়ে ১ কেজি (ছবি আছে), চার্জ ২ কেজির")} />
      </div>
    </Dialog>
  );
}

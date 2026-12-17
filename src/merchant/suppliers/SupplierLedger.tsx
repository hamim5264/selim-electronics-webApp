// Supplier ledger (docs/phase-D §3): bills from goods receipts, payments, returns and the running balance.
// Pay (cash from the drawer, bank, MFS, cheque), send goods back, reverse a payment.
import { useState } from "react";
import { useEntitlement } from "../../entitlements";
import { mockNow } from "../../data/mock/store";
import { shopConnected } from "../../data/shop/connected";
import { supplierAgeing, supplierLedger } from "../../data/shop/ledger";
import { drawerSession } from "../../data/shop/money";
import { useMoneyActions } from "../../data/shop/moneyActions";
import { useSaving } from "../../data/shop/shopActions";
import { batchesFor, onHand } from "../../data/shop/stock";
import { useShop } from "../../data/shop/store";
import type { PayMethod, Product, SupplierEntry } from "../../data/shop/types";
import { useSupplierLedger } from "../../data/shop/useMoney";
import { useLocale } from "../../i18n";
import Button from "../../ui/Button";
import { StatusBadge } from "../../ui/Display";
import { Select, TextInput } from "../../ui/Form";
import Icon from "../../ui/Icon";
import Sheet from "../../ui/Sheet";
import { EmptyState } from "../../ui/States";
import { useToast } from "../../ui/Toast";
import { ReasonDialog } from "../../workspace/kit";
import { Card, KV, Page, PlanNote, ProductPicker, QtyInput, Textarea, printNode, productName, useMerchantNav } from "../kit";
import { useCan } from "../access";
import { BranchSelect, PO_STATUS, PrintDoc, TakaInput, docShop, isStocked, pm } from "../inventory/shared";
import { AmountField, MethodChips, WhenLoaded, methodLabel, useNames } from "../money/shared";
import { SupplierSheet } from "./SupplierList";

const KIND: Record<SupplierEntry["kind"], [string, string]> = { opening: ["Opening balance", "শুরুর ব্যালান্স"], bill: ["Bill (goods received)", "বিল (পণ্য গ্রহণ)"], payment: ["Payment", "পরিশোধ"], return: ["Returned goods", "পণ্য ফেরত"] };

export default function SupplierLedger({ id }: { id: string }) {
  const { tr, bn, money, num, date } = useLocale();
  const { can, planName } = useEntitlement();
  const allowed = useCan();
  const writable = allowed("suppliers.edit", { write: true });
  const { go } = useMerchantNav();
  const names = useNames();
  const actions = useMoneyActions();
  const [, saving] = useSaving();
  const loaded = useSupplierLedger(id);
  const toast = useToast();
  const db = useShop(d => d);
  const s = db.suppliers.find(x => x.id === id);
  const [pay, setPay] = useState(false);
  const [ret, setRet] = useState(false);
  const [edit, setEdit] = useState(false);
  const [rev, setRev] = useState<SupplierEntry | null>(null);
  if (!s) return <Page title={tr("Supplier", "সরবরাহকারী")} back={{ label: tr("Suppliers", "সরবরাহকারী"), to: "suppliers" }}><EmptyState title={tr("Supplier not found", "পাওয়া যায়নি")} /></Page>;
  const rows = supplierLedger(db, s.id).reverse();
  const age = supplierAgeing(db, s.id, mockNow());
  const payables = can("suppliers.payables");
  const orders = shopConnected && allowed("purchases.view") ? db.purchaseOrders.filter(o => o.supplierId === s.id) : [];
  const label = (e: SupplierEntry) => {
    if (e.reverses) return tr("Payment reversed", "পরিশোধ বাতিল");
    const grn = e.kind === "bill" && e.refId ? db.grns.find(g => g.id === e.refId) : undefined;
    return [bn ? KIND[e.kind][1] : KIND[e.kind][0], e.number ?? grn?.number, e.method ? methodLabel(e.method, bn) : null, e.reference].filter(Boolean).join(" · ");
  };
  const print = () => {
    const asc = [...rows].reverse();
    printNode(<PrintDoc shop={docShop(db.settings, bn)} title="Supplier statement" subtitle={s.name}
      meta={[["Supplier", s.name], ["Phone", s.phone], ["BIN", s.bin ?? "—"], ["Balance", pm(s.payable)]]}
      columns={[{ header: "Date" }, { header: "Details" }, { header: "Bill", right: true }, { header: "Paid / returned", right: true }, { header: "Balance", right: true }]}
      rows={asc.map(({ entry: e, balance }) => [e.at.slice(0, 10), `${label(e)}${e.reversedBy ? " (reversed)" : ""}`, e.kind === "bill" || e.kind === "opening" ? pm(e.amount) : "", e.kind === "payment" || e.kind === "return" ? pm(e.amount) : "", pm(balance)])}
      signatures={["Supplier", "Shop"]} />, "A4", "12mm");
  };
  const reverse = (reason: string) => {
    if (!rev) return;
    void saving(async () => { await actions.reverseSupplierPayment(rev, reason); toast(tr("Payment reversed", "পরিশোধ বাতিল হয়েছে"), "success"); });
  };

  return (
    <Page title={s.name} back={{ label: tr("Suppliers", "সরবরাহকারী"), to: "suppliers" }} subtitle={<span className="tabular-nums">{s.phone}{s.contact ? ` · ${s.contact}` : ""}{s.bin ? ` · BIN ${s.bin}` : ""}</span>}
      actions={<>
        <Button variant="secondary" icon="printer" disabled={!loaded.ready} onClick={print}>{tr("Statement", "স্টেটমেন্ট")}</Button>
        <Button variant="secondary" icon="settings" disabled={!writable} onClick={() => setEdit(true)}>{tr("Edit", "সম্পাদনা")}</Button>
        <Button variant="secondary" icon="undo" disabled={!allowed("purchases.edit", { write: true })} onClick={() => setRet(true)}>{tr("Return goods", "পণ্য ফেরত")}</Button>
        {payables ? <Button icon="banknote" disabled={!writable || s.payable <= 0} onClick={() => setPay(true)}>{tr("Pay supplier", "পরিশোধ করুন")}</Button> : <PlanNote>{tr(`Payments: ${planName("suppliers.payables", bn)} plan`, `পরিশোধ: ${planName("suppliers.payables", bn)} প্ল্যান`)}</PlanNote>}
      </>}>
      <div className="grid gap-3 sm:grid-cols-3">
        <Card><div className="text-[12px] text-neutral-500">{tr("We owe", "দেনা")}</div><div className="text-[26px] font-bold tabular-nums">{money(s.payable)}</div>{s.payable > 0 && <div className="text-[12px] text-neutral-500">{tr(`oldest ${age.oldestDays} days`, `পুরোনো ${num(age.oldestDays)} দিন`)}</div>}</Card>
        <Card><div className="mb-1 text-[12px] text-neutral-500">{tr("By age", "বয়স অনুযায়ী")}</div><div className="space-y-0.5 text-[13px]"><KV k="0–30" v={money(age.b0)} /><KV k="31–60" v={money(age.b30)} /><KV k="60+" v={money(age.b60 + age.b90)} /></div></Card>
        <Card><div className="mb-1 text-[12px] text-neutral-500">{tr("Documents", "নথি")}</div><div className="space-y-0.5 text-[13px]"><KV k={tr("Goods receipts", "জিআরএন")} v={num(db.grns.filter(g => g.supplierId === s.id).length)} /><KV k={tr("Purchase orders", "পারচেজ অর্ডার")} v={num(db.purchaseOrders.filter(p => p.supplierId === s.id).length)} /><KV k={tr("Returns", "ফেরত")} v={num(shopConnected ? rows.filter(r => r.entry.kind === "return").length : db.supplierReturns.filter(r => r.supplierId === s.id).length)} /></div></Card>
      </div>
      <WhenLoaded of={[loaded]}>{rows.length ? (
        <div className="overflow-hidden rounded-2xl border border-neutral-200 bg-white">
          <ul>
            {rows.map(({ entry: e, balance }) => {
              const credit = e.kind === "payment" || e.kind === "return";
              const canRev = writable && payables && e.kind === "payment" && !e.reversedBy && !e.reverses;
              return (
                <li key={e.id} className={`flex items-center gap-3 border-b border-neutral-100 px-4 py-3 last:border-0 ${e.reversedBy ? "bg-neutral-50/70" : ""}`}>
                  <span className={`grid h-8 w-8 shrink-0 place-items-center rounded-full ${credit ? "bg-cyan-50 text-cyan-700" : "bg-neutral-100 text-neutral-700"}`}><Icon name={e.kind === "payment" ? "banknote" : e.kind === "return" ? "undo" : "receipt"} size={14} /></span>
                  <span className={`min-w-0 flex-1 ${e.reversedBy ? "opacity-60" : ""}`}>
                    <span className={`block truncate text-[13.5px] font-semibold ${e.reversedBy ? "line-through" : ""}`}>{label(e)}</span>
                    <span className="block truncate text-[12px] text-neutral-500">{date(e.at, true)}{e.note ? ` · ${e.note}` : ""}{e.reason ? ` · ${e.reason}` : ""} · {names.staff(e.by)}</span>
                    <span className="flex gap-2">
                      {e.kind === "bill" && e.refId && db.grns.some(g => g.id === e.refId) && <button onClick={() => go(`purchases/grns/${e.refId}`)} className="text-[12px] font-semibold text-neutral-600 hover:text-black">{tr("Open GRN", "জিআরএন খুলুন")} →</button>}
                      {canRev && <button onClick={() => setRev(e)} className="text-[12px] font-semibold text-red-600">{tr("Reverse", "বাতিল")}</button>}
                    </span>
                  </span>
                  <span className={`w-24 text-right text-[13.5px] font-semibold tabular-nums ${credit ? "text-cyan-700" : "text-black"}`}>{credit ? "−" : "+"}{money(e.amount)}</span>
                  <span className="hidden w-28 text-right text-[13px] tabular-nums text-neutral-600 sm:block">{money(balance)}</span>
                </li>
              );
            })}
          </ul>
        </div>
      ) : <EmptyState icon="receipt" title={tr("No bills or payments yet", "এখনো কোনো বিল বা পরিশোধ নেই")} body={tr("Receiving goods from this supplier adds a bill here.", "এই সরবরাহকারীর পণ্য গ্রহণ করলে এখানে বিল যোগ হবে।")} />}</WhenLoaded>
      {orders.length > 0 && (
        <Card title={tr("Orders", "অর্ডার")} pad={false}>
          <ul className="divide-y divide-neutral-100">
            {orders.map(o => (
              <li key={o.id}><button type="button" className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left hover:bg-neutral-50" onClick={() => go(`purchases/${o.id}`)}>
                <span><span className="block font-mono text-[13px] font-semibold">{o.number}</span><span className="block text-[12px] text-neutral-500">{date(o.createdAt)}</span></span>
                <span className="flex items-center gap-3"><StatusBadge tone={PO_STATUS[o.status][2]}>{tr(PO_STATUS[o.status][0], PO_STATUS[o.status][1])}</StatusBadge><b className="text-[13px] tabular-nums">{money(o.lines.reduce((a, l) => a + l.qty * l.cost, 0))}</b></span>
              </button></li>
            ))}
          </ul>
        </Card>
      )}

      {pay && <PaymentSheet supplierId={s.id} onClose={() => setPay(false)} />}
      {ret && <ReturnSheet supplierId={s.id} onClose={() => setRet(false)} />}
      <SupplierSheet form={edit ? { id: s.id, name: s.name, phone: s.phone, contact: s.contact ?? "", bin: s.bin ?? "", address: s.address ?? "", opening: 0 } : null} onClose={() => setEdit(false)} />
      <ReasonDialog open={!!rev} onClose={() => setRev(null)} minLength={3} danger title={tr("Reverse this payment?", "এই পরিশোধ বাতিল করবেন?")} confirmLabel={tr("Reverse", "বাতিল")}
        body={tr("Use this when a cheque bounced or a transfer failed. The payment stays in the history.", "চেক ফেরত বা ট্রান্সফার ব্যর্থ হলে ব্যবহার করুন। পরিশোধটি ইতিহাসে থাকবে।")} onConfirm={reverse} />
    </Page>
  );
}

function PaymentSheet({ supplierId, onClose }: { supplierId: string; onClose: () => void }) {
  const { tr, money } = useLocale();
  const actions = useMoneyActions();
  const [busy, saving] = useSaving();
  const toast = useToast();
  const names = useNames();
  const { activeBranch } = useMerchantNav();
  const s = useShop(d => d.suppliers.find(x => x.id === supplierId))!;
  const sessions = useShop(d => d.sessions);
  const [amount, setAmount] = useState(s.payable);
  const [method, setMethod] = useState<PayMethod>("cash");
  const [ref, setRef] = useState("");
  const [note, setNote] = useState("");
  const [branch, setBranch] = useState(activeBranch.id);
  const [fromDrawer, setFromDrawer] = useState(true);
  const drawer = method === "cash" ? drawerSession({ sessions }, branch) : undefined;
  const needRef = method !== "cash";
  const save = () => void saving(async () => {
    const entry = await actions.paySupplier({ supplierId, amount, method, reference: ref, note, branchId: branch, sessionId: drawer && fromDrawer ? drawer.id : null });
    toast(tr(`${entry.number}: paid ${money(entry.amount)}`, `${entry.number}: ${money(entry.amount)} পরিশোধ`), "success");
    onClose();
  });
  return (
    <Sheet open onClose={onClose} title={tr(`Pay ${s.name}`, `${s.name}-কে পরিশোধ`)}
      footer={<Button block size="lg" loading={busy} disabled={!(amount > 0) || amount > s.payable || (needRef && ref.trim().length < 3)} onClick={save}>{tr("Save payment", "পরিশোধ সংরক্ষণ")} {amount > 0 ? money(amount) : ""}</Button>}>
      <div className="space-y-4">
        <AmountField autoFocus paisa={amount} onChange={setAmount} label={tr(`Amount (you owe ${money(s.payable)})`, `পরিমাণ (দেনা ${money(s.payable)})`)} quick={[s.payable, Math.round(s.payable / 2)].filter(v => v > 0)} />
        <div className="space-y-2"><span className="block text-[12.5px] font-semibold text-neutral-800">{tr("Paid by", "মাধ্যম")}</span><MethodChips value={method} onChange={setMethod} options={["cash", "bank", "cheque", "bkash", "nagad", "rocket"]} /></div>
        {needRef && <TextInput label={method === "cheque" ? tr("Cheque number", "চেক নম্বর") : tr("Transaction reference", "ট্রানজেকশন রেফারেন্স")} value={ref} onChange={e => setRef(e.target.value)} />}
        <BranchSelect label={tr("Paid from branch", "যে শাখা থেকে")} value={branch} onChange={setBranch} />
        {drawer && (
          <label className="flex items-center gap-2 rounded-xl bg-neutral-50 px-3 py-2.5 text-[13px]">
            <input type="checkbox" checked={fromDrawer} onChange={e => setFromDrawer(e.target.checked)} className="h-4 w-4 accent-black" />
            {tr(`Take it from the ${names.register(drawer.registerId)} drawer (${drawer.number})`, `${names.register(drawer.registerId)} ড্রয়ার থেকে নিন (${drawer.number})`)}
          </label>
        )}
        <Textarea label={tr("Note (optional)", "নোট (ঐচ্ছিক)")} value={note} onChange={setNote} rows={2} />
        {amount > s.payable && <p className="text-[12.5px] text-red-600">{tr("More than you owe", "দেনার চেয়ে বেশি")}</p>}
      </div>
    </Sheet>
  );
}

type RetLine = { product: Product; qty: number; cost: number; batchId: string | null };
function ReturnSheet({ supplierId, onClose }: { supplierId: string; onClose: () => void }) {
  const { tr, bn, money, num } = useLocale();
  const actions = useMoneyActions();
  const [busy, saving] = useSaving();
  const toast = useToast();
  const { activeBranch } = useMerchantNav();
  const db = useShop(d => d);
  const [branch, setBranch] = useState(activeBranch.id);
  const [lines, setLines] = useState<RetLine[]>([]);
  const [picking, setPicking] = useState(false);
  const [reason, setReason] = useState("");
  const total = lines.reduce((t, l) => t + Math.round(l.qty * l.cost), 0);
  const save = () => void saving(async () => {
    const ret = await actions.returnToSupplier({ supplierId, branchId: branch, lines: lines.map(l => ({ productId: l.product.id, qty: l.qty, cost: l.cost, batchId: l.batchId })), reason });
    toast(tr(`${ret.number}: ${money(ret.total)} credited`, `${ret.number}: ${money(ret.total)} জমা`), "success");
    onClose();
  });
  return (
    <Sheet open onClose={onClose} width={520} title={tr("Return goods to supplier", "সরবরাহকারীকে পণ্য ফেরত")}
      footer={<Button block size="lg" loading={busy} disabled={!lines.some(l => l.qty > 0) || reason.trim().length < 3} onClick={save}>{tr("Save return", "ফেরত সংরক্ষণ")} {total ? money(total) : ""}</Button>}>
      <div className="space-y-3">
        <BranchSelect label={tr("From branch", "যে শাখা থেকে")} value={branch} onChange={v => { setBranch(v); setLines([]); }} />
        {lines.map((l, i) => {
          const batches = l.product.tracking === "batch" ? batchesFor(db, l.product.id, branch) : [];
          return (
            <div key={l.product.id} className="rounded-2xl border border-neutral-200 p-3">
              <div className="flex items-center justify-between gap-2"><span className="truncate text-[13.5px] font-semibold">{productName(db, l.product, bn)}</span><button aria-label={tr("Remove", "মুছুন")} onClick={() => setLines(ls => ls.filter((_, j) => j !== i))} className="text-neutral-400 hover:text-black"><Icon name="x" size={16} /></button></div>
              <p className="text-[12px] text-neutral-500">{tr(`${num(onHand(db, l.product.id, branch))} in stock`, `স্টকে ${num(onHand(db, l.product.id, branch))}`)}</p>
              <div className="mt-2 flex flex-wrap items-end gap-2">
                <QtyInput value={l.qty} onChange={q => setLines(ls => ls.map((x, j) => (j === i ? { ...x, qty: q } : x)))} min={0} size="sm" />
                <TakaInput className="w-32" paisa={l.cost} onChange={c => setLines(ls => ls.map((x, j) => (j === i ? { ...x, cost: c } : x)))} label={tr("Cost each", "প্রতিটির দাম")} />
                {batches.length > 0 && <div className="min-w-40 flex-1"><Select label={tr("Batch", "ব্যাচ")} value={l.batchId ?? ""} onChange={v => setLines(ls => ls.map((x, j) => (j === i ? { ...x, batchId: v || null } : x)))} options={[{ value: "", label: tr("Pick batch", "ব্যাচ বাছুন") }, ...batches.map(b => ({ value: b.batch.id, label: `${b.batch.batchNo} · ${b.batch.expiryDate.slice(0, 10)} · ${b.qty}` }))]} /></div>}
              </div>
            </div>
          );
        })}
        <Button variant="secondary" icon="plus" onClick={() => setPicking(true)}>{tr("Add product", "পণ্য যোগ")}</Button>
        <Textarea label={tr("Reason", "কারণ")} value={reason} onChange={setReason} rows={2} placeholder={tr("Damaged in transit, wrong model…", "পরিবহনে নষ্ট, ভুল মডেল…")} />
        <p className="flex items-center gap-1.5 text-[12px] text-neutral-500"><StatusBadge dot={false}>{tr("Note", "নোট")}</StatusBadge> {tr("Serial (IMEI) items go back through a stock adjustment.", "সিরিয়াল পণ্য স্টক সমন্বয়ের মাধ্যমে ফেরত দিন।")}</p>
      </div>
      <ProductPicker open={picking} onClose={() => setPicking(false)} branchId={branch} title={tr("Pick a product", "পণ্য বাছুন")}
        filter={p => isStocked(p) && p.tracking !== "serial" && !lines.some(l => l.product.id === p.id)}
        onPick={p => { setLines(ls => [...ls, { product: p, qty: 1, cost: db.levels[`${p.id}|${branch}`]?.avgCost ?? p.cost, batchId: null }]); setPicking(false); }} />
    </Sheet>
  );
}

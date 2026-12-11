// Returns and exchanges (docs/phase-C §5.3): find the sale, pick lines and quantities, restock or mark
// defective, refund to the original tender, cash, khata or store credit; exchange = return + new sale in one step.
import { useEffect, useMemo, useState } from "react";
import { useEntitlement } from "../../entitlements";
import { UpgradeCard } from "../../entitlements/ui";
import { useLocale } from "../../i18n";
import { toAsciiDigits } from "../../i18n/format";
import { mockNow } from "../../data/mock/store";
import { errorText, useShopRun } from "../../data/shop/actions";
import { exchangeTx, priceCart, refundFor, returnable, returnSaleTx, trxSeen } from "../../data/shop/core";
import { drawerSession } from "../../data/shop/money";
import { useShop } from "../../data/shop/store";
import type { CartLine, Product, Sale, SaleReturn, Tender } from "../../data/shop/types";
import Button from "../../ui/Button";
import { ProductThumb } from "../../ui/Avatar";
import Icon from "../../ui/Icon";
import Sheet, { Dialog } from "../../ui/Sheet";
import { useToast } from "../../ui/Toast";
import { useActor, useCan } from "../access";
import { PinDialog, ProductPicker, QtyInput, branchLabel, printNode, productName, useScanner } from "../kit";
import { CreditNoteView, tenderLabel, usePrintReceipt } from "./Receipt";
import { PAY_TENDERS, SaleStatusBadge, needsTrx } from "./shared";

type LineSel = { qty: number; restock: boolean; serialIds: string[] };
type RefundMethod = Tender | "store_credit";

export default function ReturnFlow({ open, onClose, saleId, onDone }: { open: boolean; onClose: () => void; saleId?: string | null; onDone?: () => void }) {
  const { tr } = useLocale();
  const { can } = useEntitlement();
  const [picked, setPicked] = useState<string | null>(saleId ?? null);
  const [exchange, setExchange] = useState(false);
  useEffect(() => { if (open) { setPicked(saleId ?? null); setExchange(false); } }, [open, saleId]);
  const title = exchange ? tr("Exchange", "এক্সচেঞ্জ") : tr("Return", "ফেরত");
  return (
    <Sheet open={open} onClose={onClose} title={title} width={620}>
      {!can("pos.returns") ? (
        <UpgradeCard feature="pos.returns" compact />
      ) : picked ? (
        <ReturnForm key={picked} saleId={picked} exchange={exchange} setExchange={setExchange} onBack={saleId ? undefined : () => setPicked(null)} onClose={onClose} onDone={onDone} />
      ) : (
        <Lookup onPick={setPicked} />
      )}
    </Sheet>
  );
}

// ── step 1: find the sale ───────────────────────────────────────────────────────
function Lookup({ onPick }: { onPick: (id: string) => void }) {
  const { tr, bn, money, date } = useLocale();
  const db = useShop(d => d);
  const toast = useToast();
  const [q, setQ] = useState("");
  const s = toAsciiDigits(q).trim().toLowerCase();
  const digits = s.replace(/\D/g, "");
  const results = useMemo(() => {
    const open = db.sales.filter(x => x.status === "completed" || x.status === "partially_returned");
    if (!s) return open.slice(0, 8);
    const byCustomer = digits.length >= 4 ? db.customers.filter(c => c.phone.replace(/\D/g, "").includes(digits)).map(c => c.id) : [];
    const byName = db.customers.filter(c => `${c.nameEn} ${c.nameBn ?? ""}`.toLowerCase().includes(s)).map(c => c.id);
    return open.filter(x => x.invoiceNo.toLowerCase().includes(s) || (x.customerId && (byCustomer.includes(x.customerId) || byName.includes(x.customerId)))).slice(0, 12);
  }, [db, s, digits]);
  const findCode = (code: string) => {
    const c = code.trim();
    const bySale = db.sales.find(x => x.invoiceNo.toLowerCase() === c.toLowerCase());
    const serial = db.serials.find(x => x.serial === c && x.saleId);
    const hit = bySale ?? (serial ? db.sales.find(x => x.id === serial.saleId) : undefined);
    if (hit) onPick(hit.id);
    else toast(tr("No sale found for {c}", "{c} এর কোনো বিক্রি নেই", { c }), "error");
  };
  useScanner(findCode);
  const cust = (id?: string | null) => db.customers.find(c => c.id === id);
  return (
    <div className="space-y-3">
      <p className="text-[13px] text-neutral-600">{tr("Find the original sale by invoice number, customer phone or name. You can also scan the receipt or an IMEI.", "চালান নম্বর, গ্রাহকের ফোন বা নাম দিয়ে বিক্রি খুঁজুন। রসিদ বা IMEI স্ক্যানও করতে পারেন।")}</p>
      <label className="flex h-12 items-center gap-2 rounded-xl border border-neutral-200 px-3 focus-within:border-black">
        <Icon name="search" size={16} className="text-neutral-400" />
        <input data-autofocus aria-label={tr("Find sale", "বিক্রি খুঁজুন")} value={q} onChange={e => setQ(e.target.value)} onKeyDown={e => { if (e.key === "Enter" && q.trim()) { if (results.length === 1) onPick(results[0].id); else findCode(q); } }}
          placeholder={tr("BR1-2026-000123 or 017…", "BR1-2026-000123 বা ০১৭…")} className="h-full min-w-0 flex-1 bg-transparent text-[14px] outline-none" />
      </label>
      <div className="text-[11.5px] font-semibold uppercase tracking-wide text-neutral-400">{s ? tr("Matches", "মিল") : tr("Recent sales", "সাম্প্রতিক বিক্রি")}</div>
      <ul className="divide-y divide-neutral-100 rounded-xl border border-neutral-200">
        {results.length === 0 && <li className="p-6 text-center text-[13px] text-neutral-500">{tr("No returnable sale matches", "ফেরতযোগ্য কোনো বিক্রি মেলেনি")}</li>}
        {results.map(x => {
          const c = cust(x.customerId);
          return (
            <li key={x.id}>
              <button onClick={() => onPick(x.id)} className="flex w-full items-center gap-3 px-3 py-2.5 text-left hover:bg-neutral-50">
                <span className="min-w-0 flex-1">
                  <span className="block font-mono text-[13px] font-semibold text-black">{x.invoiceNo}</span>
                  <span className="block truncate text-[12px] text-neutral-500">{date(x.createdAt, true)} · {c ? (bn && c.nameBn ? c.nameBn : c.nameEn) : tr("Walk-in", "সাধারণ গ্রাহক")}</span>
                </span>
                <span className="text-right">
                  <span className="block text-[13.5px] font-semibold">{money(x.total)}</span>
                  <SaleStatusBadge status={x.status} />
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

// ── step 2: lines, refund, exchange ─────────────────────────────────────────────
function ReturnForm({ saleId, exchange, setExchange, onBack, onClose, onDone }: { saleId: string; exchange: boolean; setExchange: (v: boolean) => void; onBack?: () => void; onClose: () => void; onDone?: () => void }) {
  const { tr, bn, money, num, date } = useLocale();
  const { tenant } = useEntitlement();
  const db = useShop(d => d);
  const run = useShopRun();
  const toast = useToast();
  const printReceipt = usePrintReceipt();
  const sale = db.sales.find(s => s.id === saleId);
  const [sel, setSel] = useState<Record<number, LineSel>>({});
  const [reason, setReason] = useState("");
  const canDo = useCan();
  const { member: actor } = useActor();
  const [approvedBy, setApprovedBy] = useState<string | null>(() => (canDo("sales.return.after_window") ? actor.name : null));
  const [pin, setPin] = useState(false);
  const firstTender = (sale?.payments.find(p => p.method !== "exchange")?.method ?? "cash") as Tender;
  const [refundMethod, setRefundMethod] = useState<RefundMethod>(firstTender === "gift_card" ? "cash" : firstTender);
  const [newLines, setNewLines] = useState<CartLine[]>([]);
  const [picker, setPicker] = useState(false);
  const [serialFor, setSerialFor] = useState<Product | null>(null);
  const [payMethod, setPayMethod] = useState<(typeof PAY_TENDERS)[number]>("cash");
  const [trxId, setTrxId] = useState("");
  const [tendered, setTendered] = useState("");
  const [done, setDone] = useState<{ ret: SaleReturn; sale?: Sale } | null>(null);
  const [busy, setBusy] = useState(false);

  if (!sale) return <p className="text-[13px] text-neutral-500">{tr("Sale not found", "বিক্রি পাওয়া যায়নি")}</p>;
  const now = mockNow();
  const ageDays = (now.getTime() - new Date(sale.createdAt).getTime()) / 86400000;
  const outOfWindow = ageDays > db.settings.returnWindowDays;
  const customer = db.customers.find(c => c.id === sale.customerId);
  const rows = returnable(sale);
  const product = (id: string) => db.products.find(p => p.id === id);
  const chosen = Object.entries(sel).map(([i, v]) => ({ index: Number(i), ...v })).filter(l => l.qty > 0);
  const credit = chosen.reduce((s, l) => s + refundFor(sale.lines[l.index], l.qty), 0);
  const serialMissing = chosen.some(l => product(sale.lines[l.index].productId)?.tracking === "serial" && l.serialIds.length !== l.qty);
  const newTotal = newLines.length ? priceCart(db, newLines).total : 0;
  const applied = Math.min(credit, newTotal);
  const due = exchange ? newTotal - applied : 0;
  const refundBack = exchange ? credit - applied : credit;
  const dupe = needsTrx(payMethod) && trxId.trim() ? trxSeen(db, trxId, now) : undefined;
  const tenderedPaisa = Math.round((Number(toAsciiDigits(tendered).replace(/[^\d.]/g, "")) || 0) * 100);
  const refundOptions: { value: RefundMethod; label: string; disabled?: boolean }[] = [
    { value: firstTender, label: `${tr("Original", "আগের মাধ্যম")}: ${tenderLabel(firstTender, bn)}` },
    ...(firstTender !== "cash" ? [{ value: "cash" as RefundMethod, label: tenderLabel("cash", bn) }] : []),
    ...(firstTender !== "khata" ? [{ value: "khata" as RefundMethod, label: tenderLabel("khata", bn), disabled: !customer }] : []),
    { value: "store_credit", label: tenderLabel("store_credit", bn), disabled: !customer },
  ];
  const setLine = (i: number, patch: Partial<LineSel>) => setSel(prev => ({ ...prev, [i]: { ...(prev[i] ?? { qty: 0, restock: true, serialIds: [] }), ...patch } }));

  const problems: string[] = [];
  if (!chosen.length) problems.push(tr("Pick at least one item", "অন্তত একটি পণ্য বাছুন"));
  if (serialMissing) problems.push(tr("Pick which serials came back", "কোন সিরিয়াল ফেরত এল তা বাছুন"));
  if (reason.trim().length < 3) problems.push(tr("Give a reason", "কারণ লিখুন"));
  if (outOfWindow && !approvedBy) problems.push(tr("Needs manager approval", "ম্যানেজারের অনুমোদন লাগবে"));
  if (exchange && !newLines.length) problems.push(tr("Add the new items", "নতুন পণ্য যোগ করুন"));
  if (exchange && due > 0 && needsTrx(payMethod) && !trxId.trim()) problems.push(tr("Enter the TrxID", "TrxID লিখুন"));
  if (exchange && due > 0 && payMethod === "cash" && tendered && tenderedPaisa < due) problems.push(tr("Cash is less than due", "নগদ কম"));
  if (refundBack > 0 && (refundMethod === "khata" || refundMethod === "store_credit") && !customer) problems.push(tr("Credit refunds need a customer", "ক্রেডিটের জন্য গ্রাহক লাগবে"));

  const submit = () => {
    setBusy(true);
    try {
      const retInput = { saleId: sale.id, lines: chosen.map(l => ({ index: l.index, qty: l.qty, restock: l.restock, serialIds: l.serialIds.length ? l.serialIds : undefined })), reason, approvedBy };
      if (!exchange) {
        const r = run((d, ctx) => returnSaleTx(d, { ...retInput, refunds: [{ method: refundMethod, amount: credit }], sessionId: drawerSession(d, sale.branchId)?.id ?? null }, ctx));
        setDone({ ret: r.ret });
        toast(tr("Return {n} saved · refund {a}", "ফেরত {n} সংরক্ষিত · ফেরত {a}", { n: r.ret.number, a: money(r.ret.total) }));
      } else {
        const payAmount = payMethod === "cash" && tenderedPaisa > due ? tenderedPaisa : due;
        const payments = due > 0 ? [{ method: payMethod as Tender, amount: payAmount, trxId: needsTrx(payMethod) ? trxId.trim() : undefined }] : [];
        const reg = tenant.registers.find(r => r.branchId === sale.branchId)?.id ?? "";
        const r = run((d, ctx) => {
          // money moves through the branch's open drawer, if there is one
          const ses = drawerSession(d, sale.branchId);
          return exchangeTx(d, { ...retInput, sessionId: ses?.id ?? null }, { idempotencyKey: `ex-${sale.id}-${Date.now()}`, branchId: sale.branchId, registerId: ses?.registerId ?? reg, cashierId: sale.cashierId, customerId: sale.customerId, lines: newLines, payments, approvedBy, sessionId: ses?.id ?? null }, refundMethod, ctx);
        });
        setDone({ ret: r.ret, sale: r.sale });
        toast(tr("Exchange done · new invoice {n}", "এক্সচেঞ্জ সম্পন্ন · নতুন চালান {n}", { n: r.sale.invoiceNo }));
      }
      onDone?.();
    } catch (e) {
      toast(errorText(e), "error");
    } finally {
      setBusy(false);
    }
  };

  if (done) {
    const s = db.sales.find(x => x.id === sale.id) ?? sale;
    return (
      <div className="space-y-4 text-center">
        <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-black text-brand"><Icon name="check" size={26} stroke={2.4} /></span>
        <div>
          <div className="text-[12px] font-semibold uppercase tracking-[0.12em] text-neutral-500">{tr("Credit note", "ক্রেডিট নোট")}</div>
          <div className="font-mono text-[20px] font-bold">{done.ret.number}</div>
          <div className="mt-1 text-[14px]">{tr("Return value", "ফেরত মূল্য")}: <b>{money(done.ret.total)}</b></div>
          {done.ret.refunds.map((r, i) => <div key={i} className="text-[13px] text-neutral-600">{tenderLabel(r.method, bn)}: {money(r.amount)}</div>)}
          {done.sale && <div className="mt-2 text-[13.5px]">{tr("New invoice", "নতুন চালান")}: <b className="font-mono">{done.sale.invoiceNo}</b> · {money(done.sale.total)}</div>}
        </div>
        <div className="grid gap-2 sm:grid-cols-2">
          <Button variant="secondary" icon="printer" onClick={() => printNode(<CreditNoteView ret={done.ret} sale={s} settings={db.settings} db={db} />, `${db.settings.receipt.width}mm auto`)}>{tr("Print credit note", "ক্রেডিট নোট প্রিন্ট")}</Button>
          {done.sale ? <Button variant="secondary" icon="printer" onClick={() => printReceipt(done.sale!)}>{tr("Print new receipt", "নতুন রসিদ প্রিন্ট")}</Button> : <Button variant="secondary" onClick={onClose}>{tr("Close", "বন্ধ")}</Button>}
        </div>
        {done.sale && <Button block onClick={onClose}>{tr("Close", "বন্ধ")}</Button>}
      </div>
    );
  }

  if (sale.status === "void" || sale.status === "returned") {
    return (
      <div className="space-y-3">
        <SaleHead sale={sale} onBack={onBack} />
        <p className="rounded-xl bg-neutral-100 p-4 text-[13.5px] text-neutral-700">{sale.status === "void" ? tr("This sale was voided.", "এই বিক্রি বাতিল করা হয়েছে।") : tr("Everything on this sale has already been returned.", "এই বিক্রির সব পণ্য ইতিমধ্যে ফেরত এসেছে।")}</p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <SaleHead sale={sale} onBack={onBack} />

      <div className="grid grid-cols-2 gap-1 rounded-xl bg-neutral-100 p-1" role="tablist">
        {[false, true].map(x => (
          <button key={String(x)} role="tab" aria-selected={exchange === x} onClick={() => setExchange(x)} className={`h-9 rounded-lg text-[13px] font-semibold ${exchange === x ? "bg-white text-black shadow-sm" : "text-neutral-500"}`}>
            {x ? tr("Exchange", "এক্সচেঞ্জ") : tr("Refund", "টাকা ফেরত")}
          </button>
        ))}
      </div>

      {outOfWindow && (
        <div className={`flex flex-wrap items-center justify-between gap-2 rounded-xl px-3 py-2.5 text-[13px] ${approvedBy ? "bg-neutral-100 text-neutral-700" : "bg-amber-50 text-amber-800"}`}>
          <span>{approvedBy ? tr("Approved by a manager", "ম্যানেজার অনুমোদন দিয়েছেন") : tr("Sold {d} days ago: outside the {w}-day return window.", "{d} দিন আগে বিক্রি: {w} দিনের ফেরত সময়ের বাইরে।", { d: num(Math.floor(ageDays)), w: num(db.settings.returnWindowDays) })}</span>
          {!approvedBy && <Button size="sm" variant="secondary" icon="lock" onClick={() => setPin(true)}>{tr("Manager PIN", "ম্যানেজার পিন")}</Button>}
        </div>
      )}

      <section>
        <h3 className="mb-2 text-[13px] font-bold text-black">{tr("Items coming back", "ফেরত আসা পণ্য")}</h3>
        <ul className="space-y-2">
          {rows.map(({ index, line, left }) => {
            const p = product(line.productId);
            const v = sel[index] ?? { qty: 0, restock: true, serialIds: [] };
            const serials = (line.serialIds ?? []).map(id => db.serials.find(s => s.id === id)).filter(s => s && s.status === "sold");
            return (
              <li key={index} className={`rounded-2xl border p-3 ${v.qty > 0 ? "border-black" : "border-neutral-200"} ${left <= 0 ? "opacity-50" : ""}`}>
                <div className="flex items-start gap-3">
                  <ProductThumb src={p?.img} name={line.nameSnapshot} size={40} className="rounded-lg" />
                  <div className="min-w-0 flex-1">
                    <div className="text-[13.5px] font-semibold text-black">{p ? productName(db, p, bn) : line.nameSnapshot}</div>
                    <div className="text-[12px] text-neutral-500">{num(line.qty)} × {money(line.unitPrice)} · {tr("paid", "পরিশোধ")} {money(line.total)}{(line.returnedQty ?? 0) > 0 ? ` · ${tr("returned", "ফেরত")} ${num(line.returnedQty ?? 0)}` : ""}</div>
                  </div>
                  {left > 0 && p?.tracking !== "serial" && <QtyInput size="sm" value={v.qty} min={0} max={left} decimals={line.qty % 1 ? 3 : 0} onChange={n => setLine(index, { qty: n })} label={tr("Return quantity", "ফেরতের পরিমাণ")} />}
                  {left > 0 && p?.tracking === "serial" && <span className="text-[12px] font-semibold text-neutral-500">{num(v.serialIds.length)}/{num(left)}</span>}
                </div>
                {left > 0 && p?.tracking === "serial" && (
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {serials.map(s => {
                      const on = v.serialIds.includes(s!.id);
                      return (
                        <button key={s!.id} aria-pressed={on} onClick={() => { const ids = on ? v.serialIds.filter(x => x !== s!.id) : [...v.serialIds, s!.id]; setLine(index, { serialIds: ids, qty: ids.length }); }}
                          className={`rounded-lg border px-2 py-1 font-mono text-[11.5px] ${on ? "border-black bg-black text-white" : "border-neutral-200 text-neutral-700 hover:border-black"}`}>{s!.serial}</button>
                      );
                    })}
                  </div>
                )}
                {v.qty > 0 && (
                  <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-neutral-100 pt-2">
                    <div className="flex gap-1 rounded-lg bg-neutral-100 p-0.5 text-[12px] font-semibold">
                      <button onClick={() => setLine(index, { restock: true })} className={`rounded-md px-2.5 py-1 ${v.restock ? "bg-white shadow-sm" : "text-neutral-500"}`}>{tr("Back to stock", "স্টকে ফেরত")}</button>
                      <button onClick={() => setLine(index, { restock: false })} className={`rounded-md px-2.5 py-1 ${!v.restock ? "bg-white text-red-600 shadow-sm" : "text-neutral-500"}`}>{tr("Defective", "ত্রুটিপূর্ণ")}</button>
                    </div>
                    <span className="text-[13px] font-semibold">{money(refundFor(line, v.qty))}</span>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      </section>

      <label className="block">
        <span className="mb-1.5 block text-[12.5px] font-semibold text-neutral-800">{tr("Reason", "কারণ")}</span>
        <div className="mb-2 flex flex-wrap gap-1.5">
          {[tr("Wrong size", "ভুল সাইজ"), tr("Defective", "ত্রুটিপূর্ণ"), tr("Changed mind", "মত বদল"), tr("Wrong item", "ভুল পণ্য")].map(r => (
            <button key={r} type="button" onClick={() => setReason(r)} className={`rounded-full border px-2.5 py-1 text-[12px] font-semibold ${reason === r ? "border-black bg-black text-white" : "border-neutral-200 text-neutral-700"}`}>{r}</button>
          ))}
        </div>
        <input value={reason} onChange={e => setReason(e.target.value)} aria-label={tr("Reason", "কারণ")} className="h-11 w-full rounded-xl border border-neutral-200 px-3.5 text-[14px] focus:border-black focus:outline-none" placeholder={tr("Why is it coming back?", "কেন ফেরত আসছে?")} />
      </label>

      {exchange && (
        <section className="space-y-2">
          <div className="flex items-center justify-between">
            <h3 className="text-[13px] font-bold text-black">{tr("New items", "নতুন পণ্য")}</h3>
            <Button size="sm" variant="secondary" icon="plus" onClick={() => setPicker(true)}>{tr("Add item", "পণ্য যোগ")}</Button>
          </div>
          {newLines.length === 0 && <p className="rounded-xl border border-dashed border-neutral-300 p-4 text-center text-[13px] text-neutral-500">{tr("Pick what the customer takes instead.", "বদলে গ্রাহক কী নেবেন তা বাছুন।")}</p>}
          <ul className="space-y-2">
            {newLines.map(l => {
              const p = product(l.productId);
              return (
                <li key={l.key} className="flex items-center gap-3 rounded-2xl border border-neutral-200 p-3">
                  <ProductThumb src={p?.img} name={p?.nameEn ?? ""} size={36} className="rounded-lg" />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[13.5px] font-semibold">{productName(db, p, bn)}</div>
                    <div className="text-[12px] text-neutral-500">{money(l.unitPrice)}{l.serialIds?.length ? ` · ${l.serialIds.map(id => db.serials.find(s => s.id === id)?.serial).join(", ")}` : ""}</div>
                  </div>
                  {p?.tracking !== "serial" && <QtyInput size="sm" value={l.qty} min={1} onChange={n => setNewLines(ls => ls.map(x => (x.key === l.key ? { ...x, qty: n } : x)))} />}
                  <button aria-label={tr("Remove", "সরান")} onClick={() => setNewLines(ls => ls.filter(x => x.key !== l.key))} className="flex h-8 w-8 items-center justify-center rounded-lg text-neutral-500 hover:bg-red-50 hover:text-red-600"><Icon name="trash" size={15} /></button>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <section className="space-y-2 rounded-2xl bg-neutral-50 p-4 text-[13.5px]">
        <Sum a={tr("Return value", "ফেরত মূল্য")} b={money(credit)} />
        {exchange && <Sum a={tr("New items", "নতুন পণ্য")} b={money(newTotal)} />}
        {exchange && due > 0 && <Sum a={tr("Customer pays", "গ্রাহক দেবেন")} b={money(due)} strong />}
        {refundBack > 0 && <Sum a={tr("Refund to customer", "গ্রাহককে ফেরত")} b={money(refundBack)} strong />}
        {exchange && due === 0 && refundBack === 0 && newLines.length > 0 && <Sum a={tr("Even exchange", "সমান বদল")} b={money(0)} strong />}
      </section>

      {refundBack > 0 && (
        <div>
          <div className="mb-1.5 text-[12.5px] font-semibold text-neutral-800">{tr("Refund to", "ফেরতের মাধ্যম")}</div>
          <div className="flex flex-wrap gap-2">
            {refundOptions.map(o => (
              <button key={o.value} disabled={o.disabled} aria-pressed={refundMethod === o.value} onClick={() => setRefundMethod(o.value)}
                className={`rounded-xl border px-3 py-2 text-[12.5px] font-semibold disabled:opacity-40 ${refundMethod === o.value ? "border-black bg-black text-white" : "border-neutral-200 text-black"}`}>{o.label}</button>
            ))}
          </div>
          {!customer && <p className="mt-1.5 text-[12px] text-neutral-500">{tr("Khata and store credit need a customer on the sale.", "খাতা ও স্টোর ক্রেডিটের জন্য বিক্রিতে গ্রাহক থাকতে হবে।")}</p>}
        </div>
      )}

      {exchange && due > 0 && (
        <div className="space-y-2">
          <div className="text-[12.5px] font-semibold text-neutral-800">{tr("Customer pays the difference by", "পার্থক্য পরিশোধের মাধ্যম")}</div>
          <div className="grid grid-cols-4 gap-2">
            {PAY_TENDERS.map(m => (
              <button key={m} aria-pressed={payMethod === m} onClick={() => { setPayMethod(m); setTrxId(""); }} className={`h-10 rounded-xl border text-[12.5px] font-semibold ${payMethod === m ? "border-black bg-black text-white" : "border-neutral-200"}`}>{tenderLabel(m, bn)}</button>
            ))}
          </div>
          {needsTrx(payMethod) ? (
            <>
              <input aria-label="TrxID" value={trxId} onChange={e => setTrxId(e.target.value.toUpperCase())} placeholder={payMethod === "card" ? tr("Last 4 digits", "শেষ ৪ সংখ্যা") : "TrxID"} className="h-11 w-full rounded-xl border border-neutral-200 px-3.5 font-mono text-[14px] focus:border-black focus:outline-none" />
              {dupe && <p className="rounded-lg bg-amber-50 px-3 py-2 text-[12.5px] text-amber-800">{tr("This TrxID was already used on {n} ({d}). Check before continuing.", "এই TrxID আগে {n} ({d}) এ ব্যবহার হয়েছে। নিশ্চিত হয়ে নিন।", { n: dupe.invoiceNo, d: date(dupe.createdAt) })}</p>}
            </>
          ) : (
            <>
              <input aria-label={tr("Cash received", "নগদ গ্রহণ")} inputMode="decimal" value={tendered} onChange={e => setTendered(e.target.value)} placeholder={tr("Cash received (optional)", "নগদ গ্রহণ (ঐচ্ছিক)")} className="h-11 w-full rounded-xl border border-neutral-200 px-3.5 text-[14px] focus:border-black focus:outline-none" />
              {tenderedPaisa > due && <p className="text-[13px] font-semibold">{tr("Change", "ফেরত")}: {money(tenderedPaisa - due)}</p>}
            </>
          )}
        </div>
      )}

      {problems.length > 0 && chosen.length > 0 && <p className="text-[12.5px] text-neutral-500">{problems.join(" · ")}</p>}
      <Button block size="lg" loading={busy} disabled={problems.length > 0} onClick={submit}>
        {exchange ? tr("Complete exchange", "এক্সচেঞ্জ সম্পন্ন করুন") : tr("Refund {a}", "{a} ফেরত দিন", { a: money(credit) })}
      </Button>

      <ProductPicker open={picker} onClose={() => setPicker(false)} branchId={sale.branchId} filter={p => p.kind !== "variant_parent"}
        onPick={p => {
          if (p.tracking === "serial") { setSerialFor(p); return; }
          setNewLines(ls => (ls.some(l => l.productId === p.id) ? ls.map(l => (l.productId === p.id ? { ...l, qty: l.qty + 1 } : l)) : [...ls, { key: `${p.id}-${Date.now()}`, productId: p.id, qty: 1, unitPrice: p.price, discount: { kind: "fixed", value: 0 } }]));
        }} />
      <SerialPick product={serialFor} branchId={sale.branchId} taken={newLines.flatMap(l => l.serialIds ?? [])} onClose={() => setSerialFor(null)}
        onPick={(p, id) => setNewLines(ls => {
          const ex = ls.find(l => l.productId === p.id);
          return ex ? ls.map(l => (l === ex ? { ...l, serialIds: [...(l.serialIds ?? []), id], qty: l.qty + 1 } : l)) : [...ls, { key: `${p.id}-${Date.now()}`, productId: p.id, qty: 1, unitPrice: p.price, discount: { kind: "fixed", value: 0 }, serialIds: [id] }];
        })} />
      <PinDialog open={pin} onClose={() => setPin(false)} reason={tr("Return after {w} days", "{w} দিন পর ফেরত", { w: num(db.settings.returnWindowDays) })} permission="sales.return.after_window" onApprove={setApprovedBy} />
      <span className="sr-only">{branchLabel(tenant.branches.find(b => b.id === sale.branchId), bn)}</span>
    </div>
  );
}

function SaleHead({ sale, onBack }: { sale: Sale; onBack?: () => void }) {
  const { tr, bn, money, date } = useLocale();
  const customer = useShop(d => d.customers.find(c => c.id === sale.customerId));
  return (
    <div className="flex items-start justify-between gap-3 rounded-2xl border border-neutral-200 p-3">
      <div className="min-w-0">
        {onBack && <button onClick={onBack} className="mb-1 inline-flex items-center gap-1 text-[12px] font-semibold text-neutral-500 hover:text-black"><Icon name="chevronLeft" size={13} /> {tr("Find another sale", "অন্য বিক্রি খুঁজুন")}</button>}
        <div className="font-mono text-[14px] font-bold">{sale.invoiceNo}</div>
        <div className="truncate text-[12.5px] text-neutral-500">{date(sale.createdAt, true)} · {customer ? (bn && customer.nameBn ? customer.nameBn : customer.nameEn) : tr("Walk-in", "সাধারণ গ্রাহক")}</div>
      </div>
      <div className="text-right"><div className="text-[15px] font-bold">{money(sale.total)}</div><SaleStatusBadge status={sale.status} /></div>
    </div>
  );
}

function Sum({ a, b, strong }: { a: string; b: string; strong?: boolean }) {
  return <div className={`flex justify-between gap-3 ${strong ? "text-[15px] font-bold text-black" : "text-neutral-700"}`}><span>{a}</span><span className="tabular-nums">{b}</span></div>;
}

function SerialPick({ product, branchId, taken, onClose, onPick }: { product: Product | null; branchId: string; taken: string[]; onClose: () => void; onPick: (p: Product, serialId: string) => void }) {
  const { tr, bn } = useLocale();
  const db = useShop(d => d);
  const list = product ? db.serials.filter(s => s.productId === product.id && s.branchId === branchId && s.status === "in_stock" && !taken.includes(s.id)) : [];
  return (
    <Dialog open={!!product} onClose={onClose} title={tr("Pick IMEI / serial", "IMEI / সিরিয়াল বাছুন")} size="sm">
      <p className="mb-2 text-[13px] font-semibold">{productName(db, product ?? undefined, bn)}</p>
      {list.length === 0 ? <p className="py-6 text-center text-[13px] text-neutral-500">{tr("No serials in stock at this branch", "এই শাখায় কোনো সিরিয়াল নেই")}</p> : (
        <ul className="max-h-[50dvh] space-y-1.5 overflow-y-auto">
          {list.map(s => <li key={s.id}><button onClick={() => { onPick(product!, s.id); onClose(); }} className="w-full rounded-xl border border-neutral-200 px-3 py-2.5 text-left font-mono text-[13px] hover:border-black">{s.serial}</button></li>)}
        </ul>
      )}
    </Dialog>
  );
}

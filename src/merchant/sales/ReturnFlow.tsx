// Returns and exchanges (docs/phase-C §5.3): find the sale, pick lines and quantities, restock or mark
// defective, refund to the original tender, cash, khata or store credit; exchange = return + new sale in one step.
import { useEffect, useMemo, useRef, useState } from "react";
import { useEntitlement } from "../../entitlements";
import { UpgradeCard } from "../../entitlements/ui";
import { useLocale } from "../../i18n";
import { toAsciiDigits } from "../../i18n/format";
import { mockNow } from "../../data/mock/store";
import { ApiError } from "../../api/client";
import { errorText } from "../../data/shop/actions";
import { refreshAfter, shopConnected } from "../../data/shop/connected";
import { priceCart, refundFor, returnable, trxSeen } from "../../data/shop/core";
import type { Approved } from "../../data/shop/outbox";
import { useTillActions } from "../../data/shop/tillActions";
import { lookupSales, serialsOut, useSale, useTrxUsed } from "../../data/shop/useSales";
import { PackQtyInput, usePackUnits, useQtyText } from "../PackQty";
import { lineCount, packsOf, repriceLines, switchUnit, withCount } from "../pos/cartLines";
import { drawerSession } from "../../data/shop/money";
import { useSaleFeatures } from "../money/shared";
import { useShop, useShopTenant } from "../../data/shop/store";
import type { CartLine, Product, Sale, SaleReturn, Tender } from "../../data/shop/types";
import Button from "../../ui/Button";
import { ProductThumb } from "../../ui/Avatar";
import Icon from "../../ui/Icon";
import Sheet, { Dialog } from "../../ui/Sheet";
import { useToast } from "../../ui/Toast";
import { useActor, useCan } from "../access";
import { PinDialog, ProductPicker, QtyInput, branchLabel, printNode, productName, unitName, useScanner } from "../kit";
import { useCashDrawer } from "../print";
import ScanButton from "../devices/ScanButton";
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
        shopConnected ? <ServerLookup onPick={setPicked} /> : <Lookup onPick={setPicked} />
      )}
    </Sheet>
  );
}

// ── step 1: find the sale ───────────────────────────────────────────────────────
function Lookup({ onPick }: { onPick: (id: string) => void }) {
  const { tr, bn } = useLocale();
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
  const name = (x: Sale) => { const c = db.customers.find(y => y.id === x.customerId); return c ? (bn && c.nameBn ? c.nameBn : c.nameEn) : tr("Walk-in", "সাধারণ গ্রাহক"); };
  return <LookupView q={q} setQ={setQ} results={results} name={name} onPick={onPick} onCode={findCode} />;
}

/** The server looks in invoice and receipt numbers, phones, names, serials and TrxIDs, at the branches this person works at. */
function ServerLookup({ onPick }: { onPick: (id: string) => void }) {
  const { tr } = useLocale();
  const tenant = useShopTenant();
  const toast = useToast();
  const [q, setQ] = useState("");
  const [state, setState] = useState<{ rows: Sale[]; loading: boolean; error: string }>({ rows: [], loading: true, error: "" });
  useEffect(() => {
    let live = true;
    setState(s => ({ ...s, loading: true, error: "" }));
    const id = setTimeout(() => {
      lookupSales(tenant, q.trim()).then(rows => live && setState({ rows, loading: false, error: "" })).catch(e => live && setState({ rows: [], loading: false, error: errorText(e) }));
    }, q ? 250 : 0);
    return () => { live = false; clearTimeout(id); };
  }, [tenant, q]);
  const findCode = async (code: string) => {
    const c = code.trim();
    try {
      const rows = await lookupSales(tenant, c);
      const exact = rows.filter(x => [x.invoiceNo, x.receiptNo].some(n => n?.toLowerCase() === c.toLowerCase()) || x.lines.some(l => l.serialNos?.includes(c)));
      const hit = exact.length === 1 ? exact[0] : rows.length === 1 ? rows[0] : undefined;
      if (hit) onPick(hit.id);
      else if (rows.length) setQ(c);
      else toast(tr("No sale found for {c}", "{c} এর কোনো বিক্রি নেই", { c }), "error");
    } catch (e) { toast(errorText(e), "error"); }
  };
  return <LookupView q={q} setQ={setQ} results={state.rows} loading={state.loading} error={state.error} name={x => x.customerName || tr("Walk-in", "সাধারণ গ্রাহক")} onPick={onPick} onCode={c => void findCode(c)} />;
}

function LookupView({ q, setQ, results, loading = false, error = "", name, onPick, onCode }: {
  q: string; setQ: (q: string) => void; results: Sale[]; loading?: boolean; error?: string; name: (s: Sale) => string; onPick: (id: string) => void; onCode: (code: string) => void;
}) {
  const { tr, money, date } = useLocale();
  useScanner(onCode);
  return (
    <div className="space-y-3">
      <p className="text-[13px] text-neutral-600">{tr("Find the original sale by invoice number, customer phone or name. You can also scan the receipt or an IMEI.", "চালান নম্বর, গ্রাহকের ফোন বা নাম দিয়ে বিক্রি খুঁজুন। রসিদ বা IMEI স্ক্যানও করতে পারেন।")}</p>
      <label className="flex h-12 items-center gap-2 rounded-xl border border-neutral-200 px-3 focus-within:border-black">
        <Icon name="search" size={16} className="text-neutral-400" />
        <input data-autofocus aria-label={tr("Find sale", "বিক্রি খুঁজুন")} value={q} onChange={e => setQ(e.target.value)} onKeyDown={e => { if (e.key === "Enter" && q.trim()) { if (results.length === 1 && !loading) onPick(results[0].id); else onCode(q); } }}
          placeholder={tr("BR1-2026-000123 or 017…", "BR1-2026-000123 বা ০১৭…")} className="h-full min-w-0 flex-1 bg-transparent text-[14px] outline-none" />
        <ScanButton small onCode={onCode} />
      </label>
      <div className="text-[11.5px] font-semibold uppercase tracking-wide text-neutral-400">{q.trim() ? tr("Matches", "মিল") : tr("Recent sales", "সাম্প্রতিক বিক্রি")}</div>
      <ul className="divide-y divide-neutral-100 rounded-xl border border-neutral-200">
        {error && <li role="alert" className="p-6 text-center text-[13px] text-red-600">{error}</li>}
        {loading && results.length === 0 && <li className="p-6 text-center text-[13px] text-neutral-500">{tr("Looking…", "খোঁজা হচ্ছে…")}</li>}
        {!loading && !error && results.length === 0 && <li className="p-6 text-center text-[13px] text-neutral-500">{tr("No returnable sale matches", "ফেরতযোগ্য কোনো বিক্রি মেলেনি")}</li>}
        {results.map(x => {
          return (
            <li key={x.id}>
              <button onClick={() => onPick(x.id)} className="flex w-full items-center gap-3 px-3 py-2.5 text-left hover:bg-neutral-50">
                <span className="min-w-0 flex-1">
                  <span className="block font-mono text-[13px] font-semibold text-black">{x.invoiceNo}</span>
                  <span className="block truncate text-[12px] text-neutral-500">{date(x.createdAt, true)} · {name(x)}</span>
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
  const { tenant, can } = useEntitlement();
  const db = useShop(d => d);
  const actions = useTillActions();
  const toast = useToast();
  const printReceipt = usePrintReceipt(), cashDrawer = useCashDrawer();
  const { sale, customer, loading, error } = useSale(saleId);
  const [sel, setSel] = useState<Record<number, LineSel>>({});
  const [reason, setReason] = useState("");
  const canDo = useCan();
  const { member: actor } = useActor();
  const [approval, setApproval] = useState<Approved | null>(null);
  const approvedBy = approval?.by ?? (canDo("sales.return.after_window") ? actor.name : null);
  /** one id per exchange, however often the button is pressed */ const exchangeId = useRef<string>(crypto.randomUUID());
  const [pin, setPin] = useState(false);
  const firstTender = (sale?.payments.find(p => p.method !== "exchange")?.method ?? "cash") as Tender;
  const [refundPick, setRefundMethod] = useState<RefundMethod | null>(null); // the sale may still be loading
  const features = useSaleFeatures();
  const [refundTrx, setRefundTrx] = useState("");
  const [newLines, setNewLines] = useState<CartLine[]>([]);
  const [picker, setPicker] = useState(false);
  const [serialFor, setSerialFor] = useState<Product | null>(null);
  const [payMethod, setPayMethod] = useState<(typeof PAY_TENDERS)[number] | "khata">("cash");
  /** the difference goes over the customer's credit limit: a manager's PIN, then it is sent again */
  const [overLimit, setOverLimit] = useState<{ ask: string | null; given: Approved | null; send: boolean }>({ ask: null, given: null, send: false });
  const again = useRef<() => Promise<void>>(async () => {});
  useEffect(() => { if (overLimit.send) { setOverLimit(c => ({ ...c, send: false })); void again.current(); } }, [overLimit.send]);
  const [trxId, setTrxId] = useState("");
  const [tendered, setTendered] = useState("");
  const [done, setDone] = useState<{ ret: SaleReturn; sale?: Sale } | null>(null);
  const [busy, setBusy] = useState(false);

  const [trxUsed] = useTrxUsed([exchange && needsTrx(payMethod) ? trxId : ""]);

  if (!sale) return <p className="text-[13px] text-neutral-500">{loading ? tr("Loading…", "লোড হচ্ছে…") : error || tr("Sale not found", "বিক্রি পাওয়া যায়নি")}</p>;
  const now = mockNow();
  const ageDays = (now.getTime() - new Date(sale.createdAt).getTime()) / 86400000;
  const outOfWindow = ageDays > db.settings.returnWindowDays;
  const rows = returnable(sale);
  const product = (id: string) => db.products.find(p => p.id === id);
  const chosen = Object.entries(sel).map(([i, v]) => ({ index: Number(i), ...v })).filter(l => l.qty > 0);
  const credit = chosen.reduce((s, l) => s + refundFor(sale.lines[l.index], l.qty), 0);
  /** sold with serial numbers: which ones come back is picked, not counted */
  const bySerial = (line: Sale["lines"][number]) => !!line.serialIds?.length || product(line.productId)?.tracking === "serial";
  const serialMissing = chosen.some(l => bySerial(sale.lines[l.index]) && l.serialIds.length !== l.qty);
  // the customer's price list counts here as it does at the till
  const listsOn = can("catalog.price_lists");
  const pricedLines = repriceLines(db, newLines, customer ?? null, listsOn, !!features.groups);
  const packUnits = usePackUnits(), qtyText = useQtyText();
  // on the server an exchange gets the offers a new sale would get, for the customer of this sale
  const pricing = customer && !db.customers.some(c => c.id === customer.id) ? { ...db, customers: [...db.customers, customer] } : db;
  const newTotal = newLines.length ? priceCart(pricing, pricedLines, undefined, shopConnected ? { now, customerId: sale.customerId, features } : undefined).total : 0;
  const applied = Math.min(credit, newTotal);
  const due = exchange ? newTotal - applied : 0;
  const refundBack = exchange ? credit - applied : credit;
  const dupe = needsTrx(payMethod) && trxId.trim() ? trxUsed ?? trxSeen(db, trxId, now)?.invoiceNo : undefined;
  const tenderedPaisa = Math.round((Number(toAsciiDigits(tendered).replace(/[^\d.]/g, "")) || 0) * 100);
  const original = (m: Tender) => `${tr("Original", "আগের মাধ্যম")}: ${tenderLabel(m, bn)}`;
  /** a card and points get back no more than they paid */
  const paidWith = (m: Tender) => sale.payments.filter(p => p.method === m).reduce((s, p) => s + p.amount, 0);
  const balances = (["gift_card", "loyalty"] as Tender[]).filter(m => paidWith(m) > 0);
  const payTenders = [...PAY_TENDERS, ...(shopConnected && customer && can("khata.core") ? ["khata" as const] : [])];
  const refundOptions: { value: RefundMethod; label: string; disabled?: boolean }[] = shopConnected ? [
    ...(needsTrx(firstTender) ? [{ value: firstTender as RefundMethod, label: original(firstTender) }] : []),
    ...balances.map(m => ({ value: m as RefundMethod, label: original(m), disabled: refundBack > paidWith(m) })),
    { value: "cash", label: tenderLabel("cash", bn) },
    ...(can("khata.core") ? [{ value: "khata" as RefundMethod, label: firstTender === "khata" ? original("khata") : tenderLabel("khata", bn), disabled: !customer }] : []),
    { value: "store_credit", label: tenderLabel("store_credit", bn), disabled: !customer },
  ] : [
    { value: firstTender, label: `${tr("Original", "আগের মাধ্যম")}: ${tenderLabel(firstTender, bn)}` },
    ...(firstTender !== "cash" ? [{ value: "cash" as RefundMethod, label: tenderLabel("cash", bn) }] : []),
    ...(firstTender !== "khata" ? [{ value: "khata" as RefundMethod, label: tenderLabel("khata", bn), disabled: !customer }] : []),
    { value: "store_credit", label: tenderLabel("store_credit", bn), disabled: !customer },
  ];
  const usual = refundOptions.find(o => o.value === firstTender && !o.disabled)?.value ?? "cash";
  const picked = refundPick && !refundOptions.find(o => o.value === refundPick)?.disabled ? refundPick : null;
  const refundMethod: RefundMethod = picked ?? (shopConnected ? usual : firstTender === "gift_card" ? "cash" : firstTender);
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

  const session = drawerSession(db, sale.branchId);
  const submit = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const retInput = { saleId: sale.id, lines: chosen.map(l => ({ index: l.index, qty: l.qty, restock: l.restock, serialIds: l.serialIds.length ? l.serialIds : undefined })), reason, approvedBy, approvals: [approval, overLimit.given].filter(a => a !== null), sessionId: session?.id ?? null };
      const refundTrxId = needsTrx(refundMethod) ? refundTrx.trim() || undefined : undefined;
      if (!exchange) {
        const r = await actions.giveBack({ ...retInput, refunds: [{ method: refundMethod, amount: credit, trxId: refundTrxId }] });
        if (r.ret.refunds.some(x => x.method === "cash")) cashDrawer();
        setDone({ ret: r.ret });
        toast(tr("Return {n} saved · refund {a}", "ফেরত {n} সংরক্ষিত · ফেরত {a}", { n: r.ret.number, a: money(r.ret.total) }));
      } else {
        const payAmount = payMethod === "cash" && tenderedPaisa > due ? tenderedPaisa : due;
        const payments = due > 0 ? [{ method: payMethod as Tender, amount: payAmount, trxId: needsTrx(payMethod) ? trxId.trim() : undefined }] : [];
        // money moves through the branch's open drawer, if there is one
        const registerId = session?.registerId ?? tenant.registers.find(r => r.branchId === sale.branchId)?.id ?? "";
        const r = await actions.exchange({ ...retInput, id: exchangeId.current, registerId, newLines: pricedLines, newTotal, payments, refundMethod, refundTrxId });
        if ([...r.ret.refunds, ...r.sale.payments].some(x => x.method === "cash")) cashDrawer();
        setDone({ ret: r.ret, sale: r.sale });
        toast(tr("Exchange done · new invoice {n}", "এক্সচেঞ্জ সম্পন্ন · নতুন চালান {n}", { n: r.sale.invoiceNo }));
      }
      onDone?.();
    } catch (e) {
      if (e instanceof ApiError && e.code === "approval_required") { setApproval(null); setPin(true); }
      if (e instanceof ApiError && e.code === "credit_limit") { setOverLimit({ ask: e.message, given: null, send: false }); return; }
      if (e instanceof ApiError && !e.unreachable) void refreshAfter(tenant, ["setup", "products", "stock", "customers", "promotions", "settings", "sessions"]); // the shop changed meanwhile
      toast(errorText(e), "error");
    } finally {
      setBusy(false);
    }
  };

  again.current = submit;

  if (done) {
    const s = db.sales.find(x => x.id === sale.id) ?? sale;
    const newCredit = done.ret.refunds.some(r => r.method === "store_credit") ? db.giftCards.find(g => g.kind === "store_credit" && g.status === "active" && g.customerId === sale.customerId) : undefined;
    return (
      <div className="space-y-4 text-center">
        <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-black text-brand"><Icon name="check" size={26} stroke={2.4} /></span>
        <div>
          <div className="text-[12px] font-semibold uppercase tracking-[0.12em] text-neutral-500">{tr("Credit note", "ক্রেডিট নোট")}</div>
          <div className="font-mono text-[20px] font-bold">{done.ret.number}</div>
          <div className="mt-1 text-[14px]">{tr("Return value", "ফেরত মূল্য")}: <b>{money(done.ret.total)}</b></div>
          {done.ret.refunds.map((r, i) => <div key={i} className="text-[13px] text-neutral-600">{tenderLabel(r.method, bn)}: {money(r.amount)}</div>)}
          {newCredit && <div className="mt-1 text-[13px]">{tr("Store credit code", "স্টোর ক্রেডিট কোড")}: <b className="font-mono">{newCredit.code}</b> · {money(newCredit.balance)}</div>}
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
            const serials = shopConnected ? serialsOut(db, sale, line) : (line.serialIds ?? []).map(id => db.serials.find(s => s.id === id)).filter(s => !!s && s.status === "sold").map(s => ({ id: s!.id, serial: s!.serial }));
            return (
              <li key={index} className={`rounded-2xl border p-3 ${v.qty > 0 ? "border-black" : "border-neutral-200"} ${left <= 0 ? "opacity-50" : ""}`}>
                <div className="flex flex-wrap items-start gap-3">
                  <ProductThumb src={p?.img} name={line.nameSnapshot} size={40} className="rounded-lg" />
                  <div className="min-w-[140px] flex-1">
                    <div className="text-[13.5px] font-semibold text-black">{p ? productName(db, p, bn) : line.nameSnapshot}</div>
                    <div className="text-[12px] text-neutral-500">{qtyText(line)} × {money(line.pack?.price ?? line.unitPrice)} · {tr("paid", "পরিশোধ")} {money(line.total)}{(line.returnedQty ?? 0) > 0 ? ` · ${tr("returned", "ফেরত")} ${qtyText(line, line.returnedQty ?? 0)}` : ""}</div>
                  </div>
                  {left > 0 && !bySerial(line) && <PackQtyInput value={v.qty} max={left} decimals={line.qty % 1 ? 3 : 0} units={line.pack ? [{ id: line.pack.unitId, name: (bn && line.pack.nameBn) || line.pack.name, factor: line.pack.factor }] : []} start={line.pack?.unitId} piece={unitName(db, line.unitId, bn)} onChange={n => setLine(index, { qty: n })} label={tr("Return quantity", "ফেরতের পরিমাণ")} />}
                  {left > 0 && bySerial(line) && <span className="text-[12px] font-semibold text-neutral-500">{num(v.serialIds.length)}/{num(left)}</span>}
                </div>
                {left > 0 && bySerial(line) && (
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {serials.map(s => {
                      const on = v.serialIds.includes(s.id);
                      return (
                        <button key={s.id} aria-pressed={on} onClick={() => { const ids = on ? v.serialIds.filter(x => x !== s.id) : [...v.serialIds, s.id]; setLine(index, { serialIds: ids, qty: ids.length }); }}
                          className={`rounded-lg border px-2 py-1 font-mono text-[11.5px] ${on ? "border-black bg-black text-white" : "border-neutral-200 text-neutral-700 hover:border-black"}`}>{s.serial}</button>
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
            {pricedLines.map(l => {
              const p = product(l.productId);
              return (
                <li key={l.key} className="flex flex-wrap items-center gap-3 rounded-2xl border border-neutral-200 p-3">
                  <ProductThumb src={p?.img} name={p?.nameEn ?? ""} size={36} className="rounded-lg" />
                  <div className="min-w-[120px] flex-1">
                    <div className="truncate text-[13.5px] font-semibold">{productName(db, p, bn)}</div>
                    <div className="text-[12px] text-neutral-500">{money(l.pack?.price ?? l.unitPrice)}{l.serialIds?.length ? ` · ${l.serialIds.map(id => db.serials.find(s => s.id === id)?.serial).join(", ")}` : ""}</div>
                  </div>
                  {p && packsOf(p).length > 0 && <select aria-label={tr("Unit", "একক")} value={l.pack?.unitId ?? ""} onChange={e => setNewLines(ls => ls.map(x => (x.key === l.key ? switchUnit(db, p, x, e.target.value || null) : x)))} className="h-8 max-w-[120px] rounded-xl border border-neutral-200 bg-white px-2 text-[12.5px] font-semibold">
                    <option value="">{unitName(db, p.unitId, bn)}</option>{packUnits(p).map(u => <option key={u.id} value={u.id}>{u.name} ({u.factor})</option>)}
                  </select>}
                  {p?.tracking !== "serial" && <QtyInput size="sm" value={lineCount(l)} min={1} onChange={n => setNewLines(ls => ls.map(x => (x.key === l.key ? withCount(x, n) : x)))} />}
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
          {needsTrx(refundMethod) && <input aria-label={tr("Refund TrxID", "ফেরতের TrxID")} value={refundTrx} onChange={e => setRefundTrx(toAsciiDigits(e.target.value).toUpperCase().slice(0, 40))} placeholder={tr("TrxID of the refund (optional)", "ফেরতের TrxID (ঐচ্ছিক)")} className="mt-2 h-11 w-full rounded-xl border border-neutral-200 px-3.5 font-mono text-[14px] focus:border-black focus:outline-none" />}
          {!customer && <p className="mt-1.5 text-[12px] text-neutral-500">{tr("Khata and store credit need a customer on the sale.", "খাতা ও স্টোর ক্রেডিটের জন্য বিক্রিতে গ্রাহক থাকতে হবে।")}</p>}
        </div>
      )}

      {exchange && due > 0 && (
        <div className="space-y-2">
          <div className="text-[12.5px] font-semibold text-neutral-800">{tr("Customer pays the difference by", "পার্থক্য পরিশোধের মাধ্যম")}</div>
          <div className={`grid gap-2 ${payTenders.length > 4 ? "grid-cols-3 sm:grid-cols-5" : "grid-cols-4"}`}>
            {payTenders.map(m => (
              <button key={m} aria-pressed={payMethod === m} onClick={() => { setPayMethod(m); setTrxId(""); }} className={`h-10 rounded-xl border text-[12.5px] font-semibold ${payMethod === m ? "border-black bg-black text-white" : "border-neutral-200"}`}>{tenderLabel(m, bn)}</button>
            ))}
          </div>
          {needsTrx(payMethod) ? (
            <>
              <input aria-label="TrxID" value={trxId} onChange={e => setTrxId(e.target.value.toUpperCase())} placeholder={payMethod === "card" ? tr("Last 4 digits", "শেষ ৪ সংখ্যা") : "TrxID"} className="h-11 w-full rounded-xl border border-neutral-200 px-3.5 font-mono text-[14px] focus:border-black focus:outline-none" />
              {dupe && <p className="rounded-lg bg-amber-50 px-3 py-2 text-[12.5px] text-amber-800">{tr("This TrxID was already used on {n}. Check before continuing.", "এই TrxID আগে {n} এ ব্যবহার হয়েছে। নিশ্চিত হয়ে নিন।", { n: dupe })}</p>}
            </>
          ) : payMethod === "khata" ? (
            <p className="text-[12.5px] text-neutral-600">{tr("Goes on {n}'s khata", "{n}-এর খাতায় যাবে", { n: customer ? (bn && customer.nameBn ? customer.nameBn : customer.nameEn) : "" })}</p>
          ) : (
            <>
              <input aria-label={tr("Cash received", "নগদ গ্রহণ")} inputMode="decimal" value={tendered} onChange={e => setTendered(e.target.value)} placeholder={tr("Cash received (optional)", "নগদ গ্রহণ (ঐচ্ছিক)")} className="h-11 w-full rounded-xl border border-neutral-200 px-3.5 text-[14px] focus:border-black focus:outline-none" />
              {tenderedPaisa > due && <p className="text-[13px] font-semibold">{tr("Change", "ফেরত")}: {money(tenderedPaisa - due)}</p>}
            </>
          )}
        </div>
      )}

      {problems.length > 0 && chosen.length > 0 && <p className="text-[12.5px] text-neutral-500">{problems.join(" · ")}</p>}
      <Button block size="lg" loading={busy} disabled={problems.length > 0} onClick={() => void submit()}>
        {exchange ? tr("Complete exchange", "এক্সচেঞ্জ সম্পন্ন করুন") : tr("Refund {a}", "{a} ফেরত দিন", { a: money(credit) })}
      </Button>

      <ProductPicker open={picker} onClose={() => setPicker(false)} branchId={sale.branchId} filter={p => p.kind !== "variant_parent"}
        onPick={p => {
          if (p.tracking === "serial") { setSerialFor(p); return; }
          setNewLines(ls => (ls.some(l => l.productId === p.id) ? ls.map(l => (l.productId === p.id ? withCount(l, lineCount(l) + 1) : l)) : [...ls, { key: `${p.id}-${Date.now()}`, productId: p.id, qty: 1, unitPrice: p.price, discount: { kind: "fixed", value: 0 } }]));
        }} />
      <SerialPick product={serialFor} branchId={sale.branchId} taken={newLines.flatMap(l => l.serialIds ?? [])} onClose={() => setSerialFor(null)}
        onPick={(p, id) => setNewLines(ls => {
          const ex = ls.find(l => l.productId === p.id);
          return ex ? ls.map(l => (l === ex ? { ...l, serialIds: [...(l.serialIds ?? []), id], qty: l.qty + 1 } : l)) : [...ls, { key: `${p.id}-${Date.now()}`, productId: p.id, qty: 1, unitPrice: p.price, discount: { kind: "fixed", value: 0 }, serialIds: [id] }];
        })} />
      <PinDialog open={pin} onClose={() => setPin(false)} reason={tr("Return after {w} days", "{w} দিন পর ফেরত", { w: num(db.settings.returnWindowDays) })} permission="sales.return.after_window" onApprove={(_, a) => setApproval(a)} />
      <PinDialog open={overLimit.ask !== null} onClose={() => setOverLimit(c => ({ ...c, ask: null }))} reason={overLimit.ask ?? ""} permission="sales.credit.above_limit" onApprove={(_, a) => setOverLimit({ ask: null, given: a, send: true })} />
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
        <div className="truncate text-[12.5px] text-neutral-500">{date(sale.createdAt, true)} · {customer ? (bn && customer.nameBn ? customer.nameBn : customer.nameEn) : sale.customerName || tr("Walk-in", "সাধারণ গ্রাহক")}</div>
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

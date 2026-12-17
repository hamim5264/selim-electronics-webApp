// What is done to a job: its details, parts out of stock, the result of a claim, an advance, and giving it back.
import { useRef, useState } from "react";
import type { JobBill, JobDetail, JobResultInput } from "@devengine/contracts/service";
import { CLAIM_RESULTS, type ClaimResult } from "@devengine/core/service";
import { ApiError } from "../../api/client";
import { errorText } from "../../data/shop/actions";
import { refreshAfter, shopApi } from "../../data/shop/connected";
import { currentSession } from "../../data/shop/money";
import { postOnce } from "../../data/shop/once";
import { paymentBody, type Approved } from "../../data/shop/outbox";
import { useServerRecord } from "../../data/shop/serverList";
import { useSaving } from "../../data/shop/shopActions";
import { useShop, useShopTenant } from "../../data/shop/store";
import type { Permission, Product, SalePayment } from "../../data/shop/types";
import { useEntitlement } from "../../entitlements";
import { savedRegister } from "../../hardware/device";
import { useLocale } from "../../i18n";
import { toAsciiDigits } from "../../i18n/format";
import Button from "../../ui/Button";
import { MoneyInput, Select, TextInput, Toggle } from "../../ui/Form";
import Sheet, { Dialog } from "../../ui/Sheet";
import { ErrorState, Skeleton } from "../../ui/States";
import { useToast } from "../../ui/Toast";
import { useRoleAllows } from "../access";
import { PinDialog, ProductPicker, QtyInput, Textarea, productName } from "../kit";
import PayFields, { CASH, payReady, useDrawer } from "../money/PayFields";
import { useSaleFeatures } from "../money/shared";
import PaymentSheet from "../pos/PaymentSheet";
import { SerialPicker } from "../pos/Pickers";
import { useCashDrawer } from "../print";
import { RESULT, useTechnicians } from "./shared";

type Props = { job: JobDetail; onClose: () => void; onSaved: (j: JobDetail) => void };

export function EditJob({ job: j, onClose, onSaved }: Props) {
  const { tr } = useLocale(), t = useShopTenant(), toast = useToast();
  const people = useTechnicians(), suppliers = useShop(d => d.suppliers);
  const [busy, saving] = useSaving();
  const [f, setF] = useState({ name: j.name, phone: j.phone.replace("+880", "0"), device: j.device, serialNo: j.serialNo ?? "", problem: j.problem, condition: j.condition ?? "", accessories: j.accessories ?? "", tech: j.technicianId ?? "", promised: j.promisedOn ?? "", estimate: j.estimate ?? 0, charge: j.serviceCharge, supplier: j.supplierId ?? "" });
  const set = (p: Partial<typeof f>) => setF(x => ({ ...x, ...p }));
  // somebody who left stays chosen on their old jobs
  const techs = [...people, ...(j.technicianId && !people.some(p => p.id === j.technicianId) ? [{ id: j.technicianId, name: j.technicianName ?? "" }] : [])];
  const shops = suppliers.map(s => ({ value: s.id, label: s.name })).concat(j.supplierId && !suppliers.some(s => s.id === j.supplierId) ? [{ value: j.supplierId, label: j.supplierName ?? "" }] : []);
  const save = () => saving(async () => {
    onSaved(await shopApi<JobDetail>(t, "PUT", `/service/jobs/${j.id}`, {
      customerId: j.customerId, name: f.name.trim(), phone: toAsciiDigits(f.phone).trim(), device: f.device.trim(), serialNo: f.serialNo.trim() || undefined, problem: f.problem.trim(), condition: f.condition.trim() || undefined, accessories: f.accessories.trim() || undefined,
      technicianId: f.tech || null, promisedOn: f.promised || null, estimate: f.estimate || null, serviceCharge: f.charge, supplierId: f.supplier || null, version: j.version,
    }));
    toast(tr("Saved", "সংরক্ষিত"));
    onClose();
  });
  return (
    <Sheet open onClose={onClose} width={480} title={tr("Change {n}", "{n} বদলান", { n: j.number })} footer={<Button block size="lg" loading={busy} disabled={f.problem.trim().length < 2} onClick={() => void save()}>{tr("Save", "সংরক্ষণ")}</Button>}>
      <div className="space-y-3">
        <MoneyInput label={tr("Service charge", "সার্ভিস চার্জ")} paisa={f.charge} onChange={charge => set({ charge })} />
        <MoneyInput label={tr("Estimate", "আনুমানিক খরচ")} paisa={f.estimate} onChange={estimate => set({ estimate })} />
        <Select label={tr("Technician", "টেকনিশিয়ান")} value={f.tech} onChange={tech => set({ tech })} options={[{ value: "", label: tr("Nobody yet", "এখনো কেউ নয়") }, ...techs.map(p => ({ value: p.id, label: p.name }))]} />
        <TextInput type="date" label={tr("Promised date", "দেওয়ার তারিখ")} value={f.promised} onChange={e => set({ promised: e.target.value })} />
        {shops.length > 0 && <Select label={tr("Supplier it goes to", "যে সাপ্লায়ারের কাছে যাবে")} value={f.supplier} onChange={supplier => set({ supplier })} options={[{ value: "", label: tr("None", "কেউ নয়") }, ...shops]} />}
        <Textarea label={tr("What is wrong", "কী সমস্যা")} value={f.problem} onChange={problem => set({ problem })} rows={2} />
        <TextInput label={tr("Condition when it came", "জমার সময় অবস্থা")} value={f.condition} maxLength={500} onChange={e => set({ condition: e.target.value })} />
        <TextInput label={tr("What came with it", "সাথে কী ছিল")} value={f.accessories} maxLength={500} onChange={e => set({ accessories: e.target.value })} />
        {!j.productId && <div className="grid grid-cols-2 gap-3"><TextInput label={tr("Device", "জিনিস")} value={f.device} maxLength={200} onChange={e => set({ device: e.target.value })} /><TextInput label="IMEI / SN" value={f.serialNo} maxLength={80} onChange={e => set({ serialNo: e.target.value })} /></div>}
        <div className="grid grid-cols-2 gap-3"><TextInput label={tr("Name", "নাম")} value={f.name} maxLength={160} onChange={e => set({ name: e.target.value })} /><TextInput label={tr("Mobile", "মোবাইল")} inputMode="tel" value={f.phone} maxLength={30} onChange={e => set({ phone: e.target.value })} /></div>
      </div>
    </Sheet>
  );
}

/** Pick a part, then how many and for how much. It leaves stock when it is saved. */
export function AddPart({ job: j, onClose, onSaved }: Props) {
  const { tr, bn, money } = useLocale(), t = useShopTenant(), db = useShop(d => d);
  const [busy, saving] = useSaving();
  const [p, setP] = useState<Product | null>(null), [qty, setQty] = useState(1), [price, setPrice] = useState(0), [free, setFree] = useState(false), [serials, setSerials] = useState<string[]>([]), [picking, setPicking] = useState(false);
  const took = useRef(false), got = useRef(false); // the pickers close themselves after a choice: that isn't giving up
  const decimals = db.units.find(u => u.id === p?.unitId)?.decimals ?? 0, count = p?.tracking === "serial" ? serials.length : qty;
  const usable = (x: Product) => x.trackStock && (x.kind === "standard");
  const save = () => p && saving(async () => {
    onSaved(await postOnce<JobDetail>(t, `/service/jobs/${j.id}/parts`, { productId: p.id, qty: count, price, free, serialIds: serials }));
    void refreshAfter(t, ["stock"]);
    onClose();
  });
  if (!p) return <ProductPicker open onClose={() => { if (!took.current) onClose(); }} title={tr("Add a part", "পার্টস যোগ করুন")} branchId={j.branchId} filter={usable} onPick={x => { took.current = true; setP(x); setPrice(x.price); setFree(j.kind === "claim" && j.warranty === "in"); setPicking(x.tracking === "serial"); }} />;
  return (
    <>
      <Dialog open={!picking} onClose={onClose} size="sm" title={productName(db, p, bn)}
        footer={<><Button variant="ghost" onClick={onClose}>{tr("Cancel", "বাতিল")}</Button><Button loading={busy} disabled={!count} onClick={() => void save()}>{tr("Take from stock", "স্টক থেকে নিন")}</Button></>}>
        <div className="space-y-3">
          {p.tracking === "serial" ? <Button variant="secondary" icon="barcode" onClick={() => setPicking(true)}>{tr("{n} serials picked", "{n}টি সিরিয়াল বাছা", { n: serials.length })}</Button>
            : <div><span className="mb-1.5 block text-[12.5px] font-semibold text-neutral-800">{tr("How many", "কয়টি")}</span><QtyInput value={qty} onChange={setQty} decimals={decimals} min={decimals ? 0.001 : 1} label={tr("How many", "কয়টি")} /></div>}
          <Toggle checked={free} onChange={setFree} label={tr("Free for the customer", "গ্রাহকের জন্য ফ্রি")} description={tr("Covered by the warranty: it isn't on the bill, the shop pays for it.", "ওয়ারেন্টির মধ্যে: বিলে আসবে না, খরচ দোকানের।")} />
          {!free && <MoneyInput label={tr("Price each", "প্রতিটির দাম")} paisa={price} onChange={setPrice} />}
          {!free && count > 1 && <p className="text-[12.5px] text-neutral-600">{tr("Together {a}", "মোট {a}", { a: money(Math.round(count * price)) })}</p>}
        </div>
      </Dialog>
      <SerialPicker product={picking ? p : null} branchId={j.branchId} taken={serials} onClose={() => { setPicking(false); if (!got.current) { took.current = false; setP(null); } }} onPick={ids => { got.current = true; setSerials(s => [...s, ...ids]); setPicking(false); }} />
    </>
  );
}

export function ClaimResultDialog({ job: j, onClose, onSaved }: Props) {
  const { tr } = useLocale(), t = useShopTenant(), toast = useToast(), serials = useShop(d => d.serials), product = useShop(d => d.products.find(p => p.id === j.productId));
  const [busy, saving] = useSaving();
  const [result, setResult] = useState<ClaimResult>("repaired"), [note, setNote] = useState(""), [from, setFrom] = useState<"stock" | "supplier">("stock"), [serialId, setSerialId] = useState<string | null>(null), [serialNo, setSerialNo] = useState(""), [picking, setPicking] = useState(false);
  const swap = result === "replaced" && !!j.serialId;
  const ready = !swap || (from === "stock" ? !!serialId : serialNo.trim().length > 2);
  const save = () => saving(async () => {
    onSaved(await postOnce<JobDetail>(t, `/service/jobs/${j.id}/result`, { result, note: note.trim() || undefined, serialId: swap && from === "stock" ? serialId : null, serialNo: swap && from === "supplier" ? toAsciiDigits(serialNo).trim() : undefined } satisfies Partial<JobResultInput>));
    if (swap) void refreshAfter(t, ["stock"]);
    toast(tr("Result saved", "ফলাফল সংরক্ষিত"));
    onClose();
  });
  return (
    <>
      <Dialog open={!picking} onClose={onClose} title={tr("Result of the claim", "ক্লেইমের ফলাফল")} footer={<><Button variant="ghost" onClick={onClose}>{tr("Cancel", "বাতিল")}</Button><Button loading={busy} disabled={!ready} onClick={() => void save()}>{tr("Save", "সংরক্ষণ")}</Button></>}>
        <div className="space-y-3">
          <Select label={tr("Result", "ফলাফল")} value={result} onChange={v => setResult(v as ClaimResult)} options={CLAIM_RESULTS.map(r => ({ value: r, label: tr(...RESULT[r]) }))} />
          {result === "money_back" && <p className="rounded-xl bg-neutral-100 px-3.5 py-2.5 text-[13px] text-neutral-700">{tr("Give the money back with a return on the sale first. Then save this.", "আগে বিক্রির পাতায় ফেরত নিয়ে টাকা দিন। তারপর এটি সংরক্ষণ করুন।")}</p>}
          {result === "replaced" && !j.serialId && <p className="rounded-xl bg-neutral-100 px-3.5 py-2.5 text-[13px] text-neutral-700">{tr("This item has no serial number here. Add the new piece as a free part, so it leaves stock.", "এর কোনো সিরিয়াল নেই। নতুন পিসটি ফ্রি পার্টস হিসেবে যোগ করুন, তাহলে স্টক কমবে।")}</p>}
          {swap && <>
            <Select label={tr("The new piece comes from", "নতুন পিস কোথা থেকে")} value={from} onChange={v => setFrom(v as typeof from)} options={[{ value: "stock", label: tr("Our stock", "আমাদের স্টক") }, { value: "supplier", label: tr("The supplier, straight to the customer", "সাপ্লায়ার, সরাসরি গ্রাহককে") }]} />
            {from === "stock" ? <Button variant="secondary" icon="barcode" disabled={!product} onClick={() => setPicking(true)}>{serialId ? serials.find(s => s.id === serialId)?.serial ?? tr("Picked", "বাছা হয়েছে") : tr("Pick the new IMEI / serial", "নতুন IMEI / সিরিয়াল বাছুন")}</Button>
              : <TextInput label={tr("Its IMEI or serial", "এর IMEI বা সিরিয়াল")} value={serialNo} maxLength={80} onChange={e => setSerialNo(e.target.value)} />}
            <p className="text-[12.5px] text-neutral-600">{tr("The old piece goes to your defective stock. The new one is written on the old invoice with the warranty that is left.", "পুরোনো পিস ত্রুটিপূর্ণ হিসেবে আপনার কাছে থাকবে। নতুনটি আগের চালানে বাকি ওয়ারেন্টিসহ লেখা হবে।")}</p>
          </>}
          <Textarea label={tr("Note (optional)", "নোট (ঐচ্ছিক)")} value={note} onChange={setNote} rows={2} />
        </div>
      </Dialog>
      <SerialPicker product={picking ? product ?? null : null} branchId={j.branchId} taken={[]} onClose={() => setPicking(false)} onPick={ids => { setSerialId(ids[0] ?? null); setPicking(false); }} />
    </>
  );
}

export function TakeAdvance({ job: j, onClose, onSaved }: Props) {
  const { tr } = useLocale(), t = useShopTenant(), toast = useToast();
  const [busy, saving] = useSaving();
  const [amount, setAmount] = useState(0), [pay, setPay] = useState(CASH), drawer = useDrawer(j.branchId, pay.method);
  const save = () => saving(async () => {
    onSaved(await postOnce<JobDetail>(t, `/service/jobs/${j.id}/advance`, { amount, method: pay.method, trxId: pay.ref.trim() || undefined, sessionId: drawer?.id ?? null }));
    void refreshAfter(t, ["customers", "sessions"]);
    toast(tr("Advance saved", "অগ্রিম সংরক্ষিত"));
    onClose();
  });
  return (
    <Dialog open onClose={onClose} size="sm" title={tr("Take an advance", "অগ্রিম নিন")} footer={<><Button variant="ghost" onClick={onClose}>{tr("Cancel", "বাতিল")}</Button><Button loading={busy} disabled={!amount || !payReady(pay)} onClick={() => void save()}>{tr("Save", "সংরক্ষণ")}</Button></>}>
      <div className="space-y-3"><MoneyInput label={tr("Amount", "পরিমাণ")} paisa={amount} onChange={setAmount} /><PayFields value={pay} onChange={setPay} branchId={j.branchId} /></div>
    </Dialog>
  );
}

/** The hand-over: what it costs, what the advance covers, and the payment the way the till takes it. */
export function Deliver({ job: j, onClose, onSaved }: Props) {
  const { tr, money, num } = useLocale(), t = useShopTenant(), toast = useToast(), { tenant, can } = useEntitlement(), allows = useRoleAllows();
  const features = useSaleFeatures(), sessions = useShop(d => d.sessions), customer = useShop(d => d.customers.find(c => c.id === j.customerId)), kick = useCashDrawer();
  const { data: bill, error, reload } = useServerRecord<JobBill>(`/service/jobs/${j.id}/bill`);
  const registers = tenant.registers.filter(r => r.branchId === j.branchId), saved = savedRegister(tenant.id, j.branchId);
  const [register, setRegister] = useState(registers.find(r => r.id === saved)?.id ?? registers[0]?.id ?? "");
  const [paying, setPaying] = useState(false), [busy, setBusy] = useState(false), [ask, setAsk] = useState<{ permission: Permission; why: string } | null>(null);
  // the same id is the same bill, however often the button is pressed
  const saleId = useRef(crypto.randomUUID()), approvals = useRef<Approved[]>([]), last = useRef<SalePayment[]>([]);
  const session = currentSession({ sessions }, register);
  if (!bill) return <Dialog open onClose={onClose} title={tr("Hand over", "হস্তান্তর")}>{error ? <ErrorState message={error} onRetry={reload} /> : <Skeleton className="h-32 w-full" />}</Dialog>;
  const used = Math.min(Math.max(0, bill.credit), bill.total), due = bill.total - used;
  const blocked = bill.total > 0 && !allows("pos.create") ? tr("Your role can't take the money. Ask somebody who sells.", "আপনার রোলে টাকা নেওয়া যায় না। যিনি বিক্রি করেন তাঁকে বলুন।")
    : bill.total > 0 && !register ? tr("This branch has no counter yet. Add one in Settings.", "এই শাখায় কোনো কাউন্টার নেই। সেটিংস থেকে যোগ করুন।")
    : bill.total > 0 && features.requireSession && !session ? tr("Open this register first, under Cash.", "আগে ক্যাশ পাতা থেকে এই রেজিস্টার খুলুন।") : "";

  const send = async (payments: SalePayment[]) => {
    if (busy) return;
    last.current = payments;
    setBusy(true);
    try {
      // the advance is in the khata, so it pays as khata; more on khata goes in the same line
      const khata = used + payments.filter(p => p.method === "khata").reduce((s, p) => s + p.amount, 0);
      const all = [...(khata ? [{ method: "khata", amount: khata } as SalePayment] : []), ...payments.filter(p => p.method !== "khata")];
      const job = await postOnce<JobDetail>(t, `/service/jobs/${j.id}/deliver`, { saleId: saleId.current, registerId: bill.lines.length ? register : null, sessionId: bill.lines.length ? session?.id ?? null : null, total: bill.total, payments: paymentBody(all).map(({ giftCardId: _, ...p }) => p), approvalIds: approvals.current.flatMap(a => a.id ?? []) });
      if (payments.some(p => p.method === "cash" && p.amount > 0)) kick();
      void refreshAfter(t, ["stock", "customers", "sessions", "products"]);
      toast(tr("Handed over", "হস্তান্তর হয়েছে"));
      onSaved(job);
      onClose();
    } catch (e) {
      if (e instanceof ApiError && (e.code === "approval_required" || e.code === "credit_limit")) {
        const permission = (e.details as { permission?: Permission } | undefined)?.permission ?? "sales.discount.above_limit";
        approvals.current = approvals.current.filter(a => a.permission !== permission);
        setPaying(false);
        setAsk({ permission, why: e.message });
      } else {
        toast(errorText(e), "error");
        if (e instanceof ApiError && e.code === "price_changed") { setPaying(false); reload(); }
      }
    } finally { setBusy(false); }
  };
  return (
    <>
      <Dialog open={!paying && !ask} onClose={onClose} title={tr("Hand over {n}", "{n} হস্তান্তর", { n: j.number })}
        footer={<><Button variant="ghost" onClick={onClose}>{tr("Cancel", "বাতিল")}</Button><Button loading={busy} disabled={!!blocked} icon="check" onClick={() => (due > 0 ? setPaying(true) : void send([]))}>{due > 0 ? tr("Take {a}", "{a} নিন", { a: money(due) }) : tr("Hand over", "হস্তান্তর করুন")}</Button></>}>
        <div className="space-y-3">
          {bill.lines.length ? (
            <dl className="space-y-1.5 text-[13.5px]">
              {bill.lines.map((l, i) => <div key={i} className="flex justify-between gap-3"><dt className="min-w-0 text-neutral-700">{l.name}{l.qty !== 1 && ` × ${num(l.qty)}`}</dt><dd className="tabular-nums">{money(Math.round(l.qty * l.unitPrice))}</dd></div>)}
              {bill.discount > 0 && <div className="flex justify-between gap-3"><dt className="text-neutral-700">{tr("Discount", "ছাড়")}</dt><dd className="tabular-nums">-{money(bill.discount)}</dd></div>}
              {bill.vat > 0 && <div className="flex justify-between gap-3 text-neutral-500"><dt>{tr("VAT", "ভ্যাট")}</dt><dd className="tabular-nums">{money(bill.vat)}</dd></div>}
              <div className="flex justify-between gap-3 border-t border-neutral-200 pt-2 text-[16px] font-bold"><dt>{tr("Total", "মোট")}</dt><dd className="tabular-nums">{money(bill.total)}</dd></div>
              {used > 0 && <div className="flex justify-between gap-3"><dt className="text-neutral-700">{tr("Paid from the advance", "অগ্রিম থেকে")}</dt><dd className="tabular-nums">-{money(used)}</dd></div>}
              {used > 0 && <div className="flex justify-between gap-3 font-semibold"><dt>{tr("To pay now", "এখন দিতে হবে")}</dt><dd className="tabular-nums">{money(due)}</dd></div>}
            </dl>
          ) : <p className="text-[13.5px] text-neutral-700">{tr("Nothing is charged for this job. To bill the work, set a service charge first.", "এই কাজে কোনো চার্জ নেই। কাজের টাকা নিতে চাইলে আগে সার্ভিস চার্জ দিন।")}</p>}
          {bill.lines.length > 0 && registers.length > 1 && <Select label={tr("Register", "রেজিস্টার")} value={register} onChange={setRegister} options={registers.map(r => ({ value: r.id, label: r.name }))} />}
          {blocked && <p role="alert" className="rounded-xl bg-amber-50 px-3.5 py-2.5 text-[13px] text-amber-800">{blocked}</p>}
        </div>
      </Dialog>
      <PaymentSheet open={paying} onClose={() => setPaying(false)} total={due} hasCustomer={!!j.customerId} customer={customer ?? null} canSplit={can("pos.split_tender")} splitNote={tr("Split payments need a higher plan", "ভাগ করে পেমেন্টের জন্য উচ্চতর প্ল্যান লাগবে")} busy={busy} credit={can("khata.core")} features={{ creditLimits: features.creditLimits }} onComplete={p => void send(p)} />
      <PinDialog open={!!ask} onClose={() => setAsk(null)} reason={ask?.why ?? ""} permission={ask?.permission ?? "sales.discount.above_limit"} onApprove={(_, a) => { approvals.current = [...approvals.current, a]; setAsk(null); void send(last.current); }} />
    </>
  );
}

// Writing a quotation: who it is for, the lines, discounts, how long it is valid. Sums come from the same engine as a sale.
import { useEffect, useState } from "react";
import type { QuotationView } from "@devengine/contracts/quotations";
import { priceQuote } from "@devengine/core/quotes";
import { resolvePrice } from "../pos/usePosCart";
import { CustomerPicker } from "../pos/Pickers";
import { ApiError } from "../../api/client";
import { mockNow } from "../../data/mock/store";
import type { Discount } from "../../data/shop/posMath";
import { said, saveQuotation, useQuotation } from "../../data/shop/useBooks";
import { useShop, useShopTenant } from "../../data/shop/store";
import type { Permission, Product } from "../../data/shop/types";
import { useEntitlement } from "../../entitlements";
import { useLocale } from "../../i18n";
import { toAsciiDigits } from "../../i18n/format";
import Button from "../../ui/Button";
import { TextInput } from "../../ui/Form";
import Icon from "../../ui/Icon";
import { EmptyState, ErrorState, Skeleton } from "../../ui/States";
import { useToast } from "../../ui/Toast";
import { useCan } from "../access";
import { Card, Page, PinDialog, ProductPicker, QtyInput, Textarea, productName, useMerchantNav, useWritable } from "../kit";
import { BranchSelect, TakaInput } from "../inventory/shared";
import { dhakaToday } from "../money/shared";

type Line = { key: number; productId: string | null; name: string; qty: number; unitPrice: number; discount: Discount; vatRate: number };
const NONE: Discount = { kind: "fixed", value: 0 };
let next = 0;
const inDays = (n: number) => dhakaToday(new Date(mockNow().getTime() + n * 86_400_000));

export default function QuoteEditor({ from, copy }: { from?: string; copy?: boolean }) {
  const { tr } = useLocale();
  const { data, loading, error, reload } = useQuotation(from ?? null), can = useCan(), writable = useWritable();
  const title = from && !copy ? tr("Edit quotation", "কোটেশন সম্পাদনা") : tr("New quotation", "নতুন কোটেশন"), back = { label: tr("Quotations", "কোটেশন"), to: "quotations" };
  if (!writable || !can("quotations.create", { write: true })) return <Page title={title} back={back}><EmptyState icon="lock" title={tr("You can't write quotations", "আপনি কোটেশন লিখতে পারবেন না")} body={tr("Ask the shop owner.", "দোকান মালিককে বলুন।")} /></Page>;
  if (from && !data) return <Page title={title} back={back}>{loading ? <Skeleton className="h-80 w-full" /> : <ErrorState message={error} onRetry={reload} />}</Page>;
  return <Editor title={title} of={data} id={from && !copy ? from : undefined} />;
}

function Editor({ title, of, id }: { title: string; of: QuotationView | null; id?: string }) {
  const { tr, bn, money } = useLocale();
  const { go, activeBranch, branches } = useMerchantNav(), { can } = useEntitlement();
  const t = useShopTenant(), db = useShop(d => d), toast = useToast();
  const [branchId, setBranch] = useState(of?.branchId ?? activeBranch.id), [customerId, setCustomer] = useState(of?.customerId ?? null);
  const [name, setName] = useState(of?.name ?? ""), [phone, setPhone] = useState(of?.phone ?? ""), [address, setAddress] = useState(of?.address ?? "");
  const [until, setUntil] = useState(id ? of!.validUntil : inDays(7)), [terms, setTerms] = useState(of?.terms ?? ""), [note, setNote] = useState(of?.note ?? "");
  const [lines, setLines] = useState<Line[]>(() => of?.lines.map(l => ({ key: ++next, productId: l.productId, name: l.name, qty: l.qty, unitPrice: l.unitPrice, discount: l.discount, vatRate: l.vatRate })) ?? []);
  const [cartDiscount, setCart] = useState<Discount>(of?.cartDiscount ?? NONE);
  const [picking, setPicking] = useState<"product" | "customer" | null>(null), [pin, setPin] = useState<{ permission: Permission; reason: string } | null>(null), [given, setGiven] = useState<string[]>([]);
  const [busy, setBusy] = useState(false), [problem, setProblem] = useState("");
  const product = (pid: string | null) => db.products.find(p => p.id === pid), customer = db.customers.find(c => c.id === customerId) ?? null;
  const listPrice = (p: Product, qty: number) => resolvePrice(db, p, qty, customer, can("catalog.price_lists"), can("customers.groups")).price;
  const decimals = (l: Line) => (l.productId ? db.units.find(u => u.id === product(l.productId)?.unitId)?.decimals ?? 0 : 3);
  const tax = (l: Line) => { const p = product(l.productId); return p ? { vatRate: p.vatRate, sdRate: p.sdRate ?? 0, inclusive: p.priceIncludesVat } : { vatRate: l.vatRate, sdRate: 0, inclusive: true }; };
  const sums = priceQuote(lines.map(l => ({ ...l, ...tax(l) })), cartDiscount, db.settings.rounding ? ((db.settings.roundingStep ?? 1) as 1 | 5) : 0);
  const set = (key: number, patch: Partial<Line>) => setLines(ls => ls.map(l => (l.key === key ? { ...l, ...patch } : l)));
  const add = (p: Product) => setLines(ls => [...ls, { key: ++next, productId: p.id, name: productName(db, p), qty: 1, unitPrice: listPrice(p, 1), discount: NONE, vatRate: p.vatRate }]);
  // an approval is for the prices that were on screen then
  useEffect(() => setGiven([]), [lines, cartDiscount, customerId]);

  const save = async (approvalIds: string[] = given) => {
    if (busy) return;
    setBusy(true); setProblem("");
    try {
      const q = await saveQuotation(t, {
        branchId, customerId, name: name.trim(), phone: phone.trim() || undefined, address: address.trim() || undefined, validUntil: until, terms: terms.trim() || undefined, note: note.trim() || undefined,
        lines: lines.map(({ key: _, ...l }) => ({ ...l, name: l.name.trim() })), cartDiscount, total: sums.total, approvalIds,
      }, id);
      toast(tr("Quotation {n} saved", "কোটেশন {n} সংরক্ষণ হয়েছে", { n: q.number }));
      go(`quotations/${q.id}`);
    } catch (e) {
      if (e instanceof ApiError && e.code === "approval_required") setPin({ permission: (e.details as { permission: Permission }).permission, reason: e.message });
      else setProblem(said(e));
    } finally {
      setBusy(false);
    }
  };
  const ready = name.trim() && until && lines.length > 0 && lines.every(l => l.qty > 0 && (l.productId || l.name.trim()));
  return (
    <Page title={title} back={{ label: tr("Quotations", "কোটেশন"), to: id ? `quotations/${id}` : "quotations" }} actions={<Button icon="check" loading={busy} disabled={!ready} onClick={() => void save()}>{tr("Save", "সংরক্ষণ")}</Button>}>
      <div className="grid gap-4 lg:grid-cols-[1fr_340px] lg:items-start">
        <div className="space-y-4">
          <Card title={tr("What you offer", "যা দিচ্ছেন")} actions={<><Button size="sm" icon="plus" onClick={() => setPicking("product")}>{tr("Product", "পণ্য")}</Button> <Button size="sm" variant="secondary" onClick={() => setLines(ls => [...ls, { key: ++next, productId: null, name: "", qty: 1, unitPrice: 0, discount: NONE, vatRate: 0 }])}>{tr("Own words", "নিজের কথায়")}</Button></>}>
            {!lines.length ? <p className="py-6 text-center text-[13px] text-neutral-500">{tr("Add a product, or a line in your own words.", "পণ্য যোগ করুন, বা নিজের কথায় একটি লাইন লিখুন।")}</p> : (
              <ul className="divide-y divide-neutral-100">
                {lines.map((l, i) => {
                  const p = product(l.productId), list = p ? listPrice(p, l.qty) : null;
                  return (
                    <li key={l.key} className="space-y-2.5 py-3">
                      <div className="flex items-start justify-between gap-2">
                        {l.productId ? <span className="text-[14px] font-semibold text-black">{p ? productName(db, p, bn) : l.name}</span> : <input aria-label={tr("Describe it", "বর্ণনা")} placeholder={tr("Describe it", "বর্ণনা")} value={l.name} maxLength={300} onChange={e => set(l.key, { name: e.target.value })} className="h-10 w-full min-w-0 rounded-xl border border-neutral-200 px-3 text-[14px] outline-none focus:border-black" />}
                        <button type="button" aria-label={tr("Remove", "সরান")} onClick={() => setLines(ls => ls.filter(x => x.key !== l.key))} className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-neutral-500 hover:bg-neutral-100 hover:text-black"><Icon name="trash" size={15} /></button>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <QtyInput value={l.qty} onChange={qty => set(l.key, { qty })} decimals={decimals(l)} min={0} label={tr("Quantity", "পরিমাণ")} />
                        <TakaInput paisa={l.unitPrice} onChange={unitPrice => set(l.key, { unitPrice })} label={tr("Unit price", "একক দাম")} className="w-32" />
                        <DiscountInput value={l.discount} onChange={discount => set(l.key, { discount })} />
                        {!l.productId && <label className="flex items-center gap-1.5 text-[12.5px] text-neutral-600">{tr("VAT %", "ভ্যাট %")}<input inputMode="decimal" value={l.vatRate || ""} placeholder="0" onChange={e => { const n = Number(toAsciiDigits(e.target.value).replace(/[^0-9.]/g, "")); if (n <= 100) set(l.key, { vatRate: n }); }} className="h-10 w-16 rounded-xl border border-neutral-200 px-2 text-right tabular-nums outline-none focus:border-black" /></label>}
                        <b className="ml-auto text-[14px] tabular-nums">{money(sums.lines[i].total)}</b>
                      </div>
                      {list !== null && list !== l.unitPrice && <p className="text-[12px] text-neutral-500">{tr("Today's price is {m}.", "আজকের দাম {m}।", { m: money(list) })} <button type="button" className="font-semibold underline" onClick={() => set(l.key, { unitPrice: list })}>{tr("Use it", "এটাই নিন")}</button></p>}
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>
          <Card title={tr("Terms and note", "শর্ত ও নোট")}>
            <div className="space-y-3">
              <Textarea label={tr("Terms (printed)", "শর্ত (ছাপা হবে)")} value={terms} onChange={setTerms} rows={4} placeholder={tr("Payment, delivery time, warranty", "পেমেন্ট, ডেলিভারির সময়, ওয়ারেন্টি")} />
              <Textarea label={tr("Note (printed)", "নোট (ছাপা হবে)")} value={note} onChange={setNote} rows={2} />
            </div>
          </Card>
        </div>
        <div className="space-y-4">
          <Card title={tr("For", "কার জন্য")} actions={<Button size="sm" variant="secondary" icon="customers" onClick={() => setPicking("customer")}>{customerId ? tr("Change", "বদলান") : tr("Pick a customer", "গ্রাহক বাছুন")}</Button>}>
            <div className="space-y-3">
              {customerId && <p className="flex items-center justify-between gap-2 text-[12.5px] text-neutral-600">{tr("Linked to this customer: the sale must be theirs.", "এই গ্রাহকের সাথে যুক্ত: বিক্রিও তাঁর নামেই হবে।")}<button type="button" onClick={() => setCustomer(null)} className="font-semibold underline">{tr("Unlink", "আলাদা করুন")}</button></p>}
              <TextInput label={tr("Name", "নাম")} value={name} maxLength={160} onChange={e => setName(e.target.value)} />
              <TextInput label={tr("Phone", "ফোন")} value={phone} maxLength={30} inputMode="tel" onChange={e => setPhone(e.target.value)} />
              <Textarea label={tr("Address", "ঠিকানা")} value={address} onChange={setAddress} rows={2} />
            </div>
          </Card>
          <Card title={tr("Offer", "প্রস্তাব")}>
            <div className="space-y-3">
              {!id && branches.length > 1 && <BranchSelect label={tr("Branch", "শাখা")} value={branchId} onChange={setBranch} />}
              <TextInput label={tr("Valid until (that day too)", "মেয়াদ (ওই দিনসহ)")} type="date" min={inDays(0)} value={until} onChange={e => setUntil(e.target.value)} />
              <div className="flex flex-wrap gap-1.5">{[3, 7, 15, 30].map(n => <button key={n} type="button" onClick={() => setUntil(inDays(n))} className={`h-9 rounded-xl border px-3 text-[12.5px] font-semibold ${until === inDays(n) ? "border-black bg-black text-white" : "border-neutral-200 hover:border-black"}`}>{tr("{n} days", "{n} দিন", { n })}</button>)}</div>
              <div className="flex items-center justify-between gap-2 text-[13px]"><span className="font-semibold">{tr("Discount on all of it", "পুরোটায় ছাড়")}</span><DiscountInput value={cartDiscount} onChange={setCart} /></div>
              <div className="space-y-1 border-t border-neutral-200 pt-3 text-[13.5px]">
                <Sum a={tr("Subtotal", "সাবটোটাল")} b={money(sums.subtotal)} />{sums.discountTotal > 0 && <Sum a={tr("Discount", "ছাড়")} b={`−${money(sums.discountTotal)}`} />}{sums.vatTotal > 0 && <Sum a={tr("VAT", "ভ্যাট")} b={money(sums.vatTotal)} />}{sums.rounding !== 0 && <Sum a={tr("Rounding", "রাউন্ডিং")} b={money(sums.rounding)} />}
                <div className="flex justify-between pt-1 text-[18px] font-bold"><span>{tr("Total", "মোট")}</span><span className="tabular-nums">{money(sums.total)}</span></div>
              </div>
              {problem && <p role="alert" className="text-[13px] text-red-600">{problem}</p>}
              <Button block loading={busy} disabled={!ready} onClick={() => void save()}>{tr("Save quotation", "কোটেশন সংরক্ষণ")}</Button>
            </div>
          </Card>
        </div>
      </div>
      <ProductPicker open={picking === "product"} onClose={() => setPicking(null)} branchId={branchId} onPick={add} />
      <CustomerPicker open={picking === "customer"} onClose={() => setPicking(null)} onPick={c => { setCustomer(c.id); setName(c.nameEn); setPhone(c.phone); const a = c.addresses?.[0]; if (a && !address) setAddress([a.line, a.area, a.district].filter(Boolean).join(", ")); setPicking(null); }} />
      {pin && <PinDialog open onClose={() => setPin(null)} permission={pin.permission} reason={pin.reason} onApprove={(_, a) => { const ids = [...given, ...(a.id ? [a.id] : [])]; setGiven(ids); void save(ids); }} />}
    </Page>
  );
}

const Sum = ({ a, b }: { a: string; b: string }) => <div className="flex justify-between text-neutral-600"><span>{a}</span><span className="tabular-nums text-black">{b}</span></div>;

/** Taka or percent off. */
function DiscountInput({ value, onChange }: { value: Discount; onChange: (d: Discount) => void }) {
  const { tr } = useLocale();
  const shown = (d: Discount) => (d.value ? String(d.kind === "pct" ? d.value : d.value / 100) : ""), [text, setText] = useState(shown(value));
  const send = (kind: Discount["kind"], s: string) => { const n = Number(s || 0); if (!Number.isNaN(n)) onChange({ kind, value: kind === "pct" ? Math.min(100, n) : Math.round(n * 100) }); };
  return (
    <span className="inline-flex h-10 items-center rounded-xl border border-neutral-200 bg-white focus-within:border-black">
      <input aria-label={tr("Discount", "ছাড়")} placeholder={tr("Discount", "ছাড়")} inputMode="decimal" value={text} onChange={e => { const v = toAsciiDigits(e.target.value).replace(/[^0-9.]/g, ""); setText(v); send(value.kind, v); }} className="h-full w-20 min-w-0 rounded-l-xl bg-transparent px-2.5 text-right text-[14px] tabular-nums outline-none" />
      <button type="button" aria-label={tr("Taka or percent", "টাকা বা শতাংশ")} onClick={() => send(value.kind === "pct" ? "fixed" : "pct", text)} className="h-full w-9 rounded-r-xl border-l border-neutral-200 text-[14px] font-bold hover:bg-neutral-50">{value.kind === "pct" ? "%" : "৳"}</button>
    </span>
  );
}

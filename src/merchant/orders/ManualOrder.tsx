// New order / edit order (docs/phase-E §3.2): smart paste from a Messenger or WhatsApp message, live COD risk,
// address picker, items, delivery charge from the zone, advance and COD. A pasted message is never saved as-is:
// it only fills the form for the merchant to check.
import { useMemo, useRef, useState } from "react";
import { DIVISIONS, UPAZILAS, divisionOf } from "../../data/bdAddress";
import { ApiError } from "../../api/client";
import type { DraftUpdateInput, DraftView } from "@devengine/contracts/growth";
import { refreshAfter, shopApi } from "../../data/shop/connected";
import { chargeFor, zoneFor } from "../../data/shop/couriers";
import { useOrderActions, type OrderForm } from "../../data/shop/orderActions";
import { priceOrder, type ItemInput } from "../../data/shop/orders";
import { useSaving } from "../../data/shop/shopActions";
import { normalizePhone } from "../../data/shop/smartPaste";
import { useShop, useShopTenant } from "../../data/shop/store";
import type { AdvanceMethod, Order, OrderSource } from "../../data/shop/types";
import { useEntitlement } from "../../entitlements";
import { useLocale } from "../../i18n";
import Button from "../../ui/Button";
import { MoneyInput, Select, TextInput, Toggle } from "../../ui/Form";
import Icon from "../../ui/Icon";
import { useToast } from "../../ui/Toast";
import { Card, Page, PlanNote, ProductPicker, QtyInput, Textarea, useMerchantNav, useProductName } from "../kit";
import { RiskPanel, SOURCES, useOrderRights, useRisk } from "./shared";

const ADV_METHODS: { value: AdvanceMethod; en: string; bn: string }[] = [
  { value: "bkash", en: "bKash", bn: "বিকাশ" }, { value: "nagad", en: "Nagad", bn: "নগদ" }, { value: "rocket", en: "Rocket", bn: "রকেট" }, { value: "card", en: "Card", bn: "কার্ড" }, { value: "cash", en: "Cash", bn: "নগদ টাকা" },
];

/** `draft`: an unfinished order of the website, to fill the form with. */
export default function ManualOrder({ edit: opened, draft }: { edit?: Order; draft?: DraftView }) {
  // as it was opened: when somebody else changes the order meanwhile, saving says so instead of overwriting it
  const [edit] = useState(opened);
  const { tr, bn, money } = useLocale();
  const { limit, planVersion } = useEntitlement();
  const rights = useOrderRights();
  const writable = edit ? rights.edit : rights.create;
  const { go } = useMerchantNav();
  const toast = useToast();
  const tenant = useShopTenant();
  const actions = useOrderActions();
  const [busy, saving] = useSaving();
  const db = useShop(d => d);
  const pname = useProductName();
  const branch = db.settings.orders.branchId ?? db.branchIds[0];
  const [paste, setPaste] = useState("");
  const [leftover, setLeftover] = useState<string[]>([]);
  const [source, setSource] = useState<OrderSource>(edit?.source ?? (draft ? "phone" : "facebook"));
  const [name, setName] = useState(edit?.shipTo.name ?? draft?.name ?? "");
  const [phone, setPhone] = useState(edit?.shipTo.phone ?? draft?.phone ?? "");
  const [district, setDistrict] = useState(edit?.shipTo.district ?? (draft?.district || "Dhaka"));
  const [upazila, setUpazila] = useState(edit?.shipTo.upazila ?? draft?.upazila ?? "");
  const [line, setLine] = useState(edit?.shipTo.line ?? draft?.line ?? "");
  const [items, setItems] = useState<ItemInput[]>(edit?.items.map(l => ({ productId: l.productId, qty: l.qty, unitPrice: l.unitPrice })) ?? draft?.items.filter(l => db.products.some(p => p.id === l.productId && !p.archivedAt)).map(l => ({ productId: l.productId, qty: l.qty, unitPrice: db.products.find(p => p.id === l.productId)!.price })) ?? []);
  const [discount, setDiscount] = useState(edit?.discount ?? 0);
  const [weight, setWeight] = useState(String(edit?.weightKg ?? 1));
  const [autoCharge, setAutoCharge] = useState(!edit);
  const [charge, setCharge] = useState(edit?.deliveryCharge ?? 0);
  const [advance, setAdvance] = useState(edit?.payment.advance ?? 0);
  const [method, setMethod] = useState<AdvanceMethod>(edit?.payment.method ?? "bkash");
  const [trx, setTrx] = useState(edit?.payment.trxId ?? "");
  const [notes, setNotes] = useState(edit?.notes ?? "");
  const [confirmNow, setConfirmNow] = useState(true);
  const [picking, setPicking] = useState(false);
  const key = useRef(crypto.randomUUID());
  const risk = useRisk(phone, edit?.id);
  const advRef = useRef<HTMLDivElement>(null);

  const kg = Math.max(0.1, Number(weight) || 1);
  const priced = useMemo(() => { try { return items.length ? priceOrder(db, items, discount) : null; } catch { return null; } }, [db, items, discount]);
  const subtotal = priced?.subtotal ?? 0;
  const autoQuote = chargeFor(db, { district, upazila }, kg, subtotal);
  const deliveryCharge = autoCharge ? autoQuote.charge : charge;
  const total = (priced?.goods ?? 0) + deliveryCharge;
  const cod = Math.max(0, total - advance);
  const zone = zoneFor(db.zones, { district, upazila });
  const lim = limit("limit.orders_month");
  const overage = planVersion?.overageAllowed ?? false;
  const blockedByLimit = !edit && !lim.unlimited && lim.used >= lim.max && !overage;
  const needsAdvance = db.settings.orders.advanceAbove != null && cod > db.settings.orders.advanceAbove && advance === 0;
  const valid = name.trim() && normalizePhone(phone) && district && line.trim().length >= 3 && items.length > 0 && (advance === 0 || method === "cash" || trx.trim().length >= 4) && advance <= total;

  const fill = () => void saving(async () => {
    const r = await actions.parse(paste);
    if (r.name) setName(r.name);
    if (r.phone) setPhone(r.phone);
    if (r.district) setDistrict(r.district);
    if (r.upazila) setUpazila(r.upazila); else if (r.district) setUpazila("");
    if (r.line) setLine(r.line);
    if (r.items.length) setItems(cur => [...cur, ...r.items.filter(x => !cur.some(c => c.productId === x.productId)).map(x => ({ productId: x.productId, qty: x.qty, unitPrice: db.products.find(p => p.id === x.productId)?.price ?? 0 }))]);
    setLeftover(r.leftover);
    const got = [r.name && tr("name", "নাম"), r.phone && tr("phone", "ফোন"), r.district && tr("district", "জেলা"), r.items.length && tr(`${r.items.length} item(s)`, `${r.items.length}টি পণ্য`)].filter(Boolean);
    toast(got.length ? tr(`Filled in: ${got.join(", ")}. Check before saving.`, `পূরণ হয়েছে: ${got.join(", ")}। সেভের আগে দেখে নিন।`) : tr("Couldn't read that message: fill the form by hand.", "মেসেজটি পড়া যায়নি: হাতে পূরণ করুন।"), got.length ? "success" : "error");
  });

  const save = () => void saving(async () => {
    const form: OrderForm = {
      shipTo: { name: name.trim(), phone: normalizePhone(phone)!, division: divisionOf(district) || "Dhaka", district, upazila, line: line.trim() },
      items, discount, deliveryCharge: autoCharge ? null : charge, weightKg: kg, advance, method: advance ? method : null, trxId: trx.trim(), notes: notes.trim(), total,
    };
    try {
      if (edit) {
        await actions.edit(edit, form);
        toast(tr("Order updated", "অর্ডার আপডেট হয়েছে"), "success");
        go(`orders/${edit.id}`);
        return;
      }
      const o = await actions.create({ ...form, id: key.current, source, confirm: confirmNow, branchId: branch }, { max: lim.max, unlimited: lim.unlimited, overage });
      if (draft) await shopApi(tenant, "PUT", `/unfinished/${draft.id}`, { status: "won", note: draft.note ?? undefined, orderId: o.id } satisfies DraftUpdateInput).catch(() => undefined); // the order is what counts
      toast(tr(`Order ${o.orderNo} saved${o.status === "on_hold" ? " and held (high risk)" : ""}`, `অর্ডার ${o.orderNo} সেভ হয়েছে${o.status === "on_hold" ? " ও হোল্ডে (উচ্চ ঝুঁকি)" : ""}`), "success");
      go(`orders/${o.id}`);
    } catch (e) {
      // the server's prices count: take them over, and let the person look before saving again
      if (e instanceof ApiError && e.code === "price_changed") {
        const lines = (e.details as { lines?: { index: number; price: number }[] } | undefined)?.lines ?? [];
        setItems(cur => cur.map((l, i) => { const now = lines.find(x => x.index === i); return now ? { ...l, unitPrice: now.price } : l; }));
        void refreshAfter(tenant, ["products", "delivery", "settings"]);
      }
      throw e;
    }
  });

  const ups = UPAZILAS[district] ?? [];
  return (
    <Page wide={false} title={edit ? tr(`Edit ${edit.orderNo}`, `${edit.orderNo} এডিট`) : tr("New order", "নতুন অর্ডার")} back={{ label: edit ? edit.orderNo : tr("Online orders", "অনলাইন অর্ডার"), to: edit ? `orders/${edit.id}` : "orders" }}>
      {blockedByLimit && <PlanNote>{tr(`This month's ${lim.max} orders are used. Upgrade to take more.`, `এ মাসের ${lim.max}টি অর্ডার শেষ। আরও নিতে আপগ্রেড করুন।`)}</PlanNote>}
      {!edit && !draft && (
        <Card title={tr("Smart paste", "স্মার্ট পেস্ট")} subtitle={tr("Paste the customer's message: name, phone, address and items fill in", "গ্রাহকের মেসেজ পেস্ট করুন: নাম, ফোন, ঠিকানা ও পণ্য পূরণ হবে")}>
          <Textarea label={tr("Message", "মেসেজ")} rows={4} value={paste} onChange={setPaste} placeholder={tr("e.g. Name: Rakib, 01711-223344, House 5, Road 3, Mirpur, Dhaka. Panjabi M x2", "যেমন: নাম: রাকিব, ০১৭১১২২৩৩৪৪, বাসা ৫, রোড ৩, মিরপুর, ঢাকা। পাঞ্জাবি M ২টা")} />
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <Button variant="secondary" icon="sparkle" loading={busy} disabled={!paste.trim()} onClick={fill}>{tr("Fill in the form", "ফর্ম পূরণ করুন")}</Button>
            {leftover.length > 0 && <span className="text-[12px] text-neutral-500">{tr("Couldn't place:", "মেলানো যায়নি:")} {leftover.join(" · ")}</span>}
          </div>
        </Card>
      )}

      <Card title={tr("Customer and address", "গ্রাহক ও ঠিকানা")}>
        <div className="grid gap-3 sm:grid-cols-2">
          <TextInput label={tr("Name", "নাম")} value={name} onChange={e => setName(e.target.value)} />
          <TextInput label={tr("Mobile", "মোবাইল")} inputMode="tel" value={phone} onChange={e => setPhone(e.target.value)} error={phone && !normalizePhone(phone) ? tr("01XXXXXXXXX", "01XXXXXXXXX") : undefined} />
          <div className="sm:col-span-2"><RiskPanel phone={phone} risk={risk} onAskAdvance={() => { setAdvance(Math.max(advance, deliveryCharge)); advRef.current?.scrollIntoView({ behavior: "smooth", block: "center" }); }} /></div>
          <Select label={tr("District", "জেলা")} value={district} onChange={v => { setDistrict(v); setUpazila(""); }}
            options={Object.entries(DIVISIONS).flatMap(([, ds]) => ds).sort().map(d => ({ value: d, label: d }))} />
          {ups.length ? <Select label={tr("Area / upazila", "এলাকা / উপজেলা")} value={upazila} onChange={setUpazila} options={[{ value: "", label: tr("Pick one", "বাছুন") }, ...ups.map(u => ({ value: u, label: u }))]} />
            : <TextInput label={tr("Area / upazila", "এলাকা / উপজেলা")} value={upazila} onChange={e => setUpazila(e.target.value)} />}
          <div className="sm:col-span-2"><TextInput label={tr("House, road, landmark", "বাসা, রোড, ল্যান্ডমার্ক")} value={line} onChange={e => setLine(e.target.value)} /></div>
          {!edit && <Select label={tr("Order came from", "অর্ডার এসেছে")} value={source} onChange={v => setSource(v as OrderSource)} options={SOURCES.map(x => ({ value: x.value, label: bn ? x.bn : x.en }))} />}
        </div>
      </Card>

      <Card title={tr("Items", "পণ্য")} actions={<Button size="sm" variant="secondary" icon="plus" onClick={() => setPicking(true)}>{tr("Add item", "পণ্য যোগ")}</Button>}>
        {items.length === 0 ? <p className="text-[13px] text-neutral-500">{tr("No items yet.", "এখনো কোনো পণ্য নেই।")}</p> : (
          <ul className="divide-y divide-neutral-100">
            {items.map((l, i) => {
              const p = db.products.find(x => x.id === l.productId);
              return (
                <li key={`${l.productId}-${i}`} className="flex flex-wrap items-center gap-3 py-2.5">
                  <span className="min-w-0 flex-1"><span className="block truncate text-[13.5px] font-semibold text-black">{pname(p)}</span><span className="block text-[12px] text-neutral-500">{money(l.unitPrice)} {tr("each", "প্রতিটি")}{p?.tracking === "serial" ? tr(" · serials picked when packing", " · প্যাকিংয়ে সিরিয়াল বাছবেন") : ""}</span></span>
                  <QtyInput size="sm" value={l.qty} min={1} onChange={q => setItems(items.map((x, k) => (k === i ? { ...x, qty: q } : x)))} />
                  <span className="w-24 text-right text-[13.5px] font-semibold tabular-nums">{money(priced?.lines[i]?.total ?? l.qty * l.unitPrice)}</span>
                  <button aria-label={tr("Remove", "সরান")} className="text-neutral-400 hover:text-black" onClick={() => setItems(items.filter((_, k) => k !== i))}><Icon name="trash" size={16} /></button>
                </li>
              );
            })}
          </ul>
        )}
      </Card>

      <Card title={tr("Delivery and payment", "ডেলিভারি ও পেমেন্ট")}>
        <div className="grid gap-3 sm:grid-cols-2">
          <TextInput label={tr("Parcel weight (kg)", "পার্সেলের ওজন (কেজি)")} inputMode="decimal" value={weight} onChange={e => setWeight(e.target.value)} />
          <MoneyInput label={tr("Order discount", "অর্ডার ছাড়")} paisa={discount} onChange={setDiscount} />
          <div className="sm:col-span-2 space-y-2">
            <Toggle checked={autoCharge} onChange={setAutoCharge} label={tr(`Delivery charge from the zone: ${bn ? zone.nameBn : zone.name}`, `জোন অনুযায়ী ডেলিভারি চার্জ: ${bn ? zone.nameBn : zone.name}`)} description={`${money(autoQuote.charge)} · ${zone.etaText}`} />
            {!autoCharge && <MoneyInput label={tr("Delivery charge", "ডেলিভারি চার্জ")} paisa={charge} onChange={setCharge} />}
          </div>
          <div ref={advRef} className="sm:col-span-2 grid gap-3 sm:grid-cols-3">
            <MoneyInput label={tr("Advance received", "অগ্রিম পেয়েছেন")} paisa={advance} onChange={setAdvance} />
            {advance > 0 && <Select label={tr("Paid by", "মাধ্যম")} value={method} onChange={v => setMethod(v as AdvanceMethod)} options={ADV_METHODS.map(m => ({ value: m.value, label: bn ? m.bn : m.en }))} />}
            {advance > 0 && method !== "cash" && <TextInput label={tr("TrxID", "ট্রানজ্যাকশন আইডি")} value={trx} onChange={e => setTrx(e.target.value)} />}
          </div>
          {needsAdvance && <p className="sm:col-span-2 text-[12.5px] font-semibold text-amber-700">{tr(`COD above ${money(db.settings.orders.advanceAbove!)}: your setting asks for an advance.`, `সিওডি ${money(db.settings.orders.advanceAbove!)}-এর বেশি: আপনার সেটিং অনুযায়ী অগ্রিম নিন।`)}</p>}
          <div className="sm:col-span-2"><Textarea label={tr("Note for packing or the rider", "প্যাকিং বা রাইডারের জন্য নোট")} rows={2} value={notes} onChange={setNotes} /></div>
        </div>
        <dl className="mt-4 space-y-1 border-t border-neutral-100 pt-3 text-[13.5px]">
          <div className="flex justify-between"><dt className="text-neutral-500">{tr("Items", "পণ্য")}</dt><dd className="tabular-nums">{money(subtotal)}</dd></div>
          {(priced?.discount ?? 0) > 0 && <div className="flex justify-between"><dt className="text-neutral-500">{tr("Discount", "ছাড়")}</dt><dd className="tabular-nums">−{money(priced!.discount)}</dd></div>}
          <div className="flex justify-between"><dt className="text-neutral-500">{tr("Delivery", "ডেলিভারি")}</dt><dd className="tabular-nums">{money(deliveryCharge)}</dd></div>
          <div className="flex justify-between font-semibold text-black"><dt>{tr("Total", "মোট")}</dt><dd className="tabular-nums">{money(total)}</dd></div>
          {advance > 0 && <div className="flex justify-between"><dt className="text-neutral-500">{tr("Advance", "অগ্রিম")}</dt><dd className="tabular-nums">−{money(advance)}</dd></div>}
          <div className="flex justify-between text-[16px] font-bold text-black"><dt>{tr("Collect on delivery", "ডেলিভারিতে আদায়")}</dt><dd className="tabular-nums">{money(cod)}</dd></div>
        </dl>
      </Card>

      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-end">
        {!edit && <span className="sm:mr-auto"><Toggle checked={confirmNow} onChange={setConfirmNow} label={tr("Confirm now (reserves stock)", "এখনই কনফার্ম (স্টক সংরক্ষণ)")} /></span>}
        <Button variant="secondary" onClick={() => go(edit ? `orders/${edit.id}` : "orders")}>{tr("Cancel", "বাতিল")}</Button>
        <Button icon="check" loading={busy} disabled={!writable || !valid || blockedByLimit} onClick={save}>{edit ? tr("Save changes", "পরিবর্তন সেভ") : tr("Save order", "অর্ডার সেভ")}</Button>
      </div>
      <ProductPicker open={picking} onClose={() => setPicking(false)} branchId={branch} title={tr("Add item", "পণ্য যোগ")}
        filter={p => p.kind !== "variant_parent" && !p.archivedAt}
        onPick={p => { setItems(cur => { const i = cur.findIndex(x => x.productId === p.id); return i >= 0 ? cur.map((x, k) => (k === i ? { ...x, qty: x.qty + 1 } : x)) : [...cur, { productId: p.id, qty: 1, unitPrice: p.price }]; }); setPicking(false); }} />
    </Page>
  );
}

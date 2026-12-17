"use client";
// An order after it was placed: thanks, the payment that is still open, and where the parcel is. Opened with a secret
// link, which people pass on: it shows no phone number and no street.
import { useCallback, useEffect, useState } from "react";
import type { StoreOrderView } from "@devengine/contracts/storefront";
import { payingKey } from "./checkout";
import { sayError } from "./client";
import Icon from "./Icon";
import { useLocale } from "./locale";
import { H1, Label, Row, Shell, btn, field, telLink } from "./parts";
import { ReviewForms } from "./reviews";
import { keep, useStore } from "./store";

const WAITING_MS = 5_000, LOOK_MS = 60_000;

/** `gateway`: the demo's own payment box, where there is no gateway to send people to. */
export function OrderPage({ initial, gateway }: { initial: StoreOrderView; gateway?: (o: StoreOrderView, reload: () => void) => React.ReactNode }) {
  const { info, client, clearCart, fail } = useStore();
  const { tr, bn, money, num } = useLocale();
  const [o, setO] = useState(initial);
  const [busy, setBusy] = useState(false);
  const open = o.status === "pending_payment" && !!o.payment, token = o.token;
  const load = useCallback(() => client.order(token).then(setO, () => undefined), [client, token]);
  useEffect(() => { // a payment is confirmed by the gateway within seconds; a parcel moves a few times a day
    const look = () => { if (document.visibilityState === "visible") void load(); };
    const t = setInterval(look, open ? WAITING_MS : LOOK_MS);
    document.addEventListener("visibilitychange", look);
    return () => { clearInterval(t); document.removeEventListener("visibilitychange", look); };
  }, [load, open]);
  useEffect(() => {
    const k = payingKey(info.slug);
    if (o.status === "pending_payment" || keep.read(k, "") !== o.token) return;
    keep.write(k, null);
    if (o.status !== "cancelled") clearCart();
  }, [o.status, o.token]); // eslint-disable-line react-hooks/exhaustive-deps
  const pay = async () => {
    setBusy(true);
    try { const to = await client.pay(token); if (to) { window.location.assign(to.url); return; } } catch (e) { fail(e); void load(); }
    setBusy(false);
  };
  const now = o.steps.filter(s => s.done).at(-1) ?? o.steps[0];
  const isNew = o.status === "new" || o.status === "on_hold";
  const left = o.payment ? Math.max(0, Math.ceil((Date.parse(o.payment.until) - Date.now()) / 60_000)) : 0;
  return (
    <Shell narrow>
      {open && o.payment ? (
        <div className="rounded-[var(--sf-radius)] bg-white p-6 text-black">
          <H1>{tr("Complete your payment", "পেমেন্ট সম্পন্ন করুন")}</H1>
          <p className="mt-2 text-[0.9em] text-neutral-600">{tr(`Order ${o.orderNo} is held for you until the payment goes through.`, `পেমেন্ট হওয়া পর্যন্ত অর্ডার ${o.orderNo} রাখা আছে।`)} <span suppressHydrationWarning>{left > 0 && tr(`${left} minutes left.`, `আর ${num(left)} মিনিট।`)}</span></p>
          {o.payment.lastFailed && <p role="alert" className="mt-3 text-[0.9em] font-semibold text-[var(--sf-accent-ink)]">{tr("The last payment didn't go through. No money was taken.", "শেষ পেমেন্টটি হয়নি। কোনো টাকা কাটা হয়নি।")}</p>}
          {gateway ? gateway(o, () => void load()) : <button className={`${btn} mt-5 w-full`} disabled={busy} onClick={() => void pay()}>{busy ? tr("Opening…", "খোলা হচ্ছে…") : tr(`Pay ${money(o.payment.amount)}`, `${money(o.payment.amount)} পেমেন্ট করুন`)}</button>}
        </div>
      ) : (
        <div className="rounded-[var(--sf-radius)] bg-white p-6 text-center text-black">
          <span className={`mx-auto mb-3 grid h-14 w-14 place-items-center rounded-full ${o.status === "cancelled" ? "bg-neutral-100 text-neutral-600" : "bg-emerald-50 text-emerald-700"}`}><Icon name={o.status === "cancelled" ? "x" : isNew ? "checkCircle" : "truck"} size={28} /></span>
          <H1>{o.status === "cancelled" ? tr("Order cancelled", "অর্ডার বাতিল") : isNew ? tr("Thank you! Your order is placed.", "ধন্যবাদ! অর্ডার হয়েছে।") : bn ? now.bn : now.en}</H1>
          <p className="mt-2 text-neutral-600">{tr("Order number", "অর্ডার নম্বর")} <b>{o.orderNo}</b> · {money(o.total)}</p>
          {o.wallet && o.status !== "cancelled" && <p className={`mt-2 text-[0.9em] ${o.wallet.state === "refused" ? "font-semibold text-[var(--sf-accent-ink)]" : "text-neutral-600"}`} role="status">{o.wallet.state === "waiting" ? tr(`The shop is checking your payment (TrxID ${o.wallet.trxId}).`, `দোকান আপনার পেমেন্ট দেখছে (TrxID ${o.wallet.trxId})।`) : o.wallet.state === "confirmed" ? tr("The shop got your payment.", "দোকান আপনার পেমেন্ট পেয়েছে।") : tr(`The shop couldn't find the payment with TrxID ${o.wallet.trxId}. Please call them.`, `TrxID ${o.wallet.trxId} দিয়ে দোকান পেমেন্ট খুঁজে পায়নি। দোকানে ফোন করুন।`)}</p>}
          {isNew && <p className="mt-1 text-[0.85em] text-neutral-600">{tr("We'll call or SMS you to confirm.", "কনফার্ম করতে আমরা কল বা এসএমএস করব।")}</p>}
          {info.settings.phone && <p className="mt-3 text-[0.9em]"><a className="inline-flex items-center gap-1.5 font-semibold underline" href={telLink(info.settings.phone)}><Icon name="phone" size={14} />{tr("Call the shop", "দোকানে ফোন করুন")}</a></p>}
        </div>
      )}
      <OrderDetail o={o} />
      {client.review && !!o.reviews?.length && <ReviewForms o={o} reload={load} />}
    </Shell>
  );
}

export function OrderDetail({ o }: { o: StoreOrderView }) {
  const { tr, bn, money, date, num } = useLocale();
  const box = "rounded-[var(--sf-radius)] bg-white p-5 text-black";
  return (
    <div className="mt-6 grid gap-6 sm:grid-cols-2">
      <div className={box}>
        <h2 className="mb-3 font-bold">{tr("Status", "অবস্থা")}</h2>
        <ol className="space-y-3">{o.steps.map(s => <li key={s.key} className="flex gap-3"><span aria-hidden className={`mt-1 h-3 w-3 shrink-0 rounded-full ${s.done ? "bg-[var(--sf-primary)]" : "border-2 border-black/15"}`} /><span><span className={`block text-[0.9em] ${s.done ? "font-semibold" : "text-neutral-600"}`}>{bn ? s.bn : s.en}</span>{s.at && <span className="block text-[0.75em] text-neutral-600">{date(s.at, true)}</span>}</span></li>)}</ol>
        {o.courier?.trackingCode && <p className="mt-4 border-t border-black/5 pt-3 text-[0.85em] text-neutral-600">{o.courier.name || tr("Parcel", "পার্সেল")}: {o.courier.url ? <a href={o.courier.url} target="_blank" rel="noreferrer" className="font-mono font-semibold text-black underline">{o.courier.trackingCode}</a> : <span className="font-mono font-semibold text-black">{o.courier.trackingCode}</span>}</p>}
      </div>
      <div className={`${box} text-[0.9em]`}>
        <h2 className="mb-3 font-bold">{tr("Items", "পণ্য")}</h2>
        <ul className="space-y-1.5">{o.items.map((l, i) => <li key={i} className="flex justify-between gap-3"><span className="min-w-0">{l.name} × {num(l.qty)}</span><span>{money(l.total)}</span></li>)}</ul>
        <div className="mt-3 space-y-1 border-t border-black/5 pt-3">
          {o.discount > 0 && <Row k={tr("Discount", "ছাড়")} v={`−${money(o.discount)}`} />}
          <Row k={tr("Delivery", "ডেলিভারি")} v={money(o.deliveryCharge)} />
          <div className="flex justify-between font-bold"><span>{tr("Total", "মোট")}</span><span>{money(o.total)}</span></div>
          {o.paid > 0 && <Row k={tr("Paid", "পরিশোধিত")} v={money(o.paid)} />}
          {o.cod > 0 && o.status !== "cancelled" && <Row k={o.status === "delivered" ? tr("Paid on delivery", "ডেলিভারিতে দেওয়া") : tr("Cash on delivery", "ক্যাশ অন ডেলিভারি")} v={money(o.cod)} />}
        </div>
        <p className="mt-3 text-neutral-600">{[o.firstName, o.area].filter(Boolean).join(" · ")}</p>
      </div>
    </div>
  );
}

export function TrackPage({ orderNo = "" }: { orderNo?: string }) {
  const { client } = useStore();
  const { tr, bn } = useLocale();
  const [phone, setPhone] = useState("");
  const [no, setNo] = useState(orderNo);
  const [res, setRes] = useState<{ order?: StoreOrderView; error?: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const find = async () => {
    setBusy(true);
    setRes(await client.track({ phone, orderNo: no.trim() }).then(order => ({ order }), (e: unknown) => ({ error: (e as { code?: string }).code === "not_found" ? tr("We couldn't find an order with that number and phone.", "এই নম্বর ও ফোনে কোনো অর্ডার পাওয়া যায়নি।") : sayError(e, bn) })));
    setBusy(false);
  };
  return (
    <Shell narrow>
      <H1>{tr("Track your order", "অর্ডার ট্র্যাক করুন")}</H1>
      <form className="mt-5 grid gap-3 rounded-[var(--sf-radius)] bg-white p-5 text-black sm:grid-cols-[1fr_1fr_auto] sm:items-end" onSubmit={e => { e.preventDefault(); if (phone.trim() && no.trim()) void find(); }}>
        <label className="block"><Label>{tr("Order number", "অর্ডার নম্বর")}</Label><input className={field} maxLength={40} value={no} onChange={e => setNo(e.target.value)} placeholder="ORD-…" /></label>
        <label className="block"><Label>{tr("Mobile number", "মোবাইল নম্বর")}</Label><input className={field} maxLength={40} type="tel" inputMode="tel" autoComplete="tel-national" value={phone} onChange={e => setPhone(e.target.value)} placeholder="01XXXXXXXXX" /></label>
        <button className={btn} disabled={busy || !phone.trim() || !no.trim()}>{tr("Track", "ট্র্যাক")}</button>
      </form>
      {res?.error && <p role="alert" className="mt-4 rounded-[var(--sf-radius)] bg-white p-4 text-center text-[0.9em] text-neutral-600">{res.error}</p>}
      {res?.order && <OrderDetail o={res.order} />}
    </Shell>
  );
}

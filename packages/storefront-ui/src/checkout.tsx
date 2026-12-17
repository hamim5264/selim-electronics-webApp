"use client";
// Checkout: who, where, how to pay. The shop's server works out every amount; this page only shows them and says which
// one the customer agreed to.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { StoreQuote } from "@devengine/contracts/storefront";
import { UPAZILAS } from "@devengine/core/address";
import { normalTrx, type WalletMethod } from "@devengine/core/growth";
import { normalizePhone } from "@devengine/core/smartPaste";
import { isWallet, ruleMet, type PayChoice } from "@devengine/core/storefront";
import { useCartGate } from "./cart";
import { StoreError, sayError } from "./client";
import { CodeEntry, useCaptcha, useCode } from "./code";
import Icon from "./Icon";
import { useLocale } from "./locale";
import { EmptyBox, H1, Label, Row, Shell, btn, btn2, field, waLink } from "./parts";
import { DistrictOptions } from "./product";
import { keep, newId, useStore, type CartView } from "./store";
import { WalletPay, draftVisitor, type WalletTyped } from "./wallet";

/** The order made from this cart: its page empties the cart, for a payment once the money is in. */
export const payingKey = (slug: string) => `devengine_paying_${slug}`;

export function CheckoutPage() {
  const gate = useCartGate(), closed = useClosed();
  const { lines, recheck } = useStore();
  if (gate) return gate;
  if (closed) return <Shell narrow>{closed}</Shell>;
  return <Shell><OrderForm lines={lines!} recheck={recheck} /></Shell>;
}
/** What to show while the shop takes no orders; null = it does. */
export function useClosed(): React.ReactNode {
  const { info } = useStore();
  const { tr } = useLocale();
  const s = info.settings;
  if (!info.paused && !s.closed.on) return null;
  return <EmptyBox icon="pause" title={tr("Ordering is paused", "অর্ডার নেওয়া বন্ধ আছে")} text={(s.closed.on && s.closed.message) || tr("We can't take online orders right now. Message us and we'll help.", "এই মুহূর্তে অনলাইন অর্ডার নেওয়া যাচ্ছে না। আমাদের লিখুন।")} action={s.whatsapp ? <a className={btn} href={waLink(s.whatsapp)} target="_blank" rel="noreferrer">WhatsApp</a> : undefined} />;
}

/** `page`: the order form on a sales page, for one product. It has nothing to do with the visitor's cart. */
export function OrderForm({ lines, recheck, page, button }: { lines: CartView[]; recheck: () => void; page?: string; button?: string }) {
  /** the cart knows the Bangla name; an English one is what the invoice says */
  const title = (l: { productId: string; name: string }) => { const p = bn ? lines.find(x => x.item.productId === l.productId)?.product : null; return p?.nameBn ? [p.nameBn, ...Object.values(p.attributes ?? {})].join(" / ") : l.name; };
  const { info, client, go, account, notify, fail, event } = useStore();
  const { tr, bn, money, num } = useLocale();
  const c = info.settings.checkout, growth = info.growth, wallets = growth?.wallets ?? [], full = !!growth?.walletFull && wallets.length > 0, part = !!growth?.walletDelivery && wallets.length > 0 && c.cod;
  const [id, setId] = useState(newId); // the same order however often the button is pressed
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [district, setDistrict] = useState("");
  const [upazila, setUpazila] = useState("");
  const [line, setLine] = useState("");
  const [note, setNote] = useState("");
  const [coupon, setCoupon] = useState("");
  const [applied, setApplied] = useState("");
  const [pay, setPay] = useState<PayChoice>(c.cod ? "cod" : c.online || !full ? "online" : "wallet");
  const [sent, setSent] = useState<WalletTyped>({ method: (wallets[0]?.method ?? "bkash") as WalletMethod, trxId: "", sender: "" });
  const [proof, setProof] = useState<{ phone: string; ticket: string } | null>(null);
  const [quote, setQuote] = useState<{ for: string; q: StoreQuote } | null>(null);
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState(false);
  const [again, setAgain] = useState(0);
  const code = useCode("checkout"), captcha = useCaptcha(), filled = useRef(false), begun = useRef(false), ordered = useRef(false);

  const fill = (a: { name: string; phone: string; district: string; upazila: string; line: string }) => { setName(a.name); setPhone(a.phone); setDistrict(a.district); setUpazila(a.upazila); setLine(a.line); };
  useEffect(() => { // the last address of a signed-in customer, unless they started typing
    if (!account || filled.current || name || phone || line) return;
    filled.current = true;
    if (account.addresses[0]) fill(account.addresses[0]); else { setPhone(account.phone); if (account.name) setName(bn && account.nameBn ? account.nameBn : account.name); }
  }, [account]); // eslint-disable-line react-hooks/exhaustive-deps
  const begin = useCallback(() => {
    if (begun.current) return;
    begun.current = true;
    event({ name: "begin_checkout", value: lines.reduce((t, l) => t + l.unitPrice * l.qty, 0), ...(lines.length === 1 ? { id: lines[0].item.productId, title: lines[0].product?.nameEn } : {}) });
  }, [event, lines]);
  useEffect(() => { if (!page) begin(); }, []); // eslint-disable-line react-hooks/exhaustive-deps -- on a sales page it begins with the first word typed

  const items = useMemo(() => lines.filter(l => l.qty > 0).map(l => ({ productId: l.item.productId, qty: l.qty, price: l.unitPrice })), [lines]);
  const p = normalizePhone(phone) ?? "";
  const ask = JSON.stringify([items, district, upazila, applied, pay, p, again]);
  useEffect(() => {
    if (!items.length) return;
    let live = true;
    const t = setTimeout(() => client.quote({ items, district, upazila, coupon: applied, pay, phone: p }).then(q => { if (live) { setQuote({ for: ask, q }); setProblem(""); } }, (e: unknown) => { if (live) setProblem(sayError(e, bn)); }), quote ? 250 : 0);
    return () => { live = false; clearTimeout(t); };
  }, [ask, client]); // eslint-disable-line react-hooks/exhaustive-deps

  const q = quote?.q ?? null, fresh = quote?.for === ask, ticket = proof && proof.phone === p ? proof.ticket : undefined;
  // Kept from the moment the number is right, so the shop can help somebody who leaves. The order takes it away again.
  const draft = JSON.stringify([p, name, district, upazila, line, items]);
  useEffect(() => {
    if (!client.draft || !growth?.drafts || !p || !items.length) return;
    const t = setTimeout(() => { if (!ordered.current) client.draft!({ visitor: draftVisitor.of(info.slug, page), phone: p, name: name.trim(), district, upazila: upazila.trim(), line: line.trim(), items: items.map(({ productId, qty }) => ({ productId, qty })) }).catch(() => undefined); }, 1500);
    return () => clearTimeout(t);
  }, [draft, client]); // eslint-disable-line react-hooks/exhaustive-deps

  const verified = !!ticket || !!q?.verified, met = !!q && (q.met || ruleMet(q.rule, verified, pay));
  const upazilas = district ? UPAZILAS[district] ?? [] : [];
  const valid = name.trim().length >= 2 && !!p && !!district && !!upazila.trim() && line.trim().length >= 5;
  const byWallet = isWallet(pay) && !(quote?.for === ask && !!district && quote.q.payNow === 0), typed = !byWallet || (!!normalTrx(sent.trxId) && /^\d{3,11}$/.test(sent.sender));
  const gone = lines.some(l => l.issue === "unavailable");

  const place = async () => {
    if (!q || !fresh || !valid || !met || !typed) return;
    setBusy(true); ordered.current = true;
    try {
      const done = await client.checkout({ id, items, shipTo: { name: name.trim(), phone: p, district, upazila: upazila.trim(), line: line.trim() }, note: note.trim() || undefined, coupon: applied, pay, ticket, total: q.total, captcha: await captcha.token(), wallet: byWallet ? { method: sent.method, trxId: normalTrx(sent.trxId)!, sender: sent.sender } : undefined, visitor: draftVisitor.known(info.slug, page) });
      draftVisitor.done(info.slug, page);
      event({ name: "purchase", order: done.orderNo, value: q.total });
      if (!page) keep.write(payingKey(info.slug), done.token);
      const to = done.status !== "pending_payment" ? null : await client.pay(done.token).catch((e: unknown) => { fail(e); return null; }); // its page offers to try again
      if (to) window.location.assign(to.url); else go(`order/${done.token}`);
    } catch (e) {
      ordered.current = false;
      fail(e);
      if (!(e instanceof StoreError)) return;
      if (e.code === "price_changed" || e.code === "out_of_stock") { recheck(); setAgain(n => n + 1); }
      if (e.code === "approval_required") { setProof(null); setAgain(n => n + 1); }
      if (e.code === "already_exists") setId(newId());
      if (e.reason === "sign_in") go("account");
    } finally { setBusy(false); }
  };

  const box = "space-y-3 rounded-[var(--sf-radius)] bg-white p-5 text-black";
  return (
    <div onInput={begin}>
      <span data-checkout hidden />
      {!page && <H1>{tr("Checkout", "চেকআউট")}</H1>}
      <div className="mt-6 grid gap-6 lg:grid-cols-[1fr_380px]">
        <div className="min-w-0 space-y-6">
          <section className={box}>
            <h2 className="font-bold">{tr("Your details", "আপনার তথ্য")}</h2>
            <label className="block"><Label>{tr("Mobile number", "মোবাইল নম্বর")}</Label><input className={field} type="tel" inputMode="tel" autoComplete="tel-national" value={phone} onChange={e => setPhone(e.target.value)} placeholder="01XXXXXXXXX" aria-invalid={phone.length >= 11 && !p} /></label>
            {phone.replace(/\D/g, "").length >= 11 && !p && <p className="text-[0.8em] font-semibold text-[var(--sf-accent-ink)]">{tr("Enter a Bangladeshi mobile number", "বাংলাদেশের মোবাইল নম্বর দিন")}</p>}
            <label className="block"><Label>{tr("Full name", "পুরো নাম")}</Label><input className={field} autoComplete="name" maxLength={160} value={name} onChange={e => setName(e.target.value)} /></label>
            {client.draft && !!growth?.drafts && <p className="text-[0.78em] text-neutral-600">{tr(`We keep what you type here for up to ${growth.drafts} days, so we can help you finish the order.`, `অর্ডার শেষ করতে সাহায্য করার জন্য এখানে লেখা তথ্য সর্বোচ্চ ${num(growth.drafts)} দিন রাখা হয়।`)}</p>}
          </section>
          <section className={box}>
            <h2 className="font-bold">{tr("Delivery address", "ডেলিভারি ঠিকানা")}</h2>
            {account && account.addresses.length > 1 && (
              <select className={field} aria-label={tr("Saved addresses", "সেভ করা ঠিকানা")} onChange={e => { const a = account.addresses.find(x => x.id === e.target.value); if (a) fill(a); }}>
                {account.addresses.map(a => <option key={a.id} value={a.id}>{a.line}, {a.upazila}, {a.district}</option>)}
              </select>
            )}
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block"><Label>{tr("District", "জেলা")}</Label>
                <select className={field} value={district} onChange={e => { setDistrict(e.target.value); setUpazila(""); }}><option value="">{tr("Choose", "বাছুন")}</option><DistrictOptions /></select>
              </label>
              <label className="block"><Label>{tr("Upazila / area", "উপজেলা / এলাকা")}</Label>
                {upazilas.length ? (
                  <select className={field} value={upazila} onChange={e => setUpazila(e.target.value)} disabled={!district}>
                    <option value="">{tr("Choose", "বাছুন")}</option>{(upazila && !upazilas.includes(upazila) ? [upazila, ...upazilas] : upazilas).map(u => <option key={u} value={u}>{u}</option>)}
                  </select>
                ) : <input className={field} maxLength={80} value={upazila} onChange={e => setUpazila(e.target.value)} disabled={!district} />}
              </label>
            </div>
            <label className="block"><Label>{tr("House, road, area", "বাসা, রোড, এলাকা")}</Label><input className={field} autoComplete="street-address" maxLength={500} value={line} onChange={e => setLine(e.target.value)} /></label>
            {q?.zone && district && <p className="text-[0.82em] text-neutral-600"><Icon name="truck" size={14} className="mr-1 inline" />{bn ? q.zone.nameBn : q.zone.name}: {money(q.deliveryCharge)}{q.zone.eta ? ` · ${q.zone.eta}` : ""}</p>}
            <label className="block"><Label>{tr("Note for the shop (optional)", "দোকানের জন্য নোট (ঐচ্ছিক)")}</Label><input className={field} maxLength={500} value={note} onChange={e => setNote(e.target.value)} /></label>
          </section>
          <section className={box}>
            <h2 className="font-bold">{tr("Payment", "পেমেন্ট")}</h2>
            <div role="radiogroup" aria-label={tr("How to pay", "কীভাবে দেবেন")} className="space-y-3">
              {c.cod && <PayOption on={pay === "cod"} onPick={() => setPay("cod")} title={tr("Cash on delivery", "ক্যাশ অন ডেলিভারি")} sub={tr("Pay the rider when it arrives", "পণ্য হাতে পেয়ে টাকা দিন")} />}
              {c.cod && info.canPay && <PayOption on={pay === "cod_advance"} onPick={() => setPay("cod_advance")} title={tr("Pay delivery now, rest on delivery", "এখন ডেলিভারি চার্জ, বাকি পরে")} sub={q?.zone ? tr(`${money(q.deliveryCharge)} now by bKash, Nagad or card`, `এখন বিকাশ, নগদ বা কার্ডে ${money(q.deliveryCharge)}`) : tr("By bKash, Nagad or card", "বিকাশ, নগদ বা কার্ডে")} />}
              {c.online && <PayOption on={pay === "online"} onPick={() => setPay("online")} title={tr("Pay online now", "এখনই অনলাইনে পেমেন্ট")} sub={tr("bKash · Nagad · Card", "বিকাশ · নগদ · কার্ড")} />}
              {part && <PayOption on={pay === "wallet_advance"} onPick={() => setPay("wallet_advance")} title={tr("Send the delivery charge now, rest on delivery", "এখন ডেলিভারি চার্জ পাঠান, বাকি পরে")} sub={tr("To the shop's own number", "দোকানের নিজের নম্বরে")} />}
              {full && <PayOption on={pay === "wallet"} onPick={() => setPay("wallet")} title={tr("Send the money to our number", "আমাদের নম্বরে টাকা পাঠান")} sub={tr("Then type the TrxID here", "তারপর এখানে TrxID লিখুন")} />}
            </div>
            {byWallet && <WalletPay wallets={wallets} amount={q && fresh && district ? q.payNow : null} value={sent} onChange={setSent} />}
            {q && p && !met && (
              <div className="rounded-[var(--sf-radius)] bg-[color-mix(in_srgb,var(--sf-accent)_12%,white)] p-3 text-[0.85em]">
                {q.rule.reason === "risk" ? (info.canPay || part ? tr("To confirm this order, verify your phone number or pay the delivery charge in advance.", "অর্ডারটি নিশ্চিত করতে ফোন যাচাই করুন বা ডেলিভারি চার্জ আগে দিন।") : tr("To confirm this order, verify your phone number.", "অর্ডারটি নিশ্চিত করতে ফোন যাচাই করুন।"))
                  : q.rule.advance ? tr("This shop asks for the delivery charge in advance.", "এই দোকান ডেলিভারি চার্জ আগে নেয়।") : tr("Verify your phone number to place the order.", "অর্ডার করতে ফোন নম্বর যাচাই করুন।")}
              </div>
            )}
            {q?.rule.otp && !met && p && (code.sentTo === p
              ? <CodeEntry code={code} action={tr("Verify", "যাচাই")} onDone={r => { if (r.ticket) setProof({ phone: p, ticket: r.ticket }); notify(tr("Phone verified", "ফোন যাচাই হয়েছে")); }} />
              : <button className={btn2} disabled={code.busy} onClick={() => void code.send(p)}>{tr("Send code", "কোড পাঠান")}</button>)}
            {code.widget}
            {verified && <p className="flex items-center gap-1.5 text-[0.85em] font-semibold text-emerald-700"><Icon name="checkCircle" size={15} />{tr("Phone verified", "ফোন যাচাই হয়েছে")}</p>}
          </section>
        </div>
        <aside className={`h-fit ${box} lg:sticky lg:top-20`}>
          <h2 className="font-bold">{tr("Order summary", "অর্ডার সারাংশ")}</h2>
          {!q && !problem && <p role="status" className="text-[0.88em] text-neutral-600">{tr("Working out the total…", "মোট হিসাব হচ্ছে…")}</p>}
          {problem && <div role="alert" className="text-[0.85em]"><p>{problem}</p><button className="mt-1 font-semibold underline" onClick={() => { setProblem(""); setAgain(n => n + 1); }}>{tr("Try again", "আবার চেষ্টা")}</button></div>}
          {q && <ul className="space-y-2 text-[0.88em]">{q.lines.map(l => <li key={l.productId} className="flex justify-between gap-3"><span className="min-w-0 truncate">{title(l)} × {l.qty}</span><span>{money(l.total)}</span></li>)}</ul>}
          <form className="flex gap-2" onSubmit={e => { e.preventDefault(); setApplied(coupon.trim()); }}>
            <input className={field} maxLength={40} aria-label={tr("Coupon code", "কুপন কোড")} value={coupon} onChange={e => { setCoupon(e.target.value.toUpperCase()); if (!e.target.value.trim()) setApplied(""); }} placeholder={tr("Coupon code", "কুপন কোড")} />
            <button className={btn2} disabled={!coupon.trim()}>{tr("Apply", "প্রয়োগ")}</button>
          </form>
          {q?.coupon && !q.coupon.ok && applied && <p className="text-[0.8em] font-semibold text-[var(--sf-accent-ink)]">{(!bn && q.coupon.reason) || tr("That coupon can't be used on this order.", "এই অর্ডারে কুপনটি চলবে না।")} <button className="underline" onClick={() => { setCoupon(""); setApplied(""); }}>{tr("Remove", "সরান")}</button></p>}
          {q && (
            <div className={`space-y-1.5 border-t border-black/5 pt-3 text-[0.9em] ${fresh ? "" : "opacity-60"}`} aria-busy={!fresh}>
              <Row k={tr("Subtotal", "সাবটোটাল")} v={money(q.subtotal)} />
              {q.promos.map(x => <Row key={x.id} k={x.name} v={`−${money(x.amount)}`} />)}
              {q.discount > 0 && !q.promos.length && <Row k={tr("Discount", "ছাড়")} v={`−${money(q.discount)}`} />}
              {q.vat > 0 && <Row k={tr("VAT (included)", "ভ্যাট (অন্তর্ভুক্ত)")} v={money(q.vat)} />}
              <Row k={tr("Delivery", "ডেলিভারি")} v={district ? money(q.deliveryCharge) : "—"} />
              <div className="flex justify-between border-t border-black/5 pt-2 text-[1.05em] font-bold"><span>{tr("Total", "মোট")}</span><span>{money(q.total)}</span></div>
              {q.payNow > 0 && <><Row k={tr("Pay now", "এখন দিন")} v={money(q.payNow)} /><Row k={tr("On delivery", "ডেলিভারিতে")} v={money(q.cod)} /></>}
            </div>
          )}
          {!!q?.underMin && <p className="text-[0.82em] font-semibold text-[var(--sf-accent-ink)]">{tr(`The minimum order is ${money(q.underMin)}`, `সর্বনিম্ন অর্ডার ${money(q.underMin)}`)}</p>}
          {captcha.widget}
          <button className={`${btn} w-full`} disabled={!q || !fresh || !valid || busy || gone || !!q.underMin || !met || !typed || (!!applied && !q.coupon?.ok)} onClick={() => void place()}>{busy ? tr("One moment…", "একটু অপেক্ষা…") : q && q.payNow > 0 && !byWallet ? tr(`Pay ${money(q.payNow)}`, `${money(q.payNow)} পেমেন্ট করুন`) : button || tr("Place order", "অর্ডার করুন")}</button>
          {gone ? <p className="text-center text-[0.78em] text-neutral-600">{tr("Something in your cart is no longer available. Remove it first.", "কার্টের কোনো পণ্য আর নেই। আগে সেটি সরান।")} <button className="underline" onClick={() => go("cart")}>{tr("Open cart", "কার্ট খুলুন")}</button></p>
            : !valid ? <p className="text-center text-[0.78em] text-neutral-600">{tr("Fill in your name, phone and full address.", "নাম, ফোন ও পুরো ঠিকানা দিন।")}</p>
            : q && !met ? <p className="text-center text-[0.78em] text-neutral-600">{tr("One more step: see Payment.", "আরেকটি ধাপ বাকি: পেমেন্ট দেখুন।")}</p>
            : !typed ? <p className="text-center text-[0.78em] text-neutral-600">{tr("Send the money, then type the TrxID and the last digits of your number.", "টাকা পাঠিয়ে TrxID ও আপনার নম্বরের শেষ ডিজিট লিখুন।")}</p> : null}
          {growth?.server && <p className="text-center text-[0.75em] text-neutral-600">{tr("To measure our ads, your phone number and name go to the ad network in a coded form it can only compare.", "বিজ্ঞাপনের ফল মাপতে আপনার ফোন ও নাম কোড আকারে বিজ্ঞাপন নেটওয়ার্কে যায়, তারা শুধু মিলিয়ে দেখতে পারে।")}</p>}
        </aside>
      </div>
    </div>
  );
}

function PayOption({ on, onPick, title, sub }: { on: boolean; onPick: () => void; title: string; sub: string }) {
  return (
    <button type="button" role="radio" aria-checked={on} onClick={onPick} className={`flex w-full items-center gap-3 rounded-[var(--sf-radius)] border p-3 text-left ${on ? "border-[var(--sf-primary)] ring-1 ring-[var(--sf-primary)]" : "border-black/10"}`}>
      <span className={`grid h-5 w-5 shrink-0 place-items-center rounded-full border-2 ${on ? "border-[var(--sf-primary)]" : "border-black/20"}`}>{on && <span className="h-2.5 w-2.5 rounded-full bg-[var(--sf-primary)]" />}</span>
      <span><span className="block text-[0.92em] font-semibold">{title}</span><span className="block text-[0.8em] text-neutral-600">{sub}</span></span>
    </button>
  );
}

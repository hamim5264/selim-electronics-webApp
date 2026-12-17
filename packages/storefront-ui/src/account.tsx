"use client";
// A customer's own corner of the shop: orders, addresses, saved items. Signing in is a code by SMS.
import { useRef, useState } from "react";
import type { StoreAccount } from "@devengine/contracts/storefront";
import { CodeEntry, useCode } from "./code";
import Icon from "./Icon";
import { useLocale } from "./locale";
import { A, EmptyBox, H1, Label, NotFound, ProductCard, Shell, Spinner, btn, btn2, field } from "./parts";
import { useStore } from "./store";
import { PICTURE_ACCEPT, shrink } from "./picture";

const TABS = ["orders", "addresses", "wishlist"] as const;
export function AccountPage() {
  const { info, client, account: acc, loadAccount, signOut, fail } = useStore();
  const { tr, bn, money, date, num } = useLocale();
  const [tab, setTab] = useState<(typeof TABS)[number]>("orders");
  if (!info.settings.accounts) return <NotFound />;
  if (acc === undefined) return <Shell narrow><Spinner label={tr("Loading", "লোড হচ্ছে")} /></Shell>;
  if (!acc) return <SignIn onDone={() => loadAccount().catch(fail)} />;
  const name = (bn && acc.nameBn) || acc.name;
  const label = { orders: tr("Orders", "অর্ডার"), addresses: tr("Addresses", "ঠিকানা"), wishlist: tr("Wishlist", "পছন্দ") };
  return (
    <Shell>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex items-center gap-4">
          <Photo acc={acc} />
          <div><H1>{name ?? tr("My account", "আমার অ্যাকাউন্ট")}</H1><p className="text-[0.88em] text-neutral-600">{acc.phone}{acc.points ? ` · ${tr(`${num(acc.points)} points`, `${num(acc.points)} পয়েন্ট`)}` : ""}</p></div>
        </div>
        <button className={btn2} onClick={() => void signOut().catch(fail)}>{tr("Sign out", "সাইন আউট")}</button>
      </div>
      <div role="tablist" className="mt-5 flex gap-1 border-b border-black/10">{TABS.map(t => <button key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(t)} className={`-mb-px border-b-2 px-3 py-2 text-[0.9em] font-semibold ${tab === t ? "border-[var(--sf-primary)]" : "border-transparent text-neutral-600"}`}>{label[t]}</button>)}</div>
      <div className="mt-5" role="tabpanel" aria-label={label[tab]}>
        {tab === "orders" && (acc.orders.length ? (
          <ul className="divide-y divide-black/5 rounded-[var(--sf-radius)] bg-white text-black">{acc.orders.map(o => (
            <li key={o.token} className="flex flex-wrap items-center justify-between gap-3 p-4">
              <span><span className="block font-semibold">{o.orderNo}</span><span className="text-[0.8em] text-neutral-600">{date(o.placedAt)} · {tr(`${o.pieces} ${o.pieces === 1 ? "item" : "items"}`, `${num(o.pieces)}টি পণ্য`)}</span></span>
              <span className="text-right"><span className="block font-semibold">{money(o.total)}</span><span className="text-[0.8em] text-neutral-600">{bn ? o.step.bn : o.step.en}</span></span>
              <A to={`order/${o.token}`} className="text-[0.85em] font-semibold underline">{tr("Details", "বিস্তারিত")}</A>
            </li>
          ))}</ul>
        ) : <EmptyBox icon="orders" title={tr("No orders yet", "এখনো অর্ডার নেই")} action={<A to="products" className={btn}>{tr("Start shopping", "কেনাকাটা শুরু করুন")}</A>} />)}
        {tab === "addresses" && (acc.addresses.length ? (
          <ul className="grid gap-3 sm:grid-cols-2">{acc.addresses.map(a => <li key={a.id} className="flex justify-between gap-3 rounded-[var(--sf-radius)] bg-white p-4 text-[0.9em] text-black"><span>{a.name} · {a.phone}<br />{a.line}, {a.upazila}, {a.district}</span><button aria-label={tr("Remove address", "ঠিকানা সরান")} onClick={() => void client.forget(a.id).then(loadAccount).catch(fail)}><Icon name="trash" size={16} /></button></li>)}</ul>
        ) : <EmptyBox icon="mapPin" title={tr("No saved addresses", "সেভ করা ঠিকানা নেই")} text={tr("Addresses you order to are saved here.", "যে ঠিকানায় অর্ডার করবেন তা এখানে থাকবে।")} />)}
        {tab === "wishlist" && (acc.wishlist.length ? <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">{acc.wishlist.map(p => <ProductCard key={p.id} p={p} />)}</div> : <EmptyBox icon="star" title={tr("Your wishlist is empty", "পছন্দের তালিকা খালি")} />)}
      </div>
    </Shell>
  );
}

/** Their photo, with a button to change it. */
function Photo({ acc }: { acc: StoreAccount }) {
  const { client, loadAccount, notify, fail } = useStore();
  const { tr } = useLocale();
  const input = useRef<HTMLInputElement>(null), [busy, setBusy] = useState(false);
  const save = async (file: File | null) => {
    setBusy(true);
    try {
      const small = file && (await shrink(file, { w: 512, h: 512, cover: true, type: "image/jpeg" }).catch(() => null));
      if (file && !small) return notify(tr("This file isn't a picture we can read. Use a JPG, PNG or WebP.", "এই ফাইলটি পড়া যায় না। JPG, PNG বা WebP দিন।"), "error");
      await client.photo!(small);
      await loadAccount();
    } catch (e) { fail(e); } finally { setBusy(false); }
  };
  const round = "grid h-16 w-16 shrink-0 place-items-center overflow-hidden rounded-full bg-[color-mix(in_srgb,var(--sf-primary)_10%,white)] text-[var(--sf-primary)]";
  const face = acc.avatar ? <img src={acc.avatar} alt="" className="h-full w-full object-cover" /> : <Icon name="user" size={26} />;
  if (!client.photo) return <span className={round}>{face}</span>;
  return (
    <span className="flex flex-col items-center gap-1">
      <button type="button" className={`${round} ${busy ? "animate-pulse" : ""}`} disabled={busy} aria-label={tr("Change photo", "ছবি বদলান")} onClick={() => input.current?.click()}>{face}</button>
      <button type="button" disabled={busy} className="text-[0.75em] font-medium underline" onClick={() => (acc.avatar ? void save(null) : input.current?.click())}>{acc.avatar ? tr("Remove photo", "ছবি সরান") : tr("Add photo", "ছবি দিন")}</button>
      <input ref={input} type="file" accept={PICTURE_ACCEPT} className="sr-only" tabIndex={-1} aria-hidden="true" onChange={e => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void save(f); }} />
    </span>
  );
}

function SignIn({ onDone }: { onDone: () => void }) {
  const { tr } = useLocale();
  const code = useCode("login");
  const [phone, setPhone] = useState("");
  return (
    <Shell narrow>
      <div className="mx-auto max-w-sm rounded-[var(--sf-radius)] bg-white p-6 text-black">
        <H1>{tr("Sign in", "সাইন ইন")}</H1>
        <p className="mb-4 mt-1 text-[0.88em] text-neutral-600">{tr("We'll send a code to your mobile. No password needed.", "আপনার মোবাইলে কোড পাঠাব। পাসওয়ার্ড লাগবে না।")}</p>
        {code.sentTo ? (
          <><CodeEntry code={code} action={tr("Sign in", "সাইন ইন")} onDone={onDone} /><button className="mt-3 text-[0.82em] underline" onClick={code.clear}>{tr("Use another number", "অন্য নম্বর দিন")}</button></>
        ) : (
          <form onSubmit={e => { e.preventDefault(); void code.send(phone); }}>
            <label className="block"><Label>{tr("Mobile number", "মোবাইল নম্বর")}</Label><input className={field} type="tel" inputMode="tel" autoComplete="tel-national" value={phone} onChange={e => setPhone(e.target.value)} placeholder="01XXXXXXXXX" /></label>
            <button className={`${btn} mt-4 w-full`} disabled={!phone.trim() || code.busy}>{tr("Send code", "কোড পাঠান")}</button>
          </form>
        )}
        {code.widget}
      </div>
    </Shell>
  );
}

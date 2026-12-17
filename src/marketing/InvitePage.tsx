// /invite/:token (API mode): joining a shop from an invitation link. A new person proves their number with an SMS code and
// makes an account; somebody who has one uses its password, or just joins when they are signed in already.
import { useEffect, useState } from "react";
import type { OtpSendResponse } from "@devengine/contracts/auth";
import type { InvitationView } from "@devengine/contracts/staff";
import { ApiError, api } from "../api/client";
import { useShopSession } from "../api/shopSession";
import { useLocale } from "../i18n";
import { toAsciiDigits } from "../i18n/format";
import Button from "../ui/Button";
import { TextInput } from "../ui/Form";
import { Alert, Frame, msg } from "./connected";

type Props = { token: string; onHome: () => void; onSignIn: (slug: string) => void; onOpenShop: (slug: string) => void; onForgot: () => void };

export default function InvitePage({ token, onHome, onSignIn, onOpenShop, onForgot }: Props) {
  const { tr, bn, date, setSettings } = useLocale();
  const session = useShopSession();
  const [inv, setInv] = useState<InvitationView | null>(null);
  const [gone, setGone] = useState("");
  const [f, setF] = useState({ name: "", password: "", code: "" });
  const [sent, setSent] = useState<{ devCode?: string } | null>(null);
  const [wait, setWait] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const path = `/invitations/${encodeURIComponent(token)}`;

  useEffect(() => {
    api<InvitationView>("GET", path).then(v => { setInv(v); setF(x => ({ ...x, name: x.name || v.name })); }, e => setGone(msg(e)));
  }, [path]);
  useEffect(() => {
    if (wait <= 0) return;
    const id = setTimeout(() => setWait(w => w - 1), 1000);
    return () => clearTimeout(id);
  }, [wait]);

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError("");
    try { await fn(); } catch (e) {
      setError(msg(e));
      if (e instanceof ApiError && e.retryAfter && !sent) setWait(e.retryAfter);
    } finally { setBusy(false); }
  };
  const send = () => run(async () => {
    const r = await api<OtpSendResponse>("POST", `${path}/otp`, {});
    setSent({ devCode: r.devCode });
    setWait(r.retryAfter);
  });
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => { setF({ ...f, [k]: k === "code" ? toAsciiDigits(e.target.value).replace(/\D/g, "") : e.target.value }); setError(""); };
  const submit = (ev: React.FormEvent) => {
    ev.preventDefault();
    if (!inv) return;
    if (!inv.hasAccount && !sent) return void send();
    void run(async () => onOpenShop(await session.acceptInvitation(token, inv.hasAccount ? { password: f.password } : { name: f.name.trim(), password: f.password, code: f.code })));
  };
  const me = session.status === "signedIn" ? session.me : null;
  const lang = <button type="button" onClick={() => setSettings({ lang: bn ? "en" : "bn" })} className="min-h-11 text-[13px] font-semibold underline">{bn ? "English" : "বাংলা"}</button>;

  if (gone) {
    return (
      <Frame title={tr("This link doesn't work", "এই লিংক কাজ করছে না")} subtitle={gone} onBack={onHome}>
        <div className="flex items-center justify-between"><Button variant="secondary" onClick={onHome}>{tr("Go to the home page", "মূল পাতায় যান")}</Button>{lang}</div>
      </Frame>
    );
  }
  if (!inv || session.status === "loading") return <Frame title={tr("Opening your invitation", "আমন্ত্রণ খোলা হচ্ছে")} subtitle="" onBack={onHome}><div className="h-24 animate-pulse rounded-2xl bg-neutral-100" role="status" aria-label={tr("Loading", "লোড হচ্ছে")} /></Frame>;
  const role = bn ? inv.roleBn || inv.role : inv.role;
  return (
    <Frame title={tr(`Join ${inv.shop}`, `${inv.shop}-এ যোগ দিন`)} onBack={onHome}
      subtitle={tr(`${inv.name}, you are invited to work here${role ? ` as ${role}` : ""}. The link works until ${date(inv.expiresAt, true)}.`, `${inv.name}, আপনাকে এখানে${role ? ` ${role} হিসেবে` : ""} কাজ করতে আমন্ত্রণ জানানো হয়েছে। লিংকটি ${date(inv.expiresAt, true)} পর্যন্ত চলবে।`)}>
      {me ? (
        <div className="space-y-4">
          <p className="text-[14px]">{tr(`You are signed in as ${me.user.name}.`, `আপনি ${me.user.name} হিসেবে সাইন ইন আছেন।`)}</p>
          {error && <Alert>{error}</Alert>}
          <Button block size="lg" loading={busy} onClick={() => void run(async () => { const r = await api<{ slug: string }>("POST", `${path}/join`, {}, "shop"); await session.reload(); onOpenShop(r.slug); })}>{tr("Join this shop", "এই দোকানে যোগ দিন")}</Button>
          <div className="flex items-center justify-between"><button type="button" onClick={() => void run(() => session.logout())} className="min-h-11 text-[13px] font-semibold underline">{tr("That's not me: sign out", "এটি আমি নই: সাইন আউট")}</button>{lang}</div>
        </div>
      ) : session.status === "locked" ? (
        <div className="space-y-4">
          <p className="text-[14px]">{tr("This browser is a shop's till. Open the link on your own phone or computer.", "এই ব্রাউজারটি একটি দোকানের টিল। লিংকটি নিজের ফোন বা কম্পিউটারে খুলুন।")}</p>
          {lang}
        </div>
      ) : (
        <form onSubmit={submit} className="space-y-4" noValidate>
          <p className="text-[13.5px] text-neutral-700">{inv.hasAccount
            ? tr(`Your number ${inv.phoneHint} already has a DevEngine account. Enter its password to join.`, `আপনার নম্বর ${inv.phoneHint}-এ আগে থেকেই DevEngine অ্যাকাউন্ট আছে। যোগ দিতে এর পাসওয়ার্ড দিন।`)
            : tr(`Make your account. We send a code to your number ${inv.phoneHint}.`, `আপনার অ্যাকাউন্ট তৈরি করুন। ${inv.phoneHint} নম্বরে একটি কোড যাবে।`)}</p>
          {!inv.hasAccount && <TextInput label={tr("Your full name", "আপনার পুরো নাম")} value={f.name} onChange={set("name")} autoComplete="name" maxLength={80} />}
          <TextInput label={inv.hasAccount ? tr("Password", "পাসওয়ার্ড") : tr("Choose a password", "একটি পাসওয়ার্ড দিন")} value={f.password} onChange={set("password")} type="password" autoComplete={inv.hasAccount ? "current-password" : "new-password"} hint={inv.hasAccount ? undefined : tr("At least 8 characters.", "অন্তত ৮ অক্ষর।")} />
          {sent && (
            <div className="space-y-2">
              <TextInput label={tr("6-digit code from SMS", "এসএমএসের ৬ অঙ্কের কোড")} value={f.code} onChange={set("code")} inputMode="numeric" autoComplete="one-time-code" maxLength={6} />
              {sent.devCode && <p className="text-[12px] text-neutral-500">Development: no SMS is sent. Your code is <span className="font-mono font-bold text-black">{sent.devCode}</span>.</p>}
              <button type="button" onClick={() => void send()} disabled={wait > 0 || busy} className="min-h-11 text-[13px] font-semibold text-black underline disabled:text-neutral-400 disabled:no-underline">{wait > 0 ? tr(`Send a new code in ${wait}s`, `${wait} সেকেন্ড পর নতুন কোড`) : tr("Send a new code", "নতুন কোড পাঠান")}</button>
            </div>
          )}
          {error && <Alert>{error}</Alert>}
          <Button type="submit" size="lg" block loading={busy} disabled={inv.hasAccount ? !f.password : f.name.trim().length < 2 || f.password.length < 8 || (!!sent && f.code.length !== 6)}>
            {inv.hasAccount || sent ? tr("Join the shop", "দোকানে যোগ দিন") : tr("Send code by SMS", "এসএমএসে কোড পাঠান")}
          </Button>
          <div className="flex flex-wrap items-center justify-between gap-x-4">
            {inv.hasAccount ? <button type="button" onClick={onForgot} className="min-h-11 text-[13px] font-semibold underline">{tr("I forgot my password", "পাসওয়ার্ড ভুলে গেছি")}</button> : <button type="button" onClick={() => onSignIn(inv.slug)} className="min-h-11 text-[13px] font-semibold underline">{tr("I have joined already: sign in", "আগেই যোগ দিয়েছি: সাইন ইন")}</button>}
            {lang}
          </div>
        </form>
      )}
    </Frame>
  );
}

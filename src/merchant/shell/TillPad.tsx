// The till's lock screen (connected mode, H3): pick your name, type your PIN. It lies over the shop, so the cart of
// the person who locked it is still there when they come back.
import { useCallback, useEffect, useRef, useState } from "react";
import type { PinMemberView } from "@devengine/contracts/access";
import { ApiError } from "../../api/client";
import { useOnline } from "../../api/online";
import { useShopSession } from "../../api/shopSession";
import { forgetTill, tillMembers, tillOf } from "../../api/till";
import { useLocale } from "../../i18n";
import { toAsciiDigits } from "../../i18n/format";
import Avatar from "../../ui/Avatar";
import Button from "../../ui/Button";
import Icon from "../../ui/Icon";

const LAST = "devengine_till_last_";

export default function TillPad({ slug, onSignIn }: { slug: string; onSignIn: () => void }) {
  const { tr, bn, num } = useLocale();
  const { unlock } = useShopSession();
  const online = useOnline();
  const [members, setMembers] = useState<PinMemberView[] | null>(null);
  const [who, setWho] = useState<PinMemberView | null>(null);
  const [pin, setPin] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const box = useRef<HTMLDivElement>(null);

  const load = useCallback(async () => {
    try {
      const list = await tillMembers(slug);
      setMembers(list);
      setError("");
      setWho(w => list.find(m => m.id === (w?.id ?? localStorage.getItem(LAST + slug))) ?? (list.length === 1 ? list[0] : null));
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) { // the owner removed this till
        forgetTill(slug);
        return onSignIn();
      }
      setError(e instanceof Error ? e.message : "");
    }
  }, [slug]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { void load(); }, [load, online]);

  const submit = async () => {
    if (!who || pin.length < 4 || busy) return;
    setBusy(true);
    try {
      await unlock(slug, who.id, pin);
      localStorage.setItem(LAST + slug, who.id);
    } catch (e) {
      setPin("");
      setError(e instanceof ApiError && e.status === 401 ? tr("Wrong PIN", "ভুল পিন") : e instanceof Error ? e.message : "");
      setBusy(false);
    }
  };
  const press = (k: string) => { setError(""); setPin(p => (k === "⌫" ? p.slice(0, -1) : (p + k).slice(0, 6))); };

  // nothing typed or scanned here may reach the shop behind the pad
  useEffect(() => {
    const keys = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      e.stopImmediatePropagation();
      if (e.key === "Tab") return;
      const k = toAsciiDigits(e.key);
      if (who && /^\d$/.test(k)) press(k);
      else if (who && e.key === "Backspace") press("⌫");
      else if (e.key === "Escape") { setWho(null); setPin(""); }
      else if (e.key === "Enter") { if (who && pin.length >= 4) { e.preventDefault(); void submit(); } }
      else if (/^F\d+$/.test(e.key)) e.preventDefault();
    };
    window.addEventListener("keydown", keys, true);
    return () => window.removeEventListener("keydown", keys, true);
  });
  useEffect(() => { (document.activeElement as HTMLElement | null)?.blur?.(); box.current?.focus(); }, []);

  return (
    <div ref={box} tabIndex={-1} role="dialog" aria-modal="true" aria-label={tr("Till is locked", "টিল লক করা")} className="fixed inset-0 z-[90] flex items-center justify-center overflow-y-auto bg-[#0a0a0a] px-4 py-8 text-white outline-none">
      <div className="w-full max-w-sm">
        <div className="text-center">
          <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-white/10 text-brand"><Icon name="lock" size={20} /></span>
          <h1 className="mt-3 text-[20px] font-bold">{who ? who.name : tr("Who is at the till?", "টিলে কে আছেন?")}</h1>
          <p className="mt-1 text-[13px] text-neutral-400">{who ? tr("Type your PIN", "আপনার পিন লিখুন") : tillOf(slug)?.name}</p>
        </div>

        {!who && (
          <ul className="mt-6 max-h-[50dvh] space-y-2 overflow-y-auto">
            {members?.map(m => (
              <li key={m.id}>
                <button onClick={() => { setWho(m); setPin(""); setError(""); }} disabled={m.locked} className="flex w-full items-center gap-3 rounded-2xl bg-white/[0.06] p-3 text-left ring-1 ring-white/10 hover:bg-white/[0.12] disabled:opacity-50">
                  <Avatar src={m.avatar} name={m.name} size={40} />
                  <span className="min-w-0 flex-1 truncate text-[15px] font-semibold">{m.name}</span>
                  {m.locked ? <span className="text-[12px] text-amber-300">{tr("Locked for a few minutes", "কিছুক্ষণের জন্য লক")}</span> : <Icon name="chevronRight" size={16} className="text-neutral-500" />}
                </button>
              </li>
            ))}
            {members?.length === 0 && <li className="rounded-2xl bg-white/[0.06] p-5 text-center text-[13.5px] text-neutral-300">{tr("Nobody has a PIN yet. Sign in with your password and choose Set my PIN in your menu.", "এখনো কারও পিন নেই। পাসওয়ার্ড দিয়ে সাইন ইন করে মেনু থেকে পিন দিন।")}</li>}
            {!members && !error && <li className="flex justify-center p-6"><span className="h-7 w-7 animate-spin rounded-full border-2 border-white/30 border-t-brand" role="status" aria-label={tr("Loading", "লোড হচ্ছে")} /></li>}
          </ul>
        )}

        {who && (
          <>
            <div aria-label={tr("{n} digits typed", "{n}টি সংখ্যা লেখা হয়েছে", { n: num(pin.length) })} role="status" className="mt-6 flex h-6 items-center justify-center gap-3">
              {Array.from({ length: Math.max(4, pin.length) }, (_, i) => <span key={i} className={`h-3.5 w-3.5 rounded-full ${i < pin.length ? "bg-brand" : "bg-white/15"}`} />)}
            </div>
            <div className="mx-auto mt-5 grid max-w-[300px] grid-cols-3 gap-2.5">
              {["1", "2", "3", "4", "5", "6", "7", "8", "9", "⌫", "0", "ok"].map(k => (
                <button key={k} disabled={busy || (k === "ok" && pin.length < 4)} onClick={() => (k === "ok" ? void submit() : press(k))} aria-label={k === "ok" ? tr("Open the till", "টিল খুলুন") : k === "⌫" ? tr("Delete", "মুছুন") : undefined}
                  className={`flex h-16 items-center justify-center rounded-2xl text-[22px] font-semibold disabled:opacity-40 ${k === "ok" ? "bg-brand text-black" : "bg-white/[0.08] hover:bg-white/[0.16]"}`}>
                  {k === "ok" ? <Icon name="check" size={22} stroke={2.6} /> : k === "⌫" ? k : bn ? num(Number(k)) : k}
                </button>
              ))}
            </div>
          </>
        )}

        {error && <p role="alert" className="mt-4 text-center text-[13.5px] font-medium text-red-300">{error}</p>}
        {!online && <p className="mt-2 text-center text-[12.5px] text-neutral-400">{tr("A PIN is checked by the server. The pad opens as soon as the connection is back.", "পিন যাচাই সার্ভারে হয়। সংযোগ ফিরলেই খোলা যাবে।")}</p>}
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          {who && <Button variant="ghost" className="!text-white hover:!bg-white/10" onClick={() => { setWho(null); setPin(""); setError(""); }}>{tr("Someone else", "অন্য কেউ")}</Button>}
          <Button variant="ghost" className="!text-neutral-300 hover:!bg-white/10" onClick={onSignIn}>{tr("Sign in with a password", "পাসওয়ার্ড দিয়ে সাইন ইন")}</Button>
        </div>
      </div>
    </div>
  );
}

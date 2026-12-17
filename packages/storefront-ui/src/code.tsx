"use client";
// Proving a phone number: ask for a code by SMS, type it in. Also the "are you a person" check in front of it.
import { useCallback, useEffect, useRef, useState } from "react";
import type { STORE_OTP_PURPOSES } from "@devengine/contracts/storefront";
import { normalizePhone } from "@devengine/core/smartPaste";
import { StoreError } from "./client";
import { useLocale } from "./locale";
import { Label, btn, field } from "./parts";
import { useStore } from "./store";

type Turnstile = { render: (el: HTMLElement, o: Record<string, unknown>) => string; execute: (id: string) => void; reset: (id: string) => void; remove: (id: string) => void };
const SRC = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
let script: Promise<Turnstile> | null = null;
const loadTurnstile = () => (script ??= new Promise<Turnstile>((ok, no) => {
  const s = document.createElement("script");
  s.src = SRC; s.async = true;
  s.onload = () => ok((window as unknown as { turnstile: Turnstile }).turnstile);
  s.onerror = () => { script = null; s.remove(); no(new Error("captcha")); };
  document.head.append(s);
}));

/**
 * Cloudflare Turnstile, when the server asks for it. Nothing is loaded until a token is needed, and each token is used
 * once. Put `widget` near the button: some people get a box to tick there. Without a token the server decides.
 */
export function useCaptcha(): { widget: React.ReactNode; token: () => Promise<string | undefined> } {
  const { info, preview } = useStore();
  const { lang } = useLocale();
  const key = preview ? null : info.captchaKey, box = useRef<HTMLDivElement>(null), id = useRef<string | null>(null), waiting = useRef<((t: string | undefined) => void) | null>(null);
  useEffect(() => () => { if (id.current) (window as unknown as { turnstile?: Turnstile }).turnstile?.remove(id.current); id.current = null; }, []);
  const token = useCallback(async () => {
    if (!key || !box.current) return undefined;
    const t = await loadTurnstile().catch(() => null);
    if (!t) return undefined;
    return new Promise<string | undefined>(done => {
      const end = (v?: string) => { waiting.current?.(v); waiting.current = null; };
      end(); waiting.current = done;
      if (id.current) t.reset(id.current);
      else id.current = t.render(box.current!, { sitekey: key, execution: "execute", appearance: "interaction-only", language: lang, callback: (v: string) => end(v), "error-callback": () => { end(); return true; }, "timeout-callback": () => end() });
      t.execute(id.current);
    });
  }, [key, lang]);
  return { widget: key ? <div ref={box} className="empty:hidden" /> : null, token };
}

export type Code = {
  /** the number the last code went to */ sentTo: string; busy: boolean; /** seconds until another may be asked for */ wait: number; /** development only */ devCode?: string; widget: React.ReactNode;
  send: (phone: string) => Promise<boolean>; verify: (code: string) => Promise<{ ticket: string | null } | null>; clear: () => void;
};
export function useCode(purpose: (typeof STORE_OTP_PURPOSES)[number]): Code {
  const { client, notify, fail, preview } = useStore();
  const { tr } = useLocale();
  const captcha = useCaptcha();
  const [sent, setSent] = useState<{ phone: string; devCode?: string } | null>(null);
  const [until, setUntil] = useState(0);
  const [now, setNow] = useState(0);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!until) return;
    const tick = () => { setNow(Date.now()); if (Date.now() >= until) setUntil(0); };
    tick();
    const t = setInterval(tick, 1000);
    return () => clearInterval(t);
  }, [until]);
  const send = async (typed: string) => {
    const phone = normalizePhone(typed);
    if (preview) return false;
    if (!phone) { notify(tr("Enter a valid mobile number", "সঠিক মোবাইল নম্বর দিন"), "error"); return false; }
    setBusy(true);
    try {
      const r = await client.otp({ phone, purpose, captcha: await captcha.token() });
      setSent({ phone, devCode: r.devCode }); setUntil(Date.now() + r.retryAfter * 1000);
      notify(r.devCode ? tr(`Test code: ${r.devCode}`, `টেস্ট কোড: ${r.devCode}`) : tr(`Code sent to ${phone}`, `${phone} নম্বরে কোড পাঠানো হয়েছে`), "info");
      return true;
    } catch (e) {
      const again = e instanceof StoreError ? (e.details as { retryAfter?: number } | undefined)?.retryAfter : undefined;
      if (again && sent?.phone === phone) setUntil(Date.now() + again * 1000);
      fail(e);
      return false;
    } finally { setBusy(false); }
  };
  const verify = async (code: string) => {
    if (!sent) return null;
    setBusy(true);
    try { return await client.verify({ phone: sent.phone, purpose, code }); } catch (e) { fail(e); return null; } finally { setBusy(false); }
  };
  return { sentTo: sent?.phone ?? "", busy, wait: until > now ? Math.ceil((until - now) / 1000) : 0, devCode: sent?.devCode, widget: captcha.widget, send, verify, clear: () => setSent(null) };
}

/** The six digits. Goes on by itself once they are in. */
export function CodeEntry({ code, action, onDone }: { code: Code; action: string; onDone: (r: { ticket: string | null }) => void }) {
  const { tr, num } = useLocale();
  const [digits, setDigits] = useState("");
  const go = async (v: string) => { if (v.length !== 6 || code.busy) return; const r = await code.verify(v); if (r) onDone(r); else setDigits(""); };
  return (
    <form className="flex flex-wrap items-end gap-2" onSubmit={e => { e.preventDefault(); e.stopPropagation(); void go(digits); }}>
      <label className="block"><Label>{tr(`Code sent to ${code.sentTo}`, `${code.sentTo}-এ পাঠানো কোড`)}</Label>
        <input autoFocus className={`${field} w-40 tracking-widest`} inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={digits} onChange={e => { const v = e.target.value.replace(/[০-৯]/g, d => String("০১২৩৪৫৬৭৮৯".indexOf(d))).replace(/\D/g, "").slice(0, 6); setDigits(v); void go(v); }} />
      </label>
      <button className={btn} disabled={digits.length !== 6 || code.busy}>{action}</button>
      <button type="button" className="px-1 py-3 text-[0.82em] underline disabled:no-underline disabled:opacity-50" disabled={code.wait > 0 || code.busy} onClick={() => void code.send(code.sentTo)}>{code.wait > 0 ? tr(`Send again in ${code.wait}s`, `${num(code.wait)} সেকেন্ড পর আবার`) : tr("Send again", "আবার পাঠান")}</button>
    </form>
  );
}

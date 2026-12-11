// Super Admin sign-in against the real API: email + password, then a code from an authenticator
// app. On the first sign-in the server returns a new secret to add to the app (TOTP is required).
import { useEffect, useRef, useState } from "react";
import { ApiError, api } from "../api/client";
import { usePlatformSession } from "../api/platformSession";
import { DevEngineLogo } from "../marketing/brand";
import Button from "../ui/Button";
import Icon from "../ui/Icon";

type Step = { kind: "password" } | { kind: "totp"; ticket: string } | { kind: "setup"; ticket: string; secret: string; url: string };

const msg = (e: unknown) => (e instanceof ApiError ? e.message : "Something went wrong. Try again.");
const group = (s: string) => s.replace(/(.{4})/g, "$1 ").trim();

export default function ConnectedSignIn({ onBack }: { onBack: () => void }) {
  const session = usePlatformSession();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [step, setStep] = useState<Step>({ kind: "password" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const codeRef = useRef<HTMLInputElement>(null);
  useEffect(() => { if (step.kind !== "password") codeRef.current?.focus(); }, [step.kind]);

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError("");
    try {
      await fn();
    } catch (e) {
      setError(msg(e));
    } finally {
      setBusy(false);
    }
  };
  const submitPassword = (e: React.FormEvent) => {
    e.preventDefault();
    void run(async () => {
      const r = await session.login(email.trim(), password);
      setStep(r.step === "totp" ? { kind: "totp", ticket: r.ticket } : { kind: "setup", ticket: r.ticket, secret: r.secret, url: r.otpauthUrl });
    });
  };
  const submitCode = (e: React.FormEvent) => {
    e.preventDefault();
    if (step.kind === "password") return;
    void run(async () => { await session.verify(step.ticket, code); });
  };
  const input = "h-12 w-full rounded-xl border border-white/15 bg-white/[0.06] px-4 text-[15px] text-white placeholder:text-neutral-500 focus:border-brand focus:outline-none";

  return (
    <main className="flex min-h-dvh flex-col bg-[#0a0a0a] p-6 text-white sm:p-10">
      <button onClick={onBack} className="inline-flex min-h-11 w-fit items-center gap-1 text-[13px] font-semibold text-neutral-400 hover:text-white"><Icon name="chevronLeft" size={15} /> devengine.app</button>
      <div className="mx-auto w-full max-w-sm flex-1 py-10">
        <DevEngineLogo tone="light" />
        <h1 className="mt-8 text-[28px] font-bold tracking-tight">Super Admin</h1>
        <p className="mt-1 text-[14px] text-neutral-400">For DevEngine staff only. Every action is audited.</p>
        {step.kind === "password" ? (
          <form onSubmit={submitPassword} className="mt-8 space-y-3">
            <label className="block text-[12.5px] font-semibold text-neutral-300">Work email<input className={`${input} mt-1.5`} type="email" autoComplete="username" value={email} onChange={e => setEmail(e.target.value)} /></label>
            <label className="block text-[12.5px] font-semibold text-neutral-300">Password<input className={`${input} mt-1.5`} type="password" autoComplete="current-password" value={password} onChange={e => setPassword(e.target.value)} placeholder="••••••••" /></label>
            {error && <p role="alert" className="text-[13px] text-red-400">{error}</p>}
            <Button type="submit" variant="brand" size="lg" block loading={busy} disabled={!email.trim() || !password}>Continue</Button>
          </form>
        ) : (
          <form onSubmit={submitCode} className="mt-8 space-y-3">
            {step.kind === "setup" && (
              <div className="rounded-xl border border-white/15 bg-white/[0.04] p-4 text-[13px] leading-relaxed text-neutral-300">
                <div className="font-semibold text-white">Set up two-step sign-in (once)</div>
                <ol className="mt-2 list-decimal space-y-1 pl-5">
                  <li>Open Google Authenticator, Microsoft Authenticator, Authy or 1Password.</li>
                  <li>Add an account with this key, or <a href={step.url} className="font-semibold text-brand underline">tap here on your phone</a>:</li>
                </ol>
                <div className="mt-2 select-all break-all rounded-lg bg-black/40 p-2 text-center font-mono text-[14px] tracking-wider text-white">{group(step.secret)}</div>
                <p className="mt-2 text-[12px] text-neutral-400">Then type the 6-digit code it shows.</p>
              </div>
            )}
            <label className="block text-[12.5px] font-semibold text-neutral-300">6-digit code from your authenticator app
              <input ref={codeRef} className={`${input} mt-1.5 text-center font-mono text-[22px] tracking-[0.5em]`} inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={e => setCode(e.target.value.replace(/\D/g, ""))} placeholder="000000" />
            </label>
            {error && <p role="alert" className="text-[13px] text-red-400">{error}</p>}
            <Button type="submit" variant="brand" size="lg" block loading={busy} disabled={code.length !== 6}>Verify & sign in</Button>
            <button type="button" onClick={() => { setStep({ kind: "password" }); setCode(""); setError(""); }} className="min-h-11 w-full text-center text-[13px] text-neutral-400 hover:text-white">Use a different account</button>
          </form>
        )}
      </div>
      <p className="text-[12px] text-neutral-600">© DevEngine · Dhaka</p>
    </main>
  );
}

/** A Super Admin section that isn't on the server yet: shown instead of the prototype's demo data. */
export function NotConnected({ title }: { title: string }) {
  return (
    <div className="mx-auto max-w-xl rounded-3xl border border-dashed border-neutral-300 bg-white p-8 text-center">
      <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-black text-brand"><Icon name="layers" size={20} /></span>
      <h2 className="mt-4 text-[20px] font-bold tracking-tight text-black">{title} isn't connected yet</h2>
      <p className="mt-2 text-[14px] text-neutral-600">This section moves to the server in a later backend step. Until then it's hidden here, so you only see real data.</p>
    </div>
  );
}

/** /workspace/invite#<token>: a new team member chooses their password (2FA comes at first sign-in). */
export function InviteAccept({ onDone }: { onDone: () => void }) {
  // read once: the link is cleared from the address bar after a successful accept
  const [token] = useState(() => (typeof window === "undefined" ? "" : window.location.hash.slice(1)));
  const [who, setWho] = useState<{ name: string; email: string } | null>(null);
  const [password, setPassword] = useState("");
  const [again, setAgain] = useState("");
  const [state, setState] = useState<"checking" | "form" | "invalid" | "done">("checking");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    if (!token) { setState("invalid"); return; }
    api<{ name: string; email: string }>("POST", "/platform/auth/invite/check", { token })
      .then(r => { setWho(r); setState("form"); }, e => { setError(msg(e)); setState("invalid"); });
  }, [token]);
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    api("POST", "/platform/auth/invite/accept", { token, password })
      .then(() => { history.replaceState(null, "", window.location.pathname); setState("done"); }, err => setError(msg(err)))
      .finally(() => setBusy(false));
  };
  const input = "h-12 w-full rounded-xl border border-white/15 bg-white/[0.06] px-4 text-[15px] text-white placeholder:text-neutral-500 focus:border-brand focus:outline-none";
  const ok = password.length >= 12 && password === again;
  return (
    <main className="flex min-h-dvh flex-col bg-[#0a0a0a] p-6 text-white sm:p-10">
      <div className="mx-auto w-full max-w-sm flex-1 py-10">
        <DevEngineLogo tone="light" />
        <h1 className="mt-8 text-[28px] font-bold tracking-tight">Join the DevEngine team</h1>
        {state === "checking" && <span className="mt-8 block h-7 w-7 animate-spin rounded-full border-2 border-white border-t-brand" />}
        {state === "invalid" && (
          <div className="mt-6 space-y-4">
            <p role="alert" className="text-[14px] text-red-400">{error || "This invite link is no longer valid. Ask for a new one."}</p>
            <Button variant="secondary" onClick={onDone}>Go to sign-in</Button>
          </div>
        )}
        {state === "form" && who && (
          <form onSubmit={submit} className="mt-6 space-y-3">
            <p className="text-[14px] text-neutral-400">Hi {who.name}. Choose a password for <b className="text-white">{who.email}</b>. Next, you set up two-step sign-in.</p>
            <label className="block text-[12.5px] font-semibold text-neutral-300">New password (at least 12 characters)<input className={`${input} mt-1.5`} type="password" autoComplete="new-password" value={password} onChange={e => setPassword(e.target.value)} /></label>
            <label className="block text-[12.5px] font-semibold text-neutral-300">Type it again<input className={`${input} mt-1.5`} type="password" autoComplete="new-password" value={again} onChange={e => setAgain(e.target.value)} /></label>
            {again && password !== again && <p className="text-[13px] text-amber-400">The two passwords differ.</p>}
            {error && <p role="alert" className="text-[13px] text-red-400">{error}</p>}
            <Button type="submit" variant="brand" size="lg" block loading={busy} disabled={!ok}>Set password</Button>
          </form>
        )}
        {state === "done" && (
          <div className="mt-6 space-y-4">
            <p className="text-[14px] text-neutral-300">Your password is set. Sign in now: you'll add DevEngine to your authenticator app once.</p>
            <Button variant="brand" size="lg" block onClick={onDone}>Sign in</Button>
          </div>
        )}
      </div>
    </main>
  );
}

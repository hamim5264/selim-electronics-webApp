import { Modal } from "../ui/legacy/primitives";
import { useState } from "react";
import { brand } from "../brand";

export function PasswordRecoveryFlow({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [email, setEmail] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const sendReset = () => {
    if (email.trim()) setSubmitted(true);
  };
  const close = () => {
    setEmail("");
    setSubmitted(false);
    onClose();
  };
  return <Modal open={open} onClose={close} title="Reset your workspace password" size="sm">
    {!submitted ? <div>
      <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-slate-950 text-[16px] font-black text-white">↗</div>
      <h3 className="mt-4 text-[20px] font-bold tracking-tight text-slate-950">Get back into your workspace.</h3>
      <p className="mt-2 text-[13px] leading-relaxed text-slate-600">Enter the work email linked to your {brand.name} workspace. We will send a password-reset link in the live backend.</p>
      <label className="mt-6 block text-[12px] font-semibold text-slate-700">Work email<input autoFocus value={email} onChange={event => setEmail(event.target.value)} onKeyDown={event => event.key === "Enter" && sendReset()} type="email" placeholder="you@business.com" className="mt-2 h-11 w-full rounded-xl border border-slate-200 px-3.5 text-[14px] outline-none transition focus:border-slate-950 focus:ring-4 focus:ring-slate-950/5" /></label>
      <button onClick={sendReset} disabled={!email.trim()} className="mt-5 h-11 w-full rounded-xl bg-slate-950 text-[13px] font-bold text-white transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-40">Send reset link →</button>
      <p className="mt-4 text-center text-[11px] leading-relaxed text-slate-400">For security, this UI never confirms whether an email belongs to a workspace.</p>
    </div> : <div className="py-2 text-center">
      <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-slate-950 text-[19px] font-bold text-white">✓</div>
      <h3 className="mt-4 text-[20px] font-bold tracking-tight text-slate-950">Check your inbox.</h3>
      <p className="mt-2 text-[13px] leading-relaxed text-slate-600">If <strong>{email}</strong> is registered, a secure password-reset link will arrive shortly.</p>
      <button onClick={() => setSubmitted(false)} className="mt-5 text-[13px] font-semibold text-slate-950 underline underline-offset-4">Use a different email</button>
      <button onClick={close} className="mt-4 h-11 w-full rounded-xl bg-slate-950 text-[13px] font-bold text-white transition hover:bg-slate-800">Return to sign in</button>
    </div>}
  </Modal>;
}


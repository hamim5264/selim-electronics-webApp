import { DevEngineLogo } from "../marketing/brand";
import { Input } from "../ui/legacy/primitives";
import { useState } from "react";

export function PlatformAccess({ onSuccess, onBack }: { onSuccess: () => void; onBack: () => void }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const signIn = () => {
    if (!email || !password) { setError("Enter your platform administrator email and password."); return; }
    onSuccess();
  };
  return <main className="min-h-[100dvh] bg-slate-950 p-5 text-white sm:p-10"><div className="mx-auto grid min-h-[88dvh] max-w-[1120px] items-center gap-10 lg:grid-cols-[0.9fr_1.1fr]"><section><button onClick={onBack} className="text-[13px] font-semibold text-slate-300 hover:text-white">← Back to DevEngine POS</button><div className="mt-10"><DevEngineLogo tone="light" className="w-[220px]" /></div><div className="mt-12 text-[12px] font-bold uppercase tracking-[0.16em] text-slate-400">Platform administrator access</div><h1 className="mt-4 max-w-lg text-[clamp(3rem,5vw,5.2rem)] font-black leading-[0.98] tracking-[-0.035em]">Operate the platform with confidence.</h1><p className="mt-6 max-w-md text-[16px] leading-relaxed text-slate-300">This protected area is for DevEngine platform administrators only. Tenant owners use their own business administration URL.</p><div className="mt-8 space-y-3 text-[13px] text-slate-300"><div className="flex gap-3"><span>✓</span>Dedicated platform roles and audit history</div><div className="flex gap-3"><span>✓</span>MFA, session and access controls in production</div><div className="flex gap-3"><span>✓</span>Tenant data is never visible by default</div></div></section><section className="rounded-[28px] bg-white p-7 text-slate-950 shadow-2xl sm:p-10"><div className="text-[12px] font-bold uppercase tracking-[0.15em] text-slate-500">DevEngine POS</div><h2 className="mt-2 text-[28px] font-black tracking-tight">Platform sign in</h2><p className="mt-2 text-[13px] text-slate-500">Demo UI only. Production access requires server-provisioned platform roles and MFA.</p><div className="mt-7 space-y-4"><Input label="Platform email" value={email} onChange={event => { setEmail(event.target.value); setError(""); }} type="email" placeholder="admin@devengine.com" /><Input label="Password" value={password} onChange={event => { setPassword(event.target.value); setError(""); }} type="password" placeholder="••••••••" />{error && <p className="text-[12px] font-medium text-red-600">{error}</p>}<button onClick={signIn} className="w-full rounded-xl bg-slate-950 px-5 py-3.5 text-[14px] font-bold text-white transition hover:bg-slate-800">Continue to control center →</button></div><div className="mt-6 flex justify-between border-t border-slate-200 pt-5 text-[12px] font-semibold text-slate-600"><button>Forgot password?</button><button>Use recovery code</button></div></section></div></main>;
}


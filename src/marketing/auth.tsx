import SignInAdvert from "../components/SignInAdvert";
import { BrandIcon, AuthBrand, AuthCard, AuthScreen, DevEngineLogo, DevEnginePosWordmark } from "./brand";
import { Btn, Spinner } from "../ui/legacy/primitives";
import { Icon, icons } from "../ui/legacy/icons";
import { OnboardingFlow } from "./OnboardingFlow";
import { useEffect, useState } from "react";
import { brand, siteHost } from "../brand";

export function AuthPage({ onSuccess, onBack }: { onSuccess: () => void; onBack: () => void }) {
  const [screen, setScreen] = useState<AuthScreen>("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loginError, setLoginError] = useState("");
  const [resetEmail, setResetEmail] = useState("");
  const [resetSent, setResetSent] = useState(false);
  const handleSignIn = () => {
    if (!email || !password) { setLoginError("Please enter your email and password."); return; }
    setLoginError(""); setScreen("loading"); setTimeout(() => setScreen("setup"), 1600);
  };

  const renderScreen = (s: AuthScreen) => {
    if (s === "login") return (
      <AuthCard>
        <AuthBrand />
        {/* Email + Password */}
        <div className="space-y-3 mb-4">
          <div>
            <label className="block text-[12px] font-semibold text-[var(--muted-foreground)] mb-2">Work email</label>
            <input type="email" value={email} onChange={e => { setEmail(e.target.value); setLoginError(""); }} placeholder="you@selimelectronics.com" className="w-full h-11 px-3.5 rounded-xl border border-[var(--border)] bg-[var(--background)] text-[14px] placeholder:text-[var(--muted-foreground)] focus:outline-none focus:border-[var(--foreground)] focus:ring-4 focus:ring-black/5 transition-colors" />
          </div>
          <div>
            <div className="flex items-center justify-between mb-2"><label className="text-[12px] font-semibold text-[var(--muted-foreground)]">Password</label><button onClick={() => setScreen("forgot" as AuthScreen)} className="text-[12px] font-semibold text-[var(--foreground)] hover:opacity-60 transition-colors">Forgot password?</button></div>
            <input type="password" value={password} onChange={e => { setPassword(e.target.value); setLoginError(""); }} placeholder="••••••••" className="w-full h-11 px-3.5 rounded-xl border border-[var(--border)] bg-[var(--background)] text-[14px] placeholder:text-[var(--muted-foreground)] focus:outline-none focus:border-[var(--foreground)] focus:ring-4 focus:ring-black/5 transition-colors" />
          </div>
          {loginError && <div className="text-[12px] text-[var(--error)] flex items-center gap-1.5"><Icon d={icons.x} size={11} />{loginError}</div>}
          <button onClick={handleSignIn} className="w-full h-12 rounded-xl bg-[var(--foreground)] text-[var(--background)] text-[14px] font-semibold hover:opacity-90 transition-opacity shadow-lg shadow-black/10">Sign In to Workspace</button>
        </div>
        <div className="relative mb-4"><div className="absolute inset-0 flex items-center"><div className="w-full border-t border-[var(--border)]" /></div><div className="relative flex justify-center"><span className="bg-[var(--background)] px-3 text-[11px] text-[var(--muted-foreground)]">or</span></div></div>
        <button onClick={handleSignIn} className="w-full h-11 flex items-center justify-center gap-3 rounded-xl border border-[var(--border)] text-[14px] font-medium text-[var(--foreground)] hover:bg-[var(--secondary)] transition-all duration-150">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none"><path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" fill="#4285F4"/><path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853"/><path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" fill="#FBBC05"/><path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335"/></svg>
          Continue with Google
        </button>
        <div className="mt-5 pt-4 border-t border-[var(--border)] text-center">
          <div className="flex items-center justify-center gap-1.5 text-[11px] text-[var(--muted-foreground)]"><Icon d={icons.lock} size={11} />Restricted to authorized employees only.</div>
        </div>
      </AuthCard>
    );
    if ((s as string) === "forgot") return (
      <AuthCard>
        <AuthBrand />
        <h2 className="text-[15px] font-semibold text-[var(--foreground)] mb-1 tracking-tight">Reset your password</h2>
        <p className="text-[12px] text-[var(--muted-foreground)] mb-5">Enter your email to receive a password reset link.</p>
        {resetSent ? (
          <div className="p-4 rounded-xl border border-[var(--success-border)] bg-[var(--success-bg)] text-center mb-4">
            <div className="text-[13px] font-semibold text-[var(--success)] mb-1">Reset link sent</div>
            <div className="text-[12px] text-[var(--muted-foreground)]">Check your email at {resetEmail}</div>
          </div>
        ) : (
          <div className="space-y-3 mb-4">
            <input type="email" value={resetEmail} onChange={e => setResetEmail(e.target.value)} placeholder="you@selimelectronics.com" className="w-full h-[38px] px-3 rounded-lg border border-[var(--border)] bg-[var(--background)] text-[13px] placeholder:text-[var(--muted-foreground)] focus:outline-none focus:border-[var(--foreground)] transition-colors" />
            <button onClick={() => setResetSent(true)} className="w-full h-[40px] rounded-lg bg-[var(--foreground)] text-[var(--background)] text-[13px] font-semibold hover:opacity-90 transition-opacity">Send Reset Link</button>
          </div>
        )}
        <button onClick={() => setScreen("login")} className="w-full text-center text-[12px] text-[var(--muted-foreground)] hover:text-[var(--foreground)] transition-colors">← Back to sign in</button>
      </AuthCard>
    );
    if (s === "loading") return <AuthCard><AuthBrand /><div className="py-4 flex flex-col items-center gap-4"><div className="h-10 w-10 rounded-xl bg-[var(--secondary)] border border-[var(--border)] flex items-center justify-center"><Spinner size={18} /></div><div className="text-[13px] text-[var(--muted-foreground)]">Signing you in…</div></div></AuthCard>;
    if (s === "error") return <AuthCard><AuthBrand /><div className="mb-5 p-3 rounded-lg bg-[var(--error-bg)] border border-[var(--error-border)]"><div className="text-[13px] font-medium text-[var(--error)]">Unable to sign in</div><div className="text-[12px] text-[var(--muted-foreground)] mt-0.5">Please try again or contact your administrator.</div></div><button onClick={() => setScreen("login")} className="w-full h-[40px] rounded-lg border border-[var(--border)] text-[13px] font-medium hover:bg-[var(--secondary)] transition-all">Try again</button></AuthCard>;
    if (s === "network") return <AuthCard><AuthBrand /><div className="mb-5 p-3 rounded-lg bg-[var(--warning-bg)] border border-[var(--warning-border)]"><div className="text-[13px] font-medium text-[var(--warning)]">Connection issue</div><div className="text-[12px] text-[var(--muted-foreground)] mt-0.5">Something went wrong. Please check your connection.</div></div><Btn variant="secondary" className="w-full" onClick={() => setScreen("login")}>Retry</Btn></AuthCard>;
    if (s === "pending") return <AuthCard><div className="text-center"><div className="h-10 w-10 rounded-xl bg-[var(--secondary)] border border-[var(--border)] flex items-center justify-center mx-auto mb-5"><Icon d={icons.clock} size={18} /></div><h2 className="text-[15px] font-semibold text-[var(--foreground)] tracking-tight mb-2">Account access pending</h2><p className="text-[13px] text-[var(--muted-foreground)] leading-relaxed">Your account is awaiting approval from a business administrator.</p><div className="mt-6 pt-5 border-t border-[var(--border)]"><button onClick={() => setScreen("login")} className="text-[12px] text-[var(--muted-foreground)] hover:text-[var(--foreground)] transition-colors">Sign in with a different account</button></div></div></AuthCard>;
    if (s === "disabled") return <AuthCard><div className="text-center"><div className="h-10 w-10 rounded-xl bg-[var(--error-bg)] border border-[var(--error-border)] flex items-center justify-center mx-auto mb-5"><Icon d={icons.lock} size={16} /></div><h2 className="text-[15px] font-semibold text-[var(--foreground)] tracking-tight mb-2">Account unavailable</h2><p className="text-[13px] text-[var(--muted-foreground)] leading-relaxed">Your account has been disabled. Please contact a business administrator.</p><div className="mt-6 pt-5 border-t border-[var(--border)]"><button onClick={() => setScreen("login")} className="text-[12px] text-[var(--muted-foreground)] hover:text-[var(--foreground)] transition-colors">Use a different account</button></div></div></AuthCard>;
    if (s === "unauthorized") return <div className="w-full max-w-[400px] text-center"><div className="h-10 w-10 rounded-xl bg-[var(--secondary)] border border-[var(--border)] flex items-center justify-center mx-auto mb-5"><Icon d={icons.shield} size={18} /></div><h2 className="text-[18px] font-semibold text-[var(--foreground)] tracking-tight mb-2">Access restricted</h2><p className="text-[13px] text-[var(--muted-foreground)] mb-6">You don&apos;t have permission to view this page.</p><Btn variant="secondary" onClick={onSuccess} iconLeft={<Icon d={icons.arrowRight} size={13} />}>Back to dashboard</Btn></div>;
    if (s === "setup") {
      // Onboarding state lives here so it resets only on fresh "setup" entry
      return <OnboardingFlow onFinish={onSuccess} />;
    }
    return null;
  };

  return (
    <div className="auth-page min-h-full overflow-y-auto bg-[#fafafa]">
      <div className="min-h-screen lg:grid lg:grid-cols-[0.9fr_1.1fr]">
        <div className="relative hidden overflow-hidden bg-slate-950 p-12 text-white lg:flex lg:flex-col lg:justify-between">
          <div className="absolute inset-0 opacity-30 auth-grid" /><div className="absolute -left-32 bottom-0 h-96 w-96 rounded-full bg-blue-500/30 blur-3xl" />
          <div className="relative"><DevEngineLogo tone="light" className="w-[190px]" /></div>
          <div className="relative max-w-lg"><div className="mb-6 text-[12px] font-bold uppercase tracking-[0.18em] text-slate-400">Retail operations platform</div><h1 className="text-[clamp(3rem,4vw,5rem)] font-black leading-[1] tracking-[-0.03em]">A sharper way to run your business.</h1><p className="mt-7 max-w-md text-[17px] leading-relaxed text-slate-300">Everything your team needs to sell, stock and grow - thoughtfully connected in one workspace.</p></div>
          <div className="relative flex items-center gap-3 text-[13px] text-slate-400"><span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse" />Secure access for authorized teams</div>
        </div>
        <div className="relative flex min-h-screen items-center justify-center p-5 sm:p-8 lg:p-12"><div className="absolute inset-0 lg:hidden auth-grid opacity-30" /><button onClick={onBack} className="absolute left-5 top-5 z-10 rounded-full border border-[var(--border)] bg-white/80 px-4 py-2 text-[13px] font-semibold text-[var(--foreground)] shadow-sm backdrop-blur transition hover:bg-[var(--secondary)] sm:left-8 sm:top-8">← Back to landing</button><div className="relative w-full max-w-[540px]">{renderScreen(screen)}</div></div>
      </div>
    </div>
  );
}

export function TenantWorkspaceSignIn({ tenant, onSuccess, onBack, onRegister }: { tenant: string; onSuccess: () => void; onBack: () => void; onRegister: () => void }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const pending = new URLSearchParams(window.location.search).get("pending") === "true";
  const businessName = "Your business";
  const signIn = () => {
    if (!email || !password) { setError("Enter your work email and password to continue."); return; }
    onSuccess();
  };
  return <main className="min-h-[100dvh] bg-[#fafafa] text-slate-950"><div className="grid min-h-[100dvh] lg:grid-cols-[0.9fr_1.1fr]"><aside className="relative hidden overflow-hidden bg-slate-950 p-12 text-white lg:flex lg:flex-col"><div className="absolute inset-0 auth-grid opacity-30" /><div className="relative"><div><DevEngineLogo tone="light" className="w-[205px]" /></div><div className="mt-4 text-[11px] font-bold uppercase tracking-[0.18em] text-red-300">Secure business workspace</div></div><div className="relative my-auto max-w-xl"><h1 className="text-[clamp(3rem,5vw,5.8rem)] font-black leading-[0.98] tracking-[-0.035em]">Your business.<br />One clear system.</h1><p className="mt-7 max-w-md text-[17px] leading-relaxed text-slate-300">Sign in to your private {brand.name} workspace to manage daily operations, teams, branches and subscriptions.</p><div className="mt-8 flex items-center gap-3 text-[13px] text-slate-400"><span className="h-2 w-2 rounded-full bg-red-400" />Tenant-separated access and role-based permissions</div></div><div className="relative text-[12px] text-slate-400">© {new Date().getFullYear()} {brand.name} · Built by {brand.short}</div></aside><section className="relative flex min-h-[100dvh] items-center justify-center p-5 sm:p-10"><button onClick={onBack} className="absolute left-5 top-5 rounded-full border border-slate-200 bg-white px-4 py-2 text-[13px] font-semibold shadow-sm transition hover:border-slate-950 sm:left-10 sm:top-10">← Back to {brand.name}</button><div className="w-full max-w-[460px]"><div className="mb-8 lg:hidden"><DevEnginePosWordmark /></div><div className="rounded-[28px] border border-slate-200 bg-white p-7 shadow-[0_24px_70px_rgba(0, 0, 0,0.10)] sm:p-9"><div className="flex items-start justify-between gap-4"><div><div className="text-[11px] font-bold uppercase tracking-[0.15em] text-red-600">Workspace access</div><h2 className="mt-2 text-[29px] font-black tracking-tight">Sign in</h2><p className="mt-2 text-[13px] leading-relaxed text-slate-500">{businessName} workspace</p></div><span className="flex h-10 min-w-10 items-center justify-center rounded-xl bg-slate-950 px-2 text-[11px] font-bold text-white">POS</span></div>{pending && <div className="mt-6 rounded-xl border border-amber-200 bg-amber-50 p-4 text-[12px] leading-relaxed text-amber-900"><span className="font-bold">Registration under review.</span> Your business profile and verification documents are waiting for {brand.name} Super Admin approval. You can return here once activation is confirmed.</div>}<div className="mt-7 space-y-4"><div><label className="mb-2 block text-[12px] font-semibold text-slate-600">Work email</label><input value={email} onChange={event => { setEmail(event.target.value); setError(""); }} type="email" placeholder="you@business.com" className="h-12 w-full rounded-xl border border-slate-200 px-3.5 text-[14px] outline-none transition focus:border-slate-950 focus:ring-4 focus:ring-slate-950/5" /></div><div><div className="mb-2 flex items-center justify-between"><label className="text-[12px] font-semibold text-slate-600">Password</label><button className="text-[12px] font-semibold text-slate-950 hover:underline">Forgot password?</button></div><input value={password} onChange={event => { setPassword(event.target.value); setError(""); }} type="password" placeholder="••••••••" className="h-12 w-full rounded-xl border border-slate-200 px-3.5 text-[14px] outline-none transition focus:border-slate-950 focus:ring-4 focus:ring-slate-950/5" /></div>{error && <p className="text-[12px] font-medium text-red-600">{error}</p>}<button onClick={signIn} className="h-12 w-full rounded-xl bg-slate-950 text-[14px] font-bold text-white shadow-lg shadow-slate-950/15 transition hover:bg-red-700">Sign in to workspace →</button></div><div className="my-6 flex items-center gap-3 text-[11px] text-slate-400 before:h-px before:flex-1 before:bg-slate-200 after:h-px after:flex-1 after:bg-slate-200">or</div><button onClick={onRegister} className="w-full rounded-xl border border-slate-200 px-4 py-3 text-[13px] font-bold text-slate-800 transition hover:border-red-300 hover:bg-red-50">Register a new business on {brand.name}</button><p className="mt-5 text-center text-[11px] leading-relaxed text-slate-400">Workspace owners approve team access. Platform account activation is handled by {brand.name} Super Admin.</p></div></div></section></div></main>;
}

export function RegistrationJourneyPreview() {
  const [stage, setStage] = useState(0);
  const stages = ["Business profile", "Verification ready", "Enter workspace"];
  useEffect(() => {
    const timer = window.setInterval(() => setStage(current => (current + 1) % stages.length), 1350);
    return () => window.clearInterval(timer);
  }, []);
  return <div className="registration-journey" aria-label="Registration to POS workspace animation"><div className="registration-journey-top"><span>DEVENGINE POS</span><span>4× SETUP FLOW</span></div><div className="registration-journey-body" key={stage}>{stage === 0 && <><div className="registration-journey-kicker">STEP 01 · REGISTER</div><strong>Create your business</strong><div className="registration-journey-field"><span>Business name</span><b>Urban Mart</b></div><div className="registration-journey-field delay"><span>Workspace URL</span><b>/urban-mart</b></div></>}{stage === 1 && <><div className="registration-journey-kicker">STEP 02 · VERIFY</div><strong>Profile submitted</strong><div className="registration-journey-check"><span>Business profile</span><b>✓</b></div><div className="registration-journey-check"><span>Compliance review</span><b>✓</b></div><div className="registration-journey-check"><span>Account activation</span><b>Ready</b></div></>}{stage === 2 && <><div className="registration-journey-kicker">STEP 03 · OPERATE</div><strong>Welcome to your POS</strong><div className="registration-journey-stats"><span><b>৳ 42,700</b>Sales today</span><span><b>126</b>Items in stock</span></div><div className="registration-journey-ready">Workspace live <b>→</b></div></>}</div><div className="registration-journey-footer"><span>{stages[stage]}</span><div>{stages.map((item, index) => <i key={item} className={index === stage ? "active" : ""} />)}</div></div></div>;
}

export function TenantWorkspaceSignInV2({ tenant, onSuccess, onBack, onRegister, onSignIn, onForgot }: {
  tenant: string;
  onSuccess: () => void;
  onBack: () => void;
  onRegister: () => void;
  /** API mode: real sign-in with phone or email; throws an Error with a message to show. */
  onSignIn?: (identifier: string, password: string) => Promise<void>;
  /** API mode: opens the SMS password reset. */
  onForgot?: () => void;
}) {
  const connected = !!onSignIn;
  const [busy, setBusy] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [remember, setRemember] = useState(true);
  const [error, setError] = useState("");
  const pending = new URLSearchParams(window.location.search).get("pending") === "true";
  const generic = tenant === "your-business";
  const businessName = generic ? "Your business" : tenant.replace(/-/g, " ").replace(/\b\w/g, letter => letter.toUpperCase());
  const initials = businessName.split(" ").map(word => word[0]).join("").slice(0, 2).toUpperCase();
  const signIn = (event?: React.FormEvent) => {
    event?.preventDefault();
    if (!email || !password) { setError(connected ? "Enter your phone number or email and your password." : "Enter your work email and password to continue."); return; }
    if (!onSignIn) { onSuccess(); return; }
    setBusy(true);
    onSignIn(email, password).catch((e: unknown) => setError(e instanceof Error ? e.message : "Sign-in failed. Try again.")).finally(() => setBusy(false));
  };
  const fieldClass = "h-12 w-full rounded-xl border border-slate-200 bg-white pl-11 text-[14px] text-slate-950 outline-none transition placeholder:text-slate-400 focus:border-slate-950 focus:ring-4 focus:ring-slate-950/5";
  return (
    <main className="min-h-[100dvh] overflow-x-hidden bg-slate-50 text-slate-950">
      <div className="grid min-h-[100dvh] grid-cols-1 lg:grid-cols-[1.08fr_0.92fr]">
        <SignInAdvert onRegister={onRegister} />
        <section className="relative order-1 flex min-h-[100dvh] flex-col px-5 py-6 sm:px-10 sm:py-8 lg:sticky lg:top-0 lg:order-2 lg:h-[100dvh] lg:self-start lg:overflow-y-auto">
          <div className="flex items-center justify-between gap-4">
            <button type="button" onClick={onBack} className="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-white px-4 py-2 text-[13px] font-semibold shadow-sm transition hover:border-slate-950">← <span className="hidden sm:inline">Back to {brand.name}</span><span className="sm:hidden">Back</span></button>
            <div className="text-[13px] text-slate-500">New here? <button type="button" onClick={onRegister} className="font-bold text-slate-950 underline-offset-4 hover:underline">Register your business</button></div>
          </div>
          <div className="flex flex-1 items-center justify-center py-10">
            <div className="w-full max-w-[440px]">
              <div className="mb-8 lg:hidden"><DevEnginePosWordmark /></div>
              <div className="rounded-[28px] border border-slate-200 bg-white p-7 shadow-[0_30px_80px_-20px_rgba(0, 0, 0,0.18)] sm:p-9">
                <div className="flex items-center gap-3 rounded-2xl border border-slate-100 bg-slate-50 p-3">
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-slate-950 text-[14px] font-black text-cyan-300">{generic ? <BrandIcon className="h-6 w-6" /> : initials}</span>
                  <div className="min-w-0">
                    <div className="truncate text-[14px] font-bold">{generic ? "Business workspace" : businessName}</div>
                    <div className="truncate font-mono text-[11.5px] text-slate-500">{generic ? "Sign in with your work email" : `${siteHost}/${tenant}`}</div>
                  </div>
                  <span className="ml-auto inline-flex shrink-0 items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-bold text-emerald-700"><span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />Secure</span>
                </div>
                <h2 className="mt-7 text-[30px] font-black tracking-tight">Welcome back</h2>
                <p className="mt-1.5 text-[14px] leading-relaxed text-slate-500">Sign in to manage sales, stock and your team.</p>
                {pending && <div className="mt-6 flex gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-[12.5px] leading-relaxed text-amber-900"><span className="mt-0.5 shrink-0"><Icon d={icons.clock} size={16} /></span><span><span className="font-bold">Registration under review.</span> Your business profile and verification documents are waiting for {brand.name} Super Admin approval.</span></div>}
                <form onSubmit={signIn} className="mt-7 space-y-4" noValidate>
                  <div>
                    <label htmlFor="signin-email" className="mb-2 block text-[12.5px] font-semibold text-slate-700">{connected ? "Phone number or email" : "Work email"}</label>
                    <div className="relative">
                      <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-slate-400"><Icon d="M4 4h16a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z M22 6l-10 7L2 6" size={17} /></span>
                      <input id="signin-email" value={email} onChange={event => { setEmail(event.target.value); setError(""); }} type={connected ? "text" : "email"} autoComplete={connected ? "username" : "email"} placeholder={connected ? "01XXXXXXXXX or you@business.com" : "you@business.com"} className={`${fieldClass} pr-4`} />
                    </div>
                  </div>
                  <div>
                    <div className="mb-2 flex items-center justify-between"><label htmlFor="signin-password" className="text-[12.5px] font-semibold text-slate-700">Password</label><button type="button" onClick={onForgot ? event => { event.stopPropagation(); onForgot(); } : undefined} className="text-[12.5px] font-semibold text-slate-950 hover:underline">{onForgot ? "Forgot your password?" : "Forgot password?"}</button></div>
                    <div className="relative">
                      <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-slate-400"><Icon d={icons.lock} size={17} /></span>
                      <input id="signin-password" value={password} onChange={event => { setPassword(event.target.value); setError(""); }} type={showPassword ? "text" : "password"} autoComplete="current-password" placeholder="••••••••" className={`${fieldClass} pr-12`} />
                      <button type="button" onClick={() => setShowPassword(v => !v)} className="absolute right-2 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-lg text-slate-400 transition hover:bg-slate-100 hover:text-slate-900" aria-label={showPassword ? "Hide password" : "Show password"}><Icon d={showPassword ? "M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94 M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19 M14.12 14.12a3 3 0 1 1-4.24-4.24 M1 1l22 22" : icons.eye} size={17} /></button>
                    </div>
                  </div>
                  <label className="flex cursor-pointer items-center gap-2.5 text-[13px] text-slate-600"><input type="checkbox" checked={remember} onChange={event => setRemember(event.target.checked)} className="h-4 w-4 rounded border-slate-300 accent-slate-950" />Keep me signed in on this device</label>
                  {error && <div role="alert" className="flex items-center gap-2 rounded-xl bg-slate-100 px-3.5 py-2.5 text-[12.5px] font-medium text-slate-800"><Icon d={icons.alertCircle} size={15} />{error}</div>}
                  <button type="submit" disabled={busy} className="group flex h-12 w-full disabled:opacity-60 items-center justify-center gap-2 rounded-xl bg-slate-950 text-[14.5px] font-bold text-white shadow-lg shadow-slate-950/15 transition hover:bg-slate-800">{busy ? "Signing in…" : <>Sign in to workspace <span className="transition-transform group-hover:translate-x-0.5" aria-hidden="true">→</span></>}</button>
                </form>
                {!connected && <>
                <div className="my-6 flex items-center gap-3 text-[11.5px] font-medium text-slate-400 before:h-px before:flex-1 before:bg-slate-200 after:h-px after:flex-1 after:bg-slate-200">or</div>
                <button type="button" onClick={onSuccess} className="flex h-12 w-full items-center justify-center gap-3 rounded-xl border border-slate-200 bg-white text-[14px] font-bold text-slate-800 transition hover:border-slate-950 hover:bg-slate-50">
                  <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" /><path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" /><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z" /><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" /></svg>
                  Continue with Google
                </button>
                </>}
              </div>
              <div className="mt-6 flex items-start justify-center gap-2 px-4 text-center text-[12px] leading-relaxed text-slate-500"><span className="mt-0.5 shrink-0 text-slate-400"><Icon d={icons.shield} size={14} /></span>Workspace owners approve team access. Your data stays private to your business.</div>
            </div>
          </div>
        </section>
      </div>
    </main>
  );
}

// ══════════════════════════════════════════════════════════════════════════════
// PROMPT 03 — DASHBOARD
// ══════════════════════════════════════════════════════════════════════════════

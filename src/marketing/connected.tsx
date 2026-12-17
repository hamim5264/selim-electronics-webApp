// API mode (VITE_API_MODULES includes "auth"): real sign-up with an SMS code, the shop
// application, its status, and password reset. Only real data from the server is shown here.
import { BUSINESSES } from "@devengine/core/business";
import { useEffect, useState } from "react";
import type { CatalogResponse } from "@devengine/contracts/context";
import { PLAN_FOR } from "@devengine/core/entitlements/plans";
import { ApiError, api } from "../api/client";
import { useShopSession, type Me } from "../api/shopSession";
import Button from "../ui/Button";
import { Select, TextInput } from "../ui/Form";
import { Dialog } from "../ui/Sheet";
import ApplicationStatus, { useSignupRules } from "./ApplicationStatus";
import { DevEngineLogo } from "./brand";
import { say } from "../brand";

const VERTICALS = BUSINESSES.map(b => ({ value: b.key as string, label: b.en as string }));

const taka = (paisa: number) => `৳${Math.round(paisa / 100).toLocaleString("en-US")}`;
export const msg = (e: unknown) => (e instanceof ApiError ? e.message : "Something went wrong. Please try again.");
/** While typing: lowercase, letters/digits/dashes only, no leading or double dashes. */
const slugTyping = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+/, "").slice(0, 40);
/** Final form (also generated from the shop name): no trailing dash either. */
const slugify = (s: string) => slugTyping(s.trim()).replace(/-+$/, "");

export function Frame({ title, subtitle, onBack, children }: { title: string; subtitle: string; onBack: () => void; children: React.ReactNode }) {
  return (
    <main className="min-h-dvh bg-neutral-950 px-4 py-6 text-white sm:px-8 sm:py-10">
      <div className="mx-auto max-w-[560px]">
        <div className="flex items-center justify-between gap-4">
          <DevEngineLogo tone="light" className="w-[170px]" />
          <button type="button" onClick={onBack} className="min-h-11 rounded-full border border-white/15 px-4 text-[13px] font-semibold text-neutral-200 hover:border-white">← Back</button>
        </div>
        <section className="mt-8 rounded-[24px] bg-white p-5 text-black shadow-2xl sm:p-8">
          <h1 className="text-[26px] font-black tracking-tight">{title}</h1>
          <p className="mt-1.5 text-[13.5px] text-neutral-600">{subtitle}</p>
          <div className="mt-6">{children}</div>
        </section>
      </div>
    </main>
  );
}

export function Alert({ children }: { children: React.ReactNode }) {
  return <div role="alert" className="rounded-xl border border-neutral-200 bg-neutral-50 px-3.5 py-2.5 text-[13px] font-medium text-black">{children}</div>;
}

/** Phone + SMS code + password → account. */
function AccountStep({ onDone }: { onDone: (me: Me) => void }) {
  const session = useShopSession();
  const [f, setF] = useState({ name: "", phone: "", email: "", password: "", code: "" });
  const [sent, setSent] = useState<{ devCode?: string } | null>(null);
  const [wait, setWait] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    if (wait <= 0) return;
    const id = setTimeout(() => setWait(w => w - 1), 1000);
    return () => clearTimeout(id);
  }, [wait]);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => { setF({ ...f, [k]: e.target.value }); setError(""); };

  const send = async () => {
    setBusy(true);
    setError("");
    try {
      const r = await session.sendOtp(f.phone, "signup");
      setSent({ devCode: r.devCode });
      setWait(r.retryAfter);
    } catch (e) {
      setError(msg(e));
      if (e instanceof ApiError && e.retryAfter) setWait(e.retryAfter);
    } finally {
      setBusy(false);
    }
  };
  const create = async (ev: React.FormEvent) => {
    ev.preventDefault();
    if (!sent) return void send();
    setBusy(true);
    setError("");
    try {
      onDone(await session.signup({ phone: f.phone, code: f.code, name: f.name, email: f.email || undefined, password: f.password }));
    } catch (e) {
      setError(msg(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={create} className="space-y-4" noValidate>
      <TextInput label="Your full name" value={f.name} onChange={set("name")} autoComplete="name" placeholder="As on your NID" />
      <TextInput label="Mobile number" value={f.phone} onChange={set("phone")} inputMode="tel" autoComplete="tel" placeholder="01XXXXXXXXX" disabled={!!sent} />
      <TextInput label="Email (optional)" value={f.email} onChange={set("email")} type="email" autoComplete="email" placeholder="you@business.com" />
      <TextInput label="Password" value={f.password} onChange={set("password")} type="password" autoComplete="new-password" hint="At least 8 characters." />
      {sent && (
        <div className="space-y-2">
          <TextInput label="6-digit code from SMS" value={f.code} onChange={set("code")} inputMode="numeric" autoComplete="one-time-code" maxLength={6} />
          {sent.devCode && <p className="text-[12px] text-neutral-500">Development: no SMS is sent. Your code is <span className="font-mono font-bold text-black">{sent.devCode}</span>.</p>}
          <button type="button" onClick={send} disabled={wait > 0 || busy} className="min-h-11 text-[13px] font-semibold text-black underline disabled:text-neutral-400 disabled:no-underline">
            {wait > 0 ? `Send a new code in ${wait}s` : "Send a new code"}
          </button>
        </div>
      )}
      {error && <Alert>{error}</Alert>}
      <Button type="submit" variant="primary" size="lg" block loading={busy} disabled={!f.name.trim() || !f.phone.trim() || f.password.length < 8 || (!!sent && f.code.length !== 6)}>
        {sent ? "Create account" : "Send code by SMS"}
      </Button>
    </form>
  );
}

/** Business details + plan → application. */
function BusinessStep({ me, initialPlan, onDone }: { me: Me; initialPlan?: string; onDone: () => void }) {
  const session = useShopSession();
  const [catalog, setCatalog] = useState<CatalogResponse | null>(null);
  const [f, setF] = useState({ businessName: "", slug: "", ownerName: me.user.name, vertical: "general", district: "", address: "", tradeLicence: "", bin: "" });
  const [slugEdited, setSlugEdited] = useState(false);
  const [slugOk, setSlugOk] = useState<boolean | null>(null);
  const [planId, setPlanId] = useState(initialPlan ? `plan_${initialPlan}` : "plan_growth");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    api<CatalogResponse>("GET", "/catalog").then(setCatalog, e => setError(msg(e)));
  }, []);
  useEffect(() => {
    const slug = slugify(f.slug);
    if (slug.length < 3) return setSlugOk(null);
    const id = setTimeout(() => {
      api<{ available: boolean }>("GET", `/applications/slug-available?slug=${encodeURIComponent(slug)}`).then(r => setSlugOk(r.available), () => setSlugOk(null));
    }, 350);
    return () => clearTimeout(id);
  }, [f.slug]);

  const plans = (catalog?.plans ?? []).filter(p => p.visibility === "public" && !p.archivedAt);
  const latest = (id: string) => (catalog?.versions ?? []).filter(v => v.planId === id).sort((a, b) => b.version - a.version)[0];
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => {
    const v = e.target.value;
    setError("");
    if (k === "businessName" && !slugEdited) setF({ ...f, businessName: v, slug: slugify(v) });
    else if (k === "slug") { setSlugEdited(true); setF({ ...f, slug: slugTyping(v) }); }
    else setF({ ...f, [k]: v });
  };
  const submit = async (ev: React.FormEvent) => {
    ev.preventDefault();
    setBusy(true);
    setError("");
    try {
      await session.apply({
        businessName: f.businessName,
        slug: slugify(f.slug),
        ownerName: f.ownerName,
        vertical: f.vertical,
        district: f.district || undefined,
        address: f.address || undefined,
        requestedPlanId: planId,
        details: { tradeLicence: f.tradeLicence || null, bin: f.bin || null },
      });
      onDone();
    } catch (e) {
      setError(msg(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      <TextInput label="Shop name" value={f.businessName} onChange={set("businessName")} placeholder="Selim Electronics" />
      <TextInput
        label={say("Shop address on DevEngine")}
        value={f.slug}
        onChange={set("slug")}
        hint={slugOk === false ? undefined : `Your staff sign in at /${slugify(f.slug) || "your-shop"}/login`}
        error={slugOk === false ? "This address is taken. Try another." : undefined}
      />
      <TextInput label="Owner name" value={f.ownerName} onChange={set("ownerName")} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Select label="Type of business" value={f.vertical} onChange={v => setF({ ...f, vertical: v })} options={VERTICALS} />
        <TextInput label="District" value={f.district} onChange={set("district")} placeholder="Dhaka" />
      </div>
      <TextInput label="Shop address" value={f.address} onChange={set("address")} placeholder="Shop no, market, area" />
      <div className="grid gap-4 sm:grid-cols-2">
        <TextInput label="Trade licence no. (optional)" value={f.tradeLicence} onChange={set("tradeLicence")} />
        <TextInput label="BIN (optional)" value={f.bin} onChange={set("bin")} />
      </div>
      <fieldset>
        <legend className="mb-2 text-[13px] font-semibold text-black">Plan</legend>
        {!catalog && !error && <p className="text-[13px] text-neutral-500">Loading plans…</p>}
        <div className="space-y-2">
          {plans.map(p => {
            const v = latest(p.id);
            return (
              <label key={p.id} className={`flex min-h-14 cursor-pointer items-center justify-between gap-3 rounded-xl border px-4 py-3 ${planId === p.id ? "border-black bg-neutral-50" : "border-neutral-200"}`}>
                <span className="flex items-center gap-3">
                  <input type="radio" name="plan" checked={planId === p.id} onChange={() => setPlanId(p.id)} className="accent-black" />
                  <span>
                    <span className="block text-[14px] font-bold">{p.nameEn}{p.badge ? <span className="ml-2 rounded-full bg-brand px-2 py-0.5 text-[11px] font-bold text-black">{p.badge}</span> : null}</span>
                    {PLAN_FOR[p.id] && <span className="block text-[12.5px] text-neutral-600">{PLAN_FOR[p.id].en}</span>}
                    {v && v.trialDays > 0 && <span className="block text-[12px] text-neutral-500">{v.trialDays}-day free trial</span>}
                  </span>
                </span>
                <span className="text-[14px] font-bold tabular-nums">{v ? (v.priceMonth ? `${taka(v.priceMonth)}/mo` : "Free") : ""}</span>
              </label>
            );
          })}
        </div>
      </fieldset>
      {error && <Alert>{error}</Alert>}
      <Button type="submit" variant="primary" size="lg" block loading={busy} disabled={!f.businessName.trim() || f.slug.length < 3 || slugOk === false || !f.ownerName.trim()}>
        Submit for review
      </Button>
    </form>
  );
}

/**
 * /signup in API mode. Signed out → account step. Signed in without an open application →
 * business step. Otherwise the latest application's status (or the shop, once approved).
 */
export function ConnectedSignup({ initialPlan, onBack, onOpenShop, onSignIn }: { initialPlan?: string; onBack: () => void; onOpenShop: (slug: string) => void; onSignIn: () => void }) {
  const session = useShopSession();
  const [applyAgain, setApplyAgain] = useState(false);
  const [checking, setChecking] = useState(false);
  const [checkedAt, setCheckedAt] = useState<Date | null>(null);
  const checkAgain = async () => {
    setChecking(true);
    try { await session.reload(); } finally { setChecking(false); setCheckedAt(new Date()); }
  };
  const rules = useSignupRules();
  const me = session.me;
  const latest = me?.applications[0];

  if (session.status === "loading") return <Frame title="Loading…" subtitle="" onBack={onBack}><div className="h-10" /></Frame>;
  // sign-ups are closed: an application that is already in keeps its page
  if (rules && !rules.open && !me?.memberships[0] && !me?.applications.some(a => a.status === "pending" || a.status === "docs_requested")) {
    return (
      <Frame title="New sign-ups are closed for now" subtitle={rules.note || say("DevEngine isn't taking new shops at the moment. Please check back later.")} onBack={onBack}>
        <p className="text-[13.5px] text-neutral-600">Already have a shop? <button type="button" onClick={onSignIn} className="min-h-11 font-semibold text-black underline">Sign in</button></p>
      </Frame>
    );
  }
  if (!me) {
    return (
      <Frame title="Create your account" subtitle="Step 1 of 2 · We'll send a code to your mobile to confirm it's yours." onBack={onBack}>
        <AccountStep onDone={() => undefined} />
        <p className="mt-5 text-center text-[13px] text-neutral-600">Already have an account? <button type="button" onClick={onSignIn} className="min-h-11 font-semibold text-black underline">Sign in</button></p>
      </Frame>
    );
  }
  const shop = me.memberships[0];
  if (shop && !applyAgain) {
    return (
      <Frame title={`Welcome, ${me.user.name.split(" ")[0]}`} subtitle={say("You already have a shop on DevEngine.")} onBack={onBack}>
        <Button variant="primary" size="lg" block iconRight="arrowRight" onClick={() => onOpenShop(shop.slug)}>Open {shop.name}</Button>
      </Frame>
    );
  }
  if (latest && !applyAgain && latest.status !== "approved") {
    return (
      <Frame title="Your shop application" subtitle={`Signed in as ${me.user.name}`} onBack={onBack}>
        <ApplicationStatus app={latest} onOpenShop={onOpenShop} onApplyAgain={() => setApplyAgain(true)} />
        <button type="button" disabled={checking} onClick={() => void checkAgain()} className="mt-4 min-h-11 w-full text-[13px] font-semibold text-neutral-600 underline disabled:no-underline disabled:opacity-60">{checking ? "Checking…" : "Check again"}</button>
        {checkedAt && !checking && <p role="status" className="text-center text-[12.5px] text-neutral-500">No change yet · checked at {checkedAt.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", second: "2-digit" })}</p>}
      </Frame>
    );
  }
  return (
    <Frame title="Tell us about your shop" subtitle={say("Step 2 of 2 · DevEngine reviews every new shop before it goes live.")} onBack={onBack}>
      <BusinessStep me={me} initialPlan={initialPlan} onDone={() => setApplyAgain(false)} />
    </Frame>
  );
}

/** "Forgot password?" in API mode: a code by SMS or email + new password. */
export function ConnectedPasswordReset({ open, onClose }: { open: boolean; onClose: () => void }) {
  const session = useShopSession();
  const [f, setF] = useState({ phone: "", code: "", password: "" });
  const [sent, setSent] = useState<{ devCode?: string; via: "sms" | "email" } | null>(null);
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => { setF({ ...f, [k]: e.target.value }); setError(""); };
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
  const send = (via: "sms" | "email") => run(async () => { const r = await session.sendOtp(f.phone, "reset", via); setSent({ devCode: r.devCode, via }); });
  const close = () => { setF({ phone: "", code: "", password: "" }); setSent(null); setDone(false); setError(""); onClose(); };

  return (
    <Dialog
      open={open}
      onClose={close}
      title="Reset your password"
      footer={done ? <Button variant="primary" onClick={close}>Back to sign in</Button> : sent ? (
        <Button variant="primary" loading={busy} disabled={f.code.length !== 6 || f.password.length < 8} onClick={() => run(async () => { await session.resetPassword(f); setDone(true); })}>Save new password</Button>
      ) : (
        <>
          <Button variant="secondary" disabled={busy || !f.phone.trim()} onClick={() => send("email")}>Email me a code</Button>
          <Button variant="primary" loading={busy} disabled={!f.phone.trim()} onClick={() => send("sms")}>Send code by SMS</Button>
        </>
      )}
    >
      {done ? (
        <p className="text-[14px]">Your password was changed and you were signed out everywhere. Sign in with the new password.</p>
      ) : (
        <div className="space-y-4">
          <TextInput label="Mobile number" value={f.phone} onChange={set("phone")} inputMode="tel" disabled={!!sent} placeholder="01XXXXXXXXX" />
          {sent && (
            <>
              <TextInput label={sent.via === "email" ? "6-digit code from the email" : "6-digit code from SMS"} value={f.code} onChange={set("code")} inputMode="numeric" maxLength={6} autoComplete="one-time-code" />
              {sent.devCode && <p className="text-[12px] text-neutral-500">Development: your code is <span className="font-mono font-bold text-black">{sent.devCode}</span>.</p>}
              <TextInput label="New password" value={f.password} onChange={set("password")} type="password" autoComplete="new-password" hint="At least 8 characters." />
            </>
          )}
          {error && <Alert>{error}</Alert>}
        </div>
      )}
    </Dialog>
  );
}

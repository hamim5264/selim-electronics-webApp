import { Badge, Btn, Input } from "../ui/legacy/primitives";
import { DevEngineLogo } from "./brand";
import { PlanId, PlatformPlan, PlatformTenant, TenantModuleKey } from "../platform/platformState";
import { RegistrationJourneyPreview } from "./auth";
import { SelectField, Toggle } from "../ui/legacy/blocks";
import { saasPlans } from "./LandingPage";
import { useState } from "react";
import { brand, say } from "../brand";

export function SubscriptionCheckout({ initialPlan, onBack, onComplete }: { initialPlan: string; onBack: () => void; onComplete: (slug: string) => void }) {
  const [step, setStep] = useState(0);
  const [plan, setPlan] = useState(initialPlan);
  const [business, setBusiness] = useState({ name: "", owner: "", email: "", branch: "Main Store", slug: "my-business" });
  const [payment, setPayment] = useState("card");
  const steps = ["Plan", "Business", "Payment", "Review"];
  const selected = saasPlans.find(item => item.id === plan) || saasPlans[1];
  const next = () => step < 3 ? setStep(step + 1) : onComplete(business.slug || "my-business");
  return <main className="min-h-[100dvh] bg-slate-950 px-5 py-8 text-white sm:p-10"><div className="mx-auto max-w-[1100px]"><button onClick={step === 0 ? onBack : () => setStep(step - 1)} className="flex items-center gap-2 text-[13px] font-semibold text-slate-300 hover:text-white">← {step === 0 ? say("Back to DevEngine") : "Previous step"}</button><div className="mt-8 grid gap-10 lg:grid-cols-[0.8fr_1.2fr]"><aside className="pt-2"><DevEngineLogo tone="light" className="w-[220px]" /><div className="mt-12 text-[12px] font-bold uppercase tracking-[0.16em] text-cyan-300">{brand.short} onboarding</div><h1 className="mt-4 text-[clamp(2.8rem,5vw,4.6rem)] font-black leading-[1] tracking-[-0.03em]">Launch your retail workspace.</h1><p className="mt-5 max-w-md text-[16px] leading-relaxed text-slate-300">Set up your business, secure its own URL, select billing and activate a ready-to-configure POS workspace.</p><div className="mt-10 space-y-4">{steps.map((label, index) => <button key={label} onClick={() => index <= step && setStep(index)} className={`flex w-full items-center gap-3 text-left text-[13px] ${index === step ? "text-white" : index < step ? "text-cyan-300" : "text-slate-500"}`}><span className={`flex h-7 w-7 items-center justify-center rounded-full text-[11px] font-bold ${index === step ? "bg-cyan-400 text-slate-950" : index < step ? "bg-cyan-400/15 text-cyan-300" : "bg-white/10 text-slate-400"}`}>{index < step ? "✓" : index + 1}</span>{label}</button>)}</div><div className="mt-10 rounded-xl border border-white/10 bg-white/[0.05] p-4 text-[12px] leading-relaxed text-slate-300">Your subscription is managed by {brand.short}. Payment capture, invoices and production activation are represented here as a complete UI flow; secure provider processing is added with the backend.</div></aside><section className="rounded-[28px] bg-white p-6 text-slate-950 shadow-2xl sm:p-8"><div className="text-[12px] font-bold uppercase tracking-[0.15em] text-slate-500">Step {step + 1} of 4</div>{step === 0 && <><h2 className="mt-2 text-[28px] font-bold tracking-tight">Choose your plan</h2><p className="mt-2 text-[13px] text-slate-500">You can upgrade or add branch capacity later.</p><div className="mt-6 space-y-3">{saasPlans.map(item => <button key={item.id} onClick={() => setPlan(item.id)} className={`flex w-full items-center justify-between rounded-xl border p-4 text-left transition ${plan === item.id ? "border-slate-950 bg-slate-950 text-white" : "border-slate-200 hover:border-slate-400"}`}><span><span className="block text-[15px] font-bold">{item.name}</span><span className={`mt-1 block text-[12px] ${plan === item.id ? "text-white/70" : "text-slate-500"}`}>{item.locations}</span></span><span className="text-[15px] font-bold">{item.price}{item.price === "Custom" ? "" : "/mo"}</span></button>)}</div></>}{step === 1 && <><h2 className="mt-2 text-[28px] font-bold tracking-tight">Your business workspace</h2><p className="mt-2 text-[13px] text-slate-500">This creates an independent tenant boundary for your business.</p><div className="mt-6 grid gap-4 sm:grid-cols-2"><Input label="Business name" value={business.name} onChange={e => setBusiness({ ...business, name: e.target.value })} placeholder="Your retail business" /><Input label="Owner name" value={business.owner} onChange={e => setBusiness({ ...business, owner: e.target.value })} placeholder="Full name" /><Input label="Work email" type="email" value={business.email} onChange={e => setBusiness({ ...business, email: e.target.value })} placeholder="you@business.com" /><Input label="First branch" value={business.branch} onChange={e => setBusiness({ ...business, branch: e.target.value })} /><div className="sm:col-span-2"><Input label="Your workspace URL" value={business.slug} onChange={e => setBusiness({ ...business, slug: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "-") })} iconRight={<span className="text-[11px] text-slate-400">/login</span>} /><p className="mt-2 text-[11px] text-slate-500">Your staff will sign in at <span className="font-semibold text-slate-700">/{business.slug || "your-business"}/login</span>.</p></div></div></>}{step === 2 && <><h2 className="mt-2 text-[28px] font-bold tracking-tight">Payment details</h2><p className="mt-2 text-[13px] text-slate-500">No payment is charged during your 30-day trial.</p><div className="mt-6 grid gap-3 sm:grid-cols-3">{[{ id: "card", label: "Card" }, { id: "bkash", label: "bKash" }, { id: "bank", label: "Bank transfer" }].map(method => <button key={method.id} onClick={() => setPayment(method.id)} className={`rounded-xl border px-4 py-3 text-[13px] font-bold ${payment === method.id ? "border-slate-950 bg-slate-950 text-white" : "border-slate-200"}`}>{method.label}</button>)}</div><div className="mt-6 space-y-4 rounded-xl bg-slate-50 p-5"><Input label={payment === "card" ? "Card number" : payment === "bkash" ? "bKash number" : "Bank account reference"} placeholder={payment === "card" ? "4242 4242 4242 4242" : "Enter payment account"} /><div className="grid grid-cols-2 gap-4"><Input label="Billing name" placeholder="Business owner" /><Input label="Billing address" placeholder="Dhaka, Bangladesh" /></div></div><label className="mt-5 flex gap-3 text-[12px] leading-relaxed text-slate-600"><input type="checkbox" className="mt-0.5" defaultChecked />I authorise {brand.short} to charge the selected plan after the trial unless I cancel before renewal.</label></>}{step === 3 && <><h2 className="mt-2 text-[28px] font-bold tracking-tight">Review and activate</h2><div className="mt-6 space-y-3 rounded-xl bg-slate-50 p-5 text-[13px]"><div className="flex justify-between"><span className="text-slate-500">Plan</span><span className="font-bold">{selected.name} · {selected.price}{selected.price === "Custom" ? "" : "/month"}</span></div><div className="flex justify-between"><span className="text-slate-500">Business</span><span className="font-bold">{business.name || "Your retail business"}</span></div><div className="flex justify-between"><span className="text-slate-500">Workspace URL</span><span className="font-bold">/{business.slug || "my-business"}/login</span></div><div className="flex justify-between"><span className="text-slate-500">Payment method</span><span className="font-bold capitalize">{payment}</span></div></div><div className="mt-5 rounded-xl border border-cyan-200 bg-cyan-50 p-4 text-[12px] leading-relaxed text-cyan-900"><span className="font-bold">Trial starts today.</span> You will receive an invoice and activation email before any plan payment is collected.</div></>}</section></div><div className="mx-auto mt-6 flex max-w-[660px] justify-end"><button onClick={next} className="rounded-xl bg-cyan-400 px-6 py-3.5 text-[14px] font-bold text-slate-950 transition hover:bg-cyan-300">{step === 3 ? "Activate workspace →" : "Continue →"}</button></div></div></main>;
}

export function StartTrialPage({
  onBack,
  onContinue,
  livePlans,
  onRegisterTenant,
}: {
  onBack: () => void;
  onContinue: (slug: string) => void;
  livePlans?: PlatformPlan[];
  onRegisterTenant?: (tenant: PlatformTenant) => void;
}) {
  const initialPlan = new URLSearchParams(window.location.search).get("plan") || "growth";
  const [plan] = useState(initialPlan);
  return (
    <BusinessRegistrationWizard
      initialPlan={plan}
      onBack={onBack}
      onComplete={onContinue}
      livePlans={livePlans}
      onRegisterTenant={onRegisterTenant}
    />
  );
}

export function BusinessRegistrationWizard({
  initialPlan,
  onBack,
  onComplete,
  livePlans,
  onRegisterTenant,
}: {
  initialPlan: string;
  onBack: () => void;
  onComplete: (slug: string) => void;
  livePlans?: PlatformPlan[];
  onRegisterTenant?: (tenant: PlatformTenant) => void;
}) {
  const [step, setStep] = useState(0);
  const [submitted, setSubmitted] = useState(false);
  const [plan, setPlan] = useState(initialPlan);
  const [payment, setPayment] = useState("trial");
  const [business, setBusiness] = useState({
    name: "",
    legalName: "",
    owner: "",
    email: "",
    phone: "",
    entity: "sole-proprietorship",
    country: "Bangladesh",
    currency: "BDT",
    branch: "Main Store",
    address: "",
    slug: "my-business",
    tradeLicense: "",
    taxId: "",
    vatBin: "",
    incorporationNumber: "",
    billingContact: "",
    billingEmail: "",
    paymentReference: "",
    billingAddress: "",
  });
  const [docChecklist, setDocChecklist] = useState({
    ownerId: true,
    tradeLicense: false,
    addressProof: false,
    taxCert: false,
  });
  const [authorizedConfirmed, setAuthorizedConfirmed] = useState(true);
  const steps = ["Plan", "Account", "Business", "Compliance", "Billing", "Review"];
  const activePlanPool = livePlans && livePlans.length ? livePlans : saasPlans.map(item => ({
    id: item.id as PlanId,
    name: item.name,
    price: item.price,
    priceNumeric: item.price === "৳ 499" ? 499 : item.price === "৳ 999" ? 999 : 5000,
    note: item.note,
    locations: item.locations,
    locationsCap: "3",
    registersCap: "8",
    staffCap: "10",
    support: "Priority",
    features: item.features,
    includedModules: ["posCheckout", "customerCredit", "supplierPayables", "sslcommerzOnline"] as TenantModuleKey[],
  }));
  const selected = activePlanPool.find(item => item.id === plan) || activePlanPool[1] || activePlanPool[0];
  const setField = (field: keyof typeof business, value: string) => setBusiness(current => ({ ...current, [field]: value }));
  const advance = () => {
    if (step < steps.length - 1) {
      setStep(step + 1);
      return;
    }
    if (onRegisterTenant) {
      const cleanSlug = (business.slug || "my-business").toLowerCase().replace(/[^a-z0-9-]/g, "-");
      const planName = selected.name;
      const maxBranches = planName === "Sodagor" ? 25 : planName === "Gonj" ? 2 : 1;
      const maxRegisters = planName === "Sodagor" ? 50 : planName === "Gonj" ? 4 : 2;
      const maxStaff = planName === "Sodagor" ? 120 : planName === "Gonj" ? 15 : 5;
      onRegisterTenant({
        id: `${cleanSlug}-${Date.now().toString().slice(-4)}`,
        name: business.name.trim() || "New Retail Business",
        slug: cleanSlug,
        owner: business.owner.trim() || "Workspace Owner",
        email: business.email.trim() || `owner@${cleanSlug}.com`,
        phone: business.phone.trim() || "+880 1700 000000",
        city: business.address.trim() || "Dhaka",
        country: business.country || "Bangladesh",
        entityType: business.entity || "sole-proprietorship",
        tradeLicense: business.tradeLicense.trim() || "Pending submission",
        vatBin: business.vatBin.trim() || "Pending submission",
        registration: {
          legalName: business.legalName.trim() || business.name.trim() || "Not provided",
          currency: business.currency || "BDT",
          firstBranchName: business.branch.trim() || "Main Store",
          businessAddress: business.address.trim() || "Not provided",
          taxId: business.taxId.trim() || "Not provided",
          incorporationNumber: business.incorporationNumber.trim() || "Not provided",
          billingMethod: payment,
          billingContact: business.billingContact.trim() || business.owner.trim() || "Not provided",
          billingEmail: business.billingEmail.trim() || business.email.trim() || "Not provided",
          paymentReference: business.paymentReference.trim() || (payment === "trial" ? "30-day Free Trial" : "Pending capture"),
          billingAddress: business.billingAddress.trim() || business.address.trim() || "Not provided",
          submittedAt: new Date().toLocaleString(),
          authorizedConfirmed,
        },
        plan: planName,
        status: payment === "trial" ? "Trialing" : "Pending",
        verification: "Awaiting review",
        verificationNote: `Registered via /signup (${payment} billing preference).`,
        docs: {
          ownerId: docChecklist.ownerId,
          tradeLicense: docChecklist.tradeLicense || Boolean(business.tradeLicense.trim()),
          addressProof: docChecklist.addressProof || Boolean(business.address.trim()),
          taxCert: docChecklist.taxCert || Boolean(business.vatBin.trim() || business.taxId.trim()),
        },
        branches: 1,
        maxBranches,
        registers: 1,
        maxRegisters,
        staff: 1,
        maxStaff,
        skusCount: 0,
        monthlySalesBdt: 0,
        onlineOrdersCount: 0,
        mrr: selected.price === "Custom" ? "৳ 5,000" : selected.price,
        mrrNumeric: selected.priceNumeric || 0,
        access: false,
        maintenance: false,
        joinedAt: "Just now",
        modules: {
          posCheckout: true,
          multiBranch: planName !== "Haat",
          storefront: planName !== "Haat",
          delivery: planName !== "Haat",
          supplierPayables: true,
          customerCredit: true,
          advancedReports: planName === "Sodagor",
          guestAppAddon: false,
          sslcommerzOnline: true,
        },
        policy: {
          allowNegativeStock: false,
          requireAdjustmentApproval: true,
          allowCustomerDue: true,
          enforceTwoStepStaff: planName !== "Haat",
          invoicePrefix: `${cleanSlug.slice(0, 3).toUpperCase()}-2026`,
          lowStockThreshold: 5,
        },
      });
    }
    setSubmitted(true);
  };
  if (submitted) return <main className="min-h-[100dvh] bg-slate-950 px-5 py-10 text-white"><div className="mx-auto flex min-h-[80dvh] max-w-[680px] items-center"><section className="w-full rounded-[30px] bg-white p-8 text-slate-950 shadow-2xl sm:p-12"><div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-red-600 text-[24px] font-black text-white">✓</div><div className="mt-7 text-[12px] font-bold uppercase tracking-[0.16em] text-red-600">Registration submitted</div><h1 className="mt-3 text-[clamp(2.3rem,5vw,4rem)] font-black leading-[1] tracking-[-0.03em]">Your workspace is pending verification.</h1><p className="mt-5 max-w-xl text-[16px] leading-relaxed text-slate-600">{brand.name} Super Admin will review your business profile, ownership declaration and compliance information before activating <strong>/{business.slug || "my-business"}/login</strong>.</p><div className="mt-7 grid gap-3 sm:grid-cols-3">{["Business profile received", "Compliance review pending", "Activation email to follow"].map((item, index) => <div key={item} className="rounded-xl bg-slate-50 p-4 text-[12px] font-semibold text-slate-700"><span className="mb-2 flex h-6 w-6 items-center justify-center rounded-full bg-slate-950 text-[10px] text-white">{index + 1}</span>{item}</div>)}</div><button onClick={() => onComplete(business.slug || "my-business")} className="mt-8 w-full rounded-xl bg-slate-950 px-5 py-3.5 text-[14px] font-bold text-white transition hover:bg-red-700">Go to workspace sign in →</button></section></div></main>;
  return <main className="min-h-[100dvh] bg-slate-950 px-5 py-8 text-white sm:p-10"><div className="mx-auto max-w-[1140px]"><button onClick={step === 0 ? onBack : () => setStep(step - 1)} className="flex items-center gap-2 text-[13px] font-semibold text-slate-300 transition hover:text-white">← {step === 0 ? say("Back to DevEngine POS") : "Previous step"}</button><div className="mt-8 grid gap-10 lg:grid-cols-[0.78fr_1.22fr]"><aside className="pt-2"><DevEngineLogo tone="light" className="w-[220px]" /><RegistrationJourneyPreview /><div className="mt-8 text-[12px] font-bold uppercase tracking-[0.16em] text-slate-300">Your {brand.name} launch</div><h1 className="mt-4 text-[clamp(2.8rem,5vw,4.6rem)] font-black leading-[1] tracking-[-0.03em]">Build the system your business grows into.</h1><p className="mt-5 max-w-md text-[16px] leading-relaxed text-slate-300">Create your independent business workspace, reserve its private URL, configure the first branch and submit the information needed to operate with confidence.</p><div className="mt-10 space-y-3">{steps.map((label, index) => <button key={label} onClick={() => index <= step && setStep(index)} className={`flex w-full items-center gap-3 text-left text-[13px] ${index === step ? "text-white" : index < step ? "text-red-300" : "text-slate-500"}`}><span className={`flex h-7 w-7 items-center justify-center rounded-full text-[11px] font-bold ${index === step ? "bg-red-500 text-white" : index < step ? "bg-red-500/20 text-red-200" : "bg-white/10 text-slate-400"}`}>{index < step ? "✓" : index + 1}</span>{label}</button>)}</div><div className="mt-10 rounded-xl border border-white/10 bg-white/[0.05] p-4 text-[12px] leading-relaxed text-slate-300">Country-specific legal requirements differ. This registration records the information your {brand.name} Super Admin needs to review; it does not replace legal, tax, licensing or payment-provider advice.</div></aside><section className="rounded-[28px] bg-white p-6 text-slate-950 shadow-2xl sm:p-8"><div className="text-[12px] font-bold uppercase tracking-[0.15em] text-slate-500">Step {step + 1} of {steps.length} · {steps[step]}</div>{step === 0 && <><h2 className="mt-2 text-[28px] font-bold tracking-tight">Choose your plan</h2><p className="mt-2 text-[13px] text-slate-500">Choose the capacity that fits your operation today. You can request changes after verification.</p><div className="mt-6 space-y-3">{activePlanPool.map(item => <button key={item.id} onClick={() => setPlan(item.id)} className={`flex w-full items-center justify-between rounded-xl border p-4 text-left transition ${plan === item.id ? "border-red-700 bg-red-700 text-white" : "border-slate-200 hover:border-slate-400"}`}><span><span className="block text-[15px] font-bold">{item.name}</span><span className={`mt-1 block text-[12px] ${plan === item.id ? "text-white/75" : "text-slate-500"}`}>{item.locations}</span></span><span className="text-[15px] font-bold">{item.price}{item.price === "Custom" ? "" : "/mo"}</span></button>)}</div></>}{step === 1 && <><h2 className="mt-2 text-[28px] font-bold tracking-tight">Account owner</h2><p className="mt-2 text-[13px] text-slate-500">This person will be the initial authorised workspace owner.</p><div className="mt-6 grid gap-4 sm:grid-cols-2"><Input label="Full legal name" value={business.owner} onChange={event => setField("owner", event.target.value)} placeholder="As shown on ID" /><Input label="Work email" value={business.email} onChange={event => setField("email", event.target.value)} type="email" placeholder="owner@business.com" /><Input label="Mobile number" value={business.phone} onChange={event => setField("phone", event.target.value)} placeholder="With country code" /><SelectField label="Country / region" value={business.country} onChange={value => setField("country", value)} options={[{ value: "Bangladesh", label: "Bangladesh" }, { value: "Other", label: "Other / configure later" }]} /></div><label className="mt-5 flex gap-3 text-[12px] leading-relaxed text-slate-600"><input type="checkbox" className="mt-0.5" defaultChecked />I confirm I am authorised to create this business account and accept platform communications about its setup.</label></>}{step === 2 && <><h2 className="mt-2 text-[28px] font-bold tracking-tight">Business and first location</h2><p className="mt-2 text-[13px] text-slate-500">Your organisation gets a private data boundary and a unique sign-in address.</p><div className="mt-6 grid gap-4 sm:grid-cols-2"><Input label="Trading / display name" value={business.name} onChange={event => setField("name", event.target.value)} placeholder="Your retail business" /><Input label="Registered legal name" value={business.legalName} onChange={event => setField("legalName", event.target.value)} placeholder="If different" /><SelectField label="Entity type" value={business.entity} onChange={value => setField("entity", value)} options={[{ value: "sole-proprietorship", label: "Sole proprietorship" }, { value: "partnership", label: "Partnership" }, { value: "limited-company", label: "Limited company" }, { value: "other", label: "Other legal entity" }]} /><SelectField label="Operating currency" value={business.currency} onChange={value => setField("currency", value)} options={[{ value: "BDT", label: "Bangladeshi Taka (BDT)" }, { value: "USD", label: "US Dollar (USD)" }, { value: "Other", label: "Other / configure later" }]} /><Input label="First branch / store name" value={business.branch} onChange={event => setField("branch", event.target.value)} /><Input label="Business address" value={business.address} onChange={event => setField("address", event.target.value)} placeholder="Street, city, country" /><div className="sm:col-span-2"><Input label="Choose your workspace URL" value={business.slug} onChange={event => setField("slug", event.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "-"))} iconRight={<span className="text-[11px] text-slate-400">/login</span>} /><p className="mt-2 text-[11px] text-slate-500">Employees will use <span className="font-semibold text-slate-700">/{business.slug || "your-business"}/login</span> to access this workspace.</p></div></div></>}{step === 3 && <><h2 className="mt-2 text-[28px] font-bold tracking-tight">Compliance and verification</h2><p className="mt-2 text-[13px] leading-relaxed text-slate-500">Provide identifiers and documents applicable to your jurisdiction. Required fields and approval rules are configured by {brand.name} Super Admin.</p><div className="mt-6 grid gap-4 sm:grid-cols-2"><Input label="Trade / operating licence number" value={business.tradeLicense} onChange={event => setField("tradeLicense", event.target.value)} placeholder="If applicable" /><Input label="Taxpayer / tax ID" value={business.taxId} onChange={event => setField("taxId", event.target.value)} placeholder="If applicable" /><Input label="VAT / sales-tax registration" value={business.vatBin} onChange={event => setField("vatBin", event.target.value)} placeholder="If applicable" /><Input label="Registration / incorporation number" value={business.incorporationNumber} onChange={event => setField("incorporationNumber", event.target.value)} placeholder="If applicable" /></div><div className="mt-5 rounded-xl border border-dashed border-slate-300 bg-slate-50 p-5"><div className="text-[13px] font-semibold">Document checklist</div><p className="mt-1 text-[12px] leading-relaxed text-slate-500">In production, Super Admin can require ownership ID, proof of business address, registration certificates, licence records and tax/VAT documentation based on country, entity type and industry.</p><div className="mt-4 grid gap-2 sm:grid-cols-2">{([{ key: "ownerId", label: "Owner identity document" }, { key: "tradeLicense", label: "Business registration / licence" }, { key: "addressProof", label: "Proof of operating address" }, { key: "taxCert", label: "Tax or VAT certificate" }] as const).map(item => <label key={item.key} className="flex cursor-pointer items-center gap-2 rounded-lg bg-white px-3 py-2.5 text-[12px] font-medium text-slate-700"><input type="checkbox" checked={docChecklist[item.key]} onChange={e => setDocChecklist(prev => ({ ...prev, [item.key]: e.target.checked }))} />{item.label}</label>)}</div></div><label className="mt-5 flex cursor-pointer gap-3 text-[12px] leading-relaxed text-slate-600"><input type="checkbox" checked={authorizedConfirmed} onChange={e => setAuthorizedConfirmed(e.target.checked)} className="mt-0.5" />I confirm this information is accurate and I am authorised to submit it for account verification.</label></>}{step === 4 && <><h2 className="mt-2 text-[28px] font-bold tracking-tight">Trial and billing</h2><p className="mt-2 text-[13px] text-slate-500">Start a 30-day trial or set up a payment method for post-approval billing. No charge is captured in this UI preview.</p><div className="mt-6 grid gap-3 sm:grid-cols-2">{[{ id: "trial", label: "Start free trial", detail: "No payment today" }, { id: "card", label: "Add card", detail: "Billing after trial" }, { id: "bank", label: "Bank transfer", detail: "Invoice / sales approval" }, { id: "mobile", label: "Mobile wallet", detail: "Availability by market" }].map(method => <button key={method.id} onClick={() => setPayment(method.id)} className={`rounded-xl border p-4 text-left transition ${payment === method.id ? "border-red-700 bg-red-50" : "border-slate-200 hover:border-slate-400"}`}><div className="text-[13px] font-bold">{method.label}</div><div className="mt-1 text-[11px] text-slate-500">{method.detail}</div></button>)}</div>{payment !== "trial" && <div className="mt-5 grid gap-4 rounded-xl bg-slate-50 p-5 sm:grid-cols-2"><Input label="Billing contact" value={business.billingContact} onChange={event => setField("billingContact", event.target.value)} placeholder="Name on payment method" /><Input label="Billing email" value={business.billingEmail} onChange={event => setField("billingEmail", event.target.value)} placeholder="billing@business.com" /><Input label="Payment reference" value={business.paymentReference} onChange={event => setField("paymentReference", event.target.value)} placeholder="Secure provider added in backend" /><Input label="Billing address" value={business.billingAddress} onChange={event => setField("billingAddress", event.target.value)} placeholder="Street, city, country" /></div>}<label className="mt-5 flex gap-3 text-[12px] leading-relaxed text-slate-600"><input type="checkbox" className="mt-0.5" defaultChecked />I accept the selected plan, billing terms and authorise {brand.name} to contact me about subscription setup.</label></>}{step === 5 && <><h2 className="mt-2 text-[28px] font-bold tracking-tight">Review and submit</h2><p className="mt-2 text-[13px] text-slate-500">Your account is created as pending until {brand.name} Super Admin completes the verification review.</p><div className="mt-6 space-y-3 rounded-xl bg-slate-50 p-5 text-[13px]"><div className="flex justify-between gap-5"><span className="text-slate-500">Plan</span><span className="text-right font-bold">{selected.name} · {selected.price}{selected.price === "Custom" ? "" : "/month"}</span></div><div className="flex justify-between gap-5"><span className="text-slate-500">Business</span><span className="text-right font-bold">{business.name || "Your retail business"}</span></div><div className="flex justify-between gap-5"><span className="text-slate-500">First location</span><span className="text-right font-bold">{business.branch}</span></div><div className="flex justify-between gap-5"><span className="text-slate-500">Workspace sign-in</span><span className="text-right font-bold">/{business.slug || "my-business"}/login</span></div><div className="flex justify-between gap-5"><span className="text-slate-500">Activation</span><span className="text-right font-bold text-amber-700">Super Admin review required</span></div></div><div className="mt-5 rounded-xl border border-amber-200 bg-amber-50 p-4 text-[12px] leading-relaxed text-amber-900"><span className="font-bold">Verification requirement:</span> the workspace remains restricted until a {brand.name} Super Admin validates the submitted business information and enables access.</div></>}</section></div><div className="mx-auto mt-6 flex max-w-[720px] justify-end"><button onClick={advance} className="rounded-xl bg-red-600 px-6 py-3.5 text-[14px] font-bold text-white shadow-lg shadow-red-900/20 transition hover:bg-red-700">{step === steps.length - 1 ? "Submit for verification →" : "Continue →"}</button></div></div></main>;
}

export function VerificationQueue({ onBack }: { onBack: () => void }) {
  const [requests, setRequests] = useState([{ id: "ORG-1048", business: "Urban Mart", owner: "A. Hasan", country: "Bangladesh", plan: "Gonj", status: "Awaiting review" }, { id: "ORG-1047", business: "Nova Homeware", owner: "N. Rahman", country: "Bangladesh", plan: "Sodagor", status: "Documents requested" }, { id: "ORG-1046", business: "Bengal Lifestyle", owner: "M. Alam", country: "Bangladesh", plan: "Haat", status: "Awaiting review" }]);
  const [notice, setNotice] = useState("");
  const update = (id: string, status: string) => { setRequests(items => items.map(item => item.id === id ? { ...item, status } : item)); setNotice(status === "Active" ? "Business activated. Workspace sign-in is now enabled." : "Verification update saved and recorded for Super Admin review."); };
  return <div className="min-h-[100dvh] bg-[#fafafa] p-6 text-slate-950"><div className="mx-auto max-w-[1180px]"><button onClick={onBack} className="text-[13px] font-semibold text-slate-600 hover:text-slate-950">← Back to Super Admin</button><div className="mt-5 flex flex-wrap items-end justify-between gap-4"><div><div className="text-[11px] font-bold uppercase tracking-[0.14em] text-red-600">{brand.name} platform</div><h1 className="mt-1 text-[28px] font-bold tracking-tight">Business verification queue</h1><p className="mt-1 text-[13px] text-slate-500">Approve, request documents from, or restrict pending organisation registrations. This is not available to tenant admins.</p></div><Badge variant="warning" dot>{requests.filter(item => item.status !== "Active").length} pending</Badge></div>{notice && <div className="mt-5 flex items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-[13px] text-emerald-800"><span>{notice}</span><button onClick={() => setNotice("")}>×</button></div>}<div className="mt-6 grid gap-5 lg:grid-cols-[1fr_310px]"><section className="overflow-hidden rounded-xl border border-slate-200 bg-white"><div className="grid grid-cols-[1.25fr_0.7fr_0.55fr_0.65fr] gap-3 border-b border-slate-200 bg-slate-50 px-5 py-3 text-[10px] font-bold uppercase tracking-[0.12em] text-slate-500"><span>Business / owner</span><span>Jurisdiction</span><span>Plan</span><span>Status</span></div>{requests.map(request => <div key={request.id} className="border-b border-slate-100 px-5 py-4 last:border-0"><div className="grid grid-cols-[1.25fr_0.7fr_0.55fr_0.65fr] gap-3 text-[13px]"><span><span className="block font-semibold">{request.business}</span><span className="mt-1 block text-[11px] text-slate-500">{request.id} · Owner: {request.owner}</span></span><span className="text-slate-600">{request.country}</span><span className="text-slate-600">{request.plan}</span><span><Badge variant={request.status === "Active" ? "success" : request.status === "Documents requested" ? "warning" : "info"}>{request.status}</Badge></span></div>{request.status !== "Active" && <div className="mt-4 flex flex-wrap gap-2"><Btn size="sm" onClick={() => update(request.id, "Active")}>Approve & activate</Btn><Btn size="sm" variant="secondary" onClick={() => update(request.id, "Documents requested")}>Request documents</Btn><Btn size="sm" variant="ghost" onClick={() => update(request.id, "Restricted")}>Restrict</Btn></div>}</div>)}</section><aside className="rounded-xl border border-slate-200 bg-white p-5"><div className="text-[11px] font-bold uppercase tracking-[0.14em] text-slate-500">Verification policy</div><h2 className="mt-2 text-[18px] font-bold">Platform controls</h2><div className="mt-5 space-y-4"><SettingsRow label="Manual activation" sub="Require Super Admin approval before workspace access"><Toggle checked={true} onChange={value => setNotice(value ? "Manual activation enabled." : "Manual activation disabled in UI preview.")} /></SettingsRow><SettingsRow label="Business documents" sub="Collect required files by country and entity type"><Toggle checked={true} onChange={value => setNotice(value ? "Document collection enabled." : "Document collection disabled in UI preview.")} /></SettingsRow><SettingsRow label="Payment review" sub="Hold paid subscription activation until verified"><Toggle checked={true} onChange={value => setNotice(value ? "Payment review enabled." : "Payment review disabled in UI preview.")} /></SettingsRow></div><div className="mt-6 rounded-xl bg-red-50 p-4 text-[12px] leading-relaxed text-red-900">Production implementation should use country-specific requirements, encrypted document storage, role-restricted review and a complete audit trail.</div></aside></div></div></div>;
}

export function PublicSiteManager({ onBack }: { onBack: () => void }) {
  const [section, setSection] = useState("Privacy policy");
  const [title, setTitle] = useState("Privacy built into the platform.");
  const [notice, setNotice] = useState("");
  const sections = ["Hero & navigation", "Product & multi-location", "Pricing & subscription journey", "Buyer app showcase", "Trusted brands", "Trusted buyers", "About", "Journal", "Contact", "Support centre", "Privacy policy", "Terms of service", "Cookie notice", "Accessibility", "Footer & app add-on"];
  return <div className="min-h-[100dvh] bg-[#fafafa] p-6 text-slate-950"><div className="mx-auto max-w-[1180px]"><button onClick={onBack} className="text-[13px] font-semibold text-slate-600 hover:text-slate-950">← Back to Super Admin</button><div className="mt-5 flex flex-wrap items-end justify-between gap-4"><div><div className="text-[11px] font-bold uppercase tracking-[0.14em] text-cyan-700">{brand.name} platform</div><h1 className="mt-1 text-[28px] font-bold tracking-tight">Website content manager</h1><p className="mt-1 text-[13px] text-slate-500">Manage every public footer link, legal page, contact message and customer-app promotion from Super Admin.</p></div><button onClick={() => setNotice("Public-site content saved in this UI preview.")} className="rounded-lg bg-slate-950 px-4 py-2.5 text-[13px] font-bold text-white">Save public content</button></div>{notice && <div className="mt-5 flex items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-[13px] text-emerald-800"><span>{notice}</span><button onClick={() => setNotice("")}>×</button></div>}<div className="mt-6 grid gap-5 lg:grid-cols-[250px_1fr]"><aside className="rounded-xl border border-slate-200 bg-white p-3">{sections.map(item => <button key={item} onClick={() => { setSection(item); setTitle(item === "Footer & app add-on" ? "Your branded customer app" : item === "Privacy policy" ? "Privacy built into the platform." : say(`${item} for DevEngine POS`)); }} className={`w-full rounded-lg px-3 py-2.5 text-left text-[13px] font-medium ${section === item ? "bg-slate-950 text-white" : "text-slate-600 hover:bg-slate-100"}`}>{item}</button>)}</aside><section className="rounded-xl border border-slate-200 bg-white p-6"><div className="flex items-center justify-between"><div><div className="text-[11px] font-bold uppercase tracking-[0.14em] text-slate-500">Editing</div><h2 className="mt-1 text-[19px] font-bold">{section}</h2></div><Badge variant="info">Public page</Badge></div><div className="mt-6 space-y-5"><Input label="Navigation / footer label" value={section} onChange={e => setSection(e.target.value)} /><Input label="Page headline" value={title} onChange={e => setTitle(e.target.value)} /><div><label className="mb-1.5 block text-[13px] font-medium">Lead message</label><textarea defaultValue={say("DevEngine POS provides secure, scalable software for independent retail businesses and their teams.")} rows={4} className="w-full rounded-lg border border-slate-200 px-3 py-2.5 text-[13px] outline-none focus:border-slate-950" /></div>{section === "Footer & app add-on" && <div className="grid gap-4 sm:grid-cols-2"><Input label="Google Play app link" placeholder="https://play.google.com/..." /><Input label="App Store app link" placeholder="https://apps.apple.com/..." /><Input label="Customer-app add-on price" defaultValue="৳ 1,500 / month" /><Input label="Unavailable button message" defaultValue="Available after your add-on is activated." /></div>}<div className="rounded-xl bg-slate-50 p-4"><div className="text-[12px] font-bold">Live page preview</div><div className="mt-3 text-[11px] font-bold uppercase tracking-[0.14em] text-cyan-700">{brand.name}</div><div className="mt-2 text-[24px] font-black tracking-tight">{title}</div><p className="mt-2 text-[13px] text-slate-600">Changes will publish to the selected public footer-linked page after Save is connected to the backend.</p></div></div></section></div></div></div>;
}


function SettingsRow({ label, sub, children }: { label: string; sub?: string; children: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-8">
      <div className="shrink-0"><div className="text-[13px] font-medium text-[var(--foreground)]">{label}</div>{sub && <div className="text-[11px] text-[var(--muted-foreground)] mt-0.5">{sub}</div>}</div>
      <div className="flex-1 max-w-xs text-right">{children}</div>
    </div>
  );
}

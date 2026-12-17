// Plan and billing, honest by design (docs/phase-G §3.1): clear price and renewal, every limit's usage,
// upgrade now with a proration preview, downgrade at renewal after a usage check, auto-renew off by default
// with explicit consent, a visible cancel button with no dark patterns.
import { say } from "../../brand";
import { useMemo, useState } from "react";
import { mockNow, mockStore, useMockDb } from "../../data/mock/store";
import type { PlanVersion, PlatformInvoice } from "../../data/types";
import { LIMITS, LIMITS_BN, useEntitlement, type LimitKey } from "../../entitlements";
import { LifecycleBanner, UsagePanel } from "../../entitlements/ui";
import { useLocale } from "../../i18n";
import Button from "../../ui/Button";
import { StatusBadge } from "../../ui/Display";
import { Select, TextInput } from "../../ui/Form";
import Icon from "../../ui/Icon";
import { Dialog } from "../../ui/Sheet";
import { useConfirm } from "../../ui/Confirm";
import { useToast } from "../../ui/Toast";
import { changePlan, setTenantAddon } from "../../workspace/actions";
import { couponDiscount, couponProblem, downgradeBlockers, prorate } from "../../workspace/logic";
import { useActor, useCan } from "../access";
import { Card, Page, printNode } from "../kit";
import { NoAccess } from "../settings";
import { brand } from "../../brand";

export const CONSENT_VERSION = "auto-renew-v1";
const DAY = 86400000;

export default function BillingPage() {
  const { tr, bn, money, date, num } = useLocale();
  const ent = useEntitlement();
  const { tenant, plan, planVersion } = ent;
  const can = useCan();
  const { member } = useActor();
  const toast = useToast();
  const confirm = useConfirm();
  const db = useMockDb(d => d);
  const manage = can("billing.manage");
  const [compare, setCompare] = useState<PlanVersion | null>(null);
  const [consent, setConsent] = useState(false);
  const [consentOpen, setConsentOpen] = useState(false);
  const [cancel, setCancel] = useState<{ step: 1 | 2; reason: string } | null>(null);
  const [coupon, setCoupon] = useState("");
  const [pay, setPay] = useState(false);
  if (!can("billing.view")) return <NoAccess />;

  const latest = (planId: string) => db.planVersions.filter(v => v.planId === planId).sort((a, b) => b.version - a.version)[0];
  const allowed = db.platform.upgradeRules[plan?.id ?? ""] ?? [];
  const plans = db.plans.filter(p => p.visibility === "public" && !p.archivedAt).sort((a, b) => a.sort - b.sort);
  const yearly = tenant.billingCycle === "year";
  const price = (v?: PlanVersion) => (v ? (yearly ? v.priceYear : v.priceMonth) : 0);
  const now = mockNow();
  const periodEnd = tenant.currentPeriodEnd ?? tenant.trialEndsAt ?? null;
  const daysLeft = periodEnd ? Math.max(0, Math.ceil((new Date(periodEnd).getTime() - now.getTime()) / DAY)) : 30;
  const pending = db.planVersions.find(v => v.id === tenant.pendingPlanVersionId);
  const invoices = db.platform.invoices.filter(i => i.tenantId === tenant.id).sort((a, b) => b.periodStart.localeCompare(a.periodStart));
  const addons = db.addons.filter(a => !a.archived && (!a.allowedPlanIds?.length || a.allowedPlanIds.includes(plan?.id ?? "")));
  const appliedCoupon = db.platform.coupons.find(c => c.code === tenant.couponCode);
  const nextAmount = price(pending ?? planVersion) - (appliedCoupon ? couponDiscount(appliedCoupon, price(pending ?? planVersion)) : 0);
  const STATUS: Record<string, string> = { trialing: tr("Trial", "ট্রায়াল"), active: tr("Active", "সক্রিয়"), past_due: tr("Payment due", "পেমেন্ট বাকি"), restricted: tr("Read-only", "শুধু দেখা"), suspended: tr("Suspended", "স্থগিত"), pending_review: tr("Under review", "পর্যালোচনায়") };
  const set = (fn: (t: typeof tenant) => typeof tenant) => mockStore.updateTenant(tenant.slug, fn);

  const applyCoupon = () => {
    const c = db.platform.coupons.find(x => x.code.toLowerCase() === coupon.trim().toLowerCase());
    const problem = !c ? tr("No coupon with that code", "এই কোডের কোনো কুপন নেই") : couponProblem(c, plan?.id ?? "", now);
    if (problem) { toast(problem, "error"); return; }
    set(t => ({ ...t, couponCode: c!.code })); setCoupon("");
    toast(tr(`${c!.code} applied to your next payment`, `${c!.code} পরের পেমেন্টে প্রযোজ্য`));
  };
  const turnOnAutoRenew = () => {
    set(t => ({ ...t, autoRenew: true, autoRenewConsent: { at: new Date().toISOString(), textVersion: CONSENT_VERSION, by: member.name } }));
    setConsentOpen(false); setConsent(false);
    toast(tr("Auto-renew is on. Turn it off any time.", "অটো-রিনিউ চালু। যেকোনো সময় বন্ধ করতে পারবেন।"));
  };
  const printInvoice = (i: PlatformInvoice) => printNode(
    <div className="bg-white p-10 text-[12px] text-black" style={{ width: "210mm" }}>
      <div className="flex justify-between"><div><b className="text-[18px]">{brand.name}</b><div>{db.platform.settings.general.supportEmail}</div><div>BIN {db.platform.settings.tax.bin}</div></div><div className="text-right"><b className="text-[16px]">Invoice {i.number}</b><div>{date(i.periodStart)} – {date(i.periodEnd)}</div><div>Status: {i.status}</div></div></div>
      <div className="mt-6"><b>Billed to</b><div>{tenant.name}</div><div>{tenant.ownerName} · {tenant.ownerPhone}</div></div>
      <table className="mt-6 w-full border-collapse"><tbody>
        {i.lines.map((l, k) => <tr key={k} className="border-b border-neutral-300"><td className="py-1.5">{l.label}</td><td className="py-1.5 text-right">{money(l.amount)}</td></tr>)}
        {i.discount > 0 && <tr><td className="py-1">Discount</td><td className="text-right">-{money(i.discount)}</td></tr>}
        <tr><td className="py-1">VAT</td><td className="text-right">{money(i.vat)}</td></tr>
        <tr className="font-bold"><td className="py-2">Total</td><td className="text-right">{money(i.total)}</td></tr>
      </tbody></table>
    </div>, "A4", "12mm");

  return (
    <Page title={tr("Plan and billing", "প্ল্যান ও বিল")} subtitle={tr("We never make sales calls. Need help? WhatsApp us.", "আমরা কখনো বিক্রির জন্য ফোন করি না। সাহায্য লাগলে হোয়াটসঅ্যাপ করুন।")}
      actions={<Button variant="secondary" icon="phone" onClick={() => window.open(`https://wa.me/${db.platform.settings.general.supportWhatsapp.replace(/\D/g, "")}`, "_blank")}>WhatsApp</Button>}>
      <LifecycleBanner />
      {!manage && <p className="rounded-xl border border-neutral-200 bg-neutral-50 px-4 py-2.5 text-[13px] text-neutral-700">{tr("Only the owner can change the plan or pay.", "শুধু মালিক প্ল্যান বদলাতে বা পরিশোধ করতে পারেন।")}</p>}
      <div className="grid gap-4 lg:grid-cols-[1.2fr_1fr]">
        <Card title={tr("Current plan", "বর্তমান প্ল্যান")}>
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <div className="flex items-center gap-2"><b className="text-[24px] tracking-tight">{bn ? plan?.nameBn : plan?.nameEn}</b><StatusBadge tone={tenant.status === "active" ? "success" : tenant.status === "trialing" ? "brand" : "danger"}>{STATUS[tenant.status] ?? tenant.status}</StatusBadge></div>
              <div className="mt-1 text-[14px]"><b>{money(price(planVersion))}</b> <span className="text-neutral-500">/ {yearly ? tr("year", "বছর") : tr("month", "মাস")}</span></div>
            </div>
            <div className="text-right text-[13px]">
              {tenant.cancelAt ? <><b>{tr("Ends", "শেষ হবে")} {date(tenant.cancelAt)}</b><div className="text-neutral-500">{tr("then read-only", "এরপর শুধু দেখা")}</div></>
                : periodEnd ? <><span className="text-neutral-500">{tenant.status === "trialing" ? tr("Trial ends", "ট্রায়াল শেষ") : tenant.autoRenew ? tr("Renews", "নবায়ন") : tr("Paid until", "পরিশোধিত")}</span> <b>{date(periodEnd)}</b><div className="text-neutral-500">{tr(`${daysLeft} days left`, `${num(daysLeft)} দিন বাকি`)}</div></> : null}
            </div>
          </div>
          {pending && <p className="mt-3 rounded-xl bg-neutral-100 px-3 py-2 text-[13px]">{tr(`Changes to ${db.plans.find(p => p.id === pending.planId)?.nameEn} on ${periodEnd ? date(periodEnd) : "renewal"}.`, `${periodEnd ? date(periodEnd) : "নবায়নে"} ${db.plans.find(p => p.id === pending.planId)?.nameBn}-এ বদলাবে।`)} {manage && <button className="font-semibold underline" onClick={() => set(t => ({ ...t, pendingPlanVersionId: null }))}>{tr("Keep current plan", "বর্তমান প্ল্যান রাখুন")}</button>}</p>}
          <div className="mt-4 grid gap-3 border-t border-neutral-100 pt-4 sm:grid-cols-2">
            <div>
              <div className="text-[12.5px] font-semibold text-neutral-600">{tr("Next payment", "পরের পেমেন্ট")}</div>
              <div className="text-[15px] font-bold">{tenant.cancelAt ? tr("None (cancelled)", "নেই (বাতিল)") : money(nextAmount)}</div>
              {appliedCoupon && <div className="text-[12px] text-neutral-500">{tr(`Coupon ${appliedCoupon.code} applied`, `কুপন ${appliedCoupon.code} প্রযোজ্য`)}</div>}
            </div>
            <div>
              <div className="text-[12.5px] font-semibold text-neutral-600">{tr("Pay with", "পরিশোধের মাধ্যম")}</div>
              <div className="flex items-center gap-2 text-[14px]">{tenant.paymentMethod?.label ?? tr("Pay link each time", "প্রতিবার পে-লিংক")}{manage && <button className="text-[12.5px] font-semibold underline" onClick={() => setPay(true)}>{tr("Change", "বদলান")}</button>}</div>
            </div>
          </div>
          <div className="mt-4 rounded-xl border border-neutral-200 p-3">
            <div className="flex items-center justify-between gap-3">
              <div><b className="text-[14px]">{tr("Auto-renew", "অটো-রিনিউ")}</b><div className="text-[12.5px] text-neutral-500">{tenant.autoRenew ? tr(`On${tenant.autoRenewConsent ? ` since ${date(tenant.autoRenewConsent.at)}` : ""}. We charge your saved method on the renewal date.`, `চালু${tenant.autoRenewConsent ? ` (${date(tenant.autoRenewConsent.at)} থেকে)` : ""}। নবায়নের দিন সেভ করা মাধ্যম থেকে কাটা হবে।`) : tr("Off. You pay each period yourself; nothing is charged without you.", "বন্ধ। প্রতিবার নিজে পরিশোধ করবেন; আপনাকে ছাড়া কিছু কাটা হবে না।")}</div></div>
              <button role="switch" aria-checked={!!tenant.autoRenew} aria-label={tr("Auto-renew", "অটো-রিনিউ")} disabled={!manage || !!tenant.cancelAt} onClick={() => (tenant.autoRenew ? set(t => ({ ...t, autoRenew: false })) : setConsentOpen(true))}
                className={`relative h-7 w-12 shrink-0 rounded-full transition disabled:opacity-40 ${tenant.autoRenew ? "bg-black" : "bg-neutral-300"}`}><span className={`absolute top-0.5 h-6 w-6 rounded-full bg-white shadow transition ${tenant.autoRenew ? "left-[22px]" : "left-0.5"}`} /></button>
            </div>
          </div>
        </Card>
        <Card title={tr("Usage", "ব্যবহার")}><UsagePanel /></Card>
      </div>

      <Card title={tr("Compare plans", "প্ল্যান তুলনা")} subtitle={tr("Upgrades start now (you pay only for the days left). Downgrades start at renewal.", "আপগ্রেড এখনই (বাকি দিনের দাম)। ডাউনগ্রেড নবায়নে।")}>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {plans.map(p => {
            const v = latest(p.id);
            const current = p.id === plan?.id;
            const up = price(v) > price(planVersion);
            const reachable = current || allowed.includes(p.id);
            return (
              <div key={p.id} className={`flex flex-col rounded-2xl border p-4 ${current ? "border-black ring-1 ring-black" : "border-neutral-200"}`}>
                <div className="flex items-center justify-between"><b className="text-[16px]">{bn ? p.nameBn : p.nameEn}</b>{current && <StatusBadge tone="dark" dot={false}>{tr("Current", "বর্তমান")}</StatusBadge>}{!current && p.badge && <StatusBadge tone="brand" dot={false}>{p.badge}</StatusBadge>}</div>
                <div className="mt-1 text-[20px] font-bold">{money(price(v))}<span className="text-[12.5px] font-normal text-neutral-500"> / {yearly ? tr("year", "বছর") : tr("month", "মাস")}</span></div>
                <ul className="mt-3 flex-1 space-y-1 text-[12.5px] text-neutral-700">
                  {(["limit.products", "limit.staff", "limit.branches", "limit.orders_month"] as LimitKey[]).map(k => <li key={k} className="flex justify-between gap-2"><span>{bn ? LIMITS_BN[k] : LIMITS[k].label}</span><b>{v?.limits[k] === -1 ? "∞" : num(v?.limits[k] ?? 0)}</b></li>)}
                  <li className="pt-1 text-neutral-500">{tr(`${v?.features.length ?? 0} features`, `${num(v?.features.length ?? 0)}টি ফিচার`)}</li>
                </ul>
                {!current && manage && <Button className="mt-3" variant={up ? "primary" : "secondary"} disabled={!reachable || ent.effective.mode === "locked"} onClick={() => setCompare(v)}>{!reachable ? tr("Ask support", "সাপোর্টে বলুন") : up ? tr("Upgrade", "আপগ্রেড") : tr("Downgrade", "ডাউনগ্রেড")}</Button>}
              </div>
            );
          })}
        </div>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card title={tr("Add-ons", "অ্যাড-অন")} pad={false}>
          <ul className="divide-y divide-neutral-100">
            {addons.map(a => {
              const mine = tenant.addons.find(x => x.addonId === a.id);
              return (
                <li key={a.id} className="flex flex-wrap items-center gap-3 px-4 py-3 sm:px-5">
                  <div className="min-w-0 flex-1"><b className="text-[14px]">{say(bn ? a.nameBn : a.nameEn)}</b><div className="text-[12.5px] text-neutral-500">{money(a.price)} / {a.billing === "once" ? tr("once", "একবার") : a.billing === "year" ? tr("year", "বছর") : tr("month", "মাস")}{a.description ? ` · ${a.description}` : ""}</div></div>
                  {mine ? <>
                    {a.maxQty > 1 && <span className="text-[13px]">× {num(mine.qty)}</span>}
                    {manage && a.maxQty > 1 && mine.qty < a.maxQty && <Button size="sm" variant="secondary" onClick={() => setTenantAddon(tenant.id, a.id, mine.qty + 1)}>+1</Button>}
                    {manage && <Button size="sm" variant="ghost" onClick={async () => { if (await confirm({ title: tr(`Remove ${a.nameEn}?`, `${a.nameBn} সরাবেন?`), body: tr("What it adds stops at the end of this period.", "এটি যা দেয় তা এই মেয়াদ শেষে বন্ধ হবে।"), confirmLabel: tr("Remove", "সরান"), tone: "danger" })) setTenantAddon(tenant.id, a.id, 0); }}>{tr("Remove", "সরান")}</Button>}
                  </> : manage && <Button size="sm" variant="secondary" onClick={() => { setTenantAddon(tenant.id, a.id, 1); toast(tr("Added. It's on your next invoice.", "যোগ হয়েছে। পরের ইনভয়েসে থাকবে।")); }}>{tr("Add", "যোগ")}</Button>}
                </li>
              );
            })}
            {addons.length === 0 && <li className="p-6 text-center text-[13px] text-neutral-500">{tr("No add-ons for this plan.", "এই প্ল্যানে কোনো অ্যাড-অন নেই।")}</li>}
          </ul>
        </Card>
        <Card title={tr("Coupon", "কুপন")}>
          <div className="flex gap-2"><div className="min-w-0 flex-1"><TextInput label={tr("Code", "কোড")} value={coupon} onChange={e => setCoupon(e.target.value.toUpperCase())} /></div><Button className="self-end" variant="secondary" disabled={!manage || !coupon.trim()} onClick={applyCoupon}>{tr("Apply", "প্রয়োগ")}</Button></div>
        </Card>
      </div>

      <Card title={tr("Invoices", "ইনভয়েস")} pad={false}>
        {invoices.length === 0 ? <p className="p-6 text-center text-[13px] text-neutral-500">{tr("No invoices yet.", "এখনো কোনো ইনভয়েস নেই।")}</p> : (
          <ul className="divide-y divide-neutral-100">
            {invoices.map(i => (
              <li key={i.id} className="flex flex-wrap items-center gap-3 px-4 py-3 sm:px-5">
                <div className="min-w-0 flex-1"><b className="text-[14px]">{i.number}</b><div className="text-[12.5px] text-neutral-500">{date(i.periodStart)} – {date(i.periodEnd)}</div></div>
                <b className="text-[14px]">{money(i.total)}</b>
                <StatusBadge tone={i.status === "paid" ? "success" : i.status === "open" ? "warning" : "neutral"}>{i.status === "paid" ? tr("Paid", "পরিশোধিত") : i.status === "open" ? tr("Due", "বাকি") : i.status}</StatusBadge>
                <Button size="sm" variant="secondary" icon="printer" onClick={() => printInvoice(i)}>PDF</Button>
              </li>
            ))}
          </ul>
        )}
      </Card>

      {manage && !tenant.cancelAt && tenant.status !== "suspended" && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-neutral-200 p-4">
          <p className="text-[13px] text-neutral-600">{tr("Cancel any time. You keep full access until the period ends, then your data stays readable and exportable.", "যেকোনো সময় বাতিল করুন। মেয়াদ শেষ পর্যন্ত সব চলবে, এরপর ডেটা দেখা ও এক্সপোর্ট করা যাবে।")}</p>
          <Button variant="secondary" onClick={() => setCancel({ step: 1, reason: "" })}>{tr("Cancel subscription", "সাবস্ক্রিপশন বাতিল")}</Button>
        </div>
      )}
      {manage && tenant.cancelAt && <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-neutral-200 p-4"><p className="text-[13px]">{tr(`Cancelled. Full access until ${date(tenant.cancelAt)}.`, `বাতিল। ${date(tenant.cancelAt)} পর্যন্ত সব চলবে।`)}</p><Button variant="secondary" onClick={() => { set(t => ({ ...t, cancelAt: null, cancelReason: null })); toast(tr("Welcome back: your plan continues", "আবার স্বাগতম: প্ল্যান চলবে")); }}>{tr("Keep my plan", "প্ল্যান রাখুন")}</Button></div>}

      {compare && <PlanChangeDialog target={compare} onClose={() => setCompare(null)} daysLeft={daysLeft} yearly={yearly} periodEnd={periodEnd} />}
      {consentOpen && (
        <Dialog open onClose={() => setConsentOpen(false)} title={tr("Turn on auto-renew?", "অটো-রিনিউ চালু করবেন?")} size="sm"
          footer={<><Button variant="secondary" onClick={() => setConsentOpen(false)}>{tr("Not now", "এখন না")}</Button><Button disabled={!consent} onClick={turnOnAutoRenew}>{tr("Turn on", "চালু করুন")}</Button></>}>
          <div className="space-y-3 text-[13.5px]">
            <p>{tr(`We'll charge ${money(nextAmount)} to ${tenant.paymentMethod?.label ?? "your saved payment method"} on each renewal date (${periodEnd ? date(periodEnd) : "renewal"} next). We send a reminder 3 days before. You can turn it off here any time, and we refund a renewal you didn't want if you tell us within 7 days.`, `প্রতি নবায়নের দিন ${tenant.paymentMethod?.label ?? "সংরক্ষিত মাধ্যম"} থেকে ${money(nextAmount)} কাটা হবে (পরের বার ${periodEnd ? date(periodEnd) : "নবায়নে"})। ৩ দিন আগে মনে করিয়ে দেব। যেকোনো সময় এখান থেকে বন্ধ করা যাবে; ৭ দিনের মধ্যে জানালে অনিচ্ছাকৃত নবায়নের টাকা ফেরত।`)}</p>
            <label className="flex items-start gap-3"><input type="checkbox" className="mt-0.5 h-5 w-5 accent-black" checked={consent} onChange={e => setConsent(e.target.checked)} /><span>{tr("I agree to automatic renewal on these terms.", "এই শর্তে স্বয়ংক্রিয় নবায়নে আমি রাজি।")}</span></label>
          </div>
        </Dialog>
      )}
      {pay && <PaymentMethodDialog onClose={() => setPay(false)} />}
      {cancel && (
        <Dialog open onClose={() => setCancel(null)} title={cancel.step === 1 ? tr("Before you go", "যাওয়ার আগে") : tr("Cancel at period end?", "মেয়াদ শেষে বাতিল?")} size="sm"
          footer={cancel.step === 1
            ? <><Button variant="secondary" onClick={() => setCancel(null)}>{tr("Keep my plan", "প্ল্যান রাখুন")}</Button><Button onClick={() => setCancel({ ...cancel, step: 2 })}>{tr("Continue", "এগিয়ে যান")}</Button></>
            : <><Button variant="secondary" onClick={() => setCancel(null)}>{tr("Keep my plan", "প্ল্যান রাখুন")}</Button><Button variant="danger" onClick={() => { const at = periodEnd ?? new Date(now.getTime() + 30 * DAY).toISOString(); set(t => ({ ...t, cancelAt: at, cancelReason: cancel.reason || null, autoRenew: false, pendingPlanVersionId: null })); setCancel(null); toast(tr("Cancelled. Nothing more will be charged.", "বাতিল হয়েছে। আর কিছু কাটা হবে না।")); }}>{tr("Cancel subscription", "সাবস্ক্রিপশন বাতিল")}</Button></>}>
          {cancel.step === 1 ? (
            <div className="space-y-3">
              <p className="text-[13.5px] text-neutral-700">{tr("Optional: what made you decide? It helps us improve.", "ঐচ্ছিক: কেন বাতিল করছেন? আমাদের উন্নতিতে সাহায্য করে।")}</p>
              <Select label={tr("Reason", "কারণ")} value={cancel.reason} onChange={r => setCancel({ ...cancel, reason: r })} options={[{ value: "", label: tr("Prefer not to say", "বলতে চাই না") }, { value: "price", label: tr("Too expensive", "দাম বেশি") }, { value: "missing", label: tr("Missing something I need", "দরকারি কিছু নেই") }, { value: "closing", label: tr("Closing the business", "ব্যবসা বন্ধ") }, { value: "other_app", label: tr("Moving to another app", "অন্য অ্যাপে যাচ্ছি") }, { value: "other", label: tr("Something else", "অন্য কারণ") }]} />
            </div>
          ) : (
            <ul className="space-y-2 text-[13.5px]">
              <li className="flex gap-2"><Icon name="check" size={16} className="mt-0.5 shrink-0" />{tr(`Everything works until ${periodEnd ? date(periodEnd) : "the period ends"}.`, `${periodEnd ? date(periodEnd) : "মেয়াদ শেষ"} পর্যন্ত সব চলবে।`)}</li>
              <li className="flex gap-2"><Icon name="check" size={16} className="mt-0.5 shrink-0" />{tr("After that the shop is read-only: you can see and export everything, but not sell.", "এরপর শুধু দেখা যাবে: সব দেখা ও এক্সপোর্ট করা যাবে, বিক্রি নয়।")}</li>
              <li className="flex gap-2"><Icon name="check" size={16} className="mt-0.5 shrink-0" />{tr("No further charges. Come back any time with one tap.", "আর কোনো চার্জ নেই। এক ট্যাপে যেকোনো সময় ফিরে আসুন।")}</li>
            </ul>
          )}
        </Dialog>
      )}
    </Page>
  );
}

function PlanChangeDialog({ target, onClose, daysLeft, yearly, periodEnd }: { target: PlanVersion; onClose: () => void; daysLeft: number; yearly: boolean; periodEnd: string | null }) {
  const { tr, bn, money, date, num } = useLocale();
  const ent = useEntitlement();
  const toast = useToast();
  const plans = useMockDb(d => d.plans);
  const vat = useMockDb(d => d.platform.settings.tax.vatPct);
  const p = plans.find(x => x.id === target.planId);
  const cur = ent.planVersion;
  const price = (v?: PlanVersion) => (v ? (yearly ? v.priceYear : v.priceMonth) : 0);
  const up = price(target) > price(cur);
  const pr = useMemo(() => prorate(price(cur), price(target), daysLeft, yearly ? 365 : 30), [cur, target, daysLeft, yearly]);
  const blockers = downgradeBlockers(ent.tenant.usage, target.limits);
  const go = () => {
    const err = changePlan(ent.tenant.id, target.id, up ? "now" : "renewal");
    if (err) { toast(err, "error"); return; }
    toast(up ? tr("Upgraded. New features are on now.", "আপগ্রেড হয়েছে। নতুন ফিচার এখনই চালু।") : tr("Scheduled for renewal", "নবায়নে বদলাবে"));
    onClose();
  };
  return (
    <Dialog open onClose={onClose} title={up ? tr(`Upgrade to ${p?.nameEn}`, `${p?.nameBn}-এ আপগ্রেড`) : tr(`Downgrade to ${p?.nameEn}`, `${p?.nameBn}-এ ডাউনগ্রেড`)} size="sm"
      footer={<><Button variant="secondary" onClick={onClose}>{tr("Cancel", "বাতিল")}</Button><Button disabled={!up && blockers.length > 0} onClick={go}>{up ? tr(`Pay ${money(pr.dueNow + Math.round((pr.dueNow * vat) / 100))} and upgrade`, `${money(pr.dueNow + Math.round((pr.dueNow * vat) / 100))} দিয়ে আপগ্রেড`) : tr("Schedule downgrade", "ডাউনগ্রেড নির্ধারণ")}</Button></>}>
      {up ? (
        <dl className="space-y-1.5 text-[13.5px]">
          <div className="flex justify-between"><dt className="text-neutral-600">{tr(`New plan, ${num(pr.daysLeft)} days`, `নতুন প্ল্যান, ${num(pr.daysLeft)} দিন`)}</dt><dd>{money(pr.charge)}</dd></div>
          <div className="flex justify-between"><dt className="text-neutral-600">{tr("Unused days of your plan", "বর্তমান প্ল্যানের বাকি দিন")}</dt><dd>-{money(pr.credit)}</dd></div>
          <div className="flex justify-between"><dt className="text-neutral-600">{tr(`VAT ${vat}%`, `ভ্যাট ${vat}%`)}</dt><dd>{money(Math.round((pr.dueNow * vat) / 100))}</dd></div>
          <div className="flex justify-between border-t border-neutral-200 pt-1.5 font-bold"><dt>{tr("Due now", "এখন দিতে হবে")}</dt><dd>{money(pr.dueNow + Math.round((pr.dueNow * vat) / 100))}</dd></div>
          <p className="pt-2 text-[12.5px] text-neutral-500">{tr(`Then ${money(price(target))} each ${yearly ? "year" : "month"} from ${periodEnd ? date(periodEnd) : "renewal"}.`, `এরপর ${periodEnd ? date(periodEnd) : "নবায়ন"} থেকে প্রতি ${yearly ? "বছর" : "মাস"} ${money(price(target))}।`)}</p>
        </dl>
      ) : blockers.length ? (
        <div className="space-y-2 text-[13.5px]">
          <p>{tr("Your usage is above this plan's limits. Bring these down first:", "আপনার ব্যবহার এই প্ল্যানের সীমার বেশি। আগে এগুলো কমান:")}</p>
          <ul className="space-y-1">{blockers.map(b => <li key={b.key} className="flex justify-between rounded-lg bg-neutral-100 px-3 py-1.5"><span>{bn ? LIMITS_BN[b.key] : LIMITS[b.key].label}</span><b>{num(b.used)} / {num(b.limit)}</b></li>)}</ul>
        </div>
      ) : (
        <p className="text-[13.5px]">{tr(`You keep everything in your current plan until ${periodEnd ? date(periodEnd) : "renewal"}. Then the price becomes ${money(price(target))}.`, `${periodEnd ? date(periodEnd) : "নবায়ন"} পর্যন্ত বর্তমান প্ল্যানের সব থাকবে। এরপর দাম ${money(price(target))}।`)}</p>
      )}
    </Dialog>
  );
}

function PaymentMethodDialog({ onClose }: { onClose: () => void }) {
  const { tr } = useLocale();
  const { tenant } = useEntitlement();
  const toast = useToast();
  const [kind, setKind] = useState<"bkash" | "card" | "link">(tenant.paymentMethod?.kind ?? "link");
  const [num, setNum] = useState("");
  const ok = kind === "link" || (kind === "bkash" ? /^01[3-9]\d{8}$/.test(num) : /^\d{4}$/.test(num));
  const save = () => {
    const label = kind === "bkash" ? `bKash ${num.slice(0, 3)}••••${num.slice(-3)}` : kind === "card" ? `Card •••• ${num}` : tr("Pay link each time", "প্রতিবার পে-লিংক");
    mockStore.updateTenant(tenant.slug, t => ({ ...t, paymentMethod: { kind, label } }));
    toast(tr("Payment method saved (demo)", "পেমেন্ট মাধ্যম সেভ হয়েছে (ডেমো)")); onClose();
  };
  return (
    <Dialog open onClose={onClose} title={tr("How you pay", "কীভাবে পরিশোধ করবেন")} size="sm" footer={<><Button variant="secondary" onClick={onClose}>{tr("Cancel", "বাতিল")}</Button><Button disabled={!ok} onClick={save}>{tr("Save", "সেভ")}</Button></>}>
      <div className="space-y-3">
        {([["bkash", tr("bKash agreement (tokenised)", "বিকাশ এগ্রিমেন্ট (টোকেন)")], ["card", tr("Card", "কার্ড")], ["link", tr("Pay link each time", "প্রতিবার পে-লিংক")]] as const).map(([k, l]) => (
          <label key={k} className={`flex min-h-[48px] cursor-pointer items-center gap-3 rounded-xl border px-3 ${kind === k ? "border-black" : "border-neutral-200"}`}><input type="radio" name="pm" className="h-5 w-5 accent-black" checked={kind === k} onChange={() => { setKind(k); setNum(""); }} /><span className="text-[14px] font-medium">{l}</span></label>
        ))}
        {kind === "bkash" && <TextInput label={tr("bKash number", "বিকাশ নম্বর")} inputMode="tel" value={num} onChange={e => setNum(e.target.value.replace(/\D/g, ""))} placeholder="01XXXXXXXXX" />}
        {kind === "card" && <TextInput label={tr("Last 4 digits (demo)", "শেষ ৪ অঙ্ক (ডেমো)")} inputMode="numeric" maxLength={4} value={num} onChange={e => setNum(e.target.value.replace(/\D/g, ""))} />}
      </div>
    </Dialog>
  );
}

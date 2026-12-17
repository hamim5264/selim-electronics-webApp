// Plan and billing in API mode: every price, date and limit comes from GET /t/:slug/billing, and the server decides what
// a change costs (docs/phases/H8-billing.md). The demo keeps its own page (BillingPage.tsx).
import { say } from "../../brand";
import { useCallback, useEffect, useRef, useState } from "react";
import { AUTO_RENEW_TEXT, type BillingView, type InvoiceView } from "@devengine/contracts/billing";
import { addonPrice, planPrice, SMS_PACK, smsInPack } from "@devengine/core/platform/billing";
import { PLAN_FOR } from "@devengine/core/entitlements/plans";
import type { Addon } from "../../data/types";
import { openShop, reloadContext, shopApi, shopStatus } from "../../data/shop/connected";
import { errorText } from "../../data/shop/actions";
import { useLive } from "../../data/shop/live";
import { LIMITS, LIMITS_BN, useEntitlement, type LimitKey } from "../../entitlements";
import { UsagePanel } from "../../entitlements/ui";
import { useLocale } from "../../i18n";
import Button from "../../ui/Button";
import { useConfirm } from "../../ui/Confirm";
import { StatusBadge } from "../../ui/Display";
import { TextInput } from "../../ui/Form";
import Icon from "../../ui/Icon";
import { useToast } from "../../ui/Toast";
import { Card, Page } from "../kit";
import { NoAccess } from "../settings";
import { useCan } from "../access";
import { AutoRenewDialog, BillDialog, CancelDialog, ChangeDialog, PayDialog, type Change } from "./dialogs";

export default function ConnectedBilling() {
  const { tr, bn, money, date, num } = useLocale();
  const ent = useEntitlement();
  const { tenant, plan, planVersion } = ent;
  const can = useCan();
  const toast = useToast();
  const confirm = useConfirm();
  const allowed = can("billing.view"), manage = can("billing.manage");
  const [b, setB] = useState<BillingView | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const [change, setChange] = useState<Change | null>(null);
  const [pay, setPay] = useState<InvoiceView | null>(null);
  const [bill, setBill] = useState<BillingView["invoices"][number] | null>(null);
  const [consent, setConsent] = useState(false);
  const [cancel, setCancel] = useState(false);
  const [coupon, setCoupon] = useState("");
  const shop = useRef(tenant);
  shop.current = tenant;

  const load = useCallback(async () => {
    try {
      const v = await shopApi<BillingView>(shop.current, "GET", "/billing");
      setB(v);
      setError("");
      return v;
    } catch (e) {
      setError(errorText(e));
      return null;
    }
  }, []);
  /** After anything that may change the plan or open the shop again: this page, the menu and the shop's data. */
  const refresh = useCallback(async () => {
    reloadContext();
    const v = await load();
    if (v && ["trialing", "active", "past_due", "restricted"].includes(v.status) && shopStatus(shop.current).state === "error") void openShop(shop.current);
    return v;
  }, [load]);
  useEffect(() => { if (allowed) void load(); }, [allowed, load]);
  // what the page shows and what the rest of the app thinks must agree; a locked shop has no live connection, so it asks by itself
  useEffect(() => { if (b && b.status !== tenant.status) void refresh(); }, [b?.status]); // eslint-disable-line react-hooks/exhaustive-deps
  const waiting = b?.status === "suspended" || b?.status === "restricted";
  useEffect(() => {
    if (!waiting) return;
    const id = setInterval(() => void load(), 30_000);
    return () => clearInterval(id);
  }, [waiting, load]);
  useLive(e => { if (e.type === "plan.changed" || e.type === "resync") void load(); });

  // Back from the payment page (?payment=…): the gateway's report may still be a moment away.
  useEffect(() => {
    const url = new URL(window.location.href), state = url.searchParams.get("payment");
    if (!state) return;
    url.searchParams.delete("payment");
    window.history.replaceState(window.history.state, "", url);
    const done = () => { toast(tr("Payment received. Thank you!", "পেমেন্ট পেয়েছি। ধন্যবাদ!")); void refresh(); };
    if (state === "paid") return done();
    if (state === "late") { toast(tr("Payment received. It was added to your credit.", "পেমেন্ট পেয়েছি। আপনার ক্রেডিটে যোগ হয়েছে।")); void refresh(); return; }
    if (state !== "checking") { toast(state === "cancelled" ? tr("Payment cancelled. Nothing was taken.", "পেমেন্ট বাতিল। কোনো টাকা কাটেনি।") : tr("The payment didn't go through. Try again or pay another way.", "পেমেন্ট হয়নি। আবার চেষ্টা করুন বা অন্যভাবে দিন।"), "error"); return; }
    toast(tr("Checking your payment…", "আপনার পেমেন্ট দেখা হচ্ছে…"), "info");
    let n = 0, was: string | null = null;
    const id = setInterval(async () => {
      const v = await load(), paid = v?.invoices.filter(i => i.status === "paid").map(i => i.id).join() ?? "";
      if (was === null) was = paid;
      if (was !== paid) { clearInterval(id); done(); } else if (++n >= 12) clearInterval(id);
    }, 5_000);
    return () => clearInterval(id);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  if (!allowed) return <NoAccess />;
  if (!b) {
    return (
      <Page title={tr("Plan and billing", "প্ল্যান ও বিল")}>
        {error ? <Card><p className="text-[13.5px] text-neutral-700">{error}</p><Button className="mt-3" onClick={() => void load()}>{tr("Try again", "আবার চেষ্টা")}</Button></Card>
          : <div className="flex justify-center p-10"><span className="h-8 w-8 animate-spin rounded-full border-2 border-black border-t-brand" role="status" aria-label={tr("Loading", "লোড হচ্ছে")} /></div>}
      </Page>
    );
  }

  /** One change at a time; the answer shows on this page and in the menu. */
  const act = async (what: string, f: () => Promise<unknown>, ok: string) => {
    setBusy(what);
    try { await f(); toast(ok); await refresh(); } catch (e) { toast(errorText(e), "error"); } finally { setBusy(""); }
  };
  const call = <T,>(m: "POST" | "PUT" | "DELETE", path: string, body: unknown = {}) => shopApi<T>(tenant, m, `/billing${path}`, body);

  const versions = ent.versions, latest = (planId: string) => versions.filter(v => v.planId === planId).sort((x, y) => y.version - x.version)[0];
  const name = (p: { nameEn: string; nameBn: string } | undefined) => (p ? (bn ? p.nameBn : p.nameEn) : "");
  const per = b.cycle === "year" ? tr("year", "বছর") : tr("month", "মাস");
  const price = planPrice(planVersion, b.cycle);
  const pending = versions.find(v => v.id === tenant.pendingPlanVersionId), pendingPlan = ent.plans.find(p => p.id === pending?.planId);
  const reachable = plan?.upgradeTo ?? [];
  const plans = ent.publicPlans.filter(p => !p.archivedAt || p.id === plan?.id);
  const shown = plan && !plans.some(p => p.id === plan.id) ? [plan, ...plans] : plans;
  const addons = ent.addons.filter(a => (!a.archived || tenant.addons.some(x => x.addonId === a.id)) && (!a.allowedPlanIds?.length || a.allowedPlanIds.includes(plan?.id ?? "")));
  // One SMS pack: with the shop's own name once it is approved, else from a number.
  const branded = b.senderName?.status === "approved", fits = (a: Addon) => !smsInPack(a) || a.key !== (branded ? SMS_PACK.plain : SMS_PACK.branded);
  const open = b.invoices.filter(i => i.status === "open");
  const claim = (id: string) => b.claims.find(c => c.invoiceId === id && c.status === "open");
  const rejected = open.map(i => b.claims.find(c => c.invoiceId === i.id)).find(c => c?.status === "rejected");
  const standing = b.status === "restricted" || b.status === "suspended", closed = b.status === "closed", free = b.next?.total === 0;
  const whatsapp = b.rules.supportWhatsapp.replace(/\D/g, "");
  const STATUS: Record<string, [string, "success" | "brand" | "warning" | "danger" | "neutral"]> = {
    trialing: [tr("Trial", "ট্রায়াল"), "brand"], active: [tr("Active", "সক্রিয়"), "success"], past_due: [tr("Payment due", "পেমেন্ট বাকি"), "warning"], restricted: [tr("Read-only", "শুধু দেখা"), "danger"],
    suspended: [tr("Suspended", "স্থগিত"), "danger"], closed: [tr("Closed", "বন্ধ"), "neutral"], pending_review: [tr("Under review", "পর্যালোচনায়"), "neutral"],
  };
  const INVOICE: Record<InvoiceView["status"], [string, "success" | "warning" | "neutral"]> = {
    open: [tr("To pay", "বাকি"), "warning"], paid: [tr("Paid", "পরিশোধিত"), "success"], void: [tr("Not needed", "প্রযোজ্য নয়"), "neutral"], uncollectible: [tr("Not paid", "পরিশোধ হয়নি"), "neutral"], refunded: [tr("Refunded", "ফেরত"), "neutral"],
  };
  const KIND: Record<InvoiceView["kind"], string> = { subscription: tr("Plan", "প্ল্যান"), upgrade: tr("Upgrade", "আপগ্রেড"), change: tr("Plan change", "প্ল্যান বদল"), addon: tr("Add-on", "অ্যাড-অন"), sms: "SMS" };
  const CREDIT: Record<BillingView["credits"][number]["reason"], string> = { payment: tr("Paid in", "জমা"), used: tr("Used for a bill", "বিলে ব্যবহার"), unused_days: tr("Unused days of a plan", "প্ল্যানের বাকি দিন"), refund: tr("Refund", "ফেরত"), adjust: tr("From DevEngine", "DevEngine থেকে") };

  /** The one thing to know now, above everything else. */
  const notice = (): { tone: string; text: string; button?: React.ReactNode } | null => {
    const go = open.find(i => i.kind === "subscription" || i.kind === "change"), payButton = go && manage && !claim(go.id) ? <Button onClick={() => setPay(go)}>{tr("Pay now", "এখন পরিশোধ")}</Button> : undefined;
    const start = manage && !go && <Button loading={busy === "resume"} onClick={() => void resume()}>{tr("Start again", "আবার চালু করুন")}</Button>;
    const red = "border-red-200 bg-red-50 text-red-800", amber = "border-amber-200 bg-amber-50 text-amber-900", plain = "border-neutral-200 bg-neutral-50 text-neutral-800";
    if (closed) return { tone: red, text: tr("This shop is closed. Write to us if you want it back.", "এই দোকান বন্ধ। ফেরত চাইলে আমাদের লিখুন।") };
    if (b.status === "suspended") return { tone: red, text: b.lockedAt ? tr(`Your shop is suspended and its website is closed. Pay to open it again at once. Your data is safe until ${date(b.lockedAt)}.`, `আপনার দোকান স্থগিত ও ওয়েবসাইট বন্ধ। পরিশোধ করলেই সাথে সাথে চালু হবে। আপনার তথ্য ${date(b.lockedAt)} পর্যন্ত নিরাপদ।`) : tr("DevEngine suspended this shop. Please write to us.", "DevEngine এই দোকান স্থগিত করেছে। আমাদের লিখুন।"), button: b.lockedAt ? payButton ?? start : undefined };
    if (b.status === "restricted") return { tone: red, text: tr(`Your shop is read-only: you can see and export everything, but not sell. ${b.lockedAt ? `It is suspended on ${date(b.lockedAt)}.` : ""}`, `দোকান এখন শুধু দেখা যাবে: সব দেখা ও এক্সপোর্ট করা যাবে, বিক্রি নয়। ${b.lockedAt ? `${date(b.lockedAt)} তারিখে স্থগিত হবে।` : ""}`), button: payButton ?? start };
    if (b.status === "past_due") return { tone: amber, text: tr(`Your payment is overdue. Everything works until ${b.readOnlyAt ? date(b.readOnlyAt) : "then"}; after that the shop is read-only.`, `পেমেন্টের সময় পেরিয়ে গেছে। ${b.readOnlyAt ? date(b.readOnlyAt) : ""} পর্যন্ত সব চলবে, এরপর শুধু দেখা যাবে।`), button: payButton };
    if (b.cancelledAt) return { tone: plain, text: tr(`Cancelled. Everything works until ${b.endsAt ? date(b.endsAt) : "the period ends"}, then the shop is read-only.`, `বাতিল করা হয়েছে। ${b.endsAt ? date(b.endsAt) : "মেয়াদ শেষ"} পর্যন্ত সব চলবে, এরপর শুধু দেখা যাবে।`), button: manage && <Button variant="secondary" loading={busy === "resume"} onClick={() => void resume()}>{tr("Continue my plan", "প্ল্যান চালু রাখুন")}</Button> };
    if (b.status === "trialing" && b.endsAt) return { tone: plain, text: free ? tr(`Your trial ends on ${date(b.endsAt)}.`, `ট্রায়াল শেষ ${date(b.endsAt)}।`) : go ? tr(`Your trial ends on ${date(b.endsAt)}. Pay before then to keep selling; the days left are kept.`, `ট্রায়াল শেষ ${date(b.endsAt)}। বিক্রি চালু রাখতে তার আগে পরিশোধ করুন; বাকি দিনগুলো থাকবে।`) : tr(`Your trial ends on ${date(b.endsAt)}. Your first bill comes ${b.rules.reminderDays.length ? Math.max(...b.rules.reminderDays) : 7} days before.`, `ট্রায়াল শেষ ${date(b.endsAt)}। তার ${num(b.rules.reminderDays.length ? Math.max(...b.rules.reminderDays) : 7)} দিন আগে প্রথম বিল আসবে।`), button: payButton };
    if (payButton) return { tone: plain, text: tr(`Your next bill is ready: ${money(go!.total)}, due ${date(go!.dueAt)}.`, `পরের বিল তৈরি: ${money(go!.total)}, ${date(go!.dueAt)} তারিখের মধ্যে।`), button: payButton };
    return null;
  };
  const resume = () => act("resume", () => call("POST", "/resume"), standing ? tr("Your bill is ready", "আপনার বিল তৈরি") : tr("Your plan continues", "আপনার প্ল্যান চলবে"));
  const top = notice();

  return (
    <Page title={tr("Plan and billing", "প্ল্যান ও বিল")} subtitle={tr("We never make sales calls. Need help? Write to us.", "আমরা কখনো বিক্রির জন্য ফোন করি না। সাহায্য লাগলে লিখুন।")}
      actions={whatsapp ? <Button variant="secondary" icon="phone" onClick={() => window.open(`https://wa.me/${whatsapp}`, "_blank", "noopener")}>WhatsApp</Button> : b.rules.supportEmail ? <Button variant="secondary" icon="mail" onClick={() => { window.location.href = `mailto:${b.rules.supportEmail}`; }}>{tr("Email us", "ইমেইল করুন")}</Button> : undefined}>
      {top && <div role="status" className={`flex flex-wrap items-center justify-between gap-3 rounded-2xl border px-4 py-3 text-[13.5px] ${top.tone}`}><span className="min-w-0 flex-1 basis-64 font-medium">{top.text}</span>{top.button}</div>}
      {rejected && <div role="alert" className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-[13.5px] text-red-800"><b>{tr("We couldn't find your payment", "আপনার পেমেন্ট খুঁজে পাইনি")} ({rejected.ref}).</b> {rejected.reason}</div>}
      {!manage && <p className="rounded-xl border border-neutral-200 bg-neutral-50 px-4 py-2.5 text-[13px] text-neutral-700">{tr("Only the owner can change the plan or pay.", "শুধু মালিক প্ল্যান বদলাতে বা পরিশোধ করতে পারেন।")}</p>}

      {open.length > 0 && (
        <Card title={tr("To pay", "পরিশোধ করতে হবে")} pad={false}>
          <ul className="divide-y divide-neutral-100">
            {open.map(i => {
              const c = claim(i.id), side = i.kind !== "subscription" && i.kind !== "change", late = new Date(i.dueAt) <= new Date();
              return (
                <li key={i.id} className="flex flex-wrap items-center gap-3 px-4 py-3 sm:px-5">
                  <div className="min-w-0 flex-1 basis-48">
                    <b className="text-[14px]">{(bn ? i.lines[0]?.labelBn : i.lines[0]?.label) ?? i.number}</b>
                    <div className="text-[12.5px] text-neutral-500">{i.number} · {side ? tr(`pay by ${date(i.dueAt)}, or nothing changes`, `${date(i.dueAt)} তারিখের মধ্যে দিন, নইলে কিছু বদলাবে না`) : <span className={late ? "font-semibold text-red-700" : ""}>{tr(`due ${date(i.dueAt)}`, `শেষ তারিখ ${date(i.dueAt)}`)}</span>}</div>
                    {c && <div className="mt-1 text-[12.5px] font-medium text-cyan-800">{tr(`We are checking your payment ${c.ref}.`, `আপনার পেমেন্ট ${c.ref} দেখা হচ্ছে।`)}</div>}
                  </div>
                  <b className="text-[15px]">{money(i.total)}</b>
                  <div className="flex flex-wrap gap-2">
                    <Button size="sm" variant="ghost" onClick={() => setBill(i)}>{tr("Details", "বিস্তারিত")}</Button>
                    {manage && c && <Button size="sm" variant="secondary" loading={busy === i.id} onClick={() => void act(i.id, () => call("DELETE", `/invoices/${i.id}/claim`), tr("Taken back", "ফেরত নেওয়া হয়েছে"))}>{tr("Take back", "ফেরত নিন")}</Button>}
                    {manage && !c && side && <Button size="sm" variant="secondary" loading={busy === i.id} onClick={() => void act(i.id, () => call("POST", `/invoices/${i.id}/cancel`), tr("Dropped. Nothing changed.", "বাদ দেওয়া হয়েছে। কিছু বদলায়নি।"))}>{tr("Don't want it", "লাগবে না")}</Button>}
                    {manage && !c && <Button size="sm" onClick={() => setPay(i)}>{tr("Pay", "পরিশোধ")}</Button>}
                  </div>
                </li>
              );
            })}
          </ul>
        </Card>
      )}

      <div className="grid gap-4 lg:grid-cols-[1.2fr_1fr]">
        <Card title={tr("Current plan", "বর্তমান প্ল্যান")}>
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <div className="flex items-center gap-2"><b className="text-[24px] tracking-tight">{name(plan) || "—"}</b><StatusBadge tone={STATUS[b.status]?.[1] ?? "neutral"}>{STATUS[b.status]?.[0] ?? b.status}</StatusBadge></div>
              <div className="mt-1 text-[14px]">{price ? <><b>{money(price)}</b> <span className="text-neutral-500">/ {per}{b.rules.vatPct > 0 && tr(`, plus ${b.rules.vatPct}% VAT`, `, সাথে ${num(b.rules.vatPct)}% ভ্যাট`)}</span></> : <b>{tr("Free", "ফ্রি")}</b>}</div>
            </div>
            {b.endsAt && !standing && !closed && <div className="text-[13px] sm:text-right"><span className="text-neutral-500">{b.cancelledAt ? tr("Ends", "শেষ হবে") : b.status === "trialing" ? tr("Trial ends", "ট্রায়াল শেষ") : free ? tr("Runs on from", "আবার শুরু") : tr("Paid until", "পরিশোধিত")}</span> <b>{date(b.endsAt)}</b><div className="text-neutral-500">{tr(`${b.daysLeft} day${b.daysLeft === 1 ? "" : "s"} left`, `${num(b.daysLeft)} দিন বাকি`)}</div></div>}
          </div>
          {pending && <p className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-neutral-100 px-3 py-2 text-[13px]"><span>{tr(`Changes to ${name(pendingPlan)} with the next bill.`, `পরের বিলের সাথে ${name(pendingPlan)}-এ বদলাবে।`)}</span>{manage && <button className="font-semibold underline" disabled={!!busy} onClick={() => void act("keep", () => call("DELETE", "/plan"), tr("You keep your plan", "আপনার প্ল্যান থাকছে"))}>{tr("Keep my plan", "প্ল্যান রাখুন")}</button>}</p>}
          <div className="mt-4 grid gap-3 border-t border-neutral-100 pt-4 sm:grid-cols-2">
            <div>
              <div className="text-[12.5px] font-semibold text-neutral-600">{tr("Next payment", "পরের পেমেন্ট")}</div>
              <div className="text-[15px] font-bold">{b.next ? (b.next.total ? money(b.next.total) : tr("Nothing", "কিছু নেই")) : b.cancelledAt ? tr("None (cancelled)", "নেই (বাতিল)") : "—"}</div>
              {b.next && b.next.total > 0 && <div className="text-[12px] text-neutral-500">{standing ? tr("opens the shop again at once", "সাথে সাথে দোকান চালু হবে") : tr(`due ${date(b.next.dueAt)}, VAT included`, `${date(b.next.dueAt)} তারিখে, ভ্যাটসহ`)}</div>}
              {b.coupon && <div className="text-[12px] text-neutral-500">{tr(`Coupon ${b.coupon.code}`, `কুপন ${b.coupon.code}`)}{b.coupon.left ? tr(`, ${b.coupon.left} more payment${b.coupon.left === 1 ? "" : "s"}`, `, আরও ${num(b.coupon.left)}টি পেমেন্টে`) : ""}</div>}
            </div>
            <div>
              <div className="text-[12.5px] font-semibold text-neutral-600">{tr("You pay", "আপনি দেন")}</div>
              <div role="radiogroup" aria-label={tr("How often you pay", "কত দিন পর পর দেন")} className="mt-1 inline-flex rounded-xl border border-neutral-200 p-0.5">
                {(["month", "year"] as const).map(c => {
                  const on = (b.nextCycle ?? b.cycle) === c;
                  return <button key={c} role="radio" aria-checked={on} disabled={!manage || on || !!b.cancelledAt || closed || !!busy} onClick={() => void act("cycle", () => call("PUT", "/cycle", { cycle: c }), tr("Changed from the next bill on", "পরের বিল থেকে বদলাবে"))} className={`h-8 rounded-[10px] px-3 text-[12.5px] font-semibold ${on ? "bg-black text-white" : "text-neutral-600 disabled:opacity-50"}`}>{c === "month" ? tr("Monthly", "মাসিক") : tr("Yearly", "বার্ষিক")}</button>;
                })}
              </div>
              {b.nextCycle && <div className="mt-1 text-[12px] text-neutral-500">{tr("from the next bill on", "পরের বিল থেকে")}</div>}
            </div>
          </div>
        </Card>
        <Card title={tr("Usage", "ব্যবহার")}><UsagePanel /></Card>
      </div>

      {!closed && <Card title={tr("Compare plans", "প্ল্যান তুলনা")} subtitle={tr("A bigger plan starts as soon as you pay for the days left. A smaller one starts with your next bill.", "বড় প্ল্যান বাকি দিনের দাম দিলেই চালু। ছোট প্ল্যান পরের বিল থেকে।")}>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {shown.map(p => {
            const current = p.id === plan?.id, v = current ? planVersion : latest(p.id), up = planPrice(v, b.cycle) > price, waits = pendingPlan?.id === p.id;
            return (
              <div key={p.id} className={`flex flex-col rounded-2xl border p-4 ${current ? "border-black ring-1 ring-black" : "border-neutral-200"}`}>
                <div className="flex items-center justify-between gap-2"><b className="text-[16px]">{name(p)}</b>{current ? <StatusBadge tone="dark" dot={false}>{tr("Current", "বর্তমান")}</StatusBadge> : p.badge && <StatusBadge tone="brand" dot={false}>{p.badge}</StatusBadge>}</div>
                {PLAN_FOR[p.id] && <p className="mt-0.5 text-[12.5px] text-neutral-600">{PLAN_FOR[p.id][bn ? "bn" : "en"]}</p>}
                <div className="mt-1 text-[20px] font-bold">{planPrice(v, b.cycle) ? money(planPrice(v, b.cycle)) : tr("Free", "ফ্রি")}<span className="text-[12.5px] font-normal text-neutral-500"> / {per}</span></div>
                <ul className="mt-3 flex-1 space-y-1 text-[12.5px] text-neutral-700">
                  {(["limit.products", "limit.staff", "limit.branches", "limit.orders_month", "limit.sms_month"] as LimitKey[]).map(k => <li key={k} className="flex justify-between gap-2"><span>{bn ? LIMITS_BN[k] : LIMITS[k].label}</span><b>{v?.limits[k] === -1 ? "∞" : num(v?.limits[k] ?? 0)}</b></li>)}
                  <li className="pt-1 text-neutral-500">{tr(`${v?.features.length ?? 0} features`, `${num(v?.features.length ?? 0)}টি ফিচার`)}</li>
                </ul>
                {!current && manage && <Button className="mt-3" variant={up ? "primary" : "secondary"} disabled={!reachable.includes(p.id) || waits || !!b.cancelledAt} onClick={() => setChange({ kind: "plan", id: p.id, name: name(p), up })}>{!reachable.includes(p.id) ? tr("Ask support", "সাপোর্টে বলুন") : waits ? tr("With your next bill", "পরের বিল থেকে") : up ? tr("Upgrade", "আপগ্রেড") : tr("Switch", "বদলান")}</Button>}
              </div>
            );
          })}
        </div>
      </Card>}

      {!closed && <div className="grid items-start gap-4 lg:grid-cols-2">
        <Card title={tr("Add-ons and SMS", "অ্যাড-অন ও এসএমএস")} pad={false}>
          <ul className="divide-y divide-neutral-100">
            {addons.filter(fits).map(a => <AddonRow key={a.id} a={a} has={tenant.addons.find(x => x.addonId === a.id)?.qty ?? 0} next={b.addonChanges.find(x => x.addonId === a.id)?.nextQty} cycle={b.cycle} manage={manage && !b.cancelledAt} canBuy={!standing && b.status !== "past_due"} onChange={setChange} />)}
            {addons.length === 0 && <li className="p-6 text-center text-[13px] text-neutral-500">{tr("No add-ons for this plan.", "এই প্ল্যানে কোনো অ্যাড-অন নেই।")}</li>}
          </ul>
        </Card>
        <div className="space-y-4">
          <Card title={tr("Coupon", "কুপন")}>
            {b.coupon ? (
              <div className="flex flex-wrap items-center justify-between gap-3 text-[13.5px]"><span><b className="font-mono">{b.coupon.code}</b> · {b.coupon.kind === "percent" ? tr(`${b.coupon.value}% off the plan`, `প্ল্যানে ${num(b.coupon.value)}% ছাড়`) : tr(`${money(b.coupon.value)} off the plan`, `প্ল্যানে ${money(b.coupon.value)} ছাড়`)}</span>
                {manage && <Button size="sm" variant="ghost" loading={busy === "coupon"} onClick={async () => { if (await confirm({ title: tr("Remove this coupon?", "কুপন সরাবেন?"), body: tr("If it has already come off a bill, you can't use it again.", "কোনো বিলে ব্যবহার হয়ে থাকলে আর ব্যবহার করা যাবে না।"), confirmLabel: tr("Remove", "সরান"), tone: "danger" })) void act("coupon", () => call("DELETE", "/coupon"), tr("Coupon removed", "কুপন সরানো হয়েছে")); }}>{tr("Remove", "সরান")}</Button>}</div>
            ) : (
              <form className="flex gap-2" onSubmit={e => { e.preventDefault(); void act("coupon", async () => { await call("POST", "/coupon", { code: coupon.trim() }); setCoupon(""); }, tr("Coupon added to your next bill", "পরের বিলে কুপন যোগ হয়েছে")); }}>
                <div className="min-w-0 flex-1"><TextInput label={tr("Code", "কোড")} value={coupon} maxLength={20} onChange={e => setCoupon(e.target.value.toUpperCase())} disabled={!manage || !!b.cancelledAt} /></div>
                <Button type="submit" className="self-end" variant="secondary" loading={busy === "coupon"} disabled={!manage || coupon.trim().length < 2 || !!b.cancelledAt}>{tr("Apply", "প্রয়োগ")}</Button>
              </form>
            )}
          </Card>
          <Card title={tr("Credit", "ক্রেডিট")}>
            <div className="text-[22px] font-bold">{money(b.credit)}</div>
            <p className="mt-0.5 text-[12.5px] text-neutral-500">{tr("Money we hold for you, from unused days or payments above a bill. It comes off your next bill when you pay it.", "বাকি দিন বা বিলের বেশি পেমেন্ট থেকে আমাদের কাছে আপনার জমা। পরের বিল পরিশোধের সময় কাটা হয়।")}</p>
            {b.credits.length > 0 && <ul className="mt-3 divide-y divide-neutral-100 border-t border-neutral-100 text-[13px]">{b.credits.slice(0, 5).map(c => <li key={c.id} className="flex justify-between gap-3 py-2"><span className="min-w-0"><span className="block">{CREDIT[c.reason]}</span><span className="text-[12px] text-neutral-500">{date(c.at)}{c.note && ` · ${c.note}`}</span></span><b className="tabular-nums">{c.delta > 0 ? "+" : "−"}{money(Math.abs(c.delta))}</b></li>)}</ul>}
            {!closed && (
              <div className="mt-3 flex items-center justify-between gap-3 rounded-xl border border-neutral-200 p-3">
                <div className="min-w-0"><b className="text-[14px]">{tr("Auto-renew from credit", "ক্রেডিট থেকে অটো-রিনিউ")}</b><div className="text-[12.5px] text-neutral-500">{b.autoRenew ? tr(`On since ${date(b.autoRenew.at)}. Bills your credit covers are paid on their due date.`, `${date(b.autoRenew.at)} থেকে চালু। ক্রেডিটে কুলালে শেষ তারিখে বিল পরিশোধ হয়।`) : tr("Off. We never charge your bKash or card by ourselves.", "বন্ধ। আমরা কখনো নিজে থেকে বিকাশ বা কার্ড থেকে টাকা কাটি না।")}</div></div>
                <button role="switch" aria-checked={!!b.autoRenew} aria-label={tr("Auto-renew from credit", "ক্রেডিট থেকে অটো-রিনিউ")} disabled={!manage || !!b.cancelledAt || !!busy} onClick={() => (b.autoRenew ? void act("auto", () => call("POST", "/auto-renew", { on: false }), tr("Auto-renew is off", "অটো-রিনিউ বন্ধ")) : setConsent(true))}
                  className={`relative h-7 w-12 shrink-0 rounded-full transition disabled:opacity-40 ${b.autoRenew ? "bg-black" : "bg-neutral-300"}`}><span className={`absolute top-0.5 h-6 w-6 rounded-full bg-white shadow transition ${b.autoRenew ? "left-[22px]" : "left-0.5"}`} /></button>
              </div>
            )}
          </Card>
        </div>
      </div>}

      <Card title={tr("Invoices", "ইনভয়েস")} pad={false}>
        {b.invoices.length === 0 ? <p className="p-6 text-center text-[13px] text-neutral-500">{tr("No invoices yet.", "এখনো কোনো ইনভয়েস নেই।")}</p> : (
          <ul className="divide-y divide-neutral-100">
            {b.invoices.map(i => (
              <li key={i.id}>
                <button onClick={() => setBill(i)} className="flex w-full flex-wrap items-center gap-3 px-4 py-3 text-left hover:bg-neutral-50 sm:px-5">
                  <span className="min-w-0 flex-1"><b className="block text-[14px]">{i.number}</b><span className="block text-[12.5px] text-neutral-500">{KIND[i.kind]} · {date(i.issuedAt)}</span></span>
                  <b className="text-[14px]">{money(i.total)}</b>
                  <StatusBadge tone={INVOICE[i.status][1]}>{INVOICE[i.status][0]}</StatusBadge>
                  <Icon name="chevronRight" size={15} className="text-neutral-400" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </Card>

      {manage && !b.cancelledAt && ["trialing", "active", "past_due"].includes(b.status) && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-neutral-200 p-4">
          <p className="min-w-0 flex-1 basis-64 text-[13px] text-neutral-600">{tr("Cancel any time. Everything works until the period ends, then your data stays readable and exportable.", "যেকোনো সময় বাতিল করুন। মেয়াদ শেষ পর্যন্ত সব চলবে, এরপর ডেটা দেখা ও এক্সপোর্ট করা যাবে।")}</p>
          <Button variant="secondary" onClick={() => setCancel(true)}>{tr("Cancel subscription", "সাবস্ক্রিপশন বাতিল")}</Button>
        </div>
      )}

      {change && <ChangeDialog change={change} b={b} onClose={() => setChange(null)} onDone={async id => { setChange(null); const v = await refresh(), i = id && v?.invoices.find(x => x.id === id); if (i && i.status === "open") setPay(i); }} />}
      {pay && <PayDialog invoice={pay} b={b} onClose={() => setPay(null)} onDone={() => { setPay(null); void refresh(); }} />}
      {bill && <BillDialog invoice={bill} status={INVOICE[bill.status]} onClose={() => setBill(null)} />}
      {consent && <AutoRenewDialog b={b} onClose={() => setConsent(false)} onAgree={() => { setConsent(false); void act("auto", () => call("POST", "/auto-renew", { on: true, text: AUTO_RENEW_TEXT }), tr("Auto-renew is on. Turn it off any time.", "অটো-রিনিউ চালু। যেকোনো সময় বন্ধ করতে পারবেন।")); }} />}
      {cancel && <CancelDialog b={b} onClose={() => setCancel(false)} onCancel={reason => { setCancel(false); void act("cancel", () => call("POST", "/cancel", { reason }), tr("Cancelled. Nothing more to pay.", "বাতিল হয়েছে। আর কিছু দিতে হবে না।")); }} />}
    </Page>
  );
}

function AddonRow({ a, has, next, cycle, manage, canBuy, onChange }: { a: Addon; has: number; next?: number; cycle: "month" | "year"; manage: boolean; canBuy: boolean; onChange: (c: Change) => void }) {
  const { tr, bn, money, num } = useLocale();
  const sms = smsInPack(a), name = say(bn ? a.nameBn : a.nameEn), once = a.billing === "once";
  return (
    <li className="flex flex-wrap items-center gap-3 px-4 py-3 sm:px-5">
      <div className="min-w-0 flex-1 basis-40">
        <b className="text-[14px]">{name}{!sms && has > 0 && a.maxQty > 1 && ` × ${num(has)}`}</b>
        <div className="text-[12.5px] text-neutral-500">{money(addonPrice(a, cycle) || a.price)} / {once ? tr("once", "একবার") : cycle === "year" ? tr("year", "বছর") : tr("month", "মাস")}{a.description ? ` · ${a.description}` : ""}</div>
        {next !== undefined && <div className="text-[12.5px] font-medium text-amber-800">{next ? tr(`${next} from the next bill on`, `পরের বিল থেকে ${num(next)}টি`) : tr("Ends with this period", "এই মেয়াদের সাথে শেষ")}</div>}
      </div>
      {manage && (sms ? <Button size="sm" variant="secondary" disabled={!canBuy} onClick={() => onChange({ kind: "sms", id: a.id, name, max: a.maxQty, perPack: sms })}>{tr("Buy", "কিনুন")}</Button> : <>
        {next !== undefined && <Button size="sm" variant="ghost" onClick={() => onChange({ kind: "addon", id: a.id, name, from: has, qty: has, once })}>{tr("Keep", "রাখুন")}</Button>}
        {has > 0 && next === undefined && !once && <Button size="sm" variant="ghost" onClick={() => onChange({ kind: "addon", id: a.id, name, from: has, qty: has - 1, once })}>{has > 1 ? tr("One less", "একটি কম") : tr("Remove", "সরান")}</Button>}
        {has < a.maxQty && next === undefined && !a.archived && <Button size="sm" variant="secondary" disabled={!canBuy} onClick={() => onChange({ kind: "addon", id: a.id, name, from: has, qty: has + 1, once })}>{has ? tr("One more", "আরও একটি") : tr("Add", "যোগ")}</Button>}
      </>)}
    </li>
  );
}

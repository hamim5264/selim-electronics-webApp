// The dialogs of the billing page in API mode: what a change costs before it is made, paying, a bill, auto-renew, cancelling.
import { useEffect, useState } from "react";
import type { BillQuote, BillResult, BillingView, InvoiceView, PayLink } from "@devengine/contracts/billing";
import { shopApi } from "../../data/shop/connected";
import { errorText } from "../../data/shop/actions";
import { LIMITS, LIMITS_BN, useEntitlement, type LimitKey } from "../../entitlements";
import { useLocale } from "../../i18n";
import Button from "../../ui/Button";
import { StatusBadge } from "../../ui/Display";
import { Select, TextInput } from "../../ui/Form";
import Icon from "../../ui/Icon";
import { Dialog } from "../../ui/Sheet";
import { useToast } from "../../ui/Toast";
import { QtyInput } from "../kit";

export type Change =
  | { kind: "plan"; id: string; name: string; up: boolean }
  | { kind: "addon"; id: string; name: string; from: number; qty: number; once: boolean }
  | { kind: "sms"; id: string; name: string; max: number; perPack: number };

type Bill = Pick<InvoiceView, "lines" | "subtotal" | "discount" | "vat" | "total">;
export function BillLines({ bill, vatPct, coupon, total }: { bill: Bill; vatPct: number; coupon?: string | null; total: string }) {
  const { tr, bn, money, num } = useLocale();
  const row = (k: string, v: string, strong = false) => <div className={`flex justify-between gap-4 ${strong ? "border-t border-neutral-200 pt-1.5 font-bold" : ""}`}><dt className={strong ? "" : "text-neutral-600"}>{k}</dt><dd className="tabular-nums">{v}</dd></div>;
  return (
    <dl className="space-y-1.5 text-[13.5px]">
      {bill.lines.map((l, i) => <div key={i} className="flex justify-between gap-4"><dt className="text-neutral-600">{bn ? l.labelBn : l.label}</dt><dd className="tabular-nums">{l.amount < 0 ? "−" : ""}{money(Math.abs(l.amount))}</dd></div>)}
      {bill.discount > 0 && row(`${tr("Discount", "ছাড়")}${coupon ? ` (${coupon})` : ""}`, `−${money(bill.discount)}`)}
      {bill.vat > 0 && row(tr(`VAT ${vatPct}%`, `ভ্যাট ${num(vatPct)}%`), money(bill.vat))}
      {row(total, money(bill.total), true)}
    </dl>
  );
}

/** Shows what the server will charge, and when the change starts, before anything happens. */
export function ChangeDialog({ change: c, b, onClose, onDone }: { change: Change; b: BillingView; onClose: () => void; onDone: (invoiceId: string | null) => void }) {
  const { tr, bn, money, date, num } = useLocale();
  const { tenant } = useEntitlement();
  const toast = useToast();
  const [packs, setPacks] = useState(1);
  const [q, setQ] = useState<BillQuote | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [again, setAgain] = useState(0);
  const qty = c.kind === "sms" ? packs : c.kind === "addon" ? c.qty : 0;
  useEffect(() => {
    let gone = false;
    const ask = c.kind === "plan" ? shopApi<BillQuote>(tenant, "POST", "/billing/plan-preview", { planId: c.id }) : shopApi<BillQuote>(tenant, "POST", "/billing/addon-preview", { addonId: c.id, qty });
    ask.then(x => { if (!gone) { setQ(x); setError(""); } }, e => { if (!gone) setError(errorText(e)); });
    return () => { gone = true; };
  }, [c, qty, tenant.slug, again]); // eslint-disable-line react-hooks/exhaustive-deps
  const standing = b.status === "restricted" || b.status === "suspended" || b.status === "past_due";
  const covered = !!q?.bill && b.credit >= q.bill.total && !(c.kind === "plan" && standing);
  // a shop that owes gets its open bill made again for the new plan; that isn't a price to agree to here
  const owes = c.kind === "plan" && standing;
  const go = async () => {
    setBusy(true);
    try {
      const total = owes ? 0 : q!.bill?.total ?? 0;
      const r = c.kind === "plan" ? await shopApi<BillResult>(tenant, "POST", "/billing/plan", { planId: c.id, total }) : await shopApi<BillResult>(tenant, "PUT", `/billing/addons/${c.id}`, { qty, total });
      if (!r.invoiceId) toast(r.when === "now" ? tr("Done. It works now.", "হয়ে গেছে। এখনই চালু।") : tr("It changes with your next bill", "পরের বিল থেকে বদলাবে"));
      onDone(r.invoiceId);
    } catch (e) {
      toast(errorText(e), "error");
      setAgain(n => n + 1); // the price may have changed: show the new one
    } finally { setBusy(false); }
  };
  const title = c.kind === "plan" ? (c.up ? tr(`Upgrade to ${c.name}`, `${c.name}-এ আপগ্রেড`) : tr(`Switch to ${c.name}`, `${c.name}-এ বদল`)) : c.kind === "sms" ? tr("Buy SMS", "এসএমএস কিনুন") : c.qty > c.from ? tr(`Add ${c.name}`, `${c.name} যোগ`) : c.qty === c.from ? tr(`Keep ${c.name}`, `${c.name} রাখুন`) : tr(`Less ${c.name}`, `${c.name} কমান`);
  const blocked = !!q?.blockers.length;
  return (
    <Dialog open onClose={onClose} title={title} size="sm" footer={<><Button variant="secondary" onClick={onClose}>{tr("Cancel", "বাতিল")}</Button>
      <Button loading={busy} disabled={!q || blocked || !!error} onClick={() => void go()}>{q?.bill && q.bill.total > 0 ? (covered ? tr("Pay from credit", "ক্রেডিট থেকে দিন") : tr("Go to payment", "পেমেন্টে যান")) : tr("Confirm", "নিশ্চিত করুন")}</Button></>}>
      <div className="space-y-4 text-[13.5px]">
        {c.kind === "sms" && <div className="flex items-center justify-between gap-3"><span><b>{c.name}</b><span className="block text-[12.5px] text-neutral-500">{tr(`${num(c.perPack * packs)} SMS. They don't expire.`, `${num(c.perPack * packs)}টি এসএমএস। মেয়াদ শেষ হয় না।`)}</span></span><QtyInput value={packs} min={1} max={c.max} label={tr("Packs", "প্যাক")} onChange={n => setPacks(Math.min(c.max, Math.max(1, Math.round(n) || 1)))} /></div>}
        {error && <p className="rounded-xl bg-red-50 px-3 py-2 text-red-800">{error}</p>}
        {!q && !error && <div className="flex justify-center p-4"><span className="h-6 w-6 animate-spin rounded-full border-2 border-black border-t-brand" /></div>}
        {q && blocked && (
          <div className="space-y-2">
            <p>{tr("You use more than it allows. Bring these down first:", "আপনার ব্যবহার এর সীমার বেশি। আগে এগুলো কমান:")}</p>
            <ul className="space-y-1">{q.blockers.map(x => <li key={x.key} className="flex justify-between rounded-lg bg-neutral-100 px-3 py-1.5"><span>{(bn ? LIMITS_BN : Object.fromEntries(Object.entries(LIMITS).map(([k, v]) => [k, v.label])) as Record<LimitKey, string>)[x.key as LimitKey] ?? x.key}</span><b>{num(x.used)} / {num(x.limit)}</b></li>)}</ul>
          </div>
        )}
        {q && !blocked && !error && (
          <>
            {q.bill && <BillLines bill={q.bill} vatPct={b.rules.vatPct} coupon={b.coupon?.code} total={tr("To pay now", "এখন দিতে হবে")} />}
            {covered && <p className="rounded-xl bg-cyan-50 px-3 py-2 text-cyan-900">{tr(`It is paid from your credit (${money(b.credit)}) when you confirm.`, `নিশ্চিত করলে আপনার ক্রেডিট (${money(b.credit)}) থেকে কাটা হবে।`)}</p>}
            <p className="text-[12.5px] text-neutral-500">
              {owes ? tr("Your open bill is made again for this plan. It starts when you pay.", "আপনার বাকি বিল এই প্ল্যান অনুযায়ী নতুন করে হবে। পরিশোধ করলেই চালু।")
                : q.bill && q.bill.total > 0 ? (c.kind === "sms" ? tr("The SMS are added as soon as you have paid.", "পরিশোধ করলেই এসএমএস যোগ হবে।") : tr("It works as soon as you have paid. If you don't pay within three days, nothing changes.", "পরিশোধ করলেই চালু হবে। তিন দিনের মধ্যে না দিলে কিছু বদলাবে না।"))
                : q.when === "now" ? tr("It starts now, with nothing to pay today. Your next bill shows the new price.", "এখনই চালু, আজ কিছু দিতে হবে না। পরের বিলে নতুন দাম থাকবে।")
                : tr(`Everything stays as it is until ${date(q.startsAt)}. Your next bill shows the new price.`, `${date(q.startsAt)} পর্যন্ত সব আগের মতো। পরের বিলে নতুন দাম থাকবে।`)}
            </p>
          </>
        )}
      </div>
    </Dialog>
  );
}

const NAMES = { bkash: ["bKash", "বিকাশ"], nagad: ["Nagad", "নগদ"], rocket: ["Rocket", "রকেট"], bank: ["Bank", "ব্যাংক"] } as const;

/** Online with DevEngine's gateway, from credit, or by hand with a transaction number that DevEngine checks. */
export function PayDialog({ invoice: i, b, onClose, onDone }: { invoice: InvoiceView; b: BillingView; onClose: () => void; onDone: () => void }) {
  const { tr, bn, money } = useLocale();
  const { tenant } = useEntitlement();
  const toast = useToast();
  const need = Math.max(0, i.total - b.credit), fromCredit = i.total - need;
  const [way, setWay] = useState<"online" | "hand">(b.online ? "online" : "hand");
  const methods = [...new Set(b.payTo.map(x => x.method))];
  const [method, setMethod] = useState<(typeof methods)[number]>(methods[0] ?? "bkash");
  const [ref, setRef] = useState("");
  const [busy, setBusy] = useState(false);
  const path = `/billing/invoices/${i.id}`;
  const run = async (f: () => Promise<void>) => { setBusy(true); try { await f(); } catch (e) { toast(errorText(e), "error"); setBusy(false); } };
  const pay = () => run(async () => {
    if (!need) { await shopApi(tenant, "POST", `${path}/pay`, { with: "credit" }); toast(tr("Paid from your credit", "ক্রেডিট থেকে পরিশোধ হয়েছে")); onDone(); return; }
    if (way === "online") { window.location.assign((await shopApi<PayLink>(tenant, "POST", `${path}/pay`, { with: "online" })).url); return; } // stays busy while the page opens
    await shopApi(tenant, "POST", `${path}/claim`, { method, ref: ref.trim() });
    toast(tr("Thank you. We check it and tell you.", "ধন্যবাদ। আমরা দেখে জানাব।"));
    onDone();
  });
  const nothing = need > 0 && !b.online && !b.payTo.length, ok = !need || way === "online" || /^[A-Za-z0-9][A-Za-z0-9 ./_-]{3,59}$/.test(ref.trim());
  const copy = (text: string) => void navigator.clipboard?.writeText(text).then(() => toast(tr("Copied", "কপি হয়েছে")), () => undefined);
  return (
    <Dialog open onClose={onClose} title={tr(`Pay ${i.number}`, `${i.number} পরিশোধ`)} size="sm" footer={<><Button variant="secondary" onClick={onClose}>{tr("Not now", "এখন না")}</Button>{!nothing && <Button loading={busy} disabled={!ok} onClick={() => void pay()}>{!need ? tr("Pay from credit", "ক্রেডিট থেকে দিন") : way === "online" ? tr(`Pay ${money(need)}`, `${money(need)} দিন`) : tr("I have paid", "আমি দিয়েছি")}</Button>}</>}>
      <div className="space-y-4 text-[13.5px]">
        <BillLines bill={i} vatPct={i.vatPct} coupon={i.couponCode} total={tr("Total", "মোট")} />
        {fromCredit > 0 && <div className="space-y-1.5"><div className="flex justify-between text-neutral-600"><span>{tr("From your credit", "আপনার ক্রেডিট থেকে")}</span><span>−{money(fromCredit)}</span></div><div className="flex justify-between font-bold"><span>{tr("You pay", "আপনি দেবেন")}</span><span>{money(need)}</span></div></div>}
        {need > 0 && b.online && b.payTo.length > 0 && (
          <div role="radiogroup" className="grid grid-cols-2 gap-2">
            {([["online", tr("Online", "অনলাইন"), tr("bKash, Nagad, card", "বিকাশ, নগদ, কার্ড")], ["hand", tr("Send it yourself", "নিজে পাঠান"), tr("We check it", "আমরা দেখে নিই")]] as const).map(([k, l, s]) => <button key={k} role="radio" aria-checked={way === k} onClick={() => setWay(k)} className={`rounded-xl border p-3 text-left ${way === k ? "border-black ring-1 ring-black" : "border-neutral-200"}`}><b className="block">{l}</b><span className="text-[12px] text-neutral-500">{s}</span></button>)}
          </div>
        )}
        {need > 0 && way === "online" && b.online && <p className="text-[12.5px] text-neutral-500">{tr("A secure SSLCommerz page opens. Everything works again as soon as the payment is confirmed.", "একটি নিরাপদ SSLCommerz পেজ খুলবে। পেমেন্ট নিশ্চিত হলেই সব চালু হবে।")}{b.online === "test" && <b className="block text-amber-800">{tr("Test mode: no real money is taken.", "টেস্ট মোড: আসল টাকা কাটা হয় না।")}</b>}</p>}
        {nothing && <p className="rounded-xl bg-neutral-100 px-3 py-2.5">{tr("Payment isn't set up yet. Please write to us and we will help you pay.", "পেমেন্ট এখনো চালু হয়নি। আমাদের লিখুন, আমরা সাহায্য করব।")} {b.rules.supportWhatsapp || b.rules.supportEmail}</p>}
        {need > 0 && way === "hand" && b.payTo.length > 0 && (
          <div className="space-y-3">
            <p>{tr(`1. Send ${money(need)} to one of these:`, `১. এর যেকোনো একটিতে ${money(need)} পাঠান:`)}</p>
            <ul className="space-y-2">{b.payTo.map((x, k) => <li key={k} className="flex items-center justify-between gap-3 rounded-xl bg-neutral-100 px-3 py-2"><span className="min-w-0 break-words"><b>{NAMES[x.method][bn ? 1 : 0]}</b> <span className="font-mono">{x.account}</span>{x.note && <span className="block text-[12px] text-neutral-500">{x.note}</span>}</span><Button size="sm" variant="ghost" onClick={() => copy(x.account)}>{tr("Copy", "কপি")}</Button></li>)}</ul>
            <p>{tr("2. Enter the transaction number from the message you get:", "২. যে মেসেজ পাবেন তার ট্রানজ্যাকশন নম্বর লিখুন:")}</p>
            {methods.length > 1 && <Select label={tr("Sent with", "যেভাবে পাঠিয়েছেন")} value={method} onChange={v => setMethod(v as typeof method)} options={methods.map(m => ({ value: m, label: NAMES[m][bn ? 1 : 0] }))} />}
            <TextInput label={tr("Transaction number", "ট্রানজ্যাকশন নম্বর")} value={ref} maxLength={60} placeholder="9XK2A7B1C" onChange={e => setRef(e.target.value.toUpperCase())} />
            <p className="text-[12.5px] text-neutral-500">{tr("Your shop isn't locked while we check. If we can't find it, we tell you.", "আমরা দেখার সময় দোকান বন্ধ হবে না। না পেলে জানাব।")}</p>
          </div>
        )}
      </div>
    </Dialog>
  );
}

export function BillDialog({ invoice: i, status, onClose }: { invoice: BillingView["invoices"][number]; status: [string, "success" | "warning" | "neutral"]; onClose: () => void }) {
  const { tr, bn, money, date } = useLocale();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const period = new Date(i.periodEnd).getTime() - new Date(i.periodStart).getTime() > 3_600_000;
  const pdf = async () => {
    setBusy(true);
    try {
      const [{ downloadInvoicePdf }, { invoiceViewDoc }] = await Promise.all([import("../../workspace/export"), import("../../workspace/reports")]);
      await downloadInvoicePdf(invoiceViewDoc(i, i.payments));
    } catch { toast(tr("The PDF couldn't be made. Try again.", "পিডিএফ তৈরি হয়নি। আবার চেষ্টা করুন।"), "error"); } finally { setBusy(false); }
  };
  return (
    <Dialog open onClose={onClose} title={i.number} size="sm" footer={<><Button variant="secondary" onClick={onClose}>{tr("Close", "বন্ধ করুন")}</Button><Button icon="arrowDown" loading={busy} onClick={() => void pdf()}>PDF</Button></>}>
      <div className="space-y-4 text-[13.5px]">
        <div className="flex items-center justify-between"><StatusBadge tone={status[1]}>{status[0]}</StatusBadge><span className="text-neutral-500">{tr("issued", "তারিখ")} {date(i.issuedAt)}</span></div>
        <BillLines bill={i} vatPct={i.vatPct} coupon={i.couponCode} total={tr("Total", "মোট")} />
        {period && <p className="text-neutral-600">{tr("For", "মেয়াদ")} {date(i.periodStart)} – {date(i.periodEnd)}</p>}
        {i.payments.length > 0 && <ul className="space-y-1 border-t border-neutral-100 pt-3">{i.payments.map(p => <li key={p.id} className="flex justify-between gap-3"><span className="min-w-0 break-words text-neutral-600">{p.method === "credit" ? tr("Your credit", "আপনার ক্রেডিট") : p.method in NAMES ? NAMES[p.method as keyof typeof NAMES][bn ? 1 : 0] : p.method === "cash" ? tr("Cash", "নগদ টাকা") : tr("Card", "কার্ড")} · {p.ref} · {date(p.at)}</span><b>{p.amount < 0 ? "−" : ""}{money(Math.abs(p.amount))}</b></li>)}</ul>}
      </div>
    </Dialog>
  );
}

export function AutoRenewDialog({ b, onClose, onAgree }: { b: BillingView; onClose: () => void; onAgree: () => void }) {
  const { tr, money } = useLocale();
  const [ok, setOk] = useState(false);
  // This text is kept with the owner's agreement as "auto-renew-v2": a change of its meaning needs a new name in contracts/billing.ts.
  return (
    <Dialog open onClose={onClose} title={tr("Turn on auto-renew?", "অটো-রিনিউ চালু করবেন?")} size="sm" footer={<><Button variant="secondary" onClick={onClose}>{tr("Not now", "এখন না")}</Button><Button disabled={!ok} onClick={onAgree}>{tr("Turn on", "চালু করুন")}</Button></>}>
      <div className="space-y-3 text-[13.5px]">
        <p>{tr(`On the day a bill for your plan is due, we pay it from your credit (now ${money(b.credit)}) if the credit covers all of it. If it doesn't, nothing is taken and you pay as usual. We never charge your bKash, Nagad or card. We remind you before each bill, and you can turn this off here any time.`,
          `প্ল্যানের বিলের শেষ তারিখে আপনার ক্রেডিট (এখন ${money(b.credit)}) পুরো বিলের জন্য যথেষ্ট হলে সেখান থেকে পরিশোধ করব। যথেষ্ট না হলে কিছুই কাটা হবে না, আপনি আগের মতো দেবেন। আমরা কখনো আপনার বিকাশ, নগদ বা কার্ড থেকে টাকা কাটি না। প্রতি বিলের আগে মনে করিয়ে দেব, আর যেকোনো সময় এখানে বন্ধ করতে পারবেন।`)}</p>
        <label className="flex items-start gap-3"><input type="checkbox" className="mt-0.5 h-5 w-5 accent-black" checked={ok} onChange={e => setOk(e.target.checked)} /><span>{tr("I agree to automatic renewal from my credit.", "আমার ক্রেডিট থেকে স্বয়ংক্রিয় নবায়নে আমি রাজি।")}</span></label>
      </div>
    </Dialog>
  );
}

export function CancelDialog({ b, onClose, onCancel }: { b: BillingView; onClose: () => void; onCancel: (reason: string | null) => void }) {
  const { tr, date } = useLocale();
  const [reason, setReason] = useState("");
  const end = b.endsAt ? date(b.endsAt) : tr("the period ends", "মেয়াদ শেষ");
  const li = (text: string) => <li className="flex gap-2"><Icon name="check" size={16} className="mt-0.5 shrink-0" />{text}</li>;
  return (
    <Dialog open onClose={onClose} title={tr("Cancel at the end of the period?", "মেয়াদ শেষে বাতিল?")} size="sm" footer={<><Button variant="secondary" onClick={onClose}>{tr("Keep my plan", "প্ল্যান রাখুন")}</Button><Button variant="danger" onClick={() => onCancel(reason || null)}>{tr("Cancel subscription", "সাবস্ক্রিপশন বাতিল")}</Button></>}>
      <div className="space-y-4">
        <ul className="space-y-2 text-[13.5px]">
          {li(tr(`Everything works until ${end}.`, `${end} পর্যন্ত সব চলবে।`))}
          {li(tr("After that the shop is read-only: you can see and export everything, but not sell. Its website closes too.", "এরপর শুধু দেখা যাবে: সব দেখা ও এক্সপোর্ট করা যাবে, বিক্রি নয়। ওয়েবসাইটও বন্ধ হবে।"))}
          {li(tr("Open bills for your plan are dropped. Come back any time with one tap.", "প্ল্যানের বাকি বিল বাদ হবে। এক ট্যাপে যেকোনো সময় ফিরে আসুন।"))}
        </ul>
        <Select label={tr("Why? (optional, it helps us improve)", "কেন? (ঐচ্ছিক, আমাদের উন্নতিতে সাহায্য করে)")} value={reason} onChange={setReason} options={[{ value: "", label: tr("Prefer not to say", "বলতে চাই না") }, { value: "price", label: tr("Too expensive", "দাম বেশি") }, { value: "missing", label: tr("Missing something I need", "দরকারি কিছু নেই") }, { value: "closing", label: tr("I'm closing the shop", "দোকান বন্ধ করছি") }, { value: "other_app", label: tr("Moving to another app", "অন্য অ্যাপে যাচ্ছি") }, { value: "other", label: tr("Something else", "অন্য কিছু") }]} />
      </div>
    </Dialog>
  );
}

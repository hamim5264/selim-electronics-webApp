// Home setup checklist with a progress ring (docs/phase-C §3.1). Dismissible once everything is done.
import { useLocale } from "../../i18n";
import { useShopRun } from "../../data/shop/actions";
import { countedProducts } from "../../data/shop/core";
import { useShop } from "../../data/shop/store";
import { useWebsite } from "../../data/shop/useWebsite";
import Button from "../../ui/Button";
import Icon from "../../ui/Icon";
import { useMerchantNav, useWritable } from "../kit";

export function useChecklist() {
  const { tr } = useLocale();
  const db = useShop(d => d);
  const p = db.settings.payments, site = useWebsite();
  const items = [
    { id: "products", done: countedProducts(db) > 0, label: tr("Add products", "পণ্য যোগ করুন"), hint: tr("Your catalogue powers the POS and online store", "POS ও অনলাইন স্টোরের জন্য"), go: "products/new", icon: "products" },
    { id: "staff", done: db.invites.length > 0 || db.members.length > 3, label: tr("Invite staff", "স্টাফ আমন্ত্রণ"), hint: tr("Cashiers sign in with their own PIN", "ক্যাশিয়াররা নিজের পিন দিয়ে ঢুকবেন"), go: "employees", icon: "employees" },
    { id: "sale", done: db.sales.length > 0, label: tr("Make your first sale", "প্রথম বিক্রি করুন"), hint: tr("Open the POS and sell one item", "POS খুলে একটি পণ্য বিক্রি করুন"), go: "pos", icon: "pos" },
    { id: "payments", done: p.bkash || p.nagad || p.card || p.bangla_qr || p.rocket || p.upay, label: tr("Set up payments", "পেমেন্ট সেটআপ"), hint: tr("bKash, Nagad, card or Bangla QR", "বিকাশ, নগদ, কার্ড বা বাংলা QR"), go: "settings", icon: "wallet" },
    { id: "store", done: site.live, label: tr("Publish your online store", "অনলাইন স্টোর প্রকাশ"), hint: tr("Customers order from your own link", "গ্রাহকরা আপনার লিংক থেকে অর্ডার করবেন"), go: "online-store", icon: "globe" },
    { id: "courier", done: db.onboarding.courierConnected, label: tr("Connect a courier", "কুরিয়ার যুক্ত করুন"), hint: tr("Pathao, Steadfast or RedX", "পাঠাও, স্টেডফাস্ট বা রেডএক্স"), go: "delivery", icon: "truck" },
  ];
  return { items, done: items.filter(i => i.done).length, dismissed: db.onboarding.checklistDismissed };
}

export default function SetupChecklist() {
  const { tr, num } = useLocale();
  const { go } = useMerchantNav();
  const run = useShopRun();
  const writable = useWritable();
  const { items, done, dismissed } = useChecklist();
  if (dismissed) return null;
  const all = done === items.length;
  const r = 26, c = 2 * Math.PI * r;
  const left = items.filter(i => !i.done);
  // Nearly done: a slim bar with only the remaining steps, so it doesn't push today's numbers down.
  if (!all && left.length <= 2) {
    return (
      <section className="flex flex-col gap-3 rounded-2xl border border-neutral-200 bg-white p-4 sm:flex-row sm:items-center sm:px-5" aria-label={tr("Setup checklist", "সেটআপ চেকলিস্ট")}>
        <div className="min-w-0 sm:w-56">
          <div className="text-[13.5px] font-semibold">{tr("Almost set up", "সেটআপ প্রায় শেষ")} · {num(done)}/{num(items.length)}</div>
          <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-neutral-100"><div className="h-full rounded-full bg-brand" style={{ width: `${(done / items.length) * 100}%` }} /></div>
        </div>
        <div className="flex flex-1 flex-wrap gap-2">
          {left.map(i => (
            <button key={i.id} onClick={() => go(i.go)} className="inline-flex items-center gap-2 rounded-full border border-neutral-200 py-1.5 pl-1.5 pr-3 text-[13px] font-semibold hover:border-black">
              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-neutral-100"><Icon name={i.icon} size={13} /></span>
              {i.label}<Icon name="chevronRight" size={14} className="text-neutral-400" />
            </button>
          ))}
        </div>
      </section>
    );
  }
  return (
    <section className="overflow-hidden rounded-3xl bg-[#0a0a0a] text-white" aria-label={tr("Setup checklist", "সেটআপ চেকলিস্ট")}>
      <div className="flex flex-wrap items-center gap-4 px-5 pt-5 sm:px-6">
        <svg width="64" height="64" viewBox="0 0 64 64" className="shrink-0" role="img" aria-label={tr("{n} of {t} done", "{t}টির মধ্যে {n}টি সম্পন্ন", { n: done, t: items.length })}>
          <circle cx="32" cy="32" r={r} fill="none" stroke="rgba(255,255,255,0.12)" strokeWidth="6" />
          <circle cx="32" cy="32" r={r} fill="none" stroke="#00D4F0" strokeWidth="6" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - done / items.length)} transform="rotate(-90 32 32)" className="transition-[stroke-dashoffset] duration-500" />
          <text x="32" y="37" textAnchor="middle" fontSize="15" fontWeight="700" fill="white">{num(done)}/{num(items.length)}</text>
        </svg>
        <div className="min-w-0 flex-1">
          <h2 className="text-[17px] font-bold">{all ? tr("You're all set", "সব প্রস্তুত") : tr("Finish setting up your shop", "দোকান সেটআপ শেষ করুন")}</h2>
          <p className="text-[13px] text-neutral-400">{all ? tr("Everything is ready. You can hide this card.", "সব প্রস্তুত। কার্ডটি লুকাতে পারেন।") : tr(items.length - done === 1 ? "1 step left" : "{n} steps left", "আর {n}টি ধাপ বাকি", { n: num(items.length - done) })}</p>
        </div>
        {all && writable && <Button variant="secondary" size="sm" onClick={() => run(d => ({ ...d, onboarding: { ...d.onboarding, checklistDismissed: true } }))}>{tr("Hide", "লুকান")}</Button>}
      </div>
      <ul className="mt-4 grid gap-px bg-white/10 sm:grid-cols-2 xl:grid-cols-3">
        {items.map(i => (
          <li key={i.id} className="bg-[#0a0a0a]">
            <button onClick={() => go(i.go)} className="flex w-full items-center gap-3 px-5 py-3.5 text-left hover:bg-white/[0.04] sm:px-6">
              <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${i.done ? "bg-brand text-black" : "bg-white/10 text-neutral-300"}`}>{i.done ? <Icon name="check" size={15} stroke={2.6} /> : <Icon name={i.icon} size={15} />}</span>
              <span className="min-w-0 flex-1">
                <span className={`block text-[14px] font-semibold ${i.done ? "text-neutral-400 line-through decoration-white/30" : ""}`}>{i.label}</span>
                <span className="block truncate text-[12px] text-neutral-500">{i.hint}</span>
              </span>
              {!i.done && <Icon name="chevronRight" size={16} className="text-neutral-500" />}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

// Customer profile (docs/phase-D §3): Khata, Purchases, Loyalty, Gift cards, Notes, Addresses.
// The sticky bar keeps Got / Gave / Remind one tap away on a phone.
import { useState } from "react";
import { useEntitlement } from "../../entitlements";
import { mockNow } from "../../data/mock/store";
import { errorText, useShopRun } from "../../data/shop/actions";
import { saveCustomerTx } from "../../data/shop/core";
import { customerAgeing } from "../../data/shop/ledger";
import { adjustPointsTx, pointsValue } from "../../data/shop/money";
import { useShop } from "../../data/shop/store";
import type { Address } from "../../data/shop/types";
import { useLocale } from "../../i18n";
import Avatar from "../../ui/Avatar";
import Button from "../../ui/Button";
import { StatusBadge } from "../../ui/Display";
import { TextInput } from "../../ui/Form";
import { Dialog } from "../../ui/Sheet";
import { EmptyState } from "../../ui/States";
import { useToast } from "../../ui/Toast";
import { Card, Page, Tabs, useMerchantNav, useWritable } from "../kit";
import { SaleStatusBadge } from "../sales/shared";
import { BalanceText, useNames } from "../money/shared";
import { RiskBadge, useRisk } from "../orders/shared";
import CustomerForm from "./CustomerForm";
import EntrySheet, { type EntryKind } from "./EntrySheet";
import KhataLedger from "./KhataLedger";
import { ReminderSheet, StatementShare } from "./ReminderSheet";

type Tab = "khata" | "purchases" | "loyalty" | "cards" | "notes" | "addresses";

export default function CustomerProfile({ id }: { id: string }) {
  const { tr, bn, money, num, date } = useLocale();
  const { can } = useEntitlement();
  const writable = useWritable();
  const { go } = useMerchantNav();
  const names = useNames();
  const db = useShop(d => d);
  const c = db.customers.find(x => x.id === id);
  const risk = useRisk(c?.phone ?? "");
  const [tab, setTab] = useState<Tab>(can("khata.core") ? "khata" : "purchases");
  const [entry, setEntry] = useState<EntryKind | null>(null);
  const [remind, setRemind] = useState(false);
  const [share, setShare] = useState(false);
  const [edit, setEdit] = useState(false);
  if (!c) return <Page title={tr("Customer", "গ্রাহক")} back={{ label: tr("Customers", "গ্রাহক"), to: "customers" }}><EmptyState title={tr("Customer not found", "গ্রাহক পাওয়া যায়নি")} /></Page>;

  const sales = db.sales.filter(s => s.customerId === c.id);
  const spent = sales.filter(s => s.status !== "void").reduce((t, s) => t + s.total, 0);
  const group = db.customerGroups.find(g => g.id === c.groupId);
  const ageing = customerAgeing(db, c.id, mockNow());
  const cards = db.giftCards.filter(g => g.customerId === c.id);
  const reminder = db.reminders.find(r => r.customerId === c.id && r.active);
  const name = bn && c.nameBn ? c.nameBn : c.nameEn;
  const tabs: { value: Tab; label: string; count?: number }[] = [
    ...(can("khata.core") ? [{ value: "khata" as Tab, label: tr("Khata", "খাতা") }] : []),
    { value: "purchases", label: tr("Purchases", "কেনাকাটা"), count: sales.length },
    ...(can("promo.loyalty") ? [{ value: "loyalty" as Tab, label: tr("Loyalty", "লয়্যালটি") }] : []),
    ...(cards.length || can("promo.gift_cards") ? [{ value: "cards" as Tab, label: tr("Gift cards", "গিফট কার্ড"), count: cards.length }] : []),
    { value: "notes", label: tr("Notes", "নোট") },
    { value: "addresses", label: tr("Addresses", "ঠিকানা"), count: c.addresses?.length ?? 0 },
  ];

  return (
    <Page title={name} back={{ label: tr("Customers", "গ্রাহক"), to: "customers" }}
      subtitle={<span className="flex flex-wrap items-center gap-2"><a href={`tel:${c.phone}`} className="tabular-nums hover:text-black">{c.phone}</a>{risk && (risk.delivered + risk.returned > 0 || risk.blocked) && <RiskBadge risk={risk} />}{group && <StatusBadge tone="brand" dot={false}>{bn ? group.nameBn : group.name}{group.discountPct ? ` · ${group.discountPct}%` : ""}</StatusBadge>}{!c.optInSms && <StatusBadge>{tr("No SMS", "এসএমএস বন্ধ")}</StatusBadge>}</span>}
      actions={<>
        {can("khata.core") && <Button variant="secondary" icon="external" onClick={() => setShare(true)} disabled={!writable}>{tr("Share statement", "স্টেটমেন্ট শেয়ার")}</Button>}
        <Button variant="secondary" icon="settings" disabled={!writable} onClick={() => setEdit(true)}>{tr("Edit", "সম্পাদনা")}</Button>
      </>}>
      <div className="flex items-center gap-4 rounded-2xl border border-neutral-200 bg-white p-4 sm:p-5">
        <Avatar name={c.nameEn} size={52} />
        <div className="grid flex-1 grid-cols-2 gap-3 sm:grid-cols-4">
          <div><div className="text-[11px] font-semibold uppercase tracking-[0.1em] text-neutral-500">{c.due >= 0 ? tr("Owes you", "বাকি") : tr("Advance", "অগ্রিম")}</div><BalanceText paisa={c.due} className="text-[22px] font-bold" /></div>
          <div><div className="text-[11px] font-semibold uppercase tracking-[0.1em] text-neutral-500">{tr("Credit limit", "বাকির সীমা")}</div><div className="text-[17px] font-bold tabular-nums">{c.creditLimit != null ? money(c.creditLimit) : tr("None", "নেই")}</div>{c.creditLimit != null && c.due > c.creditLimit && <span className="text-[11.5px] font-semibold text-red-600">{tr("Over the limit", "সীমার বেশি")}</span>}</div>
          <div><div className="text-[11px] font-semibold uppercase tracking-[0.1em] text-neutral-500">{tr("Spent", "মোট কেনা")}</div><div className="text-[17px] font-bold tabular-nums">{money(spent)}</div><span className="text-[11.5px] text-neutral-500">{num(sales.length)} {tr("invoices", "ইনভয়েস")}</span></div>
          <div><div className="text-[11px] font-semibold uppercase tracking-[0.1em] text-neutral-500">{tr("Oldest due", "পুরোনো বাকি")}</div><div className={`text-[17px] font-bold tabular-nums ${ageing.oldestDays >= db.settings.khata.overdueDays ? "text-red-600" : ""}`}>{c.due > 0 ? tr(`${ageing.oldestDays} days`, `${num(ageing.oldestDays)} দিন`) : "—"}</div>{reminder && <span className="text-[11.5px] text-neutral-500">{tr(`Reminder every ${reminder.everyDays}d`, `প্রতি ${num(reminder.everyDays)} দিনে রিমাইন্ডার`)}</span>}</div>
        </div>
      </div>
      <Tabs value={tab} onChange={setTab} tabs={tabs} />

      {tab === "khata" && <KhataLedger customerId={c.id} />}
      {tab === "purchases" && (sales.length ? (
        <ul className="divide-y divide-neutral-100 rounded-2xl border border-neutral-200 bg-white">
          {sales.map(s => (
            <li key={s.id}><button onClick={() => go(`sales/${s.id}`)} className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-neutral-50">
              <span className="min-w-0 flex-1"><span className="block text-[13.5px] font-semibold text-black">{s.invoiceNo}</span><span className="block truncate text-[12px] text-neutral-500">{date(s.createdAt, true)} · {s.lines.length} {tr("items", "পণ্য")} · {names.branch(s.branchId)}</span></span>
              <SaleStatusBadge status={s.status} />
              <span className="w-24 text-right text-[13.5px] font-semibold tabular-nums">{money(s.total)}</span>
            </button></li>
          ))}
        </ul>
      ) : <EmptyState icon="receipt" title={tr("No purchases yet", "এখনো কোনো কেনাকাটা নেই")} />)}
      {tab === "loyalty" && <LoyaltyTab customerId={c.id} />}
      {tab === "cards" && (cards.length ? (
        <div className="grid gap-3 sm:grid-cols-2">
          {cards.map(g => (
            <button key={g.id} onClick={() => go(`gift-cards/${g.code}`)} className="rounded-2xl border border-neutral-200 bg-white p-4 text-left hover:border-black">
              <div className="flex items-center justify-between"><code className="text-[14px] font-bold">{g.code}</code><StatusBadge tone={g.status === "active" ? "success" : "neutral"}>{g.kind === "store_credit" ? tr("Store credit", "স্টোর ক্রেডিট") : tr("Gift card", "গিফট কার্ড")}</StatusBadge></div>
              <div className="mt-2 text-[22px] font-bold tabular-nums">{money(g.balance)}</div>
              <div className="text-[12px] text-neutral-500">{tr(`of ${money(g.initial)} · since ${date(g.createdAt)}`, `${money(g.initial)}-এর মধ্যে · ${date(g.createdAt)} থেকে`)}</div>
            </button>
          ))}
        </div>
      ) : <EmptyState icon="card" title={tr("No gift cards or store credit", "কোনো গিফট কার্ড বা স্টোর ক্রেডিট নেই")} />)}
      {tab === "notes" && <NotesTab customerId={c.id} />}
      {tab === "addresses" && <AddressesTab customerId={c.id} />}

      {can("khata.core") && writable && (
        <div className="sticky bottom-20 z-20 grid grid-cols-3 gap-2 rounded-2xl border border-neutral-200 bg-white/95 p-2 shadow-lg backdrop-blur sm:bottom-4">
          <Button size="lg" className="!bg-cyan-700 hover:!bg-cyan-800" onClick={() => setEntry("got")}>{tr("Got", "পেলাম")}</Button>
          <Button size="lg" onClick={() => setEntry("gave")}>{tr("Gave", "দিলাম")}</Button>
          <Button size="lg" variant="secondary" icon="send" disabled={c.due <= 0} onClick={() => setRemind(true)}>{tr("Remind", "মনে করান")}</Button>
        </div>
      )}
      <EntrySheet open={!!entry} kind={entry ?? "got"} customerId={c.id} onClose={() => setEntry(null)} />
      {remind && <ReminderSheet customerId={c.id} onClose={() => setRemind(false)} />}
      {share && <StatementShare customerId={c.id} onClose={() => setShare(false)} />}
      <CustomerForm customer={edit ? c : undefined} onClose={() => setEdit(false)} />
    </Page>
  );
}

function LoyaltyTab({ customerId }: { customerId: string }) {
  const { tr, money, num, date } = useLocale();
  const run = useShopRun();
  const toast = useToast();
  const writable = useWritable();
  const c = useShop(d => d.customers.find(x => x.id === customerId))!;
  const txns = useShop(d => d.loyaltyTxns).filter(t => t.customerId === customerId).slice().sort((a, b) => b.at.localeCompare(a.at));
  const cfg = useShop(d => d.settings.loyalty);
  const sales = useShop(d => d.sales);
  const [open, setOpen] = useState(false);
  const [pts, setPts] = useState("");
  const [note, setNote] = useState("");
  const KIND: Record<string, [string, string]> = { earn: ["Earned", "অর্জিত"], redeem: ["Redeemed", "ব্যবহৃত"], reverse: ["Taken back (return)", "ফেরত বাদ"], refund: ["Refunded", "ফেরত"], expire: ["Expired", "মেয়াদোত্তীর্ণ"], adjust: ["Adjusted", "সমন্বয়"] };
  const adjust = () => {
    try { run((d, ctx) => adjustPointsTx(d, customerId, Math.round(Number(pts)), note, ctx)); toast(tr("Points adjusted", "পয়েন্ট সমন্বয় হয়েছে"), "success"); setOpen(false); setPts(""); setNote(""); }
    catch (e) { toast(errorText(e), "error"); }
  };
  return (
    <div className="space-y-3">
      <Card>
        <div className="flex flex-wrap items-center gap-4">
          <div className="flex-1"><div className="text-[12px] text-neutral-500">{tr("Points balance", "পয়েন্ট ব্যালান্স")}</div><div className="text-[26px] font-bold tabular-nums">{num(c.loyaltyPoints)}</div><div className="text-[12px] text-neutral-500">{tr(`Worth ${money(pointsValue(c.loyaltyPoints, cfg.redeemValuePerPoint))} · min ${cfg.minRedeem} to redeem`, `মূল্য ${money(pointsValue(c.loyaltyPoints, cfg.redeemValuePerPoint))} · ন্যূনতম ${num(cfg.minRedeem)}`)}</div></div>
          <Button variant="secondary" disabled={!writable} onClick={() => setOpen(true)}>{tr("Adjust points", "পয়েন্ট সমন্বয়")}</Button>
        </div>
      </Card>
      {txns.length ? (
        <ul className="divide-y divide-neutral-100 rounded-2xl border border-neutral-200 bg-white">
          {txns.map(t => (
            <li key={t.id} className="flex items-center gap-3 px-4 py-2.5">
              <span className="min-w-0 flex-1"><span className="block text-[13.5px] font-semibold">{tr(KIND[t.kind][0], KIND[t.kind][1])}{t.saleId ? ` · ${sales.find(s => s.id === t.saleId)?.invoiceNo ?? ""}` : ""}</span><span className="block truncate text-[12px] text-neutral-500">{date(t.at, true)}{t.note ? ` · ${t.note}` : ""}</span></span>
              <span className={`font-semibold tabular-nums ${t.points > 0 ? "text-cyan-700" : "text-neutral-700"}`}>{t.points > 0 ? "+" : ""}{num(t.points)}</span>
            </li>
          ))}
        </ul>
      ) : <EmptyState icon="sparkle" title={tr("No points yet", "এখনো পয়েন্ট নেই")} />}
      <Dialog open={open} onClose={() => setOpen(false)} title={tr("Adjust points", "পয়েন্ট সমন্বয়")} size="sm"
        footer={<><Button variant="ghost" onClick={() => setOpen(false)}>{tr("Cancel", "বাতিল")}</Button><Button disabled={!Number(pts) || note.trim().length < 3} onClick={adjust}>{tr("Save", "সংরক্ষণ")}</Button></>}>
        <div className="space-y-3">
          <TextInput label={tr("Points (+ to add, − to remove)", "পয়েন্ট (+ যোগ, − বাদ)")} inputMode="numeric" value={pts} onChange={e => setPts(e.target.value.replace(/[^0-9-]/g, ""))} />
          <TextInput label={tr("Reason", "কারণ")} value={note} onChange={e => setNote(e.target.value)} />
        </div>
      </Dialog>
    </div>
  );
}

function NotesTab({ customerId }: { customerId: string }) {
  const { tr, date } = useLocale();
  const run = useShopRun();
  const toast = useToast();
  const writable = useWritable();
  const names = useNames();
  const c = useShop(d => d.customers.find(x => x.id === customerId))!;
  const audit = useShop(d => d.audit).filter(a => a.customerId === customerId);
  const [notes, setNotes] = useState(c.notes ?? "");
  const save = () => { try { run((d, ctx) => saveCustomerTx(d, { ...c, notes: notes.trim() || undefined }, ctx)); toast(tr("Saved", "সংরক্ষিত")); } catch (e) { toast(errorText(e), "error"); } };
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card title={tr("Notes", "নোট")}>
        <textarea value={notes} onChange={e => setNotes(e.target.value)} rows={6} disabled={!writable} aria-label={tr("Notes", "নোট")}
          className="w-full rounded-xl border border-neutral-200 p-3 text-[13.5px] outline-none focus:border-black" placeholder={tr("Pays on the 5th, prefers bKash…", "৫ তারিখে দেন, বিকাশ পছন্দ…")} />
        <div className="mt-2 flex justify-end"><Button size="sm" disabled={!writable || notes === (c.notes ?? "")} onClick={save}>{tr("Save notes", "নোট সংরক্ষণ")}</Button></div>
      </Card>
      <Card title={tr("Activity", "কার্যক্রম")} subtitle={tr("Every khata action is recorded", "প্রতিটি খাতা কাজ রেকর্ড হয়")}>
        {audit.length ? (
          <ul className="space-y-2.5">
            {audit.slice(0, 40).map(a => <li key={a.id} className="text-[12.5px]"><span className="font-semibold text-black">{a.action.replace(/[._]/g, " ")}</span>{a.detail ? <span className="text-neutral-600"> · {a.detail}</span> : null}<span className="block text-neutral-500">{date(a.at, true)} · {names.staff(a.by)}</span></li>)}
          </ul>
        ) : <p className="text-[13px] text-neutral-500">{tr("Nothing yet", "এখনো কিছু নেই")}</p>}
      </Card>
    </div>
  );
}

function AddressesTab({ customerId }: { customerId: string }) {
  const { tr } = useLocale();
  const run = useShopRun();
  const toast = useToast();
  const writable = useWritable();
  const c = useShop(d => d.customers.find(x => x.id === customerId))!;
  const [f, setF] = useState<Address | null>(null);
  const list = c.addresses ?? [];
  const save = (next: Address[]) => { try { run((d, ctx) => saveCustomerTx(d, { ...c, addresses: next }, ctx)); toast(tr("Saved", "সংরক্ষিত")); setF(null); } catch (e) { toast(errorText(e), "error"); } };
  return (
    <div className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2">
        {list.map(a => (
          <div key={a.id} className="rounded-2xl border border-neutral-200 bg-white p-4">
            <div className="flex items-center justify-between"><span className="text-[13.5px] font-bold">{a.label}</span>
              {writable && <span className="flex gap-1"><Button size="sm" variant="ghost" onClick={() => setF(a)}>{tr("Edit", "সম্পাদনা")}</Button><Button size="sm" variant="ghost" onClick={() => save(list.filter(x => x.id !== a.id))}>{tr("Remove", "মুছুন")}</Button></span>}</div>
            <p className="mt-1 text-[13px] text-neutral-700">{a.line}{a.area ? `, ${a.area}` : ""}{a.district ? `, ${a.district}` : ""}</p>
            {a.phone && <p className="text-[12px] text-neutral-500">{a.phone}</p>}
          </div>
        ))}
      </div>
      {!list.length && <EmptyState icon="mapPin" title={tr("No addresses", "কোনো ঠিকানা নেই")} body={tr("Used for deliveries and the Mushak-6.3 buyer details.", "ডেলিভারি ও মূসক-৬.৩ ক্রেতার তথ্যে লাগে।")} />}
      {writable && <Button variant="secondary" icon="plus" onClick={() => setF({ id: `ad_${Date.now().toString(36)}`, label: tr("Home", "বাসা"), line: "" })}>{tr("Add address", "ঠিকানা যোগ")}</Button>}
      <Dialog open={!!f} onClose={() => setF(null)} title={tr("Address", "ঠিকানা")}
        footer={<><Button variant="ghost" onClick={() => setF(null)}>{tr("Cancel", "বাতিল")}</Button><Button disabled={!f?.line.trim()} onClick={() => f && save(list.some(x => x.id === f.id) ? list.map(x => (x.id === f.id ? f : x)) : [...list, f])}>{tr("Save", "সংরক্ষণ")}</Button></>}>
        {f && <div className="space-y-3">
          <TextInput label={tr("Label", "লেবেল")} value={f.label} onChange={e => setF({ ...f, label: e.target.value })} />
          <TextInput label={tr("House, road", "বাড়ি, রোড")} value={f.line} onChange={e => setF({ ...f, line: e.target.value })} />
          <div className="grid grid-cols-2 gap-3"><TextInput label={tr("Area", "এলাকা")} value={f.area ?? ""} onChange={e => setF({ ...f, area: e.target.value })} /><TextInput label={tr("District", "জেলা")} value={f.district ?? ""} onChange={e => setF({ ...f, district: e.target.value })} /></div>
          <TextInput label={tr("Phone (optional)", "ফোন (ঐচ্ছিক)")} value={f.phone ?? ""} onChange={e => setF({ ...f, phone: e.target.value })} />
        </div>}
      </Dialog>
    </div>
  );
}

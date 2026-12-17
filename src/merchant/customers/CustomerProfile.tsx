// Customer profile (docs/phase-D §3): Khata, Purchases, Loyalty, Gift cards, Notes, Addresses.
// The sticky bar keeps Got / Gave / Remind one tap away on a phone.
import { useState } from "react";
import { useEntitlement } from "../../entitlements";
import { mockNow } from "../../data/mock/store";
import { shopConnected } from "../../data/shop/connected";
import { customerAgeing } from "../../data/shop/ledger";
import { pointsValue } from "../../data/shop/money";
import { useMoneyActions } from "../../data/shop/moneyActions";
import { useSaving } from "../../data/shop/shopActions";
import { useShop } from "../../data/shop/store";
import { useTillActions } from "../../data/shop/tillActions";
import type { Address, Customer } from "../../data/shop/types";
import { useCustomerDetail, useCustomerKhata } from "../../data/shop/useMoney";
import { useServerSales } from "../../data/shop/useSales";
import { useLocale } from "../../i18n";
import Avatar from "../../ui/Avatar";
import Button from "../../ui/Button";
import { useConfirm } from "../../ui/Confirm";
import { StatusBadge } from "../../ui/Display";
import { TextInput } from "../../ui/Form";
import { Dialog } from "../../ui/Sheet";
import { EmptyState } from "../../ui/States";
import { useToast } from "../../ui/Toast";
import { useCan } from "../access";
import { CustomerWork } from "../service/SaleActions";
import { Card, KV, Page, Tabs, useMerchantNav } from "../kit";
import SalesTable from "../sales/SalesTable";
import { SaleStatusBadge } from "../sales/shared";
import { BalanceText, WhenLoaded, useNames } from "../money/shared";
import { RiskBadge, useRisk } from "../orders/shared";
import CustomerForm from "./CustomerForm";
import EntrySheet, { type EntryKind } from "./EntrySheet";
import KhataLedger from "./KhataLedger";
import { ReminderSheet, StatementShare } from "./ReminderSheet";

type Tab = "khata" | "purchases" | "loyalty" | "cards" | "notes" | "addresses";

export default function CustomerProfile({ id }: { id: string }) {
  const { tr, bn, money, num, date } = useLocale();
  const { can } = useEntitlement();
  const allowed = useCan();
  const { go } = useMerchantNav();
  const names = useNames();
  const toast = useToast();
  const confirm = useConfirm();
  const till = useTillActions();
  const [busy, saving] = useSaving();
  const db = useShop(d => d);
  const seesKhata = can("khata.core") && allowed("khata.view"), seesSales = allowed("sales.view");
  const loaded = useCustomerDetail(id);
  const ledger = useCustomerKhata(seesKhata ? id : null);
  const bought = useServerSales(shopConnected && seesSales ? { customerId: id } : null);
  const { detail } = loaded;
  const archived = !!detail?.archivedAt;
  const inList = db.customers.find(x => x.id === id);
  const found = archived ? loaded.customer : inList ?? loaded.customer;
  // addresses come with this page only
  const c: Customer | null | undefined = found && detail ? { ...found, addresses: detail.addresses } : found;
  const risk = useRisk(c?.phone ?? "");
  const [tab, setTab] = useState<Tab>(seesKhata ? "khata" : "purchases");
  const [entry, setEntry] = useState<EntryKind | null>(null);
  const [remind, setRemind] = useState(false);
  const [share, setShare] = useState(false);
  const [edit, setEdit] = useState(false);
  const back = { label: tr("Customers", "গ্রাহক"), to: "customers" };
  if (!c || !loaded.ready) return <Page title={c ? (bn && c.nameBn ? c.nameBn : c.nameEn) : tr("Customer", "গ্রাহক")} back={back}><WhenLoaded of={[loaded]}><EmptyState title={tr("Customer not found", "গ্রাহক পাওয়া যায়নি")} /></WhenLoaded></Page>;

  const editable = !archived && allowed("customers.edit", { write: true });
  const writable = !archived && can("khata.core") && allowed("khata.write", { write: true });
  const sales = db.sales.filter(s => s.customerId === c.id);
  const spent = detail ? detail.stats.spent : sales.filter(s => s.status !== "void").reduce((t, s) => t + s.total, 0);
  const invoices = detail ? detail.stats.salesCount : sales.length;
  const list = shopConnected ? db.priceLists.find(l => l.id === c.priceListId) : undefined;
  const group = db.customerGroups.find(g => g.id === c.groupId);
  const ageing = customerAgeing(db, c.id, mockNow());
  const cards = detail ? detail.cards.map(g => db.giftCards.find(x => x.id === g.id) ?? g) : db.giftCards.filter(g => g.customerId === c.id);
  const reminder = db.reminders.find(r => r.customerId === c.id && r.active);
  const name = bn && c.nameBn ? c.nameBn : c.nameEn;
  const tabs: { value: Tab; label: string; count?: number }[] = [
    ...(seesKhata ? [{ value: "khata" as Tab, label: tr("Khata", "খাতা") }] : []),
    { value: "purchases", label: tr("Purchases", "কেনাকাটা"), count: invoices },
    ...(can("promo.loyalty") ? [{ value: "loyalty" as Tab, label: tr("Loyalty", "লয়্যালটি") }] : []),
    ...(cards.length || can("promo.gift_cards") ? [{ value: "cards" as Tab, label: tr("Gift cards", "গিফট কার্ড"), count: cards.length }] : []),
    { value: "notes", label: tr("Notes", "নোট") },
    { value: "addresses", label: tr("Addresses", "ঠিকানা"), count: c.addresses?.length ?? 0 },
  ];
  const archive = async (on: boolean) => {
    if (on && !(await confirm({
      title: tr("Remove {n}?", "{n} কে সরাবেন?", { n: name }), confirmLabel: tr("Remove", "সরান"), tone: "danger",
      body: tr("The customer leaves the lists and the till. Their invoices and khata stay, and you can bring them back.", "গ্রাহক তালিকা ও ক্যাশ কাউন্টার থেকে সরে যাবে। চালান ও খাতা থাকবে, পরে ফিরিয়ে আনা যাবে।"),
    }))) return;
    await saving(async () => {
      await till.archiveCustomer(c.id, on);
      loaded.reload();
      toast(on ? tr("Customer removed", "গ্রাহক সরানো হয়েছে") : tr("Customer is back", "গ্রাহক ফিরেছে"));
    });
  };

  return (
    <Page title={name} back={back}
      subtitle={<span className="flex flex-wrap items-center gap-2"><a href={`tel:${c.phone}`} className="tabular-nums hover:text-black">{c.phone.replace("+880", "0")}</a>{archived && <StatusBadge>{tr("Removed", "সরানো")}</StatusBadge>}{risk && (risk.delivered + risk.returned > 0 || risk.blocked) && <RiskBadge risk={risk} />}{group && <StatusBadge tone="brand" dot={false}>{bn ? group.nameBn : group.name}{group.discountPct ? ` · ${group.discountPct}%` : ""}</StatusBadge>}{!c.optInSms && <StatusBadge>{tr("No SMS", "এসএমএস বন্ধ")}</StatusBadge>}{shopConnected && (c.tags ?? []).map(x => <StatusBadge key={x} dot={false}>{x}</StatusBadge>)}</span>}
      actions={<>
        {seesKhata && <Button variant="secondary" icon="external" onClick={() => setShare(true)} disabled={!writable}>{tr("Share statement", "স্টেটমেন্ট শেয়ার")}</Button>}
        <Button variant="secondary" icon="settings" disabled={!editable} onClick={() => setEdit(true)}>{tr("Edit", "সম্পাদনা")}</Button>
        {shopConnected && allowed("customers.delete", { write: true }) && (archived
          ? <Button variant="secondary" loading={busy} onClick={() => void archive(false)}>{tr("Bring back", "ফিরিয়ে আনুন")}</Button>
          : <Button variant="ghost" icon="trash" loading={busy} onClick={() => void archive(true)}>{tr("Remove", "সরান")}</Button>)}
      </>}>
      <div className="flex items-center gap-4 rounded-2xl border border-neutral-200 bg-white p-4 sm:p-5">
        <Avatar src={c.avatar} name={c.nameEn} size={52} />
        <div className="grid flex-1 grid-cols-2 gap-3 sm:grid-cols-4">
          <div><div className="text-[11px] font-semibold uppercase tracking-[0.1em] text-neutral-500">{c.due >= 0 ? tr("Owes you", "বাকি") : tr("Advance", "অগ্রিম")}</div><BalanceText paisa={c.due} className="text-[22px] font-bold" /></div>
          <div><div className="text-[11px] font-semibold uppercase tracking-[0.1em] text-neutral-500">{tr("Credit limit", "বাকির সীমা")}</div><div className="text-[17px] font-bold tabular-nums">{c.creditLimit != null ? money(c.creditLimit) : tr("None", "নেই")}</div>{c.creditLimit != null && c.due > c.creditLimit && <span className="text-[11.5px] font-semibold text-red-600">{tr("Over the limit", "সীমার বেশি")}</span>}</div>
          <div><div className="text-[11px] font-semibold uppercase tracking-[0.1em] text-neutral-500">{tr("Spent", "মোট কেনা")}</div><div className="text-[17px] font-bold tabular-nums">{money(spent)}</div><span className="text-[11.5px] text-neutral-500">{num(invoices)} {tr("invoices", "ইনভয়েস")}</span></div>
          <div><div className="text-[11px] font-semibold uppercase tracking-[0.1em] text-neutral-500">{tr("Oldest due", "পুরোনো বাকি")}</div><div className={`text-[17px] font-bold tabular-nums ${ageing.oldestDays >= db.settings.khata.overdueDays ? "text-red-600" : ""}`}>{c.due > 0 && (!detail || detail.khata) ? tr(`${ageing.oldestDays} days`, `${num(ageing.oldestDays)} দিন`) : "—"}</div>{reminder && <span className="text-[11.5px] text-neutral-500">{tr(`Reminder every ${reminder.everyDays}d`, `প্রতি ${num(reminder.everyDays)} দিনে রিমাইন্ডার`)}</span>}</div>
        </div>
      </div>
      {shopConnected && (list || c.email) && <Card><div className="divide-y divide-neutral-100">{list && <KV k={tr("Price list", "মূল্য তালিকা")} v={bn ? list.nameBn : list.name} />}{c.email && <KV k={tr("Email", "ইমেইল")} v={c.email} />}</div></Card>}
      <CustomerWork customerId={c.id} />
      <Tabs value={tab} onChange={setTab} tabs={tabs} />

      {tab === "khata" && <WhenLoaded of={[ledger]}><KhataLedger customer={c} /></WhenLoaded>}
      {tab === "purchases" && shopConnected && (seesSales ? <>
        <SalesTable rows={bought.loading && !bought.rows.length ? undefined : bought.rows} loading={bought.loading} error={bought.rows.length ? null : bought.error || null} onRetry={bought.reload} customerName={() => name} />
        {bought.more && <div className="flex justify-center"><Button variant="secondary" onClick={bought.more}>{tr("Show more", "আরও দেখান")}</Button></div>}
      </> : <EmptyState icon="receipt" title={tr("You don't see invoices", "আপনি চালান দেখতে পান না")} />)}
      {tab === "purchases" && !shopConnected && (sales.length ? (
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
      {tab === "loyalty" && <LoyaltyTab c={c} editable={!archived && allowed("promotions.edit", { write: true })} />}
      {tab === "cards" && (cards.length ? (
        <div className="grid gap-3 sm:grid-cols-2">
          {cards.map(g => (
            <button key={g.id} disabled={!allowed("promotions.view")} onClick={() => go(`gift-cards/${g.code}`)} className="rounded-2xl border border-neutral-200 bg-white p-4 text-left hover:border-black">
              <div className="flex items-center justify-between"><code className="text-[14px] font-bold">{g.code}</code><StatusBadge tone={g.status === "active" ? "success" : "neutral"}>{g.kind === "store_credit" ? tr("Store credit", "স্টোর ক্রেডিট") : tr("Gift card", "গিফট কার্ড")}</StatusBadge></div>
              <div className="mt-2 text-[22px] font-bold tabular-nums">{money(g.balance)}</div>
              <div className="text-[12px] text-neutral-500">{tr(`of ${money(g.initial)} · since ${date(g.createdAt)}`, `${money(g.initial)}-এর মধ্যে · ${date(g.createdAt)} থেকে`)}</div>
            </button>
          ))}
        </div>
      ) : <EmptyState icon="card" title={tr("No gift cards or store credit", "কোনো গিফট কার্ড বা স্টোর ক্রেডিট নেই")} />)}
      {tab === "notes" && <NotesTab c={c} editable={editable} onSaved={loaded.reload} />}
      {tab === "addresses" && <AddressesTab c={c} editable={editable} />}

      {writable && (
        <div className="sticky bottom-20 z-20 grid grid-cols-3 gap-2 rounded-2xl border border-neutral-200 bg-white/95 p-2 shadow-lg backdrop-blur sm:bottom-4">
          <Button size="lg" className="!bg-cyan-700 hover:!bg-cyan-800" onClick={() => setEntry("got")}>{tr("Got", "পেলাম")}</Button>
          <Button size="lg" onClick={() => setEntry("gave")}>{tr("Gave", "দিলাম")}</Button>
          <Button size="lg" variant="secondary" disabled={c.due <= 0} onClick={() => setRemind(true)}>{tr("Remind", "মনে করান")}</Button>
        </div>
      )}
      <EntrySheet open={!!entry} kind={entry ?? "got"} customerId={c.id} onClose={() => setEntry(null)} />
      {remind && <ReminderSheet customerId={c.id} onClose={() => setRemind(false)} />}
      {share && <StatementShare customerId={c.id} onClose={() => setShare(false)} />}
      <CustomerForm customer={edit ? c : undefined} onClose={() => setEdit(false)} onSaved={loaded.reload} />
    </Page>
  );
}

function LoyaltyTab({ c, editable }: { c: Customer; editable: boolean }) {
  const { tr, money, num, date } = useLocale();
  const actions = useMoneyActions();
  const [busy, saving] = useSaving();
  const toast = useToast();
  const txns = useShop(d => d.loyaltyTxns).filter(t => t.customerId === c.id).slice().sort((a, b) => b.at.localeCompare(a.at));
  const cfg = useShop(d => d.settings.loyalty);
  const sales = useShop(d => d.sales);
  const [open, setOpen] = useState(false);
  const [pts, setPts] = useState("");
  const [note, setNote] = useState("");
  const KIND: Record<string, [string, string]> = { earn: ["Earned", "অর্জিত"], redeem: ["Redeemed", "ব্যবহৃত"], reverse: ["Taken back (return)", "ফেরত বাদ"], refund: ["Refunded", "ফেরত"], expire: ["Expired", "মেয়াদোত্তীর্ণ"], adjust: ["Adjusted", "সমন্বয়"] };
  const adjust = () => saving(async () => {
    await actions.adjustPoints(c.id, Math.round(Number(pts)), note.trim());
    toast(tr("Points adjusted", "পয়েন্ট সমন্বয় হয়েছে"), "success");
    setOpen(false); setPts(""); setNote("");
  });
  const invoice = (id?: string | null) => { const no = id && sales.find(s => s.id === id)?.invoiceNo; return no ? ` · ${no}` : ""; };
  return (
    <div className="space-y-3">
      <Card>
        <div className="flex flex-wrap items-center gap-4">
          <div className="flex-1"><div className="text-[12px] text-neutral-500">{tr("Points balance", "পয়েন্ট ব্যালান্স")}</div><div className="text-[26px] font-bold tabular-nums">{num(c.loyaltyPoints)}</div><div className="text-[12px] text-neutral-500">{tr(`Worth ${money(pointsValue(c.loyaltyPoints, cfg.redeemValuePerPoint))} · min ${cfg.minRedeem} to redeem`, `মূল্য ${money(pointsValue(c.loyaltyPoints, cfg.redeemValuePerPoint))} · ন্যূনতম ${num(cfg.minRedeem)}`)}</div></div>
          <Button variant="secondary" disabled={!editable} onClick={() => setOpen(true)}>{tr("Adjust points", "পয়েন্ট সমন্বয়")}</Button>
        </div>
      </Card>
      {txns.length ? (
        <ul className="divide-y divide-neutral-100 rounded-2xl border border-neutral-200 bg-white">
          {txns.map(t => (
            <li key={t.id} className="flex items-center gap-3 px-4 py-2.5">
              <span className="min-w-0 flex-1"><span className="block text-[13.5px] font-semibold">{tr(KIND[t.kind][0], KIND[t.kind][1])}{invoice(t.saleId)}</span><span className="block truncate text-[12px] text-neutral-500">{date(t.at, true)}{t.note ? ` · ${t.note}` : ""}</span></span>
              <span className={`font-semibold tabular-nums ${t.points > 0 ? "text-cyan-700" : "text-neutral-700"}`}>{t.points > 0 ? "+" : ""}{num(t.points)}</span>
            </li>
          ))}
        </ul>
      ) : <EmptyState icon="sparkle" title={tr("No points yet", "এখনো পয়েন্ট নেই")} />}
      <Dialog open={open} onClose={() => setOpen(false)} title={tr("Adjust points", "পয়েন্ট সমন্বয়")} size="sm"
        footer={<><Button variant="ghost" onClick={() => setOpen(false)}>{tr("Cancel", "বাতিল")}</Button><Button loading={busy} disabled={!Number(pts) || note.trim().length < 3} onClick={() => void adjust()}>{tr("Save", "সংরক্ষণ")}</Button></>}>
        <div className="space-y-3">
          <TextInput label={tr("Points (+ to add, − to remove)", "পয়েন্ট (+ যোগ, − বাদ)")} inputMode="numeric" value={pts} onChange={e => setPts(e.target.value.replace(/[^0-9-]/g, ""))} />
          <TextInput label={tr("Reason", "কারণ")} value={note} onChange={e => setNote(e.target.value)} />
        </div>
      </Dialog>
    </div>
  );
}

function NotesTab({ c, editable, onSaved }: { c: Customer; editable: boolean; onSaved: () => void }) {
  const { tr, date } = useLocale();
  const till = useTillActions();
  const [busy, saving] = useSaving();
  const toast = useToast();
  const names = useNames();
  const audit = useShop(d => d.audit).filter(a => a.customerId === c.id);
  const [notes, setNotes] = useState(c.notes ?? "");
  const save = () => saving(async () => { await till.saveCustomer({ ...c, notes: notes.trim() || undefined }); onSaved(); toast(tr("Saved", "সংরক্ষিত")); });
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card title={tr("Notes", "নোট")}>
        <textarea value={notes} onChange={e => setNotes(e.target.value)} rows={6} disabled={!editable} aria-label={tr("Notes", "নোট")}
          className="w-full rounded-xl border border-neutral-200 p-3 text-[13.5px] outline-none focus:border-black" placeholder={tr("Pays on the 5th, prefers bKash…", "৫ তারিখে দেন, বিকাশ পছন্দ…")} />
        <div className="mt-2 flex justify-end"><Button size="sm" loading={busy} disabled={!editable || notes === (c.notes ?? "")} onClick={() => void save()}>{tr("Save notes", "নোট সংরক্ষণ")}</Button></div>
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

function AddressesTab({ c, editable }: { c: Customer; editable: boolean }) {
  const { tr } = useLocale();
  const actions = useMoneyActions();
  const [busy, saving] = useSaving();
  const toast = useToast();
  const [f, setF] = useState<Address | null>(null);
  const list = c.addresses ?? [];
  const change = (fn: () => Promise<void>) => void saving(async () => { await fn(); toast(tr("Saved", "সংরক্ষিত")); setF(null); });
  return (
    <div className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2">
        {list.map(a => (
          <div key={a.id} className="rounded-2xl border border-neutral-200 bg-white p-4">
            <div className="flex items-center justify-between"><span className="text-[13.5px] font-bold">{a.label}</span>
              {editable && <span className="flex gap-1"><Button size="sm" variant="ghost" onClick={() => setF(a)}>{tr("Edit", "সম্পাদনা")}</Button><Button size="sm" variant="ghost" disabled={busy} onClick={() => change(() => actions.removeAddress(c, a.id))}>{tr("Remove", "মুছুন")}</Button></span>}</div>
            <p className="mt-1 text-[13px] text-neutral-700">{a.line}{a.area ? `, ${a.area}` : ""}{a.district ? `, ${a.district}` : ""}</p>
            {a.phone && <p className="text-[12px] text-neutral-500">{a.phone}</p>}
          </div>
        ))}
      </div>
      {!list.length && <EmptyState icon="mapPin" title={tr("No addresses", "কোনো ঠিকানা নেই")} body={tr("Used for deliveries and the Mushak-6.3 buyer details.", "ডেলিভারি ও মূসক-৬.৩ ক্রেতার তথ্যে লাগে।")} />}
      {editable && <Button variant="secondary" icon="plus" onClick={() => setF({ id: "", label: tr("Home", "বাসা"), line: "" })}>{tr("Add address", "ঠিকানা যোগ")}</Button>}
      <Dialog open={!!f} onClose={() => setF(null)} title={tr("Address", "ঠিকানা")}
        footer={<><Button variant="ghost" onClick={() => setF(null)}>{tr("Cancel", "বাতিল")}</Button><Button loading={busy} disabled={!f?.line.trim()} onClick={() => f && change(() => actions.saveAddress(c, f))}>{tr("Save", "সংরক্ষণ")}</Button></>}>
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

// Khata home (docs/phase-D §3.1): "You will get" / "You will give", today's collections, overdue customers,
// the reminder queue, and Got / Gave one tap away. Also a phone bottom tab.
import { useMemo, useState } from "react";
import { useEntitlement } from "../../entitlements";
import { mockNow } from "../../data/mock/store";
import { khataTotals, lastKhataActivity, overdueCustomers } from "../../data/shop/ledger";
import { useShop } from "../../data/shop/store";
import { useKhataOverview } from "../../data/shop/useMoney";
import { useLocale } from "../../i18n";
import { toAsciiDigits } from "../../i18n/format";
import Avatar from "../../ui/Avatar";
import Button from "../../ui/Button";
import { StatusBadge } from "../../ui/Display";
import Icon from "../../ui/Icon";
import { EmptyState } from "../../ui/States";
import { relTime } from "../../workspace/kit";
import { useCan } from "../access";
import { Card, Page, SearchBox, Tabs, useMerchantNav } from "../kit";
import EntrySheet, { type EntryKind } from "../customers/EntrySheet";
import { ReminderSheet } from "../customers/ReminderSheet";
import { BalanceText, WhenLoaded, dhakaToday, methodLabel } from "../money/shared";
import KhataSettings from "./KhataSettings";

type View = "owing" | "overdue" | "advance" | "queue";

export default function KhataHome() {
  const { tr, bn, money, num, date } = useLocale();
  const { can } = useEntitlement();
  const allowed = useCan();
  const writable = allowed("khata.write", { write: true });
  const loaded = useKhataOverview();
  const { go } = useMerchantNav();
  const db = useShop(d => d);
  const now = mockNow();
  const [q, setQ] = useState("");
  const [view, setView] = useState<View>("owing");
  const [entry, setEntry] = useState<EntryKind | null>(null);
  const [remind, setRemind] = useState<string | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);

  const totals = khataTotals(db);
  const today = dhakaToday(now);
  const todays = db.khata.filter(e => !e.reverses && !e.reversedBy && e.refType !== "opening" && dhakaToday(new Date(e.at)) === today);
  const collected = todays.filter(e => e.kind === "got" && e.refType !== "return" && e.refType !== "void"); // goods given back are not money collected
  const collectedToday = collected.reduce((t, e) => t + e.amount, 0);
  const gaveToday = todays.filter(e => e.kind === "gave").reduce((t, e) => t + e.amount, 0);
  const overdue = useMemo(() => overdueCustomers(db, now), [db]); // eslint-disable-line react-hooks/exhaustive-deps
  const overdueIds = new Set(overdue.map(o => o.customer.id));
  const s = toAsciiDigits(q).trim().toLowerCase();
  const list = db.customers
    .filter(c => (view === "owing" ? c.due > 0 : view === "overdue" ? overdueIds.has(c.id) : view === "advance" ? c.due < 0 : false))
    .filter(c => !s || `${c.nameEn} ${c.nameBn ?? ""} ${c.phone}`.toLowerCase().includes(s))
    .sort((a, b) => Math.abs(b.due) - Math.abs(a.due));
  const queue = [
    ...db.messages.filter(m => m.status === "held_dnd").map(m => ({ id: m.id, customerId: m.customerId, at: m.sendAt, what: tr("SMS held for quiet hours", "নীরব সময়ের জন্য অপেক্ষমাণ এসএমএস") })),
    ...db.reminders.filter(r => r.active).map(r => ({ id: r.id, customerId: r.customerId, at: r.nextAt, what: tr(`Every ${r.everyDays} days by ${r.channel === "sms" ? "SMS" : "WhatsApp"}`, `প্রতি ${num(r.everyDays)} দিনে ${r.channel === "sms" ? "এসএমএস" : "হোয়াটসঅ্যাপ"}`) })),
  ].sort((a, b) => a.at.localeCompare(b.at));
  const cust = (id?: string | null) => db.customers.find(c => c.id === id);
  const nm = (c?: { nameEn: string; nameBn?: string }) => (c ? (bn && c.nameBn ? c.nameBn : c.nameEn) : "");

  return (
    <Page title={tr("Khata", "খাতা")} subtitle={tr("Who owes you, and whom you owe", "কে আপনার কাছে বাকি, আপনি কার কাছে")}
      actions={<>
        <Button variant="secondary" icon="settings" disabled={!allowed("settings.manage", { write: true })} onClick={() => setSettingsOpen(true)}>{tr("Settings", "সেটিংস")}</Button>
        <Button variant="secondary" icon="customers" onClick={() => go("customers")}>{tr("All customers", "সব গ্রাহক")}</Button>
      </>}>
      <WhenLoaded of={[loaded]}>
      <div className="grid grid-cols-2 gap-3">
        <div className="rounded-2xl border border-cyan-200 bg-cyan-50 p-4 sm:p-5">
          <div className="text-[12px] font-semibold uppercase tracking-[0.1em] text-cyan-800">{tr("You will get", "পাবেন")}</div>
          <div className="mt-1 text-[24px] font-bold tabular-nums text-cyan-800 sm:text-[30px]">{money(totals.get)}</div>
          <div className="text-[12px] text-cyan-800">{tr(`${totals.owing} customers`, `${num(totals.owing)} জন গ্রাহক`)}</div>
        </div>
        <div className="rounded-2xl border border-red-200 bg-red-50 p-4 sm:p-5">
          <div className="text-[12px] font-semibold uppercase tracking-[0.1em] text-red-700">{tr("You will give", "দেবেন")}</div>
          <div className="mt-1 text-[24px] font-bold tabular-nums text-red-700 sm:text-[30px]">{money(totals.give)}</div>
          <div className="text-[12px] text-red-700/80">{tr("advances held", "অগ্রিম জমা")}</div>
        </div>
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        <Card><div className="text-[12px] text-neutral-500">{tr("Collected today", "আজ আদায়")}</div><div className="text-[20px] font-bold tabular-nums text-cyan-700">{money(collectedToday)}</div><div className="text-[12px] text-neutral-500">{tr(`${collected.length} payments`, `${num(collected.length)}টি পরিশোধ`)}</div></Card>
        <Card><div className="text-[12px] text-neutral-500">{tr("Given on credit today", "আজ বাকি দেওয়া")}</div><div className="text-[20px] font-bold tabular-nums text-red-600">{money(gaveToday)}</div><div className="text-[12px] text-neutral-500">{tr(`${todays.filter(e => e.kind === "gave").length} entries`, `${num(todays.filter(e => e.kind === "gave").length)}টি এন্ট্রি`)}</div></Card>
        <Card><div className="text-[12px] text-neutral-500">{tr("Overdue", "মেয়াদোত্তীর্ণ")}</div><div className="text-[20px] font-bold tabular-nums">{money(overdue.reduce((t, o) => t + o.customer.due, 0))}</div><div className="text-[12px] text-neutral-500">{tr(`${overdue.length} customers, over ${db.settings.khata.overdueDays} days`, `${num(overdue.length)} জন, ${num(db.settings.khata.overdueDays)} দিনের বেশি`)}</div></Card>
      </div>

      <Tabs value={view} onChange={setView} tabs={[
        { value: "owing", label: tr("Owe you", "বাকি"), count: totals.owing },
        { value: "overdue", label: tr("Overdue", "মেয়াদোত্তীর্ণ"), count: overdue.length },
        { value: "advance", label: tr("Advances", "অগ্রিম"), count: db.customers.filter(c => c.due < 0).length },
        { value: "queue", label: tr("Reminder queue", "রিমাইন্ডার"), count: queue.length },
      ]} />
      {view !== "queue" && <SearchBox value={q} onChange={setQ} placeholder={tr("Name or phone", "নাম বা ফোন")} />}

      {view === "queue" ? (queue.length ? (
        <ul className="divide-y divide-neutral-100 rounded-2xl border border-neutral-200 bg-white">
          {queue.map(x => (
            <li key={x.id}><button onClick={() => x.customerId && go(`customers/${x.customerId}`)} className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-neutral-50">
              <Icon name="clock" size={16} className="text-neutral-400" />
              <span className="min-w-0 flex-1"><span className="block truncate text-[13.5px] font-semibold">{nm(cust(x.customerId))}</span><span className="block text-[12px] text-neutral-500">{x.what}</span></span>
              <span className="text-[12px] text-neutral-600">{date(x.at, true)}</span>
            </button></li>
          ))}
        </ul>
      ) : <EmptyState icon="bell" title={tr("Nothing queued", "কিছু অপেক্ষমাণ নেই")} body={tr("Schedule a reminder from a customer's khata.", "গ্রাহকের খাতা থেকে রিমাইন্ডার নির্ধারণ করুন।")} />) : list.length ? (
        <ul className="divide-y divide-neutral-100 rounded-2xl border border-neutral-200 bg-white">
          {list.map(c => {
            const last = lastKhataActivity(db, c.id);
            return (
              <li key={c.id} className="flex items-center gap-3 px-3 py-2.5 sm:px-4">
                <button onClick={() => go(`customers/${c.id}`)} className="flex min-w-0 flex-1 items-center gap-3 text-left">
                  <Avatar src={c.avatar} name={c.nameEn} size={40} />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-2 truncate text-[14px] font-semibold text-black">{nm(c)}{overdueIds.has(c.id) && <StatusBadge tone="danger">{tr("Overdue", "মেয়াদোত্তীর্ণ")}</StatusBadge>}</span>
                    <span className="block truncate text-[12px] text-neutral-500">{last ? relTime(last, now, bn, num) : "—"} · {c.phone}</span>
                  </span>
                  <BalanceText paisa={c.due} className="shrink-0 text-[15px]" />
                </button>
                {c.due > 0 && (can("khata.reminders_sms") || can("khata.reminders_whatsapp")) && writable && (
                  <button onClick={() => setRemind(c.id)} aria-label={tr(`Remind ${c.nameEn}`, `${nm(c)}-কে মনে করান`)} className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-neutral-200 text-neutral-600 hover:border-black hover:text-black"><Icon name="send" size={16} /></button>
                )}
              </li>
            );
          })}
        </ul>
      ) : <EmptyState icon="book" title={view === "owing" ? tr("Nobody owes you", "কারো বাকি নেই") : tr("Nothing here", "এখানে কিছু নেই")} />}

      <RecentEntries />
      </WhenLoaded>

      {writable && (
        <div className="sticky bottom-20 z-20 grid grid-cols-2 gap-2 rounded-2xl border border-neutral-200 bg-white/95 p-2 shadow-lg backdrop-blur sm:bottom-4">
          <Button size="lg" icon="arrowDown" className="!bg-cyan-700 hover:!bg-cyan-800" onClick={() => setEntry("got")}>{tr("Got", "পেলাম")}</Button>
          <Button size="lg" icon="arrowUp" onClick={() => setEntry("gave")}>{tr("Gave", "দিলাম")}</Button>
        </div>
      )}
      <EntrySheet open={!!entry} kind={entry ?? "got"} onClose={() => setEntry(null)} />
      {remind && <ReminderSheet customerId={remind} onClose={() => setRemind(null)} />}
      {settingsOpen && <KhataSettings onClose={() => setSettingsOpen(false)} />}
    </Page>
  );
}

function RecentEntries() {
  const { tr, bn, money, date } = useLocale();
  const { go } = useMerchantNav();
  const khata = useShop(d => d.khata);
  const customers = useShop(d => d.customers);
  const recent = khata.slice().sort((a, b) => b.at.localeCompare(a.at)).slice(0, 8);
  if (!recent.length) return null;
  return (
    <Card title={tr("Latest entries", "সর্বশেষ এন্ট্রি")} pad={false}>
      <ul className="divide-y divide-neutral-100">
        {recent.map(e => {
          const c = customers.find(x => x.id === e.customerId);
          return (
            <li key={e.id}><button onClick={() => go(`customers/${e.customerId}`)} className="flex w-full items-center gap-3 px-4 py-2.5 text-left hover:bg-neutral-50">
              <span className={`grid h-8 w-8 shrink-0 place-items-center rounded-full ${e.kind === "got" ? "bg-cyan-50 text-cyan-700" : "bg-red-50 text-red-600"}`}><Icon name={e.kind === "got" ? "arrowDown" : "arrowUp"} size={14} /></span>
              <span className={`min-w-0 flex-1 ${e.reversedBy ? "line-through opacity-60" : ""}`}><span className="block truncate text-[13.5px] font-semibold">{c ? (bn && c.nameBn ? c.nameBn : c.nameEn) : ""}</span><span className="block truncate text-[12px] text-neutral-500">{date(e.at, true)}{e.method && e.kind === "got" ? ` · ${methodLabel(e.method, bn)}` : ""}{e.note ? ` · ${e.note}` : ""}</span></span>
              <span className={`text-[13.5px] font-semibold tabular-nums ${e.kind === "got" ? "text-cyan-700" : "text-red-600"}`}>{money(e.amount)}</span>
            </button></li>
          );
        })}
      </ul>
    </Card>
  );
}

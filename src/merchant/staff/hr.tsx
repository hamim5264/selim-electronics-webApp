// Staff management screens: attendance, leave, payroll (salaries, advances, payslips) and work rules.
// Plan features: hr.attendance, hr.leave, hr.payroll (Super Admin decides which plans include them).
import { useMemo, useState } from "react";
import { errorText, useShopRun } from "../../data/shop/actions";
import { mockNow } from "../../data/mock/store";
import { toCsv } from "../../data/shop/config";
import {
  adjustLineTx, advanceLeft, clockByPinTx, createPayrollTx, daysOfMonth, dayKey, dayState, decideLeaveTx, deletePayrollTx, finalizePayrollTx,
  giveAdvanceTx, hrMembers, isWorkDay, leaveBalance, monthSummary, payPayrollTx, profileOf, refreshPayrollTx, requestLeaveTx, saveHrSettingsTx,
  saveProfileTx, setAttendanceTx, type DayState,
} from "../../data/shop/hr";
import { useShop, useShopTenant } from "../../data/shop/store";
import type { Allowance, AttendanceStatus, HrSettings, LeaveRequest, PayLine, PayProfile, PayrollRun } from "../../data/shop/types";
import { useEntitlement } from "../../entitlements";
import { UpgradeCard } from "../../entitlements/ui";
import { useLocale } from "../../i18n";
import Avatar from "../../ui/Avatar";
import Button from "../../ui/Button";
import DataView from "../../ui/DataView";
import { StatCard, StatusBadge, type Tone } from "../../ui/Display";
import { MoneyInput, Select, TextInput, Toggle } from "../../ui/Form";
import Sheet, { Dialog } from "../../ui/Sheet";
import { EmptyState } from "../../ui/States";
import { useConfirm } from "../../ui/Confirm";
import { useToast } from "../../ui/Toast";
import { useCan } from "../access";
import { Card, FilterSelect, KV, Textarea, printNode, useMerchantNav, useWritable } from "../kit";
import { download } from "../settings/sections/General";

export const today = () => dayKey(mockNow());
const thisMonth = () => today().slice(0, 7);
const monthLabel = (m: string, bn: boolean) => new Date(`${m}-15T00:00:00Z`).toLocaleDateString(bn ? "bn-BD" : "en-GB", { month: "long", year: "numeric", timeZone: "UTC" });
const lastMonths = (n: number) => Array.from({ length: n }, (_, i) => { const d = new Date(`${thisMonth()}-15T00:00:00Z`); d.setUTCMonth(d.getUTCMonth() - i); return d.toISOString().slice(0, 7); });

/** Shared gate: the plan feature first (upgrade card), then the role. */
export function HrGate({ feature, children }: { feature: "hr.attendance" | "hr.leave" | "hr.payroll"; children: React.ReactNode }) {
  const { can } = useEntitlement();
  const { go } = useMerchantNav();
  if (!can(feature)) return <UpgradeCard feature={feature} onUpgrade={() => go("billing")} />;
  return <>{children}</>;
}

// Attendance colours are hex on purpose: the admin theme maps Tailwind green/blue/violet to the brand cyan.
const STATE: Record<DayState, { en: string; bn: string; short: string; cell: string; soft: string; dot: string }> = {
  present: { en: "Present", bn: "উপস্থিত", short: "P", cell: "bg-[#16a34a] text-white", soft: "bg-[#dcfce7] text-[#166534]", dot: "bg-[#16a34a]" },
  late: { en: "Late", bn: "দেরি", short: "L", cell: "bg-[#f59e0b] text-black", soft: "bg-[#fef3c7] text-[#92400e]", dot: "bg-[#f59e0b]" },
  half_day: { en: "Half day", bn: "অর্ধদিবস", short: "½", cell: "bg-[#ea580c] text-white", soft: "bg-[#ffedd5] text-[#9a3412]", dot: "bg-[#ea580c]" },
  absent: { en: "Absent", bn: "অনুপস্থিত", short: "A", cell: "bg-[#dc2626] text-white", soft: "bg-[#fee2e2] text-[#991b1b]", dot: "bg-[#dc2626]" },
  leave: { en: "Leave", bn: "ছুটি", short: "Lv", cell: "bg-[#7c3aed] text-white", soft: "bg-[#ede9fe] text-[#5b21b6]", dot: "bg-[#7c3aed]" },
  off: { en: "Day off", bn: "সাপ্তাহিক ছুটি", short: "O", cell: "bg-[#cbd5e1] text-[#334155]", soft: "bg-[#f1f5f9] text-[#334155]", dot: "bg-[#94a3b8]" },
  holiday: { en: "Holiday", bn: "সরকারি ছুটি", short: "H", cell: "bg-[#db2777] text-white", soft: "bg-[#fce7f3] text-[#9d174d]", dot: "bg-[#db2777]" },
  upcoming: { en: "", bn: "", short: "", cell: "text-neutral-300", soft: "bg-neutral-100 text-neutral-500", dot: "bg-neutral-300" },
  unmarked: { en: "Not in yet", bn: "এখনো আসেনি", short: "·", cell: "border border-dashed border-neutral-300 text-neutral-400", soft: "bg-neutral-100 text-neutral-600", dot: "bg-neutral-400" },
};
/** Solid cell colour for a day, shared with the staff member's own calendar. */
export const stateCell = (s: DayState) => STATE[s].cell;
export function StateBadge({ s }: { s: DayState }) {
  const { bn } = useLocale();
  return <span className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-[12px] font-semibold ${STATE[s].soft}`}><span className={`h-1.5 w-1.5 rounded-full ${STATE[s].dot}`} />{bn ? STATE[s].bn : STATE[s].en}</span>;
}
const time = (iso?: string | null) => (iso ? new Date(new Date(iso).getTime() + 6 * 3600000).toISOString().slice(11, 16) : "—");

// ── attendance ───────────────────────────────────────────────────────────────────
export function AttendanceTab() {
  const { tr, bn, num } = useLocale();
  const db = useShop(d => d);
  const can = useCan();
  const edit = useWritable() && can("hr.attendance.manage", { write: true });
  const [month, setMonth] = useState(thisMonth());
  const [kiosk, setKiosk] = useState(false);
  const [cell, setCell] = useState<{ memberId: string; date: string } | null>(null);
  const t = today();
  const people = hrMembers(db);
  const days = daysOfMonth(month);
  const todayRows = people.map(m => ({ m, s: dayState(db, m.id, t, t, profileOf(db, m.id)?.joinDate), rec: db.hr.attendance.find(a => a.memberId === m.id && a.date === t) }));
  const count = (f: (s: DayState) => boolean) => todayRows.filter(r => f(r.s)).length;
  const exportCsv = () => download(`attendance-${month}.csv`, toCsv(
    ["name", ...days, "present", "late", "half_days", "absent", "paid_leave", "unpaid_leave", "overtime_hours"],
    people.map(m => { const s = monthSummary(db, m.id, month, t); return [m.name, ...days.map(d => STATE[dayState(db, m.id, d, t, profileOf(db, m.id)?.joinDate)].short), s.present, s.late, s.halfDays, s.absent, s.paidLeave, s.unpaidLeave, s.overtimeHours]; }),
  ));
  return (
    <HrGate feature="hr.attendance">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label={tr("In today", "আজ উপস্থিত")} value={`${num(count(s => s === "present" || s === "late" || s === "half_day"))} / ${num(people.length)}`} icon="employees" />
        <StatCard label={tr("Late today", "আজ দেরি")} value={num(count(s => s === "late"))} icon="clock" />
        <StatCard label={tr("On leave", "ছুটিতে")} value={num(count(s => s === "leave"))} icon="calendar" />
        <StatCard label={tr("Not in yet", "এখনো আসেনি")} value={num(count(s => s === "unmarked"))} icon="alertCircle" />
      </div>
      <Card title={tr("Today", "আজ")} subtitle={isWorkDay(db.hr.settings, t) ? tr(`Shift ${db.hr.settings.shiftStart}–${db.hr.settings.shiftEnd}`, `শিফট ${db.hr.settings.shiftStart}–${db.hr.settings.shiftEnd}`) : tr("Day off", "ছুটির দিন")}
        actions={<Button size="sm" icon="clock" onClick={() => setKiosk(true)}>{tr("Clock in with PIN", "পিন দিয়ে হাজিরা")}</Button>}>
        {people.length ? (
          <ul className="divide-y divide-neutral-100">
            {todayRows.map(({ m, s, rec }) => (
              <li key={m.id} className="flex items-center gap-3 py-2.5">
                <Avatar name={m.name} size={32} />
                <span className="min-w-0 flex-1"><b className="block truncate text-[13.5px]">{m.name}</b><span className="text-[12px] text-neutral-500">{tr("In", "প্রবেশ")} {time(rec?.in)} · {tr("Out", "প্রস্থান")} {time(rec?.out)}</span></span>
                <StateBadge s={s} />
                {edit && <Button size="sm" variant="ghost" onClick={() => setCell({ memberId: m.id, date: t })}>{tr("Edit", "বদলান")}</Button>}
              </li>
            ))}
          </ul>
        ) : <EmptyState icon="employees" title={tr("No staff on the sheet yet", "এখনো কোনো স্টাফ নেই")} body={tr("Invite staff first. The owner isn't on the attendance sheet.", "আগে স্টাফ আমন্ত্রণ করুন। মালিক হাজিরা শিটে থাকেন না।")} />}
      </Card>
      <Card title={tr("Monthly sheet", "মাসিক শিট")} actions={<div className="flex gap-2"><FilterSelect label={tr("Month", "মাস")} value={month} onChange={setMonth} options={lastMonths(12).map(m => ({ value: m, label: monthLabel(m, bn) }))} /><Button size="sm" variant="secondary" icon="arrowDown" onClick={exportCsv}>CSV</Button></div>}>
        <div className="-mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
          <table className="w-max min-w-full border-separate border-spacing-0.5 text-[11.5px]">
            <thead>
              <tr>
                <th className="sticky left-0 z-10 bg-white pr-2 text-left font-semibold text-neutral-500">{tr("Name", "নাম")}</th>
                {days.map(d => <th key={d} className={`w-7 text-center font-medium ${isWorkDay(db.hr.settings, d) ? "text-neutral-500" : "text-neutral-300"}`}>{Number(d.slice(8))}</th>)}
                <th className="px-1.5 text-right font-semibold text-neutral-500">P</th><th className="px-1.5 text-right font-semibold text-neutral-500">L</th><th className="px-1.5 text-right font-semibold text-neutral-500">A</th><th className="px-1.5 text-right font-semibold text-neutral-500">Lv</th>
              </tr>
            </thead>
            <tbody>
              {people.map(m => {
                const sm = monthSummary(db, m.id, month, t);
                return (
                  <tr key={m.id}>
                    <td className="sticky left-0 z-10 max-w-[130px] truncate bg-white pr-2 text-[12.5px] font-semibold">{m.name}</td>
                    {days.map(d => {
                      const s = dayState(db, m.id, d, t, profileOf(db, m.id)?.joinDate);
                      return (
                        <td key={d}>
                          <button type="button" disabled={!edit || d > t || s === "leave"} onClick={() => setCell({ memberId: m.id, date: d })} title={`${d} · ${bn ? STATE[s].bn : STATE[s].en}`}
                            className={`tap-dense flex h-8 w-8 items-center justify-center rounded-md text-[11px] font-bold ${STATE[s].cell} disabled:cursor-default`}>{STATE[s].short}</button>
                        </td>
                      );
                    })}
                    <td className="px-1.5 text-right tabular-nums">{sm.present}</td><td className="px-1.5 text-right tabular-nums">{sm.late}</td><td className="px-1.5 text-right tabular-nums">{sm.absent}</td><td className="px-1.5 text-right tabular-nums">{sm.paidLeave + sm.unpaidLeave}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-neutral-500">
          {(["present", "late", "half_day", "absent", "leave", "off", "holiday"] as DayState[]).map(s => <span key={s} className="flex items-center gap-1.5"><span className={`flex h-5 w-5 items-center justify-center rounded text-[10px] font-bold ${STATE[s].cell}`}>{STATE[s].short}</span>{bn ? STATE[s].bn : STATE[s].en}</span>)}
        </p>
      </Card>
      {kiosk && <KioskDialog onClose={() => setKiosk(false)} />}
      {cell && <DayDialog {...cell} onClose={() => setCell(null)} />}
    </HrGate>
  );
}

/** A shared tablet at the counter: staff type their own PIN to clock in or out. */
function KioskDialog({ onClose }: { onClose: () => void }) {
  const { tr } = useLocale();
  const run = useShopRun();
  const [pin, setPin] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const submit = () => {
    try {
      const r = run((d, ctx) => clockByPinTx(d, pin, ctx));
      setMsg({ ok: true, text: r.action === "in" ? tr(`${r.member.name} clocked in at ${time(r.record.in)}${r.record.status === "late" ? " (late)" : ""}`, `${r.member.name} ${time(r.record.in)}-এ প্রবেশ করেছেন`) : tr(`${r.member.name} clocked out at ${time(r.record.out)}`, `${r.member.name} ${time(r.record.out)}-এ বের হয়েছেন`) });
    } catch (e) { setMsg({ ok: false, text: errorText(e) }); }
    setPin("");
  };
  return (
    <Dialog open onClose={onClose} title={tr("Clock in or out", "হাজিরা দিন")} footer={<><Button variant="ghost" onClick={onClose}>{tr("Close", "বন্ধ")}</Button><Button disabled={pin.length < 4} onClick={submit}>{tr("Clock in / out", "প্রবেশ / প্রস্থান")}</Button></>}>
      <div className="space-y-3">
        <TextInput label={tr("Your PIN", "আপনার পিন")} type="password" inputMode="numeric" autoFocus maxLength={6} value={pin} onChange={e => setPin(e.target.value.replace(/\D/g, ""))} onKeyDown={e => e.key === "Enter" && pin.length >= 4 && submit()} />
        {msg && <p role="status" className={`rounded-xl px-3 py-2 text-[13px] font-medium ${msg.ok ? "bg-black text-white" : "border border-black text-black"}`}>{msg.text}</p>}
        <p className="text-[12px] text-neutral-500">{tr("Demo PINs: Arif 2580, Shirin 1357.", "ডেমো পিন: আরিফ ২৫৮০, শিরিন ১৩৫৭।")}</p>
      </div>
    </Dialog>
  );
}

function DayDialog({ memberId, date, onClose }: { memberId: string; date: string; onClose: () => void }) {
  const { tr } = useLocale();
  const run = useShopRun();
  const toast = useToast();
  const db = useShop(d => d);
  const rec = db.hr.attendance.find(a => a.memberId === memberId && a.date === date);
  const [status, setStatus] = useState<AttendanceStatus | "clear">(rec?.status ?? "present");
  const [inT, setIn] = useState(time(rec?.in) === "—" ? "" : time(rec?.in));
  const [outT, setOut] = useState(time(rec?.out) === "—" ? "" : time(rec?.out));
  const [note, setNote] = useState(rec?.note ?? "");
  const name = db.members.find(m => m.id === memberId)?.name ?? "";
  const save = () => {
    try { run((d, ctx) => setAttendanceTx(d, { memberId, date, status, in: inT || undefined, out: outT || undefined, note }, ctx)); toast(tr("Attendance saved", "হাজিরা সেভ হয়েছে"), "success"); onClose(); }
    catch (e) { toast(errorText(e), "error"); }
  };
  return (
    <Dialog open onClose={onClose} title={`${name} · ${date}`} footer={<><Button variant="ghost" onClick={onClose}>{tr("Cancel", "বাতিল")}</Button><Button onClick={save}>{tr("Save", "সেভ")}</Button></>}>
      <div className="space-y-3">
        <Select label={tr("Status", "অবস্থা")} value={status} onChange={v => setStatus(v as AttendanceStatus | "clear")} options={[
          { value: "present", label: tr("Present", "উপস্থিত") }, { value: "late", label: tr("Late", "দেরি") }, { value: "half_day", label: tr("Half day", "অর্ধদিবস") },
          { value: "absent", label: tr("Absent", "অনুপস্থিত") }, { value: "clear", label: tr("Clear the day", "দিনটি মুছুন") },
        ]} />
        {status !== "absent" && status !== "clear" && (
          <div className="grid grid-cols-2 gap-3">
            <TextInput label={tr("In", "প্রবেশ")} type="time" value={inT} onChange={e => setIn(e.target.value)} />
            <TextInput label={tr("Out", "প্রস্থান")} type="time" value={outT} onChange={e => setOut(e.target.value)} />
          </div>
        )}
        <TextInput label={tr("Note", "নোট")} value={note} onChange={e => setNote(e.target.value)} placeholder={tr("e.g. forgot to clock in", "যেমন: হাজিরা দিতে ভুলে গেছেন")} />
        <p className="text-[12px] text-neutral-500">{tr("Corrections are written to the activity log with your name.", "সংশোধন আপনার নামসহ অ্যাক্টিভিটি লগে থাকবে।")}</p>
      </div>
    </Dialog>
  );
}

// ── leave ────────────────────────────────────────────────────────────────────────
const LEAVE_TONE: Record<LeaveRequest["status"], Tone> = { pending: "warning", approved: "success", rejected: "danger", cancelled: "neutral" };
export function LeaveStatus({ s }: { s: LeaveRequest["status"] }) {
  const { tr } = useLocale();
  const label = { pending: tr("Pending", "অপেক্ষমাণ"), approved: tr("Approved", "অনুমোদিত"), rejected: tr("Rejected", "প্রত্যাখ্যাত"), cancelled: tr("Cancelled", "বাতিল") }[s];
  return <StatusBadge tone={LEAVE_TONE[s]}>{label}</StatusBadge>;
}

export function LeaveTab() {
  const { tr, bn, num } = useLocale();
  const db = useShop(d => d);
  const can = useCan();
  const run = useShopRun();
  const toast = useToast();
  const confirm = useConfirm();
  const approve = useWritable() && can("hr.leave.approve", { write: true });
  const [filter, setFilter] = useState("pending");
  const [asking, setAsking] = useState(false);
  const [rejecting, setRejecting] = useState<LeaveRequest | null>(null);
  const year = today().slice(0, 4);
  const name = (id: string) => db.members.find(m => m.id === id)?.name ?? id;
  const typeName = (id: string) => { const t = db.hr.settings.leaveTypes.find(x => x.id === id); return t ? (bn ? t.nameBn : t.name) : id; };
  const rows = db.hr.leaves.filter(l => filter === "all" || l.status === filter).sort((a, b) => b.from.localeCompare(a.from));
  const decide = async (l: LeaveRequest, decision: "approved" | "cancelled") => {
    if (decision === "cancelled" && !(await confirm({ title: tr("Cancel this leave?", "এই ছুটি বাতিল করবেন?"), body: tr("The days go back to the balance and the attendance sheet is cleared for them.", "দিনগুলো ব্যালান্সে ফিরবে এবং হাজিরা শিট থেকে মুছে যাবে।"), confirmLabel: tr("Cancel leave", "ছুটি বাতিল"), tone: "danger" }))) return;
    try { run((d, ctx) => decideLeaveTx(d, l.id, decision, "", ctx)); toast(decision === "approved" ? tr("Leave approved", "ছুটি অনুমোদিত") : tr("Leave cancelled", "ছুটি বাতিল"), "success"); }
    catch (e) { toast(errorText(e), "error"); }
  };
  return (
    <HrGate feature="hr.leave">
      <Card title={tr(`Balances ${year}`, `${year} সালের ব্যালান্স`)}>
        <div className="-mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
          <table className="w-full min-w-[480px] text-[13px]">
            <thead><tr className="text-left text-[11.5px] font-semibold uppercase tracking-wide text-neutral-500"><th className="py-2">{tr("Name", "নাম")}</th>{db.hr.settings.leaveTypes.map(t => <th key={t.id} className="py-2 text-right">{bn ? t.nameBn : t.name}</th>)}</tr></thead>
            <tbody className="divide-y divide-neutral-100">
              {hrMembers(db).map(m => (
                <tr key={m.id}><td className="py-2 font-semibold">{m.name}</td>{leaveBalance(db, m.id, year).map(b => <td key={b.type.id} className="py-2 text-right tabular-nums">{b.type.paid ? tr(`${num(b.used)} used · ${num(b.left)} left`, `${num(b.used)} নেওয়া · ${num(b.left)} বাকি`) : tr(`${num(b.used)} used`, `${num(b.used)} নেওয়া`)}</td>)}</tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <FilterSelect label={tr("Status", "অবস্থা")} value={filter} onChange={setFilter} options={[{ value: "pending", label: tr("Pending", "অপেক্ষমাণ") }, { value: "approved", label: tr("Approved", "অনুমোদিত") }, { value: "rejected", label: tr("Rejected", "প্রত্যাখ্যাত") }, { value: "all", label: tr("All", "সব") }]} />
        {approve && <Button icon="plus" onClick={() => setAsking(true)}>{tr("Add leave", "ছুটি যোগ")}</Button>}
      </div>
      <DataView rows={rows} rowKey={l => l.id} empty={<EmptyState icon="calendar" title={filter === "pending" ? tr("No requests waiting", "অপেক্ষমাণ আবেদন নেই") : tr("No leave yet", "এখনো কোনো ছুটি নেই")} />}
        columns={[
          { key: "n", header: tr("Name", "নাম"), render: l => <b>{name(l.memberId)}</b> },
          { key: "t", header: tr("Type", "ধরন"), render: l => typeName(l.typeId) },
          { key: "d", header: tr("Dates", "তারিখ"), render: l => <span className="tabular-nums">{l.from === l.to ? l.from : `${l.from} → ${l.to}`} · {tr(`${l.days} days`, `${num(l.days)} দিন`)}</span> },
          { key: "r", header: tr("Reason", "কারণ"), render: l => <span className="text-neutral-600">{l.reason}{l.decisionNote ? ` · ${l.decisionNote}` : ""}</span>, hideMd: true },
          { key: "s", header: tr("Status", "অবস্থা"), render: l => <LeaveStatus s={l.status} /> },
          { key: "a", header: "", align: "right", render: l => <LeaveActions l={l} approve={approve} onApprove={() => decide(l, "approved")} onReject={() => setRejecting(l)} onCancel={() => decide(l, "cancelled")} /> },
        ]}
        renderCard={l => (
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2"><b className="text-[14px]">{name(l.memberId)}</b><LeaveStatus s={l.status} /></div>
            <p className="text-[12.5px] text-neutral-600">{typeName(l.typeId)} · {l.from === l.to ? l.from : `${l.from} → ${l.to}`} · {tr(`${l.days} days`, `${num(l.days)} দিন`)}</p>
            <p className="text-[12.5px] text-neutral-500">{l.reason}</p>
            <LeaveActions l={l} approve={approve} onApprove={() => decide(l, "approved")} onReject={() => setRejecting(l)} onCancel={() => decide(l, "cancelled")} />
          </div>
        )} />
      {asking && <LeaveRequestDialog onClose={() => setAsking(false)} />}
      {rejecting && <RejectDialog leave={rejecting} onClose={() => setRejecting(null)} />}
    </HrGate>
  );
}
function LeaveActions({ l, approve, onApprove, onReject, onCancel }: { l: LeaveRequest; approve: boolean; onApprove: () => void; onReject: () => void; onCancel: () => void }) {
  const { tr } = useLocale();
  if (!approve) return null;
  if (l.status === "pending") return <span className="inline-flex gap-1.5"><Button size="sm" variant="secondary" onClick={onReject}>{tr("Reject", "প্রত্যাখ্যান")}</Button><Button size="sm" onClick={onApprove}>{tr("Approve", "অনুমোদন")}</Button></span>;
  if (l.status === "approved" && l.to >= today()) return <Button size="sm" variant="ghost" onClick={onCancel}>{tr("Cancel", "বাতিল")}</Button>;
  return null;
}
function RejectDialog({ leave, onClose }: { leave: LeaveRequest; onClose: () => void }) {
  const { tr } = useLocale();
  const run = useShopRun();
  const toast = useToast();
  const [note, setNote] = useState("");
  return (
    <Dialog open onClose={onClose} title={tr("Reject leave", "ছুটি প্রত্যাখ্যান")} footer={<><Button variant="ghost" onClick={onClose}>{tr("Back", "ফিরে যান")}</Button><Button variant="danger" disabled={!note.trim()} onClick={() => { try { run((d, ctx) => decideLeaveTx(d, leave.id, "rejected", note, ctx)); toast(tr("Leave rejected", "ছুটি প্রত্যাখ্যাত"), "success"); onClose(); } catch (e) { toast(errorText(e), "error"); } }}>{tr("Reject", "প্রত্যাখ্যান")}</Button></>}>
      <Textarea label={tr("Reason (the staff member sees this)", "কারণ (স্টাফ এটি দেখবেন)")} value={note} onChange={setNote} rows={3} />
    </Dialog>
  );
}
/** Managers add leave for anyone; staff request their own from My work. */
export function LeaveRequestDialog({ onClose, memberId }: { onClose: () => void; memberId?: string }) {
  const { tr, bn } = useLocale();
  const run = useShopRun();
  const toast = useToast();
  const db = useShop(d => d);
  const [who, setWho] = useState(memberId ?? hrMembers(db)[0]?.id ?? "");
  const [typeId, setType] = useState(db.hr.settings.leaveTypes[0]?.id ?? "");
  const [from, setFrom] = useState(today());
  const [to, setTo] = useState(today());
  const [reason, setReason] = useState("");
  const submit = () => {
    try {
      run((d, ctx) => {
        let x = requestLeaveTx(d, { memberId: who, typeId, from, to, reason }, ctx);
        // a manager adding leave approves it in the same step
        if (!memberId) x = decideLeaveTx(x, x.hr.leaves[0].id, "approved", "", ctx);
        return x;
      });
      toast(memberId ? tr("Leave requested", "ছুটির আবেদন হয়েছে") : tr("Leave added", "ছুটি যোগ হয়েছে"), "success");
      onClose();
    } catch (e) { toast(errorText(e), "error"); }
  };
  return (
    <Dialog open onClose={onClose} title={memberId ? tr("Request leave", "ছুটির আবেদন") : tr("Add leave", "ছুটি যোগ")} footer={<><Button variant="ghost" onClick={onClose}>{tr("Cancel", "বাতিল")}</Button><Button onClick={submit}>{memberId ? tr("Send request", "আবেদন পাঠান") : tr("Add approved leave", "অনুমোদিত ছুটি যোগ")}</Button></>}>
      <div className="space-y-3">
        {!memberId && <Select label={tr("Staff member", "স্টাফ")} value={who} onChange={setWho} options={hrMembers(db).map(m => ({ value: m.id, label: m.name }))} />}
        <Select label={tr("Type", "ধরন")} value={typeId} onChange={setType} options={db.hr.settings.leaveTypes.map(t => ({ value: t.id, label: bn ? t.nameBn : t.name }))} />
        <div className="grid grid-cols-2 gap-3">
          <TextInput label={tr("From", "শুরু")} type="date" value={from} onChange={e => { setFrom(e.target.value); if (to < e.target.value) setTo(e.target.value); }} />
          <TextInput label={tr("To", "শেষ")} type="date" value={to} min={from} onChange={e => setTo(e.target.value)} />
        </div>
        <TextInput label={tr("Reason", "কারণ")} value={reason} onChange={e => setReason(e.target.value)} />
      </div>
    </Dialog>
  );
}

// ── payroll ──────────────────────────────────────────────────────────────────────
const RUN_TONE: Record<PayrollRun["status"], Tone> = { draft: "warning", final: "brand", paid: "success" };
export function PayrollTab({ sub }: { sub: string[] }) {
  const { tr } = useLocale();
  const { go } = useMerchantNav();
  const view = sub[1] === "salaries" ? "salaries" : sub[1] === "advances" ? "advances" : sub[1] ? "run" : "runs";
  return (
    <HrGate feature="hr.payroll">
      <div className="flex flex-wrap gap-2">
        {([["runs", tr("Monthly payroll", "মাসিক পেরোল"), "staff/payroll"], ["salaries", tr("Salaries", "বেতন কাঠামো"), "staff/payroll/salaries"], ["advances", tr("Advances", "অগ্রিম"), "staff/payroll/advances"]] as const).map(([k, label, path]) => (
          <button key={k} onClick={() => go(path)} className={`h-9 rounded-full px-3.5 text-[13px] font-semibold ${view === k || (view === "run" && k === "runs") ? "bg-black text-white" : "border border-neutral-200 text-neutral-700 hover:border-black"}`}>{label}</button>
        ))}
      </div>
      {view === "salaries" ? <Salaries /> : view === "advances" ? <Advances /> : view === "run" ? <RunDetail id={sub[1]} /> : <Runs />}
    </HrGate>
  );
}

function Runs() {
  const { tr, bn, money, date } = useLocale();
  const db = useShop(d => d);
  const run = useShopRun();
  const toast = useToast();
  const can = useCan();
  const { go } = useMerchantNav();
  const manage = useWritable() && can("hr.payroll.manage", { write: true });
  const [month, setMonth] = useState(lastMonths(2)[1]);
  const create = () => {
    try { const r = run((d, ctx) => createPayrollTx(d, month, ctx)); go(`staff/payroll/${r.run.id}`); }
    catch (e) { toast(errorText(e), "error"); }
  };
  const net = (r: PayrollRun) => r.lines.reduce((s, l) => s + l.net, 0);
  return (
    <>
      {manage && (
        <Card title={tr("Run payroll", "পেরোল চালান")} subtitle={tr("Builds each person's pay from their salary, allowances and the attendance sheet. You can check and adjust before paying.", "বেতন, ভাতা ও হাজিরা থেকে প্রত্যেকের বেতন তৈরি হয়। পরিশোধের আগে দেখে বদলাতে পারবেন।")}>
          <div className="flex flex-wrap items-end gap-2">
            <FilterSelect label={tr("Month", "মাস")} value={month} onChange={setMonth} options={lastMonths(6).map(m => ({ value: m, label: monthLabel(m, bn) }))} />
            <Button icon="plus" onClick={create}>{tr("Create payroll", "পেরোল তৈরি")}</Button>
          </div>
        </Card>
      )}
      <DataView rows={db.hr.payroll} rowKey={r => r.id} onRowClick={r => go(`staff/payroll/${r.id}`)} empty={<EmptyState icon="banknote" title={tr("No payroll yet", "এখনো কোনো পেরোল নেই")} />}
        columns={[
          { key: "n", header: tr("Payroll", "পেরোল"), render: r => <b>{r.number}</b> },
          { key: "m", header: tr("Month", "মাস"), render: r => monthLabel(r.month, bn) },
          { key: "p", header: tr("People", "জন"), render: r => r.lines.length, hideMd: true },
          { key: "t", header: tr("Net pay", "নিট বেতন"), align: "right", render: r => <span className="font-semibold tabular-nums">{money(net(r))}</span> },
          { key: "s", header: tr("Status", "অবস্থা"), render: r => <StatusBadge tone={RUN_TONE[r.status]}>{runStatus(r.status, tr)}</StatusBadge> },
          { key: "d", header: tr("Paid", "পরিশোধ"), render: r => <span className="text-neutral-500">{r.paidAt ? date(r.paidAt) : "—"}</span>, hideMd: true },
        ]}
        renderCard={r => <div className="flex items-center justify-between gap-3"><span><b className="block">{monthLabel(r.month, bn)}</b><span className="text-[12.5px] text-neutral-500">{r.number} · {money(net(r))}</span></span><StatusBadge tone={RUN_TONE[r.status]}>{runStatus(r.status, tr)}</StatusBadge></div>} />
    </>
  );
}
const runStatus = (s: PayrollRun["status"], tr: (en: string, bn: string) => string) => ({ draft: tr("Draft", "খসড়া"), final: tr("Ready to pay", "পরিশোধের জন্য প্রস্তুত"), paid: tr("Paid", "পরিশোধিত") }[s]);

function RunDetail({ id }: { id: string }) {
  const { tr, bn, money } = useLocale();
  const db = useShop(d => d);
  const tenant = useShopTenant();
  const run = useShopRun();
  const toast = useToast();
  const confirm = useConfirm();
  const can = useCan();
  const { go, activeBranch } = useMerchantNav();
  const manage = useWritable() && can("hr.payroll.manage", { write: true });
  const r = db.hr.payroll.find(x => x.id === id);
  const [adjusting, setAdjusting] = useState<PayLine | null>(null);
  const [paying, setPaying] = useState(false);
  const [open, setOpen] = useState<PayLine | null>(null);
  if (!r) return <EmptyState icon="banknote" title={tr("Payroll not found", "পেরোল পাওয়া যায়নি")} />;
  const total = (f: (l: PayLine) => number) => r.lines.reduce((s, l) => s + f(l), 0);
  const act = (fn: () => void, ok: string) => { try { fn(); toast(ok, "success"); } catch (e) { toast(errorText(e), "error"); } };
  const printAll = () => printNode(<div>{r.lines.map(l => <Payslip key={l.memberId} line={l} run={r} shop={tenant.name} />)}</div>, "A4", "12mm");
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div><h2 className="text-[18px] font-bold">{monthLabel(r.month, bn)} · {r.number}</h2><StatusBadge tone={RUN_TONE[r.status]}>{runStatus(r.status, tr)}</StatusBadge></div>
        <div className="flex flex-wrap gap-2">
          <Button variant="ghost" icon="chevronLeft" onClick={() => go("staff/payroll")}>{tr("All payroll", "সব পেরোল")}</Button>
          <Button variant="secondary" icon="printer" onClick={printAll}>{tr("Print payslips", "পে-স্লিপ প্রিন্ট")}</Button>
          {manage && r.status === "draft" && <>
            <Button variant="secondary" icon="rotateCcw" onClick={() => act(() => run((d, ctx) => refreshPayrollTx(d, r.id, ctx)), tr("Recalculated from attendance", "হাজিরা থেকে আবার হিসাব হয়েছে"))}>{tr("Recalculate", "আবার হিসাব")}</Button>
            <Button variant="secondary" onClick={async () => { if (await confirm({ title: tr("Delete this draft?", "এই খসড়া মুছবেন?"), body: tr("Nothing has been paid yet.", "এখনো কিছু পরিশোধ হয়নি।"), confirmLabel: tr("Delete draft", "খসড়া মুছুন"), tone: "danger" })) act(() => { run((d, ctx) => deletePayrollTx(d, r.id, ctx)); go("staff/payroll"); }, tr("Draft deleted", "খসড়া মুছে গেছে")); }}>{tr("Delete", "মুছুন")}</Button>
            <Button onClick={async () => { if (await confirm({ title: tr("Finalise payroll?", "পেরোল চূড়ান্ত করবেন?"), body: tr("Amounts are locked after this. You can still print payslips.", "এরপর অঙ্ক আর বদলাবে না। পে-স্লিপ প্রিন্ট করা যাবে।"), confirmLabel: tr("Finalise", "চূড়ান্ত করুন") })) act(() => run((d, ctx) => finalizePayrollTx(d, r.id, ctx)), tr("Payroll finalised", "পেরোল চূড়ান্ত")); }}>{tr("Finalise", "চূড়ান্ত")}</Button>
          </>}
          {manage && r.status === "final" && <Button icon="banknote" onClick={() => setPaying(true)}>{tr("Pay salaries", "বেতন পরিশোধ")}</Button>}
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label={tr("Gross pay", "মোট বেতন")} value={money(total(l => l.gross))} icon="banknote" />
        <StatCard label={tr("Deductions", "কর্তন")} value={money(total(l => l.gross - l.net))} icon="minus" />
        <StatCard label={tr("Net to pay", "নিট পরিশোধ")} value={money(total(l => l.net))} icon="wallet" />
        <StatCard label={tr("People", "জন")} value={r.lines.length} icon="employees" />
      </div>
      <DataView rows={r.lines} rowKey={l => l.memberId} onRowClick={setOpen}
        columns={[
          { key: "n", header: tr("Name", "নাম"), render: l => <span><b className="block">{l.name}</b><span className="text-[12px] text-neutral-500">{l.designation}</span></span> },
          { key: "d", header: tr("Days", "দিন"), render: l => <span className="text-[12.5px] tabular-nums text-neutral-600">{tr(`${l.present + l.late}/${l.workDays} in · ${l.absent} absent · ${l.late} late`, `${l.present + l.late}/${l.workDays} উপস্থিত · ${l.absent} অনুপস্থিত`)}</span>, hideMd: true },
          { key: "g", header: tr("Gross", "মোট"), align: "right", render: l => <span className="tabular-nums">{money(l.gross)}</span> },
          { key: "x", header: tr("Deductions", "কর্তন"), align: "right", render: l => <span className="tabular-nums">{l.gross - l.net ? `−${money(l.gross - l.net)}` : "—"}</span>, hideMd: true },
          { key: "t", header: tr("Net", "নিট"), align: "right", render: l => <b className="tabular-nums">{money(l.net)}</b> },
          { key: "a", header: "", align: "right", render: l => manage && r.status === "draft" ? <Button size="sm" variant="ghost" onClick={e => { e.stopPropagation(); setAdjusting(l); }}>{tr("Adjust", "সমন্বয়")}</Button> : null },
        ]}
        renderCard={l => <div className="flex items-center justify-between gap-3"><span><b className="block">{l.name}</b><span className="text-[12.5px] text-neutral-500">{tr(`${l.absent} absent · ${l.late} late`, `${l.absent} অনুপস্থিত · ${l.late} দেরি`)}</span></span><b className="tabular-nums">{money(l.net)}</b></div>} />
      {open && (
        <Sheet open onClose={() => setOpen(null)} title={open.name} footer={<Button block variant="secondary" icon="printer" onClick={() => printNode(<Payslip line={open} run={r} shop={tenant.name} />, "A4", "12mm")}>{tr("Print payslip", "পে-স্লিপ প্রিন্ট")}</Button>}>
          <PayslipBody line={open} />
        </Sheet>
      )}
      {adjusting && <AdjustDialog run={r} line={adjusting} onClose={() => setAdjusting(null)} />}
      {paying && <PayDialog run={r} branchId={activeBranch.id} onClose={() => setPaying(false)} />}
    </>
  );
}

function AdjustDialog({ run: r, line, onClose }: { run: PayrollRun; line: PayLine; onClose: () => void }) {
  const { tr } = useLocale();
  const run = useShopRun();
  const toast = useToast();
  const [kind, setKind] = useState<"bonus" | "deduction">(line.adjustment < 0 ? "deduction" : "bonus");
  const [amount, setAmount] = useState(Math.abs(line.adjustment));
  const [note, setNote] = useState(line.adjustmentNote ?? "");
  return (
    <Dialog open onClose={onClose} title={tr(`Adjust ${line.name}`, `${line.name}-এর সমন্বয়`)} footer={<><Button variant="ghost" onClick={onClose}>{tr("Cancel", "বাতিল")}</Button><Button onClick={() => { try { run((d, ctx) => adjustLineTx(d, r.id, line.memberId, kind === "bonus" ? amount : -amount, note, ctx)); toast(tr("Saved", "সেভ হয়েছে"), "success"); onClose(); } catch (e) { toast(errorText(e), "error"); } }}>{tr("Save", "সেভ")}</Button></>}>
      <div className="space-y-3">
        <Select label={tr("Type", "ধরন")} value={kind} onChange={v => setKind(v as "bonus" | "deduction")} options={[{ value: "bonus", label: tr("Bonus or extra pay", "বোনাস বা অতিরিক্ত") }, { value: "deduction", label: tr("Deduction", "কর্তন") }]} />
        <MoneyInput label={tr("Amount", "পরিমাণ")} paisa={amount} onChange={setAmount} />
        <TextInput label={tr("What it's for", "কিসের জন্য")} value={note} onChange={e => setNote(e.target.value)} placeholder={tr("e.g. Eid bonus, broken phone", "যেমন: ঈদ বোনাস")} />
      </div>
    </Dialog>
  );
}

function PayDialog({ run: r, branchId, onClose }: { run: PayrollRun; branchId: string; onClose: () => void }) {
  const { tr, money } = useLocale();
  const run = useShopRun();
  const toast = useToast();
  const [method, setMethod] = useState<PayProfile["payMethod"]>("cash");
  const total = r.lines.reduce((s, l) => s + l.net, 0);
  return (
    <Dialog open onClose={onClose} title={tr("Pay salaries", "বেতন পরিশোধ")} footer={<><Button variant="ghost" onClick={onClose}>{tr("Cancel", "বাতিল")}</Button><Button onClick={() => { try { run((d, ctx) => payPayrollTx(d, r.id, { branchId, method }, ctx)); toast(tr("Salaries paid and added to expenses", "বেতন পরিশোধ হয়েছে ও খরচে যোগ হয়েছে"), "success"); onClose(); } catch (e) { toast(errorText(e), "error"); } }}>{tr(`Pay ${money(total)}`, `${money(total)} পরিশোধ`)}</Button></>}>
      <div className="space-y-3">
        <Select label={tr("Paid by", "পরিশোধ মাধ্যম")} value={method} onChange={v => setMethod(v as PayProfile["payMethod"])} options={[{ value: "cash", label: tr("Cash", "নগদ") }, { value: "bkash", label: "bKash" }, { value: "nagad", label: "Nagad" }, { value: "bank", label: tr("Bank transfer", "ব্যাংক ট্রান্সফার") }]} />
        <p className="text-[13px] text-neutral-600">{tr("Each person's net pay is recorded as a Salaries expense, and advance repayments are taken off what they still owe.", "প্রত্যেকের নিট বেতন ‘বেতন’ খরচ হিসেবে যোগ হবে, এবং অগ্রিমের কিস্তি বাকি থেকে কমবে।")}</p>
      </div>
    </Dialog>
  );
}

export function PayslipBody({ line }: { line: PayLine }) {
  const { tr, money } = useLocale();
  return (
    <div className="space-y-4 text-[13px]">
      <div className="grid grid-cols-3 gap-2 rounded-2xl bg-neutral-50 p-3 text-center">
        <div><div className="text-[11.5px] text-neutral-500">{tr("Worked", "কাজ")}</div><b>{line.present + line.late + line.halfDays}/{line.workDays}</b></div>
        <div><div className="text-[11.5px] text-neutral-500">{tr("Absent", "অনুপস্থিত")}</div><b>{line.absent}</b></div>
        <div><div className="text-[11.5px] text-neutral-500">{tr("Leave", "ছুটি")}</div><b>{line.paidLeave + line.unpaidLeave}</b></div>
      </div>
      <section><h3 className="mb-1 text-[12px] font-semibold uppercase tracking-wide text-neutral-500">{tr("Earnings", "আয়")}</h3>{line.earnings.map((e, i) => <KV key={i} k={e.label} v={money(e.amount)} />)}</section>
      {line.deductions.length > 0 && <section><h3 className="mb-1 text-[12px] font-semibold uppercase tracking-wide text-neutral-500">{tr("Deductions", "কর্তন")}</h3>{line.deductions.map((e, i) => <KV key={i} k={e.label} v={`−${money(e.amount)}`} />)}</section>}
      <div className="flex items-center justify-between rounded-xl bg-black px-3 py-2.5 text-white"><span className="font-semibold">{tr("Net pay", "নিট বেতন")}</span><b className="text-[17px] tabular-nums">{money(line.net)}</b></div>
    </div>
  );
}
function Payslip({ line, run: r, shop }: { line: PayLine; run: PayrollRun; shop: string }) {
  return (
    <div style={{ breakAfter: "page", fontFamily: "Inter, sans-serif", color: "#000", maxWidth: 640, margin: "0 auto", padding: 8 }}>
      <h1 style={{ fontSize: 20, fontWeight: 700 }}>{shop}</h1>
      <p style={{ fontSize: 13, marginBottom: 12 }}>Payslip · {monthLabel(r.month, false)} · {r.number}</p>
      <p style={{ fontSize: 14, fontWeight: 600 }}>{line.name}{line.designation ? ` · ${line.designation}` : ""}</p>
      <p style={{ fontSize: 12, marginBottom: 12 }}>Days worked {line.present + line.late + line.halfDays} of {line.workDays} · absent {line.absent} · late {line.late} · leave {line.paidLeave + line.unpaidLeave} · overtime {line.overtimeHours} h</p>
      <table style={{ width: "100%", fontSize: 13, borderCollapse: "collapse" }}>
        <tbody>
          {line.earnings.map((e, i) => <tr key={`e${i}`}><td style={{ padding: "3px 0" }}>{e.label}</td><td style={{ textAlign: "right" }}>৳{(e.amount / 100).toLocaleString("en-IN", { minimumFractionDigits: 2 })}</td></tr>)}
          {line.deductions.map((e, i) => <tr key={`d${i}`}><td style={{ padding: "3px 0" }}>{e.label}</td><td style={{ textAlign: "right" }}>−৳{(e.amount / 100).toLocaleString("en-IN", { minimumFractionDigits: 2 })}</td></tr>)}
          <tr><td style={{ borderTop: "1px solid #000", paddingTop: 6, fontWeight: 700 }}>Net pay</td><td style={{ borderTop: "1px solid #000", paddingTop: 6, textAlign: "right", fontWeight: 700 }}>৳{(line.net / 100).toLocaleString("en-IN", { minimumFractionDigits: 2 })}</td></tr>
        </tbody>
      </table>
      <p style={{ fontSize: 12, marginTop: 40 }}>Received by: ____________________ &nbsp;&nbsp; Date: __________</p>
    </div>
  );
}

function Salaries() {
  const { tr, money } = useLocale();
  const db = useShop(d => d);
  const can = useCan();
  const manage = useWritable() && can("hr.payroll.manage", { write: true });
  const [open, setOpen] = useState<string | null>(null);
  const people = hrMembers(db);
  const monthly = (id: string) => { const p = profileOf(db, id); return p ? p.baseSalary + p.allowances.filter(a => a.per === "month").reduce((s, a) => s + a.amount, 0) : 0; };
  return (
    <>
      <DataView rows={people} rowKey={m => m.id} onRowClick={m => manage && setOpen(m.id)} empty={<EmptyState icon="employees" title={tr("No staff yet", "এখনো কোনো স্টাফ নেই")} />}
        columns={[
          { key: "n", header: tr("Name", "নাম"), render: m => <span className="flex items-center gap-3"><Avatar name={m.name} size={32} /><span><b className="block">{m.name}</b><span className="text-[12px] text-neutral-500">{profileOf(db, m.id)?.designation ?? tr("No salary set", "বেতন ঠিক করা হয়নি")}</span></span></span> },
          { key: "b", header: tr("Basic", "মূল বেতন"), align: "right", render: m => <span className="tabular-nums">{profileOf(db, m.id) ? money(profileOf(db, m.id)!.baseSalary) : "—"}</span> },
          { key: "a", header: tr("Allowances", "ভাতা"), render: m => <span className="text-neutral-600">{profileOf(db, m.id)?.allowances.map(a => a.name).join(", ") || "—"}{profileOf(db, m.id)?.mealEligible && db.hr.settings.mealPerDay ? `${profileOf(db, m.id)?.allowances.length ? ", " : ""}${tr("Meal", "খাবার")}` : ""}</span>, hideMd: true },
          { key: "m", header: tr("Fixed monthly", "নির্দিষ্ট মাসিক"), align: "right", render: m => <b className="tabular-nums">{monthly(m.id) ? money(monthly(m.id)) : "—"}</b> },
          { key: "p", header: tr("Paid by", "মাধ্যম"), render: m => <span className="text-neutral-600">{profileOf(db, m.id)?.payMethod ?? "—"}</span>, hideMd: true },
        ]}
        renderCard={m => <div className="flex items-center justify-between gap-3"><span><b className="block">{m.name}</b><span className="text-[12.5px] text-neutral-500">{profileOf(db, m.id)?.designation ?? tr("No salary set", "বেতন ঠিক করা হয়নি")}</span></span><b className="tabular-nums">{monthly(m.id) ? money(monthly(m.id)) : "—"}</b></div>} />
      {open && <ProfileSheet memberId={open} onClose={() => setOpen(null)} />}
    </>
  );
}

export function ProfileSheet({ memberId, onClose }: { memberId: string; onClose: () => void }) {
  const { tr } = useLocale();
  const run = useShopRun();
  const toast = useToast();
  const db = useShop(d => d);
  const m = db.members.find(x => x.id === memberId);
  const [p, setP] = useState<PayProfile>(() => profileOf(db, memberId) ?? { memberId, baseSalary: 0, allowances: [], mealEligible: true, payMethod: "cash", joinDate: today() });
  const set = (patch: Partial<PayProfile>) => setP(x => ({ ...x, ...patch }));
  const setA = (i: number, patch: Partial<Allowance>) => set({ allowances: p.allowances.map((a, j) => (j === i ? { ...a, ...patch } : a)) });
  const save = () => { try { run((d, ctx) => saveProfileTx(d, p, ctx)); toast(tr("Salary saved", "বেতন সেভ হয়েছে"), "success"); onClose(); } catch (e) { toast(errorText(e), "error"); } };
  return (
    <Sheet open onClose={onClose} title={tr(`Salary · ${m?.name ?? ""}`, `বেতন · ${m?.name ?? ""}`)} footer={<div className="flex gap-2"><Button variant="ghost" onClick={onClose}>{tr("Cancel", "বাতিল")}</Button><Button block onClick={save}>{tr("Save", "সেভ")}</Button></div>}>
      <div className="space-y-3">
        <TextInput label={tr("Designation", "পদবি")} value={p.designation ?? ""} onChange={e => set({ designation: e.target.value })} />
        <TextInput label={tr("Joined on", "যোগদানের তারিখ")} type="date" value={p.joinDate ?? ""} onChange={e => set({ joinDate: e.target.value })} />
        <MoneyInput label={tr("Monthly basic salary", "মাসিক মূল বেতন")} paisa={p.baseSalary} onChange={v => set({ baseSalary: v })} />
        <Toggle label={tr("Gets the meal allowance", "খাবার ভাতা পান")} description={tr("Paid per day worked, at the rate in Work rules.", "কাজের দিন অনুযায়ী, কাজের নিয়মের হারে।")} checked={p.mealEligible} onChange={v => set({ mealEligible: v })} />
        <section className="space-y-2">
          <h3 className="text-[13px] font-semibold">{tr("Other allowances", "অন্যান্য ভাতা")}</h3>
          {p.allowances.map((a, i) => (
            <div key={a.id} className="space-y-2 rounded-xl border border-neutral-200 p-3">
              <TextInput label={tr("Name", "নাম")} value={a.name} onChange={e => setA(i, { name: e.target.value })} placeholder={tr("Transport, mobile, house rent…", "যাতায়াত, মোবাইল, বাড়িভাড়া…")} />
              <div className="grid grid-cols-2 gap-2">
                <MoneyInput label={tr("Amount", "পরিমাণ")} paisa={a.amount} onChange={v => setA(i, { amount: v })} />
                <Select label={tr("Per", "প্রতি")} value={a.per} onChange={v => setA(i, { per: v as Allowance["per"] })} options={[{ value: "month", label: tr("Month", "মাস") }, { value: "day_worked", label: tr("Day worked", "কাজের দিন") }]} />
              </div>
              <Button size="sm" variant="ghost" onClick={() => set({ allowances: p.allowances.filter((_, j) => j !== i) })}>{tr("Remove", "সরান")}</Button>
            </div>
          ))}
          <Button size="sm" variant="secondary" icon="plus" onClick={() => set({ allowances: [...p.allowances, { id: `al_${Date.now().toString(36)}`, name: "", amount: 0, per: "month" }] })}>{tr("Add allowance", "ভাতা যোগ")}</Button>
        </section>
        <Select label={tr("Paid by", "পরিশোধ মাধ্যম")} value={p.payMethod} onChange={v => set({ payMethod: v as PayProfile["payMethod"] })} options={[{ value: "cash", label: tr("Cash", "নগদ") }, { value: "bkash", label: "bKash" }, { value: "nagad", label: "Nagad" }, { value: "bank", label: tr("Bank", "ব্যাংক") }]} />
        {p.payMethod !== "cash" && <TextInput label={p.payMethod === "bank" ? tr("Bank account", "ব্যাংক অ্যাকাউন্ট") : tr("Wallet number", "ওয়ালেট নম্বর")} value={p.payAccount ?? ""} onChange={e => set({ payAccount: e.target.value })} />}
      </div>
    </Sheet>
  );
}

function Advances() {
  const { tr, money, date } = useLocale();
  const db = useShop(d => d);
  const can = useCan();
  const manage = useWritable() && can("hr.payroll.manage", { write: true });
  const [giving, setGiving] = useState(false);
  const name = (id: string) => db.members.find(m => m.id === id)?.name ?? id;
  return (
    <>
      <div className="flex justify-end">{manage && <Button icon="plus" onClick={() => setGiving(true)}>{tr("Give advance", "অগ্রিম দিন")}</Button>}</div>
      <DataView rows={db.hr.advances} rowKey={a => a.id} empty={<EmptyState icon="wallet" title={tr("No advances", "কোনো অগ্রিম নেই")} body={tr("Advances are paid back from salary, a set amount each month.", "অগ্রিম প্রতি মাসে বেতন থেকে নির্দিষ্ট অঙ্কে কাটা হয়।")} />}
        columns={[
          { key: "n", header: tr("Name", "নাম"), render: a => <b>{name(a.memberId)}</b> },
          { key: "d", header: tr("Given", "দেওয়া"), render: a => <span className="text-neutral-600">{date(a.at)}{a.note ? ` · ${a.note}` : ""}</span>, hideMd: true },
          { key: "a", header: tr("Amount", "পরিমাণ"), align: "right", render: a => <span className="tabular-nums">{money(a.amount)}</span> },
          { key: "m", header: tr("Per month", "মাসিক কিস্তি"), align: "right", render: a => <span className="tabular-nums">{money(a.perMonth)}</span>, hideMd: true },
          { key: "l", header: tr("Still owed", "বাকি"), align: "right", render: a => advanceLeft(a) ? <b className="tabular-nums">{money(advanceLeft(a))}</b> : <StatusBadge tone="success">{tr("Repaid", "শোধ")}</StatusBadge> },
        ]}
        renderCard={a => <div className="flex items-center justify-between gap-3"><span><b className="block">{name(a.memberId)}</b><span className="text-[12.5px] text-neutral-500">{money(a.amount)} · {money(a.perMonth)}/{tr("month", "মাস")}</span></span><b className="tabular-nums">{money(advanceLeft(a))}</b></div>} />
      {giving && <AdvanceDialog onClose={() => setGiving(false)} />}
    </>
  );
}
function AdvanceDialog({ onClose }: { onClose: () => void }) {
  const { tr } = useLocale();
  const run = useShopRun();
  const toast = useToast();
  const db = useShop(d => d);
  const { activeBranch } = useMerchantNav();
  const [who, setWho] = useState(hrMembers(db)[0]?.id ?? "");
  const [amount, setAmount] = useState(0);
  const [perMonth, setPer] = useState(0);
  const [method, setMethod] = useState<PayProfile["payMethod"]>("cash");
  const [note, setNote] = useState("");
  return (
    <Dialog open onClose={onClose} title={tr("Give a salary advance", "বেতন অগ্রিম দিন")} footer={<><Button variant="ghost" onClick={onClose}>{tr("Cancel", "বাতিল")}</Button><Button onClick={() => { try { run((d, ctx) => giveAdvanceTx(d, { memberId: who, amount, perMonth, note, branchId: activeBranch.id, method }, ctx)); toast(tr("Advance recorded", "অগ্রিম যোগ হয়েছে"), "success"); onClose(); } catch (e) { toast(errorText(e), "error"); } }}>{tr("Give advance", "অগ্রিম দিন")}</Button></>}>
      <div className="space-y-3">
        <Select label={tr("Staff member", "স্টাফ")} value={who} onChange={setWho} options={hrMembers(db).map(m => ({ value: m.id, label: m.name }))} />
        <MoneyInput label={tr("Amount", "পরিমাণ")} paisa={amount} onChange={setAmount} />
        <MoneyInput label={tr("Cut from salary each month", "প্রতি মাসে বেতন থেকে কাটা হবে")} paisa={perMonth} onChange={setPer} />
        <Select label={tr("Paid by", "মাধ্যম")} value={method} onChange={v => setMethod(v as PayProfile["payMethod"])} options={[{ value: "cash", label: tr("Cash", "নগদ") }, { value: "bkash", label: "bKash" }, { value: "nagad", label: "Nagad" }, { value: "bank", label: tr("Bank", "ব্যাংক") }]} />
        <TextInput label={tr("Note", "নোট")} value={note} onChange={e => setNote(e.target.value)} />
      </div>
    </Dialog>
  );
}

// ── work rules ───────────────────────────────────────────────────────────────────
const WEEKDAYS: [string, string][] = [["Sun", "রবি"], ["Mon", "সোম"], ["Tue", "মঙ্গল"], ["Wed", "বুধ"], ["Thu", "বৃহঃ"], ["Fri", "শুক্র"], ["Sat", "শনি"]];
export function RulesTab() {
  const { tr, bn } = useLocale();
  const run = useShopRun();
  const toast = useToast();
  const can = useCan();
  const saved = useShop(d => d.hr.settings);
  const edit = useWritable() && can("hr.attendance.manage", { write: true });
  const [s, setS] = useState<HrSettings>(saved);
  const set = (patch: Partial<HrSettings>) => setS(x => ({ ...x, ...patch }));
  const dirty = useMemo(() => JSON.stringify(s) !== JSON.stringify(saved), [s, saved]);
  const [holiday, setHoliday] = useState({ date: "", name: "" });
  const save = () => { try { run((d, ctx) => saveHrSettingsTx(d, s, ctx)); toast(tr("Work rules saved", "কাজের নিয়ম সেভ হয়েছে"), "success"); } catch (e) { toast(errorText(e), "error"); } };
  return (
    <HrGate feature="hr.attendance">
      <Card title={tr("Shift and days off", "শিফট ও সাপ্তাহিক ছুটি")}>
        <div className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-3">
            <TextInput label={tr("Shift starts", "শিফট শুরু")} type="time" value={s.shiftStart} disabled={!edit} onChange={e => set({ shiftStart: e.target.value })} />
            <TextInput label={tr("Shift ends", "শিফট শেষ")} type="time" value={s.shiftEnd} disabled={!edit} onChange={e => set({ shiftEnd: e.target.value })} />
            <TextInput label={tr("Late after (minutes)", "কত মিনিট পর দেরি")} type="number" min={0} max={120} value={s.graceMin} disabled={!edit} onChange={e => set({ graceMin: Number(e.target.value) })} />
          </div>
          <div>
            <div className="mb-1.5 text-[13px] font-medium">{tr("Weekly days off", "সাপ্তাহিক ছুটির দিন")}</div>
            <div className="flex flex-wrap gap-1.5">
              {WEEKDAYS.map(([en, b], i) => { const on = s.weeklyOff.includes(i); return <button key={en} type="button" disabled={!edit} aria-pressed={on} onClick={() => set({ weeklyOff: on ? s.weeklyOff.filter(x => x !== i) : [...s.weeklyOff, i] })} className={`h-10 min-w-12 rounded-xl px-3 text-[13px] font-semibold ${on ? "bg-black text-white" : "border border-neutral-200 text-neutral-700"}`}>{bn ? b : en}</button>; })}
            </div>
          </div>
        </div>
      </Card>
      <Card title={tr("Pay rules", "বেতনের নিয়ম")}>
        <div className="space-y-3">
          <MoneyInput label={tr("Meal allowance per day worked", "কাজের দিনপ্রতি খাবার ভাতা")} paisa={s.mealPerDay} onChange={v => edit && set({ mealPerDay: v })} />
          <Toggle label={tr("Cut pay for absent days", "অনুপস্থিত দিনের বেতন কাটুন")} description={tr("One day's pay = monthly salary ÷ work days in the month.", "এক দিনের বেতন = মাসিক বেতন ÷ মাসের কাজের দিন।")} checked={s.deductAbsence} disabled={!edit} onChange={v => set({ deductAbsence: v })} />
          <Select label={tr("Late days that cost one day's pay", "কত দিন দেরিতে এক দিনের বেতন কাটা")} value={String(s.lateDaysPerDeduction)} onChange={v => edit && set({ lateDaysPerDeduction: Number(v) })} options={[{ value: "0", label: tr("Never", "কখনো না") }, ...[2, 3, 4, 5].map(n => ({ value: String(n), label: tr(`Every ${n} late days`, `প্রতি ${n} দিন দেরিতে`) }))]} />
          <Toggle label={tr("Pay overtime", "ওভারটাইম দিন")} description={tr("Hours past the shift, in half hours.", "শিফটের পরের সময়, আধা ঘণ্টা হিসেবে।")} checked={s.overtime.enabled} disabled={!edit} onChange={v => set({ overtime: { ...s.overtime, enabled: v } })} />
          {s.overtime.enabled && <Select label={tr("Overtime rate", "ওভারটাইম হার")} value={String(s.overtime.multiplier)} onChange={v => edit && set({ overtime: { ...s.overtime, multiplier: Number(v) } })} options={["1", "1.5", "2"].map(x => ({ value: x, label: `${x}× ${tr("the hourly rate", "ঘণ্টার হার")}` }))} />}
        </div>
      </Card>
      <Card title={tr("Leave types", "ছুটির ধরন")}>
        <div className="space-y-2">
          {s.leaveTypes.map((t, i) => (
            <div key={t.id} className="grid grid-cols-[1fr_90px] items-end gap-2 sm:grid-cols-[1fr_1fr_110px_auto]">
              <TextInput label={tr("Name", "নাম")} value={t.name} disabled={!edit} onChange={e => set({ leaveTypes: s.leaveTypes.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)) })} />
              <div className="hidden sm:block"><TextInput label={tr("Name (Bangla)", "নাম (বাংলা)")} value={t.nameBn} disabled={!edit} onChange={e => set({ leaveTypes: s.leaveTypes.map((x, j) => (j === i ? { ...x, nameBn: e.target.value } : x)) })} /></div>
              <TextInput label={tr("Days a year", "বছরে দিন")} type="number" min={0} max={60} value={t.paid ? t.daysPerYear : 0} disabled={!edit || !t.paid} onChange={e => set({ leaveTypes: s.leaveTypes.map((x, j) => (j === i ? { ...x, daysPerYear: Number(e.target.value) } : x)) })} />
              <span className="col-span-2 pb-2 text-[12px] text-neutral-500 sm:col-span-1">{t.paid ? tr("Paid", "বেতনসহ") : tr("Unpaid", "বিনা বেতনে")}</span>
            </div>
          ))}
          {edit && <Button size="sm" variant="secondary" icon="plus" onClick={() => set({ leaveTypes: [...s.leaveTypes, { id: `lt_${Date.now().toString(36)}`, name: "", nameBn: "", daysPerYear: 5, paid: true }] })}>{tr("Add leave type", "ছুটির ধরন যোগ")}</Button>}
        </div>
      </Card>
      <Card title={tr("Holidays", "সরকারি ছুটি")} subtitle={tr("No attendance is expected on these days.", "এই দিনগুলোতে হাজিরা লাগবে না।")}>
        <ul className="divide-y divide-neutral-100">
          {s.holidays.map(h => <li key={h.date} className="flex items-center justify-between py-2 text-[13.5px]"><span><b className="tabular-nums">{h.date}</b> · {h.name}</span>{edit && <Button size="sm" variant="ghost" onClick={() => set({ holidays: s.holidays.filter(x => x.date !== h.date) })}>{tr("Remove", "সরান")}</Button>}</li>)}
        </ul>
        {edit && (
          <div className="mt-3 grid gap-2 sm:grid-cols-[160px_1fr_auto] sm:items-end">
            <TextInput label={tr("Date", "তারিখ")} type="date" value={holiday.date} onChange={e => setHoliday(h => ({ ...h, date: e.target.value }))} />
            <TextInput label={tr("Name", "নাম")} value={holiday.name} onChange={e => setHoliday(h => ({ ...h, name: e.target.value }))} placeholder={tr("e.g. Eid-ul-Fitr", "যেমন: ঈদুল ফিতর")} />
            <Button variant="secondary" disabled={!holiday.date || !holiday.name.trim() || s.holidays.some(h => h.date === holiday.date)} onClick={() => { set({ holidays: [...s.holidays, { date: holiday.date, name: holiday.name.trim() }] }); setHoliday({ date: "", name: "" }); }}>{tr("Add", "যোগ")}</Button>
          </div>
        )}
      </Card>
      {edit && dirty && (
        <div className="sticky bottom-0 z-10 -mx-4 flex justify-end gap-2 border-t border-neutral-200 bg-white px-4 py-3 sm:mx-0 sm:rounded-2xl sm:border">
          <Button variant="ghost" onClick={() => setS(saved)}>{tr("Discard", "বাতিল")}</Button>
          <Button onClick={save}>{tr("Save work rules", "কাজের নিয়ম সেভ")}</Button>
        </div>
      )}
    </HrGate>
  );
}

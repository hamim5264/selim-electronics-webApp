// "My work": every member's own attendance, leave and payslips (staff self-service).
import { useState } from "react";
import { shopConnected } from "../../data/shop/connected";
import { advanceLeft, daysOfMonth, dayState, leaveBalance, monthSummary, profileOf } from "../../data/shop/hr";
import { useSaving } from "../../data/shop/shopActions";
import { useStaffActions } from "../../data/shop/staffActions";
import { useShop } from "../../data/shop/store";
import type { PayLine } from "../../data/shop/types";
import { useEntitlement } from "../../entitlements";
import { useLocale } from "../../i18n";
import Button from "../../ui/Button";
import { StatCard } from "../../ui/Display";
import Sheet from "../../ui/Sheet";
import { EmptyState } from "../../ui/States";
import { useToast } from "../../ui/Toast";
import { useActor } from "../access";
import { Card, Page } from "../kit";
import { MyTargetCard } from "../staff/Targets";
import { LeaveRequestDialog, LeaveStatus, PayslipBody, StateBadge, stateCell, today } from "../staff/hr";

export default function MyWork() {
  const { tr, bn, num, money } = useLocale();
  const { can } = useEntitlement();
  const { member } = useActor();
  const actions = useStaffActions();
  const [busy, saving] = useSaving();
  const toast = useToast();
  const db = useShop(d => d);
  const [asking, setAsking] = useState(false);
  const [slip, setSlip] = useState<PayLine | null>(null);
  const t = today();
  const month = t.slice(0, 7);
  if (!can("hr.attendance")) {
    return <Page title={tr("My work", "আমার কাজ")} wide={false}>{shopConnected && <MyTargetCard />}<EmptyState icon="clock" title={tr("Attendance isn't on this shop's plan", "এই দোকানের প্ল্যানে হাজিরা নেই")} body={tr("Ask the shop owner.", "দোকান মালিককে বলুন।")} /></Page>;
  }
  if (member.owner) {
    return <Page title={tr("My work", "আমার কাজ")} wide={false}>{shopConnected && <MyTargetCard />}<EmptyState icon="employees" title={tr("Owners aren't on the attendance sheet", "মালিক হাজিরা শিটে থাকেন না")} body={shopConnected ? tr("Use Staff → Attendance to see your team.", "দলের হাজিরা দেখতে স্টাফ → হাজিরা খুলুন।") : tr("Use Staff → Attendance to see your team. Switch to a staff member in Demo controls to try this page.", "দলের হাজিরা দেখতে স্টাফ → হাজিরা খুলুন। ডেমো কন্ট্রোলে স্টাফ হিসেবে দেখে এই পেজ চেষ্টা করুন।")} /></Page>;
  }
  const rec = db.hr.attendance.find(a => a.memberId === member.id && a.date === t);
  const sm = monthSummary(db, member.id, month, t);
  const state = dayState(db, member.id, t, t);
  const clock = () => void saving(async () => {
      const r = await actions.clockMe(member.id);
      toast(r.action === "in" ? (r.record.status === "late" ? tr("Clocked in (late)", "প্রবেশ (দেরিতে)") : tr("Clocked in", "প্রবেশ হয়েছে")) : tr("Clocked out", "প্রস্থান হয়েছে"), "success");
  });
  const slips = db.hr.payroll.filter(r => r.status !== "draft").flatMap(r => r.lines.filter(l => l.memberId === member.id).map(l => ({ run: r, line: l })));
  const advances = db.hr.advances.filter(a => a.memberId === member.id && advanceLeft(a) > 0);
  const p = profileOf(db, member.id);
  return (
    <Page title={tr("My work", "আমার কাজ")} subtitle={p?.designation ? `${member.name} · ${p.designation}` : member.name} wide={false}>
      <Card title={tr("Today", "আজ")} actions={<StateBadge s={state} />}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-[13.5px] text-neutral-600">{rec?.in ? tr(`In at ${new Date(new Date(rec.in).getTime() + 216e5).toISOString().slice(11, 16)}${rec.out ? `, out at ${new Date(new Date(rec.out).getTime() + 216e5).toISOString().slice(11, 16)}` : ""}`, `প্রবেশ ${new Date(new Date(rec.in).getTime() + 216e5).toISOString().slice(11, 16)}`) : tr(`Shift ${db.hr.settings.shiftStart}–${db.hr.settings.shiftEnd}`, `শিফট ${db.hr.settings.shiftStart}–${db.hr.settings.shiftEnd}`)}</p>
          {!rec?.out && state !== "leave" && <Button size="lg" icon="clock" loading={busy} onClick={clock}>{rec?.in ? tr("Clock out", "প্রস্থান") : tr("Clock in", "প্রবেশ")}</Button>}
        </div>
      </Card>
      {shopConnected && <MyTargetCard />}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <StatCard label={tr("Days worked", "কাজের দিন")} value={`${num(sm.worked)} / ${num(sm.workDays)}`} icon="checkCircle" />
        <StatCard label={tr("Late", "দেরি")} value={num(sm.late)} icon="clock" />
        <StatCard label={tr("Absent", "অনুপস্থিত")} value={num(sm.absent)} icon="alertCircle" />
        <StatCard label={tr("Overtime", "ওভারটাইম")} value={tr(`${sm.overtimeHours} h`, `${num(sm.overtimeHours)} ঘণ্টা`)} icon="activity" />
      </div>
      <Card title={tr("This month", "এই মাস")}>
        <div className="grid grid-cols-7 gap-1.5 text-center text-[12px]">
          {daysOfMonth(month).map(d => { const s = dayState(db, member.id, d, t); return <div key={d} title={d} className={`rounded-lg py-1.5 font-semibold ${stateCell(s)}`}>{Number(d.slice(8))}</div>; })}
        </div>
      </Card>
      {can("hr.leave") && (
        <Card title={tr("Leave", "ছুটি")} actions={<Button size="sm" icon="plus" onClick={() => setAsking(true)}>{tr("Request leave", "ছুটির আবেদন")}</Button>}>
          <div className="grid gap-2 sm:grid-cols-3">
            {leaveBalance(db, member.id, t.slice(0, 4)).map(b => <div key={b.type.id} className="rounded-xl bg-neutral-50 p-3"><div className="text-[12px] text-neutral-500">{bn ? b.type.nameBn : b.type.name}</div><b className="text-[16px]">{b.type.paid ? tr(`${b.left} left`, `${num(b.left)} বাকি`) : tr(`${b.used} used`, `${num(b.used)} নেওয়া`)}</b></div>)}
          </div>
          <ul className="mt-3 divide-y divide-neutral-100">
            {db.hr.leaves.filter(l => l.memberId === member.id).slice(0, 6).map(l => <li key={l.id} className="flex items-center justify-between gap-2 py-2 text-[13px]"><span>{l.from === l.to ? l.from : `${l.from} → ${l.to}`} · {l.reason}{l.decisionNote ? ` · ${l.decisionNote}` : ""}</span><LeaveStatus s={l.status} /></li>)}
          </ul>
        </Card>
      )}
      {can("hr.payroll") && (
        <Card title={tr("Payslips", "পে-স্লিপ")}>
          {slips.length ? (
            <ul className="divide-y divide-neutral-100">
              {slips.map(({ run: r, line }) => <li key={r.id}><button onClick={() => setSlip(line)} className="flex w-full items-center justify-between py-2.5 text-left text-[13.5px] hover:bg-neutral-50"><span>{r.month} · {r.number}</span><b className="tabular-nums">{money(line.net)}</b></button></li>)}
            </ul>
          ) : <p className="text-[13px] text-neutral-500">{tr("No payslips yet.", "এখনো কোনো পে-স্লিপ নেই।")}</p>}
          {advances.length > 0 && <p className="mt-3 text-[13px] text-neutral-600">{tr(`Advance still owed: ${money(advances.reduce((s, a) => s + advanceLeft(a), 0))}`, `অগ্রিম বাকি: ${money(advances.reduce((s, a) => s + advanceLeft(a), 0))}`)}</p>}
        </Card>
      )}
      {asking && <LeaveRequestDialog memberId={member.id} onClose={() => setAsking(false)} />}
      {slip && <Sheet open onClose={() => setSlip(null)} title={tr("Payslip", "পে-স্লিপ")}><PayslipBody line={slip} /></Sheet>}
    </Page>
  );
}

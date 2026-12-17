// Monthly sales targets and commission: everybody's progress, the rule of each person, and one's own card in My work.
import { useState } from "react";
import type { TargetRow } from "@devengine/contracts/targets";
import { commissionOf } from "@devengine/core/targets";
import { mockNow } from "../../data/mock/store";
import { said, saveTarget, useMyTarget, useTargets } from "../../data/shop/useBooks";
import { useShopTenant } from "../../data/shop/store";
import { UpgradeCard } from "../../entitlements/ui";
import { useEntitlement } from "../../entitlements";
import { useLocale } from "../../i18n";
import { toAsciiDigits } from "../../i18n/format";
import { exportTables } from "../../workspace/export";
import Avatar from "../../ui/Avatar";
import Button from "../../ui/Button";
import DataView, { type Column } from "../../ui/DataView";
import { Meter, StatCard } from "../../ui/Display";
import { Select, TextInput } from "../../ui/Form";
import Sheet from "../../ui/Sheet";
import { EmptyState } from "../../ui/States";
import { useToast } from "../../ui/Toast";
import { useActor, useRoleCan } from "../access";
import { Card, ExportMenu, KV, useWritable } from "../kit";
import { TakaInput } from "../inventory/shared";
import { dhakaToday } from "../money/shared";

const thisMonth = () => dhakaToday(mockNow()).slice(0, 7);
function Progress({ row }: { row: TargetRow }) {
  const { tr, num, money } = useLocale();
  if (!row.rule?.target) return <span className="text-[12.5px] text-neutral-500">{tr("No target", "লক্ষ্য নেই")}</span>;
  return <div className="min-w-[130px] space-y-1"><div className="flex justify-between gap-2 text-[12px] text-neutral-600"><span>{num(row.pct ?? 0)}%</span><span className="tabular-nums">{money(row.rule.target, { decimals: 0 })}</span></div><Meter used={Math.max(0, row.sales)} max={row.rule.target} state="ok" /></div>;
}
function useRuleText() {
  const { tr, num } = useLocale();
  return (r: TargetRow["rule"]) => (!r?.rate ? tr("No commission", "কমিশন নেই") : `${num(r.rate, Number.isInteger(r.rate) ? 0 : 2)}% ${r.base === "profit" ? tr("of profit", "লাভের উপর") : tr("of sales", "বিক্রির উপর")}${r.aboveOnly ? `, ${tr("above the target", "লক্ষ্যের উপরের অংশে")}` : ""}`);
}

export function TargetsTab() {
  const { can } = useEntitlement();
  return can("staff.targets") ? <Targets /> : <UpgradeCard feature="staff.targets" />;
}
function Targets() {
  const { tr, money, num } = useLocale();
  const allows = useRoleCan(), { member } = useActor(), change = useWritable() && (allows("staff.manage") || allows("hr.payroll.manage"));
  const [month, setMonth] = useState(thisMonth), [open, setOpen] = useState<TargetRow | null>(null), rule = useRuleText();
  const { data, loading, error, reload } = useTargets(month), rows = data?.rows ?? [];
  const editable = (r: TargetRow) => change && !data?.locked && !r.left && (r.memberId !== member.id || !!member.owner);
  const name = (r: TargetRow) => <span className="flex items-center gap-3"><Avatar src={r.avatar ?? undefined} name={r.name} size={32} /><span><b className="block text-[13.5px]">{r.name}</b>{r.left && <span className="text-[12px] text-neutral-500">{tr("no longer here", "এখন নেই")}</span>}</span></span>;
  const set = rows.filter(r => r.rule?.target), target = set.reduce((n, r) => n + r.rule!.target, 0), paid = rows.some(r => r.commission !== null);
  const columns: Column<TargetRow>[] = [
    { key: "n", header: tr("Name", "নাম"), render: name },
    { key: "s", header: tr("Sold, less returns", "বিক্রি, ফেরত বাদে"), align: "right", render: r => <span><b className="tabular-nums">{money(r.sales)}</b><span className="block text-[12px] text-neutral-500">{tr("{n} invoices", "{n}টি ইনভয়েস", { n: num(r.invoices) })}</span></span> },
    { key: "p", header: tr("Target", "লক্ষ্য"), render: r => <Progress row={r} /> },
    { key: "r", header: tr("Commission rule", "কমিশনের নিয়ম"), hideMd: true, render: r => <span className="text-[12.5px] text-neutral-600">{rule(r.rule)}</span> },
    ...(paid ? [{ key: "c", header: tr("Commission", "কমিশন"), align: "right" as const, render: (r: TargetRow) => (r.commission === null ? "—" : money(r.commission)) }] : []),
  ];
  const onExport = (f: "csv" | "pdf" | "xlsx") => exportTables(f, `targets-${month}`, [{
    title: "Targets and commission", subtitle: month, columns: [{ header: "Name" }, { header: "Invoices", align: "right" }, { header: "Returns", align: "right", money: true }, { header: "Net sales", align: "right", money: true }, { header: "Target", align: "right", money: true }, { header: "%", align: "right" }, { header: "Commission", align: "right", money: true }],
    rows: rows.map(r => [r.name, r.invoices, r.returned, r.sales, r.rule?.target ?? 0, r.pct ?? "", r.commission ?? 0]),
  }], { kicker: "Staff", now: mockNow() });
  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-2">
        <input type="month" aria-label={tr("Month", "মাস")} value={month} onChange={e => /^20\d{2}-\d{2}$/.test(e.target.value) && setMonth(e.target.value)} className="h-11 rounded-xl border border-neutral-200 bg-white px-3 text-[14px] focus:border-black focus:outline-none" />
        <ExportMenu onExport={onExport} disabled={!rows.length} />
      </div>
      {data && <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label={tr("Sold, less returns", "বিক্রি, ফেরত বাদে")} value={money(rows.reduce((n, r) => n + r.sales, 0), { decimals: 0 })} icon="sales" />
        <StatCard label={tr("Targets together", "সব লক্ষ্য মিলিয়ে")} value={money(target, { decimals: 0 })} icon="trendUp" />
        <StatCard label={tr("Reached it", "লক্ষ্য পূরণ")} value={`${num(set.filter(r => (r.pct ?? 0) >= 100).length)} / ${num(set.length)}`} icon="checkCircle" />
        {paid && <StatCard label={tr("Commission", "কমিশন")} value={money(rows.reduce((n, r) => n + (r.commission ?? 0), 0), { decimals: 0 })} icon="banknote" />}
      </div>}
      <p className="text-[12.5px] text-neutral-500">{tr("Counted live, without VAT, at all branches, for the person who made the sale. A return counts in the month it came back.", "সরাসরি হিসাব: ভ্যাট ছাড়া, সব শাখা মিলিয়ে, যিনি বিক্রি করেছেন তাঁর নামে। ফেরত যে মাসে আসে সেই মাসে ধরা হয়।")}{data?.locked && <b className="text-neutral-700"> {tr("The payroll of this month is final, so its targets can't change.", "এই মাসের বেতন চূড়ান্ত, তাই লক্ষ্য আর বদলাবে না।")}</b>}</p>
      <DataView rows={data ? rows : undefined} loading={loading} error={data ? null : error || null} onRetry={reload} rowKey={r => r.memberId} columns={columns} onRowClick={r => { if (editable(r)) setOpen(r); }}
        empty={<EmptyState icon="employees" title={tr("No one to show", "দেখানোর মতো কেউ নেই")} />}
        renderCard={r => <div className="space-y-2.5"><div className="flex items-center justify-between gap-2">{name(r)}<b className="tabular-nums">{money(r.sales)}</b></div><Progress row={r} /><div className="flex justify-between gap-2 text-[12.5px] text-neutral-600"><span>{rule(r.rule)}</span>{r.commission !== null && <b className="tabular-nums text-black">{money(r.commission)}</b>}</div></div>} />
      {open && <RuleForm key={open.memberId} row={open} month={month} onClose={() => setOpen(null)} />}
    </>
  );
}

function RuleForm({ row, month, onClose }: { row: TargetRow; month: string; onClose: () => void }) {
  const { tr, money } = useLocale();
  const t = useShopTenant(), toast = useToast(), r = row.rule;
  const [target, setTarget] = useState(r?.target ?? 0), [rate, setRate] = useState(r?.rate ? String(r.rate) : ""), [base, setBase] = useState<"sales" | "profit">(r?.base ?? "sales"), [aboveOnly, setAbove] = useState(r?.aboveOnly ?? false), [inPayroll, setPay] = useState(r?.inPayroll ?? true);
  const [busy, setBusy] = useState(false), [error, setError] = useState("");
  const pct = Math.round(Number(rate || 0) * 100) / 100, bad = !(pct >= 0 && pct <= 100);
  const now = base === "profit" && row.profit === null ? null : commissionOf({ target, base, rate: bad ? 0 : pct, aboveOnly }, { sales: row.sales, profit: row.profit ?? 0 });
  const save = async () => {
    if (busy) return;
    setBusy(true); setError("");
    try { await saveTarget(t, { memberId: row.memberId, month, target, base, rate: pct, aboveOnly, inPayroll }); toast(tr("Target saved", "লক্ষ্য সংরক্ষণ হয়েছে")); onClose(); } catch (e) { setError(said(e)); } finally { setBusy(false); }
  };
  const check = (label: string, on: boolean, set: (v: boolean) => void) => <label className="flex min-h-11 cursor-pointer items-center gap-2.5 rounded-xl border border-neutral-200 px-3 py-2 text-[13.5px]"><input type="checkbox" checked={on} onChange={e => set(e.target.checked)} className="h-4 w-4 accent-black" />{label}</label>;
  return (
    <Sheet open onClose={onClose} title={row.name} width={440} footer={<div className="flex w-full justify-end gap-2"><Button variant="ghost" onClick={onClose}>{tr("Cancel", "বাতিল")}</Button><Button loading={busy} disabled={bad} onClick={() => void save()}>{tr("Save", "সংরক্ষণ")}</Button></div>}>
      <div className="space-y-4">
        <p className="text-[13px] text-neutral-600">{tr("From {m} on, until you change it. Earlier months stay as they were.", "{m} থেকে, পরে না বদলানো পর্যন্ত। আগের মাস আগের মতোই থাকবে।", { m: month })}</p>
        <div className="space-y-1.5"><span className="block text-[12.5px] font-semibold text-neutral-800">{tr("Sales target for a month", "মাসের বিক্রির লক্ষ্য")}</span><TakaInput paisa={target} onChange={setTarget} label={tr("Sales target for a month", "মাসের বিক্রির লক্ষ্য")} /></div>
        <div className="grid grid-cols-[110px_1fr] gap-3">
          <TextInput label={tr("Commission %", "কমিশন %")} inputMode="decimal" value={rate} placeholder="0" onChange={e => setRate(toAsciiDigits(e.target.value).replace(/[^0-9.]/g, ""))} />
          <Select label={tr("Of what", "কিসের উপর")} value={base} onChange={v => setBase(v as "sales" | "profit")} options={[{ value: "sales", label: tr("Net sales", "নিট বিক্রি") }, { value: "profit", label: tr("Profit on them", "বিক্রির লাভ") }]} />
        </div>
        {check(tr("Only for what is above the target", "শুধু লক্ষ্যের উপরের অংশে"), aboveOnly, setAbove)}
        {check(tr("Add it to the salary by itself", "বেতনে নিজে থেকেই যোগ হবে"), inPayroll, setPay)}
        <div className="space-y-1.5 rounded-xl bg-neutral-50 p-3 text-[13px]"><KV k={tr("Sold in {m}", "{m}-এ বিক্রি", { m: month })} v={money(row.sales)} /><KV k={tr("Commission with this rule", "এই নিয়মে কমিশন")} v={now === null ? "—" : money(now)} /></div>
        <p className="text-[12px] text-neutral-500">{tr("A month's commission is paid with the first payroll made after that month is over.", "মাস শেষ হওয়ার পর যে প্রথম বেতন হবে, তাতে ওই মাসের কমিশন যোগ হবে।")}</p>
        {error && <p role="alert" className="text-[13px] text-red-600">{error}</p>}
      </div>
    </Sheet>
  );
}

/** "My work": one's own month. Nothing when there is no target or rule for this person. */
export function MyTargetCard() {
  const { tr, money, num } = useLocale(), { can } = useEntitlement(), rule = useRuleText();
  const { data } = useMyTarget(can("staff.targets")), r = data?.row;
  if (!r?.rule) return null;
  const left = r.rule.target - r.sales;
  return (
    <Card title={tr("My sales this month", "এই মাসে আমার বিক্রি")}>
      <div className="space-y-3">
        <div className="flex items-end justify-between gap-2"><b className="text-[22px] tabular-nums">{money(r.sales)}</b>{r.rule.target > 0 && <span className="text-[13px] text-neutral-600">{tr("{p}% of {m}", "{m}-এর {p}%", { p: num(r.pct ?? 0), m: money(r.rule.target, { decimals: 0 }) })}</span>}</div>
        {r.rule.target > 0 && <><Meter used={Math.max(0, r.sales)} max={r.rule.target} state="ok" /><p className="text-[13px] text-neutral-600">{left > 0 ? tr("{m} to go", "আর {m} বাকি", { m: money(left) }) : tr("Target reached", "লক্ষ্য পূরণ হয়েছে")}</p></>}
        {r.rule.rate > 0 && <div className="border-t border-neutral-100 pt-3 text-[13px]"><KV k={tr("Commission so far ({r})", "এ পর্যন্ত কমিশন ({r})", { r: rule(r.rule) })} v={money(r.commission ?? 0)} /></div>}
      </div>
    </Card>
  );
}

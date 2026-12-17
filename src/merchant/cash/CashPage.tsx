// Cash (docs/phase-D §3.2): one panel per register (open / cash in-out / close) and the session history.
import { useState } from "react";
import { useEntitlement } from "../../entitlements";
import { UpgradeCard } from "../../entitlements/ui";
import { mockNow } from "../../data/mock/store";
import { shopConnected } from "../../data/shop/connected";
import { currentSession } from "../../data/shop/money";
import { figuresOf, useSession } from "../../data/shop/useSales";
import { useShop, useShopTenant } from "../../data/shop/store";
import type { RegisterSession } from "../../data/shop/types";
import { useLocale } from "../../i18n";
import Button from "../../ui/Button";
import DataView, { type Column } from "../../ui/DataView";
import { StatCard, StatusBadge } from "../../ui/Display";
import { EmptyState } from "../../ui/States";
import { Card, KV, Page, useMerchantNav, useWritable } from "../kit";
import { useNames } from "../money/shared";
import { useCan } from "../access";
import { CashMoveDialog, CloseSessionDialog, OpenSessionDialog } from "./SessionDialogs";
import ZReport, { printZ } from "./ZReport";

export default function CashModule({ sub }: { sub: string[] }) {
  const { can } = useEntitlement();
  const { go } = useMerchantNav();
  if (!can("pos.register_sessions")) return <Page title="Cash"><UpgradeCard feature="pos.register_sessions" onUpgrade={() => go("billing")} /></Page>;
  if (sub[0] === "sessions" && sub[1]) return <ZReport id={sub[1]} />;
  return <CashPage />;
}

function CashPage() {
  const { tr, money, num, date } = useLocale();
  const canDo = useCan();
  const seeExpected = canDo("cash.view_expected"), seesExpenses = canDo("expenses.view");
  const t = useShopTenant();
  const { go, branchId } = useMerchantNav();
  const names = useNames();
  const db = useShop(d => d);
  const registers = t.registers.filter(r => branchId === "all" || r.branchId === branchId);
  const [range, setRange] = useState(30);
  const since = mockNow().getTime() - range * 86400000;
  const history = db.sessions.filter(s => (branchId === "all" || s.branchId === branchId) && new Date(s.openedAt).getTime() >= since).sort((a, b) => b.openedAt.localeCompare(a.openedAt));
  const closed = history.filter(s => s.status === "closed");
  const short = closed.filter(s => (s.variance ?? 0) < 0).reduce((x, s) => x + (s.variance ?? 0), 0);
  const open = db.sessions.filter(s => s.status === "open" && (branchId === "all" || s.branchId === branchId));

  const columns: Column<RegisterSession>[] = [
    { key: "n", header: tr("Session", "সেশন"), render: s => <span className="font-semibold text-black">{s.number}</span> },
    { key: "r", header: tr("Register", "রেজিস্টার"), render: s => <span>{names.register(s.registerId)} <span className="text-neutral-500">· {names.branch(s.branchId)}</span></span> },
    { key: "o", header: tr("Opened", "খোলা"), hideMd: true, render: s => <span className="text-neutral-600">{date(s.openedAt, true)}</span> },
    { key: "c", header: tr("Closed", "বন্ধ"), hideMd: true, render: s => (s.closedAt ? <span className="text-neutral-600">{date(s.closedAt, true)}</span> : <StatusBadge tone="success">{tr("Open", "খোলা")}</StatusBadge>) },
    ...(!seeExpected ? [] : [{ key: "e", header: tr("Expected", "প্রত্যাশিত"), align: "right", render: s => { const x = s.status === "closed" ? s.expected : figuresOf(db, s)?.expected; return <span className="tabular-nums">{x == null ? "—" : money(x)}</span>; } }] as Column<RegisterSession>[]),
    { key: "v", header: tr("Variance", "পার্থক্য"), align: "right", render: s => (s.variance == null ? <span className="text-neutral-400">—</span> : <span className={`font-semibold tabular-nums ${s.variance < 0 ? "text-red-600" : s.variance > 0 ? "text-amber-700" : "text-cyan-700"}`}>{s.variance === 0 ? tr("Exact", "সঠিক") : money(s.variance)}</span>) },
  ];

  return (
    <Page title={tr("Cash drawer", "ক্যাশ ড্রয়ার")} subtitle={tr("Open each register with a counted float and close it with a count", "গুনে রেজিস্টার খুলুন, গুনে বন্ধ করুন")}
      actions={shopConnected && !seesExpenses ? undefined : <Button variant="secondary" icon="expenses" onClick={() => go("expenses")}>{tr("Expenses", "খরচ")}</Button>}>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label={tr("Open registers", "খোলা রেজিস্টার")} value={`${num(open.length)} / ${num(registers.length)}`} icon="pos" />
        {seeExpected && <StatCard label={tr("Cash expected now", "এখন প্রত্যাশিত নগদ")} value={money(open.reduce((x, s) => x + (figuresOf(db, s)?.expected ?? 0), 0))} icon="banknote" />}
        {(seeExpected || !shopConnected) && <StatCard label={tr(`Short in ${range} days`, `${num(range)} দিনে কম`)} value={money(Math.abs(short))} icon="alertCircle" trend={short ? "down" : undefined} sub={tr(`${closed.filter(s => (s.variance ?? 0) < 0).length} sessions`, `${num(closed.filter(s => (s.variance ?? 0) < 0).length)} সেশন`)} />}
        <StatCard label={tr("Sessions", "সেশন")} value={num(history.length)} icon="clock" sub={tr(`last ${range} days`, `শেষ ${num(range)} দিন`)} />
      </div>
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {registers.map(r => <RegisterPanel key={r.id} registerId={r.id} branchId={r.branchId} />)}
        {!registers.length && <EmptyState icon="pos" title={tr("No registers in this branch", "এই শাখায় কোনো রেজিস্টার নেই")} />}
      </div>
      <div className="flex items-center justify-between">
        <h2 className="text-[15px] font-bold">{tr("Session history", "সেশনের ইতিহাস")}</h2>
        <select aria-label={tr("Period", "সময়কাল")} value={range} onChange={e => setRange(Number(e.target.value))} className="h-9 rounded-xl border border-neutral-200 bg-white px-2.5 text-[13px]">
          {[7, 30, 90].map(n => <option key={n} value={n}>{tr(`Last ${n} days`, `শেষ ${n} দিন`)}</option>)}
        </select>
      </div>
      <DataView rows={history} columns={columns} rowKey={s => s.id} onRowClick={s => go(`cash/sessions/${s.id}`)}
        empty={<EmptyState icon="clock" title={tr("No sessions yet", "এখনো কোনো সেশন নেই")} />}
        renderCard={s => (
          <div className="flex items-center justify-between gap-3">
            <span className="min-w-0"><span className="block text-[14px] font-semibold">{s.number} · {names.register(s.registerId)}</span><span className="block text-[12px] text-neutral-500">{date(s.openedAt, true)}{s.note ? ` · ${s.note}` : ""}</span></span>
            {s.status === "open" ? <StatusBadge tone="success">{tr("Open", "খোলা")}</StatusBadge> : s.variance == null ? <StatusBadge tone="neutral">{tr("Closed", "বন্ধ")}</StatusBadge> : <span className={`text-[14px] font-bold tabular-nums ${s.variance < 0 ? "text-red-600" : ""}`}>{money(s.variance)}</span>}
          </div>
        )} />
    </Page>
  );
}

function RegisterPanel({ registerId, branchId }: { registerId: string; branchId: string }) {
  const { tr, money, date } = useLocale();
  const writable = useWritable();
  const { go } = useMerchantNav();
  const names = useNames();
  const db = useShop(d => d);
  const s = currentSession(db, registerId);
  useSession(s?.id); // its figures follow every sale
  const [dlg, setDlg] = useState<null | "open" | "in" | "out" | "close">(null);
  const sum = s ? figuresOf(db, s) : null;
  const seeExpected = useCan()("cash.view_expected");
  return (
    <Card title={names.register(registerId)} subtitle={names.branch(branchId)} actions={<StatusBadge tone={s ? "success" : "neutral"}>{s ? tr("Open", "খোলা") : tr("Closed", "বন্ধ")}</StatusBadge>}>
      {s ? (
        <div className="space-y-3">
          <div className="text-[12px] text-neutral-500">{s.number} · {tr("since", "থেকে")} {date(s.openedAt, true)} · {names.staff(s.openedBy)}</div>
          <div className="space-y-0.5 text-[13px]">
            <KV k={tr("Float", "ফ্লোট")} v={money(s.float)} />
            {sum && <>
            <KV k={tr("Cash sales", "নগদ বিক্রি")} v={money(sum.cashSales)} />
            {sum.collections !== 0 && <KV k={tr("Dues collected", "বাকি আদায়")} v={money(sum.collections)} />}
            {(sum.cashRefunds + sum.voidRefunds) > 0 && <KV k={tr("Refunds", "ফেরত")} v={`−${money(sum.cashRefunds + sum.voidRefunds)}`} />}
            {(sum.cashIn - sum.cashOut) !== 0 && <KV k={tr("Cash in / out", "জমা / উত্তোলন")} v={money(sum.cashIn - sum.cashOut)} />}
            {(sum.expenses + sum.supplierPayments) > 0 && <KV k={tr("Paid out", "পরিশোধ")} v={`−${money(sum.expenses + sum.supplierPayments)}`} />}
            </>}
          </div>
          {seeExpected && sum && <div className="flex items-center justify-between rounded-xl bg-neutral-50 px-3 py-2"><span className="text-[13px] font-semibold">{tr("Expected in drawer", "ড্রয়ারে থাকার কথা")}</span><span className="text-[18px] font-bold tabular-nums">{money(sum.expected)}</span></div>}
          <div className="grid grid-cols-2 gap-2">
            <Button variant="secondary" size="sm" icon="plus" disabled={!writable} onClick={() => setDlg("in")}>{tr("Cash in", "জমা")}</Button>
            <Button variant="secondary" size="sm" icon="minus" disabled={!writable} onClick={() => setDlg("out")}>{tr("Cash out", "উত্তোলন")}</Button>
            <Button variant="ghost" size="sm" icon="eye" onClick={() => go(`cash/sessions/${s.id}`)}>{tr("X-report", "এক্স-রিপোর্ট")}</Button>
            <Button size="sm" icon="lock" disabled={!writable} onClick={() => setDlg("close")}>{tr("Close", "বন্ধ")}</Button>
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          <p className="text-[13px] text-neutral-600">{tr("Count the float to start selling on this register.", "এই রেজিস্টারে বিক্রি শুরু করতে ফ্লোট গুনুন।")}</p>
          <Button block icon="banknote" disabled={!writable} onClick={() => setDlg("open")}>{tr("Open register", "রেজিস্টার খুলুন")}</Button>
        </div>
      )}
      {dlg === "open" && <OpenSessionDialog registerId={registerId} branchId={branchId} onClose={() => setDlg(null)} />}
      {s && (dlg === "in" || dlg === "out") && <CashMoveDialog session={s} kind={dlg === "in" ? "cash_in" : "cash_out"} onClose={() => setDlg(null)} />}
      {s && dlg === "close" && <CloseSessionDialog session={s} onClose={() => setDlg(null)} onClosed={closedS => { printZ({ ...db, sessions: db.sessions.map(x => (x.id === closedS.id ? closedS : x)) }, closedS, names); go(`cash/sessions/${closedS.id}`); }} />}
    </Card>
  );
}

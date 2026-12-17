// /workspace/billing/:tab: invoices, payments, coupons, dunning and revenue (doc §5.5–5.6).
import { useEffect, useState } from "react";
import type { Coupon, PlatformInvoice } from "../../data/types";
import { useLocale } from "../../i18n";
import { formatMoneyShort } from "../../i18n/format";
import Button from "../../ui/Button";
import DataView from "../../ui/DataView";
import { PageHeader, StatCard, StatusBadge } from "../../ui/Display";
import { MoneyInput, Select, TextInput, Toggle } from "../../ui/Form";
import Sheet from "../../ui/Sheet";
import { EmptyState } from "../../ui/States";
import { useToast } from "../../ui/Toast";
import { couponDiscount, couponProblem, tenantMrr } from "../logic";
import { BarList, Card, ExportMenu, FilterSelect, KV, LineChart, NoPermission, SearchBox, Tabs, useCan, useWs } from "../kit";
import { downloadInvoicePdf, exportTables, type ExportFormat } from "../export";
import { AGING, METHOD, PERIODS, REPORTS, cashIn, cashBack, agingReport, buildReport, invoiceDoc, invoiceRegister, mrrByPlanReport, paymentsReport, periodRange, revenueReport, vatReport, type PeriodKey, type ReportId } from "../reports";
import { W, connected, errorText, useWsDb, wsNow } from "../wsData";
import { Claims, INV_TONE, InvoiceActDialog, KIND, PaymentDialog, SenderNames, type InvoiceAct } from "./billingParts";
import { ShopPicture } from "./shopParts";
import { say } from "../../brand";

const TABS = [["invoices", "Invoices"], ["payments", "Payments"], ["coupons", "Coupons"], ["dunning", "Dunning"], ["revenue", "Revenue"], ["reports", "Reports"], ["claims", "To check"], ["senders", "SMS names"]] as const;
type Tab = (typeof TABS)[number][0];
/** API mode only: work that shops send to DevEngine */
const DESK: Tab[] = ["claims", "senders"];
const tabs = TABS.filter(([k]) => connected || !DESK.includes(k));

export default function Billing() {
  const { route, go } = useWs();
  const tab = (tabs.some(([k]) => k === route.id) ? route.id : "invoices") as Tab;
  const open = useWsDb(d => d.platform.invoices.filter(i => i.status === "open").length);
  const claims = useWsDb(d => d.platform.desk?.claims.filter(c => c.status === "open").length ?? 0);
  const names = useWsDb(d => d.platform.desk?.senders.filter(s => s.status === "requested").length ?? 0);
  const cut = useWsDb(d => !!d.platform.desk?.truncated);
  const count: Partial<Record<Tab, number>> = { invoices: open, claims, senders: names };
  return (
    <div className="space-y-4">
      <PageHeader eyebrow="Sell" title="Billing" subtitle={say("DevEngine's own subscription billing to shops.")} />
      <Tabs value={tab} onChange={v => go(`/billing/${v}`)} tabs={tabs.map(([value, label]) => ({ value, label, count: count[value] || undefined }))} />
      {cut && <p className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-[13px] text-amber-900">Only the newest 5,000 invoices and payments are shown and counted here.</p>}
      {tab === "invoices" && <Invoices />}
      {tab === "payments" && <Payments />}
      {tab === "coupons" && <Coupons />}
      {tab === "dunning" && <Dunning />}
      {tab === "revenue" && <Revenue />}
      {tab === "reports" && <Reports />}
      {tab === "claims" && <Claims />}
      {tab === "senders" && <SenderNames />}
    </div>
  );
}

function Invoices() {
  const db = useWsDb(d => d);
  const { money, date } = useLocale();
  const can = useCan();
  const { go } = useWs();
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("all");
  const [sel, setSel] = useState<PlatformInvoice | null>(null);
  const [act, setAct] = useState<InvoiceAct | null>(null);
  const [pay, setPay] = useState(false);
  const shop = (id: string) => db.tenants.find(t => t.id === id);
  const rows = db.platform.invoices.filter(i => (status === "all" || i.status === status) && `${i.number} ${shop(i.tenantId)?.name}`.toLowerCase().includes(q.toLowerCase())).sort((a, b) => (b.issuedAt ?? b.periodStart).localeCompare(a.issuedAt ?? a.periodStart) || b.number.localeCompare(a.number));
  const current = sel ? db.platform.invoices.find(i => i.id === sel.id) ?? sel : null;
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        <SearchBox value={q} onChange={setQ} placeholder="Invoice number or shop" />
        <FilterSelect label="Status" value={status} onChange={setStatus} options={[{ value: "all", label: "All" }, ...(["open", "paid", "void", "refunded", "uncollectible"] as const).map(s => ({ value: s, label: s }))]} />
        <ExportMenu onExport={f => { const all = periodRange("all", wsNow()); const t = invoiceRegister(db, { ...all, label: `${status === "all" ? "All statuses" : `Status: ${status}`}${q ? ` · matching "${q}"` : ""}` }, rows); return exportTables(f, `devengine-invoices-${wsNow().toISOString().slice(0, 10)}`, [t], { kicker: "Billing", now: wsNow() }); }} />
      </div>
      <DataView
        rows={rows}
        rowKey={i => i.id}
        onRowClick={setSel}
        empty={<EmptyState icon="receipt" title="No invoices" />}
        columns={[
          { key: "n", header: "Invoice", render: i => <span className="font-semibold">{i.number}</span> },
          { key: "s", header: "Shop", render: i => <span className="flex min-w-0 items-center gap-2.5"><ShopPicture t={shop(i.tenantId)} /><span className="truncate">{shop(i.tenantId)?.name ?? i.tenantId}</span></span> },
          { key: "p", header: "Period", hideMd: true, render: i => date(i.periodStart) },
          { key: "t", header: "Total", align: "right", render: i => money(i.total) },
          { key: "d", header: "Due", hideMd: true, render: i => <span className={i.status === "open" && new Date(i.dueAt) < wsNow() ? "font-semibold text-red-600" : ""}>{date(i.dueAt)}</span> },
          { key: "st", header: "Status", render: i => <StatusBadge tone={INV_TONE[i.status]}>{i.status}</StatusBadge> },
        ]}
        renderCard={i => <div className="flex items-center gap-3"><ShopPicture t={shop(i.tenantId)} size={34} /><div className="min-w-0 flex-1"><div className="font-semibold">{i.number}</div><div className="truncate text-[12.5px] text-neutral-500">{shop(i.tenantId)?.name} · {money(i.total)}</div></div><StatusBadge tone={INV_TONE[i.status]}>{i.status}</StatusBadge></div>}
      />
      <Sheet open={!!current} onClose={() => setSel(null)} title={current?.number ?? ""} footer={current && (can("billing.manage") ? (
        <div className="flex flex-wrap gap-2">
          {current.status === "open" && <Button variant="brand" onClick={() => setPay(true)}>Mark paid</Button>}
          {current.status === "open" && <Button variant="secondary" onClick={() => setAct("void")}>Void</Button>}
          {current.status === "open" && <Button variant="ghost" onClick={() => setAct("uncollectible")}>Write off</Button>}
          {current.status === "paid" && <Button variant="secondary" onClick={() => setAct("refunded")}>Refund</Button>}
          <Button variant="secondary" icon="arrowDown" onClick={() => downloadInvoicePdf(invoiceDoc(db, current), wsNow())}>PDF</Button>
          <Button variant="ghost" onClick={() => go(`/shops/${current.tenantId}/billing`)}>Open shop</Button>
        </div>
      ) : <div className="space-y-2"><Button variant="secondary" icon="arrowDown" onClick={() => downloadInvoicePdf(invoiceDoc(db, current), wsNow())}>Download PDF</Button><NoPermission what="change invoices" /></div>)}>
        {current && (
          <div className="space-y-4">
            <div className="flex items-center justify-between"><StatusBadge tone={INV_TONE[current.status]}>{current.status}</StatusBadge><span className="text-[12.5px] text-neutral-500">{shop(current.tenantId)?.name}</span></div>
            <div className="rounded-2xl border border-neutral-200 p-4">
              {current.lines.map((l, i) => <KV key={i} k={l.label} v={money(l.amount)} />)}
              <div className="mt-2 border-t border-neutral-100 pt-2">
                <KV k="Subtotal" v={money(current.subtotal)} />
                {current.discount > 0 && <KV k={`Discount${current.couponCode ? ` (${current.couponCode})` : ""}`} v={`− ${money(current.discount)}`} />}
                <KV k={`VAT ${current.vatPct ?? db.platform.settings.tax.vatPct}%`} v={money(current.vat)} />
                <KV k="Total" v={<b className="text-[15px]">{money(current.total)}</b>} />
              </div>
            </div>
            {current.kind && <KV k="For" v={KIND[current.kind]} />}
            {current.issuedAt && <KV k="Issued" v={date(current.issuedAt)} />}
            <KV k="Period" v={`${date(current.periodStart)} – ${date(current.periodEnd)}`} />
            <KV k="Due" v={date(current.dueAt)} />
            {current.paidAt && <KV k="Paid" v={date(current.paidAt, true)} />}
            {current.closedReason && <KV k="Closed" v={`${current.closedAt ? `${date(current.closedAt)} · ` : ""}${current.closedReason === "replaced" ? "replaced by a newer invoice" : current.closedReason}`} />}
            <KV k="Platform BIN" v={(current.issuer?.bin ?? db.platform.settings.tax.bin) || "not set"} />
            {connected && <div className="space-y-1 border-t border-neutral-100 pt-3 text-[13px]">
              <b>Payments</b>
              {db.platform.payments.filter(p => p.invoiceId === current.id).map(p => <div key={p.id} className="flex justify-between gap-3"><span className="min-w-0 text-neutral-600">{METHOD[p.method]} · <code>{p.ref}</code> · {date(p.at)}{p.by && ` · ${p.by}`}</span><span className="shrink-0 whitespace-nowrap tabular-nums">{money(p.amount)}</span></div>)}
              {!db.platform.payments.some(p => p.invoiceId === current.id) && <div className="text-neutral-500">None</div>}
            </div>}
          </div>
        )}
      </Sheet>
      <InvoiceActDialog invoice={current} act={act} onClose={() => setAct(null)} />
      {pay && current && shop(current.tenantId) && <PaymentDialog tenant={shop(current.tenantId)!} invoice={current} onClose={() => setPay(false)} />}
    </div>
  );
}

function Payments() {
  const db = useWsDb(d => d);
  const { money, date } = useLocale();
  const [status, setStatus] = useState("all");
  const rows = db.platform.payments.filter(p => status === "all" || p.status === status).sort((a, b) => b.at.localeCompare(a.at));
  const of = (id: string) => db.tenants.find(t => t.id === id), shop = (id: string) => of(id)?.name ?? id;
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <FilterSelect label="Status" value={status} onChange={setStatus} options={[{ value: "all", label: "All payments" }, { value: "succeeded", label: "Succeeded" }, ...(connected ? [] : [{ value: "failed", label: "Failed" }]), { value: "refunded", label: "Refunded" }]} />
        <ExportMenu onExport={f => exportTables(f, `devengine-payments-${wsNow().toISOString().slice(0, 10)}`, [paymentsReport(db, { ...periodRange("all", wsNow()), label: status === "all" ? "All payments" : `Status: ${status}` }, rows)], { kicker: "Billing", now: wsNow() })} />
      </div>
      <DataView
        rows={rows}
        rowKey={p => p.id}
        columns={[
          { key: "at", header: "Date", render: p => date(p.at, true) },
          { key: "s", header: "Shop", render: p => <span className="flex min-w-0 items-center gap-2.5"><ShopPicture t={of(p.tenantId)} /><span className="truncate">{shop(p.tenantId)}</span></span> },
          { key: "m", header: "Method", render: p => METHOD[p.method] },
          { key: "r", header: "Reference", hideMd: true, render: p => <code className="text-[12px]">{p.ref}</code> },
          { key: "a", header: "Amount", align: "right", render: p => money(p.amount) },
          { key: "st", header: "Status", render: p => <StatusBadge tone={p.status === "succeeded" ? "success" : p.status === "failed" ? "danger" : "neutral"}>{p.status}</StatusBadge> },
        ]}
        renderCard={p => <div className="flex items-center gap-3"><ShopPicture t={of(p.tenantId)} size={34} /><div className="min-w-0 flex-1"><div className="truncate font-semibold">{shop(p.tenantId)}</div><div className="text-[12.5px] text-neutral-500">{METHOD[p.method]} · {date(p.at)}</div></div><div className="text-right"><div className="font-semibold">{money(p.amount)}</div><StatusBadge tone={p.status === "succeeded" ? "success" : p.status === "failed" ? "danger" : "neutral"}>{p.status}</StatusBadge></div></div>}
      />
    </div>
  );
}

function Coupons() {
  const coupons = useWsDb(d => d.platform.coupons);
  const plans = useWsDb(d => d.plans);
  const { money, date } = useLocale();
  const can = useCan();
  const toast = useToast();
  const [edit, setEdit] = useState<Coupon | null>(null);
  const [testPlan, setTestPlan] = useState(plans.find(p => p.id === "plan_growth")?.id ?? plans[0]?.id ?? "");
  const now = wsNow();
  const blank = (): Coupon => ({ id: `cp_${Date.now().toString(36)}`, code: "", kind: "percent", value: 10, planIds: [], cycles: 1, maxRedemptions: 100, redeemed: 0, startsAt: now.toISOString(), endsAt: null, active: true });
  const ok = !!edit && /^[A-Z0-9]{4,20}$/.test(edit.code) && edit.value > 0 && (edit.kind === "fixed" || edit.value <= 100) && !coupons.some(c => c.code === edit.code && c.id !== edit.id);
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-[13px] text-neutral-500">Coupons don't stack: one per subscription.</p>
        {can("billing.manage") && <Button icon="plus" onClick={() => setEdit(blank())}>New coupon</Button>}
      </div>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {coupons.map(c => {
          const problem = couponProblem(c, testPlan, now);
          return (
            <article key={c.id} className="rounded-2xl border border-dashed border-neutral-300 bg-white p-4">
              <div className="flex items-start justify-between gap-2">
                <code className="rounded-lg bg-black px-2.5 py-1 text-[14px] font-bold tracking-wider text-brand">{c.code}</code>
                <StatusBadge tone={problem ? "neutral" : "success"}>{problem ? (c.active ? "not usable" : "off") : "live"}</StatusBadge>
              </div>
              <div className="mt-3 text-[20px] font-bold">{c.kind === "percent" ? `${c.value}% off` : `${money(c.value, { decimals: 0 })} off`}</div>
              <div className="text-[12.5px] text-neutral-500">{c.cycles === 0 ? "Forever" : c.cycles === 1 ? "First payment" : `${c.cycles} billing cycles`} · {c.planIds.length ? c.planIds.map(id => plans.find(p => p.id === id)?.nameEn).join(", ") : "All plans"}</div>
              <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-neutral-100"><div className="h-full rounded-full bg-black" style={{ width: `${Math.min(100, (c.redeemed / c.maxRedemptions) * 100)}%` }} /></div>
              <div className="mt-1 flex justify-between text-[12px] text-neutral-500"><span>{c.redeemed}/{c.maxRedemptions} used</span><span>{c.endsAt ? `ends ${date(c.endsAt)}` : "no end date"}</span></div>
              {problem && <div className="mt-2 text-[12px] text-amber-700">{problem} (for {plans.find(p => p.id === testPlan)?.nameEn})</div>}
              {can("billing.manage") && <div className="mt-3 flex gap-2"><Button size="sm" variant="secondary" onClick={() => setEdit(c)}>Edit</Button><Button size="sm" variant="ghost" onClick={() => { W.saveCoupon({ ...c, active: !c.active }).then(() => toast(c.active ? "Coupon turned off" : "Coupon turned on"), e => toast(errorText(e), "error")); }}>{c.active ? "Turn off" : "Turn on"}</Button></div>}
            </article>
          );
        })}
      </div>
      <Card title="Check a coupon" subtitle="Which coupons work for a plan right now">
        <div className="max-w-xs"><Select label="Plan" value={testPlan} onChange={setTestPlan} options={plans.map(p => ({ value: p.id, label: p.nameEn }))} /></div>
      </Card>
      <Sheet open={!!edit} onClose={() => setEdit(null)} title={edit?.code || "New coupon"} footer={<Button block disabled={!ok} onClick={() => { if (edit) W.saveCoupon(edit).then(() => { toast(`Coupon ${edit.code} saved`); setEdit(null); }, e => toast(errorText(e), "error")); }}>Save coupon</Button>}>
        {edit && (
          <div className="space-y-4">
            <TextInput label="Code" value={edit.code} onChange={e => setEdit({ ...edit, code: e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "") })} hint="4–20 letters or numbers" error={coupons.some(c => c.code === edit.code && c.id !== edit.id) ? "Code already exists" : undefined} />
            <div className="grid grid-cols-2 gap-3">
              <Select label="Type" value={edit.kind} onChange={v => setEdit({ ...edit, kind: v as Coupon["kind"], value: v === "fixed" ? 50000 : 10 })} options={[{ value: "percent", label: "Percent" }, { value: "fixed", label: "Fixed amount" }]} />
              {edit.kind === "percent" ? <TextInput label="Percent off" inputMode="numeric" value={String(edit.value)} onChange={e => setEdit({ ...edit, value: Math.min(100, Number(e.target.value.replace(/\D/g, "")) || 0) })} /> : <MoneyInput label="Amount off" paisa={edit.value} onChange={v => setEdit({ ...edit, value: v })} />}
            </div>
            <Select label="Duration" value={String(edit.cycles)} onChange={v => setEdit({ ...edit, cycles: Number(v) })} options={[{ value: "1", label: "First payment only" }, { value: "3", label: "3 billing cycles" }, { value: "6", label: "6 billing cycles" }, { value: "12", label: "12 billing cycles" }, { value: "0", label: "Forever" }]} />
            <TextInput label="Max redemptions" inputMode="numeric" value={String(edit.maxRedemptions)} onChange={e => setEdit({ ...edit, maxRedemptions: Number(e.target.value.replace(/\D/g, "")) || 0 })} />
            <TextInput label="Ends on" type="date" value={edit.endsAt?.slice(0, 10) ?? ""} onChange={e => setEdit({ ...edit, endsAt: e.target.value ? new Date(`${e.target.value}T23:59:59`).toISOString() : null })} />
            <div>
              <div className="mb-1.5 text-[12.5px] font-semibold">Plans (none = all)</div>
              <div className="flex flex-wrap gap-2">{plans.map(p => { const on = edit.planIds.includes(p.id); return <button key={p.id} onClick={() => setEdit({ ...edit, planIds: on ? edit.planIds.filter(x => x !== p.id) : [...edit.planIds, p.id] })} className={`rounded-full border px-3 py-1 text-[12.5px] font-semibold ${on ? "border-black bg-black text-white" : "border-neutral-200"}`}>{p.nameEn}</button>; })}</div>
            </div>
            <Toggle checked={edit.active} onChange={v => setEdit({ ...edit, active: v })} label="Active" />
            <p className="rounded-xl bg-neutral-50 p-3 text-[12.5px] text-neutral-600">Example: on ৳1,199 this gives {money(couponDiscount(edit, 119900))} off.</p>
          </div>
        )}
      </Sheet>
    </div>
  );
}

function Dunning() {
  const saved = useWsDb(d => d.platform.settings.dunning);
  const life = useWsDb(d => d.platform.settings.lifecycle);
  const can = useCan();
  const toast = useToast();
  const [d, setD] = useState(saved);
  useEffect(() => setD(saved), [saved]);
  const parse = (s: string) => [...new Set(s.split(/[ ,]+/).map(Number).filter(n => Number.isFinite(n) && n > 0 && n < 60))].sort((a, b) => b - a);
  const [rem, setRem] = useState(saved.reminderDays.join(", "));
  const [ret, setRet] = useState(saved.retryDays.join(", "));
  const dirty = rem !== saved.reminderDays.join(", ") || ret !== saved.retryDays.join(", ") || d.autoCharge !== saved.autoCharge;
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card title="Dunning schedule" subtitle="Reminders before and after the due date, by SMS, email and in the app">
        <div className="space-y-4">
          <TextInput label="Reminder SMS (days before due)" value={rem} onChange={e => setRem(e.target.value)} hint="e.g. 7, 3, 1" />
          <TextInput label={connected ? "Reminders after the due date (days)" : "Payment retries (days after failure)"} value={ret} onChange={e => setRet(e.target.value)} hint="e.g. 1, 3, 5" />
          {!connected && <Toggle checked={!!d.autoCharge} onChange={v => setD({ ...d, autoCharge: v })} label="Auto-charge saved bKash agreement" description="Needs a bKash merchant agreement (open question). Off = pay-link only." />}
          {can("billing.manage") ? <Button disabled={!dirty || !parse(rem).length} onClick={() => { const next = { reminderDays: parse(rem), retryDays: parse(ret).reverse(), autoCharge: d.autoCharge }; W.saveDunning(next).then(() => { setRem(next.reminderDays.join(", ")); setRet(next.retryDays.join(", ")); toast("Dunning schedule saved"); }, e => toast(errorText(e), "error")); }}>Save schedule</Button> : <NoPermission what="change dunning" />}
        </div>
      </Card>
      <Card title="What the shop sees">
        <ol className="space-y-3 text-[13px]">
          {parse(rem).map(n => <li key={`r${n}`} className="flex gap-3"><span className="w-16 shrink-0 font-semibold text-neutral-500">−{n} days</span>Reminder SMS with pay link</li>)}
          <li className="flex gap-3"><span className="w-16 shrink-0 font-semibold">Due</span>{connected ? "Invoice due · paid from credit if the shop turned auto-renew on, else past due" : `Invoice due · auto-charge ${d.autoCharge ? "attempted" : "off"}`}</li>
          {parse(ret).reverse().map(n => <li key={`t${n}`} className="flex gap-3"><span className="w-16 shrink-0 font-semibold text-neutral-500">+{n} days</span>{connected ? "Reminder · everything still works" : "Retry and SMS · status past due"}</li>)}
          <li className="flex gap-3"><span className="w-16 shrink-0 font-semibold text-amber-700">+{life.graceDays} days</span>Restricted (read-only)</li>
          <li className="flex gap-3"><span className="w-16 shrink-0 font-semibold text-red-600">+{life.graceDays + life.restrictionDays} days</span>Suspended · storefront closed</li>
          {connected && <li className="flex gap-3"><span className="w-16 shrink-0 font-semibold text-red-600">+{life.graceDays + life.restrictionDays + life.retentionDays} days</span>Closed</li>}
          {connected && <li className="text-[12.5px] text-neutral-500">A trial that isn't paid becomes read-only on its last day, without past due. Messages and locks happen between 10 am and 8 pm. Texts: Settings → Templates.</li>}
        </ol>
      </Card>
    </div>
  );
}

function Revenue() {
  const db = useWsDb(d => d);
  const { money } = useLocale();
  const { go } = useWs();
  const now = wsNow();
  const months = Array.from({ length: 6 }, (_, i) => new Date(now.getFullYear(), now.getMonth() - 5 + i, 1));
  const collected = months.map(m => {
    const next = new Date(m.getFullYear(), m.getMonth() + 1, 1);
    const v = db.platform.payments.filter(p => (cashIn(p) || cashBack(p)) && new Date(p.at) >= m && new Date(p.at) < next).reduce((s, p) => s + p.amount, 0);
    return { label: m.toLocaleString("en-GB", { month: "short" }), value: v };
  });
  const mrr = db.tenants.reduce((s, t) => s + tenantMrr(t, db), 0);
  const outstanding = db.platform.invoices.filter(i => i.status === "open").reduce((s, i) => s + i.total, 0);
  const vat = db.platform.invoices.filter(i => i.status === "paid").reduce((s, i) => s + i.vat, 0);
  const byMethod = Object.entries(db.platform.payments.filter(cashIn).reduce<Record<string, number>>((a, p) => ({ ...a, [p.method]: (a[p.method] ?? 0) + p.amount }), {})).map(([k, v]) => ({ label: METHOD[k as keyof typeof METHOD], value: v })).sort((a, b) => b.value - a.value);
  const addonRev = db.addons.map(a => ({ label: a.nameEn, value: db.tenants.filter(t => ["active", "past_due"].includes(t.status)).reduce((s, t) => s + (t.addons.find(x => x.addonId === a.id)?.qty ?? 0) * (a.billing === "once" ? 0 : a.price), 0) })).filter(r => r.value > 0);
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="MRR" value={money(mrr, { decimals: 0 })} sub={`ARR ${formatMoneyShort(mrr * 12)}`} />
        <StatCard label="Collected (6 mo)" value={formatMoneyShort(collected.reduce((s, c) => s + c.value, 0))} />
        <StatCard label="Outstanding" value={money(outstanding, { decimals: 0 })} trend={outstanding ? "down" : undefined} sub={`${db.platform.invoices.filter(i => i.status === "open").length} open invoices`} />
        <StatCard label="VAT collected" value={money(vat, { decimals: 0 })} sub="For Mushak returns" />
      </div>
      <div className="grid gap-4 xl:grid-cols-[1.6fr_1fr]">
        <Card title="Cash collected by month"><LineChart points={collected} format={v => money(v, { decimals: 0 })} /></Card>
        <Card title="By payment method"><BarList rows={byMethod} format={v => formatMoneyShort(v)} /></Card>
      </div>
      <Card title="Add-on MRR"><BarList rows={addonRev} format={v => money(v, { decimals: 0 })} /></Card>
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-dashed border-neutral-300 bg-neutral-50 px-4 py-3">
        <p className="text-[13px] text-neutral-600">Need this on paper? Revenue, VAT, aging and more are in Reports.</p>
        <Button size="sm" variant="secondary" iconRight="arrowRight" onClick={() => go("/billing/reports")}>Open reports</Button>
      </div>
    </div>
  );
}

function Reports() {
  const db = useWsDb(d => d);
  const { money } = useLocale();
  const toast = useToast();
  const [period, setPeriod] = useState<PeriodKey>("last_month");
  const now = wsNow();
  const p = periodRange(period, now);
  const stamp = now.toISOString().slice(0, 10);
  // snapshot reports (aging, MRR) are "as of today", so their filename carries no period
  const file = (id: string) => REPORTS.find(r => r.id === id)?.periodic === false ? `devengine-${id}-${stamp}` : `devengine-${id}-${period === "all" ? "all-time" : period.replace("_", "-")}-${stamp}`;
  const run = async (f: ExportFormat, id: ReportId) => {
    const r = buildReport(id, db, p, now);
    await exportTables(f, file(id), [r], { kicker: "Billing report", now });
    toast(`${r.title} downloaded (${f.toUpperCase()})`);
  };
  const pack = async (f: ExportFormat) => {
    const tables = [revenueReport(db, p, now), vatReport(db, p), invoiceRegister(db, p), paymentsReport(db, p), agingReport(db, now), mrrByPlanReport(db, now)];
    await exportTables(f, file("billing-pack"), tables, { kicker: "Billing pack", now, landscape: true });
    toast(`Billing pack downloaded (${f.toUpperCase()})`);
  };
  // headline figure on each card, computed from the same builders the files use
  const headline: Record<ReportId, { label: string; value: string; sub: string }> = (() => {
    const rev = revenueReport(db, p, now);
    const inv = invoiceRegister(db, p);
    const pay = paymentsReport(db, p);
    const age = agingReport(db, now);
    const vat = vatReport(db, p);
    const mrr = mrrByPlanReport(db, now);
    const last = (t: { totals?: unknown[] }, j: number) => Number(t.totals?.[j] ?? 0);
    return {
      revenue: { label: "Invoiced", value: money(last(rev, 5), { decimals: 0 }), sub: `${money(last(rev, 6) - last(rev, 7), { decimals: 0 })} collected` },
      invoices: { label: "Invoices", value: String(inv.rows.length), sub: `${inv.rows.filter(r => r[8] === "open").length} still open` },
      payments: { label: "Collected", value: money(last(pay, 6), { decimals: 0 }), sub: `${pay.rows.filter(r => r[5] === "succeeded").length} payments` },
      aging: { label: "Outstanding", value: money(last(age, 8), { decimals: 0 }), sub: `${age.rows.length} shops · ${money(last(age, 8) - last(age, 3), { decimals: 0 })} overdue` },
      vat: { label: "Output VAT", value: money(last(vat, 4), { decimals: 0 }), sub: `on ${money(last(vat, 3), { decimals: 0 })} taxable` },
      mrr: { label: "MRR", value: money(last(mrr, 5), { decimals: 0 }), sub: `${last(mrr, 2)} paying shops` },
    };
  })();
  const aging = agingReport(db, now);
  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 rounded-2xl bg-black p-4 text-white sm:flex-row sm:items-center sm:justify-between sm:p-5">
        <div className="min-w-0">
          <div className="text-[11px] font-bold uppercase tracking-[0.14em] text-brand">Billing reports</div>
          <div className="mt-1 text-[17px] font-bold">Download as PDF or CSV</div>
          <div className="mt-0.5 text-[12.5px] text-neutral-400">{p.label}</div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select aria-label="Report period" value={period} onChange={e => setPeriod(e.target.value as PeriodKey)} className="h-10 rounded-xl border border-white/15 bg-white/10 px-3 text-[13px] font-semibold text-white focus:border-brand focus:outline-none [&>option]:text-black">
            {PERIODS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
          <ExportMenu variant="brand" label="Full billing pack" onExport={pack} />
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {REPORTS.map(r => {
          const h = headline[r.id];
          return (
            <article key={r.id} className="flex min-w-0 flex-col rounded-2xl border border-neutral-200 bg-white p-4">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <h3 className="text-[14.5px] font-bold text-black">{r.title}</h3>
                  <p className="mt-0.5 text-[12.5px] text-neutral-500">{r.body}</p>
                </div>
                <span className={`shrink-0 rounded-full px-2 py-0.5 text-[10.5px] font-bold uppercase tracking-wide ${r.periodic ? "bg-neutral-100 text-neutral-600" : "bg-black text-brand"}`}>{r.periodic ? "Period" : "Today"}</span>
              </div>
              <div className="mt-4 flex-1">
                <div className="text-[11.5px] font-semibold uppercase tracking-wide text-neutral-400">{h.label}</div>
                <div className="text-[22px] font-bold leading-tight text-black">{h.value}</div>
                <div className="text-[12.5px] text-neutral-500">{h.sub}</div>
              </div>
              <div className="mt-4 grid grid-cols-2 gap-2">
                <Button size="sm" variant="primary" icon="arrowDown" onClick={() => run("pdf", r.id)}>PDF</Button>
                <Button size="sm" variant="secondary" icon="arrowDown" onClick={() => run("csv", r.id)}>CSV</Button>
              </div>
            </article>
          );
        })}
      </div>

      <Card title="Aging at a glance" subtitle="Open invoice balances by days overdue (as of today)">
        <BarList rows={AGING.map((label, k) => ({ label, value: Number(aging.totals?.[3 + k] ?? 0) }))} format={v => money(v, { decimals: 0 })} />
      </Card>
      <p className="text-[12px] text-neutral-500">PDFs show amounts as "Tk" because standard PDF fonts have no ৳ sign. CSV files hold plain taka amounts with 2 decimals and open directly in Excel.</p>
    </div>
  );
}

// Expenses (docs/phase-D §3): list and entry: category, amount, method, receipt photo, branch. Cash can come
// out of the open register drawer, which lowers its expected cash. Cancelling needs a reason and is audited.
import { useMemo, useState } from "react";
import { useEntitlement } from "../../entitlements";
import { mockNow } from "../../data/mock/store";
import { monthStart } from "@devengine/core/time";
import { drawerSession } from "../../data/shop/money";
import { useMoneyActions } from "../../data/shop/moneyActions";
import { useSaving } from "../../data/shop/shopActions";
import { useShop } from "../../data/shop/store";
import type { Expense, PayMethod } from "../../data/shop/types";
import { useExpenses, usePrivateImage } from "../../data/shop/useMoney";
import { useLocale } from "../../i18n";
import { exportTables } from "../../workspace/export";
import Button from "../../ui/Button";
import DataView, { type Column } from "../../ui/DataView";
import { StatCard, StatusBadge } from "../../ui/Display";
import { TextInput } from "../../ui/Form";
import Icon from "../../ui/Icon";
import Sheet, { Dialog } from "../../ui/Sheet";
import { EmptyState, Skeleton } from "../../ui/States";
import { useToast } from "../../ui/Toast";
import { BarList, ReasonDialog } from "../../workspace/kit";
import { Card, ExportMenu, FilterSelect, KV, Page, SearchBox, useMerchantNav } from "../kit";
import { useCan } from "../access";
import { BranchSelect } from "../inventory/shared";
import { photoToDataUrl } from "../customers/EntrySheet";
import { AmountField, MethodChips, WhenLoaded, dhakaToday, methodLabel, useNames } from "../money/shared";

const DAY = 86400000;

export default function Expenses() {
  const { tr, bn, money, num, date } = useLocale();
  const { can } = useEntitlement();
  const allowed = useCan();
  const writable = allowed("expenses.create", { write: true }), editable = allowed("expenses.edit", { write: true });
  const { branchId } = useMerchantNav();
  const names = useNames();
  const db = useShop(d => d);
  const now = mockNow();
  const [range, setRange] = useState("30");
  const [cat, setCat] = useState("all");
  const [q, setQ] = useState("");
  const [adding, setAdding] = useState(false);
  const [view, setView] = useState<Expense | null>(null);
  const [voiding, setVoiding] = useState<Expense | null>(null);
  const [cats, setCats] = useState(false);
  const actions = useMoneyActions();
  const [, saving] = useSaving();
  const receipt = usePrivateImage(view?.hasReceipt && !view.receipt ? `/expenses/${view.id}/receipt` : null);
  const toast = useToast();

  const catName = (id: string) => { const c = db.expenseCategories.find(x => x.id === id); return c ? (bn ? c.nameBn : c.nameEn) : id; };
  const since = range === "all" ? 0 : now.getTime() - Number(range) * DAY;
  // this month is always in it, for its total
  const loaded = useExpenses(range === "all" ? null : dhakaToday(new Date(Math.min(since, monthStart(now).getTime()))));
  const s = q.trim().toLowerCase();
  const rows = useMemo(() => db.expenses
    .filter(e => new Date(e.at).getTime() >= since && (branchId === "all" || e.branchId === branchId) && (cat === "all" || e.categoryId === cat))
    .filter(e => !s || `${e.number} ${e.vendor ?? ""} ${e.note ?? ""}`.toLowerCase().includes(s))
    .sort((a, b) => b.at.localeCompare(a.at)), [db.expenses, since, branchId, cat, s]);
  const live = rows.filter(e => !e.voidedAt);
  const total = live.reduce((t, e) => t + e.amount, 0);
  const byCat = Object.entries(live.reduce<Record<string, number>>((m, e) => { m[e.categoryId] = (m[e.categoryId] ?? 0) + e.amount; return m; }, {})).sort((a, b) => b[1] - a[1]);
  const month = dhakaToday(now).slice(0, 7);
  const thisMonth = db.expenses.filter(e => !e.voidedAt && dhakaToday(new Date(e.at)).slice(0, 7) === month && (branchId === "all" || e.branchId === branchId)).reduce((t, e) => t + e.amount, 0);

  const exportList = async (format: "csv" | "pdf" | "xlsx") => {
    await exportTables(format, "expenses", [{
      title: "Expenses", subtitle: `${rows.length} entries`,
      columns: [{ header: "No." }, { header: "Date" }, { header: "Category" }, { header: "Branch" }, { header: "Method" }, { header: "Vendor / note" }, { header: "Amount", align: "right", money: true }],
      rows: rows.map(e => [e.number, e.at.slice(0, 10), catName(e.categoryId), names.branch(e.branchId), `${methodLabel(e.method, false)}${e.fromDrawer ? " (drawer)" : ""}`, [e.vendor, e.note, e.voidedAt ? "CANCELLED" : ""].filter(Boolean).join(" · "), e.voidedAt ? 0 : e.amount]),
      totals: ["Total", "", "", "", "", "", total],
    }], { kicker: "Expenses", now });
  };
  const doVoid = (reason: string) => { if (voiding) void saving(async () => { await actions.voidExpense(voiding, reason); toast(tr("Expense cancelled", "খরচ বাতিল")); setView(null); }); };

  const columns: Column<Expense>[] = [
    { key: "d", header: tr("Date", "তারিখ"), render: e => <span className="text-neutral-700">{date(e.at)}</span> },
    { key: "c", header: tr("Category", "ক্যাটাগরি"), render: e => <span className={`font-semibold ${e.voidedAt ? "text-neutral-400 line-through" : "text-black"}`}>{catName(e.categoryId)}</span> },
    { key: "v", header: tr("Vendor / note", "বিক্রেতা / নোট"), render: e => <span className="block max-w-[260px] truncate text-neutral-600">{[e.vendor, e.note].filter(Boolean).join(" · ") || "—"}</span> },
    { key: "b", header: tr("Branch", "শাখা"), hideMd: true, render: e => <span className="text-neutral-600">{names.branch(e.branchId)}</span> },
    { key: "m", header: tr("Paid by", "মাধ্যম"), hideMd: true, render: e => <span className="flex items-center gap-1.5">{methodLabel(e.method, bn)}{e.fromDrawer && <StatusBadge dot={false}>{tr("drawer", "ড্রয়ার")}</StatusBadge>}{(e.receipt || e.hasReceipt) && <Icon name="receipt" size={13} className="text-neutral-400" />}</span> },
    { key: "a", header: tr("Amount", "পরিমাণ"), align: "right", render: e => (e.voidedAt ? <StatusBadge>{tr("Cancelled", "বাতিল")}</StatusBadge> : <span className="font-semibold tabular-nums">{money(e.amount)}</span>) },
  ];

  return (
    <Page title={tr("Expenses", "খরচ")} subtitle={tr("Rent, salaries, bills and petty cash", "ভাড়া, বেতন, বিল ও ছোট খরচ")}
      actions={<>
        {can("reports.export") && allowed("export.data") && <ExportMenu onExport={exportList} />}
        <Button variant="secondary" icon="tag" disabled={!editable} onClick={() => setCats(true)}>{tr("Categories", "ক্যাটাগরি")}</Button>
        <Button icon="plus" disabled={!writable} onClick={() => setAdding(true)}>{tr("Add expense", "খরচ যোগ")}</Button>
      </>}>
      <WhenLoaded of={[loaded]}>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label={tr("This month", "এ মাসে")} value={money(thisMonth)} icon="expenses" />
        <StatCard label={tr("In this view", "এই তালিকায়")} value={money(total)} icon="wallet" sub={tr(`${live.length} entries`, `${num(live.length)}টি এন্ট্রি`)} />
        <StatCard label={tr("From the drawer", "ড্রয়ার থেকে")} value={money(live.filter(e => e.fromDrawer).reduce((t, e) => t + e.amount, 0))} icon="banknote" />
        <StatCard label={tr("Largest category", "সবচেয়ে বেশি")} value={byCat[0] ? catName(byCat[0][0]) : "—"} icon="reports" sub={byCat[0] ? money(byCat[0][1]) : undefined} />
      </div>
      <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
        <div className="min-w-0 space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <SearchBox value={q} onChange={setQ} placeholder={tr("Number, vendor or note", "নম্বর, বিক্রেতা বা নোট")} />
            <FilterSelect label={tr("Period", "সময়")} value={range} onChange={setRange} options={[{ value: "7", label: tr("7 days", "৭ দিন") }, { value: "30", label: tr("30 days", "৩০ দিন") }, { value: "90", label: tr("90 days", "৯০ দিন") }, { value: "all", label: tr("All time", "সব সময়") }]} />
            <FilterSelect label={tr("Category", "ক্যাটাগরি")} value={cat} onChange={setCat} options={[{ value: "all", label: tr("All categories", "সব ক্যাটাগরি") }, ...db.expenseCategories.filter(c => !c.archivedAt).map(c => ({ value: c.id, label: bn ? c.nameBn : c.nameEn }))]} />
          </div>
          <DataView rows={rows} columns={columns} rowKey={e => e.id} onRowClick={setView}
            empty={<EmptyState icon="expenses" title={tr("No expenses here", "কোনো খরচ নেই")} action={writable ? <Button icon="plus" onClick={() => setAdding(true)}>{tr("Add expense", "খরচ যোগ")}</Button> : undefined} />}
            renderCard={e => (
              <div className="flex items-center justify-between gap-3">
                <span className="min-w-0"><span className={`block truncate text-[14px] font-semibold ${e.voidedAt ? "line-through opacity-60" : ""}`}>{catName(e.categoryId)}</span><span className="block truncate text-[12px] text-neutral-500">{date(e.at)} · {methodLabel(e.method, bn)}{e.vendor ? ` · ${e.vendor}` : ""}</span></span>
                <span className="shrink-0 text-[14px] font-bold tabular-nums">{e.voidedAt ? tr("Cancelled", "বাতিল") : money(e.amount)}</span>
              </div>
            )} />
        </div>
        <Card title={tr("By category", "ক্যাটাগরি অনুযায়ী")}>{byCat.length ? <BarList rows={byCat.map(([id, v]) => ({ label: catName(id), value: v }))} format={v => money(v)} /> : <p className="text-[13px] text-neutral-500">—</p>}</Card>
      </div>
      </WhenLoaded>
      {adding && <AddExpense onClose={() => setAdding(false)} />}
      <Dialog open={!!view} onClose={() => setView(null)} title={view ? `${view.number} · ${catName(view.categoryId)}` : ""}
        footer={view && !view.voidedAt && editable ? <Button variant="danger" onClick={() => setVoiding(view)}>{tr("Cancel expense", "খরচ বাতিল")}</Button> : undefined}>
        {view && <div className="space-y-1 text-[13.5px]">
          <KV k={tr("Amount", "পরিমাণ")} v={money(view.amount)} /><KV k={tr("Date", "তারিখ")} v={date(view.at, true)} /><KV k={tr("Branch", "শাখা")} v={names.branch(view.branchId)} />
          <KV k={tr("Paid by", "মাধ্যম")} v={`${methodLabel(view.method, bn)}${view.fromDrawer ? ` (${tr("from drawer", "ড্রয়ার থেকে")})` : ""}`} />
          {view.vendor && <KV k={tr("Vendor", "বিক্রেতা")} v={view.vendor} />}{view.note && <KV k={tr("Note", "নোট")} v={view.note} />}<KV k={tr("Recorded by", "রেকর্ড করেছেন")} v={names.staff(view.by)} />
          {view.voidedAt && <p className="rounded-xl bg-neutral-100 px-3 py-2 text-[12.5px]">{tr("Cancelled", "বাতিল")} {date(view.voidedAt, true)}: {view.voidReason}</p>}
          {(view.receipt || receipt.url) && <img src={view.receipt ?? receipt.url!} alt="" className="mt-2 w-full rounded-xl border border-neutral-200" />}
          {view.hasReceipt && !receipt.url && (receipt.error ? <p role="alert" className="text-[12.5px] text-red-600">{receipt.error}</p> : <Skeleton className="mt-2 h-40 w-full" />)}
        </div>}
      </Dialog>
      <ReasonDialog open={!!voiding} onClose={() => setVoiding(null)} minLength={3} danger title={tr("Cancel this expense?", "এই খরচ বাতিল করবেন?")} confirmLabel={tr("Cancel expense", "খরচ বাতিল")} onConfirm={doVoid} />
      {cats && <CategoriesDialog onClose={() => setCats(false)} />}
    </Page>
  );
}

function AddExpense({ onClose }: { onClose: () => void }) {
  const { tr, bn, money } = useLocale();
  const actions = useMoneyActions();
  const [busy, saving] = useSaving();
  const toast = useToast();
  const names = useNames();
  const { activeBranch } = useMerchantNav();
  const cats = useShop(d => d.expenseCategories.filter(c => !c.archivedAt));
  const sessions = useShop(d => d.sessions);
  const [branch, setBranch] = useState(activeBranch.id);
  const [categoryId, setCategoryId] = useState("");
  const [amount, setAmount] = useState(0);
  const [method, setMethod] = useState<PayMethod>("cash");
  const [fromDrawer, setFromDrawer] = useState(true);
  const [vendor, setVendor] = useState("");
  const [note, setNote] = useState("");
  const [day, setDay] = useState(dhakaToday(mockNow()));
  const [receipt, setReceipt] = useState<string | undefined>();
  const drawer = method === "cash" ? drawerSession({ sessions }, branch) : undefined;
  const save = () => void saving(async () => {
      const expense = await actions.addExpense({ branchId: branch, categoryId, amount, method, fromDrawer: !!drawer && fromDrawer, sessionId: drawer && fromDrawer ? drawer.id : null, vendor, note, receipt, date: day });
      toast(tr(`${expense.number}: ${money(expense.amount)} recorded`, `${expense.number}: ${money(expense.amount)} রেকর্ড হয়েছে`), "success");
      onClose();
  });
  return (
    <Sheet open onClose={onClose} width={480} title={tr("Add expense", "খরচ যোগ")}
      footer={<Button block size="lg" loading={busy} disabled={!categoryId || !(amount > 0)} onClick={save}>{tr("Save expense", "খরচ সংরক্ষণ")} {amount > 0 ? money(amount) : ""}</Button>}>
      <div className="space-y-4">
        <div>
          <span className="mb-1.5 block text-[12.5px] font-semibold text-neutral-800">{tr("Category", "ক্যাটাগরি")}</span>
          <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
            {cats.map(c => (
              <button key={c.id} type="button" onClick={() => setCategoryId(c.id)} aria-pressed={categoryId === c.id}
                className={`flex h-11 items-center gap-2 rounded-xl border px-2.5 text-left text-[12.5px] font-semibold ${categoryId === c.id ? "border-black bg-black text-white" : "border-neutral-200 text-neutral-700 hover:border-black"}`}>
                <Icon name={c.icon} size={14} /> <span className="truncate">{bn ? c.nameBn : c.nameEn}</span>
              </button>
            ))}
          </div>
        </div>
        <AmountField paisa={amount} onChange={setAmount} label={tr("Amount", "পরিমাণ")} />
        <div className="space-y-2"><span className="block text-[12.5px] font-semibold text-neutral-800">{tr("Paid by", "মাধ্যম")}</span><MethodChips value={method} onChange={setMethod} options={["cash", "bkash", "nagad", "bank", "card", "cheque"]} /></div>
        {drawer && (
          <label className="flex items-center gap-2 rounded-xl bg-neutral-50 px-3 py-2.5 text-[13px]">
            <input type="checkbox" checked={fromDrawer} onChange={e => setFromDrawer(e.target.checked)} className="h-4 w-4 accent-black" />
            {tr(`Paid from the ${names.register(drawer.registerId)} drawer (${drawer.number})`, `${names.register(drawer.registerId)} ড্রয়ার থেকে (${drawer.number})`)}
          </label>
        )}
        <BranchSelect label={tr("Branch", "শাখা")} value={branch} onChange={setBranch} />
        <div className="grid grid-cols-2 gap-3">
          <TextInput label={tr("Paid to (optional)", "যাকে দেওয়া (ঐচ্ছিক)")} value={vendor} onChange={e => setVendor(e.target.value)} />
          <TextInput type="date" label={tr("Date", "তারিখ")} value={day} max={dhakaToday(mockNow())} onChange={e => setDay(e.target.value)} />
        </div>
        <TextInput label={tr("Note (optional)", "নোট (ঐচ্ছিক)")} value={note} onChange={e => setNote(e.target.value)} />
        <label className="block">
          <span className="mb-1.5 block text-[12.5px] font-semibold text-neutral-800">{tr("Receipt photo (optional)", "রসিদের ছবি (ঐচ্ছিক)")}</span>
          <input type="file" accept="image/*" capture="environment" className="block w-full text-[12.5px]" onChange={async e => { const f = e.target.files?.[0]; if (f) setReceipt(await photoToDataUrl(f)); }} />
          {receipt && <img src={receipt} alt="" className="mt-2 h-24 rounded-xl border border-neutral-200 object-cover" />}
        </label>
      </div>
    </Sheet>
  );
}

function CategoriesDialog({ onClose }: { onClose: () => void }) {
  const { tr, bn } = useLocale();
  const actions = useMoneyActions();
  const [busy, saving] = useSaving();
  const toast = useToast();
  const cats = useShop(d => d.expenseCategories);
  const [en, setEn] = useState("");
  const [bnName, setBn] = useState("");
  const add = () => void saving(async () => { await actions.saveExpenseCategory({ nameEn: en, nameBn: bnName }); setEn(""); setBn(""); toast(tr("Category added", "ক্যাটাগরি যোগ হয়েছে")); });
  const toggle = (id: string, archived: boolean) => { const c = cats.find(x => x.id === id)!; void saving(() => actions.saveExpenseCategory({ ...c, archived })); };
  return (
    <Dialog open onClose={onClose} title={tr("Expense categories", "খরচের ক্যাটাগরি")}>
      <div className="space-y-3">
        <ul className="divide-y divide-neutral-100 rounded-2xl border border-neutral-200">
          {cats.map(c => (
            <li key={c.id} className="flex items-center gap-2 px-3 py-2 text-[13.5px]">
              <Icon name={c.icon} size={14} className="text-neutral-500" />
              <span className={`flex-1 ${c.archivedAt ? "text-neutral-400 line-through" : ""}`}>{bn ? c.nameBn : c.nameEn}</span>
              <Button size="sm" variant="ghost" disabled={busy} onClick={() => toggle(c.id, !c.archivedAt)}>{c.archivedAt ? tr("Restore", "ফিরিয়ে আনুন") : tr("Hide", "লুকান")}</Button>
            </li>
          ))}
        </ul>
        <div className="grid grid-cols-2 gap-2"><TextInput label={tr("New category", "নতুন ক্যাটাগরি")} value={en} onChange={e => setEn(e.target.value)} /><TextInput label={tr("In Bangla", "বাংলায়")} value={bnName} onChange={e => setBn(e.target.value)} /></div>
        <Button icon="plus" loading={busy} disabled={en.trim().length < 2} onClick={add}>{tr("Add category", "ক্যাটাগরি যোগ")}</Button>
      </div>
    </Dialog>
  );
}

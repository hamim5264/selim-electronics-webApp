// The statement of one account: every payment the shop wrote down for it and its own entries, with the balance after each.
import { useState } from "react";
import type { StatementRow } from "@devengine/contracts/accounts";
import { ENTRY_KINDS, FACT_SOURCES, SOURCE_LABEL, incomeLabel } from "@devengine/core/accounts";
import { fetchStatement, said, undoEntry, useAccounts, useStatement } from "../../data/shop/useBooks";
import { mockNow } from "../../data/mock/store";
import { useShopTenant } from "../../data/shop/store";
import { useLocale } from "../../i18n";
import { exportTables } from "../../workspace/export";
import { ReasonDialog } from "../../workspace/kit";
import Button from "../../ui/Button";
import DataView, { type Column } from "../../ui/DataView";
import { StatCard, StatusBadge } from "../../ui/Display";
import { EmptyState } from "../../ui/States";
import { useToast } from "../../ui/Toast";
import { useCan } from "../access";
import { ExportMenu, FilterSelect, Page, SearchBox, useMerchantNav, useWritable } from "../kit";
import { RangeBar, useRange } from "../reports/shared";
import { useTyped } from "../quotations/shared";
import { AccountForm } from "./AccountForm";
import { EntryForm } from "./EntryForm";

export default function Statement({ id }: { id: string }) {
  const { tr, bn, money, date } = useLocale();
  const { go } = useMerchantNav();
  const t = useShopTenant(), can = useCan(), writable = useWritable(), toast = useToast();
  const accounts = useAccounts(), account = accounts.data?.accounts.find(a => a.id === id);
  const { range, setRange, pick } = useRange("month");
  const [source, setSource] = useState("all"), [way, setWay] = useState("all"), [q, setQ] = useState(""), typed = useTyped(q);
  const filter = { from: range.from, to: range.to, source: source === "all" ? undefined : source, way: way === "all" ? undefined : way, q: typed || undefined };
  const { data, items, more, loading, error, reload } = useStatement(id, filter);
  const [undoing, setUndoing] = useState<StatementRow | null>(null), [adding, setAdding] = useState(false), [editing, setEditing] = useState(false);
  const create = writable && can("accounts.create", { write: true }), edit = writable && can("accounts.edit", { write: true });
  const text = (r: StatementRow) => [r.source === "income" && r.text ? incomeLabel(r.text, bn) : r.text, r.entry?.reason].filter(Boolean).join(" · ");
  const open = (r: StatementRow) => (r.source === "sale" || r.source === "void" ? go(`sales/${r.refId}`) : undefined);
  const undo = async (reason: string) => { try { await undoEntry(t, undoing!.entry!.groupId, reason); toast(tr("Undone", "ফিরিয়ে নেওয়া হয়েছে")); } catch (e) { toast(said(e), "error"); } };
  const title = account ? `${account.name}${account.digits ? ` ··${account.digits}` : ""}` : tr("Account", "হিসাব");
  const exportAll = async (f: "csv" | "pdf" | "xlsx") => {
    try {
      const rows = await fetchStatement(t, id, filter), s = data?.summary;
      await exportTables(f, `statement-${range.from}-${range.to}`, [{
        title, subtitle: `${range.from} - ${range.to}`, summary: s ? [["Opening", `Tk ${(s.opening / 100).toFixed(2)}`], ["In", `Tk ${(s.into / 100).toFixed(2)}`], ["Out", `Tk ${(s.out / 100).toFixed(2)}`], ["Closing", `Tk ${(s.closing / 100).toFixed(2)}`]] : undefined,
        columns: [{ header: "Date" }, { header: "What" }, { header: "No." }, { header: "Details" }, { header: "By" }, { header: "In", align: "right", money: true }, { header: "Out", align: "right", money: true }, { header: "Balance", align: "right", money: true }],
        rows: rows.map(r => [date(r.at, true), SOURCE_LABEL[r.source][0], r.doc, text(r), r.by, r.amount > 0 ? r.amount : null, r.amount < 0 ? -r.amount : null, r.balance]),
      }], { kicker: "Accounts", landscape: true, now: mockNow() });
    } catch (e) { toast(said(e), "error"); }
  };
  const amount = (r: StatementRow) => <span className={`font-semibold tabular-nums ${r.amount < 0 ? "text-red-600" : "text-cyan-700"}`}>{r.amount < 0 ? "−" : "+"}{money(Math.abs(r.amount))}</span>;
  const what = (r: StatementRow) => <span className="inline-flex flex-wrap items-center gap-1.5"><span className="font-medium text-black">{SOURCE_LABEL[r.source][bn ? 1 : 0]}</span><span className="font-mono text-[12px] text-neutral-500">{r.doc}</span>{r.entry?.reversed && <StatusBadge tone="neutral">{tr("undone", "ফেরানো")}</StatusBadge>}{r.entry?.reversal && <StatusBadge tone="warning">{tr("undoes another", "আগেরটি ফেরায়")}</StatusBadge>}</span>;
  const undoButton = (r: StatementRow) => (edit && r.entry && !r.entry.reversed && !r.entry.reversal ? <Button size="sm" variant="ghost" onClick={e => { e.stopPropagation(); setUndoing(r); }}>{tr("Undo", "ফেরান")}</Button> : null);
  const columns: Column<StatementRow>[] = [
    { key: "d", header: tr("Date", "তারিখ"), render: r => <span className="whitespace-nowrap text-neutral-600">{date(r.at, true)}</span> },
    { key: "w", header: tr("What", "কী"), render: what },
    { key: "t", header: tr("Details", "বিবরণ"), hideMd: true, render: r => <span className="text-neutral-600">{text(r) || "—"} <span className="text-neutral-400">{r.by}</span></span> },
    { key: "a", header: tr("Amount", "পরিমাণ"), align: "right", render: amount },
    { key: "b", header: tr("Balance after", "পরের ব্যালান্স"), align: "right", render: r => money(r.balance) },
    { key: "x", header: "", align: "right", render: undoButton },
  ];
  return (
    <Page title={title} back={{ label: tr("Accounts", "হিসাব"), to: "accounts" }} subtitle={account ? <>{tr("Balance now", "এখন ব্যালান্স")}: <b className="text-black">{money(account.balance)}</b>{account.archivedAt ? ` · ${tr("closed", "বন্ধ")}` : ""}</> : undefined}
      actions={<>
        <ExportMenu onExport={exportAll} disabled={!items.length} />
        {edit && account && !account.archivedAt && <Button variant="secondary" onClick={() => setEditing(true)}>{tr("Edit", "সম্পাদনা")}</Button>}
        {create && account && !account.archivedAt && <Button icon="plus" onClick={() => setAdding(true)}>{tr("Write down money", "টাকার হিসাব লিখুন")}</Button>}
      </>}>
      <RangeBar range={range} setRange={setRange} pick={pick} />
      {data?.summary && (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <StatCard label={tr("At the start", "শুরুতে")} value={money(data.summary.opening)} /><StatCard label={tr("Came in", "এসেছে")} value={money(data.summary.into)} /><StatCard label={tr("Went out", "গেছে")} value={money(data.summary.out)} /><StatCard label={tr("At the end", "শেষে")} value={money(data.summary.closing)} />
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <SearchBox value={q} onChange={setQ} placeholder={tr("Number, name or note", "নম্বর, নাম বা নোট")} />
        <FilterSelect label={tr("What", "কী")} value={source} onChange={setSource} options={[{ value: "all", label: tr("Everything", "সবকিছু") }, ...[...FACT_SOURCES, ...ENTRY_KINDS].map(k => ({ value: k, label: SOURCE_LABEL[k][bn ? 1 : 0] }))]} />
        <FilterSelect label={tr("In or out", "আসা বা যাওয়া")} value={way} onChange={setWay} options={[{ value: "all", label: tr("In and out", "আসা ও যাওয়া") }, { value: "in", label: tr("Came in", "এসেছে") }, { value: "out", label: tr("Went out", "গেছে") }]} />
      </div>
      <DataView rows={data ? items : undefined} loading={loading} error={data ? null : error || null} onRetry={reload} columns={columns} rowKey={r => r.id} onRowClick={open}
        empty={<EmptyState icon="receipt" title={tr("Nothing in this period", "এই সময়ে কিছু নেই")} />}
        renderCard={r => (
          <div className="space-y-1.5 text-[13.5px]">
            <div className="flex items-start justify-between gap-2">{what(r)}{amount(r)}</div>
            {text(r) && <div className="text-neutral-600">{text(r)}</div>}
            <div className="flex items-center justify-between gap-2 text-[12.5px] text-neutral-500"><span>{date(r.at, true)} · {r.by}</span><span className="tabular-nums">{tr("then", "তখন")} {money(r.balance)}</span></div>
            {undoButton(r)}
          </div>
        )} />
      {more && <div className="text-center"><Button variant="secondary" onClick={more}>{tr("Show more", "আরও দেখুন")}</Button></div>}
      {undoing && <ReasonDialog open onClose={() => setUndoing(null)} title={tr("Undo {n}?", "{n} ফেরাবেন?", { n: undoing.doc })} body={tr("A second entry the other way is written; both stay in the statement. A transfer is undone in both accounts, its charge too.", "উল্টো একটি লেখা যোগ হবে; দুটোই বিবরণীতে থাকবে। ট্রান্সফার দুই হিসাবেই ফিরবে, চার্জসহ।")} label={tr("Reason", "কারণ")} confirmLabel={tr("Undo", "ফেরান")} danger minLength={3} onConfirm={r => void undo(r)} />}
      {adding && accounts.data && <EntryForm start={{ type: "income", from: id }} view={accounts.data} onClose={() => setAdding(false)} />}
      {editing && account && <AccountForm account={account} others={accounts.data!.accounts} onClose={() => setEditing(false)} />}
    </Page>
  );
}

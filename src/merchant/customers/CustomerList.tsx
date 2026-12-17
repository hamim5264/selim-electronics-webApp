// Customers (docs/phase-D §3): name, phone, due, last purchase, group. Filters: has due, overdue, group.
import { useMemo, useState } from "react";
import { useEntitlement } from "../../entitlements";
import { mockNow } from "../../data/mock/store";
import { customerAgeing } from "../../data/shop/ledger";
import { useShop } from "../../data/shop/store";
import type { Customer } from "../../data/shop/types";
import { useLocale } from "../../i18n";
import { toAsciiDigits } from "../../i18n/format";
import { exportTables } from "../../workspace/export";
import Avatar from "../../ui/Avatar";
import Button from "../../ui/Button";
import DataView, { type Column } from "../../ui/DataView";
import { StatCard, StatusBadge } from "../../ui/Display";
import { EmptyState } from "../../ui/States";
import { ExportMenu, FilterSelect, Page, SearchBox, useMerchantNav, useWritable } from "../kit";
import { BalanceText } from "../money/shared";
import CustomerForm from "./CustomerForm";
import GroupsDialog from "./Groups";
import { relTime } from "../../workspace/kit";

type Filter = "all" | "due" | "overdue" | "advance";

export default function CustomerList() {
  const { tr, bn, money, num } = useLocale();
  const { can } = useEntitlement();
  const writable = useWritable();
  const { go } = useMerchantNav();
  const db = useShop(d => d);
  const now = mockNow();
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [group, setGroup] = useState("all");
  const [form, setForm] = useState<Customer | null | undefined>(undefined);
  const [groupsOpen, setGroupsOpen] = useState(false);

  const last = useMemo(() => {
    const m = new Map<string, string>();
    for (const s of db.sales) if (s.customerId && s.status !== "void" && (!m.has(s.customerId) || s.createdAt > m.get(s.customerId)!)) m.set(s.customerId, s.createdAt);
    return m;
  }, [db.sales]);
  const overdue = useMemo(() => new Set(db.customers.filter(c => c.due > 0 && customerAgeing(db, c.id, now).oldestDays >= db.settings.khata.overdueDays).map(c => c.id)), [db]); // eslint-disable-line react-hooks/exhaustive-deps
  const s = toAsciiDigits(q).trim().toLowerCase();
  const rows = db.customers
    .filter(c => !s || `${c.nameEn} ${c.nameBn ?? ""} ${c.phone} ${(c.tags ?? []).join(" ")}`.toLowerCase().includes(s))
    .filter(c => filter === "all" || (filter === "due" ? c.due > 0 : filter === "advance" ? c.due < 0 : overdue.has(c.id)))
    .filter(c => group === "all" || (group === "none" ? !c.groupId : c.groupId === group))
    .sort((a, b) => b.due - a.due || (last.get(b.id) ?? "").localeCompare(last.get(a.id) ?? ""));
  const groupName = (id?: string | null) => { const g = db.customerGroups.find(x => x.id === id); return g ? (bn ? g.nameBn : g.name) : null; };
  const name = (c: Customer) => (bn && c.nameBn ? c.nameBn : c.nameEn);
  const totalDue = db.customers.reduce((t, c) => t + Math.max(0, c.due), 0);

  const exportList = async (format: "csv" | "pdf" | "xlsx") => {
    await exportTables(format, "customers", [{
      title: "Customers", subtitle: `${rows.length} customers`,
      columns: [{ header: "Name" }, { header: "Phone" }, { header: "Group" }, { header: "Due", align: "right", money: true }, { header: "Points", align: "right" }, { header: "Last purchase" }],
      rows: rows.map(c => [c.nameEn, c.phone, groupName(c.groupId) ?? "", c.due, c.loyaltyPoints, last.get(c.id)?.slice(0, 10) ?? ""]),
      totals: ["Total", "", "", rows.reduce((t, c) => t + c.due, 0), rows.reduce((t, c) => t + c.loyaltyPoints, 0), ""],
    }], { kicker: "Customers", now });
  };

  const columns: Column<Customer>[] = [
    { key: "n", header: tr("Customer", "গ্রাহক"), render: c => (
      <span className="flex items-center gap-3"><Avatar src={c.avatar} name={c.nameEn} size={32} />
        <span className="min-w-0"><span className="block truncate font-semibold text-black">{name(c)}</span>{(c.tags?.length ?? 0) > 0 && <span className="block truncate text-[12px] text-neutral-500">{c.tags!.join(", ")}</span>}</span>
      </span>
    ) },
    { key: "p", header: tr("Phone", "ফোন"), render: c => <span className="tabular-nums text-neutral-700">{c.phone}</span> },
    { key: "g", header: tr("Group", "গ্রুপ"), hideMd: true, render: c => (groupName(c.groupId) ? <StatusBadge tone="brand" dot={false}>{groupName(c.groupId)}</StatusBadge> : <span className="text-neutral-400">—</span>) },
    { key: "l", header: tr("Last purchase", "শেষ কেনা"), hideMd: true, render: c => <span className="text-neutral-600">{last.get(c.id) ? relTime(last.get(c.id)!, now, bn, num) : "—"}</span> },
    ...(can("promo.loyalty") ? [{ key: "pt", header: tr("Points", "পয়েন্ট"), align: "right" as const, hideMd: true, render: (c: Customer) => <span className="tabular-nums">{num(c.loyaltyPoints)}</span> }] : []),
    { key: "d", header: tr("Due", "বাকি"), align: "right", render: c => (
      <span className="flex items-center justify-end gap-2">{overdue.has(c.id) && <StatusBadge tone="danger">{tr("Overdue", "মেয়াদোত্তীর্ণ")}</StatusBadge>}<BalanceText paisa={c.due} /></span>
    ) },
  ];

  return (
    <Page title={tr("Customers", "গ্রাহক")} subtitle={tr("Everyone who buys from you, what they owe and what they've earned", "আপনার ক্রেতারা, তাদের বাকি ও পয়েন্ট")}
      actions={<>
        {can("reports.export") && <ExportMenu onExport={exportList} />}
        {can("customers.groups") && <Button variant="secondary" icon="layers" disabled={!writable} onClick={() => setGroupsOpen(true)}>{tr("Groups", "গ্রুপ")}</Button>}
        {can("khata.core") && <Button variant="secondary" icon="book" onClick={() => go("khata")}>{tr("Khata", "খাতা")}</Button>}
        <Button icon="userPlus" disabled={!writable} onClick={() => setForm(null)}>{tr("Add customer", "গ্রাহক যোগ")}</Button>
      </>}>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label={tr("Customers", "গ্রাহক")} value={num(db.customers.length)} icon="customers" />
        <StatCard label={tr("You will get", "পাবেন")} value={money(totalDue)} icon="book" sub={tr(`${db.customers.filter(c => c.due > 0).length} owe you`, `${num(db.customers.filter(c => c.due > 0).length)} জনের বাকি`)} />
        <StatCard label={tr("Overdue", "মেয়াদোত্তীর্ণ")} value={num(overdue.size)} icon="alertCircle" sub={tr(`older than ${db.settings.khata.overdueDays} days`, `${num(db.settings.khata.overdueDays)} দিনের বেশি`)} trend={overdue.size ? "down" : undefined} />
        <StatCard label={tr("Groups", "গ্রুপ")} value={num(db.customerGroups.length)} icon="layers" />
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <SearchBox value={q} onChange={setQ} placeholder={tr("Name, phone or tag", "নাম, ফোন বা ট্যাগ")} />
        <FilterSelect label={tr("Show", "দেখান")} value={filter} onChange={v => setFilter(v as Filter)} options={[
          { value: "all", label: tr("All customers", "সব গ্রাহক") }, { value: "due", label: tr("Has due", "বাকি আছে") },
          { value: "overdue", label: tr("Overdue", "মেয়াদোত্তীর্ণ") }, { value: "advance", label: tr("Paid in advance", "অগ্রিম") },
        ]} />
        {db.customerGroups.length > 0 && <FilterSelect label={tr("Group", "গ্রুপ")} value={group} onChange={setGroup} options={[{ value: "all", label: tr("All groups", "সব গ্রুপ") }, { value: "none", label: tr("No group", "গ্রুপ নেই") }, ...db.customerGroups.map(g => ({ value: g.id, label: bn ? g.nameBn : g.name }))]} />}
        <span className="ml-auto text-[12.5px] text-neutral-500">{num(rows.length)} {tr("customers", "গ্রাহক")}</span>
      </div>
      <DataView rows={rows} columns={columns} rowKey={c => c.id} onRowClick={c => go(`customers/${c.id}`)}
        empty={<EmptyState icon="customers" title={tr("No customers match", "কোনো গ্রাহক মেলেনি")} action={writable ? <Button icon="userPlus" onClick={() => setForm(null)}>{tr("Add customer", "গ্রাহক যোগ")}</Button> : undefined} />}
        renderCard={c => (
          <div className="flex items-center gap-3">
            <Avatar src={c.avatar} name={c.nameEn} size={40} />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[14px] font-semibold text-black">{name(c)}</span>
              <span className="block truncate text-[12px] text-neutral-500">{c.phone}{groupName(c.groupId) ? ` · ${groupName(c.groupId)}` : ""}{last.get(c.id) ? ` · ${relTime(last.get(c.id)!, now, bn, num)}` : ""}</span>
            </span>
            <span className="shrink-0 text-right"><BalanceText paisa={c.due} className="block text-[14px]" />{overdue.has(c.id) && <span className="text-[11px] font-semibold text-red-600">{tr("Overdue", "মেয়াদোত্তীর্ণ")}</span>}</span>
          </div>
        )} />
      {groupsOpen && <GroupsDialog onClose={() => setGroupsOpen(false)} />}
      <CustomerForm customer={form} onClose={() => setForm(undefined)} onSaved={c => go(`customers/${c.id}`)} />
    </Page>
  );
}

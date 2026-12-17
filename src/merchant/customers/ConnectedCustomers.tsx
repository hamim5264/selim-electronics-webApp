// The customer list of a connected shop: searched, filtered and paged on the server.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { CustomerPage, CustomerStats, CustomerView } from "@devengine/contracts/customers";
import { useEntitlement } from "../../entitlements";
import { errorText } from "../../data/shop/actions";
import { shopApi } from "../../data/shop/connected";
import { toCustomer } from "../../data/shop/serverViews";
import { useShop, useShopTenant } from "../../data/shop/store";
import { overdueCustomers } from "../../data/shop/ledger";
import type { Customer } from "../../data/shop/types";
import { useKhataOverview } from "../../data/shop/useMoney";
import { useLocale } from "../../i18n";
import { exportTables } from "../../workspace/export";
import { relTime } from "../../workspace/kit";
import Avatar from "../../ui/Avatar";
import Button from "../../ui/Button";
import DataView, { type Column } from "../../ui/DataView";
import { StatCard, StatusBadge } from "../../ui/Display";
import { EmptyState } from "../../ui/States";
import { useToast } from "../../ui/Toast";
import { useCan } from "../access";
import { ExportMenu, FilterSelect, Page, SearchBox, useMerchantNav } from "../kit";
import { BalanceText } from "../money/shared";
import CustomerForm from "./CustomerForm";
import GroupsDialog from "./Groups";

type Show = "all" | "owing" | "advance" | "removed";
type Row = Customer & { stats: CustomerStats; archived: boolean };
const toRow = (tenantId: string, c: CustomerView & { stats: CustomerStats }): Row => ({ ...toCustomer(tenantId, c), stats: c.stats, archived: !!c.archivedAt });
const EXPORT_MAX = 10_000;

export default function ConnectedCustomers() {
  const { tr, bn, money, num } = useLocale();
  const t = useShopTenant();
  const { go } = useMerchantNav();
  const can = useCan();
  const toast = useToast();
  const plan = useEntitlement();
  const db = useShop(d => d);
  const seesKhata = plan.can("khata.core") && can("khata.view"), points = plan.can("promo.loyalty");
  const overview = useKhataOverview(seesKhata); // how old each due is
  const [q, setQ] = useState("");
  const [show, setShow] = useState<Show>("all");
  const [group, setGroup] = useState("all");
  const [groupsOpen, setGroupsOpen] = useState(false);
  const [form, setForm] = useState<Customer | null | undefined>(undefined);
  const [state, setState] = useState<{ rows?: Row[]; next: string | null; loading: boolean; error: string }>({ next: null, loading: true, error: "" });
  const turn = useRef(0);
  const path = useCallback((limit: number, cursor: string | null) => `/customers?${new URLSearchParams({ limit: String(limit), archived: show === "removed" ? "yes" : "no", ...(show === "owing" || show === "advance" ? { balance: show, sort: "due" } : {}), ...(group !== "all" ? { groupId: group } : {}), ...(q.trim() ? { q: q.trim() } : {}), ...(cursor ? { cursor } : {}) })}`, [q, show, group]);
  const get = useCallback(async (cursor: string | null) => {
    const mine = ++turn.current;
    setState(s => ({ ...s, loading: true, error: "" }));
    try {
      const page = await shopApi<CustomerPage>(t, "GET", path(50, cursor));
      if (mine === turn.current) setState(s => ({ rows: [...(cursor ? s.rows ?? [] : []), ...page.items.map(c => toRow(t.id, c))], next: page.nextCursor, loading: false, error: "" }));
    } catch (e) {
      if (mine === turn.current) setState(s => ({ ...s, loading: false, error: errorText(e) }));
    }
  }, [t, path]);
  useEffect(() => {
    const id = setTimeout(() => void get(null), 250);
    return () => { clearTimeout(id); turn.current++; };
  }, [get]);
  // what changed since the list came (a payment, an edit) shows at once; somebody new has their own page
  const live = useMemo(() => new Map(db.customers.map(c => [c.id, c])), [db.customers]);
  const rows = state.rows?.map(r => (r.archived ? r : { ...r, ...live.get(r.id) }));
  const overdue = useMemo(() => new Set(seesKhata && overview.ready ? overdueCustomers(db, new Date()).map(o => o.customer.id) : []), [db, seesKhata, overview.ready]);
  const owing = db.customers.filter(c => c.due > 0);
  const groupName = (id?: string | null) => { const g = db.customerGroups.find(x => x.id === id); return g ? (bn ? g.nameBn : g.name) : null; };

  const name = (c: Customer) => (bn && c.nameBn ? c.nameBn : c.nameEn);
  const last = (c: Row) => (c.stats.lastSaleAt ? relTime(c.stats.lastSaleAt, new Date(), bn, num) : "—");
  const onExport = async (format: "csv" | "pdf" | "xlsx") => {
    try {
      const rows: Row[] = [];
      let cursor: string | null = null;
      do {
        const page: CustomerPage = await shopApi<CustomerPage>(t, "GET", path(500, cursor));
        rows.push(...page.items.map(c => toRow(t.id, c)));
        cursor = page.nextCursor;
      } while (cursor && rows.length < EXPORT_MAX);
      await exportTables(format, "customers", [{
        title: "Customers", subtitle: `${rows.length} customers`,
        columns: [{ header: "Name" }, { header: "Phone" }, { header: "Group" }, { header: "Tags" }, { header: "Due", align: "right", money: true }, { header: "Points", align: "right" }, { header: "Invoices", align: "right" }, { header: "Spent", align: "right", money: true }, { header: "Last purchase" }],
        rows: rows.map(c => [c.nameEn, c.phone, groupName(c.groupId) ?? "", (c.tags ?? []).join(", "), c.due, c.loyaltyPoints, c.stats.salesCount, c.stats.spent, c.stats.lastSaleAt?.slice(0, 10) ?? ""]),
        totals: ["Total", "", "", "", rows.reduce((s, c) => s + c.due, 0), rows.reduce((s, c) => s + c.loyaltyPoints, 0), rows.reduce((s, c) => s + c.stats.salesCount, 0), rows.reduce((s, c) => s + c.stats.spent, 0), ""],
      }], { kicker: "Customers", now: new Date() });
    } catch (e) { toast(errorText(e), "error"); }
  };

  const columns: Column<Row>[] = [
    { key: "n", header: tr("Customer", "গ্রাহক"), render: c => (
      <span className="flex items-center gap-3"><Avatar src={c.avatar} name={c.nameEn} size={32} />
        <span className="min-w-0"><span className="block truncate font-semibold text-black">{name(c)}</span>{(c.tags?.length ?? 0) > 0 && <span className="block truncate text-[12px] text-neutral-500">{c.tags!.join(", ")}</span>}</span>
      </span>
    ) },
    { key: "p", header: tr("Phone", "ফোন"), render: c => <span className="tabular-nums text-neutral-700">{c.phone.replace("+880", "0")}</span> },
    { key: "g", header: tr("Group", "গ্রুপ"), hideMd: true, render: c => (groupName(c.groupId) ? <StatusBadge tone="brand" dot={false}>{groupName(c.groupId)}</StatusBadge> : <span className="text-neutral-400">—</span>) },
    { key: "i", header: tr("Invoices", "চালান"), align: "right", hideMd: true, render: c => <span className="tabular-nums">{num(c.stats.salesCount)}</span> },
    { key: "l", header: tr("Last purchase", "শেষ কেনা"), hideMd: true, render: c => <span className="text-neutral-600">{last(c)}</span> },
    { key: "s", header: tr("Spent", "মোট কেনা"), align: "right", hideMd: true, render: c => <span className="tabular-nums">{money(c.stats.spent)}</span> },
    ...(points ? [{ key: "pt", header: tr("Points", "পয়েন্ট"), align: "right" as const, hideMd: true, render: (c: Row) => <span className="tabular-nums">{num(c.loyaltyPoints)}</span> }] : []),
    { key: "d", header: tr("Due", "বাকি"), align: "right", render: c => (
      <span className="flex items-center justify-end gap-2">{overdue.has(c.id) && <StatusBadge tone="danger">{tr("Overdue", "মেয়াদোত্তীর্ণ")}</StatusBadge>}<BalanceText paisa={c.due} /></span>
    ) },
  ];
  const add = can("customers.create", { write: true });
  const filtered = !!q || show !== "all" || group !== "all";
  return (
    <Page title={tr("Customers", "গ্রাহক")} subtitle={tr("Everyone who buys from you, what they owe and what they've earned", "আপনার ক্রেতারা, তাদের বাকি ও পয়েন্ট")}
      actions={<>
        {plan.can("reports.export") && can("export.data") && <ExportMenu onExport={onExport} disabled={!state.rows?.length} />}
        {plan.can("customers.groups") && can("customers.edit", { write: true }) && <Button variant="secondary" icon="layers" onClick={() => setGroupsOpen(true)}>{tr("Groups", "গ্রুপ")}</Button>}
        {seesKhata && <Button variant="secondary" icon="book" onClick={() => go("khata")}>{tr("Khata", "খাতা")}</Button>}
        {add && <Button icon="userPlus" onClick={() => setForm(null)}>{tr("Add customer", "গ্রাহক যোগ")}</Button>}
      </>}>
      <div className={`grid grid-cols-2 gap-3 ${seesKhata ? "lg:grid-cols-4" : ""}`}>
        <StatCard label={tr("Customers", "গ্রাহক")} value={num(db.customers.length)} icon="customers" />
        {seesKhata && <StatCard label={tr("You will get", "পাবেন")} value={money(owing.reduce((s, c) => s + c.due, 0))} icon="book" sub={tr(`${owing.length} owe you`, `${num(owing.length)} জনের বাকি`)} />}
        {seesKhata && <StatCard label={tr("Overdue", "মেয়াদোত্তীর্ণ")} value={overview.ready ? num(overdue.size) : "—"} icon="alertCircle" sub={tr(`older than ${db.settings.khata.overdueDays} days`, `${num(db.settings.khata.overdueDays)} দিনের বেশি`)} trend={overdue.size ? "down" : undefined} />}
        <StatCard label={tr("Groups", "গ্রুপ")} value={num(db.customerGroups.length)} icon="layers" />
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <SearchBox value={q} onChange={setQ} placeholder={tr("Name, phone or tag", "নাম, ফোন বা ট্যাগ")} />
        <FilterSelect label={tr("Show", "দেখান")} value={show} onChange={v => setShow(v as Show)} options={[{ value: "all", label: tr("All customers", "সব গ্রাহক") }, { value: "owing", label: tr("Has due", "বাকি আছে") }, { value: "advance", label: tr("Paid in advance", "অগ্রিম") }, { value: "removed", label: tr("Removed", "সরানো") }]} />
        {db.customerGroups.length > 0 && <FilterSelect label={tr("Group", "গ্রুপ")} value={group} onChange={setGroup} options={[{ value: "all", label: tr("All groups", "সব গ্রুপ") }, ...db.customerGroups.map(g => ({ value: g.id, label: bn ? g.nameBn : g.name }))]} />}
      </div>
      <DataView rows={rows} loading={state.loading} error={state.rows?.length ? null : state.error || null} onRetry={() => void get(null)} columns={columns} rowKey={c => c.id} onRowClick={c => go(`customers/${c.id}`)}
        empty={<EmptyState icon="customers" title={filtered ? tr("No customers match", "কোনো গ্রাহক মেলেনি") : tr("No customers yet", "এখনো কোনো গ্রাহক নেই")} body={filtered ? undefined : tr("Add them here, or at the till while you sell.", "এখানে যোগ করুন, অথবা বিক্রির সময় ক্যাশ কাউন্টারে।")} action={add && !filtered ? <Button icon="userPlus" onClick={() => setForm(null)}>{tr("Add customer", "গ্রাহক যোগ")}</Button> : undefined} />}
        renderCard={c => (
          <div className="flex items-center gap-3">
            <Avatar src={c.avatar} name={c.nameEn} size={40} />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[14px] font-semibold text-black">{name(c)}</span>
              <span className="block truncate text-[12px] text-neutral-500">{c.phone.replace("+880", "0")}{groupName(c.groupId) ? ` · ${groupName(c.groupId)}` : ""} · {last(c)}</span>
            </span>
            <span className="shrink-0 text-right"><BalanceText paisa={c.due} className="block text-[14px]" />{overdue.has(c.id) && <span className="text-[11px] font-semibold text-red-600">{tr("Overdue", "মেয়াদোত্তীর্ণ")}</span>}</span>
          </div>
        )} />
      {state.error && !!state.rows?.length && <p role="alert" className="text-[13px] text-red-600">{state.error}</p>}
      {state.next && !state.loading && <div className="flex justify-center"><Button variant="secondary" onClick={() => void get(state.next)}>{tr("Show more", "আরও দেখান")}</Button></div>}
      {groupsOpen && <GroupsDialog onClose={() => setGroupsOpen(false)} />}
      <CustomerForm customer={form} onClose={() => setForm(undefined)} onSaved={c => go(`customers/${c.id}`)} />
    </Page>
  );
}

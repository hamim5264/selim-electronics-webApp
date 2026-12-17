// /workspace/audit: every platform action with before/after, filters and CSV export.
import { useEffect, useState } from "react";
import { connected, errorText, useWsDb, wsNow } from "../wsData";
import type { AuditCategory, AuditEntry } from "../../data/types";
import { useLocale } from "../../i18n";
import Button from "../../ui/Button";
import { PageHeader, StatusBadge } from "../../ui/Display";
import Icon from "../../ui/Icon";
import Sheet from "../../ui/Sheet";
import { Card, ExportMenu, FilterSelect, KV, SearchBox, relTime } from "../kit";
import { downloadCsv, exportTables, type ExportFormat } from "../export";
import { EXPORT_MAX, allAudit, useAuditLog, type AuditFilter } from "../connected/auditLog";
import { ErrorState } from "../../ui/States";
import { useToast } from "../../ui/Toast";

const CATS: AuditCategory[] = ["plan", "catalogue", "addon", "tenant", "lifecycle", "override", "billing", "coupon", "flag", "announcement", "support", "application", "settings", "team", "content", "auth"];

function Json({ value }: { value: unknown }) {
  if (value === undefined || value === null) return <div className="rounded-xl bg-neutral-50 p-3 text-[12px] text-neutral-400">—</div>;
  return <pre className="max-h-64 overflow-auto rounded-xl bg-[#0a0a0a] p-3 font-mono text-[11.5px] leading-relaxed text-neutral-200">{JSON.stringify(value, null, 2)}</pre>;
}

export function AuditList({ entries, onOpen }: { entries: AuditEntry[]; onOpen?: (e: AuditEntry) => void }) {
  const [open, setOpen] = useState<AuditEntry | null>(null);
  const { date } = useLocale();
  const now = wsNow();
  const pick = onOpen ?? setOpen;
  return (
    <>
      <ul className="divide-y divide-neutral-100">
        {entries.length === 0 && <li className="p-5 text-[13px] text-neutral-500">No activity yet.</li>}
        {entries.map(e => (
          <li key={e.id}>
            <button onClick={() => pick(e)} className="flex w-full items-start gap-3 px-4 py-3 text-left hover:bg-neutral-50 sm:px-5">
              <span className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${e.emergency ? "bg-red-50 text-red-600" : e.actorKind === "system" ? "bg-neutral-100 text-neutral-500" : "bg-cyan-50 text-cyan-800"}`}>
                <Icon name={e.emergency ? "alertCircle" : e.actorKind === "system" ? "zap" : "user"} size={13} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-[13px] text-black"><b>{e.actor}</b> · {e.action}</span>
                <span className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[11.5px] text-neutral-500">
                  <span className="rounded bg-neutral-100 px-1.5 font-semibold uppercase tracking-wide text-neutral-600">{e.category}</span>
                  <span className="truncate">{e.target}</span>
                  <span title={date(e.at, true)}>{relTime(e.at, now)}</span>
                  {e.reason && <span className="truncate italic">"{e.reason}"</span>}
                </span>
              </span>
            </button>
          </li>
        ))}
      </ul>
      {!onOpen && <AuditDrawer entry={open} onClose={() => setOpen(null)} />}
    </>
  );
}

export function AuditDrawer({ entry, onClose }: { entry: AuditEntry | null; onClose: () => void }) {
  const { date } = useLocale();
  const tenants = useWsDb(d => d.tenants);
  if (!entry) return null;
  return (
    <Sheet open onClose={onClose} title="Audit entry" width={520}>
      <div className="space-y-4">
        {entry.emergency && <StatusBadge tone="danger">Emergency access</StatusBadge>}
        <p className="text-[14px] font-semibold text-black">{entry.action}</p>
        <div className="divide-y divide-neutral-100">
          <KV k="When" v={date(entry.at, true)} />
          <KV k="Actor" v={`${entry.actor} (${entry.actorKind})`} />
          <KV k="Category" v={entry.category} />
          <KV k="Target" v={entry.target} />
          {entry.tenantId && <KV k="Shop" v={tenants.find(t => t.id === entry.tenantId)?.name ?? entry.tenantId} />}
          {entry.reason && <KV k="Reason" v={entry.reason} />}
          <KV k="Entry id" v={<code className="text-[11.5px]">{entry.id}</code>} />
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          {!connected && <div><div className="mb-1 text-[12px] font-semibold text-neutral-500">Before</div><Json value={entry.before} /></div>}
          <div className={connected ? "sm:col-span-2" : ""}><div className="mb-1 text-[12px] font-semibold text-neutral-500">{connected ? "Details" : "After"}</div><Json value={entry.after} /></div>
        </div>
        <p className="text-[12px] text-neutral-500">Audit entries are append-only. Nobody, including owners, can edit or delete them.</p>
      </div>
    </Sheet>
  );
}

type Filters = { q: string; cat: string; actor: string; shop: string; range: string };

/** CSV keeps the full details; the PDF is the readable trail. */
function exportAudit(f: ExportFormat, rows: AuditEntry[], x: Filters & { actorName: string }, tenants: { id: string; name: string }[]) {
  const now = wsNow(), name = `devengine-audit-${now.toISOString().slice(0, 10)}`;
  const shopName = (id?: string | null) => tenants.find(t => t.id === id)?.name ?? "";
  const json = (v: unknown) => (v === undefined || v === null ? "" : JSON.stringify(v));
  const values = connected ? ["Details"] : ["Before", "After"];
  if (f === "csv") return downloadCsv(`${name}.csv`, [["At", "Actor", "Kind", "Category", "Action", "Target", "Shop", "Reason", "Emergency", ...values], ...rows.map(a => [a.at, a.actor, a.actorKind, a.category, a.action, a.target, shopName(a.tenantId), a.reason ?? "", a.emergency ? "yes" : "", ...(connected ? [json(a.after)] : [json(a.before), json(a.after)])])]);
  const filters = [x.cat !== "all" && x.cat, x.actor !== "all" && x.actorName, x.shop !== "all" && shopName(x.shop), x.range !== "all" && `last ${x.range} day${x.range === "1" ? "" : "s"}`, x.q && `"${x.q}"`].filter(Boolean).join(" · ");
  return exportTables("pdf", name, [{
    title: "Audit log",
    subtitle: filters ? `Filtered by ${filters}` : "All entries",
    summary: [["Entries", String(rows.length)], ["Actors", String(new Set(rows.map(a => a.actor)).size)], ["Emergency", String(rows.filter(a => a.emergency).length)], ["Shops touched", String(new Set(rows.map(a => a.tenantId).filter(Boolean)).size)]],
    columns: [{ header: "When", width: 30 }, { header: "Actor", width: 34 }, { header: "Category", width: 27 }, { header: "Action", width: 42 }, { header: "Target" }, { header: "Shop" }, { header: "Reason" }],
    rows: rows.map(a => [new Date(a.at).toLocaleString("en-GB", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }), a.actor, a.category, `${a.action}${a.emergency ? " (EMERGENCY)" : ""}`, a.target, shopName(a.tenantId), a.reason ?? ""]),
    note: `${connected ? "Details are" : "Before/after values are"} included in the CSV export.`,
  }], { kicker: "Audit", now, landscape: true });
}

function FilterBar({ x, set, actors }: { x: Filters; set: (p: Partial<Filters>) => void; actors: { value: string; label: string }[] }) {
  const tenants = useWsDb(d => d.tenants);
  return (
    <div className="flex flex-wrap gap-2">
      <SearchBox value={x.q} onChange={q => set({ q })} placeholder={connected ? "Search action, person, shop, reason" : "Search action, target, reason"} />
      <FilterSelect label="Category" value={x.cat} onChange={cat => set({ cat })} options={[{ value: "all", label: "All categories" }, ...CATS.filter(c => !connected || c !== "content").map(c => ({ value: c, label: c }))]} />
      <FilterSelect label="Actor" value={x.actor} onChange={actor => set({ actor })} options={[{ value: "all", label: "Anyone" }, ...actors]} />
      <FilterSelect label="Shop" value={x.shop} onChange={shop => set({ shop })} options={[{ value: "all", label: "All shops" }, ...tenants.map(t => ({ value: t.id, label: t.name }))]} />
      <FilterSelect label="Date" value={x.range} onChange={range => set({ range })} options={[{ value: "all", label: "Any time" }, { value: "1", label: "Last 24 hours" }, { value: "7", label: "Last 7 days" }, { value: "30", label: "Last 30 days" }, ...(connected ? [{ value: "365", label: "Last 12 months" }] : [])]} />
    </div>
  );
}
const START: Filters = { q: "", cat: "all", actor: "all", shop: "all", range: "all" };

/** API mode: the server filters and pages, so the log is complete however old it gets. */
function ServerAudit() {
  const tenants = useWsDb(d => d.tenants), members = useWsDb(d => d.platform.members), toast = useToast();
  const [x, setX] = useState(START);
  const [filter, setFilter] = useState<AuditFilter>({});
  // typing waits a moment; the start of a date range stays put while pages are loaded
  useEffect(() => {
    const id = setTimeout(() => setFilter({
      q: x.q.trim() || undefined, group: x.cat === "all" ? undefined : x.cat, actor: x.actor === "all" ? undefined : x.actor, tenantId: x.shop === "all" ? undefined : x.shop,
      from: x.range === "all" ? undefined : new Date(Date.now() - Number(x.range) * 86400000).toISOString(),
    }), 250);
    return () => clearTimeout(id);
  }, [x]);
  const log = useAuditLog(filter);
  const actors = [...members.map(m => ({ value: m.id, label: m.name })), { value: "shop", label: "Shop owners and staff" }, { value: "system", label: "System" }];
  return (
    <div className="space-y-4">
      <PageHeader eyebrow="Admin" title="Audit log" subtitle={log.total === null ? undefined : `${log.total.toLocaleString("en-IN")} ${log.total === 1 ? "entry" : "entries"}`} actions={
        <ExportMenu disabled={!log.total} onExport={async f => {
          try {
            const rows = await allAudit(filter);
            await exportAudit(f, rows, { ...x, actorName: actors.find(a => a.value === x.actor)?.label ?? "" }, tenants);
            if (log.total && log.total > EXPORT_MAX) toast(`Only the newest ${EXPORT_MAX.toLocaleString("en-IN")} are in the file. Narrow the filters for older ones.`, "info");
          } catch (e) { toast(errorText(e), "error"); }
        }} />
      } />
      <FilterBar x={x} set={p => setX({ ...x, ...p })} actors={actors} />
      <Card pad={false}>
        {log.error && !log.items.length ? <div className="p-4"><ErrorState message={log.error} onRetry={log.reload} /></div>
          : log.loading && !log.items.length ? <div className="flex h-40 items-center justify-center"><span className="h-7 w-7 animate-spin rounded-full border-2 border-black border-t-brand" /></div>
          : <div className={log.loading ? "opacity-60" : ""}><AuditList entries={log.items} /></div>}
        {log.next && <div className="border-t border-neutral-100 p-3 text-center"><Button variant="secondary" loading={log.loading} onClick={log.more}>Show older</Button></div>}
      </Card>
    </div>
  );
}

function MockAudit() {
  const audit = useWsDb(d => d.platform.audit), tenants = useWsDb(d => d.tenants);
  const [x, setX] = useState(START);
  const now = wsNow();
  const rows = audit.filter(a =>
    (x.cat === "all" || a.category === x.cat) && (x.actor === "all" || a.actor === x.actor) && (x.shop === "all" || a.tenantId === x.shop) &&
    (x.range === "all" || now.getTime() - new Date(a.at).getTime() < Number(x.range) * 86400000) &&
    `${a.action} ${a.target} ${a.reason ?? ""}`.toLowerCase().includes(x.q.toLowerCase()),
  );
  return (
    <div className="space-y-4">
      <PageHeader eyebrow="Admin" title="Audit log" subtitle={`${rows.length} of ${audit.length} entries`} actions={<ExportMenu onExport={f => exportAudit(f, rows, { ...x, actorName: x.actor }, tenants)} />} />
      <FilterBar x={x} set={p => setX({ ...x, ...p })} actors={[...new Set(audit.map(a => a.actor))].sort().map(a => ({ value: a, label: a }))} />
      <Card pad={false}><AuditList entries={rows} /></Card>
    </div>
  );
}

export default connected ? ServerAudit : MockAudit;

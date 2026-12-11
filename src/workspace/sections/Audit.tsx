// /workspace/audit: every platform action with before/after, filters and CSV export.
import { useState } from "react";
import { mockNow } from "../../data/mock/store";
import { useWsDb } from "../wsData";
import type { AuditCategory, AuditEntry } from "../../data/types";
import { useLocale } from "../../i18n";
import Button from "../../ui/Button";
import { PageHeader, StatusBadge } from "../../ui/Display";
import Icon from "../../ui/Icon";
import Sheet from "../../ui/Sheet";
import { Card, ExportMenu, FilterSelect, KV, SearchBox, relTime } from "../kit";
import { downloadCsv, exportTables } from "../export";

const CATS: AuditCategory[] = ["plan", "catalogue", "addon", "tenant", "lifecycle", "override", "billing", "coupon", "flag", "announcement", "support", "application", "settings", "team", "content", "auth"];

function Json({ value }: { value: unknown }) {
  if (value === undefined || value === null) return <div className="rounded-xl bg-neutral-50 p-3 text-[12px] text-neutral-400">—</div>;
  return <pre className="max-h-64 overflow-auto rounded-xl bg-[#0a0a0a] p-3 font-mono text-[11.5px] leading-relaxed text-neutral-200">{JSON.stringify(value, null, 2)}</pre>;
}

export function AuditList({ entries, onOpen }: { entries: AuditEntry[]; onOpen?: (e: AuditEntry) => void }) {
  const [open, setOpen] = useState<AuditEntry | null>(null);
  const { date } = useLocale();
  const now = mockNow();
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
          <div><div className="mb-1 text-[12px] font-semibold text-neutral-500">Before</div><Json value={entry.before} /></div>
          <div><div className="mb-1 text-[12px] font-semibold text-neutral-500">After</div><Json value={entry.after} /></div>
        </div>
        <p className="text-[12px] text-neutral-500">Audit entries are append-only. Nobody, including owners, can edit or delete them.</p>
      </div>
    </Sheet>
  );
}

export default function Audit() {
  const audit = useWsDb(d => d.platform.audit);
  const tenants = useWsDb(d => d.tenants);
  const [q, setQ] = useState("");
  const [cat, setCat] = useState("all");
  const [actor, setActor] = useState("all");
  const [shop, setShop] = useState("all");
  const [range, setRange] = useState("all");
  const now = mockNow();
  const actors = [...new Set(audit.map(a => a.actor))].sort();
  const rows = audit.filter(a =>
    (cat === "all" || a.category === cat) && (actor === "all" || a.actor === actor) && (shop === "all" || a.tenantId === shop) &&
    (range === "all" || now.getTime() - new Date(a.at).getTime() < Number(range) * 86400000) &&
    `${a.action} ${a.target} ${a.reason ?? ""}`.toLowerCase().includes(q.toLowerCase()),
  );
  return (
    <div className="space-y-4">
      <PageHeader eyebrow="Admin" title="Audit log" subtitle={`${rows.length} of ${audit.length} entries`} actions={
        <ExportMenu onExport={f => {
          const name = `devengine-audit-${now.toISOString().slice(0, 10)}`;
          const shopName = (id?: string | null) => tenants.find(t => t.id === id)?.name ?? "";
          const json = (v: unknown) => (v === undefined ? "" : JSON.stringify(v));
          // CSV keeps the full before/after JSON; the PDF is the readable trail.
          if (f === "csv") return downloadCsv(`${name}.csv`, [["At", "Actor", "Kind", "Category", "Action", "Target", "Shop", "Reason", "Emergency", "Before", "After"], ...rows.map(a => [a.at, a.actor, a.actorKind, a.category, a.action, a.target, shopName(a.tenantId), a.reason ?? "", a.emergency ? "yes" : "", json(a.before), json(a.after)])]);
          const filters = [cat !== "all" && cat, actor !== "all" && actor, shop !== "all" && shopName(shop), range !== "all" && `last ${range} day${range === "1" ? "" : "s"}`, q && `"${q}"`].filter(Boolean).join(" · ");
          return exportTables("pdf", name, [{
            title: "Audit log",
            subtitle: filters ? `Filtered by ${filters}` : "All entries",
            summary: [["Entries", String(rows.length)], ["Actors", String(new Set(rows.map(a => a.actor)).size)], ["Emergency", String(rows.filter(a => a.emergency).length)], ["Shops touched", String(new Set(rows.map(a => a.tenantId).filter(Boolean)).size)]],
            columns: [{ header: "When", width: 30 }, { header: "Actor", width: 34 }, { header: "Category", width: 27 }, { header: "Action", width: 42 }, { header: "Target" }, { header: "Shop" }, { header: "Reason" }],
            rows: rows.map(a => [new Date(a.at).toLocaleString("en-GB", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }), a.actor, a.category, `${a.action}${a.emergency ? " (EMERGENCY)" : ""}`, a.target, shopName(a.tenantId), a.reason ?? ""]),
            note: "Before/after values are included in the CSV export.",
          }], { kicker: "Audit", now, landscape: true });
        }} />
      } />
      <div className="flex flex-wrap gap-2">
        <SearchBox value={q} onChange={setQ} placeholder="Search action, target, reason" />
        <FilterSelect label="Category" value={cat} onChange={setCat} options={[{ value: "all", label: "All categories" }, ...CATS.map(c => ({ value: c, label: c }))]} />
        <FilterSelect label="Actor" value={actor} onChange={setActor} options={[{ value: "all", label: "Anyone" }, ...actors.map(a => ({ value: a, label: a }))]} />
        <FilterSelect label="Shop" value={shop} onChange={setShop} options={[{ value: "all", label: "All shops" }, ...tenants.map(t => ({ value: t.id, label: t.name }))]} />
        <FilterSelect label="Date" value={range} onChange={setRange} options={[{ value: "all", label: "Any time" }, { value: "1", label: "Last 24 hours" }, { value: "7", label: "Last 7 days" }, { value: "30", label: "Last 30 days" }]} />
      </div>
      <Card pad={false}><AuditList entries={rows} /></Card>
    </div>
  );
}

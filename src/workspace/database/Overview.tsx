// The database as a whole: how big it is, how it grows, what is used most, and every table.
import { useCallback, useEffect, useMemo, useState } from "react";
import type { DatabaseOverview } from "@devengine/contracts/database";
import { api } from "../../api/client";
import { useLocale } from "../../i18n";
import Button from "../../ui/Button";
import { useConfirm } from "../../ui/Confirm";
import DataView from "../../ui/DataView";
import { StatCard, StatusBadge } from "../../ui/Display";
import { EmptyState, ErrorState } from "../../ui/States";
import { useToast } from "../../ui/Toast";
import { saveFile } from "../export";
import { BarList, Card, FilterSelect, KV, LineChart, SearchBox, relTime, useWs } from "../kit";
import { errorText } from "../wsData";
import { count, plain, size } from "./format";
import { ask, dbFile } from "./pass";

/** "12 Dec" for a day like 2026-12-12. */
export const dayLabel = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });

const FIRST = 25;

export default function Overview() {
  const { go } = useWs(), { date } = useLocale(), toast = useToast(), confirm = useConfirm();
  const [o, setO] = useState<DatabaseOverview | null>(null), [error, setError] = useState<string | null>(null), [busy, setBusy] = useState(false);
  const [q, setQ] = useState(""), [group, setGroup] = useState("all"), [sort, setSort] = useState<"name" | "rows" | "bytes">("bytes"), [all, setAll] = useState(false);
  const load = useCallback(() => api<DatabaseOverview>("GET", "/platform/database", undefined, "platform").then(d => { setO(d); setError(null); }, e => setError(errorText(e))), []);
  useEffect(() => { void load(); }, [load]);
  const tables = useMemo(() => (o?.tables ?? [])
    .filter(t => (group === "all" || t.group === group) && `${t.name} ${plain(t.name)}`.toLowerCase().includes(q.trim().toLowerCase()))
    .sort((a, b) => (sort === "name" ? a.name.localeCompare(b.name) : b[sort] - a[sort] || a.name.localeCompare(b.name))), [o, q, group, sort]);
  if (!o) return error ? <ErrorState message={error} onRetry={() => void load()} /> : <div className="flex h-40 items-center justify-center"><span className="h-7 w-7 animate-spin rounded-full border-2 border-black border-t-brand" /></div>;

  const rows = o.tables.reduce((n, t) => n + t.rows, 0), groups = [...new Set(o.tables.map(t => t.group))].sort();
  const first = o.days[0], grown = first ? o.bytes - first.bytes : 0, writes = o.inserted + o.updated + o.deleted;
  const byGroup = groups.map(g => ({ label: g, value: o.tables.filter(t => t.group === g).reduce((n, t) => n + t.bytes, 0), hint: `${o.tables.filter(t => t.group === g).length} tables` })).sort((a, b) => b.value - a.value);
  const downloadAll = async () => {
    if (!(await ask())) return;
    if (!(await confirm({ title: "Download the whole database?", body: "You get one ZIP with a CSV file for each table, with every shop's customers and sales. Passwords and keys are left out. Keep the file somewhere safe. It is a copy to read, not a backup the server can be restored from.", confirmLabel: "Download" }))) return;
    setBusy(true);
    try {
      saveFile(`devengine-database-${new Date().toISOString().slice(0, 10)}.zip`, await dbFile("export", {}));
      toast("Downloaded");
    } catch (e) { toast(errorText(e), "error"); } finally { setBusy(false); }
  };
  const state = (t: DatabaseOverview["tables"][number]) => t.scope === "closed" ? <StatusBadge tone="dark">Never shown</StatusBadge> : t.changes === "none" ? <StatusBadge tone="neutral">View only</StatusBadge> : t.changes === "some" ? <StatusBadge tone="warning">Limited</StatusBadge> : <StatusBadge tone="success">Editable</StatusBadge>;
  const open = (t: DatabaseOverview["tables"][number]) => { if (t.scope !== "closed") go(`/database/${t.name}`); else toast("These are keys of couriers and payment services. They are never shown.", "error"); };

  return (
    <div className="space-y-4">
      {error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-[13px] font-medium text-red-900">{error}</p>}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Size" value={size(o.bytes)} sub={o.days.length > 1 ? `${grown >= 0 ? "+" : "−"}${size(Math.abs(grown))} since ${dayLabel(first.day)}` : "growth shows from tomorrow"} icon="database" />
        <StatCard label="Rows" value={count(rows)} sub={`about, in ${o.tables.length} tables`} icon="menu" />
        <StatCard label="Connections" value={`${o.connections.used} of ${o.connections.max}`} sub={o.connections.used / o.connections.max > 0.8 ? "nearly full" : "plenty free"} icon="activity" />
        <StatCard label="From memory" value={o.cacheHitPct === null ? "—" : `${o.cacheHitPct}%`} sub={o.cacheHitPct !== null && o.cacheHitPct < 90 ? "low: the server needs more memory" : "of reads, without the disk"} icon="zap" />
      </div>

      <div className="grid gap-4 xl:grid-cols-[1.6fr_1fr]">
        <Card title="Growth" subtitle={o.days.length > 1 ? `Size on each of the last ${o.days.length} days` : "One point a day, from today"}>
          {o.days.length > 1 ? <LineChart points={o.days.map(d => ({ label: dayLabel(d.day), value: d.bytes }))} format={size} /> : <p className="py-10 text-center text-[13px] text-neutral-500">Today's size is saved: {size(o.bytes)}. The line starts tomorrow.</p>}
        </Card>
        <Card title="What takes the space" subtitle="By area"><BarList rows={byGroup.slice(0, 6)} format={size} /></Card>
      </div>

      <div className="grid gap-4 xl:grid-cols-[1fr_1.6fr]">
        <Card title="Use" subtitle={o.since ? `Since ${date(o.since)} (${relTime(o.since, new Date())})` : "Since the database was set up"}>
          <KV k="Rows added" v={count(o.inserted)} />
          <KV k="Rows changed" v={count(o.updated)} />
          <KV k="Rows deleted" v={count(o.deleted)} />
          <KV k="All writes" v={count(writes)} />
          <KV k="Blocked each other" v={o.deadlocks ? `${o.deadlocks} times` : "never"} />
          <KV k="PostgreSQL" v={o.version} />
        </Card>
        <Card title="Slowest work" subtitle="The queries that took the most time in all. Values are never kept." pad={false}>
          {o.slow.length === 0 ? <p className="p-5 text-[13px] text-neutral-500">This server doesn't keep count of its queries.</p> : (
            <ul className="max-h-[320px] divide-y divide-neutral-100 overflow-y-auto">
              {o.slow.map((s, i) => (
                <li key={i} className="px-4 py-2.5 sm:px-5">
                  <div className="flex justify-between gap-3 text-[12px] text-neutral-600"><span>{count(s.calls)} times</span><span className="tabular-nums"><b className="text-black">{s.meanMs < 10 ? s.meanMs.toFixed(1) : Math.round(s.meanMs)} ms</b> each</span></div>
                  <details><summary className="cursor-pointer truncate font-mono text-[11.5px] text-neutral-500">{s.query}</summary><pre className="mt-1 whitespace-pre-wrap break-words font-mono text-[11.5px] text-neutral-700">{s.query}</pre></details>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <div className="flex flex-wrap items-center gap-2 pt-2">
        <SearchBox value={q} onChange={setQ} placeholder="Find a table" />
        <FilterSelect label="Area" value={group} onChange={setGroup} options={[{ value: "all", label: "All areas" }, ...groups.map(g => ({ value: g, label: g }))]} />
        <FilterSelect label="Order" value={sort} onChange={v => setSort(v as typeof sort)} options={[{ value: "bytes", label: "Biggest first" }, { value: "rows", label: "Most rows first" }, { value: "name", label: "By name" }]} />
        <Button className="sm:ml-auto" variant="secondary" icon="arrowDown" loading={busy} onClick={() => void downloadAll()}>Download everything</Button>
      </div>
      <DataView
        rows={all ? tables : tables.slice(0, FIRST)} rowKey={t => t.name} onRowClick={open} error={null}
        empty={<EmptyState icon="search" title="No table like that" body="Try another word." />}
        columns={[
          { key: "n", header: "Table", render: t => <div><div className="font-semibold text-black">{plain(t.name)}</div><div className="font-mono text-[11.5px] text-neutral-500">{t.name}</div></div> },
          { key: "g", header: "Area", hideMd: true, render: t => t.group },
          { key: "r", header: "Rows", align: "right", render: t => count(t.rows) },
          { key: "b", header: "Size", align: "right", render: t => size(t.bytes) },
          { key: "s", header: "Whose", hideMd: true, render: t => (t.scope === "shop" ? "Private to each shop" : t.scope === "all" ? "Open to Super Admin" : "—") },
          { key: "c", header: "Changes", render: state },
        ]}
        renderCard={t => <div className="flex items-center justify-between gap-3"><div className="min-w-0"><div className="truncate font-semibold text-black">{plain(t.name)}</div><div className="text-[12px] text-neutral-500">{count(t.rows)} rows · {size(t.bytes)}</div></div>{state(t)}</div>}
      />
      {tables.length > FIRST && !all && <div className="text-center"><Button variant="secondary" onClick={() => setAll(true)}>Show all {tables.length} tables</Button></div>}
    </div>
  );
}

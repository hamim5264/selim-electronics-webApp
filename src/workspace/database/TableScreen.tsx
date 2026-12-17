// One table: its rows, its structure, what it is connected to and how big it is.
import { useCallback, useEffect, useState } from "react";
import type { TableView } from "@devengine/contracts/database";
import { api } from "../../api/client";
import Button from "../../ui/Button";
import { StatusBadge } from "../../ui/Display";
import Icon from "../../ui/Icon";
import { ErrorState } from "../../ui/States";
import { Card, KV, LineChart, Tabs, useWs } from "../kit";
import { errorText } from "../wsData";
import Connections from "./Connections";
import { count, plain, size } from "./format";
import { dayLabel } from "./Overview";
import Rows from "./Rows";

type Tab = "rows" | "structure" | "connections" | "size";
const TABS: [Tab, string][] = [["rows", "Rows"], ["structure", "Structure"], ["connections", "Connections"], ["size", "Size"]];
const ON_DELETE = { refuse: "stops a delete", delete: "is deleted with it", empty: "is left empty" };

export default function TableScreen({ name, state }: { name: string; state: React.ReactNode }) {
  const { route, go } = useWs();
  const [t, setT] = useState<TableView | null>(null), [error, setError] = useState<string | null>(null);
  const load = useCallback(() => api<TableView>("GET", `/platform/database/tables/${encodeURIComponent(name)}`, undefined, "platform").then(d => { setT(d); setError(null); }, e => setError(errorText(e))), [name]);
  useEffect(() => { void load(); }, [load]);
  const tab = (TABS.some(([k]) => k === route.tab) ? route.tab : "rows") as Tab;
  const back = <button onClick={() => go("/database")} className="inline-flex items-center gap-1 text-[13px] font-semibold text-neutral-500 hover:text-black"><Icon name="chevronLeft" size={15} /> Database</button>;
  if (!t) return <div className="space-y-4">{back}{error ? <ErrorState message={error} onRetry={() => void load()} /> : <div className="flex h-40 items-center justify-center"><span className="h-7 w-7 animate-spin rounded-full border-2 border-black border-t-brand" /></div>}</div>;
  return (
    <div className="space-y-4">
      {back}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <h1 className="truncate text-[22px] font-bold tracking-tight text-black sm:text-[26px]">{plain(name)}</h1>
          <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[12.5px] text-neutral-500"><span className="font-mono">{name}</span>·<span>{t.group}</span>·<span>about {count(t.rows)} rows</span>·<span>{size(t.bytes)}</span></p>
        </div>
        {state}
      </div>
      {t.locked && (
        <div className="flex flex-wrap items-center gap-3 rounded-xl border border-neutral-200 bg-neutral-50 px-4 py-3 text-[13px] text-neutral-700">
          <Icon name="info" size={15} /><span className="min-w-0 flex-1 basis-60">{t.locked}</span>
          {t.screen && <Button size="sm" variant="secondary" onClick={() => go(t.screen!)}>Go there</Button>}
        </div>
      )}
      <Tabs value={tab} onChange={v => go(`/database/${name}/${v}`)} tabs={TABS.map(([value, label]) => ({ value, label }))} />
      {tab === "rows" && <Rows t={t} onChanged={load} />}
      {tab === "structure" && <Structure t={t} />}
      {tab === "connections" && <Connections t={t} />}
      {tab === "size" && <Size t={t} />}
    </div>
  );
}

function Structure({ t }: { t: TableView }) {
  const { go } = useWs();
  return (
    <div className="space-y-4">
      <Card title="Columns" subtitle={`${t.columns.length} columns`} pad={false}>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-left text-[13px]">
            <thead><tr className="border-b border-neutral-200 bg-neutral-50 text-[11px] font-semibold uppercase tracking-[0.08em] text-neutral-500">{["Column", "Type", "Needed", "Starts as", "About"].map(h => <th key={h} className="px-4 py-2.5">{h}</th>)}</tr></thead>
            <tbody>
              {t.columns.map(c => (
                <tr key={c.name} className="border-b border-neutral-100 align-top last:border-0">
                  <td className="px-4 py-2.5 font-mono text-[12.5px] font-semibold text-black">{c.name}</td>
                  <td className="px-4 py-2.5 font-mono text-[12px] text-neutral-600">{c.type.replace("timestamp(3) with time zone", "timestamptz")}</td>
                  <td className="px-4 py-2.5">{c.nullable ? "" : "yes"}</td>
                  <td className="max-w-[180px] break-words px-4 py-2.5 font-mono text-[12px] text-neutral-600">{c.default?.replace(/::[a-z ]+(\[\])?$/, "") ?? ""}</td>
                  <td className="px-4 py-2.5">
                    <div className="flex flex-wrap items-center gap-1.5 text-[12.5px] text-neutral-600">
                      {c.key && <StatusBadge tone="dark">Key</StatusBadge>}
                      {c.secret && <StatusBadge tone="warning">Secret, never shown</StatusBadge>}
                      {c.ref && <button className="font-semibold text-black underline" onClick={() => go(`/database/${c.ref!.table}/structure`)}>{c.ref.table}</button>}
                      {c.kind === "money" && <span>paisa</span>}
                      {c.choices && <span>{c.choices.join(", ")}</span>}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Indexes" subtitle="What makes searching fast">
          <ul className="space-y-2.5">{t.indexes.map(i => <li key={i.name} className="text-[12.5px]"><div className="break-words font-mono text-[12px] text-black">{i.definition}</div><div className="text-neutral-500">{size(i.bytes)} · used {count(i.uses)} times</div></li>)}</ul>
        </Card>
        <Card title="Rules" subtitle="What the database checks by itself">
          {t.checks.length ? <ul className="space-y-2">{t.checks.map((c, i) => <li key={i} className="break-words font-mono text-[12px] text-neutral-700">{c.replace(/::(text|numeric|integer|bigint)/g, "")}</li>)}</ul> : <p className="text-[13px] text-neutral-500">Only the types and the links.</p>}
          {t.usedBy.length > 0 && <div className="mt-4 border-t border-neutral-100 pt-3"><p className="mb-1 text-[12.5px] font-semibold">When a row is deleted, a row of</p><ul className="space-y-0.5 text-[12.5px] text-neutral-600">{t.usedBy.slice(0, 40).map(u => <li key={u.table + u.column}><span className="font-mono">{u.table}</span> {ON_DELETE[u.onDelete]}</li>)}{t.usedBy.length > 40 && <li>and {t.usedBy.length - 40} more</li>}</ul></div>}
        </Card>
      </div>
    </div>
  );
}

function Size({ t }: { t: TableView }) {
  const data = Math.max(0, t.bytes - t.indexBytes);
  return (
    <div className="grid gap-4 lg:grid-cols-[1.6fr_1fr]">
      <Card title="Rows over time" subtitle={t.days.length > 1 ? `The last ${t.days.length} days` : "One point a day"}>
        {t.days.length > 1 ? <LineChart points={t.days.map(d => ({ label: dayLabel(d.day), value: d.rows }))} format={v => `${count(v)} rows`} /> : <p className="py-10 text-center text-[13px] text-neutral-500">The line starts after the second day.</p>}
      </Card>
      <Card title="Size">
        <KV k="Rows, about" v={count(t.rows)} />
        <KV k="Data" v={size(data)} />
        <KV k="Indexes" v={size(t.indexBytes)} />
        <KV k="Together" v={size(t.bytes)} />
        <KV k="For each row" v={t.rows ? `${Math.max(1, Math.round(data / t.rows)).toLocaleString("en-US")} bytes` : "—"} />
      </Card>
    </div>
  );
}

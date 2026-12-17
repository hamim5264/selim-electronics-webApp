// /workspace/shops: every shop with filters, selection and bulk actions.
import { useMemo, useState } from "react";
import { connected, useWsDb, wsNow } from "../wsData";
import { oldEnoughForHealth } from "@devengine/core/platform/health";
import type { LifecycleStatus } from "../../data/types";
import { useLocale } from "../../i18n";
import Button from "../../ui/Button";
import DataView from "../../ui/DataView";
import { PageHeader, StatusBadge } from "../../ui/Display";
import Icon from "../../ui/Icon";
import { EmptyState } from "../../ui/States";
import { useToast } from "../../ui/Toast";
import { LIFECYCLE, healthBand, tenantHealth, tenantMrr } from "../logic";
import { ExportMenu, FilterSelect, HealthPill, SearchBox, relTime, useCan, useWs, VERTICAL_LABEL } from "../kit";
import { ShopPicture } from "./shopParts";
import { exportTables, tk, type ExportFormat } from "../export";

export default function Shops() {
  const db = useWsDb(d => d);
  const { money, date } = useLocale();
  const { go } = useWs();
  const can = useCan();
  const toast = useToast();
  const now = wsNow();
  const initial = new URLSearchParams(window.location.search);
  const [q, setQ] = useState("");
  const [status, setStatus] = useState(initial.get("status") ?? "all");
  const [plan, setPlan] = useState("all");
  const [vertical, setVertical] = useState("all");
  const [district, setDistrict] = useState("all");
  const [health, setHealth] = useState("all");
  const [website, setWebsite] = useState("all");
  const [selected, setSelected] = useState<string[]>([]);

  const sites = useMemo(() => new Map((db.platform.storeUse ?? []).flatMap(u => (u.url ? [[u.tenantId, u.url] as const] : []))), [db.platform.storeUse]);
  const rows = useMemo(() => db.tenants.map(t => {
    const pv = db.planVersions.find(v => v.id === t.planVersionId);
    const p = db.plans.find(x => x.id === pv?.planId);
    return { t, plan: p, pv, mrr: tenantMrr(t, db), health: connected && (!t.health || !oldEnoughForHealth(t.createdAt, wsNow())) ? null : tenantHealth(t, db) };
  }).filter(r =>
    (status === "all" || r.t.status === status) &&
    (plan === "all" || r.plan?.id === plan) &&
    (vertical === "all" || r.t.vertical === vertical) &&
    (district === "all" || r.t.district === district) &&
    (website === "all" || sites.has(r.t.id) === (website === "live")) &&
    (health === "all" || (r.health !== null && healthBand(r.health) === health)) &&
    `${r.t.name} ${r.t.slug} ${r.t.ownerName} ${r.t.ownerPhone}`.toLowerCase().includes(q.toLowerCase()),
  ).sort((a, b) => b.mrr - a.mrr), [db, q, status, plan, vertical, district, health, website, sites]);

  const districts = [...new Set(db.tenants.map(t => t.district))].sort();
  const toggle = (id: string) => setSelected(s => (s.includes(id) ? s.filter(x => x !== id) : [...s, id]));
  const exportRows = (format: ExportFormat, ids?: string[]) => {
    const list = rows.filter(r => !ids || ids.includes(r.t.id));
    const mrr = list.reduce((s, r) => s + r.mrr, 0), counted = list.filter(r => r.health !== null);
    const filters = [status !== "all" && LIFECYCLE[status as LifecycleStatus]?.label, plan !== "all" && db.plans.find(p => p.id === plan)?.nameEn, vertical !== "all" && VERTICAL_LABEL[vertical], district !== "all" && district, health !== "all" && `health: ${health.replace("_", " ")}`, q && `"${q}"`].filter(Boolean).join(" · ");
    return exportTables(format, `devengine-shops-${now.toISOString().slice(0, 10)}`, [{
      title: ids ? `Shops (${list.length} selected)` : "Shops",
      subtitle: filters ? `Filtered by ${filters}` : `All ${db.tenants.length} shops`,
      summary: [["Shops", String(list.length)], ["MRR", tk(mrr, 0)], ["Paying", String(list.filter(r => r.mrr > 0).length)], ["Avg health", counted.length ? String(Math.round(counted.reduce((s, r) => s + (r.health ?? 0), 0) / counted.length)) : "-"]],
      columns: [{ header: "Shop" }, { header: "Slug" }, { header: "Vertical" }, { header: "Plan" }, { header: "Status" }, { header: "MRR", money: true }, { header: "Health", align: "right" }, { header: "Branches", align: "right" }, { header: "District" }, { header: "Owner" }, { header: "Phone" }, { header: "Created" }],
      rows: list.map(r => [r.t.name, r.t.slug, VERTICAL_LABEL[r.t.vertical] ?? r.t.vertical, r.plan?.nameEn, LIFECYCLE[r.t.status]?.label ?? r.t.status, r.mrr, r.health ?? "", (r.t.branchCount ?? r.t.branches.length), r.t.district, r.t.ownerName, r.t.ownerPhone, r.t.createdAt.slice(0, 10)]),
      totals: ["Total", `${list.length} shops`, "", "", "", mrr, "", list.reduce((s, r) => s + (r.t.branchCount ?? r.t.branches.length), 0), "", "", "", ""],
    }], { kicker: "Shops", now, landscape: true });
  };

  return (
    <div className="space-y-4">
      <PageHeader eyebrow="Operate" title="Shops" subtitle={`${rows.length} of ${db.tenants.length} ${db.tenants.length === 1 ? "shop" : "shops"}`} actions={<ExportMenu onExport={f => exportRows(f)} />} />

      <div className="flex flex-wrap gap-2">
        <SearchBox value={q} onChange={setQ} placeholder="Search shop, owner, phone" />
        <FilterSelect label="Status" value={status} onChange={setStatus} options={[{ value: "all", label: "All statuses" }, ...(Object.keys(LIFECYCLE) as LifecycleStatus[]).map(s => ({ value: s, label: LIFECYCLE[s].label }))]} />
        <FilterSelect label="Plan" value={plan} onChange={setPlan} options={[{ value: "all", label: "All plans" }, ...db.plans.map(p => ({ value: p.id, label: p.nameEn }))]} />
        <FilterSelect label="Vertical" value={vertical} onChange={setVertical} options={[{ value: "all", label: "All verticals" }, ...Object.entries(VERTICAL_LABEL).map(([v, l]) => ({ value: v, label: l }))]} />
        <FilterSelect label="District" value={district} onChange={setDistrict} options={[{ value: "all", label: "All districts" }, ...districts.map(d => ({ value: d, label: d }))]} />
        {connected && <FilterSelect label="Website" value={website} onChange={setWebsite} options={[{ value: "all", label: "Any website" }, { value: "live", label: "Website live" }, { value: "none", label: "Not live" }]} />}
        <FilterSelect label="Health" value={health} onChange={setHealth} options={[{ value: "all", label: "Any health" }, { value: "healthy", label: "Healthy (70+)" }, { value: "at_risk", label: "At risk (40–69)" }, { value: "critical", label: "Critical (<40)" }]} />
      </div>

      {selected.length > 0 && (
        <div className="sticky top-[84px] z-10 flex flex-wrap items-center gap-2 rounded-2xl bg-black px-4 py-2.5 text-white shadow-lg">
          <span className="text-[13px] font-semibold">{selected.length} selected</span>
          <span className="flex-1" />
          {can("content.edit") && <Button size="sm" variant="brand" icon="send" onClick={() => { sessionStorage.setItem("ws_announce_targets", JSON.stringify(selected)); go("/announcements/new"); }}>Send announcement</Button>}
          <ExportMenu size="sm" onExport={async f => { await exportRows(f, selected); toast(`Exported ${selected.length} shops (${f.toUpperCase()})`); }} />
          <button onClick={() => setSelected([])} className="px-2 text-[12.5px] font-semibold text-neutral-300 hover:text-white">Clear</button>
        </div>
      )}

      <DataView
        rows={rows}
        rowKey={r => r.t.id}
        onRowClick={r => go(`/shops/${r.t.id}`)}
        empty={<EmptyState icon="store" title={db.tenants.length ? "No shops match" : "No shops yet"} body={db.tenants.length ? "Try clearing a filter." : "Approved applications appear here."} />}
        columns={[
          { key: "sel", header: "", width: "40px", render: r => <input type="checkbox" aria-label={`Select ${r.t.name}`} className="h-4 w-4 accent-black" checked={selected.includes(r.t.id)} onClick={e => e.stopPropagation()} onChange={() => toggle(r.t.id)} /> },
          { key: "shop", header: "Shop", render: r => (
            <div className="flex items-center gap-3">
              <ShopPicture t={r.t} size={34} />
              <div className="min-w-0"><div className="truncate font-semibold text-black">{r.t.name}</div><div className="truncate text-[12px] text-neutral-500">/{r.t.slug} · {r.t.district}</div>{sites.has(r.t.id) && <Site url={sites.get(r.t.id)!} />}</div>
            </div>
          ) },
          { key: "v", header: "Vertical", hideMd: true, render: r => VERTICAL_LABEL[r.t.vertical] },
          { key: "p", header: "Plan", render: r => <span>{r.plan?.nameEn ?? "—"} <span className="text-neutral-400">v{r.pv?.version}</span>{r.t.pendingPlanVersionId && <span className="ml-1 text-[11px] text-cyan-700">→ change</span>}</span> },
          { key: "s", header: "Status", render: r => <StatusBadge tone={LIFECYCLE[r.t.status].tone}>{LIFECYCLE[r.t.status].label}{r.t.erasedAt ? ", data deleted" : ""}</StatusBadge> },
          { key: "m", header: "MRR", align: "right", render: r => money(r.mrr, { decimals: 0 }) },
          { key: "h", header: "Health", render: r => <HealthPill score={r.health} /> },
          { key: "b", header: "Branches", hideMd: true, align: "right", render: r => (r.t.branchCount ?? r.t.branches.length) },
          { key: "a", header: "Last active", hideMd: true, render: r => r.t.lastActiveAt ? relTime(r.t.lastActiveAt, now) : connected ? "Never" : "—" },
          { key: "c", header: "Created", hideMd: true, render: r => date(r.t.createdAt) },
        ]}
        renderCard={r => (
          <div className="flex items-start gap-3">
            <input type="checkbox" aria-label={`Select ${r.t.name}`} className="mt-2 h-4 w-4 accent-black" checked={selected.includes(r.t.id)} onClick={e => e.stopPropagation()} onChange={() => toggle(r.t.id)} />
            <ShopPicture t={r.t} size={40} />
            <div className="min-w-0 flex-1">
              <div className="flex items-start justify-between gap-2">
                <div className="truncate font-semibold text-black">{r.t.name}</div>
                <HealthPill score={r.health} />
              </div>
              <div className="text-[12.5px] text-neutral-500">{r.plan?.nameEn} · {money(r.mrr, { decimals: 0 })}/mo · {r.t.district}</div>
              <div className="mt-1.5 flex items-center gap-3"><StatusBadge tone={LIFECYCLE[r.t.status].tone}>{LIFECYCLE[r.t.status].label}</StatusBadge>{sites.has(r.t.id) && <Site url={sites.get(r.t.id)!} />}</div>
            </div>
          </div>
        )}
      />
    </div>
  );
}

/** The shop's website is live: a link to it. */
function Site({ url }: { url: string }) {
  return <a href={url} target="_blank" rel="noreferrer" onClick={e => e.stopPropagation()} className="inline-flex items-center gap-1 text-[12px] font-semibold text-cyan-800 hover:underline"><Icon name="globe" size={12} /> Website live</a>;
}

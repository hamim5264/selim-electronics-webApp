// Super Admin → Store designs: which plans (and which extra shops) get each storefront theme, template and colour
// palette, which are hidden, and which carry a "New" or "Popular" badge. Shops see locked items with an upgrade note.
import { useMemo, useState } from "react";
import { useMockDb } from "../../data/mock/store";
import type { ThemeDoc } from "../../data/shop/types";
import { PALETTES, THEMES, TEMPLATES, paletteMeta, themeMeta } from "../../data/shop/themes";
import { defaultRule, designItems, designRule, type DesignKind, type DesignRule } from "../../data/storeDesigns";
import ThemeThumb from "../../storefront/ThemeThumb";
import Button from "../../ui/Button";
import { PageHeader, SegmentedControl, StatusBadge } from "../../ui/Display";
import { Select } from "../../ui/Form";
import Sheet from "../../ui/Sheet";
import { useToast } from "../../ui/Toast";
import { saveStoreDesign, saveStoreDesigns } from "../actions";
import { useCan } from "../kit";

type Tab = DesignKind | "matrix";
const KIND_LABEL: Record<DesignKind, string> = { theme: "Theme", template: "Template", palette: "Palette" };

export default function StoreDesigns() {
  const plans = useMockDb(d => d.plans);
  const tenants = useMockDb(d => d.tenants);
  const platform = useMockDb(d => d.platform);
  const can = useCan();
  const [tab, setTab] = useState<Tab>("theme");
  const [edit, setEdit] = useState<{ kind: DesignKind; key: string } | null>(null);
  const db = { plans, platform };
  // what each shop uses now (published theme, or the draft before launch); only shops whose data is in this browser
  const usage = useMemo(() => {
    const m: Record<string, string[]> = {};
    for (const t of tenants) {
      try {
        const raw = localStorage.getItem(`devengine_shop_v1_${t.id}`);
        if (!raw) continue;
        const st = (JSON.parse(raw) as { store?: { published: ThemeDoc | null; draft: ThemeDoc } }).store;
        const doc = st && (st.published ?? st.draft);
        if (!doc) continue;
        for (const k of [`theme:${doc.themeKey}`, `template:${doc.templateKey ?? ""}`, `palette:${doc.paletteKey ?? ""}`]) (m[k] ??= []).push(t.name);
      } catch { /* unreadable shop data */ }
    }
    return m;
  }, [tenants]);
  const publicPlans = plans.filter(p => !p.archivedAt).sort((a, b) => a.sort - b.sort);
  return (
    <div className="space-y-4">
      <PageHeader eyebrow="Sell" title="Store designs" subtitle="Themes, templates and colour palettes for shop websites, and which plans include them." />
      <SegmentedControl value={tab} onChange={setTab} options={[{ value: "theme", label: `Themes (${THEMES.length})` }, { value: "template", label: `Templates (${TEMPLATES.length})` }, { value: "palette", label: `Palettes (${PALETTES.length})` }, { value: "matrix", label: "Plan matrix" }]} />
      {tab === "matrix" ? <Matrix plans={publicPlans} /> : (
        <div className={`grid gap-3 sm:grid-cols-2 ${tab === "palette" ? "xl:grid-cols-4" : "xl:grid-cols-3"}`}>
          {designItems(tab).map(item => {
            const r = designRule(db, tab, item.key);
            const users = usage[`${tab}:${item.key}`] ?? [];
            return (
              <article key={item.key} className={`flex flex-col rounded-2xl border border-neutral-200 bg-white p-4 ${r.status === "hidden" ? "opacity-60" : ""}`}>
                <Preview kind={tab} k={item.key} />
                <div className="mt-3 flex items-start justify-between gap-2">
                  <div className="min-w-0"><h3 className="truncate text-[15px] font-bold">{item.name}</h3><div className="text-[12px] text-neutral-500">{item.nameBn}</div></div>
                  <div className="flex shrink-0 gap-1">
                    {r.badge && <StatusBadge tone="brand" dot={false}>{r.badge === "new" ? "New" : "Popular"}</StatusBadge>}
                    {r.status === "hidden" ? <StatusBadge tone="neutral">Hidden</StatusBadge> : <StatusBadge tone={item.tier === "premium" ? "dark" : "success"} dot={false}>{item.tier === "premium" ? "Premium" : "Basic"}</StatusBadge>}
                  </div>
                </div>
                {tab !== "palette" && <p className="mt-1 text-[12.5px] text-neutral-600">{item.description}</p>}
                <div className="mt-3 flex flex-wrap gap-1.5 text-[11.5px]">
                  {r.planIds.length ? publicPlans.filter(p => r.planIds.includes(p.id)).map(p => <span key={p.id} className="rounded-full bg-cyan-50 px-2 py-0.5 font-medium text-cyan-800">{p.nameEn}</span>) : <span className="text-neutral-500">No plans</span>}
                  {r.tenantIds.length > 0 && <span className="rounded-full bg-neutral-100 px-2 py-0.5 font-medium">+{r.tenantIds.length} shop{r.tenantIds.length > 1 ? "s" : ""}</span>}
                </div>
                <div className="mt-auto flex items-center justify-between gap-2 pt-4 text-[12px] text-neutral-500">
                  <span className="min-w-0 truncate">{users.length ? `In use: ${users.join(", ")}` : "Not in use"}</span>
                  {can("catalogue.edit") && <Button size="sm" variant="secondary" onClick={() => setEdit({ kind: tab, key: item.key })}>Edit</Button>}
                </div>
              </article>
            );
          })}
        </div>
      )}
      {edit && <RuleSheet kind={edit.kind} k={edit.key} users={usage[`${edit.kind}:${edit.key}`] ?? []} onClose={() => setEdit(null)} />}
    </div>
  );
}

function Preview({ kind, k }: { kind: DesignKind; k: string }) {
  if (kind === "theme") return <ThemeThumb t={themeMeta(k)} />;
  if (kind === "palette") {
    const p = paletteMeta(k)!;
    return (
      <div className="flex h-16 overflow-hidden rounded-lg ring-1 ring-black/10">
        {([["Main", p.colors.primary], ["Accent", p.colors.accent], ["Background", p.colors.bg], ["Text", p.colors.text]] as const).map(([l, c]) => (
          <span key={l} className="flex flex-1 items-end p-1.5" style={{ background: c }}><span className="rounded bg-white/90 px-1 font-mono text-[9.5px] text-black">{c}</span></span>
        ))}
      </div>
    );
  }
  const t = TEMPLATES.find(x => x.key === k)!;
  const secs = t.build("Shop");
  return (
    <div className="flex h-[88px] flex-col gap-1 overflow-hidden rounded-lg bg-neutral-50 p-2 ring-1 ring-black/5">
      {secs.slice(0, 7).map(s => <span key={s.id} className="flex items-center gap-1.5 text-[10.5px] text-neutral-600"><span className={`h-1.5 rounded-full ${s.type === "hero" ? "w-10 bg-black" : s.type.includes("product") || s.type === "flash_sale" ? "w-8 bg-cyan-500" : "w-5 bg-neutral-300"}`} />{s.type.replace("_", " ")}</span>)}
    </div>
  );
}

function RuleSheet({ kind, k, users, onClose }: { kind: DesignKind; k: string; users: string[]; onClose: () => void }) {
  const plans = useMockDb(d => d.plans);
  const tenants = useMockDb(d => d.tenants);
  const platform = useMockDb(d => d.platform);
  const toast = useToast();
  const item = designItems(kind).find(i => i.key === k)!;
  const [r, setR] = useState<DesignRule>(() => designRule({ plans, platform }, kind, k));
  const toggle = (list: string[], id: string) => (list.includes(id) ? list.filter(x => x !== id) : [...list, id]);
  const sorted = [...plans].filter(p => !p.archivedAt).sort((a, b) => a.sort - b.sort);
  return (
    <Sheet open onClose={onClose} title={`${KIND_LABEL[kind]}: ${item.name}`} width={480}
      footer={<div className="flex gap-2"><Button variant="secondary" onClick={() => setR(defaultRule(item.tier, plans.map(p => p.id)))}>Reset to {item.tier}</Button><Button block onClick={() => { saveStoreDesign(kind, k, r); toast(`${item.name} saved`); onClose(); }}>Save</Button></div>}>
      <div className="space-y-5">
        <Preview kind={kind} k={k} />
        <Select label="Status" value={r.status} onChange={v => setR({ ...r, status: v as DesignRule["status"] })}
          hint={r.status === "hidden" && users.length ? `${users.join(", ")} keep their live store, but can't pick it again once they change.` : "Hidden items disappear from the shop's editor."}
          options={[{ value: "active", label: "Active" }, { value: "hidden", label: "Hidden" }]} />
        <Select label="Badge" value={r.badge} onChange={v => setR({ ...r, badge: v as DesignRule["badge"] })} options={[{ value: "", label: "None" }, { value: "new", label: "New" }, { value: "popular", label: "Popular" }]} />
        <div>
          <div className="mb-1.5 text-[12.5px] font-semibold">Included in plans</div>
          <div className="space-y-1 rounded-xl border border-neutral-200 p-1.5">
            {sorted.map(p => (
              <label key={p.id} className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-[13px] hover:bg-neutral-50">
                <input type="checkbox" checked={r.planIds.includes(p.id)} onChange={() => setR({ ...r, planIds: toggle(r.planIds, p.id) })} />
                <span className="font-medium">{p.nameEn}</span>{p.visibility === "private" && <span className="text-[11.5px] text-neutral-500">private</span>}
              </label>
            ))}
          </div>
          <p className="mt-1 text-[11.5px] text-neutral-500">Default for a {item.tier} item: {item.tier === "basic" ? "every plan" : "Growth and up"}.</p>
        </div>
        <div>
          <div className="mb-1.5 text-[12.5px] font-semibold">Also give it to these shops</div>
          <div className="max-h-56 space-y-1 overflow-y-auto rounded-xl border border-neutral-200 p-1.5">
            {tenants.map(t => (
              <label key={t.id} className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-[13px] hover:bg-neutral-50">
                <input type="checkbox" checked={r.tenantIds.includes(t.id)} onChange={() => setR({ ...r, tenantIds: toggle(r.tenantIds, t.id) })} />
                <span className="font-medium">{t.name}</span><span className="text-[11.5px] text-neutral-500">/{t.slug}</span>
              </label>
            ))}
          </div>
        </div>
      </div>
    </Sheet>
  );
}

function Matrix({ plans }: { plans: { id: string; nameEn: string }[] }) {
  const allPlans = useMockDb(d => d.plans);
  const platform = useMockDb(d => d.platform);
  const can = useCan();
  const toast = useToast();
  const current = (kind: DesignKind, key: string) => designRule({ plans: allPlans, platform }, kind, key);
  const [draft, setDraft] = useState<Record<string, DesignRule>>({});
  const get = (kind: DesignKind, key: string) => draft[`${kind}:${key}`] ?? current(kind, key);
  const flip = (kind: DesignKind, key: string, planId: string) => {
    const r = get(kind, key);
    setDraft({ ...draft, [`${kind}:${key}`]: { ...r, planIds: r.planIds.includes(planId) ? r.planIds.filter(x => x !== planId) : [...r.planIds, planId] } });
  };
  const changes = Object.entries(draft).filter(([id, r]) => { const [kind, key] = id.split(":") as [DesignKind, string]; return JSON.stringify(r) !== JSON.stringify(current(kind, key)); });
  const kinds: DesignKind[] = ["theme", "template", "palette"];
  return (
    <div className="space-y-3">
      <div className="overflow-x-auto rounded-2xl border border-neutral-200 bg-white">
        <table className="w-full min-w-[640px] text-left text-[13px]">
          <thead className="sticky top-0 bg-white text-[11.5px] uppercase tracking-wide text-neutral-500">
            <tr className="border-b border-neutral-100"><th className="px-4 py-2.5">Design</th>{plans.map(p => <th key={p.id} className="px-3 py-2.5 text-center">{p.nameEn}</th>)}</tr>
          </thead>
          {kinds.map(kind => (
            <tbody key={kind} className="divide-y divide-neutral-100">
              <tr className="bg-neutral-50"><td colSpan={plans.length + 1} className="px-4 py-1.5 text-[11.5px] font-semibold uppercase tracking-wide text-neutral-500">{KIND_LABEL[kind]}s</td></tr>
              {designItems(kind).map(item => {
                const r = get(kind, item.key);
                return (
                  <tr key={item.key} className={r.status === "hidden" ? "opacity-50" : ""}>
                    <td className="px-4 py-2"><span className="font-semibold">{item.name}</span> <span className="text-[11.5px] text-neutral-500">{item.tier}{r.status === "hidden" ? " · hidden" : ""}</span></td>
                    {plans.map(p => <td key={p.id} className="px-3 py-2 text-center"><input type="checkbox" aria-label={`${item.name} in ${p.nameEn}`} disabled={!can("catalogue.edit")} checked={r.planIds.includes(p.id)} onChange={() => flip(kind, item.key, p.id)} /></td>)}
                  </tr>
                );
              })}
            </tbody>
          ))}
        </table>
      </div>
      {can("catalogue.edit") && (
        <div className="flex items-center justify-end gap-2">
          <span className="text-[12.5px] text-neutral-500">{changes.length ? `${changes.length} unsaved change${changes.length > 1 ? "s" : ""}` : "No changes"}</span>
          <Button variant="secondary" disabled={!changes.length} onClick={() => setDraft({})}>Discard</Button>
          <Button disabled={!changes.length} onClick={() => { saveStoreDesigns(changes.map(([id, rule]) => { const [kind, key] = id.split(":") as [DesignKind, string]; return { kind, key, rule }; })); setDraft({}); toast("Plan access saved"); }}>Save matrix</Button>
        </div>
      )}
    </div>
  );
}

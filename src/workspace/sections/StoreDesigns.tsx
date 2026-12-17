// Super Admin → Store designs: which plans (and which extra shops) get each storefront theme, template and colour
// palette, which are hidden, and which carry a "New" or "Popular" badge. Shops see locked items with an upgrade note.
import { Suspense, lazy, useEffect, useMemo, useState } from "react";
import { BUSINESSES, businessOf } from "@devengine/core/business";
import type { ThemeDoc } from "../../data/shop/types";
import { PALETTES, THEMES, TEMPLATES, paletteMeta, themeMeta } from "../../data/shop/themes";
import { defaultRule, designItems, designRule, type DesignKind, type DesignRule } from "../../data/storeDesigns";
import TemplateThumb from "../../storefront/TemplateThumb";
import ThemeThumb from "../../storefront/ThemeThumb";
import Button from "../../ui/Button";
import { PageHeader, SegmentedControl, StatusBadge } from "../../ui/Display";
import { Select } from "../../ui/Form";
import Sheet from "../../ui/Sheet";
import { useToast } from "../../ui/Toast";
import { useCan } from "../kit";
import { W, connected, errorText, useWsDb } from "../wsData";

const DesignPreview = lazy(() => import("./DesignPreview"));

type Tab = DesignKind | "matrix";
/** The open preview is a step in the browser's history, so Back closes it and stays on this page. */
type Look = { kind: "theme" | "template"; key: string };
const lookNow = (): Look | null => (history.state as { design?: Look } | null)?.design ?? null;
const KIND_LABEL: Record<DesignKind, string> = { theme: "Theme", template: "Template", palette: "Palette" };

export default function StoreDesigns() {
  const plans = useWsDb(d => d.plans);
  const tenants = useWsDb(d => d.tenants);
  const platform = useWsDb(d => d.platform);
  const can = useCan();
  const [tab, setTab] = useState<Tab>(() => lookNow()?.kind ?? "theme");
  const [edit, setEdit] = useState<{ kind: DesignKind; key: string } | null>(null);
  const [look, setLook] = useState<Look | null>(lookNow);
  useEffect(() => { const f = () => setLook(lookNow()); window.addEventListener("popstate", f); return () => window.removeEventListener("popstate", f); }, []);
  const openLook = (design: Look) => { history.pushState({ design }, "", location.href); setLook(design); };
  const [business, setBusiness] = useState("");
  const db = { plans, platform };
  const fits = (kind: DesignKind, key: string) => (kind === "palette" ? [] : ((kind === "theme" ? themeMeta(key) : TEMPLATES.find(t => t.key === key))?.fits ?? [])) as string[];
  const shown = tab === "matrix" ? [] : designItems(tab).filter(i => !business || tab === "palette" || fits(tab, i.key).includes(business));
  // what each shop uses now (published theme, or the draft before launch); in the prototype only shops whose data is in this browser
  const usage = useMemo(() => {
    const m: Record<string, string[]> = {};
    const add = (name: string, keys: string[]) => { for (const k of keys) (m[k] ??= []).push(name); };
    if (connected) {
      const names = new Map(tenants.map(t => [t.id, t.name]));
      for (const u of platform.storeUse ?? []) add(names.get(u.tenantId) ?? "A shop", [`theme:${u.theme}`, `template:${u.template ?? ""}`, `palette:${u.palette ?? ""}`]);
      return m;
    }
    for (const t of tenants) {
      try {
        const raw = localStorage.getItem(`devengine_shop_v1_${t.id}`);
        if (!raw) continue;
        const st = (JSON.parse(raw) as { store?: { published: ThemeDoc | null; draft: ThemeDoc } }).store;
        const doc = st && (st.published ?? st.draft);
        if (!doc) continue;
        add(t.name, [`theme:${doc.themeKey}`, `template:${doc.templateKey ?? ""}`, `palette:${doc.paletteKey ?? ""}`]);
      } catch { /* unreadable shop data */ }
    }
    return m;
  }, [tenants, platform.storeUse]);
  const publicPlans = plans.filter(p => !p.archivedAt).sort((a, b) => a.sort - b.sort);
  return (
    <div className="space-y-4">
      <PageHeader eyebrow="Sell" title="Store designs" subtitle="Themes, templates and colour palettes for shop websites, and which plans include them." />
      <SegmentedControl value={tab} onChange={setTab} options={[{ value: "theme", label: `Themes (${THEMES.length})` }, { value: "template", label: `Templates (${TEMPLATES.length})` }, { value: "palette", label: `Palettes (${PALETTES.length})` }, { value: "matrix", label: "Plan matrix" }]} />
      {(tab === "theme" || tab === "template") && <div className="max-w-xs"><Select label="Made for" value={business} onChange={setBusiness} options={[{ value: "", label: "Every kind of business" }, ...BUSINESSES.map(b => ({ value: b.key as string, label: b.en }))]} /></div>}
      {tab === "matrix" ? <Matrix plans={publicPlans} /> : (
        <div className={`grid gap-3 sm:grid-cols-2 ${tab === "palette" ? "xl:grid-cols-4" : "xl:grid-cols-3"}`}>
          {shown.map(item => {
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
                {tab !== "palette" && <p className="mt-1 text-[12px] text-neutral-500">{fits(tab, item.key).length ? `For: ${fits(tab, item.key).map(f => businessOf(f).en).join(", ")}` : "For every kind of business"}</p>}
                <div className="mt-3 flex flex-wrap gap-1.5 text-[11.5px]">
                  {r.planIds.length ? publicPlans.filter(p => r.planIds.includes(p.id)).map(p => <span key={p.id} className="rounded-full bg-cyan-50 px-2 py-0.5 font-medium text-cyan-800">{p.nameEn}</span>) : <span className="text-neutral-500">No plans</span>}
                  {r.tenantIds.length > 0 && <span className="rounded-full bg-neutral-100 px-2 py-0.5 font-medium">+{r.tenantIds.length} shop{r.tenantIds.length > 1 ? "s" : ""}</span>}
                </div>
                <div className="mt-auto flex items-center justify-between gap-2 pt-4 text-[12px] text-neutral-500">
                  <span className="min-w-0 truncate">{users.length ? `In use: ${users.join(", ")}` : "Not in use"}</span>
                  <span className="flex shrink-0 gap-1.5">
                  {tab !== "palette" && <Button size="sm" variant="secondary" icon="eye" aria-label={`Preview ${item.name}`} onClick={() => openLook({ kind: tab, key: item.key })}>Preview</Button>}
                  {can("catalogue.edit") && <Button size="sm" variant="secondary" onClick={() => setEdit({ kind: tab, key: item.key })}>Edit</Button>}
                  </span>
                </div>
              </article>
            );
          })}
        </div>
      )}
      {look && <Suspense fallback={null}><DesignPreview kind={look.kind} keys={tab === look.kind ? shown.map(i => i.key) : [look.key]} start={look.key} onClose={() => history.back()} /></Suspense>}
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
  return <TemplateThumb t={TEMPLATES.find(x => x.key === k)!} className="h-[260px] rounded-lg ring-1 ring-black/10" />;
}

function RuleSheet({ kind, k, users, onClose }: { kind: DesignKind; k: string; users: string[]; onClose: () => void }) {
  const plans = useWsDb(d => d.plans);
  const tenants = useWsDb(d => d.tenants);
  const platform = useWsDb(d => d.platform);
  const toast = useToast();
  const item = designItems(kind).find(i => i.key === k)!;
  const [r, setR] = useState<DesignRule>(() => designRule({ plans, platform }, kind, k));
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    try { await W.saveDesigns([{ kind, key: k, rule: r }]); toast(`${item.name} saved`); onClose(); }
    catch (e) { toast(errorText(e), "error"); setBusy(false); }
  };
  const toggle = (list: string[], id: string) => (list.includes(id) ? list.filter(x => x !== id) : [...list, id]);
  const sorted = [...plans].filter(p => !p.archivedAt).sort((a, b) => a.sort - b.sort);
  return (
    <Sheet open onClose={onClose} title={`${KIND_LABEL[kind]}: ${item.name}`} width={480}
      footer={<div className="flex gap-2"><Button variant="secondary" onClick={() => setR(defaultRule(item.tier, plans.map(p => p.id)))}>Reset to {item.tier}</Button><Button block loading={busy} onClick={() => void save()}>Save</Button></div>}>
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
          <p className="mt-1 text-[11.5px] text-neutral-500">Default for a {item.tier} item: {item.tier === "basic" ? "every plan" : `${sorted.find(p => p.id === "plan_growth")?.nameEn ?? "Gonj"} and up`}.</p>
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
  const allPlans = useWsDb(d => d.plans);
  const platform = useWsDb(d => d.platform);
  const can = useCan();
  const toast = useToast();
  const current = (kind: DesignKind, key: string) => designRule({ plans: allPlans, platform }, kind, key);
  const [draft, setDraft] = useState<Record<string, DesignRule>>({});
  const get = (kind: DesignKind, key: string) => draft[`${kind}:${key}`] ?? current(kind, key);
  const flip = (kind: DesignKind, key: string, planId: string) => {
    const r = get(kind, key);
    setDraft({ ...draft, [`${kind}:${key}`]: { ...r, planIds: r.planIds.includes(planId) ? r.planIds.filter(x => x !== planId) : [...r.planIds, planId] } });
  };
  const [busy, setBusy] = useState(false);
  const changes = Object.entries(draft).filter(([id, r]) => { const [kind, key] = id.split(":") as [DesignKind, string]; return JSON.stringify(r) !== JSON.stringify(current(kind, key)); });
  const save = async () => {
    setBusy(true);
    try {
      await W.saveDesigns(changes.map(([id, rule]) => { const [kind, key] = id.split(":") as [DesignKind, string]; return { kind, key, rule }; }));
      setDraft({});
      toast("Plan access saved");
    } catch (e) { toast(errorText(e), "error"); }
    setBusy(false);
  };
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
          <Button loading={busy} disabled={!changes.length} onClick={() => void save()}>Save matrix</Button>
        </div>
      )}
    </div>
  );
}

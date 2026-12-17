// /workspace/plans, /plans/:id (builder) and /plans/compare (doc §3.2, rules §5.1).
import { say } from "../../brand";
import { useEffect, useMemo, useState } from "react";
import type { Plan, PlanVersion } from "../../data/types";
import { FEATURES, FEATURE_GROUPS, FEATURE_KEYS, LIMITS, LIMIT_KEYS, UNLIMITED, type FeatureKey, type LimitKey } from "../../entitlements";
import { useLocale } from "../../i18n";
import Button from "../../ui/Button";
import { PageHeader, SegmentedControl, StatusBadge } from "../../ui/Display";
import { MoneyInput, Select, TextInput, Toggle } from "../../ui/Form";
import Icon from "../../ui/Icon";
import { Dialog } from "../../ui/Sheet";
import { useToast } from "../../ui/Toast";
import type { MigrationMode, PlanDraft } from "../actions";
import { W, errorText, useWsDb } from "../wsData";
import { latestVersion, overLimitShops, tenantMrr } from "../logic";
import { Card, NoPermission, useCan, useWs } from "../kit";

const fmtLimit = (v: number | undefined) => (v === UNLIMITED ? "∞" : v === undefined ? "0" : v.toLocaleString("en-IN"));

export default function Plans() {
  const { route } = useWs();
  if (route.id === "compare") return <PlanCompare />;
  if (route.id) return <PlanBuilder planId={route.id} />;
  return <PlansList />;
}

function PlansList() {
  const db = useWsDb(d => d);
  const { money } = useLocale();
  const { go } = useWs();
  const can = useCan();
  const toast = useToast();
  const [showArchived, setShowArchived] = useState(false);
  const plans = db.plans.filter(p => showArchived || !p.archivedAt).sort((a, b) => a.sort - b.sort);
  return (
    <div className="space-y-4">
      <PageHeader eyebrow="Sell" title="Plans" subtitle="Each save creates a new version. Shops stay on their version until migrated." actions={<>
        <Button variant="secondary" icon="layers" onClick={() => go("/plans/compare")}>Compare</Button>
        {can("catalogue.edit") && <Button icon="plus" onClick={() => W.createPlan().then(id => go(`/plans/${id}`), e => toast(errorText(e), "error"))}>New plan</Button>}
      </>} />
      <label className="inline-flex items-center gap-2 text-[13px] text-neutral-600"><input type="checkbox" className="accent-black" checked={showArchived} onChange={e => setShowArchived(e.target.checked)} /> Show archived</label>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {plans.map(p => {
          const v = latestVersion(db.planVersions, p.id);
          const ids = db.planVersions.filter(x => x.planId === p.id).map(x => x.id);
          const subs = db.tenants.filter(t => ids.includes(t.planVersionId) && !["closed", "rejected"].includes(t.status));
          const mrr = subs.reduce((s, t) => s + tenantMrr(t, db), 0);
          return (
            <article key={p.id} className={`flex flex-col rounded-2xl border bg-white p-5 ${p.badge ? "border-black" : "border-neutral-200"} ${p.archivedAt ? "opacity-60" : ""}`}>
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="text-[17px] font-bold text-black">{p.nameEn} <span className="font-medium text-neutral-400">{p.nameBn}</span></h3>
                  <div className="mt-1 flex flex-wrap gap-1.5">
                    <StatusBadge tone={p.visibility === "public" ? "success" : p.visibility === "private" ? "dark" : "neutral"}>{p.visibility}</StatusBadge>
                    {p.badge && <StatusBadge tone="brand" dot={false}>{p.badge}</StatusBadge>}
                    {p.archivedAt && <StatusBadge>archived</StatusBadge>}
                  </div>
                </div>
                <span className="rounded-lg bg-neutral-100 px-2 py-1 text-[12px] font-bold">v{v?.version}</span>
              </div>
              <div className="mt-4 text-[26px] font-bold tracking-tight">{v?.priceMonth ? money(v.priceMonth, { decimals: 0 }) : p.id === "plan_enterprise" ? "Custom" : "Free"}<span className="text-[13px] font-medium text-neutral-500">{v?.priceMonth ? "/mo" : ""}</span></div>
              <div className="mt-3 grid grid-cols-3 gap-2 text-center">
                {[["Shops", subs.length], ["MRR", money(mrr, { decimals: 0 })], ["Features", v?.features.length ?? 0]].map(([l, val]) => (
                  <div key={l as string} className="rounded-xl bg-neutral-50 py-2"><div className="text-[14px] font-bold tabular-nums">{val}</div><div className="text-[11px] text-neutral-500">{l}</div></div>
                ))}
              </div>
              <div className="mt-4 flex flex-wrap gap-2 pt-1">
                <Button size="sm" className="flex-1" onClick={() => go(`/plans/${p.id}`)}>{can("catalogue.edit") ? "Edit" : "View"}</Button>
                {can("catalogue.edit") && <>
                  <Button size="sm" variant="secondary" onClick={() => W.createPlan(p.id).then(id => { toast(`Duplicated ${p.nameEn}`); go(`/plans/${id}`); }, e => toast(errorText(e), "error"))}>Duplicate</Button>
                  <Button size="sm" variant="ghost" onClick={() => W.archivePlan(p.id, !p.archivedAt).then(() => toast(p.archivedAt ? "Plan restored" : `${p.nameEn} archived · ${subs.length} shops keep it`), e => toast(errorText(e), "error"))}>{p.archivedAt ? "Restore" : "Archive"}</Button>
                </>}
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
}

// ── builder ─────────────────────────────────────────────────────────────────────
function PlanBuilder({ planId }: { planId: string }) {
  const db = useWsDb(d => d);
  const { money } = useLocale();
  const { go } = useWs();
  const can = useCan();
  const toast = useToast();
  const plan = db.plans.find(p => p.id === planId);
  const latest = latestVersion(db.planVersions, planId);
  const [meta, setMeta] = useState<Plan | undefined>(plan);
  const [draft, setDraft] = useState<PlanDraft | undefined>(latest);
  const [rules, setRules] = useState<string[]>(db.platform.upgradeRules[planId] ?? []);
  const [openGroups, setOpenGroups] = useState<string[]>(["selling"]);
  const [saveOpen, setSaveOpen] = useState(false);
  useEffect(() => { setMeta(plan); setDraft(latest); setRules(db.platform.upgradeRules[planId] ?? []); }, [planId, latest?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const versionIds = db.planVersions.filter(v => v.planId === planId).map(v => v.id);
  const subscribers = db.tenants.filter(t => versionIds.includes(t.planVersionId) && !["closed", "rejected"].includes(t.status));
  const over = draft ? overLimitShops(subscribers, versionIds, draft.limits) : [];
  if (!plan || !meta || !draft || !latest) return <p className="text-neutral-500">Plan not found.</p>;
  const editable = can("catalogue.edit");
  const dirty = JSON.stringify({ meta, draft: { ...draft, note: undefined }, rules }) !== JSON.stringify({ meta: plan, draft: { ...latest, note: undefined }, rules: db.platform.upgradeRules[planId] ?? [] });
  const feat = (k: FeatureKey, on: boolean) => setDraft({ ...draft, features: on ? [...new Set([...draft.features, k])] : draft.features.filter(f => f !== k) });
  const setLimit = (k: LimitKey, v: number) => setDraft({ ...draft, limits: { ...draft.limits, [k]: v } });

  const summary = (
    <Card title="Summary">
      <div className="text-[28px] font-bold tracking-tight">{draft.priceMonth ? money(draft.priceMonth, { decimals: 0 }) : "Free"}<span className="text-[13px] font-medium text-neutral-500">{draft.priceMonth ? "/mo" : ""}</span></div>
      {draft.priceYear > 0 && <div className="text-[12.5px] text-neutral-500">{money(draft.priceYear, { decimals: 0 })}/yr · saves {Math.max(0, Math.round((1 - draft.priceYear / (draft.priceMonth * 12 || 1)) * 100))}%</div>}
      <ul className="mt-4 space-y-1.5 text-[13px]">
        <li className="flex justify-between"><span className="text-neutral-500">Features</span><b>{draft.features.length} / {FEATURE_KEYS.length}</b></li>
        <li className="flex justify-between"><span className="text-neutral-500">Trial</span><b>{draft.trialDays} days</b></li>
        <li className="flex justify-between"><span className="text-neutral-500">Subscribers</span><b>{subscribers.length}</b></li>
        <li className="flex justify-between"><span className="text-neutral-500">Live version</span><b>v{latest.version}</b></li>
      </ul>
      {over.length > 0 && <div className="mt-3 rounded-xl bg-red-50 p-3 text-[12.5px] text-red-800"><b>{over.length} shop{over.length > 1 ? "s" : ""}</b> would be over the new limits: {over.slice(0, 3).map(t => t.name).join(", ")}{over.length > 3 ? "…" : ""}. They stay on the old version.</div>}
      {editable ? <Button block className="mt-4" disabled={!dirty} onClick={() => setSaveOpen(true)}>Save as v{subscribers.some(t => t.planVersionId === latest.id) ? latest.version + 1 : latest.version}</Button> : <div className="mt-4"><NoPermission what="edit plans" /></div>}
      {dirty && editable && <button onClick={() => { setMeta(plan); setDraft(latest); setRules(db.platform.upgradeRules[planId] ?? []); }} className="mt-2 w-full text-center text-[12.5px] font-semibold text-neutral-500 hover:text-black">Discard changes</button>}
    </Card>
  );

  return (
    <div className="space-y-4 pb-24 lg:pb-0">
      <button onClick={() => go("/plans")} className="inline-flex items-center gap-1 text-[13px] font-semibold text-neutral-500 hover:text-black"><Icon name="chevronLeft" size={15} /> Plans</button>
      <PageHeader eyebrow={`Plan builder · ${plan.archivedAt ? "archived" : plan.visibility}`} title={plan.nameEn} subtitle={`Editing creates v${latest.version + 1} when shops use v${latest.version}.`} />
      <div className="grid gap-4 lg:grid-cols-[1fr_300px]">
        <fieldset disabled={!editable} className="min-w-0 space-y-4">
          <Card title="Details">
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              <TextInput label="Name (English)" value={meta.nameEn} onChange={e => setMeta({ ...meta, nameEn: e.target.value })} />
              <TextInput label="নাম (বাংলা)" value={meta.nameBn} onChange={e => setMeta({ ...meta, nameBn: e.target.value })} />
              <TextInput label="Slug" value={meta.slug} onChange={e => setMeta({ ...meta, slug: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "") })} />
              <Select label="Visibility" value={meta.visibility} onChange={v => setMeta({ ...meta, visibility: v as Plan["visibility"] })} options={[{ value: "public", label: "Public (pricing page)" }, { value: "private", label: "Private (by invite)" }, { value: "legacy", label: "Legacy (no new sign-ups)" }]} />
              <TextInput label="Badge" value={meta.badge ?? ""} onChange={e => setMeta({ ...meta, badge: e.target.value || undefined })} placeholder="Most popular" />
              <TextInput label="Sort order" inputMode="numeric" value={String(meta.sort)} onChange={e => setMeta({ ...meta, sort: Number(e.target.value.replace(/\D/g, "")) || 0 })} />
            </div>
          </Card>
          <Card title="Pricing">
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <MoneyInput label="Monthly" paisa={draft.priceMonth} onChange={v => setDraft({ ...draft, priceMonth: v })} />
              <MoneyInput label="Yearly" paisa={draft.priceYear} onChange={v => setDraft({ ...draft, priceYear: v })} />
              <MoneyInput label="Setup fee" paisa={draft.setupFee} onChange={v => setDraft({ ...draft, setupFee: v })} />
              <TextInput label="Trial days" inputMode="numeric" value={String(draft.trialDays)} onChange={e => setDraft({ ...draft, trialDays: Number(e.target.value.replace(/\D/g, "")) || 0 })} />
            </div>
            <div className="mt-2"><Toggle checked={draft.overageAllowed} onChange={v => setDraft({ ...draft, overageAllowed: v })} label="Allow overage" description="Over the limit → warn and bill extra instead of blocking" /></div>
          </Card>
          <Card title="Limits" subtitle="Leave ∞ on for unlimited">
            <div className="grid gap-3 sm:grid-cols-2">
              {LIMIT_KEYS.map(k => {
                const v = draft.limits[k] ?? 0;
                return (
                  <div key={k} className="flex items-end gap-2">
                    <div className="flex-1"><TextInput label={`${LIMITS[k].label}${LIMITS[k].unit ? ` (${LIMITS[k].unit})` : ""}`} inputMode="numeric" disabled={v === UNLIMITED} value={v === UNLIMITED ? "∞" : String(v)} onChange={e => setLimit(k, Number(e.target.value.replace(/\D/g, "")) || 0)} /></div>
                    <button type="button" onClick={() => setLimit(k, v === UNLIMITED ? 0 : UNLIMITED)} aria-pressed={v === UNLIMITED} className={`h-11 w-11 shrink-0 rounded-xl border text-[18px] font-bold ${v === UNLIMITED ? "border-black bg-black text-brand" : "border-neutral-200 text-neutral-500"}`} title="Unlimited">∞</button>
                  </div>
                );
              })}
            </div>
          </Card>
          <Card title="Features" subtitle="Grouped like the catalogue. Tap a group to open it." pad={false}>
            <ul className="divide-y divide-neutral-100">
              {FEATURE_GROUPS.map(g => {
                const keys = FEATURE_KEYS.filter(k => FEATURES[k].group === g.key);
                if (!keys.length) return null;
                const on = keys.filter(k => draft.features.includes(k)).length;
                const open = openGroups.includes(g.key);
                return (
                  <li key={g.key}>
                    <div className="flex items-center gap-3 px-4 py-3 sm:px-5">
                      <button type="button" onClick={() => setOpenGroups(o => (open ? o.filter(x => x !== g.key) : [...o, g.key]))} className="flex flex-1 items-center gap-2 text-left">
                        <Icon name={open ? "chevronDown" : "chevronRight"} size={15} />
                        <span className="text-[14px] font-semibold">{g.label}</span>
                        <span className="text-[12px] text-neutral-500">{on}/{keys.length}</span>
                      </button>
                      <button type="button" onClick={() => setDraft({ ...draft, features: on === keys.length ? draft.features.filter(f => !keys.includes(f)) : [...new Set([...draft.features, ...keys])] })} className="text-[12.5px] font-semibold text-cyan-800 hover:underline disabled:opacity-40">{on === keys.length ? "Clear all" : "Select all"}</button>
                    </div>
                    {open && (
                      <div className="grid gap-x-6 bg-neutral-50/60 px-4 pb-2 sm:grid-cols-2 sm:px-5">
                        {keys.map(k => <Toggle key={k} checked={draft.features.includes(k)} onChange={v => feat(k, v)} label={say(FEATURES[k].label)} description={k} disabled={!editable} />)}
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          </Card>
          <Card title="Upgrade & downgrade rules" subtitle="Plans a shop on this plan may move to. Downgrades are still blocked when usage is above the target's limits.">
            <div className="flex flex-wrap gap-2">
              {db.plans.filter(p => p.id !== planId).map(p => {
                const on = rules.includes(p.id);
                return <button type="button" key={p.id} onClick={() => setRules(on ? rules.filter(x => x !== p.id) : [...rules, p.id])} aria-pressed={on} className={`rounded-full border px-3.5 py-1.5 text-[13px] font-semibold ${on ? "border-black bg-black text-white" : "border-neutral-200 text-neutral-600"}`}>{on && "✓ "}{p.nameEn}</button>;
              })}
            </div>
            <div className="mt-3 text-[12.5px] text-neutral-500">Included add-ons: {db.addons.filter(a => !a.allowedPlanIds?.length || a.allowedPlanIds.includes(planId)).map(a => a.nameEn).join(", ")}</div>
          </Card>
        </fieldset>
        <div className="hidden lg:block"><div className="sticky top-[84px]">{summary}</div></div>
      </div>
      {/* phone/tablet: summary as a bottom bar */}
      <div className="fixed inset-x-0 bottom-0 z-20 flex items-center gap-3 border-t border-neutral-200 bg-white px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] lg:hidden">
        <div className="min-w-0 flex-1 text-[12.5px]"><b className="text-[15px]">{draft.priceMonth ? money(draft.priceMonth, { decimals: 0 }) : "Free"}</b> · {draft.features.length} features · {subscribers.length} shops</div>
        {editable && <Button disabled={!dirty} onClick={() => setSaveOpen(true)}>Save</Button>}
      </div>
      <SaveDialog open={saveOpen} onClose={() => setSaveOpen(false)} subscribers={subscribers.length} over={over.length} onSave={async mode => {
        let r: Awaited<ReturnType<typeof W.savePlan>>;
        try { r = await W.savePlan(planId, meta, draft, mode, rules); } catch (e) { toast(errorText(e), "error"); return; }
        setSaveOpen(false);
        toast(`Saved v${r.version}${mode === "grandfather" ? " · existing shops kept their version" : ` · ${r.moved} shops ${mode === "migrate_now" ? "moved" : "move at renewal"}`}${r.skipped ? ` · ${r.skipped} skipped (over limits)` : ""}`);
      }} />
    </div>
  );
}

function SaveDialog({ open, onClose, subscribers, over, onSave }: { open: boolean; onClose: () => void; subscribers: number; over: number; onSave: (m: MigrationMode) => void }) {
  const [mode, setMode] = useState<MigrationMode>("grandfather");
  const opts: { v: MigrationMode; t: string; d: string }[] = [
    { v: "grandfather", t: "New subscribers only", d: `Existing ${subscribers} shops keep their current version (grandfathered).` },
    { v: "migrate_renewal", t: "Migrate at next renewal", d: `${subscribers - over} shops move when they renew.${over ? ` ${over} over the limits stay.` : ""}` },
    { v: "migrate_now", t: "Migrate now", d: `${subscribers - over} shops move immediately.${over ? ` ${over} over the limits stay.` : ""}` },
  ];
  return (
    <Dialog open={open} onClose={onClose} title="Save plan" footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button onClick={() => onSave(mode)}>Save version</Button></>}>
      <div className="space-y-2">
        {opts.map(o => (
          <button key={o.v} onClick={() => setMode(o.v)} className={`w-full rounded-xl border p-3.5 text-left ${mode === o.v ? "border-black ring-2 ring-black/5" : "border-neutral-200"}`}>
            <div className="flex items-center gap-2 text-[14px] font-semibold"><span className={`h-4 w-4 rounded-full border-2 ${mode === o.v ? "border-black bg-brand" : "border-neutral-300"}`} />{o.t}</div>
            <div className="mt-1 pl-6 text-[12.5px] text-neutral-500">{o.d}</div>
          </button>
        ))}
      </div>
    </Dialog>
  );
}

// ── compare ─────────────────────────────────────────────────────────────────────
function PlanCompare() {
  const db = useWsDb(d => d);
  const { money } = useLocale();
  const { go } = useWs();
  const [view, setView] = useState<"table" | "cards">("table");
  const cols = useMemo(() => db.plans.filter(p => !p.archivedAt).sort((a, b) => a.sort - b.sort).map(p => ({ p, v: latestVersion(db.planVersions, p.id) as PlanVersion })).filter(c => c.v), [db]);
  return (
    <div className="space-y-4">
      <button onClick={() => go("/plans")} className="inline-flex items-center gap-1 text-[13px] font-semibold text-neutral-500 hover:text-black"><Icon name="chevronLeft" size={15} /> Plans</button>
      <PageHeader eyebrow="Sell" title="Compare plans" actions={<SegmentedControl value={view} onChange={setView} options={[{ value: "table", label: "Table" }, { value: "cards", label: "Pricing cards" }]} />} />
      {view === "cards" ? (
        <div className="-mx-4 flex snap-x snap-mandatory gap-3 overflow-x-auto px-4 pb-2 sm:mx-0 sm:grid sm:grid-cols-2 sm:overflow-visible sm:px-0 xl:grid-cols-5">
          {cols.map(({ p, v }) => (
            <article key={p.id} className={`w-[78vw] shrink-0 snap-center rounded-3xl p-5 sm:w-auto ${p.badge ? "bg-black text-white" : "border border-neutral-200 bg-white"}`}>
              {p.badge && <span className="rounded-full bg-brand px-2.5 py-0.5 text-[11px] font-bold text-black">{p.badge}</span>}
              <h3 className="mt-2 text-[18px] font-bold">{p.nameEn}</h3>
              <div className="mt-2 text-[28px] font-bold">{v.priceMonth ? money(v.priceMonth, { decimals: 0 }) : p.visibility === "private" ? "Custom" : "৳0"}<span className="text-[13px] opacity-60">{v.priceMonth ? "/mo" : ""}</span></div>
              <ul className="mt-4 space-y-1.5 text-[13px]">
                {(["limit.products", "limit.staff", "limit.branches"] as LimitKey[]).map(k => <li key={k} className="flex gap-2"><Icon name="check" size={14} className="mt-0.5 text-brand" stroke={2.4} />{fmtLimit(v.limits[k])} {LIMITS[k].label.toLowerCase()}</li>)}
                <li className="flex gap-2"><Icon name="check" size={14} className="mt-0.5 text-brand" stroke={2.4} />{v.features.length} features</li>
              </ul>
            </article>
          ))}
        </div>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-neutral-200 bg-white">
          <table className="w-full min-w-[720px] text-[13px]">
            <thead className="sticky top-0 bg-white">
              <tr className="border-b border-neutral-200">
                <th className="sticky left-0 z-10 bg-white px-4 py-3 text-left font-semibold text-neutral-500">Plan</th>
                {cols.map(({ p, v }) => <th key={p.id} className="px-3 py-3 text-center"><div className="font-bold text-black">{p.nameEn}</div><div className="font-medium text-neutral-500">{v.priceMonth ? money(v.priceMonth, { decimals: 0 }) : "—"}</div></th>)}
              </tr>
            </thead>
            <tbody>
              {LIMIT_KEYS.map(k => <tr key={k} className="border-b border-neutral-100"><td className="sticky left-0 bg-white px-4 py-2 font-medium">{LIMITS[k].label}</td>{cols.map(({ p, v }) => <td key={p.id} className="px-3 py-2 text-center tabular-nums">{fmtLimit(v.limits[k])}</td>)}</tr>)}
              {FEATURE_GROUPS.map(g => {
                const keys = FEATURE_KEYS.filter(k => FEATURES[k].group === g.key);
                if (!keys.length) return null;
                return [
                  <tr key={g.key} className="bg-neutral-50"><td colSpan={cols.length + 1} className="sticky left-0 px-4 py-2 text-[11px] font-bold uppercase tracking-wider text-neutral-500">{g.label}</td></tr>,
                  ...keys.map(k => <tr key={k} className="border-b border-neutral-100"><td className="sticky left-0 bg-white px-4 py-2">{say(FEATURES[k].label)}</td>{cols.map(({ p, v }) => <td key={p.id} className="px-3 py-2 text-center">{v.features.includes(k) ? <Icon name="check" size={15} className="mx-auto text-cyan-700" stroke={2.4} /> : <span className="text-neutral-300">—</span>}</td>)}</tr>),
                ];
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

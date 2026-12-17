// /workspace/catalogue, /flags and /addons.
import { say } from "../../brand";
import { useState } from "react";
import type { Addon, FeatureFlag } from "../../data/types";
import { FEATURES, FEATURES_BN, FEATURE_GROUPS, FEATURE_KEYS, LIMITS, LIMIT_KEYS, type FeatureKey, type LimitKey } from "../../entitlements";
import { useLocale } from "../../i18n";
import Button from "../../ui/Button";
import { PageHeader, StatusBadge } from "../../ui/Display";
import { MoneyInput, Select, TextInput, Toggle } from "../../ui/Form";
import Icon from "../../ui/Icon";
import Sheet from "../../ui/Sheet";
import { useToast } from "../../ui/Toast";
import { useConfirm, usePrompt } from "../../ui/Confirm";
import { W, connected, errorText, useWsDb } from "../wsData";
import { effectiveFor } from "../effective";
import { Card, NoPermission, SearchBox, Textarea, useCan } from "../kit";

// ── catalogue ───────────────────────────────────────────────────────────────────
export default function Catalogue() {
  const edits = useWsDb(d => d.platform.catalogue);
  const versions = useWsDb(d => d.planVersions);
  const plans = useWsDb(d => d.plans);
  const tenants = useWsDb(d => d.tenants);
  const addons = useWsDb(d => d.addons);
  const can = useCan();
  const toast = useToast();
  const confirm = useConfirm();
  const prompt = usePrompt();
  const [q, setQ] = useState("");
  const [onlyPaused, setOnlyPaused] = useState(false);
  const pausedCount = FEATURE_KEYS.filter(k => edits[k]?.paused).length;
  /** shops whose plan, add-ons or overrides give the feature: the ones a pause reaches */
  const usersOf = (k: FeatureKey) => tenants.filter(t => !["closed", "rejected"].includes(t.status) && effectiveFor(t, { planVersions: versions, addons }).features.has(k)).length;
  const pause = async (k: FeatureKey) => {
    const n = usersOf(k);
    const reason = await prompt({ title: `Pause ${label(k)} for every shop?`, body: `It turns off right away for ${n} shop${n === 1 ? "" : "s"}, whatever their plan, add-ons or overrides say. Their data is kept. Shops see "Temporarily unavailable" with your reason.`, label: "Reason shops will see", placeholder: "e.g. bKash is down; we're fixing it", confirmLabel: "Pause feature", maxLength: 140 });
    if (reason === null) return;
    if (reason.trim().length < 5) { toast("Write a reason of at least 5 characters", "error"); return; }
    try { await W.pauseFeature(k, reason); } catch (e) { toast(errorText(e), "error"); return; }
    toast(`${label(k)} paused for all shops`);
  };
  const resume = async (k: FeatureKey) => {
    if (!(await confirm({ title: `Resume ${label(k)}?`, body: "Shops that have it in their plan, add-ons or overrides get it back right away.", confirmLabel: "Resume feature" }))) return;
    try { await W.resumeFeature(k); } catch (e) { toast(errorText(e), "error"); return; }
    toast(`${label(k)} resumed`);
  };
  const [open, setOpen] = useState<FeatureKey | null>(null);
  const label = (k: FeatureKey) => edits[k]?.labelEn ?? say(FEATURES[k].label);
  const inPlans = (k: FeatureKey) => plans.filter(p => versions.some(v => v.planId === p.id && v.features.includes(k))).map(p => p.nameEn);
  const sel = open ? { k: open, e: edits[open] ?? {} } : null;
  const [form, setForm] = useState({ labelEn: "", labelBn: "", description: "", beta: false, showOnPricing: true });
  const start = (k: FeatureKey) => {
    const e = edits[k] ?? {};
    setForm({ labelEn: e.labelEn ?? say(FEATURES[k].label), labelBn: e.labelBn ?? say(FEATURES_BN[k].label), description: e.description ?? say(FEATURES[k].description), beta: !!e.beta, showOnPricing: e.showOnPricing ?? true });
    setOpen(k);
  };

  return (
    <div className="space-y-4">
      <PageHeader eyebrow="Sell" title="Feature catalogue" subtitle={`${FEATURE_KEYS.length} features · ${LIMIT_KEYS.length} limits. Keys come from code and can't be created here.`} />
      <div className="flex flex-wrap items-center gap-2">
        <div className="min-w-0 flex-1"><SearchBox value={q} onChange={setQ} placeholder="Search features or keys" /></div>
        <button onClick={() => setOnlyPaused(!onlyPaused)} aria-pressed={onlyPaused} className={`inline-flex h-11 items-center gap-2 rounded-xl border px-3.5 text-[13px] font-semibold ${onlyPaused ? "border-black bg-black text-white" : "border-neutral-200 bg-white"}`}>
          <Icon name="pause" size={14} /> Paused · {pausedCount}
        </button>
      </div>
      {onlyPaused && !pausedCount && <Card><p className="text-[13.5px] text-neutral-500">No feature is paused. Every shop gets what its plan, add-ons and overrides give it.</p></Card>}
      {FEATURE_GROUPS.map(g => {
        const keys = FEATURE_KEYS.filter(k => FEATURES[k].group === g.key && (!onlyPaused || edits[k]?.paused) && `${k} ${label(k)}`.toLowerCase().includes(q.toLowerCase()));
        if (!keys.length) return null;
        return (
          <Card key={g.key} title={`${g.label} · ${g.labelBn}`} pad={false}>
            <ul className="divide-y divide-neutral-100">
              {keys.map(k => (
                <li key={k}>
                  <button onClick={() => start(k)} className="flex w-full items-start gap-3 px-4 py-3 text-left hover:bg-neutral-50 sm:px-5">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-[13.5px] font-semibold text-black">{label(k)}</span>
                        <code className="rounded bg-neutral-100 px-1.5 text-[11px] text-neutral-500" title="Code key (read-only)">{k}</code>
                        {edits[k]?.paused && <StatusBadge tone="danger">paused</StatusBadge>}
                        {edits[k]?.beta && <StatusBadge tone="brand" dot={false}>beta</StatusBadge>}
                        {edits[k]?.showOnPricing === false && <StatusBadge dot={false}>hidden on pricing</StatusBadge>}
                      </div>
                      <div className="mt-0.5 truncate text-[12.5px] text-neutral-500">{edits[k]?.paused ? `Paused: ${edits[k]!.paused!.reason}` : edits[k]?.description ?? say(FEATURES[k].description)}</div>
                    </div>
                    <span className="hidden shrink-0 text-[12px] text-neutral-500 sm:block">{inPlans(k).join(", ") || "No plan"}</span>
                  </button>
                </li>
              ))}
            </ul>
          </Card>
        );
      })}
      <Card title="Limits" pad={false}>
        <ul className="divide-y divide-neutral-100">
          {LIMIT_KEYS.map((k: LimitKey) => <li key={k} className="flex items-center gap-3 px-4 py-3 text-[13.5px] sm:px-5"><span className="flex-1 font-semibold">{LIMITS[k].label}</span><code className="rounded bg-neutral-100 px-1.5 text-[11px] text-neutral-500">{k}</code></li>)}
        </ul>
      </Card>
      <Sheet open={!!sel} onClose={() => setOpen(null)} title="Edit catalogue entry" footer={can("catalogue.edit") ? <Button block onClick={() => { if (open) W.editCatalogue(open, form).then(() => { toast("Catalogue updated"); setOpen(null); }, e => toast(errorText(e), "error")); }}>Save</Button> : <NoPermission what="edit the catalogue" />}>
        {sel && (
          <div className="space-y-4">
            <div className="flex items-center gap-2 rounded-xl bg-neutral-50 p-3 text-[12.5px]"><Icon name="lock" size={13} /> Code key <code className="font-semibold">{sel.k}</code> · group {FEATURES[sel.k].group}</div>
            <div className={`rounded-2xl border p-4 ${sel.e.paused ? "border-black" : "border-neutral-200"}`}>
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-[13.5px] font-semibold">{sel.e.paused ? "Paused for every shop" : "Live"}</div>
                  <div className="mt-0.5 text-[12.5px] text-neutral-500">
                    {sel.e.paused
                      ? <>“{sel.e.paused.reason}” · {sel.e.paused.by}, {new Date(sel.e.paused.at).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" })}</>
                      : <>On for {usersOf(sel.k)} shops through plans, add-ons or overrides. Pause turns it off for all of them at once.</>}
                  </div>
                </div>
                {can("catalogue.edit") && (sel.e.paused
                  ? <Button size="sm" icon="play" onClick={() => resume(sel.k)}>Resume</Button>
                  : <Button size="sm" variant="danger" icon="pause" onClick={() => pause(sel.k)}>Pause</Button>)}
              </div>
            </div>
            <div className="text-[12px] text-neutral-500">Which plans include it: <b className="text-neutral-700">{inPlans(sel.k).join(", ") || "none"}</b>. Change that in Plans → Edit; for one shop use Shops → Overrides.</div>
            <TextInput label="Label (English)" value={form.labelEn} onChange={e => setForm({ ...form, labelEn: e.target.value })} />
            <TextInput label="লেবেল (বাংলা)" value={form.labelBn} onChange={e => setForm({ ...form, labelBn: e.target.value })} />
            <Textarea label="Description" value={form.description} onChange={v => setForm({ ...form, description: v })} />
            <Toggle checked={form.beta} onChange={v => setForm({ ...form, beta: v })} label="Beta badge" description="Shows a 'beta' tag next to the feature" />
            <Toggle checked={form.showOnPricing} onChange={v => setForm({ ...form, showOnPricing: v })} label="Show on pricing page" />
          </div>
        )}
      </Sheet>
    </div>
  );
}

// ── flags ───────────────────────────────────────────────────────────────────────
export function Flags() {
  const flags = useWsDb(d => d.platform.flags);
  const tenants = useWsDb(d => d.tenants);
  const can = useCan();
  const toast = useToast();
  const [edit, setEdit] = useState<FeatureFlag | null>(null);
  const [adding, setIsAdding] = useState(false);
  const [busy, setBusy] = useState(false);
  const isNew = !!edit && !flags.some(f => f.key === edit.key);
  const valid = !!edit && edit.label.trim().length > 1 && /^flag\.[a-z0-9_]{2,40}$/.test(edit.key);
  const save = async () => {
    if (!edit) return;
    setBusy(true);
    try {
      await W.saveFlag({ ...edit, label: edit.label.trim() });
      toast(`${edit.label} saved`);
      setEdit(null);
    } catch (e) {
      toast(errorText(e), "error");
    } finally {
      setBusy(false);
    }
  };
  const MODE: Record<FeatureFlag["mode"], string> = { off: "Off", tenants: "Listed shops", percent: "% rollout", all: "On for all" };
  return (
    <div className="space-y-4">
      <PageHeader eyebrow="Sell" title="Feature flags" subtitle="Rollout switches for unfinished work. Kept separate from what plans sell." actions={can("catalogue.edit") && <Button icon="plus" onClick={() => { setIsAdding(true); setEdit({ key: "flag.", label: "", description: "", mode: "off", percent: 0, tenantIds: [], updatedAt: "" }); }}>New flag</Button>} />
      {flags.length === 0 && <Card><p className="text-[13px] text-neutral-500">No flags yet. Add one when a feature should reach a few shops before everyone.</p></Card>}
      <div className="grid gap-3 md:grid-cols-2">
        {flags.map(f => (
          <Card key={f.key} title={f.label} subtitle={f.description} actions={<StatusBadge tone={f.mode === "off" ? "neutral" : f.mode === "all" ? "success" : "brand"}>{f.mode === "percent" ? `${f.percent}%` : f.mode === "tenants" ? `${f.tenantIds.length} shops` : MODE[f.mode]}</StatusBadge>}>
            <div className="flex items-center justify-between gap-3">
              <code className="text-[12px] text-neutral-500">{f.key}</code>
              {can("catalogue.edit") ? <Button size="sm" variant="secondary" onClick={() => { setIsAdding(false); setEdit(f); }}>Change rollout</Button> : <span className="text-[12px] text-neutral-400">View only</span>}
            </div>
            {f.mode === "percent" && <div className="mt-3 h-2 overflow-hidden rounded-full bg-neutral-100"><div className="h-full rounded-full bg-brand" style={{ width: `${f.percent}%` }} /></div>}
          </Card>
        ))}
      </div>
      <Sheet open={!!edit} onClose={() => setEdit(null)} title={adding ? "New flag" : edit?.label ?? ""} footer={<Button block disabled={!valid || (adding && !isNew)} loading={busy} onClick={() => void save()}>{adding ? "Add flag" : "Save rollout"}</Button>}>
        {edit && (
          <div className="space-y-4">
            {adding && (
              <>
                <TextInput label="Name" value={edit.label} onChange={e => setEdit({ ...edit, label: e.target.value })} />
                <TextInput label="Key" value={edit.key} onChange={e => setEdit({ ...edit, key: e.target.value.toLowerCase() })} hint='Starts with "flag." then small letters, digits or _. The code checks this key.' error={!isNew ? "This key is already used." : undefined} />
                <Textarea label="What it switches on" value={edit.description} onChange={v => setEdit({ ...edit, description: v })} />
              </>
            )}
            <div className="grid grid-cols-2 gap-2">
              {(Object.keys(MODE) as FeatureFlag["mode"][]).map(m => <button key={m} onClick={() => setEdit({ ...edit, mode: m })} className={`rounded-xl border p-3 text-left text-[13px] font-semibold ${edit.mode === m ? "border-black ring-2 ring-black/5" : "border-neutral-200"}`}>{MODE[m]}</button>)}
            </div>
            {edit.mode === "percent" && (
              <label className="block">
                <span className="text-[12.5px] font-semibold">Rollout: {edit.percent}% of shops</span>
                <input type="range" min={0} max={100} step={5} value={edit.percent} onChange={e => setEdit({ ...edit, percent: Number(e.target.value) })} className="mt-2 w-full accent-black" />
                <span className="text-[12px] text-neutral-500">Shops are bucketed by a hash of their id, so the same shops stay in as you raise it.</span>
              </label>
            )}
            {edit.mode === "tenants" && (
              <ul className="max-h-[50dvh] divide-y divide-neutral-100 overflow-y-auto rounded-xl border border-neutral-200">
                {tenants.map(t => (
                  <li key={t.id}><label className="flex cursor-pointer items-center gap-3 px-3 py-2.5 text-[13px]"><input type="checkbox" className="accent-black" checked={edit.tenantIds.includes(t.id)} onChange={e => setEdit({ ...edit, tenantIds: e.target.checked ? [...edit.tenantIds, t.id] : edit.tenantIds.filter(x => x !== t.id) })} />{t.name}<span className="ml-auto text-neutral-400">{t.district}</span></label></li>
                ))}
              </ul>
            )}
          </div>
        )}
      </Sheet>
    </div>
  );
}

// ── add-ons ─────────────────────────────────────────────────────────────────────
export function Addons() {
  const addons = useWsDb(d => d.addons);
  const plans = useWsDb(d => d.plans);
  const tenants = useWsDb(d => d.tenants);
  const { money } = useLocale();
  const can = useCan();
  const toast = useToast();
  const [edit, setEdit] = useState<Addon | null>(null);
  const blank: Addon = { id: `ad_${Date.now().toString(36)}`, key: "addon.new", nameEn: "", nameBn: "", billing: "month", price: 0, grantsFeatures: [], limitIncrements: {}, maxQty: 1, allowedPlanIds: [] };
  const valid = !!edit && edit.nameEn.trim().length > 1 && /^addon\.[a-z0-9_]+$/.test(edit.key) && (!connected || edit.nameBn.trim().length > 0);
  return (
    <div className="space-y-4">
      <PageHeader eyebrow="Sell" title="Add-ons & packs" subtitle="Extras shops buy on top of their plan." actions={can("catalogue.edit") && <Button icon="plus" onClick={() => setEdit(blank)}>New add-on</Button>} />
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {addons.map(a => {
          const users = tenants.filter(t => t.addons.some(x => x.addonId === a.id)).length;
          return (
            <article key={a.id} className={`flex flex-col rounded-2xl border border-neutral-200 bg-white p-4 ${a.archived ? "opacity-60" : ""}`}>
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0"><h3 className="truncate text-[15px] font-bold">{a.nameEn}</h3><div className="text-[12px] text-neutral-500">{a.nameBn}</div></div>
                <div className="text-right"><div className="text-[16px] font-bold">{money(a.price, { decimals: 0 })}</div><div className="text-[11px] text-neutral-500">{a.billing === "once" ? "one-time" : `per ${a.billing === "year" ? "year" : "month"}`}</div></div>
              </div>
              <div className="mt-3 flex flex-wrap gap-1.5 text-[11.5px]">
                {a.grantsFeatures.map(f => <span key={f} className="rounded-full bg-cyan-50 px-2 py-0.5 font-medium text-cyan-800">{say(FEATURES[f].label)}</span>)}
                {Object.entries(a.limitIncrements).map(([k, v]) => <span key={k} className="rounded-full bg-neutral-100 px-2 py-0.5 font-medium">+{v} {LIMITS[k as LimitKey].label.toLowerCase()}</span>)}
              </div>
              <div className="mt-auto flex items-center justify-between pt-4 text-[12px] text-neutral-500">
                <span>{users} shops · max {a.maxQty} · {a.allowedPlanIds?.length ? a.allowedPlanIds.map(id => plans.find(p => p.id === id)?.nameEn).join(", ") : "all plans"}</span>
                {can("catalogue.edit") && <Button size="sm" variant="secondary" onClick={() => setEdit(a)}>Edit</Button>}
              </div>
            </article>
          );
        })}
      </div>
      <Sheet open={!!edit} onClose={() => setEdit(null)} title={edit?.nameEn || "New add-on"} width={480} footer={<Button block disabled={!valid} onClick={() => { if (edit) W.saveAddon(edit).then(() => { toast("Add-on saved"); setEdit(null); }, e => toast(errorText(e), "error")); }}>Save add-on</Button>}>
        {edit && (
          <div className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <TextInput label="Name (English)" value={edit.nameEn} onChange={e => setEdit({ ...edit, nameEn: e.target.value })} />
              <TextInput label="নাম (বাংলা)" value={edit.nameBn} onChange={e => setEdit({ ...edit, nameBn: e.target.value })} />
            </div>
            <TextInput label="Key" value={edit.key} onChange={e => setEdit({ ...edit, key: e.target.value.toLowerCase() })} error={/^addon\.[a-z0-9_]+$/.test(edit.key) ? undefined : "Use addon.something_like_this"} />
            <div className="grid gap-4 sm:grid-cols-3">
              <Select label="Billing" value={edit.billing} onChange={v => setEdit({ ...edit, billing: v as Addon["billing"] })} options={[{ value: "month", label: "Monthly" }, { value: "year", label: "Yearly" }, { value: "once", label: "One-time" }]} />
              <MoneyInput label="Price" paisa={edit.price} onChange={v => setEdit({ ...edit, price: v })} />
              <TextInput label="Max quantity" inputMode="numeric" value={String(edit.maxQty)} onChange={e => setEdit({ ...edit, maxQty: Math.max(1, Number(e.target.value.replace(/\D/g, "")) || 1) })} />
            </div>
            <div>
              <div className="mb-1.5 text-[12.5px] font-semibold">Limit increments (per unit)</div>
              <div className="grid grid-cols-2 gap-2">
                {LIMIT_KEYS.map(k => <label key={k} className="flex items-center gap-2 rounded-xl border border-neutral-200 px-2.5 py-1.5 text-[12.5px]"><span className="flex-1 truncate">{LIMITS[k].label}</span><input inputMode="numeric" value={edit.limitIncrements[k] ?? ""} placeholder="0" onChange={e => { const n = Number(e.target.value.replace(/\D/g, "")); const li = { ...edit.limitIncrements }; if (n) li[k] = n; else delete li[k]; setEdit({ ...edit, limitIncrements: li }); }} className="w-16 rounded-lg bg-neutral-50 px-2 py-1 text-right outline-none focus:ring-2 focus:ring-black/10" /></label>)}
              </div>
            </div>
            <div>
              <div className="mb-1.5 text-[12.5px] font-semibold">Grants features</div>
              <select multiple value={edit.grantsFeatures} onChange={e => setEdit({ ...edit, grantsFeatures: [...e.target.selectedOptions].map(o => o.value as FeatureKey) })} className="h-40 w-full rounded-xl border border-neutral-200 p-2 text-[13px]">
                {FEATURE_KEYS.map(k => <option key={k} value={k}>{say(FEATURES[k].label)}</option>)}
              </select>
              <div className="mt-1 text-[12px] text-neutral-500">Ctrl/⌘-click to pick several.</div>
            </div>
            <div>
              <div className="mb-1.5 text-[12.5px] font-semibold">Allowed plans (none = all)</div>
              <div className="flex flex-wrap gap-2">{plans.map(p => { const on = edit.allowedPlanIds?.includes(p.id); return <button key={p.id} onClick={() => setEdit({ ...edit, allowedPlanIds: on ? edit.allowedPlanIds!.filter(x => x !== p.id) : [...(edit.allowedPlanIds ?? []), p.id] })} className={`rounded-full border px-3 py-1 text-[12.5px] font-semibold ${on ? "border-black bg-black text-white" : "border-neutral-200"}`}>{p.nameEn}</button>; })}</div>
            </div>
            <Toggle checked={!!edit.archived} onChange={v => setEdit({ ...edit, archived: v })} label="Archived" description="Hidden from new purchases; current shops keep it" />
          </div>
        )}
      </Sheet>
    </div>
  );
}

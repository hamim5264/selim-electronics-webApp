// /workspace/shops/:id/:tab: everything about one shop in one place (doc §3.1).
import { supportUrl } from "../../api/supportMode";
import { useEffect, useMemo, useState } from "react";
import { useMockDb } from "../../data/mock/store";
import type { MockDb, PlatformInvoice, Tenant } from "../../data/types";
import { FEATURES, FEATURE_KEYS, LIMITS, LIMIT_KEYS, UNLIMITED, type FeatureKey, type LimitKey } from "../../entitlements";
import { useLocale } from "../../i18n";
import { STAFF } from "../../data/mock/catalog";
import Avatar from "../../ui/Avatar";
import Button from "../../ui/Button";
import DataView from "../../ui/DataView";
import { StatusBadge } from "../../ui/Display";
import { Select, TextInput, Toggle } from "../../ui/Form";
import Icon from "../../ui/Icon";
import { EmptyState } from "../../ui/States";
import { useToast } from "../../ui/Toast";
import * as A from "../actions";
import { periodLeft, planPrice } from "@devengine/core/platform/billing";
import { LIFECYCLE, TRANSITION_VERB, allowedTransitions, downgradeBlockers, latestVersion, prorate, tenantHealth, tenantMrr } from "../logic";
import { Card, ExportMenu, KV, NoPermission, ReasonDialog, Tabs, Textarea, duration, relTime, useCan, useMember, useWs, VERTICAL_LABEL } from "../kit";
import { downloadInvoicePdf, exportTables, tk } from "../export";
import { METHOD, cashBack, cashIn, invoiceDoc, invoiceRegister, paymentsReport, periodRange } from "../reports";
import { effectiveFor } from "../effective";
import { AuditList } from "./Audit";
import { W, connected, errorText, useWsDb, wsNow } from "../wsData";
import { Claims, CreditDialog, INV_TONE, KIND, PaymentDialog } from "./billingParts";
import * as Care from "../connected/ShopCare";
import { loadPlatformState } from "../connected/platformState";
import { HealthRing, UsageRow, ShopPicture } from "./shopParts";
import { say } from "../../brand";

const TABS = [
  ["summary", "Summary"], ["plan", "Plan & add-ons"], ["overrides", "Overrides"], ["usage", "Usage"], ["billing", "Billing"],
  ["lifecycle", "Lifecycle"], ["staff", "Staff"], ["support", "Support access"], ["activity", "Activity"], ["notes", "Notes"], ["data", "Data"],
] as const;
type Tab = (typeof TABS)[number][0];
/** The prototype has no data to copy or delete. */
const tabsFor = () => TABS.filter(([k]) => connected || k !== "data");

/** Re-render every `ms` so timers and expiring overrides update without a reload. */
export function useTick(ms = 1000) {
  const [, set] = useState(0);
  useEffect(() => { const id = setInterval(() => set(x => x + 1), ms); return () => clearInterval(id); }, [ms]);
}

export default function Shop360() {
  const { route, go } = useWs();
  const db = useWsDb(d => d);
  const t = db.tenants.find(x => x.id === route.id);
  const tab = (tabsFor().some(([k]) => k === route.tab) ? route.tab : "summary") as Tab;
  if (!t) return <EmptyState icon="store" title="Shop not found" body="It may have been removed." action={<Button onClick={() => go("/shops")}>Back to shops</Button>} />;
  const pv = db.planVersions.find(v => v.id === t.planVersionId);
  const plan = db.plans.find(p => p.id === pv?.planId), website = connected ? db.platform.storeUse?.find(u => u.tenantId === t.id)?.url : undefined;

  return (
    <div className="space-y-4">
      <button onClick={() => go("/shops")} className="inline-flex items-center gap-1 text-[13px] font-semibold text-neutral-500 hover:text-black"><Icon name="chevronLeft" size={15} /> Shops</button>
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 items-center gap-3">
          <ShopPicture t={t} size={52} />
          <div className="min-w-0">
            <h1 className="truncate text-[22px] font-bold tracking-tight text-black sm:text-[26px]">{t.name}</h1>
            <div className="mt-1 flex flex-wrap items-center gap-2 text-[12.5px] text-neutral-500">
              <StatusBadge tone={LIFECYCLE[t.status].tone}>{LIFECYCLE[t.status].label}</StatusBadge>
              {t.erasedAt && <StatusBadge tone="dark">Data deleted</StatusBadge>}
              <span>{plan?.nameEn} v{pv?.version}</span>·<span>/{t.slug}</span>·<span>{VERTICAL_LABEL[t.vertical]}</span>
            </div>
          </div>
        </div>
        {!connected && <ShopQuickActions t={t} />}
        {website && <a href={website} target="_blank" rel="noreferrer" className="inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-xl border border-neutral-200 bg-white px-4 text-[13.5px] font-semibold text-black hover:border-black"><Icon name="globe" size={16} /> View website</a>}
      </div>
      <Tabs value={tab} onChange={v => go(`/shops/${t.id}/${v}`)} tabs={tabsFor().map(([value, label]) => ({ value, label }))} />
      {tab === "summary" && !connected && <Summary t={t} db={db} />}
      {tab === "plan" && <PlanTab t={t} db={db} />}
      {tab === "overrides" && <Overrides t={t} />}
      {tab === "usage" && <Usage t={t} db={db} />}
      {tab === "billing" && <Billing t={t} db={db} />}
      {tab === "lifecycle" && <Lifecycle t={t} db={db} />}
      {tab === "staff" && !connected && <Staff t={t} />}
      {tab === "support" && <SupportAccess t={t} db={db} />}
      {tab === "activity" && !connected && <Card title="Activity" subtitle={say("Everything DevEngine staff and the system did to this shop")} pad={false}><AuditList entries={db.platform.audit.filter(e => e.tenantId === t.id)} /></Card>}
      {tab === "notes" && !connected && <Notes t={t} db={db} />}
      {connected && <CareTabs key={t.id} tab={tab} t={t} db={db} />}
    </div>
  );
}

/** API mode: the tabs that need more than the snapshot. The shop's care is loaded once for all of them. */
function CareTabs({ tab, t, db }: { tab: Tab; t: Tenant; db: MockDb }) {
  const care = Care.useCare(t.id);
  if (tab === "summary") return <Care.Summary t={t} db={db} care={care} />;
  if (tab === "staff") return <Care.People t={t} care={care} />;
  if (tab === "activity") return <Care.Activity t={t} />;
  if (tab === "notes") return <Care.Notes t={t} care={care} />;
  if (tab === "data") return <Care.Data t={t} care={care} />;
  return null;
}

function ShopQuickActions({ t }: { t: Tenant }) {
  const { go, openShopAdmin, openStorefront } = useWs();
  const session = useMockDb(d => A.activeSession(d, t.id));
  return (
    <div className="flex flex-wrap gap-2">
      <Button variant="secondary" icon="globe" onClick={() => openStorefront(t.slug)}>Storefront</Button>
      {session ? <Button variant="brand" icon="eye" onClick={() => openShopAdmin(t.slug)}>Open shop admin</Button> : <Button variant="secondary" icon="eye" onClick={() => go(`/shops/${t.id}/support`)}>View as shop</Button>}
    </div>
  );
}

// ── Summary ─────────────────────────────────────────────────────────────────────
function Summary({ t, db }: { t: Tenant; db: MockDb }) {
  const { money, date } = useLocale();
  const eff = effectiveFor(t, db);
  const health = tenantHealth(t, db);
  const h = t.health;
  const now = wsNow();
  const pinned = db.platform.notes.filter(n => n.tenantId === t.id && n.pinned);
  return (
    <div className="grid gap-4 lg:grid-cols-3">
      <Card title="Health" className="lg:col-span-1">
        <div className="flex items-center gap-4">
          <HealthRing score={health} />
          <ul className="space-y-1 text-[12.5px] text-neutral-600">
            <li>Active {h?.activeDays14 ?? 0}/14 days</li>
            <li>{h?.sales7d ?? 0} sales in 7 days</li>
            <li>Setup {h?.setupDone ?? 0}/{h?.setupTotal ?? 8} steps</li>
            <li>{db.platform.tickets.filter(x => x.tenantId === t.id && x.status !== "solved").length} open tickets</li>
          </ul>
        </div>
      </Card>
      <Card title="Subscription">
        <KV k="MRR" v={money(tenantMrr(t, db), { decimals: 0 })} />
        <KV k="Billing" v={`${t.billingCycle === "year" ? "Yearly" : "Monthly"}${t.autoRenew ? " · auto-renew" : " · pay link"}`} />
        {t.trialEndsAt && t.status === "trialing" && <KV k="Trial ends" v={date(t.trialEndsAt)} />}
        {t.currentPeriodEnd && <KV k="Renews" v={date(t.currentPeriodEnd)} />}
        <KV k="Member since" v={date(t.createdAt)} />
        <KV k="Last active" v={t.lastActiveAt ? relTime(t.lastActiveAt, now) : "—"} />
      </Card>
      <Card title="Owner">
        <KV k="Name" v={t.ownerName} />
        <KV k="Phone" v={<a className="underline" href={`tel:${t.ownerPhone}`}>{t.ownerPhone}</a>} />
        <KV k="Email" v={t.email ?? "—"} />
        <KV k="District" v={t.district} />
        <a href={`https://wa.me/${t.ownerPhone.replace(/\D/g, "")}`} target="_blank" rel="noreferrer" className="mt-2 inline-flex items-center gap-1.5 text-[13px] font-semibold text-cyan-800 hover:underline"><Icon name="send" size={13} /> WhatsApp owner</a>
      </Card>
      <Card title="Key usage" className="lg:col-span-2">
        <div className="grid gap-4 sm:grid-cols-2">
          {(["limit.products", "limit.staff", "limit.branches", "limit.registers"] as LimitKey[]).map(k => <UsageRow key={k} k={k} used={t.usage[k] ?? 0} max={eff.limits[k]} />)}
        </div>
      </Card>
      <Card title={`Branches (${t.branches.length})`}>
        <ul className="space-y-2">{t.branches.map(b => <li key={b.id} className="flex items-center justify-between text-[13px]"><span className="font-medium">{b.nameEn}{b.isDefault && <span className="ml-1.5 text-[11px] text-neutral-400">default</span>}</span><span className="text-neutral-500">{b.kind} · {b.district}</span></li>)}</ul>
        {pinned.length > 0 && <div className="mt-4 rounded-xl bg-amber-50 p-3 text-[12.5px] text-amber-900"><b>Pinned:</b> {pinned[0].body}</div>}
      </Card>
    </div>
  );
}

// ── Plan & add-ons ──────────────────────────────────────────────────────────────
function PlanTab({ t, db }: { t: Tenant; db: MockDb }) {
  const { money, date } = useLocale();
  const can = useCan();
  const toast = useToast();
  const current = db.planVersions.find(v => v.id === t.planVersionId);
  // The upgrade rules are for what a shop may choose itself; staff can give any plan, also a private one made for this shop.
  const targets = db.plans.filter(p => !p.archivedAt && p.id !== current?.planId).map(p => ({ p, v: latestVersion(db.planVersions, p.id)! })).filter(x => x.v);
  const [target, setTarget] = useState(targets[0]?.v.id ?? "");
  const [timing, setTiming] = useState<"now" | "renewal">("now");
  const [bill, setBill] = useState(true);
  const tv = db.planVersions.find(v => v.id === target);
  const daysLeft = t.currentPeriodEnd ? Math.max(0, Math.ceil((new Date(t.currentPeriodEnd).getTime() - wsNow().getTime()) / 86400000)) : 30;
  // API mode: the same days and prices the server bills with; a trial or a shop that stands still isn't prorated
  const cycle = t.billingCycle ?? "month", period = connected && t.status === "active" && t.currentPeriodEnd && daysLeft > 0 ? periodLeft(wsNow(), new Date(t.currentPeriodEnd), cycle) : null;
  const pr = !tv || !current ? null : connected ? period && prorate(planPrice(current, cycle), planPrice(tv, cycle), period.daysLeft, period.daysInPeriod) : prorate(current.priceMonth, tv.priceMonth, daysLeft);
  const blockers = tv ? downgradeBlockers(t.usage, tv.limits) : [];
  const pending = db.planVersions.find(v => v.id === t.pendingPlanVersionId);
  const editable = can("tenants.control");

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card title="Change plan" subtitle={`Now on ${db.plans.find(p => p.id === current?.planId)?.nameEn} v${current?.version} · ${money(planPrice(current, cycle), { decimals: 0 })}/${cycle === "year" ? "yr" : "mo"}`}>
        {pending && <div className="mb-4 rounded-xl bg-cyan-50 p-3 text-[13px] text-cyan-900">Scheduled: moves to <b>{db.plans.find(p => p.id === pending.planId)?.nameEn} v{pending.version}</b> at renewal{t.currentPeriodEnd ? ` (${date(t.currentPeriodEnd)})` : ""}.</div>}
        {!editable ? <NoPermission what="change plans" /> : (
          <div className="space-y-4">
            <Select label="New plan" value={target} onChange={setTarget} options={targets.map(x => ({ value: x.v.id, label: `${x.p.nameEn} v${x.v.version} · ${money(planPrice(x.v, cycle), { decimals: 0 })}/${cycle === "year" ? "yr" : "mo"}` }))} />
            <div className="grid grid-cols-2 gap-2">
              {(["now", "renewal"] as const).map(k => (
                <button key={k} onClick={() => setTiming(k)} className={`rounded-xl border p-3 text-left text-[13px] ${timing === k ? "border-black ring-2 ring-black/5" : "border-neutral-200"}`}>
                  <div className="font-semibold">{k === "now" ? "Apply now" : "At renewal"}</div>
                  <div className="text-[12px] text-neutral-500">{k === "now" ? (connected && !period ? "Nothing to prorate" : "Prorated for the days left") : "No charge until renewal"}</div>
                </button>
              ))}
            </div>
            {pr && timing === "now" && (
              <div className="rounded-xl bg-neutral-50 p-3 text-[13px]">
                <KV k={`Credit for ${pr.daysLeft} unused days`} v={`− ${money(pr.credit)}`} />
                <KV k={`New plan for ${pr.daysLeft} days`} v={money(pr.charge)} />
                <div className="mt-1 border-t border-neutral-200 pt-1"><KV k={pr.dueNow ? "Due now (plus VAT)" : connected ? "Becomes the shop's credit" : "Added to wallet credit"} v={<b>{money(pr.dueNow || pr.walletCredit)}</b>} /></div>
                {connected && <Toggle checked={bill} onChange={setBill} label={pr.dueNow ? "Bill the difference" : "Give the difference back"} description={pr.dueNow ? "The shop has the plan at once and pays within three days, or it becomes past due" : "As credit for its next bills"} />}
              </div>
            )}
            {blockers.length > 0 && (
              <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-[13px] text-red-800">
                <b>Can't downgrade:</b> usage is above the new plan's limits.
                <ul className="mt-1 list-disc pl-5">{blockers.map(b => <li key={b.key}>{LIMITS[b.key].label}: {b.used} used, plan allows {b.limit}</li>)}</ul>
              </div>
            )}
            <Button block disabled={!tv || blockers.length > 0} onClick={async () => {
              let err: string | null;
              try { err = await W.changePlan(t.id, target, timing, bill); } catch (e) { err = errorText(e); }
              toast(err ?? (timing === "now" ? (connected ? "Plan changed" : "Plan changed · owner notified (simulated)") : "Plan change scheduled for renewal"), err ? "error" : "success");
            }}>{timing === "now" ? "Change plan now" : "Schedule change"}</Button>
          </div>
        )}
      </Card>
      <Card title="Add-ons" subtitle={connected ? "Added here they work at once and are on the next bill. Nothing is charged for the days until then." : "Monthly add-ons bill with the plan; one-time ones bill now"}>
        <ul className="divide-y divide-neutral-100">
          {db.addons.filter(a => !a.archived).map(a => {
            const qty = t.addons.find(x => x.addonId === a.id)?.qty ?? 0;
            const sms = connected && a.billing === "once" && !!a.limitIncrements["limit.sms_month"]; // bought by the shop on its billing page
            const allowed = !sms && (!a.allowedPlanIds?.length || a.allowedPlanIds.includes(current?.planId ?? ""));
            return (
              <li key={a.id} className="flex items-center gap-3 py-2.5">
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[13.5px] font-semibold text-black">{a.nameEn}</div>
                  <div className="text-[12px] text-neutral-500">{money(a.price, { decimals: 0 })}{a.billing === "once" ? " once" : `/${a.billing === "year" ? "yr" : "mo"}`}{sms ? " · the shop buys these itself" : !allowed && " · not for this plan"}</div>
                </div>
                {editable && allowed ? (
                  <div className="flex items-center rounded-xl border border-neutral-200">
                    <button aria-label={`Fewer ${a.nameEn}`} disabled={qty === 0} onClick={() => W.setTenantAddon(t.id, a.id, qty - 1).catch(e => toast(errorText(e), "error"))} className="flex h-8 w-8 items-center justify-center disabled:opacity-30"><Icon name="minus" size={14} /></button>
                    <span className="w-7 text-center text-[13px] font-bold tabular-nums">{qty}</span>
                    <button aria-label={`More ${a.nameEn}`} disabled={qty >= a.maxQty} onClick={() => W.setTenantAddon(t.id, a.id, qty + 1).catch(e => toast(errorText(e), "error"))} className="flex h-8 w-8 items-center justify-center disabled:opacity-30"><Icon name="plus" size={14} /></button>
                  </div>
                ) : <span className="text-[13px] font-bold tabular-nums">{qty || "—"}</span>}
              </li>
            );
          })}
        </ul>
      </Card>
    </div>
  );
}

// ── Overrides ───────────────────────────────────────────────────────────────────
const EXPIRY = [
  { value: "none", label: "Never (until revoked)", ms: 0 },
  { value: "1m", label: "In 1 minute (demo)", ms: 60000 },
  { value: "1h", label: "In 1 hour", ms: 3600000 },
  { value: "7d", label: "In 7 days", ms: 7 * 86400000 },
  { value: "30d", label: "In 30 days", ms: 30 * 86400000 },
];
function Overrides({ t }: { t: Tenant }) {
  useTick(5000);
  const { date } = useLocale();
  const can = useCan();
  const toast = useToast();
  const [kind, setKind] = useState<"feature" | "limit">("feature");
  const [fkey, setFkey] = useState<FeatureKey>("promo.loyalty");
  const [lkey, setLkey] = useState<LimitKey>("limit.products");
  const [fval, setFval] = useState(true);
  const [lval, setLval] = useState("2000");
  const [exp, setExp] = useState("7d");
  const [reason, setReason] = useState("");
  const now = wsNow();
  const live = (o: Tenant["overrides"][number]) => !o.revokedAt && (!o.expiresAt || new Date(o.expiresAt) > now);
  const ok = reason.trim().length >= 10 && (kind === "feature" || /^-?\d+$/.test(lval));

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_1.2fr]">
      <Card title="Add override" subtitle="Beats the plan and add-ons for this shop only">
        {!can("tenants.control") ? <NoPermission what="add overrides" /> : (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-2">{(["feature", "limit"] as const).map(k => <Button key={k} variant={kind === k ? "primary" : "secondary"} onClick={() => setKind(k)}>{k === "feature" ? "Feature" : "Limit"}</Button>)}</div>
            {kind === "feature" ? (
              <>
                <Select label="Feature" value={fkey} onChange={v => setFkey(v as FeatureKey)} options={FEATURE_KEYS.map(k => ({ value: k, label: `${say(FEATURES[k].label)} · ${k}` }))} />
                <Toggle checked={fval} onChange={setFval} label={fval ? "Turn ON for this shop" : "Turn OFF for this shop"} description="Off overrides hide a feature even when the plan includes it." />
              </>
            ) : (
              <>
                <Select label="Limit" value={lkey} onChange={v => setLkey(v as LimitKey)} options={LIMIT_KEYS.map(k => ({ value: k, label: LIMITS[k].label }))} />
                <TextInput label="New value" inputMode="numeric" value={lval} onChange={e => setLval(e.target.value.replace(/[^\d-]/g, ""))} hint="Absolute value. −1 means unlimited." />
              </>
            )}
            <Select label="Expires" value={exp} onChange={setExp} options={EXPIRY.filter(e => !connected || e.value !== "1m").map(e => ({ value: e.value, label: e.label }))} />
            <Textarea label="Reason" value={reason} onChange={setReason} placeholder="e.g. Eid campaign trial agreed on call with owner" hint={`${reason.trim().length}/10 characters minimum`} />
            <Button block disabled={!ok} onClick={async () => {
              const ms = EXPIRY.find(e => e.value === exp)!.ms;
              try {
                await W.addOverride(t.id, { kind, key: kind === "feature" ? fkey : lkey, value: kind === "feature" ? fval : Number(lval), reason: reason.trim(), expiresAt: ms ? new Date(wsNow().getTime() + ms).toISOString() : null });
              } catch (e) { toast(errorText(e), "error"); return; }
              setReason("");
              toast("Override added · applies immediately");
            }}>Add override</Button>
          </div>
        )}
      </Card>
      <Card title="Overrides" subtitle={`${t.overrides.filter(live).length} live`} pad={false}>
        {t.overrides.length === 0 ? <div className="p-5 text-[13px] text-neutral-500">No overrides. This shop gets exactly its plan and add-ons.</div> : (
          <ul className="divide-y divide-neutral-100">
            {t.overrides.map(o => {
              const isLive = live(o);
              const label = o.kind === "feature" ? FEATURES[o.key as FeatureKey]?.label : LIMITS[o.key as LimitKey]?.label;
              return (
                <li key={o.id} className={`flex items-start gap-3 px-4 py-3 sm:px-5 ${isLive ? "" : "opacity-55"}`}>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-[13.5px] font-semibold text-black">{label}</span>
                      <code className="rounded bg-neutral-100 px-1.5 text-[11px] text-neutral-600">{o.key}</code>
                      <StatusBadge tone={isLive ? "brand" : "neutral"}>{o.kind === "feature" ? (o.value ? "ON" : "OFF") : o.value === UNLIMITED ? "∞" : String(o.value)}</StatusBadge>
                    </div>
                    <div className="mt-1 text-[12.5px] text-neutral-600">{o.reason}</div>
                    <div className="mt-0.5 text-[11.5px] text-neutral-400">
                      {o.createdBy} · {date(o.createdAt)} · {o.revokedAt ? "revoked" : o.expiresAt ? (isLive ? `expires in ${duration((new Date(o.expiresAt).getTime() - now.getTime()) / 60000)}` : "expired") : "no expiry"}
                    </div>
                  </div>
                  {isLive && can("tenants.control") && <Button size="sm" variant="ghost" onClick={() => W.revokeOverride(t.id, o.id).then(() => toast("Override revoked"), e => toast(errorText(e), "error"))}>Revoke</Button>}
                </li>
              );
            })}
          </ul>
        )}
      </Card>
    </div>
  );
}

// ── Usage ───────────────────────────────────────────────────────────────────────
function Spark({ seed, end }: { seed: number; end: number }) {
  const pts = Array.from({ length: 30 }, (_, i) => Math.max(0, end * (0.6 + 0.4 * (i / 29)) + Math.sin(seed + i * 0.9) * end * 0.06));
  const max = Math.max(1, ...pts);
  return <svg viewBox="0 0 120 28" className="h-7 w-28" aria-hidden><path d={pts.map((p, i) => `${i ? "L" : "M"}${(i * 120) / 29},${26 - (p / max) * 24}`).join(" ")} fill="none" stroke="#00A9CC" strokeWidth="1.6" /></svg>;
}
function Usage({ t, db }: { t: Tenant; db: MockDb }) {
  const eff = effectiveFor(t, db);
  return (
    <Card title="Usage against limits" subtitle={`Effective limits = plan + add-ons + overrides${connected ? "" : " · 30-day trend"}`}>
      <div className="grid gap-x-8 gap-y-5 md:grid-cols-2">
        {LIMIT_KEYS.map((k, i) => (
          <div key={k} className="flex items-end gap-4">
            <div className="flex-1"><UsageRow k={k} used={t.usage[k] ?? 0} max={eff.limits[k]} /></div>
            {!connected && <Spark seed={i + t.name.length} end={t.usage[k] ?? 0} />}
          </div>
        ))}
      </div>
    </Card>
  );
}

// ── Billing ─────────────────────────────────────────────────────────────────────
function Billing({ t, db }: { t: Tenant; db: MockDb }) {
  const { money, date } = useLocale();
  const can = useCan();
  const { go } = useWs();
  const [pay, setPay] = useState<PlatformInvoice | "credit" | null>(null);
  const [credits, setCredits] = useState(false);
  const invoices = db.platform.invoices.filter(i => i.tenantId === t.id);
  const payments = db.platform.payments.filter(p => p.tenantId === t.id);
  const credit = connected ? t.credit ?? 0 : payments.filter(p => !p.invoiceId && p.status === "succeeded").reduce((s, p) => s + p.amount, 0);
  const paid = payments.filter(p => cashIn(p) || cashBack(p)).reduce((s, p) => s + p.amount, 0);
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <Card><div className="text-[12px] text-neutral-500">Outstanding</div><div className="mt-1 text-[20px] font-bold">{money(invoices.filter(i => i.status === "open").reduce((s, i) => s + i.total, 0), { decimals: 0 })}</div></Card>
        <Card><div className="text-[12px] text-neutral-500">Paid (all time)</div><div className="mt-1 text-[20px] font-bold">{money(paid, { decimals: 0 })}</div></Card>
        <Card className="col-span-2 sm:col-span-1"><div className="text-[12px] text-neutral-500">Unapplied credit</div><div className="mt-1 text-[20px] font-bold">{money(credit, { decimals: 0 })}</div></Card>
      </div>
      {connected && <Claims tenantId={t.id} />}
      {connected && (
        <div className="flex flex-wrap gap-x-6 gap-y-1 rounded-2xl border border-neutral-200 px-4 py-3 text-[13px] text-neutral-600 sm:px-5">
          <span>Pays <b className="text-black">{t.billingCycle === "year" ? "yearly" : "monthly"}</b>{t.nextBillingCycle && `, ${t.nextBillingCycle === "year" ? "yearly" : "monthly"} from the next bill`}</span>
          <span>Auto-renew from credit <b className="text-black">{t.autoRenew ? "on" : "off"}</b></span>
          {t.couponCode && <span>Coupon <b className="text-black">{t.couponCode}</b></span>}
          {t.cancelAt && <span className="text-red-700">Cancelled, works until <b>{date(t.cancelAt)}</b></span>}
        </div>
      )}
      <Card title="Invoices" actions={<>
        <ExportMenu size="sm" label="Statement" onExport={f => {
          const now = wsNow();
          const all = { ...periodRange("all", now), label: `${t.name} · statement to ${now.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" })}` };
          const inv = invoiceRegister(db, all, invoices);
          const pay = paymentsReport(db, all, payments);
          const owed = invoices.filter(i => i.status === "open").reduce((s, i) => s + i.total, 0);
          inv.title = `Account statement: ${t.name}`;
          inv.summary = [["Outstanding", tk(owed, 0)], ["Paid (all time)", tk(paid, 0)], ["Unapplied credit", tk(credit, 0)], ["Invoices", String(invoices.length)]];
          pay.subtitle = undefined;
          return exportTables(f, `devengine-statement-${t.slug}-${now.toISOString().slice(0, 10)}`, [inv, pay], { kicker: "Statement", now, landscape: true });
        }} />
        {can("billing.manage") && <Button size="sm" icon="plus" onClick={() => setPay("credit")}>{connected ? "Payment" : "Manual payment"}</Button>}
        {connected && can("billing.manage") && <Button size="sm" variant="secondary" onClick={() => setCredits(true)}>Credit</Button>}
      </>} pad={false}>
        <div className="p-3 sm:p-4">
          <DataView
            rows={invoices}
            rowKey={i => i.id}
            empty={<EmptyState icon="receipt" title="No invoices" body={connected ? "The first one comes before the trial ends. Free plans have none." : "Trial and free shops are not billed."} />}
            onRowClick={connected ? () => go("/billing/invoices") : undefined}
            columns={[
              { key: "n", header: "Invoice", render: i => <span className="font-semibold">{i.number}{i.kind && i.kind !== "subscription" && <span className="ml-1.5 text-[12px] font-normal text-neutral-500">{KIND[i.kind]}</span>}</span> },
              { key: "p", header: "Period", hideMd: true, render: i => `${date(i.periodStart)} – ${date(i.periodEnd)}` },
              { key: "t", header: "Total", align: "right", render: i => money(i.total) },
              { key: "d", header: "Due", render: i => date(i.dueAt) },
              { key: "s", header: "Status", render: i => <StatusBadge tone={INV_TONE[i.status]}>{i.status}</StatusBadge> },
              { key: "a", header: "", align: "right", render: i => (
                <div className="flex justify-end gap-1.5">
                  {i.status === "open" && can("billing.manage") && <Button size="sm" variant="secondary" onClick={e => { e.stopPropagation(); setPay(i); }}>Mark paid</Button>}
                  <Button size="sm" variant="ghost" icon="arrowDown" aria-label={`Download ${i.number} as PDF`} onClick={e => { e.stopPropagation(); void downloadInvoicePdf(invoiceDoc(db, i), wsNow()); }}>PDF</Button>
                </div>
              ) },
            ]}
            renderCard={i => (
              <div className="flex items-center justify-between gap-3">
                <div><div className="font-semibold">{i.number}</div><div className="text-[12px] text-neutral-500">Due {date(i.dueAt)} · {money(i.total)}</div></div>
                <div className="flex flex-col items-end gap-1.5">
                  <StatusBadge tone={INV_TONE[i.status]}>{i.status}</StatusBadge>
                  <div className="flex gap-1.5">
                    <Button size="sm" variant="ghost" icon="arrowDown" aria-label={`Download ${i.number} as PDF`} onClick={e => { e.stopPropagation(); void downloadInvoicePdf(invoiceDoc(db, i), wsNow()); }}>PDF</Button>
                    {i.status === "open" && can("billing.manage") && <Button size="sm" variant="secondary" onClick={e => { e.stopPropagation(); setPay(i); }}>Mark paid</Button>}
                  </div>
                </div>
              </div>
            )}
          />
        </div>
      </Card>
      <Card title="Payments" pad={false}>
        <ul className="divide-y divide-neutral-100">
          {payments.length === 0 && <li className="p-5 text-[13px] text-neutral-500">No payments yet.</li>}
          {payments.map(p => (
            <li key={p.id} className="flex items-center gap-3 px-4 py-2.5 text-[13px] sm:px-5">
              <span className={`h-2 w-2 rounded-full ${p.status === "succeeded" ? "bg-brand" : p.status === "failed" ? "bg-red-500" : "bg-neutral-400"}`} />
              <span className="flex-1"><b>{METHOD[p.method]}</b> · {p.ref}{p.note && <span className="text-neutral-500"> · {p.note}</span>}</span>
              <span className="tabular-nums">{money(p.amount)}</span>
              <span className="hidden text-neutral-500 sm:inline">{date(p.at)}</span>
            </li>
          ))}
        </ul>
      </Card>
      {pay && <PaymentDialog tenant={t} invoice={pay === "credit" ? undefined : pay} onClose={() => setPay(null)} />}
      {credits && <CreditDialog tenant={t} onClose={() => setCredits(false)} />}
    </div>
  );
}

// ── Lifecycle ───────────────────────────────────────────────────────────────────
function Lifecycle({ t, db }: { t: Tenant; db: MockDb }) {
  const { date } = useLocale();
  const can = useCan();
  const toast = useToast();
  const verb = (s: Tenant["status"]) => (s === "active" && t.status === "trialing" ? "Make active" : TRANSITION_VERB[s] ?? s);
  const [to, setTo] = useState<Tenant["status"] | null>(null);
  const events = db.platform.events.filter(e => e.tenantId === t.id);
  const next = allowedTransitions(t.status);
  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_1.3fr]">
      <Card title="Change status" subtitle={`Now: ${LIFECYCLE[t.status].label}. Only the next possible steps are shown.`}>
        {!can("tenants.control") ? <NoPermission what="change a shop's status" /> : next.length === 0 ? <p className="text-[13px] text-neutral-500">A closed shop stays closed.</p> : (
          <div className="flex flex-col gap-2">
            {next.map(s => (
              <Button key={s} variant={s === "suspended" || s === "closed" ? "danger" : s === "active" || s === "trialing" ? "brand" : "secondary"} onClick={() => setTo(s)} className="justify-start">
                {verb(s)} <span className="ml-auto opacity-70">→ {LIFECYCLE[s].label}</span>
              </Button>
            ))}
          </div>
        )}
        <div className="mt-4 rounded-xl bg-neutral-50 p-3 text-[12.5px] leading-relaxed text-neutral-600">
          Restricted = admin is read-only. Suspended = admin locked and the storefront shows "temporarily closed". {connected ? "Closed keeps everything until you delete it under Data." : `Closed keeps data for ${db.platform.settings.lifecycle.retentionDays} days.`}
        </div>
      </Card>
      <Card title="Timeline" pad={false}>
        <ol className="relative space-y-0 p-4 sm:p-5">
          {events.length === 0 && <li className="text-[13px] text-neutral-500">No status changes yet.</li>}
          {events.map((e, i) => (
            <li key={e.id} className="relative flex gap-3 pb-5 last:pb-0">
              {i < events.length - 1 && <span className="absolute left-[7px] top-4 h-full w-px bg-neutral-200" />}
              <span className={`relative mt-1 h-[15px] w-[15px] shrink-0 rounded-full border-[3px] border-white ring-1 ring-neutral-300 ${i === 0 ? "bg-brand" : "bg-neutral-300"}`} />
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-1.5 text-[13px]">{e.from !== e.to && <><StatusBadge tone={LIFECYCLE[e.from].tone} dot={false}>{LIFECYCLE[e.from].label}</StatusBadge>→</>}<StatusBadge tone={LIFECYCLE[e.to].tone} dot={false}>{LIFECYCLE[e.to].label}</StatusBadge></div>
                <div className="mt-1 text-[12.5px] text-neutral-700">{e.reason}</div>
                <div className="text-[11.5px] text-neutral-400">{e.actor} · {date(e.at, true)}</div>
              </div>
            </li>
          ))}
        </ol>
      </Card>
      <ReasonDialog
        open={!!to}
        onClose={() => setTo(null)}
        danger={to === "suspended" || to === "closed"}
        title={to ? `${verb(to)}: ${t.name}` : ""}
        confirmLabel={to ? verb(to) : ""}
        body={to ? `${LIFECYCLE[t.status].label} → ${LIFECYCLE[to].label}.${connected ? "" : " The owner is told by SMS (simulated)."}` : ""}
        onConfirm={r => { if (to) { const next = to; W.transitionTenant(t.id, next, r).then(() => toast(`${t.name} is now ${LIFECYCLE[next].label.toLowerCase()}`), e => toast(errorText(e), "error")); } }}
      />
    </div>
  );
}

// ── Staff ───────────────────────────────────────────────────────────────────────
function Staff({ t }: { t: Tenant }) {
  const can = useCan();
  const toast = useToast();
  const people = t.slug === "selim-electronics" ? STAFF.map(s => ({ name: s.nameEn, phone: s.phone, role: s.tagEn, avatar: s.avatar as string | undefined })) : [{ name: t.ownerName, phone: t.ownerPhone, role: "Owner", avatar: undefined as string | undefined }];
  return (
    <Card title="Shop staff" subtitle="Read-only. The shop owner manages their own team." pad={false}>
      <ul className="divide-y divide-neutral-100">
        {people.map(p => (
          <li key={p.phone} className="flex items-center gap-3 px-4 py-3 sm:px-5">
            <Avatar src={p.avatar} name={p.name} size={36} />
            <div className="min-w-0 flex-1"><div className="truncate text-[13.5px] font-semibold">{p.name}</div><div className="text-[12px] text-neutral-500">{p.role} · {p.phone}</div></div>
            {can("tenants.control") && <Button size="sm" variant="secondary" onClick={() => { A.forcePasswordReset(t.id, p.name); toast(`Reset link sent to ${p.phone} (simulated)`); }}>Force password reset</Button>}
          </li>
        ))}
      </ul>
    </Card>
  );
}

// ── Support access (doc §5.8) ───────────────────────────────────────────────────
function SupportAccess({ t, db }: { t: Tenant; db: MockDb }) {
  useTick(1000);
  const { date } = useLocale();
  const can = useCan();
  const me = useMember();
  const toast = useToast();
  const { openShopAdmin } = useWs();
  const [ask, setAsk] = useState(false);
  const [emergency, setEmergency] = useState(false);
  const sessions = db.platform.sessions.filter(s => s.tenantId === t.id);
  const active = A.activeSession(db, t.id);
  const waiting = sessions.find(s => s.status === "requested");
  const now = wsNow();
  const left = active?.endsAt ? (new Date(active.endsAt).getTime() - now.getTime()) / 60000 : 0;
  // API mode: staffId carries the staff member's name (the server stores it with the session)
  const member = (id: string) => db.platform.members.find(m => m.id === id)?.name ?? id;
  // API mode: while the owner hasn't answered, look again every 10 seconds
  useEffect(() => {
    if (!connected || !waiting) return;
    const t = window.setInterval(() => { void loadPlatformState(); }, 10_000);
    return () => window.clearInterval(t);
  }, [waiting]);
  const run = (p: Promise<void>, ok: string, tone?: "error") => p.then(() => toast(ok, tone), e => toast(errorText(e), "error"));
  const leftLabel = useMemo(() => `${Math.floor(left)}:${String(Math.floor((left % 1) * 60)).padStart(2, "0")}`, [left]);

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_1.2fr]">
      <Card title="Access this shop" subtitle="The owner must approve. Sessions last 60 minutes and the shop sees a banner.">
        {active ? (
          <div className="space-y-3">
            <div className={`rounded-xl p-4 ${active.emergency ? "bg-red-50 text-red-900" : "bg-cyan-50 text-cyan-900"}`}>
              <div className="text-[12px] font-semibold uppercase tracking-wider">{active.emergency ? "Emergency session" : "Session active"}</div>
              <div className="mt-1 text-[28px] font-bold tabular-nums">{leftLabel}</div>
              <div className="text-[12.5px]">left · opened by {member(active.staffId)}</div>
            </div>
            <div className="flex flex-wrap gap-2">
              {!connected ? <Button variant="brand" icon="eye" onClick={() => openShopAdmin(t.slug)}>Open shop admin</Button>
                : active.staffId === me.name && <Button variant="brand" icon="eye" onClick={() => window.open(supportUrl(t.slug, active.id), "_blank", "noopener")}>Open the shop</Button>}
              <Button variant="secondary" onClick={() => run(W.endSupport(active.id), "Session ended")}>End session</Button>
            </div>
            {connected && <p className="text-[12px] text-neutral-500">Every screen you open in the shop is written to its activity log. Only the person who opened the session can enter.</p>}
          </div>
        ) : waiting ? (
          <div className="flex items-center gap-3 rounded-xl bg-amber-50 p-4 text-[13px] text-amber-900">
            <span className="h-5 w-5 animate-spin rounded-full border-2 border-amber-600 border-t-transparent" />
            <span className="flex-1">Waiting for {t.ownerName} to approve in the app…</span>
            {connected && <Button size="sm" variant="secondary" onClick={() => run(W.endSupport(waiting.id), "Request withdrawn")}>Withdraw</Button>}
          </div>
        ) : can("support.access") ? (
          <div className="space-y-2">
            <Button block icon="shield" onClick={() => setAsk(true)}>Request access from owner</Button>
            {can("support.emergency") ? <Button block variant="danger" icon="alertCircle" onClick={() => setEmergency(true)}>Emergency access</Button> : <p className="text-[12px] text-neutral-500">Emergency access needs the Owner role.</p>}
          </div>
        ) : <NoPermission what="open support sessions" />}
      </Card>
      <Card title="Session history" pad={false}>
        <ul className="divide-y divide-neutral-100">
          {sessions.length === 0 && <li className="p-5 text-[13px] text-neutral-500">No sessions yet.</li>}
          {sessions.map(s => (
            <li key={s.id} className="px-4 py-3 text-[13px] sm:px-5">
              <div className="flex flex-wrap items-center gap-2"><b>{member(s.staffId)}</b><StatusBadge tone={s.emergency ? "danger" : s.status === "active" ? "brand" : "neutral"}>{s.emergency ? "emergency" : s.status}</StatusBadge></div>
              <div className="text-neutral-600">{s.reason}</div>
              <div className="text-[11.5px] text-neutral-400">{date(s.requestedAt, true)}</div>
            </li>
          ))}
        </ul>
      </Card>
      <ReasonDialog open={ask} onClose={() => setAsk(false)} title="Request support access" confirmLabel="Send request" body={connected ? `${t.ownerName} sees the request when they open their shop, and decides.` : `${t.ownerName} gets an approval prompt in the app and by SMS. (Demo: the owner approves after 3 seconds.)`} onConfirm={r => {
        if (connected) { void run(W.requestSupport(t.id, r), "Request sent to owner"); return; }
        const id = A.requestSupportAccess(t.id, r);
        toast("Request sent to owner");
        setTimeout(() => { A.respondSupportAccess(id, true, `${t.ownerName} (owner)`); toast(`${t.ownerName} approved access for 60 minutes`); }, 3000);
      }} />
      <ReasonDialog open={emergency} onClose={() => setEmergency(false)} danger minLength={20} title="Emergency access" confirmLabel="Open without consent" body={<>Use only when the owner cannot respond and the shop is at risk. <b>{me.name}</b> is recorded, the owner is told immediately, and the entry is flagged in the audit log.</>} onConfirm={r => { void run(W.requestSupport(t.id, r, true), "Emergency session opened · owner notified", "error"); }} />
    </div>
  );
}

// ── Notes ───────────────────────────────────────────────────────────────────────
function Notes({ t, db }: { t: Tenant; db: MockDb }) {
  const { date } = useLocale();
  const [body, setBody] = useState("");
  const notes = db.platform.notes.filter(n => n.tenantId === t.id).sort((a, b) => Number(!!b.pinned) - Number(!!a.pinned));
  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_1.3fr]">
      <Card title="Add note" subtitle="Internal only. The shop never sees these.">
        <Textarea label="Note" value={body} onChange={setBody} rows={4} placeholder="Called owner about upgrading to Business…" />
        <Button className="mt-3" disabled={body.trim().length < 3} onClick={() => { A.addNote(t.id, body.trim()); setBody(""); }}>Save note</Button>
      </Card>
      <Card title={`Notes (${notes.length})`} pad={false}>
        <ul className="divide-y divide-neutral-100">
          {notes.length === 0 && <li className="p-5 text-[13px] text-neutral-500">No notes yet.</li>}
          {notes.map(n => (
            <li key={n.id} className={`flex gap-3 px-4 py-3 sm:px-5 ${n.pinned ? "bg-amber-50/60" : ""}`}>
              <div className="min-w-0 flex-1">
                <p className="whitespace-pre-wrap text-[13.5px] text-black">{n.body}</p>
                <div className="mt-1 text-[11.5px] text-neutral-400">{n.author} · {date(n.at, true)}</div>
              </div>
              <button onClick={() => A.togglePinNote(n.id)} aria-label={n.pinned ? "Unpin" : "Pin"} className={`h-8 w-8 shrink-0 rounded-lg ${n.pinned ? "text-amber-600" : "text-neutral-400 hover:text-black"}`}><Icon name="star" size={15} /></button>
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}

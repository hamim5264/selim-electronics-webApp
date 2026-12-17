// Super Admin mutations over the mock store. Each one applies the phase-B rules and appends
// to the audit log, mirroring the phase-H endpoints under /api/v1/platform (doc §6).
import { mockNow, mockStore } from "../data/mock/store";
import type { LifecycleStatus } from "../entitlements/resolver";
import type { FeatureKey, LimitKey } from "../entitlements/catalogue";
import type {
  Addon, Announcement, AuditEntry, CatalogueEdit, Coupon, FeatureFlag, MockDb, PlatformMember, PlatformPayment,
  PlatformSettings, Plan, PlanVersion, Tenant, TenantOverride, Ticket,
} from "../data/types";
import { designRule, type DesignKind, type DesignRule, type DesignRules } from "../data/storeDesigns";
import { allowedTransitions, downgradeBlockers, latestVersion, prorate, ROLE_LABEL } from "./logic";

const uid = (p: string) => `${p}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const nowIso = () => mockNow().toISOString();

export function currentMember(db: MockDb = mockStore.get()): PlatformMember {
  return db.platform.members.find(m => m.id === db.platform.currentMemberId) ?? db.platform.members[0];
}
const actorName = (db: MockDb) => {
  const m = currentMember(db);
  return `${m.name} (${ROLE_LABEL[m.role]})`;
};

type AuditInput = Omit<AuditEntry, "id" | "at" | "actor" | "actorKind"> & { actorKind?: AuditEntry["actorKind"]; actor?: string };
function withAudit(db: MockDb, e: AuditInput): MockDb {
  const entry: AuditEntry = { id: uid("aud"), at: nowIso(), actor: e.actor ?? actorName(db), actorKind: e.actorKind ?? "platform", ...e };
  return { ...db, platform: { ...db.platform, audit: [entry, ...db.platform.audit].slice(0, 500) } };
}
function commit(fn: (db: MockDb) => MockDb) {
  mockStore.update(fn);
}
const mapTenant = (db: MockDb, id: string, fn: (t: Tenant) => Tenant): MockDb => ({ ...db, tenants: db.tenants.map(t => (t.id === id ? fn(t) : t)) });
const tenantName = (db: MockDb, id: string) => db.tenants.find(t => t.id === id)?.name ?? id;

// ── tenants: lifecycle, overrides, plans, add-ons ───────────────────────────────
export function transitionTenant(tenantId: string, to: LifecycleStatus, reason: string, actor?: string) {
  commit(db => {
    const t = db.tenants.find(x => x.id === tenantId);
    if (!t) return db;
    if (!allowedTransitions(t.status).includes(to)) throw new Error(`Transition ${t.status} → ${to} is not allowed`);
    const at = nowIso();
    let next = mapTenant(db, tenantId, x => ({
      ...x, status: to,
      trialEndsAt: to === "trialing" ? new Date(mockNow().getTime() + db.platform.settings.lifecycle.trialDays * 86400000).toISOString() : x.trialEndsAt,
      currentPeriodEnd: to === "active" && x.status !== "past_due" ? new Date(mockNow().getTime() + 30 * 86400000).toISOString() : x.currentPeriodEnd,
    }));
    const who = actor ?? actorName(db);
    next = { ...next, platform: { ...next.platform, events: [{ id: uid("ev"), tenantId, from: t.status, to, reason, actor: who, at }, ...next.platform.events] } };
    return withAudit(next, { actor: who, actorKind: actor === "System" ? "system" : "platform", category: "lifecycle", action: `Moved ${t.status} → ${to} · owner notified by SMS`, tenantId, target: t.name, before: { status: t.status }, after: { status: to }, reason });
  });
}

export function addOverride(tenantId: string, o: { kind: "feature" | "limit"; key: FeatureKey | LimitKey; value: boolean | number; reason: string; expiresAt?: string | null }) {
  commit(db => {
    const ov: TenantOverride = { id: uid("ov"), ...o, createdBy: actorName(db), createdAt: nowIso(), revokedAt: null };
    const next = mapTenant(db, tenantId, t => ({ ...t, overrides: [ov, ...t.overrides] }));
    return withAudit(next, { category: "override", action: `Added ${o.kind} override ${o.key} = ${String(o.value)}${o.expiresAt ? ` until ${new Date(o.expiresAt).toLocaleString("en-GB")}` : ""}`, tenantId, target: tenantName(db, tenantId), after: ov, reason: o.reason });
  });
}
export function revokeOverride(tenantId: string, overrideId: string) {
  commit(db => {
    const t = db.tenants.find(x => x.id === tenantId);
    const before = t?.overrides.find(o => o.id === overrideId);
    const next = mapTenant(db, tenantId, x => ({ ...x, overrides: x.overrides.map(o => (o.id === overrideId ? { ...o, revokedAt: nowIso() } : o)) }));
    return withAudit(next, { category: "override", action: `Revoked override ${before?.key}`, tenantId, target: tenantName(db, tenantId), before });
  });
}

/** Returns an error message when blocked (downgrade over limits), otherwise null. */
export function changePlan(tenantId: string, versionId: string, timing: "now" | "renewal"): string | null {
  const db = mockStore.get();
  const t = db.tenants.find(x => x.id === tenantId);
  const target = db.planVersions.find(v => v.id === versionId);
  const current = db.planVersions.find(v => v.id === t?.planVersionId);
  if (!t || !target) return "Shop or plan not found";
  const blockers = downgradeBlockers(t.usage, target.limits);
  if (blockers.length) return `Usage is above the new plan's limits: ${blockers.map(b => `${b.key.replace("limit.", "")} ${b.used}/${b.limit}`).join(", ")}`;
  commit(d => {
    let next: MockDb;
    if (timing === "now") {
      const daysLeft = t.currentPeriodEnd ? Math.ceil((new Date(t.currentPeriodEnd).getTime() - mockNow().getTime()) / 86400000) : 30;
      const p = prorate(current?.priceMonth ?? 0, target.priceMonth, daysLeft);
      next = mapTenant(d, tenantId, x => ({ ...x, planVersionId: versionId, pendingPlanVersionId: null }));
      if (p.dueNow > 0) {
        const n = d.platform.invoices.length + 2000;
        const vat = Math.round(p.dueNow * d.platform.settings.tax.vatPct / 100);
        next = { ...next, platform: { ...next.platform, invoices: [{ id: uid("inv"), number: `${d.platform.settings.tax.invoicePrefix}${n}`, tenantId, periodStart: nowIso(), periodEnd: t.currentPeriodEnd ?? nowIso(), lines: [{ label: `Proration: plan change (${p.daysLeft} days)`, amount: p.dueNow }], subtotal: p.dueNow, discount: 0, vat, total: p.dueNow + vat, status: "open", dueAt: new Date(mockNow().getTime() + 3 * 86400000).toISOString() }, ...next.platform.invoices] } };
      }
    } else {
      next = mapTenant(d, tenantId, x => ({ ...x, pendingPlanVersionId: versionId }));
    }
    return withAudit(next, { category: "tenant", action: `Plan change ${timing === "now" ? "applied now" : "scheduled at renewal"} → ${target.planId.replace("plan_", "")} v${target.version}`, tenantId, target: t.name, before: { planVersionId: t.planVersionId }, after: { planVersionId: versionId, timing } });
  });
  return null;
}

export function setTenantAddon(tenantId: string, addonId: string, qty: number) {
  commit(db => {
    const t = db.tenants.find(x => x.id === tenantId)!;
    const before = t.addons.find(a => a.addonId === addonId);
    const addons = qty <= 0 ? t.addons.filter(a => a.addonId !== addonId) : before ? t.addons.map(a => (a.addonId === addonId ? { ...a, qty } : a)) : [...t.addons, { addonId, qty, startsAt: nowIso() }];
    const next = mapTenant(db, tenantId, x => ({ ...x, addons }));
    return withAudit(next, { category: "addon", action: `Add-on ${db.addons.find(a => a.id === addonId)?.nameEn} qty ${before?.qty ?? 0} → ${qty}`, tenantId, target: t.name, before, after: { addonId, qty } });
  });
}

export function forcePasswordReset(tenantId: string, who: string) {
  commit(db => withAudit(db, { category: "tenant", action: `Forced password reset for ${who} (SMS link sent · simulated)`, tenantId, target: tenantName(db, tenantId) }));
}

export function addNote(tenantId: string, body: string) {
  commit(db => withAudit({ ...db, platform: { ...db.platform, notes: [{ id: uid("nt"), tenantId, author: actorName(db), body, at: nowIso() }, ...db.platform.notes] } }, { category: "tenant", action: "Added internal note", tenantId, target: tenantName(db, tenantId) }));
}
export function togglePinNote(id: string) {
  commit(db => ({ ...db, platform: { ...db.platform, notes: db.platform.notes.map(n => (n.id === id ? { ...n, pinned: !n.pinned } : n)) } }));
}

// ── plans & catalogue ───────────────────────────────────────────────────────────
export type PlanDraft = Pick<PlanVersion, "priceMonth" | "priceYear" | "setupFee" | "trialDays" | "overageAllowed" | "features" | "limits"> & { note?: string };
export type MigrationMode = "grandfather" | "migrate_renewal" | "migrate_now";

/** Saves plan settings. A version already used by a shop is immutable → creates v n+1. */
export function savePlan(planId: string, metaIn: Partial<Plan>, draftIn: PlanDraft, mode: MigrationMode, upgradeTargets: string[]): { version: number; moved: number; skipped: number } {
  const db = mockStore.get();
  const { id: _id, ...meta } = metaIn; // never let the caller change a plan's id
  const latest = latestVersion(db.planVersions, planId);
  const inUse = latest ? db.tenants.some(t => t.planVersionId === latest.id) : false;
  const result = { version: latest?.version ?? 1, moved: 0, skipped: 0 };
  // Only the editable fields: callers often pass a whole PlanVersion, whose id/version must not leak in.
  const { priceMonth, priceYear, setupFee, trialDays, overageAllowed, features, limits, note } = draftIn;
  const draft: PlanDraft = { priceMonth, priceYear, setupFee, trialDays, overageAllowed, features, limits, note };
  commit(d => {
    let versions = d.planVersions;
    let versionId = latest?.id ?? uid("pv");
    if (!latest || inUse) {
      const v = (latest?.version ?? 0) + 1;
      versionId = `pv_${planId.replace("plan_", "")}_${v}_${Date.now().toString(36)}`;
      versions = [...versions, { id: versionId, planId, version: v, ...draft, createdAt: nowIso() }];
      result.version = v;
    } else {
      versions = versions.map(x => (x.id === latest.id ? { ...x, ...draft } : x));
    }
    const oldIds = d.planVersions.filter(v => v.planId === planId && v.id !== versionId).map(v => v.id);
    let tenants = d.tenants;
    if (mode !== "grandfather") {
      tenants = tenants.map(t => {
        if (!oldIds.includes(t.planVersionId)) return t;
        if (downgradeBlockers(t.usage, draft.limits).length) { result.skipped++; return t; }
        result.moved++;
        return mode === "migrate_now" ? { ...t, planVersionId: versionId, pendingPlanVersionId: null } : { ...t, pendingPlanVersionId: versionId };
      });
    }
    const plans = d.plans.map(p => (p.id === planId ? { ...p, ...meta } : p));
    const next: MockDb = { ...d, plans, planVersions: versions, tenants, platform: { ...d.platform, upgradeRules: { ...d.platform.upgradeRules, [planId]: upgradeTargets } } };
    return withAudit(next, {
      category: "plan", action: `Saved ${meta.nameEn ?? planId} v${result.version} · ${mode === "grandfather" ? "existing shops grandfathered" : mode === "migrate_now" ? `${result.moved} shops migrated now` : `${result.moved} shops migrate at renewal`}${result.skipped ? ` · ${result.skipped} over limits kept on old version` : ""}`,
      target: meta.nameEn ?? planId, before: latest ? { priceMonth: latest.priceMonth, features: latest.features.length, limits: latest.limits } : null,
      after: { priceMonth: draft.priceMonth, features: draft.features.length, limits: draft.limits },
    });
  });
  return result;
}

export function createPlan(fromPlanId?: string): string {
  const db = mockStore.get();
  const src = fromPlanId ? db.plans.find(p => p.id === fromPlanId) : undefined;
  const srcV = fromPlanId ? latestVersion(db.planVersions, fromPlanId) : undefined;
  const id = uid("plan");
  const name = src ? `${src.nameEn} copy` : "New plan";
  commit(d => withAudit({
    ...d,
    plans: [...d.plans, { id, slug: name.toLowerCase().replace(/\W+/g, "-"), nameEn: name, nameBn: src ? `${src.nameBn} কপি` : "নতুন প্ল্যান", visibility: "private", sort: d.plans.length + 1 }],
    planVersions: [...d.planVersions, { id: `pv_${id}_1`, planId: id, version: 1, priceMonth: srcV?.priceMonth ?? 0, priceYear: srcV?.priceYear ?? 0, setupFee: 0, trialDays: srcV?.trialDays ?? 14, overageAllowed: false, features: srcV?.features ?? ["pos.core"], limits: srcV?.limits ?? { "limit.products": 100, "limit.staff": 1, "limit.branches": 1, "limit.registers": 1 }, createdAt: nowIso() }],
    platform: { ...d.platform, upgradeRules: { ...d.platform.upgradeRules, [id]: d.platform.upgradeRules[fromPlanId ?? ""] ?? [] } },
  }, { category: "plan", action: src ? `Duplicated ${src.nameEn}` : "Created plan", target: name }));
  return id;
}
export function archivePlan(planId: string, archived: boolean) {
  commit(d => withAudit({ ...d, plans: d.plans.map(p => (p.id === planId ? { ...p, archivedAt: archived ? nowIso() : null } : p)) }, { category: "plan", action: archived ? "Archived plan (hidden from pricing & sign-up; subscribers stay)" : "Restored plan", target: d.plans.find(p => p.id === planId)?.nameEn ?? planId }));
}

export function editCatalogue(key: string, edit: CatalogueEdit) {
  commit(d => withAudit({ ...d, platform: { ...d.platform, catalogue: { ...d.platform.catalogue, [key]: { ...d.platform.catalogue[key], ...edit } } } }, { category: "catalogue", action: `Edited catalogue entry ${key}`, target: key, before: d.platform.catalogue[key] ?? null, after: edit }));
}

/** Global kill switch: the feature turns off for every shop at once, whatever plan, add-on or override gives it. */
export function pauseFeature(key: FeatureKey, reason: string) {
  commit(d => {
    const paused = { reason: reason.trim(), at: nowIso(), by: actorName(d) };
    return withAudit({ ...d, platform: { ...d.platform, catalogue: { ...d.platform.catalogue, [key]: { ...d.platform.catalogue[key], paused } } } },
      { category: "catalogue", action: `Paused ${key} for all shops`, target: key, after: paused, reason: paused.reason });
  });
}

export function resumeFeature(key: FeatureKey) {
  commit(d => {
    const before = d.platform.catalogue[key]?.paused ?? null;
    return withAudit({ ...d, platform: { ...d.platform, catalogue: { ...d.platform.catalogue, [key]: { ...d.platform.catalogue[key], paused: null } } } },
      { category: "catalogue", action: `Resumed ${key} for all shops`, target: key, before });
  });
}

export function saveAddon(a: Addon) {
  commit(d => {
    const before = d.addons.find(x => x.id === a.id);
    return withAudit({ ...d, addons: before ? d.addons.map(x => (x.id === a.id ? a : x)) : [...d.addons, a] }, { category: "addon", action: before ? `Updated add-on ${a.nameEn}` : `Created add-on ${a.nameEn}`, target: a.nameEn, before, after: a });
  });
}

export function saveStoreDesign(kind: DesignKind, key: string, rule: DesignRule) {
  commit(d => {
    const before = designRule(d, kind, key);
    const all = d.platform.storeDesigns ?? {};
    const planNames = rule.planIds.map(id => d.plans.find(p => p.id === id)?.nameEn ?? id).join(", ") || "no plans";
    return withAudit({ ...d, platform: { ...d.platform, storeDesigns: { ...all, [kind]: { ...all[kind], [key]: rule } } } },
      { category: "catalogue", action: `Store ${kind} ${key}: ${rule.status === "hidden" ? "hidden" : planNames}${rule.tenantIds.length ? ` + ${rule.tenantIds.length} shops` : ""}`, target: `${kind}:${key}`, before, after: rule });
  });
}
/** Several rules at once (the plan matrix), as one audit entry. */
export function saveStoreDesigns(changes: { kind: DesignKind; key: string; rule: DesignRule }[]) {
  if (!changes.length) return;
  commit(d => {
    const all: DesignRules = { ...d.platform.storeDesigns };
    for (const c of changes) all[c.kind] = { ...all[c.kind], [c.key]: c.rule };
    return withAudit({ ...d, platform: { ...d.platform, storeDesigns: all } }, { category: "catalogue", action: `Updated plan access for ${changes.length} store designs`, target: "store designs", before: null, after: changes.map(c => `${c.kind}:${c.key}`) });
  });
}

export function saveFlag(f: FeatureFlag) {
  commit(d => {
    const before = d.platform.flags.find(x => x.key === f.key);
    const flags = before ? d.platform.flags.map(x => (x.key === f.key ? { ...f, updatedAt: nowIso() } : x)) : [...d.platform.flags, { ...f, updatedAt: nowIso() }];
    return withAudit({ ...d, platform: { ...d.platform, flags } }, { category: "flag", action: `Flag ${f.label}: ${f.mode === "percent" ? `${f.percent}% rollout` : f.mode === "tenants" ? `${f.tenantIds.length} shops` : f.mode}`, target: f.key, before: before && { mode: before.mode, percent: before.percent, tenantIds: before.tenantIds }, after: { mode: f.mode, percent: f.percent, tenantIds: f.tenantIds } });
  });
}

// ── billing ─────────────────────────────────────────────────────────────────────
export function markInvoicePaid(invoiceId: string, method: PlatformPayment["method"], ref: string) {
  commit(d => {
    const inv = d.platform.invoices.find(i => i.id === invoiceId);
    if (!inv) return d;
    const invoices = d.platform.invoices.map(i => (i.id === invoiceId ? { ...i, status: "paid" as const, paidAt: nowIso() } : i));
    let next: MockDb = { ...d, platform: { ...d.platform, invoices, payments: [{ id: uid("pay"), tenantId: inv.tenantId, invoiceId, method, ref, amount: inv.total, status: "succeeded" as const, at: nowIso() }, ...d.platform.payments] } };
    next = withAudit(next, { category: "billing", action: `Marked ${inv.number} paid (${method})`, tenantId: inv.tenantId, target: inv.number, before: { status: inv.status }, after: { status: "paid", ref } });
    // paying the last open invoice reactivates a past_due/restricted shop
    const t = next.tenants.find(x => x.id === inv.tenantId);
    const stillOpen = invoices.some(i => i.tenantId === inv.tenantId && i.status === "open");
    if (t && !stillOpen && (t.status === "past_due" || t.status === "restricted")) {
      next = mapTenant(next, t.id, x => ({ ...x, status: "active" }));
      next = { ...next, platform: { ...next.platform, events: [{ id: uid("ev"), tenantId: t.id, from: t.status, to: "active", reason: `Invoice ${inv.number} paid`, actor: "System", at: nowIso() }, ...next.platform.events] } };
      next = withAudit(next, { actor: "System", actorKind: "system", category: "lifecycle", action: `Moved ${t.status} → active (payment received)`, tenantId: t.id, target: t.name, before: { status: t.status }, after: { status: "active" } });
    }
    return next;
  });
}
export function setInvoiceStatus(invoiceId: string, status: "void" | "refunded" | "uncollectible", reason: string) {
  commit(d => {
    const inv = d.platform.invoices.find(i => i.id === invoiceId)!;
    let payments = d.platform.payments;
    if (status === "refunded") payments = [{ id: uid("pay"), tenantId: inv.tenantId, invoiceId, method: d.platform.payments.find(p => p.invoiceId === invoiceId)?.method ?? "bank", ref: "REFUND", amount: -inv.total, status: "refunded", at: nowIso(), note: reason }, ...payments];
    return withAudit({ ...d, platform: { ...d.platform, payments, invoices: d.platform.invoices.map(i => (i.id === invoiceId ? { ...i, status } : i)) } }, { category: "billing", action: `${status === "void" ? "Voided" : status === "refunded" ? "Refunded" : "Wrote off"} ${inv.number}`, tenantId: inv.tenantId, target: inv.number, before: { status: inv.status }, after: { status }, reason });
  });
}
export function addManualPayment(tenantId: string, amount: number, method: PlatformPayment["method"], note: string) {
  commit(d => withAudit({ ...d, platform: { ...d.platform, payments: [{ id: uid("pay"), tenantId, invoiceId: null, method, ref: `MANUAL-${Date.now().toString(36).toUpperCase()}`, amount, status: "succeeded", at: nowIso(), note }, ...d.platform.payments] } }, { category: "billing", action: `Recorded manual payment ৳${(amount / 100).toLocaleString("en-IN")} (${method})`, tenantId, target: tenantName(d, tenantId), reason: note }));
}
export function saveCoupon(c: Coupon) {
  commit(d => {
    const before = d.platform.coupons.find(x => x.id === c.id);
    const coupons = before ? d.platform.coupons.map(x => (x.id === c.id ? c : x)) : [c, ...d.platform.coupons];
    return withAudit({ ...d, platform: { ...d.platform, coupons } }, { category: "coupon", action: before ? `Updated coupon ${c.code}` : `Created coupon ${c.code}`, target: c.code, before, after: c });
  });
}
export function saveDunning(dn: PlatformSettings["dunning"]) {
  commit(d => withAudit({ ...d, platform: { ...d.platform, settings: { ...d.platform.settings, dunning: dn } } }, { category: "billing", action: "Updated dunning schedule", target: "Dunning", before: d.platform.settings.dunning, after: dn }));
}

/** Simulates the hourly billing + lifecycle jobs against the mock clock. Returns a summary. */
export function runLifecycleJobs(): string[] {
  const out: string[] = [];
  const db = mockStore.get();
  const now = mockNow().getTime();
  const { graceDays, restrictionDays } = db.platform.settings.lifecycle;
  for (const t of db.tenants) {
    const open = db.platform.invoices.filter(i => i.tenantId === t.id && i.status === "open").sort((a, b) => a.dueAt.localeCompare(b.dueAt))[0];
    if (!open) continue;
    const overdue = (now - new Date(open.dueAt).getTime()) / 86400000;
    let to: LifecycleStatus | null = null;
    if (t.status === "active" && overdue > 0) to = "past_due";
    else if (t.status === "past_due" && overdue > graceDays) to = "restricted";
    else if (t.status === "restricted" && overdue > graceDays + restrictionDays) to = "suspended";
    if (to) { transitionTenant(t.id, to, `Invoice ${open.number} ${Math.floor(overdue)} days overdue`, "System"); out.push(`${t.name}: ${t.status} → ${to}`); }
  }
  for (const t of db.tenants) {
    if (t.status === "trialing" && t.trialEndsAt && new Date(t.trialEndsAt).getTime() < now) { transitionTenant(t.id, "restricted", "Trial ended unpaid", "System"); out.push(`${t.name}: trial ended → restricted`); }
  }
  if (!out.length) commit(d => withAudit(d, { actor: "System", actorKind: "system", category: "billing", action: "Lifecycle job ran: no changes", target: "billing.renewals" }));
  return out;
}

// ── announcements, support, applications ────────────────────────────────────────
export function saveAnnouncement(a: Announcement) {
  commit(d => {
    const before = d.platform.announcements.find(x => x.id === a.id);
    const list = before ? d.platform.announcements.map(x => (x.id === a.id ? a : x)) : [a, ...d.platform.announcements];
    return withAudit({ ...d, platform: { ...d.platform, announcements: list } }, { category: "announcement", action: `${before ? "Updated" : "Published"} ${a.kind}: ${a.titleEn}`, target: a.id, after: a });
  });
}
export function deleteAnnouncement(id: string) {
  commit(d => withAudit({ ...d, platform: { ...d.platform, announcements: d.platform.announcements.filter(a => a.id !== id) } }, { category: "announcement", action: "Deleted announcement", target: id }));
}

export function replyTicket(id: string, body: string, internal: boolean) {
  commit(d => {
    const tk = d.platform.tickets.find(x => x.id === id)!;
    const msg = { id: uid("m"), from: internal ? ("note" as const) : ("staff" as const), author: actorName(d), body, at: nowIso() };
    const tickets = d.platform.tickets.map(x => (x.id === id ? { ...x, messages: [...x.messages, msg], status: internal ? x.status : ("pending" as const) } : x));
    return withAudit({ ...d, platform: { ...d.platform, tickets } }, { category: "support", action: `${internal ? "Internal note on" : "Replied to"} ${id}`, tenantId: tk.tenantId, target: id });
  });
}
export function updateTicket(id: string, patch: Partial<Pick<Ticket, "status" | "assigneeId" | "priority">>) {
  commit(d => {
    const tk = d.platform.tickets.find(x => x.id === id)!;
    return withAudit({ ...d, platform: { ...d.platform, tickets: d.platform.tickets.map(x => (x.id === id ? { ...x, ...patch } : x)) } }, { category: "support", action: `Updated ${id}: ${Object.entries(patch).map(([k, v]) => `${k} → ${v ?? "unassigned"}`).join(", ")}`, tenantId: tk.tenantId, target: id, before: { status: tk.status, assigneeId: tk.assigneeId, priority: tk.priority }, after: patch });
  });
}

export function setApplicationChecklist(id: string, key: string, value: boolean) {
  commit(d => ({ ...d, platform: { ...d.platform, applications: d.platform.applications.map(a => (a.id === id ? { ...a, checklist: { ...a.checklist, [key]: value } } : a)) } }));
}
export function decideApplication(id: string, decision: { kind: "approve"; planId: string; trialDays: number } | { kind: "reject"; reason: string } | { kind: "docs"; message: string }) {
  commit(d => {
    const app = d.platform.applications.find(a => a.id === id)!;
    const who = actorName(d);
    let next = d;
    let tenantId = app.tenantId ?? null;
    if (decision.kind === "approve") {
      const pv = latestVersion(d.planVersions, decision.planId)!;
      const trialEndsAt = new Date(mockNow().getTime() + decision.trialDays * 86400000).toISOString();
      if (tenantId && d.tenants.some(t => t.id === tenantId)) {
        const prev = d.tenants.find(t => t.id === tenantId)!;
        next = mapTenant(next, tenantId, t => ({ ...t, status: "trialing", planVersionId: pv.id, trialEndsAt }));
        next = { ...next, platform: { ...next.platform, events: [{ id: uid("ev"), tenantId, from: prev.status, to: "trialing", reason: "Application approved", actor: who, at: nowIso() }, ...next.platform.events] } };
      } else {
        tenantId = `t_${app.slug}`;
        const t: Tenant = {
          id: tenantId, slug: app.slug, name: app.businessName, nameBn: app.businessName, vertical: app.vertical, status: "trialing", planVersionId: pv.id,
          addons: [], overrides: [], branches: [{ id: `br_${app.slug}_1`, nameEn: "Main Store", nameBn: "মূল দোকান", kind: "store", district: app.district, isDefault: true }],
          registers: [{ id: `rg_${app.slug}_1`, branchId: `br_${app.slug}_1`, name: "Counter 1" }], usage: { "limit.products": 0, "limit.staff": 1, "limit.branches": 1, "limit.registers": 1 },
          ownerName: app.ownerName, ownerPhone: app.phone, email: app.email, district: app.district, trialEndsAt, createdAt: nowIso(), billingCycle: "month", autoRenew: false,
          lastActiveAt: nowIso(), health: { activeDays14: 0, sales7d: 0, setupDone: 1, setupTotal: 8 }, demo: "light",
        };
        next = { ...next, tenants: [t, ...next.tenants] };
      }
    } else if (decision.kind === "reject" && tenantId && d.tenants.some(t => t.id === tenantId && t.status === "pending_review")) {
      next = mapTenant(next, tenantId, t => ({ ...t, status: "rejected" }));
    }
    const status = decision.kind === "approve" ? "approved" : decision.kind === "reject" ? "rejected" : "docs_requested";
    const message = decision.kind === "reject" ? decision.reason : decision.kind === "docs" ? decision.message : undefined;
    next = { ...next, platform: { ...next.platform, applications: next.platform.applications.map(a => (a.id === id ? { ...a, status, message, decidedAt: nowIso(), decidedBy: who, tenantId } : a)) } };
    return withAudit(next, {
      category: "application", tenantId,
      action: decision.kind === "approve" ? `Approved · ${decision.planId.replace("plan_", "")} with ${decision.trialDays}-day trial` : decision.kind === "reject" ? "Rejected application" : "Requested more documents",
      target: app.businessName, reason: message,
    });
  });
}
/** A new public sign-up lands in the verification queue (called from the registration page). */
const DISTRICTS = ["Dhaka", "Chattogram", "Chittagong", "Sylhet", "Khulna", "Rajshahi", "Barishal", "Rangpur", "Mymensingh", "Cumilla", "Gazipur", "Narayanganj", "Bogura", "Cox's Bazar", "Jessore", "Jashore"];
export function submitApplication(input: { businessName: string; slug: string; ownerName: string; phone: string; email: string; address?: string; planId?: string }) {
  const found = DISTRICTS.find(d => (input.address ?? "").toLowerCase().includes(d.toLowerCase()));
  const district = found === "Chittagong" ? "Chattogram" : found === "Jessore" ? "Jashore" : found ?? "Dhaka";
  commit(d => ({
    ...d,
    platform: {
      ...d.platform,
      applications: [{
        id: uid("app"), businessName: input.businessName, slug: input.slug, ownerName: input.ownerName, phone: input.phone, email: input.email,
        vertical: "general", district, address: input.address || "—", submittedAt: nowIso(), status: "pending",
        docs: [{ kind: "trade_licence", label: "Trade licence", provided: true }, { kind: "nid_front", label: "Owner NID (front)", provided: true }, { kind: "nid_back", label: "Owner NID (back)", provided: true }, { kind: "bin", label: "BIN / VAT certificate", provided: false }, { kind: "shop_photo", label: "Shop front photo", provided: false }],
        checklist: { name: false, licence: false, nid: false, address: false }, requestedPlanId: d.plans.some(p => p.id === input.planId) ? input.planId! : "plan_growth",
      }, ...d.platform.applications],
    },
  }));
}

// ── support access (doc §5.8) ───────────────────────────────────────────────────
const SESSION_MIN = 60;
export function requestSupportAccess(tenantId: string, reason: string): string {
  const id = uid("ss");
  commit(d => withAudit({ ...d, platform: { ...d.platform, sessions: [{ id, tenantId, staffId: d.platform.currentMemberId, reason, emergency: false, status: "requested", requestedAt: nowIso() }, ...d.platform.sessions] } }, { category: "support", action: "Requested support access (waiting for owner consent)", tenantId, target: tenantName(d, tenantId), reason }));
  return id;
}
export function respondSupportAccess(sessionId: string, approve: boolean, by = "Shop owner") {
  commit(d => {
    const s = d.platform.sessions.find(x => x.id === sessionId);
    if (!s || s.status !== "requested") return d;
    const start = mockNow();
    const sessions = d.platform.sessions.map(x => (x.id === sessionId ? { ...x, status: approve ? ("active" as const) : ("declined" as const), startsAt: start.toISOString(), endsAt: new Date(start.getTime() + SESSION_MIN * 60000).toISOString() } : x));
    return withAudit({ ...d, platform: { ...d.platform, sessions } }, { actor: by, actorKind: "member", category: "support", action: approve ? `Owner approved support access for ${SESSION_MIN} minutes` : "Owner declined support access", tenantId: s.tenantId, target: tenantName(d, s.tenantId) });
  });
}
export function emergencyAccess(tenantId: string, reason: string) {
  commit(d => {
    const start = mockNow();
    return withAudit({ ...d, platform: { ...d.platform, sessions: [{ id: uid("ss"), tenantId, staffId: d.platform.currentMemberId, reason, emergency: true, status: "active", requestedAt: start.toISOString(), startsAt: start.toISOString(), endsAt: new Date(start.getTime() + SESSION_MIN * 60000).toISOString() }, ...d.platform.sessions] } }, { category: "support", action: "EMERGENCY support access opened without consent", tenantId, target: tenantName(d, tenantId), reason, emergency: true });
  });
}
export function endSupportSession(sessionId: string) {
  commit(d => {
    const s = d.platform.sessions.find(x => x.id === sessionId);
    if (!s) return d;
    return withAudit({ ...d, platform: { ...d.platform, sessions: d.platform.sessions.map(x => (x.id === sessionId ? { ...x, status: "ended" as const, endsAt: nowIso() } : x)) } }, { category: "support", action: "Ended support session", tenantId: s.tenantId, target: tenantName(d, s.tenantId) });
  });
}
/** The active (not expired) support session for a shop, if any. */
export function activeSession(db: MockDb, tenantId: string) {
  const now = mockNow().getTime();
  return db.platform.sessions.find(s => s.tenantId === tenantId && s.status === "active" && s.endsAt && new Date(s.endsAt).getTime() > now);
}

// ── settings & team ─────────────────────────────────────────────────────────────
export function saveSettings<K extends keyof PlatformSettings>(section: K, value: PlatformSettings[K]) {
  commit(d => withAudit({ ...d, platform: { ...d.platform, settings: { ...d.platform.settings, [section]: value } } }, { category: "settings", action: `Updated ${String(section)} settings`, target: String(section), before: d.platform.settings[section], after: value }));
}
export function inviteMember(name: string, email: string, role: PlatformMember["role"]) {
  commit(d => withAudit({ ...d, platform: { ...d.platform, members: [...d.platform.members, { id: uid("pm"), name, email, role, totp: false, status: "invited", lastLoginAt: null }] } }, { category: "team", action: `Invited ${email} as ${ROLE_LABEL[role]}`, target: email }));
}
export function updateMember(id: string, patch: Partial<PlatformMember>) {
  commit(d => {
    const m = d.platform.members.find(x => x.id === id)!;
    return withAudit({ ...d, platform: { ...d.platform, members: d.platform.members.map(x => (x.id === id ? { ...x, ...patch } : x)) } }, { category: "team", action: `Updated ${m.email}: ${Object.keys(patch).join(", ")}`, target: m.email, before: m, after: patch });
  });
}
export function switchMember(id: string) {
  commit(d => withAudit({ ...d, platform: { ...d.platform, currentMemberId: id } }, { category: "auth", action: "Signed in (demo role switch)", target: d.platform.members.find(m => m.id === id)?.email ?? id, actor: d.platform.members.find(m => m.id === id)?.name }));
}
export function logContent(action: string) {
  commit(d => withAudit(d, { category: "content", action, target: "Website" }));
}

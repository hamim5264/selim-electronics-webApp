// Where Super Admin screens read and write: the prototype's mock store, or (API mode,
// VITE_API_MODULES includes "platform") the server. The flag is fixed per build, so the hook
// choice below never changes between renders.
import type { BillingRun, ClaimDecision, PaymentInput, SenderDecision } from "@devengine/contracts/billing";
import type { PlanSaveResult } from "@devengine/contracts/platform";
import { api } from "../api/client";
import { apiOn } from "../api/config";
import { mockNow, useMockDb } from "../data/mock/store";
import type { Addon, Announcement, CatalogueEdit, Coupon, FeatureFlag, LifecycleStatus, Plan, PlatformRole, PlatformSettings, Ticket } from "../data/types";
import type { DesignKind, DesignRule } from "../data/storeDesigns";
import type { FeatureKey, LimitKey } from "../entitlements";
import * as A from "./actions";
import { loadPlatformState, usePlatformDb } from "./connected/platformState";

export const connected = apiOn("platform");

/** useMockDb in the prototype, the server snapshot in API mode. */
export const useWsDb: typeof useMockDb = connected ? usePlatformDb : useMockDb;

/** The real time in API mode, the demo clock in the prototype. */
export const wsNow = (): Date => (connected ? new Date() : mockNow());

const P = "platform" as const;
const enc = encodeURIComponent;
/** call the API, then reload the snapshot so every screen shows the new state */
async function send<T>(method: "POST" | "PUT" | "PATCH" | "DELETE", path: string, body?: unknown): Promise<T> {
  const r = await api<T>(method, path, body ?? {}, P);
  await loadPlatformState();
  return r;
}

export type Payment = Pick<PaymentInput, "key" | "method" | "ref" | "amount"> & { note?: string };
type OverrideIn = { kind: "feature" | "limit"; key: FeatureKey | LimitKey; value: boolean | number; reason: string; expiresAt?: string | null };

/**
 * Super Admin actions. Each returns a promise; in API mode it rejects with ApiError (the
 * server's message) so the screen can show it.
 */
export const W = {
  async createPlan(fromPlanId?: string): Promise<string> {
    if (!connected) return A.createPlan(fromPlanId);
    return (await send<{ id: string }>("POST", "/platform/plans", { fromPlanId })).id;
  },
  async savePlan(planId: string, meta: Plan, draft: A.PlanDraft, mode: A.MigrationMode, upgradeTo: string[]): Promise<PlanSaveResult> {
    if (!connected) return A.savePlan(planId, meta, draft, mode, upgradeTo);
    return send<PlanSaveResult>("PUT", `/platform/plans/${enc(planId)}`, {
      meta: { slug: meta.slug, nameEn: meta.nameEn, nameBn: meta.nameBn, visibility: meta.visibility, sort: meta.sort, badge: meta.badge || null },
      draft: { priceMonth: draft.priceMonth, priceYear: draft.priceYear, setupFee: draft.setupFee, trialDays: draft.trialDays, overageAllowed: draft.overageAllowed, features: draft.features, limits: draft.limits, ...(draft.note ? { note: draft.note } : {}) },
      mode,
      upgradeTo,
    });
  },
  async archivePlan(planId: string, archived: boolean): Promise<void> {
    if (!connected) return A.archivePlan(planId, archived);
    await send("POST", `/platform/plans/${enc(planId)}/archive`, { archived });
  },
  async saveAddon(a: Addon): Promise<void> {
    if (!connected) return A.saveAddon(a);
    await send("PUT", `/platform/addons/${enc(a.id)}`, {
      id: a.id, key: a.key, nameEn: a.nameEn, nameBn: a.nameBn, description: a.description ?? null, billing: a.billing, price: a.price,
      grantsFeatures: a.grantsFeatures, limitIncrements: a.limitIncrements, maxQty: a.maxQty, allowedPlanIds: a.allowedPlanIds ?? [], archived: !!a.archived,
    });
  },
  async editCatalogue(key: string, edit: CatalogueEdit): Promise<void> {
    if (!connected) return A.editCatalogue(key, edit);
    const { paused: _paused, ...fields } = edit;
    await send("PUT", `/platform/features/${enc(key)}`, fields);
  },
  async pauseFeature(key: FeatureKey, reason: string): Promise<void> {
    if (!connected) return A.pauseFeature(key, reason);
    await send("POST", `/platform/features/${enc(key)}/pause`, { reason: reason.trim() });
  },
  async resumeFeature(key: FeatureKey): Promise<void> {
    if (!connected) return A.resumeFeature(key);
    await send("POST", `/platform/features/${enc(key)}/resume`);
  },
  async transitionTenant(tenantId: string, to: LifecycleStatus, reason: string): Promise<void> {
    if (!connected) return A.transitionTenant(tenantId, to, reason);
    await send("POST", `/platform/tenants/${tenantId}/status`, { to, reason });
  },
  /** Resolves to an error message when blocked, otherwise null (same as the prototype). */
  async changePlan(tenantId: string, versionId: string, timing: "now" | "renewal", bill = true): Promise<string | null> {
    if (!connected) return A.changePlan(tenantId, versionId, timing);
    await send("POST", `/platform/tenants/${tenantId}/plan`, { versionId, timing, bill });
    return null;
  },
  async setTenantAddon(tenantId: string, addonId: string, qty: number): Promise<void> {
    if (!connected) return A.setTenantAddon(tenantId, addonId, qty);
    await send("PUT", `/platform/tenants/${tenantId}/addons/${enc(addonId)}`, { qty });
  },
  async addOverride(tenantId: string, o: OverrideIn): Promise<void> {
    if (!connected) return A.addOverride(tenantId, o);
    await send("POST", `/platform/tenants/${tenantId}/overrides`, { ...o, expiresAt: o.expiresAt ?? null });
  },
  async revokeOverride(tenantId: string, overrideId: string): Promise<void> {
    if (!connected) return A.revokeOverride(tenantId, overrideId);
    await send("POST", `/platform/tenants/${tenantId}/overrides/${overrideId}/revoke`);
  },

  // billing
  /** Money somebody at DevEngine saw arrive: for an invoice, or as credit of a shop. Says where it went. */
  async recordPayment(to: { invoiceId: string } | { tenantId: string }, p: Payment): Promise<"invoice" | "credit"> {
    if (!connected) {
      if ("invoiceId" in to) { A.markInvoicePaid(to.invoiceId, p.method, p.ref); return "invoice"; }
      A.addManualPayment(to.tenantId, p.amount, p.method, p.note || p.ref);
      return "credit";
    }
    const path = "invoiceId" in to ? `/platform/invoices/${to.invoiceId}/payments` : `/platform/tenants/${to.tenantId}/payments`;
    return (await send<{ booked: "invoice" | "credit" }>("POST", path, { ...p, note: p.note || undefined })).booked;
  },
  async setInvoice(id: string, to: "void" | "refunded" | "uncollectible", reason: string, give: "money" | "credit"): Promise<void> {
    if (!connected) return A.setInvoiceStatus(id, to, reason);
    await send("POST", `/platform/invoices/${id}/status`, to === "refunded" ? { to, reason, give } : { to, reason });
  },
  async giveCredit(tenantId: string, key: string, amount: number, reason: string): Promise<void> {
    await send("POST", `/platform/tenants/${tenantId}/credit`, { key, amount, reason });
  },
  async saveCoupon(c: Coupon): Promise<void> {
    if (!connected) return A.saveCoupon(c);
    await send("PUT", `/platform/coupons/${enc(c.id)}`, { code: c.code, kind: c.kind, value: c.value, planIds: c.planIds, cycles: c.cycles, maxRedemptions: c.maxRedemptions, startsAt: c.startsAt, endsAt: c.endsAt ?? null, active: c.active });
  },
  async saveDunning(d: PlatformSettings["dunning"]): Promise<void> {
    if (!connected) return A.saveDunning(d);
    await send("PUT", "/platform/settings/dunning", { reminderDays: d.reminderDays, retryDays: d.retryDays });
  },
  async decideClaim(id: string, d: ClaimDecision): Promise<void> {
    await send("POST", `/platform/payment-claims/${id}`, d);
  },
  async decideSender(tenantId: string, d: SenderDecision): Promise<void> {
    await send("POST", `/platform/sms-senders/${tenantId}`, d);
  },
  /** The hourly job, now. Resolves to what it did, one line each. */
  async runBilling(): Promise<string[]> {
    if (!connected) return A.runLifecycleJobs();
    const r = await send<BillingRun>("POST", "/platform/billing/run");
    const n = (c: number, one: string) => (c ? [`${c} ${one}${c > 1 ? "s" : ""}`] : []);
    return [...n(r.issued, "new bill"), ...n(r.reminded, "reminder"), ...r.moved.map(m => `${m.name}: ${m.from.replace("_", " ")} → ${m.to.replace("_", " ")}`), ...(r.failed ? [`${r.failed} failed, see the server log`] : [])];
  },

  // support sessions
  /** Normal: the owner approves in their app. Emergency: opens at once, owner told. */
  async requestSupport(tenantId: string, reason: string, emergency = false): Promise<void> {
    if (!connected) {
      if (emergency) A.emergencyAccess(tenantId, reason);
      else A.requestSupportAccess(tenantId, reason);
      return;
    }
    await send("POST", `/platform/tenants/${tenantId}/support-sessions`, { reason: reason.trim(), emergency });
  },
  async endSupport(sessionId: string): Promise<void> {
    if (!connected) return A.endSupportSession(sessionId);
    await send("POST", `/platform/support-sessions/${sessionId}/end`);
  },

  // flags, announcements, tickets
  async saveFlag(f: FeatureFlag): Promise<void> {
    if (!connected) return A.saveFlag(f);
    await send("PUT", `/platform/flags/${enc(f.key)}`, { label: f.label, description: f.description, mode: f.mode, percent: f.percent, tenantIds: f.tenantIds });
  },
  async saveAnnouncement(a: Announcement, isNew: boolean): Promise<void> {
    if (!connected) return A.saveAnnouncement(a);
    const { id, createdAt: _at, createdBy: _by, ...rest } = a;
    await send(isNew ? "POST" : "PUT", isNew ? "/platform/announcements" : `/platform/announcements/${id}`, { ...rest, ctaLabel: a.ctaLabel ?? null, ctaUrl: a.ctaUrl ?? null, endsAt: a.endsAt ?? null });
  },
  async deleteAnnouncement(id: string): Promise<void> {
    if (!connected) return A.deleteAnnouncement(id);
    await send("DELETE", `/platform/announcements/${id}`);
  },
  async replyTicket(id: string, body: string, internal: boolean): Promise<void> {
    if (!connected) return A.replyTicket(id, body, internal);
    await send("POST", `/platform/tickets/${id}/messages`, { body, internal });
  },
  async updateTicket(id: string, patch: { status?: "open" | "solved"; assigneeId?: string | null; priority?: Ticket["priority"] }): Promise<void> {
    if (!connected) return A.updateTicket(id, patch);
    await send("PATCH", `/platform/tickets/${id}`, patch);
  },

  // store designs
  async saveDesigns(items: { kind: DesignKind; key: string; rule: DesignRule }[]): Promise<void> {
    if (connected) await send("PUT", "/platform/designs", { items });
    else if (items.length === 1) A.saveStoreDesign(items[0].kind, items[0].key, items[0].rule);
    else A.saveStoreDesigns(items);
  },
  // settings & team
  async saveSettings<K extends keyof PlatformSettings>(key: K, value: PlatformSettings[K]): Promise<void> {
    if (!connected) return A.saveSettings(key, value);
    await send("PUT", `/platform/settings/${enc(key)}`, value);
  },
  /** Resolves to the setup link to send (API mode), or null in the prototype. */
  async inviteMember(name: string, email: string, role: PlatformRole): Promise<string | null> {
    if (!connected) {
      A.inviteMember(name, email, role);
      return null;
    }
    return (await send<{ setupUrl: string }>("POST", "/platform/team", { name, email, role })).setupUrl;
  },
  async reinviteMember(id: string): Promise<string> {
    return (await send<{ setupUrl: string }>("POST", `/platform/team/${id}/invite`)).setupUrl;
  },
  /** A new password link (shown once) or a fresh start of the two-step sign-in. */
  async resetMember(id: string, what: "password" | "2fa"): Promise<string | null> {
    return (await send<{ setupUrl: string | null }>("POST", `/platform/team/${id}/reset`, { what })).setupUrl;
  },
  async updateMember(id: string, patch: { role?: PlatformRole; status?: "active" | "disabled" }): Promise<void> {
    if (!connected) return A.updateMember(id, patch);
    await send("PUT", `/platform/team/${id}`, patch);
  },
};

/** The message to show for a failed action. */
export const errorText = (e: unknown) => (e instanceof Error ? e.message : "Something went wrong. Try again.");

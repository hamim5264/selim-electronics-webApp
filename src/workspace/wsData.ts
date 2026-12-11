// Where Super Admin screens read and write: the prototype's mock store, or (API mode,
// VITE_API_MODULES includes "platform") the server. The flag is fixed per build, so the hook
// choice below never changes between renders.
import type { PlanSaveResult } from "@devengine/contracts/platform";
import { api } from "../api/client";
import { apiOn } from "../api/config";
import { useMockDb } from "../data/mock/store";
import type { Addon, CatalogueEdit, LifecycleStatus, Plan, PlatformRole, PlatformSettings } from "../data/types";
import type { FeatureKey, LimitKey } from "../entitlements";
import * as A from "./actions";
import { loadPlatformState, usePlatformDb } from "./connected/platformState";

export const connected = apiOn("platform");

/** useMockDb in the prototype, the server snapshot in API mode. */
export const useWsDb: typeof useMockDb = connected ? usePlatformDb : useMockDb;

const P = "platform" as const;
const enc = encodeURIComponent;
/** call the API, then reload the snapshot so every screen shows the new state */
async function send<T>(method: "POST" | "PUT", path: string, body?: unknown): Promise<T> {
  const r = await api<T>(method, path, body ?? {}, P);
  await loadPlatformState();
  return r;
}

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
  async changePlan(tenantId: string, versionId: string, timing: "now" | "renewal"): Promise<string | null> {
    if (!connected) return A.changePlan(tenantId, versionId, timing);
    await send("POST", `/platform/tenants/${tenantId}/plan`, { versionId, timing });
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
  async updateMember(id: string, patch: { role?: PlatformRole; status?: "active" | "disabled" }): Promise<void> {
    if (!connected) return A.updateMember(id, patch);
    await send("PUT", `/platform/team/${id}`, patch);
  },
};

/** The message to show for a failed action. */
export const errorText = (e: unknown) => (e instanceof Error ? e.message : "Something went wrong. Try again.");

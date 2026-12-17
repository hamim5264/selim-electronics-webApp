import type { CatalogResponse } from "@devengine/contracts/context";
import type { PlatformSettings } from "@devengine/contracts/settings";
import { UNLIMITED, type LimitKey } from "@devengine/core/entitlements/catalogue";
import type { LifecycleStatus } from "@devengine/core/entitlements/resolver";
import { addCycle, anchorDay, periodLeft, type Cycle } from "@devengine/core/platform/billing";
import { downgradeBlockers, type Blocker } from "@devengine/core/platform/rules";
import { AppError } from "../../common/errors/app-error.js";
import { newId } from "../../common/ids.js";
import { audit } from "../../db/audit.js";
import { readSettings } from "../../db/settings.js";
import { afterCommit, type JsonInput, type Tx } from "../../db/tenant-db.js";
import type { Live } from "../live/live.module.js";
import { loadCatalog } from "../tenancy/catalog.service.js";
import { resolve } from "../tenancy/entitlements.service.js";
import { brandShort } from "../../common/brand.js";

/** Who does it: somebody of the shop, somebody at DevEngine, or the job. */
export type By = { kind: "member" | "support" | "platform" | "system"; id: string | null; name: string; requestId?: string };
export const SYSTEM: By = { kind: "system", id: null, get name() { return brandShort(); } };
const actorOf = (by: By) => (by.kind === "platform" ? `platform:${by.id}` : by.kind === "system" ? "system" : `${by.kind}:${by.id}`);

export type Account = Awaited<ReturnType<typeof openAccount>>;
export type Invoice = NonNullable<Awaited<ReturnType<Tx["platformInvoice"]["findFirst"]>>>;

/**
 * Everything billing knows about one shop, read in a TenantDb.runBilling transaction. `lock` (the default) makes other
 * changes of the same shop's bill wait. Every query names the tenant: these tables show all shops here.
 */
export async function openAccount(tx: Tx, tenantId: string, now: Date, o: { lock?: boolean } = {}) {
  if (o.lock !== false) {
    await tx.subscription.createMany({ data: [{ tenantId }], skipDuplicates: true });
    await tx.$queryRaw`select tenant_id from subscriptions where tenant_id = ${tenantId}::uuid for update`;
  }
  let tenant = await tx.tenant.findUnique({ where: { id: tenantId } });
  if (!tenant) throw new AppError("not_found", "Shop not found.");
  // Shops from before there was billing: their first period starts now.
  if (o.lock !== false && tenant.status === "active" && !tenant.currentPeriodEnd) tenant = await tx.tenant.update({ where: { id: tenantId }, data: { currentPeriodEnd: addCycle(now, "month") } });
  const sub = (await tx.subscription.findUnique({ where: { tenantId } })) ?? { tenantId, cycle: "month", nextCycle: null, anchorDay: null, credit: 0n, autoRenew: false, autoRenewAt: null, autoRenewText: null, autoRenewBy: null, cancelledAt: null, cancelReason: null, createdAt: now, updatedAt: now };
  const settings: PlatformSettings = await readSettings(tx);
  const catalog: CatalogResponse = await loadCatalog(tx);
  const addons = await tx.tenantAddon.findMany({ where: { tenantId, OR: [{ endsAt: null }, { endsAt: { gt: now } }] }, orderBy: { createdAt: "asc" } });
  const overrides = await tx.tenantOverride.findMany({ where: { tenantId, revokedAt: null } });
  const usage = Object.fromEntries((await tx.tenantUsage.findMany({ where: { tenantId } })).map((u) => [u.key, Number(u.used)])) as Partial<Record<LimitKey, number>>;
  const coupon = await tx.couponRedemption.findFirst({ where: { tenantId, endedAt: null }, include: { coupon: true } });
  const open = await tx.platformInvoice.findMany({ where: { tenantId, status: "open" }, orderBy: [{ dueAt: "asc" }, { id: "asc" }] });
  const last = await tx.subscriptionEvent.findFirst({ where: { tenantId, toStatus: tenant.status }, orderBy: [{ at: "desc" }, { id: "desc" }] });
  const paidBefore = (await tx.platformInvoice.count({ where: { tenantId, kind: { in: ["subscription", "upgrade"] }, paidAt: { not: null } } })) > 0;
  const version = (id: string | null) => catalog.versions.find((v) => v.id === id);
  const cycle = sub.cycle as Cycle, endsAt = tenant.currentPeriodEnd ?? tenant.trialEndsAt;
  return {
    tenant, sub, settings, catalog, addons, overrides, usage, coupon, open, paidBefore, cycle, endsAt, now, version,
    status: tenant.status as LifecycleStatus,
    current: version(tenant.planVersionId), pending: version(tenant.pendingPlanVersionId),
    renewal: open.find((i) => i.kind === "subscription") ?? null,
    /** bills that cost the shop its rights when they stay unpaid */
    owed: open.filter((i) => i.kind === "subscription" || i.kind === "change"),
    since: last?.at ?? tenant.createdAt,
    /** a suspension by the job can be lifted by paying; one by a person can't */
    bySystem: !!last && last.actor === "system",
    anchor: sub.anchorDay ?? (endsAt ? anchorDay(endsAt) : anchorDay(now)),
  };
}

/** The shop is paid up and its period runs: changes in the middle of it are prorated. */
export const runs = (a: Account): boolean => a.status === "active" && !!a.tenant.currentPeriodEnd && a.tenant.currentPeriodEnd > a.now;
export const inTrial = (a: Account): boolean => a.status === "trialing" && !!a.tenant.trialEndsAt && a.tenant.trialEndsAt > a.now;
export const left = (a: Account): { daysLeft: number; daysInPeriod: number } => (a.endsAt ? periodLeft(a.now, a.endsAt, a.cycle, a.anchor) : { daysLeft: 0, daysInPeriod: 30 });
export const planOf = (a: Account, versionId: string | null | undefined) => {
  const v = a.version(versionId ?? null);
  return v && a.catalog.plans.find((p) => p.id === v.planId);
};

/** Usage above what the shop would have with this plan and these add-ons (its overrides count too). */
export function blockersFor(a: Account, to: { versionId?: string | null; addons?: { addonId: string; qty: number }[] }): Blocker[] {
  const addons = (to.addons ?? a.addons).filter((x) => x.qty > 0).map((x) => ({ addonId: x.addonId, qty: x.qty, endsAt: null }));
  const overrides = a.overrides.map((o) => ({ id: o.id, kind: o.kind as "feature" | "limit", key: o.key, value: o.value as boolean | number, reason: o.reason, expiresAt: o.expiresAt?.toISOString() ?? null, revokedAt: null, createdBy: "", createdAt: "" }));
  const limits = resolve(a.catalog, to.versionId ?? a.tenant.planVersionId, "active", addons, overrides, a.now).limits;
  // what is over a limit already isn't made worse by the change
  const before = resolve(a.catalog, a.tenant.planVersionId, "active", a.addons.map((x) => ({ addonId: x.addonId, qty: x.qty, endsAt: null })), overrides, a.now).limits;
  const worse = (k: LimitKey) => limits[k] !== UNLIMITED && (before[k] === UNLIMITED || (limits[k] ?? 0) < (before[k] ?? 0));
  return downgradeBlockers(a.usage, limits).filter((b) => worse(b.key));
}
export function assertFits(blockers: Blocker[]): void {
  if (blockers.length) throw new AppError("limit_reached", `Usage is above the new limits: ${blockers.map((b) => `${b.key.replace("limit.", "").replace("_", " ")} ${b.used}/${b.limit}`).join(", ")}.`, blockers);
}

/** Records a change of a shop's bill in its audit log. Never personal data. */
export const logBilling = (tx: Tx, tenantId: string, by: By, action: string, summary: string, extra: Record<string, unknown> = {}): Promise<void> =>
  audit(tx, { tenantId, actorKind: by.kind, actorId: by.id, action, target: `tenant:${tenantId}`, details: { summary, ...extra } as JsonInput, requestId: by.requestId ?? null });

export async function moveStatus(tx: Tx, a: Account, to: LifecycleStatus, reason: string, by: By): Promise<void> {
  const from = a.status;
  if (from === to) return;
  await tx.tenant.update({ where: { id: a.tenant.id }, data: { status: to } });
  await tx.subscriptionEvent.create({ data: { id: newId(), tenantId: a.tenant.id, fromStatus: from, toStatus: to, reason, actor: actorOf(by), at: a.now } });
  await logBilling(tx, a.tenant.id, by, "tenant.status", `Moved ${from} → ${to}`, { from, to, reason });
}

/** Open pages of the shop load their plan again. Call it once per transaction that changed something. */
export const tellPlan = (tx: Tx, live: Live, tenantId: string): void => afterCommit(tx, () => live.tell(tenantId, { type: "plan.changed", id: tenantId, branchId: null }));

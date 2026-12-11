import { Inject, Injectable } from "@nestjs/common";
import type { LimitKey } from "@devengine/core/entitlements/catalogue";
import type { LifecycleStatus } from "@devengine/core/entitlements/resolver";
import { allowedTransitions, downgradeBlockers, platformRoleCan, type PlatformPermission } from "@devengine/core/platform/rules";
import type {
  AddonInput, AuditView, FeatureEditInput, OverrideInput, PlanCreateInput, PlanSaveInput, PlanSaveResult, PlatformState,
  TenantPlanInput, TenantStatusInput,
} from "@devengine/contracts/platform";
import { ClsService } from "nestjs-cls";
import type { RequestContext } from "../../common/context/request-context.js";
import { AppError } from "../../common/errors/app-error.js";
import { newId } from "../../common/ids.js";
import { audit } from "../../db/audit.js";
import { PlatformDb } from "../../db/platform-db.js";
import type { JsonInput, Tx } from "../../db/tenant-db.js";
import { readSettings } from "../../db/settings.js";
import { supportView } from "../access/support-view.js";
import { loadCatalog } from "../tenancy/catalog.service.js";
import { memberView } from "./team-view.js";
import { tenantView } from "../tenancy/tenant-view.js";

const iso = (d: Date | null | undefined) => d?.toISOString() ?? null;
const DAY = 86_400_000;
/** Shops that no longer count: never migrated, never shown as subscribers. */
const GONE = ["closed", "rejected"];
const ROLE_LABEL: Record<string, string> = { owner: "Owner", finance: "Finance", support: "Support", reviewer: "Reviewer", viewer: "Viewer" };

/**
 * Super Admin's own screens on real data: plans (versioned), add-ons, the feature catalogue
 * (labels, pause/resume), shops (status, plan, add-ons, overrides) and the audit log.
 * Rules come from @devengine/core so the UI and the API agree. Every change writes audit_log
 * in the same transaction.
 */
@Injectable()
export class PlatformAdminService {
  constructor(
    @Inject(PlatformDb) private readonly db: PlatformDb,
    @Inject(ClsService) private readonly cls: ClsService<RequestContext>,
  ) {}

  // ── reads ───────────────────────────────────────────────────────────────────────────

  state(): Promise<PlatformState> {
    return this.db.run("platform.state", async (tx) => {
      const now = new Date();
      const [catalog, tenants, addons, overrides, usage, branches, events, auditRows, staff, settings, sessions] = await Promise.all([
        loadCatalog(tx),
        tx.tenant.findMany({ orderBy: { createdAt: "desc" } }),
        tx.tenantAddon.findMany({ where: { OR: [{ endsAt: null }, { endsAt: { gt: now } }] }, orderBy: { createdAt: "asc" } }),
        tx.tenantOverride.findMany({ orderBy: { createdAt: "desc" } }),
        tx.tenantUsage.findMany(),
        tx.branch.groupBy({ by: ["tenantId"], where: { archivedAt: null }, _count: { _all: true } }),
        tx.subscriptionEvent.findMany({ orderBy: { at: "desc" }, take: 500 }),
        tx.auditLog.findMany({ orderBy: { at: "desc" }, take: 500 }),
        tx.platformUser.findMany({ orderBy: { createdAt: "asc" } }),
        readSettings(tx),
        tx.supportSession.findMany({ orderBy: { requestedAt: "desc" }, take: 200 }),
      ]);
      const names = new Map(staff.map((s) => [s.id, `${s.name} (${ROLE_LABEL[s.role] ?? s.role})`]));
      const by = <T extends { tenantId: string }>(rows: T[]) => {
        const m = new Map<string, T[]>();
        for (const r of rows) m.set(r.tenantId, [...(m.get(r.tenantId) ?? []), r]);
        return m;
      };
      const addonsBy = by(addons);
      const overridesBy = by(overrides);
      const usageBy = by(usage);
      const branchCount = new Map(branches.map((b) => [b.tenantId, b._count._all]));
      return {
        catalog,
        tenants: tenants.map((t) => ({
          ...tenantView(t),
          addons: (addonsBy.get(t.id) ?? []).map((a) => ({ id: a.id, addonId: a.addonId, qty: a.qty, startsAt: a.startsAt.toISOString(), endsAt: iso(a.endsAt) })),
          overrides: (overridesBy.get(t.id) ?? []).map((o) => ({
            id: o.id,
            kind: o.kind as "feature" | "limit",
            key: o.key,
            value: o.value as boolean | number,
            reason: o.reason,
            expiresAt: iso(o.expiresAt),
            revokedAt: iso(o.revokedAt),
            createdBy: names.get(o.createdBy) ?? o.createdBy,
            createdAt: o.createdAt.toISOString(),
          })),
          usage: Object.fromEntries((usageBy.get(t.id) ?? []).map((u) => [u.key, Number(u.used)])),
          branchCount: branchCount.get(t.id) ?? 0,
        })),
        events: events.map((e) => ({ id: e.id, tenantId: e.tenantId, from: e.fromStatus, to: e.toStatus, reason: e.reason, actor: this.actorName(e.actor, names), at: e.at.toISOString() })),
        audit: auditRows.map(
          (a): AuditView => ({
            id: a.id,
            at: a.at.toISOString(),
            tenantId: a.tenantId,
            actorKind: a.actorKind,
            actor:
              a.actorKind === "platform" ? (names.get(a.actorId ?? "") ?? "DevEngine staff")
              : a.actorKind === "support" ? `${names.get(a.actorId ?? "") ?? "DevEngine staff"} · support`
              : a.actorKind === "system" ? "System"
              : a.actorKind === "user" ? "Shop owner"
              : a.actorKind === "member" ? "Shop staff"
              : a.actorKind,
            action: a.action,
            target: a.target,
            details: a.details,
          }),
        ),
        settings,
        team: staff.map(memberView),
        supportSessions: sessions.map((r) => supportView(r, now.getTime())),
      };
    });
  }

  // ── plans ───────────────────────────────────────────────────────────────────────────

  createPlan(input: PlanCreateInput): Promise<{ id: string }> {
    this.assert("catalogue.edit");
    return this.db.run("plans.create", async (tx) => {
      const src = input.fromPlanId ? await tx.plan.findUnique({ where: { id: input.fromPlanId } }) : null;
      if (input.fromPlanId && !src) throw new AppError("not_found", "Plan not found.");
      const srcV = src ? await tx.planVersion.findFirst({ where: { planId: src.id }, orderBy: { version: "desc" } }) : null;
      const id = `plan_${newId().replace(/-/g, "").slice(-10)}`;
      const nameEn = src ? `${src.nameEn} copy` : "New plan";
      const count = await tx.plan.count();
      await tx.plan.create({
        data: {
          id,
          slug: await this.freeSlug(tx, nameEn.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")),
          nameEn,
          nameBn: src ? `${src.nameBn} কপি` : "নতুন প্ল্যান",
          visibility: "private",
          sort: count + 1,
          upgradeTo: src?.upgradeTo ?? [],
        },
      });
      await tx.planVersion.create({
        data: {
          id: `pv_${id.replace("plan_", "")}_1`,
          planId: id,
          version: 1,
          priceMonth: srcV?.priceMonth ?? 0n,
          priceYear: srcV?.priceYear ?? 0n,
          setupFee: 0n,
          trialDays: srcV?.trialDays ?? 14,
          overageAllowed: false,
          features: srcV?.features ?? ["pos.core"],
          limits: (srcV?.limits as JsonInput) ?? { "limit.products": 100, "limit.staff": 1, "limit.branches": 1, "limit.registers": 1 },
        },
      });
      await this.log(tx, { action: "plan.create", target: `plan:${id}`, summary: src ? `Duplicated ${src.nameEn}` : "Created a plan" });
      return { id };
    });
  }

  /**
   * Plan versions are immutable: a changed price, feature or limit makes version n+1.
   * `mode` decides what happens to shops on older versions (design §5.1).
   */
  savePlan(planId: string, input: PlanSaveInput): Promise<PlanSaveResult> {
    this.assert("catalogue.edit");
    return this.db.run("plans.save", async (tx) => {
      const plan = await tx.plan.findUnique({ where: { id: planId } });
      if (!plan) throw new AppError("not_found", "Plan not found.");
      const known = new Set((await tx.plan.findMany({ select: { id: true } })).map((p) => p.id));
      const upgradeTo = [...new Set(input.upgradeTo)].filter((id) => id !== planId);
      if (upgradeTo.some((id) => !known.has(id))) throw new AppError("validation_failed", "Unknown plan in the upgrade rules.", [{ path: "upgradeTo", message: "unknown" }]);
      if (input.meta.slug !== plan.slug && (await tx.plan.findUnique({ where: { slug: input.meta.slug }, select: { id: true } }))) {
        throw new AppError("already_exists", "Another plan uses this slug.", [{ path: "meta.slug", message: "taken" }]);
      }

      const latest = await tx.planVersion.findFirst({ where: { planId }, orderBy: { version: "desc" } });
      const d = input.draft;
      const features = [...new Set(d.features)].sort();
      const same =
        latest &&
        Number(latest.priceMonth) === d.priceMonth &&
        Number(latest.priceYear) === d.priceYear &&
        Number(latest.setupFee) === d.setupFee &&
        latest.trialDays === d.trialDays &&
        latest.overageAllowed === d.overageAllowed &&
        JSON.stringify([...latest.features].sort()) === JSON.stringify(features) &&
        sameLimits(latest.limits as Record<string, number>, d.limits);

      let versionId = latest?.id ?? "";
      let version = latest?.version ?? 0;
      if (!same) {
        version += 1;
        versionId = `pv_${planId.replace("plan_", "")}_${version}`;
        if (await tx.planVersion.findUnique({ where: { id: versionId }, select: { id: true } })) versionId = `${versionId}_${newId().slice(-6)}`;
        await tx.planVersion.create({
          data: {
            id: versionId,
            planId,
            version,
            note: d.note ?? null,
            priceMonth: BigInt(d.priceMonth),
            priceYear: BigInt(d.priceYear),
            setupFee: BigInt(d.setupFee),
            trialDays: d.trialDays,
            overageAllowed: d.overageAllowed,
            features,
            limits: d.limits as JsonInput,
          },
        });
      }
      await tx.plan.update({ where: { id: planId }, data: { ...input.meta, upgradeTo } });

      let moved = 0;
      let skipped = 0;
      if (input.mode !== "grandfather") {
        const older = (await tx.planVersion.findMany({ where: { planId, id: { not: versionId } }, select: { id: true } })).map((v) => v.id);
        const shops = await tx.tenant.findMany({ where: { planVersionId: { in: older }, status: { notIn: GONE } }, select: { id: true } });
        const usage = await this.usageOf(tx, shops.map((s) => s.id));
        for (const s of shops) {
          if (downgradeBlockers(usage.get(s.id) ?? {}, d.limits as Partial<Record<LimitKey, number>>).length) {
            skipped++;
            continue;
          }
          moved++;
          await tx.tenant.update({
            where: { id: s.id },
            data: input.mode === "migrate_now" ? { planVersionId: versionId, pendingPlanVersionId: null } : { pendingPlanVersionId: versionId },
          });
        }
      }
      const how = input.mode === "grandfather" ? "existing shops kept their version" : `${moved} shops ${input.mode === "migrate_now" ? "moved now" : "move at renewal"}`;
      await this.log(tx, {
        action: "plan.save",
        target: `plan:${planId}`,
        summary: `Saved ${input.meta.nameEn} v${version} · ${how}${skipped ? ` · ${skipped} over the limits kept their version` : ""}`,
        extra: { version, versionId, mode: input.mode, moved, skipped, newVersion: !same },
      });
      return { version, moved, skipped };
    });
  }

  archivePlan(planId: string, archived: boolean): Promise<void> {
    this.assert("catalogue.edit");
    return this.db.run("plans.archive", async (tx) => {
      const plan = await tx.plan.findUnique({ where: { id: planId } });
      if (!plan) throw new AppError("not_found", "Plan not found.");
      await tx.plan.update({ where: { id: planId }, data: { archivedAt: archived ? new Date() : null } });
      await this.log(tx, { action: archived ? "plan.archive" : "plan.restore", target: `plan:${planId}`, summary: archived ? `Archived ${plan.nameEn} (hidden from pricing and sign-up; subscribers stay)` : `Restored ${plan.nameEn}` });
    });
  }

  // ── add-ons ─────────────────────────────────────────────────────────────────────────

  saveAddon(input: AddonInput): Promise<void> {
    this.assert("catalogue.edit");
    return this.db.run("addons.save", async (tx) => {
      const before = await tx.addon.findUnique({ where: { id: input.id } });
      const clash = await tx.addon.findUnique({ where: { key: input.key }, select: { id: true } });
      if (clash && clash.id !== input.id) throw new AppError("already_exists", "Another add-on uses this key.", [{ path: "key", message: "taken" }]);
      const data = {
        key: input.key,
        nameEn: input.nameEn,
        nameBn: input.nameBn,
        description: input.description,
        billing: input.billing,
        price: BigInt(input.price),
        grantsFeatures: [...new Set(input.grantsFeatures)],
        limitIncrements: input.limitIncrements as JsonInput,
        maxQty: input.maxQty,
        allowedPlanIds: [...new Set(input.allowedPlanIds)],
        archived: input.archived,
      };
      if (before) await tx.addon.update({ where: { id: input.id }, data });
      else await tx.addon.create({ data: { id: input.id, ...data } });
      await this.log(tx, { action: before ? "addon.update" : "addon.create", target: `addon:${input.id}`, summary: `${before ? "Updated" : "Created"} add-on ${input.nameEn}` });
    });
  }

  // ── feature catalogue ───────────────────────────────────────────────────────────────

  editFeature(key: string, input: FeatureEditInput): Promise<void> {
    this.assert("catalogue.edit");
    return this.db.run("features.edit", async (tx) => {
      await tx.featureSetting.upsert({ where: { key }, create: { key, ...input }, update: input });
      await this.log(tx, { action: "feature.edit", target: `feature:${key}`, summary: `Edited catalogue entry ${key}` });
    });
  }

  /** Global kill switch: off for every shop at once, whatever plan, add-on or override gives it. */
  pauseFeature(key: string, reason: string): Promise<void> {
    this.assert("catalogue.edit");
    return this.db.run("features.pause", async (tx) => {
      const by = await this.myName(tx);
      const now = new Date();
      await tx.featureSetting.upsert({ where: { key }, create: { key, pausedAt: now, pausedReason: reason, pausedBy: by }, update: { pausedAt: now, pausedReason: reason, pausedBy: by } });
      await this.log(tx, { action: "feature.pause", target: `feature:${key}`, summary: `Paused ${key} for all shops`, extra: { reason } });
    });
  }

  resumeFeature(key: string): Promise<void> {
    this.assert("catalogue.edit");
    return this.db.run("features.resume", async (tx) => {
      const row = await tx.featureSetting.findUnique({ where: { key } });
      if (!row?.pausedAt) throw new AppError("version_conflict", "This feature isn't paused.");
      await tx.featureSetting.update({ where: { key }, data: { pausedAt: null, pausedReason: null, pausedBy: null } });
      await this.log(tx, { action: "feature.resume", target: `feature:${key}`, summary: `Resumed ${key} for all shops`, extra: { pausedReason: row.pausedReason } });
    });
  }

  // ── shops ───────────────────────────────────────────────────────────────────────────

  setStatus(tenantId: string, input: TenantStatusInput): Promise<void> {
    this.assert("tenants.control");
    return this.db.run("tenants.status", async (tx) => {
      const t = await this.tenant(tx, tenantId);
      const from = t.status as LifecycleStatus;
      if (!allowedTransitions(from).includes(input.to)) throw new AppError("version_conflict", `A shop can't move from ${from} to ${input.to}.`);
      const now = new Date();
      let trialDays = 14;
      if (input.to === "trialing" && t.planVersionId) trialDays = (await tx.planVersion.findUnique({ where: { id: t.planVersionId } }))?.trialDays || 14;
      await tx.tenant.update({
        where: { id: tenantId },
        data: {
          status: input.to,
          ...(input.to === "trialing" ? { trialEndsAt: new Date(now.getTime() + trialDays * DAY) } : {}),
          ...(input.to === "active" && from !== "past_due" ? { currentPeriodEnd: new Date(now.getTime() + 30 * DAY) } : {}),
        },
      });
      await tx.subscriptionEvent.create({ data: { id: newId(), tenantId, fromStatus: from, toStatus: input.to, reason: input.reason, actor: `platform:${this.me()}` } });
      await this.log(tx, { tenantId, action: "tenant.status", target: `tenant:${tenantId}`, summary: `Moved ${from} → ${input.to}`, extra: { from, to: input.to, reason: input.reason } });
    });
  }

  changePlan(tenantId: string, input: TenantPlanInput): Promise<void> {
    this.assert("tenants.control");
    return this.db.run("tenants.plan", async (tx) => {
      const t = await this.tenant(tx, tenantId);
      const target = await tx.planVersion.findUnique({ where: { id: input.versionId } });
      if (!target) throw new AppError("not_found", "Plan version not found.");
      const usage = (await this.usageOf(tx, [tenantId])).get(tenantId) ?? {};
      const blockers = downgradeBlockers(usage, target.limits as Partial<Record<LimitKey, number>>);
      if (blockers.length) {
        throw new AppError("limit_reached", `Usage is above the new plan's limits: ${blockers.map((b) => `${b.key.replace("limit.", "")} ${b.used}/${b.limit}`).join(", ")}.`, blockers);
      }
      await tx.tenant.update({
        where: { id: tenantId },
        data: input.timing === "now" ? { planVersionId: target.id, pendingPlanVersionId: null } : { pendingPlanVersionId: target.id },
      });
      await this.log(tx, {
        tenantId,
        action: "tenant.plan",
        target: `tenant:${tenantId}`,
        summary: `Plan change ${input.timing === "now" ? "applied now" : "scheduled at renewal"} → ${target.planId.replace("plan_", "")} v${target.version}`,
        extra: { from: t.planVersionId, to: target.id, timing: input.timing },
      });
    });
  }

  setAddon(tenantId: string, addonId: string, qty: number): Promise<void> {
    this.assert("tenants.control");
    return this.db.run("tenants.addon", async (tx) => {
      const t = await this.tenant(tx, tenantId);
      const addon = await tx.addon.findUnique({ where: { id: addonId } });
      if (!addon) throw new AppError("not_found", "Add-on not found.");
      if (qty > addon.maxQty) throw new AppError("validation_failed", `At most ${addon.maxQty} of this add-on.`, [{ path: "qty", message: "too_big" }]);
      const now = new Date();
      const current = await tx.tenantAddon.findFirst({ where: { tenantId, addonId, OR: [{ endsAt: null }, { endsAt: { gt: now } }] } });
      if (qty > 0 && !current) {
        if (addon.archived) throw new AppError("validation_failed", "This add-on is retired.");
        const planId = t.planVersionId ? (await tx.planVersion.findUnique({ where: { id: t.planVersionId }, select: { planId: true } }))?.planId : undefined;
        if (addon.allowedPlanIds.length && (!planId || !addon.allowedPlanIds.includes(planId))) throw new AppError("validation_failed", "This add-on isn't sold with the shop's plan.");
        await tx.tenantAddon.create({ data: { id: newId(), tenantId, addonId, qty } });
      } else if (current) {
        // records are never deleted: removing an add-on ends it
        await tx.tenantAddon.update({ where: { id: current.id }, data: qty > 0 ? { qty } : { endsAt: now } });
      }
      await this.log(tx, { tenantId, action: "tenant.addon", target: `tenant:${tenantId}`, summary: `Add-on ${addon.nameEn} qty ${current?.qty ?? 0} → ${qty}`, extra: { addonId, from: current?.qty ?? 0, to: qty } });
    });
  }

  addOverride(tenantId: string, input: OverrideInput): Promise<void> {
    this.assert("tenants.control");
    return this.db.run("tenants.override", async (tx) => {
      await this.tenant(tx, tenantId);
      if (input.expiresAt && new Date(input.expiresAt) <= new Date()) throw new AppError("validation_failed", "The end date must be in the future.", [{ path: "expiresAt", message: "past" }]);
      await tx.tenantOverride.create({
        data: { id: newId(), tenantId, kind: input.kind, key: input.key, value: input.value, reason: input.reason, expiresAt: input.expiresAt ? new Date(input.expiresAt) : null, createdBy: this.me() },
      });
      await this.log(tx, {
        tenantId,
        action: "tenant.override.add",
        target: `tenant:${tenantId}`,
        summary: `Added ${input.kind} override ${input.key} = ${String(input.value)}${input.expiresAt ? ` until ${dhaka(input.expiresAt)} (Dhaka)` : ""}`,
        extra: { kind: input.kind, key: input.key, value: input.value, reason: input.reason },
      });
    });
  }

  revokeOverride(tenantId: string, overrideId: string): Promise<void> {
    this.assert("tenants.control");
    return this.db.run("tenants.override.revoke", async (tx) => {
      const o = await tx.tenantOverride.findFirst({ where: { id: overrideId, tenantId } });
      if (!o) throw new AppError("not_found", "Override not found.");
      if (o.revokedAt) throw new AppError("version_conflict", "This override was already revoked.");
      await tx.tenantOverride.update({ where: { id: o.id }, data: { revokedAt: new Date() } });
      await this.log(tx, { tenantId, action: "tenant.override.revoke", target: `tenant:${tenantId}`, summary: `Revoked override ${o.key}`, extra: { key: o.key } });
    });
  }

  // ── helpers ─────────────────────────────────────────────────────────────────────────

  private me(): string {
    return this.cls.get("userId") ?? "";
  }

  private assert(perm: PlatformPermission): void {
    if (!platformRoleCan(this.cls.get("platformRole") ?? "", perm)) throw new AppError("forbidden", "Your role can't do this.");
  }

  private async myName(tx: Tx): Promise<string> {
    const u = await tx.platformUser.findUnique({ where: { id: this.me() }, select: { name: true, role: true } });
    return u ? `${u.name} (${ROLE_LABEL[u.role] ?? u.role})` : "DevEngine staff";
  }

  private actorName(actor: string, names: Map<string, string>): string {
    if (actor.startsWith("platform:")) return names.get(actor.slice(9)) ?? "DevEngine staff";
    return actor === "system" ? "System" : actor;
  }

  private async tenant(tx: Tx, id: string) {
    const t = await tx.tenant.findUnique({ where: { id } });
    if (!t) throw new AppError("not_found", "Shop not found.");
    return t;
  }

  private async usageOf(tx: Tx, tenantIds: string[]): Promise<Map<string, Partial<Record<LimitKey, number>>>> {
    const rows = tenantIds.length ? await tx.tenantUsage.findMany({ where: { tenantId: { in: tenantIds } } }) : [];
    const m = new Map<string, Partial<Record<LimitKey, number>>>();
    for (const r of rows) m.set(r.tenantId, { ...m.get(r.tenantId), [r.key]: Number(r.used) });
    return m;
  }

  private async freeSlug(tx: Tx, base: string): Promise<string> {
    const root = base.slice(0, 32) || "plan";
    for (let i = 0; ; i++) {
      const slug = i ? `${root}-${i + 1}` : root;
      if (!(await tx.plan.findUnique({ where: { slug }, select: { id: true } }))) return slug;
    }
  }

  private log(tx: Tx, e: { tenantId?: string; action: string; target: string; summary: string; extra?: Record<string, unknown> }): Promise<void> {
    return audit(tx, {
      tenantId: e.tenantId ?? null,
      actorKind: "platform",
      actorId: this.me(),
      action: e.action,
      target: e.target,
      details: { summary: e.summary, ...e.extra } as JsonInput,
      requestId: this.cls.getId(),
    });
  }
}

/** Business times are shown in Asia/Dhaka (AGENTS.md §3.11). */
function dhaka(at: string): string {
  return new Date(at).toLocaleString("en-GB", { timeZone: "Asia/Dhaka", day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

function sameLimits(a: Record<string, number>, b: Partial<Record<string, number>>): boolean {
  const keys = new Set([...Object.keys(a ?? {}), ...Object.keys(b)]);
  for (const k of keys) if ((a?.[k] ?? 0) !== (b[k] ?? 0)) return false;
  return true;
}

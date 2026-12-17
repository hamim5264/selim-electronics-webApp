import { type CanActivate, type ExecutionContext, Inject, Injectable, SetMetadata, UseGuards, applyDecorators } from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { UNLIMITED, type FeatureKey, type LimitKey } from "@devengine/core/entitlements/catalogue";
import { can } from "@devengine/core/entitlements/resolver";
import type { RoleView } from "@devengine/contracts/staff";
import type { Request } from "express";
import { ClsService } from "nestjs-cls";
import type { RequestContext } from "../../common/context/request-context.js";
import { AppError } from "../../common/errors/app-error.js";
import { audit } from "../../db/audit.js";
import { AuthDb } from "../../db/auth-db.js";
import { TenantDb } from "../../db/tenant-db.js";
import { EntitlementsService, type TenantState } from "./entitlements.service.js";
import { roleOf } from "./roles.js";
import { brandShort } from "../../common/brand.js";

export type Member = { id: string; userId: string; /** for "done by" on documents */ name: string; roleId: string; isOwner: boolean; branchIds: string[] | null };
/** Set when DevEngine support is the caller (support token + an active session the owner allowed). */
export type SupportCaller = { sessionId: string; staffName: string; emergency: boolean; endsAt: Date };
export type TenantRequest = Request & { tenantState?: TenantState; member?: Member; permissions?: string[]; support?: SupportCaller };

export type Requirement = {
  /** the plan must include it (and it must not be paused) */
  feature?: FeatureKey;
  /** role permission key, e.g. "products.edit" */
  permission?: string;
  /** a change: refused while the shop is read-only (restricted) */
  write?: boolean;
  /** moves money (sales, refunds, payments, payroll): support may do it only in an emergency session */
  money?: boolean;
  /** creates one more of a counted thing: refused at the plan limit (limit_reached) */
  limit?: LimitKey;
  /** works in a suspended shop too: its owner must be able to pay */
  whileLocked?: boolean;
};
const REQUIRES = "devengine:requires";

/** Permissions of a member: owners have every permission. `custom`: the roles the shop made itself. */
export const permissionsOf = (m: Pick<Member, "isOwner" | "roleId">, custom: RoleView[]): string[] | "all" => (m.isOwner ? "all" : (roleOf(custom, m.roleId)?.permissions ?? []));
/** "Last active" in the staff list is written at most this often. */
const SEEN_MS = 15 * 60_000;

/**
 * Tenant step of the pipeline (design §7.2): /t/:slug → the shop, the caller's membership,
 * its branch scope, and the shop's effective entitlements. Not a member → 404 (no hint the
 * shop exists). Then the @Requires checks, in order: entitlement (feature_paused /
 * feature_locked) → lifecycle (tenant_locked / tenant_read_only) → permission (forbidden).
 */
@Injectable()
export class TenantGuard implements CanActivate {
  constructor(
    @Inject(Reflector) private readonly reflector: Reflector,
    @Inject(AuthDb) private readonly authDb: AuthDb,
    @Inject(EntitlementsService) private readonly entitlements: EntitlementsService,
    @Inject(ClsService) private readonly cls: ClsService<RequestContext>,
    @Inject(TenantDb) private readonly tenantDb: TenantDb,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const req = ctx.switchToHttp().getRequest<TenantRequest>();
    const slug = String(req.params.slug ?? "").toLowerCase();
    const userId = this.cls.get("userId");
    if (!userId) throw new AppError("unauthenticated", "Please sign in.");
    const supportId = this.cls.get("supportSessionId");
    if (supportId) return this.asSupport(ctx, req, slug, supportId);

    const found = await this.authDb.run(async (tx) => {
      const tenant = await tx.tenant.findUnique({ where: { slug }, select: { id: true } });
      if (!tenant) return null;
      const m = await tx.tenantMember.findUnique({ where: { tenantId_userId: { tenantId: tenant.id, userId } }, include: { user: { select: { name: true } } } });
      return m && m.status === "active" ? { tenantId: tenant.id, member: m } : null;
    });
    if (!found) throw new AppError("not_found", "Shop not found.");

    const member: Member = {
      id: found.member.id,
      userId,
      name: found.member.user.name,
      roleId: found.member.roleId,
      isOwner: found.member.isOwner,
      branchIds: found.member.branchIds.length ? found.member.branchIds : null,
    };
    this.cls.set("tenantId", found.tenantId);
    this.cls.set("memberId", member.id);
    this.cls.set("memberName", member.name);
    this.cls.set("branchIds", member.branchIds);

    const state = await this.entitlements.load(found.tenantId);
    const perms = permissionsOf(member, state.roles);
    const seen = found.member.lastSeenAt;
    if (!seen || Date.now() - seen.getTime() > SEEN_MS) await this.tenantDb.runSide(found.tenantId, (tx) => tx.tenantMember.update({ where: { id: member.id }, data: { lastSeenAt: new Date() } }));
    req.tenantState = state;
    req.member = member;
    req.permissions = perms === "all" ? ["*"] : perms;

    const need = this.reflector.getAllAndOverride<Requirement | undefined>(REQUIRES, [ctx.getHandler(), ctx.getClass()]);
    if (need) check(need, state, perms);
    return true;
  }

  /**
   * Support inside a shop (design §6.4): only with a session the owner approved (or an
   * emergency one), only until it ends, never money unless it's an emergency, and every
   * request is written to the shop's audit log.
   */
  private async asSupport(ctx: ExecutionContext, req: TenantRequest, slug: string, sessionId: string): Promise<boolean> {
    const found = await this.authDb.run(async (tx) => {
      const tenant = await tx.tenant.findUnique({ where: { slug }, select: { id: true } });
      if (!tenant) return null;
      const s = await tx.supportSession.findFirst({ where: { id: sessionId, tenantId: tenant.id } });
      return s ? { tenantId: tenant.id, s } : null;
    });
    if (!found) throw new AppError("not_found", "Shop not found.");
    const s = found.s;
    if (s.status !== "active" || !s.endsAt || s.endsAt.getTime() <= Date.now()) {
      throw new AppError("unauthenticated", "This support session has ended.", { reason: "support_ended" });
    }
    const member: Member = { id: s.id, userId: s.staffId, name: `${s.staffName} (${brandShort()})`, roleId: "role_owner", isOwner: false, branchIds: null };
    this.cls.set("tenantId", found.tenantId);
    this.cls.set("memberName", member.name);
    this.cls.set("branchIds", null);

    const state = await this.entitlements.load(found.tenantId);
    req.tenantState = state;
    req.member = member;
    req.permissions = ["*"];
    req.support = { sessionId: s.id, staffName: s.staffName, emergency: s.emergency, endsAt: s.endsAt };

    const need = this.reflector.getAllAndOverride<Requirement | undefined>(REQUIRES, [ctx.getHandler(), ctx.getClass()]);
    if (need) {
      supportMayDo(need, s.emergency);
      check(need, state, "all");
    }
    await this.tenantDb.runAs(found.tenantId, (tx) =>
      audit(tx, {
        tenantId: found.tenantId, actorKind: "support", actorId: s.staffId, action: "support.request",
        target: s.id, details: { method: req.method, path: req.route?.path ?? req.path, emergency: s.emergency },
        requestId: this.cls.get("requestId"),
      }),
    );
    return true;
  }
}

export function check(need: Requirement, state: TenantState, perms: string[] | "all"): void {
  const eff = state.effective;
  if (need.feature) {
    if (eff.paused.has(need.feature)) {
      const reason = state.catalog.features.find((f) => f.key === need.feature)?.pausedReason;
      throw new AppError("feature_paused", "This feature is temporarily unavailable.", { feature: need.feature, reason });
    }
    if (!eff.features.has(need.feature)) throw new AppError("feature_locked", "Your plan doesn't include this feature.", { feature: need.feature });
  }
  if (eff.mode === "locked" && !need.whileLocked) throw new AppError("tenant_locked", "This shop is suspended.", { status: eff.status });
  if (need.write && eff.mode === "read_only") throw new AppError("tenant_read_only", "This shop is read-only until the bill is paid.", { status: eff.status });
  if (need.feature && !can(eff, need.feature, { write: need.write })) throw new AppError("feature_locked", "Your plan doesn't include this feature.", { feature: need.feature });
  if (need.permission && perms !== "all" && !perms.includes(need.permission)) {
    throw new AppError("forbidden", "Your role doesn't allow this.", { permission: need.permission });
  }
  if (need.limit) {
    const limit = eff.limits[need.limit] ?? 0;
    const used = state.usage[need.limit] ?? 0;
    if (limit !== UNLIMITED && used + 1 > limit) {
      throw new AppError("limit_reached", "Your plan's limit is reached. Upgrade or add an add-on for more.", { limit: need.limit, used, max: limit });
    }
  }
}

/** Support in a normal session reads and fixes settings, but never moves money. */
export function supportMayDo(need: Requirement, emergency: boolean): void {
  if (need.money && !emergency) throw new AppError("forbidden", "Support can't move money in a normal session.", { reason: "support_no_money" });
}

/** Marks a shop route (/t/:slug/...) and what it needs. */
export const TenantRoute = (need?: Requirement) => applyDecorators(SetMetadata(REQUIRES, need), UseGuards(TenantGuard));

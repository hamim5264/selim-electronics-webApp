import { UNLIMITED, type FeatureKey, type LimitKey } from "@devengine/core/entitlements/catalogue";
import { AppError } from "../../common/errors/app-error.js";
import type { JsonInput, Tx } from "../../db/tenant-db.js";
import { audit } from "../../db/audit.js";
import type { TenantState } from "./entitlements.service.js";
import { roleOf } from "./roles.js";
import type { TenantRequest } from "./tenant.guard.js";
import { brandShort } from "../../common/brand.js";

/** The person behind a shop request, in the form services need. */
export type Who = {
  tenantId: string;
  userId: string;
  /** the membership; empty for support and for jobs */
  memberId: string;
  roleId: string;
  isOwner: boolean;
  /** shown as "done by" on documents and movements */
  name: string;
  kind: "member" | "support" | "system";
  /** null = every branch */
  branchIds: string[] | null;
  /** may see what products cost the shop */
  seesCost: boolean;
  /** the biggest discount this role gives on its own, in % of the sale */
  discountLimitPct: number;
  has: (feature: FeatureKey) => boolean;
  can: (permission: string) => boolean;
  /** the plan's maximum, or undefined when unlimited */
  max: (limit: LimitKey) => number | undefined;
  /** the plan lets the shop go over its limits and bills what is over */
  overage: boolean;
  requestId?: string;
};

const COST = ["reports.profit.view", "purchases.view", "products.edit"];

const planOf = (state: TenantState): Pick<Who, "has" | "max" | "overage"> => ({
  has: (f) => state.effective.features.has(f),
  overage: !!state.catalog.versions.find((v) => v.id === state.tenant.planVersionId)?.overageAllowed,
  max: (l) => {
    const v = state.effective.limits[l] ?? 0;
    return v === UNLIMITED ? undefined : v;
  },
});

export function whoIs(req: TenantRequest): Who {
  const m = req.member!;
  const state = req.tenantState!;
  const perms = req.permissions ?? [];
  const can = (p: string) => perms.includes("*") || perms.includes(p);
  return {
    tenantId: state.tenant.id, userId: m.userId, memberId: req.support ? "" : m.id, roleId: m.roleId, isOwner: m.isOwner, name: m.name, kind: req.support ? "support" : "member", branchIds: m.branchIds,
    seesCost: COST.some(can), can, discountLimitPct: m.isOwner || req.support ? 100 : (roleOf(state.roles, m.roleId)?.discountLimitPct ?? 0),
    ...planOf(state),
    requestId: (req as { id?: string }).id,
  };
}

/** The same for a job that finishes what a person started (the route already checked their role). */
export const jobWho = (state: TenantState, by: { userId: string; name: string }): Who => ({
  tenantId: state.tenant.id, userId: by.userId, memberId: "", roleId: "", isOwner: false, name: by.name, kind: "member", branchIds: null, seesCost: true, can: () => true, discountLimitPct: 100, ...planOf(state),
});

/** DevEngine itself, for jobs nobody started. `userId` is empty: such a change has no person behind it. */
export const systemWho = (state: TenantState): Who => ({ ...jobWho(state, { userId: NOBODY, name: brandShort() }), kind: "system" });
/** Somebody on the shop's website: no person of the shop, and no right of one. */
export const storeWho = (state: TenantState): Who => ({ ...systemWho(state), name: "Online store", seesCost: false, can: () => false, discountLimitPct: 0 });
const NOBODY = "00000000-0000-0000-0000-000000000000";

/** Records a change in the shop's audit log, in the same transaction as the change. */
export const auditAs = (tx: Tx, who: Who, action: string, target: string, details?: JsonInput): Promise<void> =>
  audit(tx, { tenantId: who.tenantId, actorKind: who.kind, actorId: who.userId, action, target, details, requestId: who.requestId });

/** The branch exists, is open, and is one this person works at. */
export async function assertBranches(tx: Tx, who: Who, ids: string[], opts: { anyScope?: boolean } = {}): Promise<void> {
  const want = [...new Set(ids)];
  if (!opts.anyScope && who.branchIds && want.some((b) => !who.branchIds!.includes(b))) {
    throw new AppError("forbidden", "You don't work at this branch.", { reason: "branch_scope" });
  }
  const found = await tx.branch.count({ where: { id: { in: want }, archivedAt: null } });
  if (found !== want.length) throw new AppError("not_found", "Branch not found.");
}

/** `where` for rows with a branch_id the person may see. */
export const inScope = (who: Who): { branchId?: { in: string[] } } => (who.branchIds ? { branchId: { in: who.branchIds } } : {});

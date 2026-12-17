import type { ClsStore } from "nestjs-cls";

/**
 * What every request (and every job) carries through the code, via AsyncLocalStorage.
 * Guards fill it in (H1); TenantDb and the logger read it.
 */
export interface RequestContext extends ClsStore {
  requestId: string;
  userId?: string;
  tenantId?: string;
  memberId?: string;
  /** shown as "done by" on documents and stock movements */
  memberName?: string;
  /** null = all branches of the tenant. */
  branchIds?: string[] | null;
  isPlatform?: boolean;
  /** set when DevEngine support calls a shop route with a support token */
  supportSessionId?: string;
  /** the Idempotency-Key being processed (common/idempotency) */
  idem?: import("../../db/idempotency.js").IdemClaim;
  /** platform role (owner, finance, support, reviewer, viewer) when isPlatform */
  platformRole?: string;
}

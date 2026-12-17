import { Inject, Injectable } from "@nestjs/common";
import type { Approvable, ApprovalInput, ApprovalView } from "@devengine/contracts/sales";
import { verifySecret } from "../../common/crypto/passwords.js";
import { AppError } from "../../common/errors/app-error.js";
import { newId } from "../../common/ids.js";
import { RateLimiter } from "../../common/rate-limit.js";
import { TenantDb, type Tx } from "../../db/tenant-db.js";
import { People } from "../tenancy/people.js";
import { customRoles } from "../tenancy/roles.js";
import { permissionsOf } from "../tenancy/tenant.guard.js";
import { auditAs, type Who } from "../tenancy/who.js";

const TTL_MS = 10 * 60_000;

/**
 * "Ask a manager": somebody whose role allows it types their PIN at the colleague's till. The answer is an approval
 * that works once, for that colleague, for one permission, within 10 minutes. The PIN itself never goes with the sale.
 */
@Injectable()
export class ApprovalsService {
  constructor(@Inject(TenantDb) private readonly db: TenantDb, @Inject(RateLimiter) private readonly limiter: RateLimiter, @Inject(People) private readonly people: People) {}

  async approve(who: Who, i: ApprovalInput): Promise<ApprovalView> {
    // The PIN isn't tied to a name here, so guesses count against the person asking: 5 wrong, then wait.
    const key = `approve:${who.tenantId}:${who.userId}`;
    await this.limiter.check(key, 5, "Too many wrong PINs. Wait 15 minutes, or ask the manager to sign in.");
    await this.limiter.hit(`approve-shop:${who.tenantId}`, 60, 10 * 60, "Too many PIN attempts in this shop. Please wait.");
    const [members, roles] = await this.db.run(async (tx) => [
      await tx.tenantMember.findMany({ where: { status: "active", pinHash: { not: null } }, select: { id: true, userId: true, roleId: true, isOwner: true, branchIds: true, pinHash: true, pinLockedUntil: true } }),
      await customRoles(tx),
    ] as const);
    const able = members.filter((m) => {
      const perms = permissionsOf(m, roles);
      return (perms === "all" || perms.includes(i.permission)) && !(m.pinLockedUntil && m.pinLockedUntil > new Date());
    });
    let approver: (typeof able)[number] | undefined;
    for (const m of able) if (!approver && (await verifySecret(i.pin, m.pinHash!))) approver = m;
    if (!approver) {
      await this.limiter.fail(key, 15 * 60);
      throw new AppError("validation_failed", able.length ? "That PIN can't approve this." : "Nobody who can approve this has set a PIN yet.", [{ path: "pin", message: "wrong" }]);
    }
    await this.limiter.clear(key);
    const ok = approver;
    const name = (await this.people.names([ok.userId])).get(ok.userId) ?? "Manager";
    return this.db.run(async (tx) => {
      const row = await tx.approval.create({
        data: { id: newId(), tenantId: who.tenantId, permission: i.permission, reason: i.reason, approverId: ok.userId, approverName: name, requestedById: who.userId, expiresAt: new Date(Date.now() + TTL_MS) },
      });
      await auditAs(tx, who, "approval.give", `approval:${row.id}`, { permission: i.permission, approver: ok.userId });
      return { id: row.id, permission: i.permission, approver: row.approverName, expiresAt: row.expiresAt.toISOString() };
    });
  }
}

/** The approvals sent with a sale, return or void. Each is used up by the first thing that needs it. */
export class Approvals {
  readonly names = new Set<string>();
  constructor(private readonly tx: Tx, private readonly who: Who, private readonly ids: string[]) {}

  /** True when the person may do it: their own role, or an approval somebody gave them. */
  async allows(permission: Approvable, usedFor: string): Promise<boolean> {
    if (this.who.can(permission)) return true;
    if (!this.ids.length) return false;
    // The update is the lock: two requests can't both use the same approval.
    const rows = await this.tx.$queryRaw<{ approver_name: string }[]>`
      update approvals set used_at = now(), used_for = ${usedFor}
       where id = (select id from approvals where id = any(${this.ids}::uuid[]) and permission = ${permission} and requested_by_id = ${this.who.userId}::uuid
                      and used_at is null and expires_at > now() order by id limit 1 for update skip locked)
      returning approver_name`;
    if (!rows.length) return false;
    this.names.add(rows[0].approver_name);
    return true;
  }

  async need(permission: Approvable, usedFor: string, message: string): Promise<void> {
    if (!(await this.allows(permission, usedFor))) throw new AppError("approval_required", message, { permission });
  }

  get approvedBy(): string | null {
    return [...this.names].join(", ") || null;
  }
}

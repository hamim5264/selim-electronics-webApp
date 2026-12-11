import type { Prisma } from "../generated/prisma/client.js";
import { newId } from "../common/ids.js";
import type { Tx } from "./tenant-db.js";

export type AuditEntry = {
  tenantId?: string | null;
  actorKind: "platform" | "member" | "user" | "system" | "support";
  actorId?: string | null;
  action: string;
  target?: string | null;
  details?: Prisma.InputJsonValue;
  requestId?: string | null;
};

/**
 * Appends one audit_log row in the caller's transaction, so the change and its record
 * commit together. Works in every scope (tenant, platform, auth); the table is append-only.
 * Never put personal data (phones, emails, names) in `details`.
 * createMany (no RETURNING): the sign-in scope may append audit lines but never read them.
 */
export async function audit(tx: Tx, e: AuditEntry): Promise<void> {
  await tx.auditLog.createMany({
    data: {
      id: newId(),
      tenantId: e.tenantId ?? null,
      actorKind: e.actorKind,
      actorId: e.actorId ?? null,
      action: e.action,
      target: e.target ?? null,
      details: e.details ?? {},
      requestId: e.requestId ?? null,
    },
  });
}

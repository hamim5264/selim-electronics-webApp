import type { Tx } from "../../db/tenant-db.js";

/** One change to a shop's people at a time: seats are counted, and a role can't vanish while somebody gets it. */
export const lockStaff = async (tx: Tx, tenantId: string): Promise<void> => void (await tx.$queryRaw`select pg_advisory_xact_lock(hashtextextended(${`staff:${tenantId}`}, 0))::text`);

/** Everybody who works at the shop or is invited to: an invitation holds its seat until it is taken back. */
export const seatsTaken = async (tx: Tx): Promise<number> =>
  (await tx.tenantMember.count({ where: { status: { not: "deactivated" } } })) + (await tx.invitation.count({ where: { acceptedAt: null, revokedAt: null } }));

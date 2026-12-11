import { newId } from "../../common/ids.js";
import { newOpaqueToken, sha256 } from "../../common/crypto/tokens.js";
import type { Tx } from "../../db/tenant-db.js";

/**
 * Refresh-token sessions for shop users (auth_sessions) and Super Admin (platform_sessions).
 * Each refresh rotates the token; presenting a replaced token again means it was stolen,
 * so the whole family is revoked. A replaced token seen within GRACE_MS is a race between
 * two tabs, not theft: it is refused without revoking (the other tab already has the new cookie).
 */
export type SessionKind = "shop" | "platform";
export type IssuedSession = { token: string; familyId: string; expiresAt: Date };
export type RotateResult =
  | { ok: true; subjectId: string; session: IssuedSession }
  | { ok: false; reason: "unknown" | "expired" | "revoked" | "reused" | "raced" };

export const SHOP_REFRESH_TTL_MS = 30 * 24 * 3600_000;
export const PLATFORM_REFRESH_TTL_MS = 12 * 3600_000;
const GRACE_MS = 10_000;

const ttl = (kind: SessionKind) => (kind === "shop" ? SHOP_REFRESH_TTL_MS : PLATFORM_REFRESH_TTL_MS);

type Meta = { userAgent?: string; ip?: string };
type Row = { id: string; subjectId: string; familyId: string; expiresAt: Date; replacedAt: Date | null; revokedAt: Date | null };

async function insert(tx: Tx, kind: SessionKind, subjectId: string, familyId: string, meta: Meta): Promise<IssuedSession> {
  const token = newOpaqueToken();
  const expiresAt = new Date(Date.now() + ttl(kind));
  const data = { id: newId(), familyId, tokenHash: sha256(token), expiresAt, userAgent: meta.userAgent?.slice(0, 200), ip: meta.ip };
  if (kind === "shop") await tx.authSession.create({ data: { ...data, userId: subjectId } });
  else await tx.platformSession.create({ data: { ...data, platformUserId: subjectId } });
  return { token, familyId, expiresAt };
}

async function find(tx: Tx, kind: SessionKind, token: string): Promise<Row | null> {
  const tokenHash = sha256(token);
  if (kind === "shop") {
    const r = await tx.authSession.findUnique({ where: { tokenHash } });
    return r && { ...r, subjectId: r.userId };
  }
  const r = await tx.platformSession.findUnique({ where: { tokenHash } });
  return r && { ...r, subjectId: r.platformUserId };
}

export async function revokeFamily(tx: Tx, kind: SessionKind, familyId: string): Promise<void> {
  const where = { familyId, revokedAt: null };
  const data = { revokedAt: new Date() };
  if (kind === "shop") await tx.authSession.updateMany({ where, data });
  else await tx.platformSession.updateMany({ where, data });
}

export async function revokeAllFor(tx: Tx, kind: SessionKind, subjectId: string): Promise<void> {
  const data = { revokedAt: new Date() };
  if (kind === "shop") await tx.authSession.updateMany({ where: { userId: subjectId, revokedAt: null }, data });
  else await tx.platformSession.updateMany({ where: { platformUserId: subjectId, revokedAt: null }, data });
}

export const startSession = (tx: Tx, kind: SessionKind, subjectId: string, meta: Meta) => insert(tx, kind, subjectId, newId(), meta);

export async function rotate(tx: Tx, kind: SessionKind, token: string, meta: Meta): Promise<RotateResult> {
  const row = await find(tx, kind, token);
  if (!row) return { ok: false, reason: "unknown" };
  if (row.revokedAt) return { ok: false, reason: "revoked" };
  if (row.replacedAt) {
    if (Date.now() - row.replacedAt.getTime() < GRACE_MS) return { ok: false, reason: "raced" };
    await revokeFamily(tx, kind, row.familyId);
    return { ok: false, reason: "reused" };
  }
  if (row.expiresAt.getTime() <= Date.now()) return { ok: false, reason: "expired" };

  // Claim the row: only one concurrent refresh can flip replaced_at from null.
  const where = { id: row.id, replacedAt: null, revokedAt: null };
  const data = { replacedAt: new Date() };
  const { count } =
    kind === "shop" ? await tx.authSession.updateMany({ where, data }) : await tx.platformSession.updateMany({ where, data });
  if (count !== 1) return { ok: false, reason: "raced" };
  return { ok: true, subjectId: row.subjectId, session: await insert(tx, kind, row.subjectId, row.familyId, meta) };
}

export async function familyOf(tx: Tx, kind: SessionKind, token: string): Promise<string | null> {
  return (await find(tx, kind, token))?.familyId ?? null;
}

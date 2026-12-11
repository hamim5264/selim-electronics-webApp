import { AppError } from "../common/errors/app-error.js";
import { newId } from "../common/ids.js";
import { Prisma } from "../generated/prisma/client.js";
import type { Tx } from "./tenant-db.js";

/** How long a key is remembered (design §7.4). The worker deletes older rows. */
export const IDEMPOTENCY_TTL_MS = 7 * 24 * 3600_000;

/** A request being made idempotent; TenantDb claims it in the first business transaction. */
export type IdemClaim = { key: string; hash: string; method: string; path: string; claimedId?: string };

export type StoredKey = { id: string; requestHash: string; responseStatus: number | null; responseBody: unknown; createdAt: Date };

export async function findKey(tx: Tx, key: string): Promise<StoredKey | null> {
  return tx.idempotencyKey.findFirst({
    where: { key },
    select: { id: true, requestHash: true, responseStatus: true, responseBody: true, createdAt: true },
  });
}

/**
 * Inserts the key inside the business transaction, so the key and the change commit together.
 * A parallel request with the same key waits on the unique index, then fails here: its whole
 * transaction rolls back and the interceptor answers from the stored response instead.
 */
export async function claimKey(tx: Tx, tenantId: string, userId: string | null, c: IdemClaim): Promise<void> {
  const id = newId();
  try {
    await tx.idempotencyKey.create({
      data: {
        id, tenantId, key: c.key, userId, method: c.method, path: c.path, requestHash: c.hash,
        expiresAt: new Date(Date.now() + IDEMPOTENCY_TTL_MS),
      },
    });
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") {
      throw new AppError("idempotency_in_progress", "This request is already being processed.", { race: true });
    }
    throw e;
  }
  c.claimedId = id;
}

export async function saveResponse(tx: Tx, id: string, status: number, body: unknown): Promise<void> {
  await tx.idempotencyKey.update({
    where: { id },
    data: { responseStatus: status, responseBody: (body ?? null) as Prisma.InputJsonValue },
  });
}

/** Deletes expired keys of one shop; the worker calls it per shop. */
export async function purgeExpiredKeys(tx: Tx): Promise<number> {
  const { count } = await tx.idempotencyKey.deleteMany({ where: { expiresAt: { lt: new Date() } } });
  return count;
}

import type { LimitKey } from "@devengine/core/entitlements/catalogue";
import type { Tx } from "./tenant-db.js";

/**
 * Usage counters behind plan limits (tenant_usage). Changed in the same transaction as the
 * thing they count, so the counter and the rows can't drift apart.
 */
export async function bumpUsage(tx: Tx, tenantId: string, key: LimitKey, delta: number): Promise<number> {
  const row = await tx.tenantUsage.upsert({
    where: { tenantId_key: { tenantId, key } },
    create: { tenantId, key, used: BigInt(Math.max(delta, 0)) },
    update: { used: { increment: BigInt(delta) } },
    select: { used: true },
  });
  return Number(row.used);
}

export async function setUsage(tx: Tx, tenantId: string, key: LimitKey, used: number): Promise<void> {
  await tx.tenantUsage.upsert({ where: { tenantId_key: { tenantId, key } }, create: { tenantId, key, used: BigInt(used) }, update: { used: BigInt(used) } });
}

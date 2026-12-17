import type { WebhookEvent } from "@devengine/core/openData";
import { newId } from "../../common/ids.js";
import { afterCommit, type JsonInput, type Tx } from "../../db/tenant-db.js";

export type Happened = { id: string; meta?: JsonInput };
let wake: ((tenantId: string) => void) | null = null;
/** The sender registers itself: whoever tells an event doesn't have to know it. */
export const onHappened = (f: (tenantId: string) => void): void => { wake = f; };

/** The shop's own addresses that want to hear of this. */
export const listeners = async (tx: Tx, event: WebhookEvent): Promise<string[]> => (await tx.webhookEndpoint.findMany({ where: { active: true, events: { has: event } }, select: { id: true } })).map((e) => e.id);

/**
 * Something happened that a shop's other software may want to know. Written in the same transaction as the thing
 * itself: rolled back together, and never lost after a commit. Costs one small read in shops without webhooks.
 */
export async function happened(tx: Tx, tenantId: string, event: WebhookEvent, what: Happened[]): Promise<void> {
  if (!what.length) return;
  const to = await listeners(tx, event);
  if (!to.length) return;
  await tx.webhookDelivery.createMany({ data: to.flatMap((endpointId) => what.map((w) => ({ id: newId(), tenantId, endpointId, event, entityId: w.id, meta: w.meta ?? {} }))) });
  afterCommit(tx, () => wake?.(tenantId));
}

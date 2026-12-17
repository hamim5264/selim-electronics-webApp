import type { SmsUsage } from "@devengine/contracts/khata";
import { monthStart } from "@devengine/core/time";
import { newId } from "../../common/ids.js";
import type { Tx } from "../../db/tenant-db.js";
import { setUsage } from "../../db/usage.js";
import { brandShort } from "../../common/brand.js";

/**
 * What an SMS costs a shop: first the plan's parts of this month, then the parts it bought (sms_credit_ledger). One
 * message can take from both. Nothing is taken when both together aren't enough, and everything goes back when the
 * provider refuses it. Callers hold `lockSms`, so two messages can't both take the last part.
 */
export const lockSms = async (tx: Tx, tenantId: string): Promise<void> => void (await tx.$queryRaw`select pg_advisory_xact_lock(hashtextextended(${`sms:${tenantId}`}, 0))::text`);

/** Parts of the plan's month: sent, on their way, or waiting for the quiet hours to end. Bought parts don't count. */
export async function smsUsed(tx: Tx, now = new Date()): Promise<number> {
  const r = await tx.message.aggregate({ where: { channel: "sms", status: { in: ["queued", "sent", "delivered", "held_dnd"] }, at: { gte: monthStart(now) } }, _sum: { segments: true, credits: true } });
  return (r._sum.segments ?? 0) - (r._sum.credits ?? 0);
}
export const smsCredits = async (tx: Tx): Promise<number> => (await tx.smsCreditEntry.aggregate({ _sum: { delta: true } }))._sum.delta ?? 0;
export const smsUsage = async (tx: Tx, limit: number | undefined): Promise<SmsUsage> => ({ used: await smsUsed(tx), limit: limit ?? null, credits: await smsCredits(tx) });

/** How many bought parts this message needs, or null when there isn't enough. */
export async function priceSms(tx: Tx, segments: number, limit: number | undefined, now = new Date()): Promise<{ used: number; credits: number } | null> {
  const used = await smsUsed(tx, now);
  const credits = limit === undefined ? 0 : Math.max(0, segments - Math.max(0, limit - used));
  return credits && credits > (await smsCredits(tx)) ? null : { used, credits };
}

/** After the message was written down with `credits`. */
export async function takeSms(tx: Tx, by: { tenantId: string; byName: string }, m: { id: string; segments: number; credits: number }, used: number): Promise<void> {
  if (m.credits) await tx.smsCreditEntry.create({ data: { id: newId(), tenantId: by.tenantId, reason: "send", delta: -m.credits, messageId: m.id, byName: by.byName } });
  await setUsage(tx, by.tenantId, "limit.sms_month", used + m.segments - m.credits);
}

/** The provider didn't take it: the shop pays nothing. Safe to repeat. */
export async function refundSms(tx: Tx, tenantId: string, id: string): Promise<void> {
  await lockSms(tx, tenantId);
  const { count } = await tx.message.updateMany({ where: { id, status: { not: "failed" } }, data: { status: "failed", sentAt: null } });
  if (!count) return;
  const m = await tx.message.findFirstOrThrow({ where: { id }, select: { credits: true } });
  if (m.credits) await tx.smsCreditEntry.create({ data: { id: newId(), tenantId, reason: "refund", delta: m.credits, messageId: id, byName: brandShort() } });
  await setUsage(tx, tenantId, "limit.sms_month", await smsUsed(tx));
}

import type { Tx } from "../../db/tenant-db.js";
import { postKhata, type By } from "../money/ledgers.js";

type Plan = NonNullable<Awaited<ReturnType<Tx["kistiPlan"]["findFirst"]>>>;

/** Takes the charge for paying later off the customer's khata, once. False when there is none, or it is off already. */
export async function takeChargeOff(tx: Tx, by: By, plan: Plan, reason: string, at: Date): Promise<boolean> {
  if (!plan.chargeEntryId || (await tx.khataEntry.count({ where: { reverses: plan.chargeEntryId } }))) return false;
  await postKhata(tx, by, { customerId: plan.customerId, kind: "got", amount: Number(plan.charge), refType: "manual", refId: plan.id, branchId: plan.branchId, note: `Kisti charge of ${plan.number} taken off`, reverses: plan.chargeEntryId, reason, at });
  return true;
}

/**
 * The goods of a plan's sale came back, all of them. Nobody pays for waiting for goods they gave back, so the charge goes
 * too. After a void the plan is over; after a return it ends by itself once nothing is left to pay. Call it with the
 * customer's balance locked, after the khata got its entry.
 */
export async function goodsBack(tx: Tx, by: By, saleId: string, how: "void" | "return", at: Date): Promise<void> {
  const plan = await tx.kistiPlan.findFirst({ where: { saleId, status: how === "void" ? { not: "cancelled" } : "running" } });
  if (!plan) return;
  const reason = how === "void" ? "The sale was voided" : "All goods were returned";
  await takeChargeOff(tx, by, plan, reason, at);
  if (how === "void") await tx.kistiPlan.update({ where: { id: plan.id }, data: { status: "cancelled", nextDue: null, closedAt: at, closeReason: reason } });
}

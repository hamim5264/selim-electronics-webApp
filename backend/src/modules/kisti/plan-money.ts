import { kistiState } from "@devengine/core/kisti";
import type { Tx } from "../../db/tenant-db.js";
import type { By, KhataPosting } from "../money/ledgers.js";

/**
 * A kisti plan is a schedule over money owed in the khata, so it has to follow the khata. postKhata calls this for every
 * entry, in the same transaction and with the customer's balance locked:
 * - money for a plan, or goods returned on its sale, count for that plan;
 * - money that isn't for a plan stays "other" money as long as the customer owes enough outside the plans. When what
 *   they owe in all is less than what the plans still ask for, the oldest plan gets the difference;
 * - undoing an entry undoes what it did to a plan.
 * So what the running plans ask for is never more than what the customer owes.
 */
type Plan = { id: string; sale_id: string; charge_entry_id: string | null; total: bigint; paid: bigint; returned: bigint; status: string };
const COLUMNS = { id: true, saleId: true, chargeEntryId: true, principal: true, charge: true, paid: true, returned: true, status: true } as const;
export const isoDay = (d: Date) => d.toISOString().slice(0, 10);

export async function followKhata(tx: Tx, by: By, e: KhataPosting, entryId: string, due: number): Promise<void> {
  if (e.kind === "gave") {
    if (!e.reverses) return;
    for (const l of await tx.kistiPayment.findMany({ where: { entryId: e.reverses, amount: { gt: 0 } }, orderBy: { planId: "asc" } })) await count(tx, by, l.planId, entryId, l.kind, -Number(l.amount), e.at);
    return;
  }
  const plans = await tx.$queryRaw<Plan[]>`
    select id, sale_id, charge_entry_id, principal + charge as total, paid, returned, status from kisti_plans
     where customer_id = ${e.customerId}::uuid and status = 'running' order by created_at, id for update`;
  if (!plans.length) return;
  const left = new Map(plans.map((p) => [p.id, Number(p.total - p.paid - p.returned)]));
  const give = async (id: string, kind: "paid" | "returned", amount: number) => {
    const n = Math.min(amount, left.get(id)!);
    if (n <= 0) return 0;
    left.set(id, left.get(id)! - n);
    await count(tx, by, id, entryId, kind, n, e.at);
    return n;
  };
  const goods = e.refType === "return" || e.refType === "void";
  const own = plans.find((p) => p.id === e.planId || (goods && !!e.saleId && p.sale_id === e.saleId) || (!!e.reverses && p.charge_entry_id === e.reverses));
  if (own) await give(own.id, own.id === e.planId ? "paid" : "returned", e.amount);
  let over = [...left.values()].reduce((s, n) => s + n, 0) - Math.max(0, due);
  for (const p of plans) if (over > 0) over -= await give(p.id, "paid", over);
}

/** Writes one line of a plan and brings the plan up to date. */
async function count(tx: Tx, by: By, planId: string, entryId: string, kind: string, amount: number, at: Date): Promise<void> {
  // The same entry can touch a plan twice only with two kinds; the same kind is added up first by the caller.
  await tx.$executeRaw`
    insert into kisti_payments (id, tenant_id, plan_id, entry_id, kind, amount, at) values (uuidv7(), ${by.tenantId}::uuid, ${planId}::uuid, ${entryId}::uuid, ${kind}, ${amount}, ${at})`;
  const p = await tx.kistiPlan.update({ where: { id: planId }, data: kind === "paid" ? { paid: { increment: BigInt(amount) } } : { returned: { increment: BigInt(amount) } }, select: { ...COLUMNS, dues: { orderBy: { pos: "asc" } } } });
  const { left, nextDue } = kistiState(p.dues.map((d) => ({ dueOn: isoDay(d.dueOn), amount: Number(d.amount) })), Number(p.paid), Number(p.returned), isoDay(at));
  const status = p.status === "cancelled" ? p.status : left > 0 ? "running" : "finished";
  await tx.kistiPlan.update({ where: { id: planId }, data: { nextDue: nextDue && status === "running" ? new Date(nextDue) : null, status, ...(status === p.status ? {} : { closedAt: status === "finished" ? at : null }) } });
}

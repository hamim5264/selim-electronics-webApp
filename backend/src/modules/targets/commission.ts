import { commissionOf, ruleFor, type Sold, type TargetRule } from "@devengine/core/targets";
import { sql } from "../../db/sql.js";
import type { Tx } from "../../db/tenant-db.js";
import { BACK, SOLD, rows, type Scope } from "../reports/scope.js";

export type SoldBy = Sold & { /** with VAT, before returns */ invoices: number; returned: number };
export const NOTHING: SoldBy = { sales: 0, profit: 0, invoices: 0, returned: 0 };
const nextMonth = (month: string) => (month.endsWith("-12") ? `${Number(month.slice(0, 4)) + 1}-01` : `${month.slice(0, 5)}${String(Number(month.slice(5)) + 1).padStart(2, "0")}`);

/**
 * What each person sold in a month, at every branch, read from the sales themselves: without VAT, less what came back in
 * that month. A return counts against whoever sold it, not who took it back. Cancelled sales don't count.
 */
export async function soldBy(tx: Tx, month: string, userId?: string): Promise<Map<string, SoldBy>> {
  const s = { tx, from: new Date(`${month}-01T00:00:00+06:00`), to: new Date(`${nextMonth(month)}-01T00:00:00+06:00`), branches: null, picked: false, limit: null } as unknown as Scope;
  const found = await rows<SoldBy & { id: string }>(tx, sql`
    with sold as (${SOLD(s)}), back as (${BACK(s)}),
         x as (select s.cashier_id as id, sold.sale_id, sold.base, sold.cost, 0::bigint as returned from sold join sales s on s.id = sold.sale_id
               union all select s.cashier_id, null, -back.base, -back.cost, back.base from back join returns r on r.id = back.return_id join sales s on s.id = r.sale_id)
    select id, sum(base)::bigint as sales, sum(base - cost)::bigint as profit, count(distinct sale_id)::int as invoices, sum(returned)::bigint as returned from x where ${userId ?? null}::uuid is null or id = ${userId ?? null}::uuid group by id`);
  return new Map(found.map(({ id, ...r }) => [id, r]));
}

export type RuleRow = TargetRule & { memberId: string; month: string };
export const readRules = async (tx: Tx, month: string, memberId?: string): Promise<RuleRow[]> =>
  (await tx.staffTarget.findMany({ where: { month: { lte: month }, ...(memberId ? { memberId } : {}) } })).map((r) => ({ memberId: r.memberId, month: r.month, target: Number(r.target), base: r.base as TargetRule["base"], rate: Number(r.rate), aboveOnly: r.aboveOnly, inPayroll: r.inPayroll }));

/** Commission per member for the payroll: only rules that say so. */
export async function commissionsOf(tx: Tx, month: string, members: { id: string; userId: string }[]): Promise<Map<string, number>> {
  const rules = (await readRules(tx, month)), out = new Map<string, number>();
  const paid = members.flatMap((m) => { const r = ruleFor(rules, m.id, month); return r?.inPayroll && r.rate > 0 ? [{ m, r }] : []; });
  if (!paid.length) return out;
  const sold = await soldBy(tx, month);
  for (const { m, r } of paid) out.set(m.id, commissionOf(r, sold.get(m.userId) ?? NOTHING));
  return out;
}

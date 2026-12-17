import type { Buckets } from "@devengine/core/khata";
import type { Tx } from "../../db/tenant-db.js";

type Row = { id: string; last_at: Date; b0: bigint; b30: bigint; b60: bigint; b90: bigint; days: number | null };
export type Age = { ageing: Buckets; lastAt: string };
const aged = (rows: Row[]): Map<string, Age> => new Map(rows.map((r) => {
  const b = { b0: Number(r.b0), b30: Number(r.b30), b60: Number(r.b60), b90: Number(r.b90) };
  return [r.id, { lastAt: r.last_at.toISOString(), ageing: { ...b, total: b.b0 + b.b30 + b.b60 + b.b90, oldestDays: r.days ?? 0 } }];
}));

/**
 * How old each customer's balance is: payments settle the oldest credit first (the same rule as `ageItems` in
 * packages/core, checked against it in the tests). Worked out in the database, so a long ledger isn't loaded for it.
 */
export async function khataAges(tx: Tx, customerIds: string[]): Promise<Map<string, Age>> {
  if (!customerIds.length) return new Map();
  return aged(await tx.$queryRaw<Row[]>`
    with e as (select customer_id as id, at, id as entry, case when kind = 'gave' then amount else -amount end as d from khata_entries where customer_id = any(${customerIds}::uuid[])),
         paid as (select id, coalesce(sum(-d) filter (where d < 0), 0) as credit, max(at) as last_at from e group by id),
         debt as (select id, d, floor(extract(epoch from now() - at) / 86400)::int as days, sum(d) over (partition by id order by at, entry) as upto from e where d > 0),
         left_over as (select debt.id, days, greatest(0, least(d, upto - credit)) as amount from debt join paid using (id))
    select p.id, p.last_at, coalesce(sum(amount) filter (where days <= 30), 0)::bigint as b0, coalesce(sum(amount) filter (where days > 30 and days <= 60), 0)::bigint as b30,
           coalesce(sum(amount) filter (where days > 60 and days <= 90), 0)::bigint as b60, coalesce(sum(amount) filter (where days > 90), 0)::bigint as b90, max(days) filter (where amount > 0) as days
      from paid p left join left_over l on l.id = p.id group by p.id, p.last_at`);
}

/** The same for what the shop owes its suppliers. */
export async function supplierAges(tx: Tx, supplierIds: string[]): Promise<Map<string, Age>> {
  if (!supplierIds.length) return new Map();
  return aged(await tx.$queryRaw<Row[]>`
    with e as (select supplier_id as id, at, id as entry, case when kind in ('opening', 'bill') then amount else -amount end as d from supplier_entries where supplier_id = any(${supplierIds}::uuid[])),
         paid as (select id, coalesce(sum(-d) filter (where d < 0), 0) as credit, max(at) as last_at from e group by id),
         debt as (select id, d, floor(extract(epoch from now() - at) / 86400)::int as days, sum(d) over (partition by id order by at, entry) as upto from e where d > 0),
         left_over as (select debt.id, days, greatest(0, least(d, upto - credit)) as amount from debt join paid using (id))
    select p.id, p.last_at, coalesce(sum(amount) filter (where days <= 30), 0)::bigint as b0, coalesce(sum(amount) filter (where days > 30 and days <= 60), 0)::bigint as b30,
           coalesce(sum(amount) filter (where days > 60 and days <= 90), 0)::bigint as b60, coalesce(sum(amount) filter (where days > 90), 0)::bigint as b90, max(days) filter (where amount > 0) as days
      from paid p left join left_over l on l.id = p.id group by p.id, p.last_at`);
}

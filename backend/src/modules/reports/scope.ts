import type { Facts } from "@devengine/core/reports/facts";
import type { Period } from "@devengine/core/reports/kit";
import type { Tx } from "../../db/tenant-db.js";
import { sql, type Sql } from "../../db/sql.js";

/** What one report looks at. `branches` null: the whole shop; `picked`: one branch was chosen. `limit` null: an export, so every row. */
export type Scope = Period & { tx: Tx; branches: string[] | null; picked: boolean; limit: number | null };
export type Gather = { [K in keyof Facts]: (s: Scope) => Promise<Facts[K]> };

const simple = (v: unknown): unknown => (typeof v === "bigint" ? Number(v) : v instanceof Date ? v.toISOString() : v);
/** Runs a query and turns bigint into number and dates into ISO text. Sums of quantities are cast to float8 in the query. */
export async function rows<T>(tx: Tx, q: Sql): Promise<T[]> {
  return (await tx.$queryRaw<Record<string, unknown>[]>(q)).map((r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, simple(v)])) as T);
}

/** `column` is in the branches of this report. */
export const here = (s: Scope, column: Sql): Sql => (s.branches ? sql`${column} = any(${s.branches}::uuid[])` : sql`true`);
/** The same for money that belongs to no branch: the demo and the server both show it with every branch. */
export const hereOrNone = (s: Scope, column: Sql): Sql => (s.branches ? sql`(${column} is null or ${column} = any(${s.branches}::uuid[]))` : sql`true`);
export const during = (s: Scope, column: Sql): Sql => sql`${column} >= ${s.from} and ${column} < ${s.to}`;
export const cap = (s: Scope): Sql => (s.limit === null ? sql`` : sql`limit ${s.limit}`);
export const dhaka = (column: Sql): Sql => sql`to_char(${column} at time zone 'Asia/Dhaka', 'YYYY-MM-DD')`;
/** A product's name; a variant as "T-shirt (Red / M)". Needs products `p` and its parent `pp`. */
export const PNAME: Sql = sql`case when pp.id is not null and p.attributes is not null then pp.name_en || ' (' || (select string_agg(x.value, ' / ' order by x.n) from jsonb_each_text(p.attributes) with ordinality x(key, value, n)) || ')' else p.name_en end`;
export const PARENT: Sql = sql`left join products pp on pp.tenant_id = p.tenant_id and pp.id = p.parent_id`;

/** Lines of the sales in the report: cancelled ones left out. */
export const SOLD = (s: Scope): Sql => sql`
  select s.id as sale_id, s.sold_at, s.customer_id, s.invoice_no, l.pos, l.product_id, l.category_id, l.brand_id, l.qty, l.vat_rate, l.total, l.vat_amount as vat, l.sd_amount as sd, l.total - l.vat_amount - l.sd_amount as base, round(l.cost * l.qty)::bigint as cost
    from sales s join sale_lines l on l.tenant_id = s.tenant_id and l.sale_id = s.id where s.status <> 'void' and ${during(s, sql`s.sold_at`)} and ${here(s, sql`s.branch_id`)}`;
/** Lines of the returns in the report, with their share of the tax and cost of the line they were sold on. Cost comes back only with goods put back in stock. */
export const BACK = (s: Scope): Sql => sql`
  select r.id as return_id, r.at, l.product_id, l.category_id, l.brand_id, rl.qty, rl.amount, x.vat, x.sd, rl.amount - x.vat - x.sd as base, case when rl.restock then round(l.cost * rl.qty)::bigint else 0 end as cost
    from returns r join return_lines rl on rl.tenant_id = r.tenant_id and rl.return_id = r.id join sale_lines l on l.tenant_id = r.tenant_id and l.sale_id = r.sale_id and l.pos = rl.sale_line
    cross join lateral (select case when l.total = 0 then 0 else round(l.vat_amount::numeric * rl.amount / l.total)::bigint end as vat, case when l.total = 0 then 0 else round(l.sd_amount::numeric * rl.amount / l.total)::bigint end as sd) x
   where ${during(s, sql`r.at`)} and ${here(s, sql`r.branch_id`)}`;

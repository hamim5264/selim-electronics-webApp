import type { Buckets } from "@devengine/core/khata";
import { DAY } from "@devengine/core/reports/kit";
import { DEAD_DAYS, EXPIRY_DAYS } from "@devengine/core/reports/stock";
import { sql, type Sql } from "../../db/sql.js";
import { findSessions, sessionFigures } from "../cash/sessions.js";
import { khataAges, supplierAges } from "../khata/ageing.js";
import { readSettings } from "../shop-settings/shop-settings.service.js";
import { PARENT, PNAME, cap, during, here, hereOrNone, rows, type Gather, type Scope } from "./scope.js";

/** Products that keep stock, with what is held at the branches of this report. */
const HELD = (s: Scope): Sql => sql`
  select p.id, p.tenant_id, ${PNAME} as name, p.sku, coalesce(p.category_id, pp.category_id) as category_id, p.price, p.cost, p.reorder_level, coalesce(l.qty, 0) as qty, coalesce(l.value, 0)::bigint as value
    from products p ${PARENT} left join lateral (select sum(x.on_hand) as qty, sum(round(x.on_hand * x.avg_cost)) as value from stock_levels x where x.tenant_id = p.tenant_id and x.product_id = p.id and ${here(s, sql`x.branch_id`)}) l on true
   where p.archived_at is null and p.track_stock and p.kind = 'standard'`;
const NO_AGE: Buckets = { b0: 0, b30: 0, b60: 0, b90: 0, total: 0, oldestDays: 0 };

/** Serials in a long list: the export has them all. */
const SERIAL_STATUS: Sql = sql`select s.status, count(*)::int as n from serials s where`;

export const STOCK_FACTS: Pick<Gather, "stock-value" | "low-stock" | "dead-stock" | "expiring" | "serials" | "movements" | "dues-ageing" | "top-customers" | "loyalty-liability" | "payables-ageing" | "purchase-summary" | "register-sessions"> = {
  "stock-value": async (s) => ({
    rows: await rows(s.tx, sql`with h as (${HELD(s)}) select h.name, h.sku, coalesce(c.name_en, 'Uncategorised') as category, h.qty::float8 as qty, h.value, round(h.qty * h.price)::bigint as retail
      from h left join categories c on c.tenant_id = h.tenant_id and c.id = h.category_id where h.qty <> 0 order by h.value desc, h.name`),
  }),
  "low-stock": async (s) => ({ rows: await rows(s.tx, sql`with h as (${HELD(s)}) select name, sku, qty::float8 as qty, reorder_level::float8 as reorder, cost from h where reorder_level is not null and qty <= reorder_level order by qty - reorder_level, name`) }),
  "dead-stock": async (s) => ({
    rows: await rows(s.tx, sql`
      with h as (${HELD(s)}), last as (select l.product_id, max(x.sold_at) as at from sales x join sale_lines l on l.tenant_id = x.tenant_id and l.sale_id = x.id where x.status <> 'void' and ${here(s, sql`x.branch_id`)} group by 1)
      select h.name, h.qty::float8 as qty, h.value, last.at as last from h left join last on last.product_id = h.id where h.qty > 0 and (last.at is null or last.at < ${new Date(s.now.getTime() - DEAD_DAYS * DAY)}) order by h.value desc, h.name`),
  }),
  expiring: async (s) => ({
    rows: await rows(s.tx, sql`
      select * from (select ${PNAME} as name, b.batch_no as batch, br.name_en as branch, to_char(b.expiry_date, 'YYYY-MM-DD') as expiry, floor(extract(epoch from b.expiry_date::timestamp at time zone 'UTC' - ${s.now}::timestamptz) / 86400)::int as days, b.qty::float8 as qty, round(b.qty * coalesce(l.avg_cost, 0))::bigint as value
        from batches b join products p on p.tenant_id = b.tenant_id and p.id = b.product_id ${PARENT} join branches br on br.tenant_id = b.tenant_id and br.id = b.branch_id left join stock_levels l on l.tenant_id = b.tenant_id and l.product_id = b.product_id and l.branch_id = b.branch_id
       where b.qty > 0 and ${here(s, sql`b.branch_id`)}) x where days <= ${EXPIRY_DAYS} order by days, name`),
  }),
  serials: async (s) => {
    const counts = Object.fromEntries((await rows<{ status: string; n: number }>(s.tx, sql`${SERIAL_STATUS} ${here(s, sql`s.branch_id`)} group by 1`)).map((r) => [r.status, r.n]));
    const list = await rows<{ serial: string; name: string; status: string; branch: string; invoiceNo: string; warranty: string | null }>(s.tx, sql`
      select x.serial, ${PNAME} as name, x.status, br.name_en as branch, coalesce(sa.invoice_no, '') as "invoiceNo", x.warranty_until as warranty
        from serials x join products p on p.tenant_id = x.tenant_id and p.id = x.product_id ${PARENT} join branches br on br.tenant_id = x.tenant_id and br.id = x.branch_id left join sales sa on sa.tenant_id = x.tenant_id and sa.id = x.sale_id
       where ${here(s, sql`x.branch_id`)} order by x.id desc ${cap(s)}`);
    return { counts, rows: list, more: Object.values(counts).reduce((a, n) => a + n, 0) - list.length };
  },
  movements: async (s) => {
    const [sum] = await rows<{ count: number; unitsIn: number; unitsOut: number }>(s.tx, sql`select count(*)::int as count, coalesce(sum(m.qty) filter (where m.qty > 0), 0)::float8 as "unitsIn", coalesce(-sum(m.qty) filter (where m.qty < 0), 0)::float8 as "unitsOut" from stock_movements m where ${during(s, sql`m.at`)} and ${here(s, sql`m.branch_id`)}`);
    return {
      ...sum,
      rows: await rows(s.tx, sql`
        with m as (select * from stock_movements m where ${during(s, sql`m.at`)} and ${here(s, sql`m.branch_id`)} order by m.at desc, m.id desc ${cap(s)})
        select m.at, ${PNAME} as name, br.name_en as branch, m.reason, m.qty::float8 as qty, m.unit_cost as cost, m.by_name as by from m join products p on p.tenant_id = m.tenant_id and p.id = m.product_id ${PARENT} join branches br on br.tenant_id = m.tenant_id and br.id = m.branch_id order by m.at desc, m.id desc`),
    };
  },
  "dues-ageing": async (s) => {
    const list = await rows<{ id: string; name: string; phone: string; due: number }>(s.tx, sql`select c.id, c.name_en as name, c.phone, b.due from customer_balances b join customers c on c.tenant_id = b.tenant_id and c.id = b.customer_id where b.due > 0 order by b.due desc, c.name_en`);
    const ages = await khataAges(s.tx, list.map((c) => c.id));
    return { rows: list.map(({ id, ...c }) => ({ ...c, ageing: ages.get(id)?.ageing ?? NO_AGE })) };
  },
  "top-customers": async (s) => ({
    all: (await rows<{ n: number }>(s.tx, sql`select coalesce(sum(s.total), 0)::bigint as n from sales s where s.status <> 'void' and ${during(s, sql`s.sold_at`)} and ${here(s, sql`s.branch_id`)}`))[0].n,
    rows: await rows(s.tx, sql`
      select c.name_en as name, t.n, t.amount, t.last, coalesce(b.due, 0)::bigint as due
        from (select s.tenant_id, s.customer_id, count(*)::int as n, sum(s.total)::bigint as amount, max(s.sold_at) as last from sales s where s.status <> 'void' and s.customer_id is not null and ${during(s, sql`s.sold_at`)} and ${here(s, sql`s.branch_id`)} group by 1, 2 order by 4 desc ${cap(s)}) t
        join customers c on c.tenant_id = t.tenant_id and c.id = t.customer_id left join customer_balances b on b.tenant_id = c.tenant_id and b.customer_id = c.id order by t.amount desc, c.name_en`),
  }),
  "loyalty-liability": async (s) => {
    const [{ id }] = await rows<{ id: string }>(s.tx, sql`select current_setting('app.tenant_id') as id`), settings = await readSettings(s.tx, id);
    const [p] = await rows<{ earned: number; redeemed: number }>(s.tx, sql`select coalesce(sum(points) filter (where kind = 'earn'), 0)::bigint as earned, coalesce(-sum(points) filter (where kind = 'redeem'), 0)::bigint as redeemed from loyalty_txns where at >= ${new Date(s.now.getTime() - 30 * DAY)}`);
    return {
      perPoint: settings.loyalty.value.loyalty.redeemValuePerPoint, ...p,
      holders: await rows(s.tx, sql`select c.name_en as name, b.points from customer_balances b join customers c on c.tenant_id = b.tenant_id and c.id = b.customer_id where b.points > 0 order by b.points desc, c.name_en`),
      cards: await rows(s.tx, sql`select g.code || coalesce(' · ' || c.name_en, '') as label, g.kind, g.balance from gift_cards g left join customers c on c.tenant_id = g.tenant_id and c.id = g.customer_id where g.balance > 0 and g.status = 'active' and (g.expires_at is null or g.expires_at > ${s.now}) order by g.balance desc, g.id`),
    };
  },
  "payables-ageing": async (s) => {
    const list = await rows<{ id: string; name: string; phone: string; due: number }>(s.tx, sql`select c.id, c.name, c.phone, b.payable as due from supplier_balances b join suppliers c on c.tenant_id = b.tenant_id and c.id = b.supplier_id where b.payable > 0 order by b.payable desc, c.name`);
    const ages = await supplierAges(s.tx, list.map((c) => c.id));
    return { rows: list.map(({ id, ...c }) => ({ ...c, ageing: ages.get(id)?.ageing ?? NO_AGE })) };
  },
  "purchase-summary": async (s) => ({
    payable: (await rows<{ n: number }>(s.tx, sql`select coalesce(sum(payable), 0)::bigint as n from supplier_balances`))[0].n,
    rows: await rows(s.tx, sql`
      with g as (select g.supplier_id, count(*)::int as n, sum(g.total)::bigint as bought, sum((select sum(l.qty) from grn_lines l where l.tenant_id = g.tenant_id and l.grn_id = g.id))::float8 as units from grns g where ${during(s, sql`g.at`)} and ${here(s, sql`g.branch_id`)} group by 1),
           e as (select e.supplier_id, sum(e.amount)::bigint as paid from supplier_entries e where e.kind = 'payment' and e.reverses is null and not exists (select 1 from supplier_entries x where x.tenant_id = e.tenant_id and x.reverses = e.id) and ${during(s, sql`e.at`)} and ${hereOrNone(s, sql`e.branch_id`)} group by 1)
      select c.name, coalesce(g.n, 0) as n, coalesce(g.units, 0) as units, coalesce(g.bought, 0) as bought, coalesce(e.paid, 0) as paid, coalesce(b.payable, 0) as payable
        from suppliers c left join g on g.supplier_id = c.id left join e on e.supplier_id = c.id left join supplier_balances b on b.tenant_id = c.tenant_id and b.supplier_id = c.id where g.n is not null or e.paid is not null order by 4 desc, c.name`),
  }),
  "register-sessions": async (s) => {
    const list = await findSessions(s.tx, { openedAt: { gte: s.from, lt: s.to }, ...(s.branches ? { branchId: { in: s.branches } } : {}) }, 5_000);
    const names = new Map((await s.tx.register.findMany({ select: { id: true, name: true } })).map((r) => [r.id, r.name]));
    const out = [];
    for (const r of list) {
      const open = r.status === "open", sum = !open && r.summary ? (r.summary as { salesTotal: number; expected: number }) : await sessionFigures(s.tx, r), n = (v: bigint | null) => (v === null ? null : Number(v));
      out.push({ number: r.number, register: names.get(r.registerId) ?? "", openedAt: r.openedAt.toISOString(), closedAt: r.closedAt?.toISOString() ?? null, sales: sum.salesTotal, expected: n(r.expected) ?? sum.expected, counted: n(r.counted), variance: n(r.variance), note: r.note, open });
    }
    return { rows: out.sort((a, b) => b.openedAt.localeCompare(a.openedAt)) };
  },
};

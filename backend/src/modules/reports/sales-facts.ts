import type { CashDay, DayFact, ItemFact } from "@devengine/core/reports/facts";
import { daysOf } from "@devengine/core/reports/kit";
import { systemRole } from "@devengine/core/team/permissions";
import { sql, type Sql } from "../../db/sql.js";
import { readSettings } from "../shop-settings/shop-settings.service.js";
import { COLLECTED, OWN_ENTRIES, moneyFacts } from "./money-facts.js";
import { BACK, PARENT, PNAME, SOLD, cap, dhaka, during, here, hereOrNone, rows, type Gather, type Scope } from "./scope.js";

const tenantOf = async (s: Scope) => (await rows<{ id: string }>(s.tx, sql`select current_setting('app.tenant_id') as id`))[0].id;
const zero = (day: string): DayFact => ({ day, count: 0, subtotal: 0, discount: 0, vat: 0, total: 0, base: 0, cost: 0, returns: 0, returned: 0, returnBase: 0, returnCost: 0 });

export async function dayFacts(s: Scope): Promise<DayFact[]> {
  const found = await rows<Partial<DayFact> & { day: string }>(s.tx, sql`
    with sold as (${SOLD(s)}), back as (${BACK(s)}),
         a as (select ${dhaka(sql`s.sold_at`)} as day, count(*)::int as count, sum(s.subtotal)::bigint as subtotal, sum(s.discount_total)::bigint as discount, sum(s.vat_total)::bigint as vat, sum(s.total)::bigint as total
                 from sales s where s.status <> 'void' and ${during(s, sql`s.sold_at`)} and ${here(s, sql`s.branch_id`)} group by 1),
         b as (select ${dhaka(sql`sold_at`)} as day, sum(base)::bigint as base, sum(cost)::bigint as cost from sold group by 1),
         c as (select ${dhaka(sql`r.at`)} as day, count(*)::int as returns, sum(r.total)::bigint as returned from returns r where ${during(s, sql`r.at`)} and ${here(s, sql`r.branch_id`)} group by 1),
         d as (select ${dhaka(sql`at`)} as day, sum(base)::bigint as "returnBase", sum(cost)::bigint as "returnCost" from back group by 1)
    select * from a full join b using (day) full join c using (day) full join d using (day)`);
  const by = new Map(found.map((r) => [r.day, r]));
  return daysOf(s).map((day) => { const r = by.get(day); return r ? (Object.fromEntries(Object.entries(zero(day)).map(([k, v]) => [k, r[k as keyof DayFact] ?? v])) as DayFact) : zero(day); });
}

/** Sales less returns per product, category or brand. */
async function items(s: Scope, by: "product" | "category" | "brand"): Promise<{ items: ItemFact[] }> {
  const key: Sql = by === "product" ? sql`product_id` : by === "category" ? sql`category_id` : sql`brand_id`;
  const label: Sql = by === "product" ? sql`(select ${PNAME} from products p ${PARENT} where p.id = t.id)` : by === "category" ? sql`coalesce((select name_en from categories where id = t.id), 'Uncategorised')` : sql`coalesce((select name from brands where id = t.id), 'No brand')`;
  return {
    items: await rows<ItemFact>(s.tx, sql`
      with sold as (${SOLD(s)}), back as (${BACK(s)}),
           t as (select id, sum(qty)::float8 as qty, sum(revenue)::bigint as revenue, sum(base)::bigint as base, sum(cost)::bigint as cost
                   from (select ${key} as id, qty, total as revenue, base, cost from sold union all select ${key}, -qty, -amount, -base, -cost from back) x group by id)
      select ${label} as label, qty, revenue, base, cost from t order by revenue desc, label`),
  };
}

const spent = (s: Scope): Sql => sql`e.voided_at is null and ${during(s, sql`e.at`)} and ${here(s, sql`e.branch_id`)}`;

/** Money in and out per day, from the same list of payments as the accounts. Other income, loans and the owner's own money come from the accounts. */
export async function cashDays(s: Scope): Promise<CashDay[]> {
  const OUT = ["refunds", "expenses", "suppliers", "otherOut"];
  const found = await rows<{ day: string; k: keyof Omit<CashDay, "day">; n: number }>(s.tx, sql`
    select ${dhaka(sql`at`)} as day, flow as k, sum(amount)::bigint as n from (${moneyFacts(s)}) m where flow is not null group by 1, 2
    union all select ${dhaka(sql`e.at`)}, case when e.amount > 0 then 'otherIn' else 'otherOut' end, sum(e.amount)::bigint from ${OWN_ENTRIES(s)} and e.kind in ('income', 'capital', 'drawing', 'loan', 'loan_back') group by 1, 2`);
  const days = new Map(daysOf(s).map((day): [string, CashDay] => [day, { day, salesIn: 0, collected: 0, cards: 0, cod: 0, refunds: 0, expenses: 0, suppliers: 0 }]));
  for (const r of found) { const d = days.get(r.day); if (d) d[r.k] = OUT.includes(r.k) ? -r.n || 0 : r.n; }
  return [...days.values()];
}
/** Other income of the accounts, newest first. Income undone since is left out. */
export const otherIncome = (s: Scope) => rows<{ at: string; number: string; account: string; category: string; note: string; amount: number }>(s.tx, sql`
  select e.at, e.number, a.name as account, e.category, coalesce(e.note, '') as note, e.amount from ${OWN_ENTRIES(s)} and e.kind = 'income' order by e.at desc, e.id desc`);
export const expenseFacts = (s: Scope) => rows<{ en: string; bn: string; n: number; amount: number; drawer: number }>(s.tx, sql`
  select c.name_en as en, c.name_bn as bn, count(*)::int as n, sum(e.amount)::bigint as amount, coalesce(sum(e.amount) filter (where e.session_id is not null), 0)::bigint as drawer
    from expenses e join expense_categories c on c.tenant_id = e.tenant_id and c.id = e.category_id where ${spent(s)} group by c.id, c.name_en, c.name_bn order by c.id`);

export const SALES_FACTS: Pick<Gather, "sales-summary" | "gross-profit" | "sales-by-product" | "profit-by-product" | "sales-by-category" | "sales-by-brand" | "sales-by-payment" | "sales-hourly" | "returns" | "discounts" | "cash-flow" | "other-income" | "loans" | "expenses-by-category" | "collections" | "staff-sales" | "staff-discounts-voids" | "couriers"> = {
  "sales-summary": async (s) => ({ days: await dayFacts(s) }),
  "gross-profit": async (s) => ({ days: await dayFacts(s) }),
  "sales-by-product": (s) => items(s, "product"), "profit-by-product": (s) => items(s, "product"), "sales-by-category": (s) => items(s, "category"), "sales-by-brand": (s) => items(s, "brand"),
  "sales-by-payment": async (s) => {
    const { mdr } = (await readSettings(s.tx, await tenantOf(s))).payments.value;
    const found = await rows<{ method: keyof typeof mdr; n: number; amount: number }>(s.tx, sql`
      select p.method, count(*)::int as n, sum(p.amount)::bigint as amount from sales s join sale_payments p on p.tenant_id = s.tenant_id and p.sale_id = s.id
       where s.status <> 'void' and p.kind = 'payment' and ${during(s, sql`s.sold_at`)} and ${here(s, sql`s.branch_id`)} group by 1 order by 3 desc, 1`);
    return { tenders: found.map((r) => ({ ...r, mdr: mdr[r.method] ?? 0 })) };
  },
  "sales-hourly": async (s) => ({
    hours: await rows(s.tx, sql`select extract(dow from s.sold_at at time zone 'Asia/Dhaka')::int as dow, extract(hour from s.sold_at at time zone 'Asia/Dhaka')::int as hour, count(*)::int as n, sum(s.total)::bigint as amount
      from sales s where s.status <> 'void' and ${during(s, sql`s.sold_at`)} and ${here(s, sql`s.branch_id`)} group by 1, 2`),
  }),
  returns: async (s) => ({
    sold: (await rows<{ n: number }>(s.tx, sql`select coalesce(sum(s.total), 0)::bigint as n from sales s where s.status <> 'void' and ${during(s, sql`s.sold_at`)} and ${here(s, sql`s.branch_id`)}`))[0].n,
    rows: await rows(s.tx, sql`
      select r.id, r.number, r.at, s.invoice_no as "invoiceNo", r.reason, r.total,
             (select string_agg(${PNAME} || ' ×' || rl.qty::float8, ', ' order by rl.pos) from return_lines rl join products p on p.tenant_id = rl.tenant_id and p.id = rl.product_id ${PARENT} where rl.tenant_id = r.tenant_id and rl.return_id = r.id) as items,
             coalesce((select array_agg(x.method order by x.id) from sale_payments x where x.tenant_id = r.tenant_id and x.sale_id = r.sale_id and x.return_id = r.id), '{}') as refunds
        from returns r join sales s on s.tenant_id = r.tenant_id and s.id = r.sale_id where ${during(s, sql`r.at`)} and ${here(s, sql`r.branch_id`)} order by r.at desc, r.id desc`),
  }),
  discounts: async (s) => {
    const [all] = await rows<{ gross: number; sales: number }>(s.tx, sql`select coalesce(sum(s.subtotal), 0)::bigint as gross, count(*) filter (where s.discount_total > 0)::int as sales from sales s where s.status <> 'void' and ${during(s, sql`s.sold_at`)} and ${here(s, sql`s.branch_id`)}`);
    const list = await rows<{ label: string; n: number; amount: number }>(s.tx, sql`
      with live as (select s.tenant_id, s.id, s.promotions from sales s where s.status <> 'void' and s.discount_total > 0 and ${during(s, sql`s.sold_at`)} and ${here(s, sql`s.branch_id`)}),
           mine as (select l.sale_id, sum(l.discount) as line, sum(l.cart_discount) as cart from live join sale_lines l on l.tenant_id = live.tenant_id and l.sale_id = live.id group by 1)
      select 'Manual line discounts' as label, count(*)::int as n, sum(line)::bigint as amount from mine where line > 0 having count(*) > 0
      union all select 'Cart discounts', count(*)::int, sum(cart)::bigint from mine where cart > 0 having count(*) > 0
      union all select case when x->>'id' like 'group:%' then 'Group price: ' else 'Promotion: ' end || min(x->>'name'), count(*)::int, sum((x->>'amount')::bigint)::bigint
        from live cross join lateral jsonb_array_elements(live.promotions) x where jsonb_typeof(live.promotions) = 'array' and (x->>'amount')::bigint <> 0 group by x->>'id'`);
    return { ...all, rows: list };
  },
  "cash-flow": async (s) => ({ days: await cashDays(s) }),
  "other-income": async (s) => ({ rows: await otherIncome(s) }),
  // What is left is as of now; a loan shows when one of the accounts it went through does.
  loans: async (s) => ({
    rows: (await rows<{ number: string; party: string; direction: "taken" | "given"; at: string; amount: number; back: number; last: string }>(s.tx, sql`
      select l.number, l.party, l.direction, l.at, coalesce(sum(abs(e.amount)) filter (where e.kind = 'loan'), 0)::bigint as amount, coalesce(sum(abs(e.amount)) filter (where e.kind = 'loan_back'), 0)::bigint as back, max(e.at) as last
        from loans l join (select e.loan_id, e.kind, e.amount, e.at from ${OWN_ENTRIES({ ...s, from: new Date(0), to: new Date(s.now.getTime() + 60_000) })}) e on e.loan_id = l.id group by l.id, l.number, l.party, l.direction, l.at order by l.at desc, l.id desc`))
      .map((r) => ({ ...r, left: r.amount - r.back })),
  }),
  "expenses-by-category": async (s) => ({ rows: await expenseFacts(s) }),
  collections: async (s) => ({
    rows: await rows(s.tx, sql`select k.at, c.name_en as customer, coalesce(k.method, 'cash') as method, coalesce(k.trx_id, '') as ref, k.ref_type as source, k.amount
      from khata_entries k join customers c on c.tenant_id = k.tenant_id and c.id = k.customer_id where ${COLLECTED} and ${during(s, sql`k.at`)} and ${hereOrNone(s, sql`k.branch_id`)} order by k.at desc, k.id desc`),
  }),
  "staff-sales": async (s) => ({
    rows: await rows(s.tx, sql`select min(s.cashier_name) as name, count(*)::int as n, sum(s.total)::bigint as amount, sum((select count(*) from sale_lines l where l.tenant_id = s.tenant_id and l.sale_id = s.id))::int as items
      from sales s where s.status <> 'void' and ${during(s, sql`s.sold_at`)} and ${here(s, sql`s.branch_id`)} group by s.cashier_id order by 3 desc`),
  }),
  "staff-discounts-voids": async (s) => ({
    capPct: systemRole("role_cashier")!.discountLimitPct,
    rows: await rows(s.tx, sql`
      with mine as (select s.*, (select coalesce(sum(l.discount + l.cart_discount), 0) from sale_lines l where l.tenant_id = s.tenant_id and l.sale_id = s.id) as manual from sales s where ${during(s, sql`s.sold_at`)} and ${here(s, sql`s.branch_id`)}),
           rets as (select r.by_id, count(*)::int as n from returns r where ${during(s, sql`r.at`)} and ${here(s, sql`r.branch_id`)} group by 1)
      select min(cashier_name) as name, count(*) filter (where status <> 'void')::int as live, coalesce(sum(manual) filter (where status <> 'void'), 0)::bigint as manual, coalesce(sum(subtotal) filter (where status <> 'void'), 0)::bigint as gross,
             count(*) filter (where status = 'void')::int as voids, coalesce(sum(total) filter (where status = 'void'), 0)::bigint as voided, count(*) filter (where status <> 'void' and approved_by is not null)::int as approved, coalesce(min(rets.n), 0)::int as returns
        from mine left join rets on rets.by_id = mine.cashier_id group by cashier_id order by 2 desc, 1`),
  }),
  couriers: async (s) => ({
    rows: (await rows<{ name: string; shipped: number; delivered: number; returned: number; days: number | null; charges: number; codCollected: number }>(s.tx, sql`
      select coalesce((select c.name from couriers c where c.key = h.courier), h.courier) as name, count(*)::int as shipped, count(*) filter (where o.status = 'delivered')::int as delivered, count(*) filter (where o.status = 'returned')::int as returned,
             avg(extract(epoch from h.delivered_at - h.booked_at) / 86400) filter (where o.status = 'delivered')::float8 as days, coalesce(sum(coalesce(h.courier_fee, h.charge) + h.cod_fee), 0)::bigint as charges,
             coalesce(sum(h.collected) filter (where o.status = 'delivered'), 0)::bigint as "codCollected"
        from shipments h join orders o on o.tenant_id = h.tenant_id and o.id = h.order_id where h.status not in ('booking', 'unsure', 'failed', 'cancelled') and ${during(s, sql`h.booked_at`)} and ${here(s, sql`o.branch_id`)} group by 1 order by 2 desc, 1 ${cap(s)}`))
      .map(({ days, ...r }) => ({ ...r, inTransit: r.shipped - r.delivered - r.returned, successPct: r.delivered + r.returned ? Math.round((r.delivered / (r.delivered + r.returned)) * 1000) / 10 : 0, avgDays: days === null ? null : Math.round(days * 10) / 10 })),
  }),
};

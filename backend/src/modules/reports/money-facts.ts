import { NON_MONEY } from "@devengine/core/reports/kit";
import { sql, type Sql } from "../../db/sql.js";
import { here, hereOrNone, type Scope } from "./scope.js";

/** Ways to settle that bring no money at that moment. */
const NOT_CASH = [...NON_MONEY, "store_credit"];
const real = (column: Sql): Sql => sql`${column} <> all(${NOT_CASH}::text[])`;
export const COLLECTED: Sql = sql`k.kind = 'got' and k.ref_type in ('collection', 'manual', 'payment_link') and k.reverses is null and not exists (select 1 from khata_entries x where x.tenant_id = k.tenant_id and x.reverses = k.id)`;
export const PAID: Sql = sql`e.kind = 'payment' and e.reverses is null and not exists (select 1 from supplier_entries x where x.tenant_id = e.tenant_id and x.reverses = e.id)`;
const within = (s: Pick<Scope, "from" | "to">, column: Sql): Sql => sql`${column} >= ${s.from} and ${column} < ${s.to}`;

/**
 * Every payment that came in (+) or went out (−), once, with the method it was made by: the single source of the cash
 * flow report and of the balances of cash, bank and wallet accounts. COD comes with the courier's payout; the courier's
 * fees are an expense of their own, so the payout counts what was collected.
 * `flow`: the cash flow column; null = money the report doesn't show (a drawer's difference at closing, and a courier
 * that paid more or less than its own statement says).
 */
export const moneyFacts = (s: Pick<Scope, "from" | "to" | "branches">): Sql => {
  const at = (c: Sql) => within(s, c), b = (c: Sql) => here(s as Scope, c), bn = (c: Sql) => hereOrNone(s as Scope, c);
  return sql`
    select s.sold_at as at, p.method, s.branch_id, p.amount, 'salesIn' as flow, 'sale' as source, s.id as ref_id, p.id as id, s.invoice_no as doc, (select c.name_en from customers c where c.tenant_id = s.tenant_id and c.id = s.customer_id) as text, s.cashier_name as by
      from sales s join sale_payments p on p.tenant_id = s.tenant_id and p.sale_id = s.id where p.kind = 'payment' and ${real(sql`p.method`)} and ${at(sql`s.sold_at`)} and ${b(sql`s.branch_id`)}
    union all select s.voided_at, p.method, s.branch_id, -p.amount, 'refunds', 'void', s.id, p.id, s.invoice_no, s.void_reason, s.cashier_name
      from sales s join sale_payments p on p.tenant_id = s.tenant_id and p.sale_id = s.id where s.status = 'void' and p.kind = 'payment' and ${real(sql`p.method`)} and ${at(sql`s.voided_at`)} and ${b(sql`s.branch_id`)}
    union all select r.at, p.method, r.branch_id, p.amount, 'refunds', 'refund', r.sale_id, p.id, r.number, r.reason, r.by_name
      from returns r join sale_payments p on p.tenant_id = r.tenant_id and p.sale_id = r.sale_id and p.return_id = r.id where ${real(sql`p.method`)} and ${at(sql`r.at`)} and ${b(sql`r.branch_id`)}
    union all select k.at, coalesce(k.method, 'cash'), k.branch_id, k.amount, 'collected', 'collection', k.customer_id, k.id, coalesce(k.trx_id, ''), (select c.name_en from customers c where c.tenant_id = k.tenant_id and c.id = k.customer_id), k.by_name
      from khata_entries k where ${COLLECTED} and ${at(sql`k.at`)} and ${bn(sql`k.branch_id`)}
    union all select g.at, g.method, g.branch_id, g.amount, 'cards', 'gift_card', g.card_id, g.id, coalesce(g.trx_id, ''), g.note, g.by_name
      from gift_card_txns g where g.kind in ('issue', 'topup') and g.method is not null and ${at(sql`g.at`)} and ${b(sql`g.branch_id`)}
    union all select c.at, c.method, c.branch_id, l.collected, 'cod', 'courier', c.id, c.id, c.number, c.courier, c.by_name
      from courier_payouts c cross join lateral (select coalesce(sum(x.collected), 0)::bigint as collected from courier_payout_lines x where x.tenant_id = c.tenant_id and x.payout_id = c.id) l where ${at(sql`c.at`)} and ${b(sql`c.branch_id`)}
    union all select c.at, c.method, c.branch_id, c.difference, null, 'courier', c.id, c.id, c.number, c.courier, c.by_name
      from courier_payouts c where c.difference <> 0 and ${at(sql`c.at`)} and ${b(sql`c.branch_id`)}
    union all select e.at, e.method, e.branch_id, -e.amount, 'expenses', 'expense', e.id, e.id, e.number, concat_ws(' · ', (select c.name_en from expense_categories c where c.tenant_id = e.tenant_id and c.id = e.category_id), e.vendor, e.note), e.by_name
      from expenses e where e.voided_at is null and ${at(sql`e.at`)} and ${b(sql`e.branch_id`)}
    union all select e.at, coalesce(e.method, 'cash'), e.branch_id, -e.amount, 'suppliers', 'supplier', e.supplier_id, e.id, coalesce(e.number, ''), (select x.name from suppliers x where x.tenant_id = e.tenant_id and x.id = e.supplier_id), e.by_name
      from supplier_entries e where ${PAID} and ${at(sql`e.at`)} and ${bn(sql`e.branch_id`)}
    union all select r.closed_at, 'cash', r.branch_id, r.variance, null, 'drawer', r.id, r.id, r.number, r.note, r.closed_by_name
      from register_sessions r where r.status = 'closed' and r.variance <> 0 and ${at(sql`r.closed_at`)} and ${b(sql`r.branch_id`)}`;
};

/** Entries of the accounts (as `e`) in the report; undone ones and what undid them are left out. Needs an `and` after it, or nothing. */
export const OWN_ENTRIES = (s: Pick<Scope, "from" | "to" | "branches">): Sql => sql`
  account_entries e join money_accounts a on a.tenant_id = e.tenant_id and a.id = e.account_id
   where e.reverses is null and not exists (select 1 from account_entries x where x.tenant_id = e.tenant_id and x.reverses = e.id) and ${within(s, sql`e.at`)} and ${hereOrNone(s as Scope, sql`a.branch_id`)}`;

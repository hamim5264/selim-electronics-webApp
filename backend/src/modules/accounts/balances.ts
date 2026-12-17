import { balanceOverview, loanLeft, type BalanceOverview, type MoneySource } from "@devengine/core/accounts";
import { dayStart } from "@devengine/core/reports/kit";
import type { DrawerOut, LoanView, StatementPage, StatementQuery, StatementRow, Unlinked } from "@devengine/contracts/accounts";
import { sql, type Sql } from "../../db/sql.js";
import type { Tx } from "../../db/tenant-db.js";
import { moneyFacts } from "../reports/money-facts.js";
import { rows } from "../reports/scope.js";
import type { Who } from "../tenancy/who.js";

const SOON = 60_000;
export const startOf = (day: Date): Date => dayStart(day.toISOString().slice(0, 10));

/**
 * Every payment of the shop's own ledgers with the account it belongs to: the one its method was linked to at that moment
 * at that branch, or else for the whole shop. The fee of a transfer is an expense too, but it left the account through
 * the transfer's own entry, so it isn't counted a second time here.
 */
const linked = (from: Date, now: Date): Sql => sql`
  select f.at, f.method, f.branch_id, f.amount, f.source, f.ref_id, f.id, f.doc, f.text, f.by, m.account_id
    from (${moneyFacts({ from, to: new Date(now.getTime() + SOON), branches: null })}) f
    left join lateral (select am.account_id from account_methods am where am.method = f.method and (am.branch_id is null or am.branch_id = f.branch_id) and f.at >= am.from_at and (am.until_at is null or f.at < am.until_at) order by am.branch_id nulls last limit 1) m on true
   where f.amount <> 0 and not (f.source = 'expense' and exists (select 1 from account_entries x where x.expense_id = f.id))`;

export type Balances = { of: Map<string, number>; unlinked: Unlinked[] };
/** What each account holds now, and money by a method nobody linked since the first account was opened. */
export async function balances(tx: Tx, now = new Date()): Promise<Balances> {
  const accounts = await tx.moneyAccount.findMany({ select: { id: true, opening: true, startDay: true } });
  const of = new Map(accounts.map((a) => [a.id, Number(a.opening)]));
  if (!accounts.length) return { of, unlinked: [] };
  const from = startOf(accounts.reduce((m, a) => (a.startDay < m ? a.startDay : m), accounts[0].startDay));
  // Money from before a method's first link is in that account's opening balance, not lost.
  const found = await rows<{ account: string | null; method: string; branchId: string | null; amount: number; count: number }>(tx, sql`
    select account_id as account, method, branch_id as "branchId", sum(amount)::bigint as amount, count(*)::int as count from (${linked(from, now)}) f
     where account_id is not null or not exists (select 1 from account_methods am where am.method = f.method and (am.branch_id is null or am.branch_id = f.branch_id) and am.from_at > f.at) group by 1, 2, 3`);
  for (const r of found) if (r.account) of.set(r.account, (of.get(r.account) ?? 0) + r.amount);
  for (const r of await rows<{ id: string; amount: number }>(tx, sql`select account_id as id, sum(amount)::bigint as amount from account_entries group by 1`)) of.set(r.id, (of.get(r.id) ?? 0) + r.amount);
  return { of, unlinked: found.filter((r) => !r.account).map(({ account: _, ...r }) => r) };
}

type Line = Omit<StatementRow, "entry"> & { n: number; groupId: string | null; reversed: boolean; reversal: boolean; reason: string | null };
/** One account, newest first, with what was in it after each line. The balance runs over everything, whatever the filter shows. */
export async function statement(tx: Tx, a: { id: string; opening: bigint; startDay: Date }, q: StatementQuery, now = new Date()): Promise<StatementPage> {
  const start = startOf(a.startDay), from = q.from && dayStart(q.from) > start ? dayStart(q.from) : start, to = q.to ? new Date(dayStart(q.to).getTime() + 86_400_000) : new Date(now.getTime() + SOON);
  const all = sql`
    with lines as (
      select at, id, source::text as source, ref_id, doc::text as doc, text::text as text, by, amount, null::uuid as group_id, false as reversed, false as reversal, null::text as reason from (${linked(start, now)}) f where account_id = ${a.id}::uuid
      union all
      select e.at, e.id, e.kind, e.id, e.number, concat_ws(' · ', case when e.kind = 'income' then e.category end, l.party,
             case when e.kind = 'transfer' then (select o.name from account_entries y join money_accounts o on o.tenant_id = y.tenant_id and o.id = y.account_id where y.tenant_id = e.tenant_id and y.group_id = e.group_id and y.kind = 'transfer' and y.id <> e.id limit 1) end, e.note),
             e.by_name, e.amount, e.group_id, exists (select 1 from account_entries x where x.tenant_id = e.tenant_id and x.reverses = e.id), e.reverses is not null, e.reason
        from account_entries e left join loans l on l.tenant_id = e.tenant_id and l.id = e.loan_id where e.account_id = ${a.id}::uuid
    ), run as (select *, row_number() over w as n, ${Number(a.opening)}::bigint + sum(amount) over w as balance from lines window w as (order by at, id, source, amount))`;
  const word = q.q ? `%${q.q.replace(/[\\%_]/g, "\\$&")}%` : null;
  const after = q.cursor ? Number(q.cursor) : null;
  const found = await rows<Line & { n: number }>(tx, sql`${all}
    select n::int as n, id, at, source, ref_id as "refId", coalesce(doc, '') as doc, nullif(text, '') as text, coalesce(by, '') as by, amount, balance::bigint as balance, group_id as "groupId", reversed, reversal, reason from run
     where at >= ${from} and at < ${to} and (${after}::int is null or n < ${after}::int) and (${q.source ?? null}::text is null or source = ${q.source ?? null}) and (${q.way ?? null}::text is null or (amount > 0) = (${q.way ?? null}::text = 'in'))
       and (${word}::text is null or doc ilike ${word} or text ilike ${word} or by ilike ${word}) order by n desc limit ${q.limit + 1}`);
  let summary: StatementPage["summary"] = null;
  if (after === null) {
    const [s] = await rows<{ before: number; into: number; out: number }>(tx, sql`${all} select coalesce(sum(amount) filter (where at < ${from}), 0)::bigint as before, coalesce(sum(amount) filter (where at >= ${from} and at < ${to} and amount > 0), 0)::bigint as into, coalesce(-sum(amount) filter (where at >= ${from} and at < ${to} and amount < 0), 0)::bigint as out from run`);
    const opening = Number(a.opening) + s.before;
    summary = { opening, into: s.into, out: s.out, closing: opening + s.into - s.out };
  }
  const page = found.slice(0, q.limit);
  return {
    items: page.map(({ n: _, groupId, reversed, reversal, reason, ...r }) => ({ ...r, source: r.source as MoneySource, entry: groupId ? { groupId, reversed, reversal, reason } : null })),
    nextCursor: found.length > q.limit ? String(page.at(-1)!.n) : null, summary,
  };
}

/** Accounts this person may see. Somebody who works at some branches sees those branches' accounts, not the whole shop's. */
export const mine = (who: Who) => (who.branchIds ? { branchId: { in: who.branchIds } } : {});

export async function loanViews(tx: Tx, accountIds: string[] | null): Promise<LoanView[]> {
  const loans = await tx.loan.findMany({ where: accountIds ? { entries: { some: { accountId: { in: accountIds } } } } : {}, orderBy: { id: "desc" }, include: { entries: { select: { kind: true, amount: true } } } });
  return loans.map((l) => {
    const sum = (kind?: string) => l.entries.filter((e) => !kind || e.kind === kind).reduce((s, e) => s + Number(e.amount), 0);
    return { id: l.id, number: l.number, direction: l.direction as LoanView["direction"], party: l.party, phone: l.phone, note: l.note, at: l.at.toISOString(), amount: Math.abs(sum("loan")), back: Math.abs(sum("loan_back")), left: loanLeft(l.direction, sum()) };
  });
}

/** "Bank deposit" and "owner took it" of the drawers since the branch's cash account started, that nobody wrote down as a transfer or drawing. */
export const drawerOuts = (tx: Tx, accountIds: string[]): Promise<DrawerOut[]> => rows<DrawerOut>(tx, sql`
  select m.id, m.reason, m.amount, r.branch_id as "branchId", m.at, m.by_name as by, m.note
    from cash_movements m join register_sessions r on r.tenant_id = m.tenant_id and r.id = m.session_id
   where m.kind = 'cash_out' and m.reason in ('bank_deposit', 'owner_withdrawal')
     and (select am.account_id from account_methods am where am.method = 'cash' and (am.branch_id is null or am.branch_id = r.branch_id) and m.at >= am.from_at and (am.until_at is null or m.at < am.until_at) order by am.branch_id nulls last limit 1) = any(${accountIds}::uuid[])
     and not exists (select 1 from account_entries e where e.tenant_id = m.tenant_id and e.cash_move_id = m.id and not exists (select 1 from account_entries x where x.tenant_id = e.tenant_id and x.reverses = e.id))
   order by m.at desc, m.id desc limit 100`);

/** What the shop has and owes right now. For the whole shop only: dues and debts belong to no branch. */
export async function overview(tx: Tx, now = new Date()): Promise<BalanceOverview> {
  const held = [...(await balances(tx, now)).of.values()].reduce((s, n) => s + n, 0), loans = await loanViews(tx, null);
  const left = (d: LoanView["direction"]) => loans.filter((l) => l.direction === d).reduce((s, l) => s + l.left, 0);
  const [b] = await rows<{ stock: number; dues: number; customerAdvance: number; suppliers: number; supplierAdvance: number; cards: number }>(tx, sql`
    select (select coalesce(sum(round(on_hand * avg_cost)), 0)::bigint from stock_levels) as stock,
           (select coalesce(sum(due), 0)::bigint from customer_balances where due > 0) as dues, (select coalesce(-sum(due), 0)::bigint from customer_balances where due < 0) as "customerAdvance",
           (select coalesce(sum(payable), 0)::bigint from supplier_balances where payable > 0) as suppliers, (select coalesce(-sum(payable), 0)::bigint from supplier_balances where payable < 0) as "supplierAdvance",
           (select coalesce(sum(balance), 0)::bigint from gift_cards where status = 'active' and (expires_at is null or expires_at > ${now})) as cards`);
  return balanceOverview({ ...b, accounts: held, loansGiven: left("given"), loansTaken: left("taken") });
}

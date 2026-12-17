import { Inject, Injectable } from "@nestjs/common";
import type { DebitNoteInput, DebitNoteView, FinanceView, ReportQuery, ReportView, TurnoverInput, TurnoverView, VatMonthQuery, VatMonthView } from "@devengine/contracts/reports";
import { REPORT_ROWS } from "@devengine/contracts/reports";
import { present, reportInfo, type ReportInfo } from "@devengine/core/reports/catalogue";
import type { Facts, ReportKey } from "@devengine/core/reports/facts";
import { dayStart, hide, sumBy, type Need, type Period, type ReportOut } from "@devengine/core/reports/kit";
import { vatSummary, type MushakDoc } from "@devengine/core/reports/vat";
import { debitVat } from "@devengine/core/vat";
import { AppError } from "../../common/errors/app-error.js";
import { newId } from "../../common/ids.js";
import { nextBranchNumber } from "../../db/doc-number.js";
import { sql } from "../../db/sql.js";
import { TenantDb, type Tx } from "../../db/tenant-db.js";
import { auditAs, inScope, type Who } from "../tenancy/who.js";
import { SALES_FACTS, cashDays, dayFacts, expenseFacts, otherIncome } from "./sales-facts.js";
import { rows, type Gather, type Scope } from "./scope.js";
import { SERVICE_FACTS } from "./service-facts.js";
import { STOCK_FACTS } from "./stock-facts.js";
import { VAT_FACTS, mushakDoc, returnFacts, saveTurnoverBefore, turnoverBefore, turnoverNow, vatCounts, vatStatus } from "./vat-facts.js";

const DAY = 86_400_000;
export const GATHER: Gather = { ...SALES_FACTS, ...SERVICE_FACTS, ...STOCK_FACTS, ...VAT_FACTS };
/** A year of a busy shop is added up within a second; this is for one that is far bigger. */
const SLOW = { timeout: 60_000 };
export type Sees = Record<Need, boolean>;
export const seesOf = (who: Who): Sees => ({ profit: who.can("reports.profit.view"), cost: who.seesCost, expected: who.can("cash.view_expected") });
export const rangeOf = (q: { from: string; to: string }, now = new Date()): Period => ({ from: dayStart(q.from), to: new Date(dayStart(q.to).getTime() + DAY), now });

/** Every report, added up from the shop's own ledgers when it is opened: there is no second set of figures that could differ. */
@Injectable()
export class ReportsService {
  constructor(@Inject(TenantDb) private readonly db: TenantDb) {}

  /** The report exists, is in the plan, and the role may see it. */
  allowed(who: Who, key: string): ReportInfo {
    const info = reportInfo(key);
    if (!info) throw new AppError("not_found", "There is no such report.");
    if (!who.has(info.feature)) throw new AppError("feature_locked", "This report isn't on your plan.", { feature: info.feature });
    if (info.permission && !who.can(info.permission)) throw new AppError("forbidden", "Your role doesn't show profit and cost.", { permission: info.permission });
    return info;
  }

  /** The branches a report covers: the chosen one, or all the person works at. */
  branches(who: Who, branch: string | null | undefined): string[] | null {
    if (branch && who.branchIds && !who.branchIds.includes(branch)) throw new AppError("forbidden", "You don't work at this branch.", { reason: "branch_scope" });
    return branch ? [branch] : who.branchIds;
  }

  async build(tx: Tx, key: ReportKey, s: Omit<Scope, "tx">, sees: Sees): Promise<ReportOut> {
    const gather = GATHER[key] as (s: Scope) => Promise<Facts[ReportKey]>;
    return hide(present(key, await gather({ ...s, tx }), s), (n) => sees[n]);
  }

  async report(who: Who, key: string, q: ReportQuery): Promise<ReportView> {
    const info = this.allowed(who, key), branches = this.branches(who, q.branch), range = rangeOf(q);
    if (info.maxDays && range.to.getTime() - range.from.getTime() > info.maxDays * DAY) throw new AppError("validation_failed", `Open at most ${info.maxDays} days of this register at once, or export it for a longer time.`, { reason: "range_too_long", days: info.maxDays });
    const out = await this.db.run((tx) => this.build(tx, info.key, { ...range, branches, picked: !!q.branch, limit: REPORT_ROWS }, seesOf(who)), SLOW);
    const cut = out.rows.length - REPORT_ROWS;
    return cut > 0 ? { ...out, rows: out.rows.slice(0, REPORT_ROWS), ids: out.ids?.slice(0, REPORT_ROWS), more: (out.more ?? 0) + cut } : out;
  }

  finance(who: Who, q: ReportQuery): Promise<FinanceView> {
    const s = { ...rangeOf(q), branches: this.branches(who, q.branch), picked: !!q.branch, limit: null };
    return this.db.run(async (tx) => {
      const scope = { ...s, tx }, days = await dayFacts(scope);
      const [b] = await rows<{ get: number; give: number; owing: number; payable: number; cards: number }>(tx, sql`
        select (select coalesce(sum(due), 0)::bigint from customer_balances where due > 0) as get, (select coalesce(-sum(due), 0)::bigint from customer_balances where due < 0) as give, (select count(*)::int from customer_balances where due > 0) as owing,
               (select coalesce(sum(payable), 0)::bigint from supplier_balances where payable > 0) as payable, (select coalesce(sum(balance), 0)::bigint from gift_cards where status = 'active' and (expires_at is null or expires_at > ${s.now})) as cards`);
      return {
        revenue: sumBy(days, (d) => d.base - d.returnBase), cost: sumBy(days, (d) => d.cost - d.returnCost), expenses: (await expenseFacts(scope)).map(({ en, bn, amount }) => ({ en, bn, amount })).sort((x, y) => y.amount - x.amount), flow: await cashDays(scope),
        receivable: { get: b.get, give: b.give, owing: b.owing }, payable: b.payable, cards: b.cards, otherIncome: await this.income(scope),
      };
    }, SLOW);
  }

  private async income(s: Scope): Promise<{ category: string; amount: number }[]> {
    const by = new Map<string, number>();
    for (const r of await otherIncome(s)) by.set(r.category, (by.get(r.category) ?? 0) + r.amount);
    return [...by].map(([category, amount]) => ({ category, amount })).sort((x, y) => y.amount - x.amount);
  }

  // ── VAT centre ─────────────────────────────────────────────────────────────────────
  month(who: Who, q: VatMonthQuery): Promise<VatMonthView> {
    const [y, m] = q.month.split("-").map(Number), from = dayStart(`${q.month}-01`), to = dayStart(new Date(Date.UTC(y, m, 1)).toISOString().slice(0, 10));
    return this.db.run(async (tx) => {
      const s: Scope = { tx, from, to, now: new Date(), branches: this.branches(who, q.branch), picked: !!q.branch, limit: null };
      return { ...vatSummary(await returnFacts(s), to), counts: await vatCounts(s) };
    }, SLOW);
  }

  turnover(): Promise<TurnoverView> {
    return this.db.run(async (tx) => ({ status: await vatStatus(tx), turnover: await turnoverNow(tx, new Date()), before: await turnoverBefore(tx) }));
  }
  saveBefore(who: Who, { before }: TurnoverInput): Promise<TurnoverView> {
    return this.db.run(async (tx) => {
      await saveTurnoverBefore(tx, who.tenantId, who.userId, before);
      await auditAs(tx, who, "settings.update", "settings:turnover", { months: Object.keys(before).length });
      return { status: await vatStatus(tx), turnover: await turnoverNow(tx, new Date()), before };
    });
  }

  document(who: Who, kind: "transfer" | "credit" | "debit", id: string): Promise<MushakDoc> {
    return this.db.run((tx) => mushakDoc(tx, who.branchIds, kind, id));
  }

  /** Mushak-6.8. It corrects the VAT of the invoice; the extra money itself goes through the customer's khata. */
  debitNote(who: Who, i: DebitNoteInput): Promise<DebitNoteView> {
    return this.db.run(async (tx) => {
      await tx.$queryRaw`select id from sales where id = ${i.saleId}::uuid for share`; // a void of it waits, or is seen here
      const sale = await tx.sale.findFirst({ where: { id: i.saleId, ...inScope(who) }, select: { id: true, branchId: true, invoiceNo: true, status: true, total: true, vatTotal: true } });
      if (!sale) throw new AppError("not_found", "Sale not found.");
      if (sale.status === "void") throw new AppError("validation_failed", "This sale was voided.", { reason: "sale_closed" });
      const id = newId(), at = new Date(), vat = debitVat(i.amount, { total: Number(sale.total), vatTotal: Number(sale.vatTotal) });
      const number = await nextBranchNumber(tx, who.tenantId, "debit", sale.branchId, at);
      await tx.debitNote.create({ data: { id, tenantId: who.tenantId, number, saleId: sale.id, amount: BigInt(i.amount), vat: BigInt(vat), reason: i.reason, byId: who.userId, byName: who.name, at } });
      await auditAs(tx, who, "vat.debit_note", `sale:${sale.id}`, { number, invoiceNo: sale.invoiceNo, amount: i.amount, vat });
      return { id, number, saleId: sale.id, amount: i.amount, vat, reason: i.reason, at: at.toISOString(), by: who.name };
    });
  }
}

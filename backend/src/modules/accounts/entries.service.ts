import { Inject, Injectable } from "@nestjs/common";
import type { EntryDone, EntryInput } from "@devengine/contracts/accounts";
import { loanLeft, signOf } from "@devengine/core/accounts";
import { PAY_METHODS } from "@devengine/core/khata";
import { entryTime } from "@devengine/core/time";
import { AppError } from "../../common/errors/app-error.js";
import { newId } from "../../common/ids.js";
import { nextDocNumber } from "../../db/doc-number.js";
import { TenantDb, type Tx } from "../../db/tenant-db.js";
import { categoryFor } from "../money/categories.js";
import { auditAs, type Who } from "../tenancy/who.js";
import { SLOW, cashBranches, lockAccounts, oneAccount, type AccountRow } from "./accounts.service.js";
import { balances, startOf } from "./balances.js";

type Row = { accountId: string; kind: string; amount: number; category?: string; loanId?: string; expenseId?: string; cashMoveId?: string; note?: string | null; reason?: string };
const bad = (message: string, path: string, reason = path) => new AppError("validation_failed", message, [{ path, message: reason }]);
const CHARGES = { icon: "bank", nameEn: "Bank and wallet charges", nameBn: "ব্যাংক ও ওয়ালেট চার্জ" };

/** The moves no other ledger knows. A mistake is undone by a second entry the other way, never removed. */
@Injectable()
export class EntriesService {
  constructor(@Inject(TenantDb) private readonly db: TenantDb) {}

  add(who: Who, i: EntryInput): Promise<EntryDone> {
    return this.db.run(async (tx) => {
      await lockAccounts(tx, who.tenantId);
      const a = await this.open(tx, who, i.accountId, "accountId");
      if (i.type === "correction") return this.correct(tx, who, a, i.counted, i.reason);

      let at = entryTime(i.date, new Date());
      if (!at) throw bad("The date can't be in the future.", "date", "future");
      const note = i.note ?? null, base = { accountId: a.id, note }, list: Row[] = [];
      const from = [a];
      let loan: { id: string; direction: string } | null = null;
      if (i.type === "transfer") {
        const to = await this.open(tx, who, i.toId, "toId");
        if (to.id === a.id) throw bad("Pick two different accounts.", "toId", "same");
        from.push(to);
        if (i.cashMoveId) at = await this.fromDrawer(tx, a, i.cashMoveId, "bank_deposit", i.amount);
        list.push({ ...base, kind: "transfer", amount: -i.amount, cashMoveId: i.cashMoveId ?? undefined }, { ...base, accountId: to.id, kind: "transfer", amount: i.amount });
      } else if (i.type === "income") list.push({ ...base, kind: "income", amount: i.amount, category: i.category });
      else if (i.type === "capital") list.push({ ...base, kind: "capital", amount: i.amount });
      else if (i.type === "drawing") {
        if (i.cashMoveId) at = await this.fromDrawer(tx, a, i.cashMoveId, "owner_withdrawal", i.amount);
        list.push({ ...base, kind: "drawing", amount: -i.amount, cashMoveId: i.cashMoveId ?? undefined });
      } else {
        loan = await this.loan(tx, who, i, at);
        list.push({ ...base, kind: i.type, loanId: loan.id, amount: signOf(i.type, loan.direction as "taken") * i.amount });
      }
      for (const x of from) if (at < startOf(x.startDay)) throw bad(`${x.name} starts on ${x.startDay.toISOString().slice(0, 10)}. What came before is in its opening balance.`, "date", "before start");
      const fee = i.type === "transfer" || i.type === "loan_back" ? i.fee : 0;
      if (fee > 0 && loan?.direction === "given") throw bad("Write down profit on a loan you gave as other income.", "fee", "income");
      const number = await nextDocNumber(tx, who.tenantId, "account_entry");
      if (fee > 0) list.push({ ...base, kind: "fee", amount: -fee, expenseId: await this.expense(tx, who, from, fee, at, i.type === "transfer" ? `Charge of transfer ${number}` : `Interest or charge, ${number}`) });
      const groupId = await this.write(tx, who, list, number, at);
      await auditAs(tx, who, `account.${i.type}`, `account:${a.id}`, { number, amount: i.amount, ...(fee ? { fee } : {}), ...(i.type === "transfer" ? { to: i.toId } : {}), ...(loan ? { loan: loan.id } : {}) });
      return { number, groupId, amount: i.amount };
    }, SLOW);
  }

  reverse(who: Who, groupId: string, reason: string): Promise<EntryDone> {
    return this.db.run(async (tx) => {
      await lockAccounts(tx, who.tenantId);
      const old = await tx.accountEntry.findMany({ where: { groupId }, include: { reversal: { select: { id: true } } }, orderBy: { id: "asc" } });
      if (!old.length) throw new AppError("not_found", "Entry not found.");
      for (const e of old) await this.open(tx, who, e.accountId, "id"); // both sides of a transfer must be theirs
      if (old.some((e) => e.reverses)) throw new AppError("validation_failed", "This entry undid another one. Write a new entry instead.", { reason: "reversal" });
      if (old.some((e) => e.reversal)) throw new AppError("version_conflict", "This entry is already undone.");
      for (const e of old) if (e.loanId && e.kind === "loan") {
        const l = await tx.loan.findFirstOrThrow({ where: { id: e.loanId } });
        if ((await this.left(tx, l)) < Math.abs(Number(e.amount))) throw new AppError("validation_failed", "Part of this loan was paid back already. Undo that first.", { reason: "paid_back" });
      }
      const now = new Date(), number = await nextDocNumber(tx, who.tenantId, "account_entry"), id = newId();
      await tx.accountEntry.createMany({
        data: old.map((e) => ({ id: newId(), tenantId: who.tenantId, number, accountId: e.accountId, kind: e.kind, amount: -e.amount, groupId: id, category: e.category, loanId: e.loanId, note: `Undoes ${e.number}`, reverses: e.id, reason, byId: who.userId, byName: who.name, at: now })),
      });
      const fees = old.flatMap((e) => e.expenseId ?? []);
      if (fees.length) await tx.expense.updateMany({ where: { id: { in: fees }, voidedAt: null }, data: { voidedAt: now, voidReason: reason, voidedBy: who.name } });
      await auditAs(tx, who, "account.reverse", `account:${old[0].accountId}`, { number, undoes: old[0].number });
      return { number, groupId: id, amount: Math.abs(Number(old[0].amount)) };
    }, SLOW);
  }

  // ── parts ─────────────────────────────────────────────────────────────────────────────
  private async open(tx: Tx, who: Who, id: string, path: string): Promise<AccountRow> {
    const a = await oneAccount(tx, who, id);
    if (a.archivedAt) throw bad(`${a.name} is closed.`, path, "archived");
    return a;
  }

  private async write(tx: Tx, who: Who, list: Row[], number: string, at: Date): Promise<string> {
    const groupId = newId();
    await tx.accountEntry.createMany({ data: list.map((r) => ({ id: newId(), tenantId: who.tenantId, number, groupId, at, byId: who.userId, byName: who.name, ...r, amount: BigInt(r.amount) })) });
    return groupId;
  }

  /** Counted money is the truth: the entry is the difference. Cash only when no drawer is open, because a drawer adds its own difference when it closes. */
  private async correct(tx: Tx, who: Who, a: AccountRow, counted: number, reason: string): Promise<EntryDone> {
    if (a.methods.some((m) => m.method === "cash")) {
      const open = await tx.registerSession.count({ where: { status: "open", branchId: { in: await cashBranches(tx, a.id) } } });
      if (open) throw new AppError("validation_failed", "Close the registers first. A drawer's difference is added by itself when it closes, so it would count twice.", { reason: "drawer_open" });
    }
    const amount = counted - ((await balances(tx)).of.get(a.id) ?? 0);
    if (!amount) throw new AppError("validation_failed", "That is already the balance.", { reason: "same" });
    const number = await nextDocNumber(tx, who.tenantId, "account_entry");
    const groupId = await this.write(tx, who, [{ accountId: a.id, kind: "correction", amount, reason }], number, new Date());
    await auditAs(tx, who, "account.correction", `account:${a.id}`, { number, amount, counted });
    return { number, groupId, amount };
  }

  /** The drawer's own "bank deposit" or "owner took it": written down once, for exactly that amount, at that moment. */
  private async fromDrawer(tx: Tx, a: AccountRow, id: string, reason: string, amount: number): Promise<Date> {
    const m = await tx.cashMovement.findFirst({ where: { id, kind: "cash_out", reason }, include: { session: { select: { branchId: true } } } });
    if (!m || !(await cashBranches(tx, a.id)).includes(m.session.branchId)) throw bad("That money didn't come out of a drawer of this account.", "cashMoveId", "unknown");
    if (Number(m.amount) !== amount) throw bad("The amount must be what was taken out of the drawer.", "amount", "differs");
    if (await tx.accountEntry.count({ where: { cashMoveId: id, reversal: null } })) throw new AppError("already_exists", "This is already written down.", [{ path: "cashMoveId", message: "taken" }]);
    return m.at;
  }

  private async left(tx: Tx, l: { id: string; direction: string }): Promise<number> {
    const s = await tx.accountEntry.aggregate({ where: { loanId: l.id }, _sum: { amount: true } });
    return loanLeft(l.direction, Number(s._sum.amount ?? 0));
  }

  private async loan(tx: Tx, who: Who, i: Extract<EntryInput, { type: "loan" | "loan_back" }>, at: Date): Promise<{ id: string; direction: string }> {
    const id = i.loanId;
    if (id) {
      const scope = who.branchIds ? { entries: { some: { account: { branchId: { in: who.branchIds } } } } } : {};
      const l = await tx.loan.findFirst({ where: { id, ...scope } });
      if (!l) throw new AppError("not_found", "Loan not found.");
      if (i.type === "loan" && l.direction !== i.direction) throw bad("That loan goes the other way.", "direction");
      if (i.type === "loan_back") {
        const left = await this.left(tx, l);
        if (i.amount > left) throw bad(left > 0 ? `Only ৳${(left / 100).toLocaleString("en-IN")} of this loan is left.` : "This loan is already paid back.", "amount", "too much");
      }
      return l;
    }
    if (i.type !== "loan") throw bad("Pick the loan.", "loanId", "required");
    if (!i.party) throw bad("Say who the loan is from or to.", "party", "required");
    const row = await tx.loan.create({ data: { id: newId(), tenantId: who.tenantId, number: await nextDocNumber(tx, who.tenantId, "loan"), direction: i.direction, party: i.party, phone: i.phone ?? null, note: i.note ?? null, byId: who.userId, byName: who.name, at } });
    return row;
  }

  /** A charge lowers the profit, so it is an expense like any other; balances.ts knows that it left through this entry. */
  private async expense(tx: Tx, who: Who, from: AccountRow[], amount: number, at: Date, note: string): Promise<string> {
    const branchId = from.find((x) => x.branchId)?.branchId ?? who.branchIds?.[0] ?? (await tx.branch.findFirstOrThrow({ where: { archivedAt: null }, orderBy: { createdAt: "asc" }, select: { id: true } })).id;
    const method = from[0].methods.map((m) => m.method).find((m) => (PAY_METHODS as readonly string[]).includes(m)) ?? (from[0].kind === "cash" ? "cash" : "bank"), id = newId();
    await tx.expense.create({ data: { id, tenantId: who.tenantId, number: await nextDocNumber(tx, who.tenantId, "expense"), branchId, categoryId: await categoryFor(tx, who.tenantId, CHARGES), amount: BigInt(amount), method, vendor: from[0].name, note, at, byId: who.userId, byName: who.name } });
    return id;
  }
}

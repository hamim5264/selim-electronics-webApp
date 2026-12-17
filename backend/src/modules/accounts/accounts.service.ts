import { Inject, Injectable } from "@nestjs/common";
import type { AccountInput, AccountsView, AccountView, BalanceOverviewView, StatementPage, StatementQuery } from "@devengine/contracts/accounts";
import { dhakaDay } from "@devengine/core/time";
import { AppError } from "../../common/errors/app-error.js";
import { newId } from "../../common/ids.js";
import { TenantDb, type Tx } from "../../db/tenant-db.js";
import { findSessions, sessionFigures } from "../cash/sessions.js";
import { assertBranches, auditAs, type Who } from "../tenancy/who.js";
import { balances, drawerOuts, loanViews, mine, overview, startOf, statement } from "./balances.js";

export const SLOW = { timeout: 60_000 };
/** Changes of one shop's accounts happen one after the other: a balance is read and then written from. */
export const lockAccounts = async (tx: Tx, tenantId: string): Promise<void> => void (await tx.$queryRaw`select pg_advisory_xact_lock(hashtextextended(${`accounts:${tenantId}`}, 0))::text`);

const load = (tx: Tx, where: object) => tx.moneyAccount.findMany({ where, include: { methods: { where: { untilAt: null }, select: { method: true } }, _count: { select: { entries: true } } }, orderBy: { createdAt: "asc" } });
export type AccountRow = Awaited<ReturnType<typeof load>>[number];
export async function oneAccount(tx: Tx, who: Who, id: string): Promise<AccountRow> {
  const [a] = await load(tx, { id, ...mine(who) });
  if (!a) throw new AppError("not_found", "Account not found.");
  return a;
}
/** Branches whose cash goes into this account now. */
export async function cashBranches(tx: Tx, accountId: string): Promise<string[]> {
  const links = await tx.accountMethod.findMany({ where: { method: "cash", untilAt: null } });
  const own = new Map(links.filter((l) => l.branchId).map((l) => [l.branchId!, l.accountId])), shop = links.find((l) => !l.branchId)?.accountId;
  return (await tx.branch.findMany({ select: { id: true } })).filter((b) => (own.get(b.id) ?? shop) === accountId).map((b) => b.id);
}

/** Where the shop keeps its money. No balance is stored anywhere: see balances.ts and the cash rule in @devengine/core/accounts. */
@Injectable()
export class AccountsService {
  constructor(@Inject(TenantDb) private readonly db: TenantDb) {}

  all(who: Who): Promise<AccountsView> {
    return this.db.run(async (tx) => {
      const found = await load(tx, mine(who)), b = await balances(tx), accounts: AccountView[] = [];
      let openDrawers = 0;
      for (const a of found) {
        const open = a.methods.some((m) => m.method === "cash") ? await findSessions(tx, { status: "open", branchId: { in: await cashBranches(tx, a.id) } }) : [];
        let inDrawers: number | null = null;
        if (open.length && who.can("cash.view_expected")) { inDrawers = 0; for (const s of open) inDrawers += (await sessionFigures(tx, s)).expected; }
        openDrawers += open.length;
        accounts.push(view(a, b.of.get(a.id) ?? 0, inDrawers));
      }
      const ids = found.map((a) => a.id);
      return {
        accounts, total: accounts.reduce((s, a) => s + a.balance, 0), unlinked: b.unlinked.filter((u) => !who.branchIds || (u.branchId && who.branchIds.includes(u.branchId))), drawerOuts: await drawerOuts(tx, ids), loans: await loanViews(tx, who.branchIds ? ids : null), openDrawers,
      };
    }, SLOW);
  }

  statement(who: Who, id: string, q: StatementQuery): Promise<StatementPage> {
    return this.db.run(async (tx) => statement(tx, await oneAccount(tx, who, id), q), SLOW);
  }

  overview(who: Who): Promise<BalanceOverviewView> {
    if (who.branchIds) throw new AppError("forbidden", "This is for people who work at every branch.", { reason: "branch_scope" });
    return this.db.run(async (tx) => ({ ...(await overview(tx)), at: new Date().toISOString() }), SLOW);
  }

  save(who: Who, i: AccountInput, id?: string): Promise<AccountView> {
    if (i.startDay > dhakaDay(new Date())) throw new AppError("validation_failed", "The start day can't be in the future.", [{ path: "startDay", message: "future" }]);
    return this.db.run(async (tx) => {
      await lockAccounts(tx, who.tenantId);
      const startDay = new Date(`${i.startDay}T00:00:00Z`);
      let account = id ? await oneAccount(tx, who, id) : null;
      if (account) {
        if (account.archivedAt) throw new AppError("validation_failed", "This account is closed. Open it again first.", { reason: "archived" });
        if (i.branchId !== account.branchId) throw new AppError("validation_failed", "An account stays with its branch. Open a new one for another branch.", [{ path: "branchId", message: "fixed" }]);
        const moved = BigInt(i.opening) !== account.opening || startDay.getTime() !== account.startDay.getTime();
        if (moved && account._count.entries) throw new AppError("validation_failed", "This account has entries already. Correct its balance instead of its opening.", [{ path: "opening", message: "used" }]);
        await tx.moneyAccount.update({ where: { id }, data: { kind: i.kind, name: i.name, digits: i.digits, opening: BigInt(i.opening), startDay } });
        if (startDay.getTime() !== account.startDay.getTime()) await this.moveStart(tx, account, startOf(startDay));
      } else {
        if (i.branchId) await assertBranches(tx, who, [i.branchId]);
        else if (who.branchIds) throw new AppError("forbidden", "Pick one of your branches.", { reason: "branch_scope" });
        id = newId();
        await tx.moneyAccount.create({ data: { id, tenantId: who.tenantId, kind: i.kind, name: i.name, digits: i.digits, branchId: i.branchId, opening: BigInt(i.opening), startDay, byId: who.userId, byName: who.name } });
      }
      account = await oneAccount(tx, who, id!);
      await this.link(tx, who, account, [...new Set<string>(i.methods)]);
      await auditAs(tx, who, "account.save", `account:${id}`, { name: i.name, kind: i.kind, opening: i.opening, startDay: i.startDay, methods: i.methods });
      return this.one(tx, who, id!);
    }, SLOW);
  }

  archive(who: Who, id: string, archived: boolean): Promise<AccountView> {
    return this.db.run(async (tx) => {
      await lockAccounts(tx, who.tenantId);
      const a = await oneAccount(tx, who, id);
      if (!!a.archivedAt === archived) return this.one(tx, who, id);
      if (archived && a._count.entries && (await balances(tx)).of.get(id)) throw new AppError("validation_failed", "There is still money in it. Transfer it to another account or correct the balance to zero first.", { reason: "not_empty" });
      if (archived) await this.link(tx, who, a, []);
      // Nothing was ever written in it: it was a mistake, and its opening balance goes with it.
      await tx.moneyAccount.update({ where: { id }, data: { archivedAt: archived ? new Date() : null, ...(archived && !a._count.entries ? { opening: 0n } : {}) } });
      await auditAs(tx, who, archived ? "account.close" : "account.reopen", `account:${id}`, { name: a.name });
      return this.one(tx, who, id);
    }, SLOW);
  }

  /**
   * Which methods go into the account. Money already counted stays where it is: a method that moves ends at its old
   * account now and starts here now. Only an account nobody has written in yet (still being set up) is undone from its start.
   */
  private async link(tx: Tx, who: Who, a: AccountRow, methods: string[]): Promise<void> {
    const now = new Date(), open = await tx.accountMethod.findMany({ where: { untilAt: null, OR: [{ accountId: a.id }, { branchId: a.branchId }] }, include: { account: { include: { _count: { select: { entries: true } } } } } });
    const end = (l: (typeof open)[number]) => tx.accountMethod.update({ where: { id: l.id }, data: { untilAt: l.account._count.entries && l.fromAt < now ? now : l.fromAt } });
    for (const l of open) if (l.accountId === a.id && !methods.includes(l.method)) await end(l);
    for (const method of methods) {
      if (open.some((l) => l.accountId === a.id && l.method === method)) continue;
      const other = open.find((l) => l.accountId !== a.id && l.method === method);
      if (other && who.branchIds && !a.branchId) throw new AppError("forbidden", "This method belongs to the whole shop's account.", { reason: "branch_scope" });
      if (other) await end(other);
      const before = await tx.accountMethod.findMany({ where: { method, branchId: a.branchId, untilAt: { not: null } }, orderBy: [{ untilAt: "desc" }, { fromAt: "desc" }] });
      const last = before.find((l) => l.untilAt! > l.fromAt);
      if (last?.accountId === a.id) { await tx.accountMethod.update({ where: { id: last.id }, data: { untilAt: null } }); continue; }
      let fromAt = startOf(a.startDay);
      if (last && last.untilAt! > fromAt) fromAt = last.untilAt!;
      // A branch that used the whole shop's account until now leaves it from here on.
      const shared = a.branchId ? await tx.accountMethod.findFirst({ where: { method, branchId: null, untilAt: null }, include: { account: { include: { _count: { select: { entries: true } } } } } }) : null;
      if (shared?.account._count.entries && now > fromAt) fromAt = now;
      await tx.accountMethod.create({ data: { id: newId(), tenantId: who.tenantId, accountId: a.id, method, branchId: a.branchId, fromAt } });
    }
  }

  /** The start day of an account still being set up changed: its links follow, but never into another account's time. */
  private async moveStart(tx: Tx, a: AccountRow, start: Date): Promise<void> {
    for (const l of await tx.accountMethod.findMany({ where: { accountId: a.id, untilAt: null } })) {
      const last = (await tx.accountMethod.findMany({ where: { method: l.method, branchId: l.branchId, id: { not: l.id }, untilAt: { not: null } }, orderBy: { untilAt: "desc" } })).find((x) => x.untilAt! > x.fromAt);
      await tx.accountMethod.update({ where: { id: l.id }, data: { fromAt: last && last.untilAt! > start ? last.untilAt! : start } });
    }
  }

  private async one(tx: Tx, who: Who, id: string): Promise<AccountView> {
    return view(await oneAccount(tx, who, id), (await balances(tx)).of.get(id) ?? 0, null);
  }
}

const view = (a: AccountRow, balance: number, inDrawers: number | null): AccountView => ({
  id: a.id, kind: a.kind as AccountView["kind"], name: a.name, digits: a.digits, branchId: a.branchId, opening: Number(a.opening), startDay: a.startDay.toISOString().slice(0, 10), methods: a.methods.map((m) => m.method), archivedAt: a.archivedAt?.toISOString() ?? null,
  balance, inDrawers, used: a._count.entries > 0,
});

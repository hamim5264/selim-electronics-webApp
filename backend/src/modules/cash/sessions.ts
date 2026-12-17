import { summarizeSession, type CashMoveReason, type SessionSummary } from "@devengine/core/cash";
import type { CashMoveView, SessionView } from "@devengine/contracts/cash";
import { AppError } from "../../common/errors/app-error.js";
import type { Tx } from "../../db/tenant-db.js";
import { assertBranches, type Who } from "../tenancy/who.js";

const WITH = { moves: { orderBy: { id: "asc" as const } } };
export const findSessions = (tx: Tx, where: object, take = 200) => tx.registerSession.findMany({ where, include: WITH, orderBy: { id: "desc" }, take });
export type SessionRow = Awaited<ReturnType<typeof findSessions>>[number];

type Locked = { id: string; branch_id: string; register_id: string; status: string };
/**
 * The drawer a sale, refund or void goes through. `share` lets sales run side by side but holds off closing
 * (which takes `update`) until they commit, so a closed session's figures are final.
 */
export async function lockSession(tx: Tx, id: string, mode: "share" | "update"): Promise<Locked> {
  const rows = mode === "share"
    ? await tx.$queryRaw<Locked[]>`select id, branch_id, register_id, status from register_sessions where id = ${id}::uuid for share`
    : await tx.$queryRaw<Locked[]>`select id, branch_id, register_id, status from register_sessions where id = ${id}::uuid for update`;
  if (!rows.length) throw new AppError("not_found", "Register session not found.");
  return rows[0];
}

/** An open drawer at a branch this person works at, for cash that isn't a sale: khata, gift cards, expenses, suppliers. */
export async function drawerFor(tx: Tx, who: Who, sessionId: string): Promise<Locked> {
  const s = await lockSession(tx, sessionId, "share");
  if (s.status !== "open") throw new AppError("validation_failed", "This register session is closed.", { reason: "session_closed" });
  await assertBranches(tx, who, [s.branch_id]);
  return s;
}

/** Cash can only leave a drawer it is in: the row lock makes two payments wait for each other. */
export async function takeFromDrawer(tx: Tx, who: Who, sessionId: string, amount: number): Promise<Locked> {
  const s = await lockSession(tx, sessionId, "update");
  await assertBranches(tx, who, [s.branch_id]);
  if (s.status !== "open") throw new AppError("validation_failed", "This register session is closed.", { reason: "session_closed" });
  const { expected } = await sessionFigures(tx, (await findSessions(tx, { id: sessionId }))[0]);
  if (amount > expected) throw new AppError("validation_failed", who.can("cash.view_expected") ? `The drawer should have only ৳${(expected / 100).toLocaleString("en-IN")}.` : "That's more than the drawer should have.", [{ path: "amount", message: "too much" }]);
  return s;
}

/** The open session at `registerId`, locked against closing; null when the register isn't open. */
export async function openSessionAt(tx: Tx, registerId: string): Promise<Locked | null> {
  const rows = await tx.$queryRaw<Locked[]>`select id, branch_id, register_id, status from register_sessions where register_id = ${registerId}::uuid and status = 'open' for share`;
  return rows[0] ?? null;
}

/** The figures of a session from the documents behind it (docs/phase-D §5.4).*/
export async function sessionFigures(tx: Tx, s: { id: string; float: bigint; moves: { kind: string; amount: bigint }[] }): Promise<SessionSummary> {
  const rows = await tx.sale.findMany({
    where: { OR: [{ sessionId: s.id }, { voidSessionId: s.id }] },
    select: { sessionId: true, voidSessionId: true, status: true, total: true, discountTotal: true, vatTotal: true, sdTotal: true, payments: { where: { kind: "payment" }, select: { method: true, amount: true } } },
  });
  const sale = (r: (typeof rows)[number]) => ({
    status: r.status, total: Number(r.total), discountTotal: Number(r.discountTotal), vatTotal: Number(r.vatTotal), sdTotal: Number(r.sdTotal), payments: r.payments.map((p) => ({ method: p.method, amount: Number(p.amount) })),
  });
  const returns = await tx.saleReturn.findMany({ where: { sessionId: s.id }, select: { total: true, refunds: { select: { method: true, amount: true } } } });
  const where = { sessionId: s.id };
  const khata = await tx.khataEntry.groupBy({ by: ["kind"], where, _sum: { amount: true } });
  const cards = await tx.giftCardTxn.aggregate({ where, _sum: { amount: true } });
  const spent = await tx.expense.aggregate({ where: { ...where, voidedAt: null }, _sum: { amount: true } });
  const suppliers = await tx.supplierEntry.groupBy({ by: ["kind"], where, _sum: { amount: true } });
  const of = (rows: { kind: string; _sum: { amount: bigint | null } }[], kind: string) => Number(rows.find((r) => r.kind === kind)?._sum.amount ?? 0);
  return summarizeSession({
    float: Number(s.float),
    collections: of(khata, "got") - of(khata, "gave"), giftCardCash: Number(cards._sum.amount ?? 0), expenses: Number(spent._sum.amount ?? 0), supplierPayments: of(suppliers, "payment") - of(suppliers, "bill"),
    sales: rows.filter((r) => r.sessionId === s.id).map(sale),
    voided: rows.filter((r) => r.voidSessionId === s.id).map(sale),
    returns: returns.map((r) => ({ total: Number(r.total), refunds: r.refunds.map((p) => ({ method: p.method, amount: -Number(p.amount) })) })),
    moves: s.moves.map((m) => ({ kind: m.kind, amount: Number(m.amount) })),
  });
}

export const moveView = (m: SessionRow["moves"][number]): CashMoveView => ({
  id: m.id, sessionId: m.sessionId, kind: m.kind as CashMoveView["kind"], reason: m.reason as CashMoveReason, amount: Number(m.amount), note: m.note ?? undefined, at: m.at.toISOString(), by: m.byName,
});
const num = (v: bigint | null) => (v === null ? null : Number(v));

/** With `figures`, an open session is added up now; a closed one always shows what was saved at closing. */
export async function sessionView(tx: Tx, who: Who, s: SessionRow, figures = false): Promise<SessionView> {
  const sees = who.can("cash.view_expected");
  const summary = s.status === "closed" ? (s.summary as SessionSummary | null) : figures && sees ? await sessionFigures(tx, s) : null;
  return {
    id: s.id, number: s.number, registerId: s.registerId, branchId: s.branchId, status: s.status as "open" | "closed", openedBy: s.openedByName, openedAt: s.openedAt.toISOString(), float: Number(s.float),
    floatDenoms: (s.floatDenoms as Record<string, number> | null) ?? undefined, closedBy: s.closedByName, closedAt: s.closedAt?.toISOString() ?? null, counted: num(s.counted),
    countedDenoms: (s.countedDenoms as Record<string, number> | null) ?? undefined, expected: sees ? (num(s.expected) ?? summary?.expected ?? null) : null, variance: sees ? num(s.variance) : null,
    note: s.note ?? undefined, heldDiscarded: s.heldDiscarded ?? undefined, summary: sees ? summary : null, moves: s.moves.map(moveView),
  };
}

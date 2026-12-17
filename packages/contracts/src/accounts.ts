import { z } from "zod";
import { ACCOUNT_KINDS, MONEY_METHODS, type BalanceOverview, type MoneySource } from "@devengine/core/accounts";
import { CursorQuery, DhakaDate, Id, Paisa } from "./common.ts";
import { Amount, ReasonInput, optText } from "./khata.ts";

/** Cash, bank and wallet accounts, and the money moves no other ledger knows. Balances are read live, never stored. */
const Method = z.enum(MONEY_METHODS);
export const AccountInput = z.object({
  kind: z.enum(ACCOUNT_KINDS), name: z.string().trim().min(1).max(80), digits: z.string().trim().max(12).regex(/^[\dA-Za-z-]*$/, "Letters and digits only").nullish().transform((v) => v || null),
  /** null: the whole shop */ branchId: Id.nullish().transform((v) => v ?? null),
  /** what was in it on the morning of startDay; below zero for an overdrawn bank account */ opening: Paisa.min(-100_000_000_000).max(100_000_000_000).default(0), startDay: DhakaDate,
  /** payment methods that go into it from now on. A method that was with another account leaves it */ methods: z.array(Method).max(MONEY_METHODS.length).default([]),
});
export type AccountInput = z.infer<typeof AccountInput>;
export type AccountView = {
  id: string; kind: (typeof ACCOUNT_KINDS)[number]; name: string; digits: string | null; branchId: string | null; opening: number; startDay: string; methods: string[]; archivedAt: string | null;
  balance: number; /** cash accounts: how much of it should be in open drawers right now */ inDrawers: number | null; /** has entries of its own: the opening can't change any more */ used: boolean;
};
/** Money by a method that belongs to no account. */
export type Unlinked = { method: string; branchId: string | null; amount: number; count: number };
/** Cash somebody took out of a drawer for the bank or the owner, not written down here yet. */
export type DrawerOut = { id: string; reason: "bank_deposit" | "owner_withdrawal"; amount: number; branchId: string; at: string; by: string; note: string | null };
export type LoanView = { id: string; number: string; direction: "taken" | "given"; party: string; phone: string | null; note: string | null; at: string; /** all of it, with later additions */ amount: number; back: number; left: number };
export type AccountsView = { accounts: AccountView[]; total: number; unlinked: Unlinked[]; drawerOuts: DrawerOut[]; loans: LoanView[]; /** open registers per cash account: it can't be corrected until they are closed */ openDrawers: number };

const Common = z.object({ accountId: Id, amount: Amount, date: DhakaDate.nullish(), note: optText(300) });
/** One entry (or group of entries) by what happened. */
export const EntryInput = z.discriminatedUnion("type", [
  Common.extend({ type: z.literal("transfer"), toId: Id, /** taken from the first account on top, booked once as an expense */ fee: Paisa.min(0).max(100_000_000).default(0), /** the drawer's own cash-out this is the record of */ cashMoveId: Id.nullish() }),
  Common.extend({ type: z.literal("income"), category: z.string().trim().min(1).max(60) }),
  Common.extend({ type: z.literal("capital") }),
  Common.extend({ type: z.literal("drawing"), cashMoveId: Id.nullish() }),
  /** a new loan, or more on one there is */ Common.extend({ type: z.literal("loan"), direction: z.enum(["taken", "given"]), loanId: Id.nullish(), party: optText(120), phone: optText(30) }),
  /** paying back a loan the shop took, or getting back one it gave. fee: interest or charge on top, an expense (only for a loan taken) */
  Common.extend({ type: z.literal("loan_back"), loanId: Id, fee: Paisa.min(0).max(10_000_000_000).default(0) }),
  /** sets the balance to what was counted; the difference is the entry */ z.object({ type: z.literal("correction"), accountId: Id, counted: Paisa.min(-100_000_000_000).max(100_000_000_000), reason: z.string().trim().min(3).max(300) }),
]);
export type EntryInput = z.infer<typeof EntryInput>;
export const EntryReverse = ReasonInput;
export type EntryReverse = z.infer<typeof EntryReverse>;
export type EntryDone = { number: string; groupId: string; amount: number };

export const StatementQuery = CursorQuery.extend({
  limit: z.coerce.number().int().min(1).max(5000).default(100), from: DhakaDate.optional(), to: DhakaDate.optional(), source: z.string().max(20).optional(), way: z.enum(["in", "out"]).optional(), q: z.string().trim().max(80).optional(),
});
export type StatementQuery = z.infer<typeof StatementQuery>;
export type StatementRow = {
  id: string; at: string; source: MoneySource; /** sale id, expense id, entry id… */ refId: string; /** invoice, expense or entry number */ doc: string; /** customer, supplier, category, note */ text: string | null; by: string; amount: number; balance: number;
  /** entries of the account: can it still be reversed, or was it */ entry: { groupId: string; reversed: boolean; reversal: boolean; reason: string | null } | null;
};
export type StatementPage = { items: StatementRow[]; nextCursor: string | null; /** first page only: of the whole period, all sources */ summary: { opening: number; into: number; out: number; closing: number } | null };
export type BalanceOverviewView = BalanceOverview & { at: string };

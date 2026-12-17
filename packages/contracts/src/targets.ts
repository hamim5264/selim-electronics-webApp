import { z } from "zod";
import type { TargetRule } from "@devengine/core/targets";
import { Id, Paisa } from "./common.ts";

/** Monthly targets and commission. Figures are read live from sales less returns. */
export const Month = z.string().regex(/^20\d{2}-(0[1-9]|1[0-2])$/, "YYYY-MM");
export const TargetQuery = z.object({ month: Month.optional() });
export type TargetQuery = z.infer<typeof TargetQuery>;
export const TargetInput = z.object({ memberId: Id, month: Month, target: Paisa.min(0).max(100_000_000_000), base: z.enum(["sales", "profit"]), rate: z.number().min(0).max(100).multipleOf(0.01), aboveOnly: z.boolean(), inPayroll: z.boolean() });
export type TargetInput = z.infer<typeof TargetInput>;
export type TargetRow = {
  memberId: string; name: string; avatar: string | null; owner: boolean; left: boolean; /** null: no target yet. since: the month it was set in */ rule: (TargetRule & { since: string }) | null;
  /** without VAT, less returns */ sales: number; invoices: number; returned: number; /** only for people who see profit */ profit: number | null; /** only for who sets targets or pay, and for oneself */ commission: number | null; pct: number | null;
};
/** locked: this month's payroll is final. */
export type TargetsView = { month: string; locked: boolean; rows: TargetRow[] };
export type MyTarget = { month: string; row: TargetRow | null };

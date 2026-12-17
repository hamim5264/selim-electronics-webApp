import { z } from "zod";

/** Super Admin → Database: the tables themselves, for an owner of DevEngine. Values travel as text, the way the database writes them. */

/** `shop`: rows are only seen one shop at a time. `closed`: never shown. */
export type TableScope = "all" | "shop" | "closed";
export type TableSummary = {
  name: string; group: string; scope: TableScope; rows: number; bytes: number; indexBytes: number;
  /** why rows can't be changed; null: they can */
  locked: string | null;
  /** what can be changed: everything, some of it (the table says what), nothing */
  changes: "all" | "some" | "none";
};
export type DatabaseDay = { day: string; bytes: number; rows: number };
export type SlowQuery = { query: string; calls: number; meanMs: number; totalMs: number };
export type DatabaseOverview = {
  bytes: number; version: string; connections: { used: number; max: number };
  /** reads answered from memory, in percent; null before anything was read */
  cacheHitPct: number | null;
  since: string | null; inserted: number; updated: number; deleted: number; deadlocks: number;
  tables: TableSummary[]; days: DatabaseDay[]; slow: SlowQuery[];
  links: { from: string; to: string }[];
};

export type ColumnKind = "text" | "number" | "money" | "bool" | "date" | "time" | "json" | "list" | "uuid";
export type TableColumn = {
  name: string; type: string; kind: ColumnKind; nullable: boolean; default: string | null; key: boolean;
  /** never leaves the server */
  secret: boolean;
  /** may be changed; a new row may set more than that */
  edit: boolean; add: boolean;
  /** the values this column takes, when the database knows them */
  choices: string[] | null;
  ref: { table: string; column: string } | null;
};
export type TableView = {
  name: string; group: string; scope: TableScope; rows: number; bytes: number; indexBytes: number;
  columns: TableColumn[]; key: string[];
  can: { add: boolean; edit: boolean; delete: boolean };
  /** why not, and what to mind when changing */
  locked: string | null; warning: string | null;
  /** the screen that does this properly */
  screen: string | null;
  indexes: { name: string; definition: string; bytes: number; uses: number }[]; checks: string[];
  usedBy: { table: string; column: string; onDelete: "refuse" | "delete" | "empty" }[];
  days: DatabaseDay[];
};

const Name = z.string().regex(/^[a-z_][a-z0-9_]{0,62}$/);
export const TableName = Name;
export const FILTER_OPS = ["is", "not", "contains", "more", "less", "empty", "filled"] as const;
export const RowFilter = z.object({ column: Name, op: z.enum(FILTER_OPS), value: z.string().max(200).default("") });
export type RowFilter = z.infer<typeof RowFilter>;
const Where = { shop: z.uuid().nullable().default(null), q: z.string().trim().max(100).default(""), filters: z.array(RowFilter).max(10).default([]) };
export const RowsInput = z.object({ ...Where, sort: Name.nullable().default(null), desc: z.boolean().default(true), page: z.number().int().min(0).max(100_000).default(0) });
export type RowsInput = z.input<typeof RowsInput>;
export const PAGE_ROWS = 50;
/** `total` stops counting at 10,000. */
export type RowsPage = { columns: string[]; rows: { key: string[] | null; shop: string | null; cells: (string | null)[] }[]; total: number; more: boolean };

const Key = z.array(z.string().max(500)).min(1).max(8);
export const RowInput = z.object({ shop: z.uuid().nullable().default(null), key: Key });
export type RowInput = z.input<typeof RowInput>;
export type RowView = {
  key: string[]; shop: string | null; values: Record<string, string | null>;
  /** what a link's other end is called */
  names: Record<string, string>;
  /** rows elsewhere that point here; counted to 1,000 */
  usedBy: { table: string; column: string; value: string; rows: number; onDelete: "refuse" | "delete" | "empty" }[];
};

/** `key` null: a new row. `before`: what the form showed for the changed columns, so nobody's newer change is lost. */
export const SaveRowInput = z.object({
  shop: z.uuid().nullable().default(null), key: Key.nullable(), values: z.record(Name, z.string().max(200_000).nullable()), before: z.record(Name, z.string().max(200_000).nullable()).default({}),
});
export type SaveRowInput = z.input<typeof SaveRowInput>;
export const DeleteRowsInput = z.object({ shop: z.uuid().nullable().default(null), keys: z.array(Key).min(1).max(100) });
export type DeleteRowsInput = z.input<typeof DeleteRowsInput>;
export const ExportRowsInput = z.object({ ...Where, format: z.enum(["csv", "json"]) });
export type ExportRowsInput = z.input<typeof ExportRowsInput>;
export const EXPORT_ROWS = 100_000;

export const UnlockInput = z.object({ password: z.string().min(1).max(200), reason: z.string().trim().min(10, "Write a few words about why.").max(300) });
export type UnlockInput = z.infer<typeof UnlockInput>;
/** `key` goes with every call that shows or changes rows, as x-database-key. */
export type Unlocked = { key: string; until: string };
export const DATABASE_KEY_HEADER = "x-database-key";

import { Prisma } from "../generated/prisma/client.js";
import type { Tx } from "./tenant-db.js";

// Everything a shop stored, table by table, for the copy its owner gets before it is deleted. It runs in the shop's
// own scope, so row-level security gives its rows and nobody else's. New tables are found by themselves.

/** Keys of other companies, sign-ins, links that open something, work that passes by, and DevEngine's own notes on tickets. */
const NEVER = new Set([
  "tenant_secrets", "payment_gateways", "payment_sessions", "courier_accounts", "webhook_events", "push_tokens", "store_sessions", "share_links", "devices", "invitations", "approvals",
  "idempotency_keys", "export_jobs", "audit_log", "support_sessions", "support_tickets", "support_messages", "tenant_overrides", "shop_activity",
  "api_keys", "webhook_endpoints", "webhook_deliveries", "data_import_rows",
]);
/** Columns that hold a secret, in any table. */
const SECRET = /(^|_)(hash|token|tokens|secret|secrets|password|enc|otp|pin|key_enc|credentials)(_|$)/;
const NAME = /^[a-z_][a-z0-9_]*$/;

export type ShopTable = { name: string; columns: string[] };

export async function shopTables(tx: Tx): Promise<ShopTable[]> {
  const rows = await tx.$queryRaw<{ tbl: string; col: string }[]>`
    select c.relname::text as tbl, a.attname::text as col
      from pg_class c join pg_namespace n on n.oid = c.relnamespace join pg_attribute a on a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped
     where n.nspname = 'public' and c.relkind in ('r', 'p') and has_table_privilege(c.oid, 'select')
       and exists (select 1 from pg_attribute t where t.attrelid = c.oid and t.attname = 'tenant_id' and not t.attisdropped)
     order by c.relname, a.attnum`;
  const tables = new Map<string, string[]>();
  for (const r of rows) {
    if (NEVER.has(r.tbl) || r.col === "tenant_id" || SECRET.test(r.col) || !NAME.test(r.tbl) || !NAME.test(r.col)) continue;
    tables.set(r.tbl, [...(tables.get(r.tbl) ?? []), r.col]);
  }
  return [...tables].map(([name, columns]) => ({ name, columns }));
}

/** The rows of one table as text, some thousands at a time. Names come from the database's own catalogue, checked above. */
export async function* shopRows(tx: Tx, tenantId: string, t: ShopTable, size = 2000): AsyncGenerator<(string | null)[][]> {
  const list = Prisma.raw(t.columns.map((c) => `"${c}"::text`).join(", ")), table = Prisma.raw(`"${t.name}"`);
  await tx.$executeRaw`declare shop_rows no scroll cursor for select array[${list}] as r from public.${table} where tenant_id = ${Prisma.raw(`'${tenantId}'`)}::uuid`;
  try {
    for (;;) {
      const rows = await tx.$queryRaw<{ r: (string | null)[] }[]>`fetch forward ${Prisma.raw(String(Math.trunc(size)))} from shop_rows`;
      if (!rows.length) return;
      yield rows.map((x) => x.r);
      if (rows.length < size) return;
    }
  } finally {
    await tx.$executeRaw`close shop_rows`;
  }
}

/** erase_shop(): checks for itself that the shop is closed and its deletion is due. Returns how many rows went. */
export async function eraseShop(tx: Tx, tenantId: string): Promise<number> {
  const [{ n }] = await tx.$queryRaw<{ n: bigint }[]>`select erase_shop(${tenantId}::uuid) as n`;
  return Number(n);
}

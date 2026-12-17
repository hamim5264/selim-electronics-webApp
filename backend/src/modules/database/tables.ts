// The shape of the tables, read from the database's own catalogue. Every name used in a query comes from here.
import type { ColumnKind, TableScope, TableView } from "@devengine/contracts/database";
import type { Tx } from "../../db/tenant-db.js";
import { CLOSED, HISTORY, isSecret, kindOf, ruleOf, type Act } from "./table-rules.js";

export type Col = { name: string; type: string; kind: ColumnKind; nullable: boolean; default: string | null; key: boolean; secret: boolean; edit: boolean; add: boolean; choices: string[] | null; ref: { table: string; column: string } | null };
/** `to`: the column here that the other table points to. */
export type UsedBy = TableView["usedBy"][number] & { to: string };
export type Table = { name: string; scope: TableScope; hasTenant: boolean; columns: Col[]; key: string[]; can: Record<Act, boolean>; locked: string | null; usedBy: UsedBy[]; checks: string[] };


export async function scopes(tx: Tx): Promise<Map<string, { scope: TableScope; changes: boolean }>> {
  const rows = await tx.$queryRaw<{ name: string; tenant: boolean; open: boolean; upd: boolean }[]>`
    select c.relname::text as name, has_table_privilege(c.oid, 'update') as upd,
           exists (select 1 from pg_attribute a where a.attrelid = c.oid and a.attname = 'tenant_id' and not a.attisdropped) as tenant,
           exists (select 1 from pg_policy p where p.polrelid = c.oid and p.polname in ('platform_all', 'platform_read')) as open
      from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind = 'r'`;
  return new Map(rows.map((r) => [r.name, { scope: CLOSED.has(r.name) ? "closed" : r.tenant && !r.open ? "shop" : "all", changes: r.upd }]));
}

/** Whether rows can be changed, and the reason when not. */
export function lockOf(name: string, changes: boolean): { can: Record<Act, boolean>; why: string | null } {
  const rule = ruleOf(name), may = (a: Act) => changes && (!rule.only || rule.only.includes(a));
  const can = { add: may("add"), edit: may("edit"), delete: may("delete") };
  return { can, why: can.add && can.edit && can.delete ? null : changes ? (rule.why ?? null) : HISTORY };
}

const choicesIn = (checks: string[], column: string): string[] | null => {
  for (const c of checks) {
    const m = new RegExp(`\\(${column} = ANY \\(ARRAY\\[([^\\]]+)\\]`).exec(c);
    if (m) return [...m[1].matchAll(/'((?:[^']|'')*)'::text/g)].map((x) => x[1].replace(/''/g, "'"));
  }
  return null;
};

export async function readTable(tx: Tx, name: string): Promise<Table | null> {
  const known = (await scopes(tx)).get(name);
  if (!known || known.scope === "closed") return null;
  const cols = await tx.$queryRaw<{ name: string; type: string; nullable: boolean; def: string | null; generated: boolean; pk: number | null }[]>`
    select a.attname::text as name, format_type(a.atttypid, a.atttypmod) as type, not a.attnotnull as nullable, pg_get_expr(d.adbin, d.adrelid) as def, a.attgenerated <> '' as generated,
           (select x.ord::int from pg_index i cross join unnest(i.indkey::int2[]) with ordinality x(att, ord) where i.indrelid = a.attrelid and i.indisprimary and x.att = a.attnum) as pk
      from pg_attribute a left join pg_attrdef d on d.adrelid = a.attrelid and d.adnum = a.attnum
     where a.attrelid = ('public.' || quote_ident(${name}))::regclass and a.attnum > 0 and not a.attisdropped order by a.attnum`;
  // A link of two columns is a shop's own link: (tenant_id, product_id). What matters is the other column.
  const links = await tx.$queryRaw<{ src: string; col: string; dst: string; dstcol: string; del: string }[]>`
    select s.relname::text as src, a.attname::text as col, t.relname::text as dst, b.attname::text as dstcol, k.confdeltype::text as del
      from pg_constraint k join pg_class s on s.oid = k.conrelid join pg_class t on t.oid = k.confrelid
      join pg_attribute a on a.attrelid = s.oid and a.attnum = k.conkey[array_length(k.conkey, 1)] join pg_attribute b on b.attrelid = t.oid and b.attnum = k.confkey[array_length(k.confkey, 1)]
     where k.contype = 'f' and k.connamespace = 'public'::regnamespace and (s.relname = ${name} or t.relname = ${name}) order by s.relname, a.attname`;
  const checks = (await tx.$queryRaw<{ def: string }[]>`select pg_get_constraintdef(oid) as def from pg_constraint where contype = 'c' and conrelid = ('public.' || quote_ident(${name}))::regclass order by conname`).map((c) => c.def);
  const hasTenant = cols.some((c) => c.name === "tenant_id"), { can, why } = lockOf(name, known.changes), allow = ruleOf(name).edit;
  const key = cols.filter((c) => c.pk !== null).sort((a, b) => a.pk! - b.pk!).map((c) => c.name), opaque = key.some((k) => isSecret(name, k));
  const columns = cols.map((c): Col => {
    const secret = isSecret(name, c.name), own = c.name === "tenant_id" || c.name === "updated_at" || c.name === "search_text" || c.name === "version" || c.generated;
    const ref = links.find((l) => l.src === name && l.col === c.name);
    return {
      name: c.name, type: c.type, kind: kindOf(c.type, c.name), nullable: c.nullable, default: c.def, key: c.pk !== null, secret,
      edit: can.edit && !secret && !own && c.pk === null && c.name !== "created_at" && (!allow || allow.includes(c.name)), add: can.add && !secret && !own,
      choices: choicesIn(checks, c.name), ref: ref ? { table: ref.dst, column: ref.dstcol } : null,
    };
  });
  // Without its whole key a row can't be named, and the key of these tables is a secret. A required secret can't be typed.
  if (opaque) can.edit = can.delete = can.add = false;
  if (columns.some((c) => c.secret && !c.nullable && c.default === null)) can.add = false;
  return {
    name, scope: known.scope, hasTenant, columns, key: opaque ? [] : key, can, checks, locked: opaque ? "The key of these rows is a secret, so they can only be counted and read." : can.add && can.edit && can.delete ? null : why,
    usedBy: links.filter((l) => l.dst === name).map((l) => ({ table: l.src, column: l.col, to: l.dstcol, onDelete: l.del === "c" ? "delete" : l.del === "n" ? "empty" : "refuse" })),
  };
}

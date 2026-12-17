// Reading and writing rows of any table. Names are the catalogue's (tables.ts); every value is a parameter.
import { PAGE_ROWS, type RowFilter, type RowsPage, type RowView } from "@devengine/contracts/database";
import { searchText } from "@devengine/core/stock";
import { AppError } from "../../common/errors/app-error.js";
import { newId } from "../../common/ids.js";
import { ident, int, joinSql, typeName } from "../../db/data-db.js";
import { sql, type Sql } from "../../db/sql.js";
import type { Tx } from "../../db/tenant-db.js";
import type { Col, Table } from "./tables.js";

const CELL = 160;
const bad = (path: string, message: string) => new AppError("validation_failed", message, [{ path, message }]);

/** A value as text: the same text goes back in when it is saved. A secret only says that it is there. */
const asText = (c: Col, of = sql`t`): Sql => {
  const x = sql`${of}.${ident(c.name)}`;
  if (c.secret) return sql`case when ${x} is null then null else '' end`;
  return c.kind === "json" ? sql`${x}::text` : c.kind === "list" ? sql`to_jsonb(${x})::text` : sql`to_jsonb(${x}) #>> '{}'`;
};
const asValue = (c: Col, v: string | null): Sql => {
  const type = typeName(c.type);
  if (v === null) return sql`null::${type}`;
  if (c.kind === "list") return sql`(select coalesce(array_agg(x.v::${typeName(c.type.slice(0, -2))} order by x.n), '{}') from jsonb_array_elements_text(${v}::text::jsonb) with ordinality x(v, n))`;
  return sql`(${v}::text)::${type}`;
};
const column = (t: Table, name: string): Col => {
  const c = t.columns.find((x) => x.name === name);
  if (!c || c.secret) throw bad("column", `There is no column "${name}" to use here.`);
  return c;
};
const like = (s: string) => `%${s.replace(/[\\%_]/g, "\\$&")}%`;

/** Which rows: the open shop, the search box and the filters together. */
export function where(t: Table, shop: string | null, q: string, filters: RowFilter[]): Sql {
  const and: Sql[] = [sql`true`];
  if (shop && t.hasTenant) and.push(sql`t."tenant_id" = ${shop}::uuid`);
  if (q) {
    const or = t.columns.filter((c) => !c.secret).flatMap((c): Sql[] => (c.kind === "text" ? [sql`t.${ident(c.name)} ilike ${like(q)}`] : c.kind === "uuid" && /^[0-9a-f-]{8,36}$/i.test(q) ? [sql`t.${ident(c.name)}::text like ${`${q.toLowerCase()}%`}`] : c.kind === "number" || c.kind === "money" ? (/^-?\d{1,15}$/.test(q) ? [sql`t.${ident(c.name)} = ${q}::text::numeric`] : []) : []));
    and.push(or.length ? sql`(${joinSql(or, " or ")})` : sql`false`);
  }
  for (const f of filters) {
    const c = column(t, f.column), x = sql`t.${ident(c.name)}`;
    if (f.op === "empty") and.push(sql`${x} is null`);
    else if (f.op === "filled") and.push(sql`${x} is not null`);
    else if (f.op === "contains" || c.kind === "json" || c.kind === "list") and.push(sql`${asText(c)} ilike ${like(f.value)}`);
    else if (f.op === "is") and.push(sql`${x} = ${asValue(c, f.value)}`);
    else if (f.op === "not") and.push(sql`${x} is distinct from ${asValue(c, f.value)}`);
    else and.push(f.op === "more" ? sql`${x} > ${asValue(c, f.value)}` : sql`${x} < ${asValue(c, f.value)}`);
  }
  return joinSql(and, " and ");
}

const keyText = (t: Table): Sql => (t.key.length ? sql`array[${joinSql(t.key.map((k) => asText(t.columns.find((c) => c.name === k)!)))}]::text[]` : sql`null::text[]`);
const COUNT_TO = 10_000;

/** Newest first, where the table knows when a row was made. */
const NEWEST = ["created_at", "at", "first_at", "submitted_at", "day", "requested_at", "updated_at"];
export async function page(tx: Tx, t: Table, shop: string | null, cond: Sql, sort: string | null, desc: boolean, n: number): Promise<RowsPage> {
  const by = sort ? column(t, sort).name : (NEWEST.find((c) => t.columns.some((x) => x.name === c)) ?? t.key[0]);
  const order = [...(by ? [sql`t.${ident(by)} ${desc ? sql`desc` : sql`asc`} nulls last`] : []), ...t.key.filter((k) => k !== by).map((k) => sql`t.${ident(k)} ${desc ? sql`desc` : sql`asc`}`)];
  const rows = await tx.$queryRaw<{ k: string[] | null; s: string | null; c: (string | null)[] }[]>`
    select ${keyText(t)} as k, ${t.hasTenant ? sql`t."tenant_id"::text` : sql`null::text`} as s, array[${joinSql(t.columns.map((c) => sql`left(${asText(c)}, ${int(CELL)})`))}]::text[] as c
      from public.${ident(t.name)} t where ${cond} ${order.length ? sql`order by ${joinSql(order)}` : sql``} limit ${int(PAGE_ROWS + 1)} offset ${int(n * PAGE_ROWS)}`;
  const [{ total }] = await tx.$queryRaw<{ total: bigint }[]>`select count(*) as total from (select 1 from public.${ident(t.name)} t where ${cond} limit ${int(COUNT_TO)}) x`;
  return { columns: t.columns.map((c) => c.name), rows: rows.slice(0, PAGE_ROWS).map((r) => ({ key: r.k, shop: r.s, cells: r.c })), total: Number(total), more: rows.length > PAGE_ROWS };
}

function byKey(t: Table, key: string[], shop: string | null): Sql {
  if (!t.key.length || key.length !== t.key.length) throw new AppError("not_found", "This row can't be opened.");
  const cond = t.key.map((k, i) => sql`t.${ident(k)} = ${asValue(t.columns.find((c) => c.name === k)!, key[i])}`);
  if (shop && t.hasTenant) cond.push(sql`t."tenant_id" = ${shop}::uuid`);
  return joinSql(cond, " and ");
}

export async function readRow(tx: Tx, t: Table, key: string[], shop: string | null, lock = false): Promise<Record<string, string | null> | null> {
  const [r] = await tx.$queryRaw<{ c: (string | null)[] }[]>`select array[${joinSql(t.columns.map((c) => asText(c)))}]::text[] as c from public.${ident(t.name)} t where ${byKey(t, key, shop)} ${lock ? sql`for update` : sql``}`;
  return r ? Object.fromEntries(t.columns.map((c, i) => [c.name, r.c[i]])) : null;
}

const NAMES = ["name_en", "name", "business_name", "number", "invoice_no", "order_no", "title_en", "title", "subject", "code", "hostname", "phone", "label"];
/** What the rows are called that this one points to. `read` gives a table, or null when it can't be seen. */
export async function namesOf(tx: Tx, t: Table, values: Record<string, string | null>, read: (name: string) => Promise<Table | null>): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  for (const c of t.columns) {
    const v = values[c.name], to = c.ref && v ? await read(c.ref.table) : null, label = to && NAMES.map((n) => to.columns.find((x) => x.name === n)).find((x) => x && !x.secret), at = to?.columns.find((x) => x.name === c.ref!.column);
    if (!to || !label || !at || !v) continue;
    const [r] = await tx.$queryRaw<{ n: string | null }[]>`select ${asText(label)} as n from public.${ident(to.name)} t where t.${ident(at.name)} = ${asValue(at, v)} limit 1`;
    if (r?.n) out[c.name] = r.n;
  }
  return out;
}

/** How many rows elsewhere point to this one. Only tables that can be seen now are counted. */
export async function pointing(tx: Tx, t: Table, values: Record<string, string | null>, visible: Set<string>): Promise<RowView["usedBy"]> {
  const list = t.usedBy.filter((u) => visible.has(u.table)).map((u) => ({ ...u, value: values[u.to] ?? "" })).filter((u) => u.value);
  if (!list.length) return [];
  const rows = await tx.$queryRaw<{ i: number; n: bigint }[]>`${joinSql(list.map((u, i) => sql`select ${int(i)} as i, count(*) as n from (select 1 from public.${ident(u.table)} x where x.${ident(u.column)} = ${asValue(t.columns.find((c) => c.name === u.to)!, u.value)} limit 1000) y`), " union all ")}`;
  return rows.filter((r) => r.n > 0n).map((r) => ({ table: list[r.i].table, column: list[r.i].column, onDelete: list[r.i].onDelete, value: list[r.i].value, rows: Number(r.n) })).sort((a, b) => b.rows - a.rows);
}

/** Text of columns as a form sends it: an empty field of a column that needs a value is a mistake, not an empty text. */
function check(c: Col, v: string | null): void {
  if (v === null) {
    if (!c.nullable) throw bad(c.name, `"${c.name}" can't be empty.`);
    return;
  }
  if (c.choices && !c.choices.includes(v)) throw bad(c.name, `"${c.name}" must be one of: ${c.choices.join(", ")}.`);
  if (c.kind === "json" || c.kind === "list") {
    let parsed: unknown;
    try {
      parsed = JSON.parse(v);
    } catch {
      throw bad(c.name, `"${c.name}" isn't valid JSON.`);
    }
    if (c.kind === "list" && (!Array.isArray(parsed) || parsed.some((x) => x === null || typeof x === "object"))) throw bad(c.name, `"${c.name}" is a list: write it as ["a", "b"].`);
  } else if (c.kind === "money" && !/^-?\d+$/.test(v)) throw bad(c.name, `"${c.name}" is in paisa: whole numbers only.`);
}

/** The words the shop's own search looks in, made the way the app makes them. */
const SEARCH: Record<string, string[]> = { products: ["name_en", "name_bn", "sku", "barcode"], customers: ["name_en", "name_bn", "phone"], orders: ["order_no", "name", "phone", "upazila", "district"] };
const words = (t: Table, row: Record<string, string | null>): Sql[] => (SEARCH[t.name] && t.columns.some((c) => c.name === "search_text") ? [sql`"search_text" = ${searchText(...SEARCH[t.name].map((c) => row[c]))}`] : []);

/** Changes one row. Returns the columns that really changed, with the old values. */
export async function update(tx: Tx, t: Table, key: string[], shop: string | null, values: Record<string, string | null>, before: Record<string, string | null>): Promise<{ changed: string[]; old: Record<string, string | null> }> {
  const old = await readRow(tx, t, key, shop, true);
  if (!old) throw new AppError("not_found", "This row is gone. Somebody may have deleted it.");
  const changed = Object.keys(values).filter((c) => values[c] !== old[c]);
  for (const name of changed) {
    const c = t.columns.find((x) => x.name === name);
    if (!c?.edit) throw bad(name, `"${name}" can't be changed here.`);
    if (name in before && before[name] !== old[name]) throw new AppError("version_conflict", `"${name}" was changed by somebody else a moment ago. Open the row again to see it.`);
    check(c, values[name]);
  }
  if (!changed.length) return { changed, old };
  const now = { ...old, ...values }, has = (n: string) => t.columns.some((c) => c.name === n);
  const set = [
    ...changed.map((n) => sql`${ident(n)} = ${asValue(t.columns.find((c) => c.name === n)!, values[n])}`), ...(has("updated_at") ? [sql`"updated_at" = now()`] : []),
    ...(t.columns.some((c) => c.name === "version" && c.type === "integer" && !c.key) ? [sql`"version" = t."version" + 1`] : []), ...words(t, now),
  ];
  await tx.$executeRaw`update public.${ident(t.name)} t set ${joinSql(set)} where ${byKey(t, key, shop)}`;
  return { changed, old };
}

/** Adds one row and returns its key. The id, the shop and the times are filled in. */
export async function insert(tx: Tx, t: Table, shop: string | null, values: Record<string, string | null>): Promise<string[]> {
  const row: Record<string, Sql> = {};
  for (const [name, v] of Object.entries(values)) {
    const c = t.columns.find((x) => x.name === name);
    if (!c?.add) throw bad(name, `"${name}" can't be set here.`);
    if (v === null && (c.default !== null || (c.name === "id" && c.kind === "uuid"))) continue; // the database fills it in
    check(c, v);
    row[name] = asValue(c, v);
  }
  for (const c of t.columns) {
    if (c.name === "tenant_id") row.tenant_id = sql`${shop}::uuid`;
    else if (c.name === "updated_at") row.updated_at = sql`now()`;
    else if (c.name === "id" && c.kind === "uuid" && !row.id) row.id = sql`${newId()}::uuid`;
    else if (c.name === "search_text") row.search_text = sql`${searchText(...(SEARCH[t.name] ?? []).map((x) => values[x]))}`;
    else if (!row[c.name] && !c.nullable && c.default === null) throw bad(c.name, `"${c.name}" needs a value.`);
  }
  const names = Object.keys(row);
  const [r] = await tx.$queryRaw<{ k: string[] }[]>`insert into public.${ident(t.name)} as t (${joinSql(names.map(ident))}) values (${joinSql(names.map((n) => row[n]))}) returning ${keyText(t)} as k`;
  return r.k;
}

export async function remove(tx: Tx, t: Table, key: string[]): Promise<void> {
  const [{ n }] = await tx.$queryRaw<{ n: bigint }[]>`select delete_row(${t.name}, ${key}::text[]) as n`;
  if (n !== 1n) throw new AppError("not_found", "A row is gone already. Nothing was deleted.");
}

/** Rows for a file, some thousands at a time, without the secrets. */
export async function* stream(tx: Tx, t: Table, cond: Sql, as: "csv" | "json", size = 2000): AsyncGenerator<(string | null)[][]> {
  const cols = t.columns.filter((c) => !c.secret);
  const what = as === "csv" ? sql`array[${joinSql(cols.map((c) => asText(c)))}]::text[]` : sql`array[(to_jsonb(t) - ${t.columns.filter((c) => c.secret).map((c) => c.name)}::text[])::text]`;
  // Page by page along the key, so a row that is added or removed meanwhile moves no other row in or out.
  const key = t.key.map((k) => t.columns.find((c) => c.name === k)!), order = key.length ? sql`order by ${joinSql(key.map((c) => sql`t.${ident(c.name)}`))}` : sql``;
  let last: string[] | null = null, at = 0;
  for (;;) {
    const next: Sql = last ? sql` and (${joinSql(key.map((c) => sql`t.${ident(c.name)}`))}) > (${joinSql(key.map((c, i) => asValue(c, last![i])))})` : sql``;
    const rows: { k: string[] | null; r: (string | null)[] }[] = await tx.$queryRaw`select ${keyText(t)} as k, ${what} as r from public.${ident(t.name)} t where ${cond}${next} ${order} limit ${int(size)} offset ${int(at)}`;
    if (rows.length) yield rows.map((x) => x.r);
    if (rows.length < size) return;
    last = rows[rows.length - 1].k;
    if (!last) at += size;
  }
}

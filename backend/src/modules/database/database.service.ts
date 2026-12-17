import { Inject, Injectable } from "@nestjs/common";
import { EXPORT_ROWS, type DatabaseOverview, type DeleteRowsInput, type ExportRowsInput, type RowInput, type RowsInput, type RowsPage, type RowView, type SaveRowInput, type TableView, type Unlocked, type UnlockInput } from "@devengine/contracts/database";
import { platformRoleCan } from "@devengine/core/platform/rules";
import { ClsService } from "nestjs-cls";
import type { z } from "zod";
import type { RequestContext } from "../../common/context/request-context.js";
import { csvLine } from "../../common/csv.js";
import { SecretBox } from "../../common/crypto/secretbox.js";
import { AppError } from "../../common/errors/app-error.js";
import { newId } from "../../common/ids.js";
import { RateLimiter } from "../../common/rate-limit.js";
import { Zip } from "../../common/zip.js";
import { ENV, type Env } from "../../config/env.js";
import { audit } from "../../db/audit.js";
import { DatabaseDays } from "../../db/database-days.js";
import { DataDb, dbRefusal, ident, int, joinSql } from "../../db/data-db.js";
import type { Tx } from "../../db/tenant-db.js";
import { RedisService } from "../../redis/redis.module.js";
import { AccountService } from "../platform-auth/account.service.js";
import { insert, namesOf, page, pointing, readRow, remove, stream, update, where } from "./rows.js";
import { CLOSED, groupOf, PLAIN_KINDS, ruleOf, WORD_COLUMN } from "./table-rules.js";
import { lockOf, readTable, scopes, type Table } from "./tables.js";

const ABOUT = "platform-database", OPEN_MS = 30 * 60_000;
const DAYS = 90;
type Pass = { id: string; sub: string; reason: string; until: number };
type In<T extends z.ZodType> = z.output<T>;
const said = (s: string) => s.replace(/_/g, " ");

/** Super Admin → Database (ADR-012): the tables themselves. Only an owner; rows only after the password was typed again. */
@Injectable()
export class DatabaseService {
  private readonly box: SecretBox;
  constructor(
    @Inject(DataDb) private readonly db: DataDb, @Inject(DatabaseDays) private readonly days: DatabaseDays, @Inject(AccountService) private readonly account: AccountService, @Inject(RedisService) private readonly redis: RedisService,
    @Inject(RateLimiter) private readonly limiter: RateLimiter, @Inject(ClsService) private readonly cls: ClsService<RequestContext>, @Inject(ENV) env: Env,
  ) {
    this.box = new SecretBox(env.APP_ENCRYPTION_KEY);
  }

  // ── sizes and use ─────────────────────────────────────────────────────────────────────
  async overview(): Promise<DatabaseOverview> {
    this.owner();
    await this.days.take();
    const [server, sizes, slow] = [await this.db.server(), await this.db.sizes(), await this.db.slow()];
    return this.db.run(null, async (tx) => {
      const shape = await scopes(tx);
      const links = await tx.$queryRaw<{ from: string; to: string }[]>`
        select distinct s.relname::text as "from", t.relname::text as "to" from pg_constraint k join pg_class s on s.oid = k.conrelid join pg_class t on t.oid = k.confrelid
         where k.contype = 'f' and k.connamespace = 'public'::regnamespace order by 1, 2`;
      const days = await tx.platformDatabaseDay.findMany({ orderBy: { day: "desc" }, take: DAYS });
      return {
        bytes: server.bytes, version: server.version, connections: { used: server.used, max: server.max }, cacheHitPct: server.cacheHitPct, since: server.since,
        inserted: server.inserted, updated: server.updated, deleted: server.deleted, deadlocks: server.deadlocks, slow, links,
        days: days.reverse().map((d) => ({ day: d.day.toISOString().slice(0, 10), bytes: Number(d.bytes), rows: Number(d.rows) })),
        tables: sizes.map((s) => {
          const t = shape.get(s.name)!, closed = t.scope === "closed", { can, why } = lockOf(s.name, t.changes), n = closed ? 0 : Number(can.add) + Number(can.edit) + Number(can.delete);
          return { ...s, group: groupOf(s.name), scope: t.scope, locked: closed ? "Keys of other companies. They are never shown." : why, changes: n === 3 ? "all" as const : n ? "some" as const : "none" as const };
        }),
      };
    }, { readOnly: true });
  }

  // ── one table ─────────────────────────────────────────────────────────────────────────
  async table(name: string): Promise<TableView> {
    this.owner();
    const size = (await this.db.sizes()).find((s) => s.name === name);
    return this.db.run(null, async (tx) => {
      const t = await this.open(tx, name), rule = ruleOf(name);
      const indexes = await tx.$queryRaw<{ name: string; definition: string; bytes: bigint; uses: bigint }[]>`
        select i.indexrelname::text as name, pg_get_indexdef(i.indexrelid) as definition, pg_relation_size(i.indexrelid) as bytes, i.idx_scan as uses
          from pg_stat_user_indexes i where i.relid = ('public.' || quote_ident(${name}))::regclass order by i.indexrelname`;
      const days = await tx.$queryRaw<{ day: string; b: number; r: number }[]>`
        select day::text as day, (tables -> ${name}::text ->> 0)::float8 as b, (tables -> ${name}::text ->> 1)::float8 as r from platform_database_days where tables ? ${name}::text order by day desc limit ${int(DAYS)}`;
      return {
        name, group: groupOf(name), scope: t.scope, rows: size?.rows ?? 0, bytes: size?.bytes ?? 0, indexBytes: size?.indexBytes ?? 0, columns: t.columns, key: t.key, can: t.can, locked: t.locked, warning: rule.warning ?? null, screen: rule.screen ?? null,
        indexes: indexes.map((i) => ({ name: i.name, definition: i.definition.replace(/^CREATE (UNIQUE )?INDEX \S+ ON \S+ USING /, "$1"), bytes: Number(i.bytes), uses: Number(i.uses) })), checks: t.checks.map((c) => c.replace(/^CHECK \((.*)\)$/s, "$1")),
        usedBy: t.usedBy.map((u) => ({ table: u.table, column: u.column, onDelete: u.onDelete })), days: days.reverse().map((d) => ({ day: d.day, bytes: d.b, rows: d.r })),
      };
    }, { readOnly: true });
  }

  // ── opening the rows ──────────────────────────────────────────────────────────────────
  /** The password once more, and why. What comes back opens rows for half an hour, for this person only. */
  async unlock(input: UnlockInput): Promise<Unlocked> {
    const me = this.owner();
    await this.account.confirmPassword(input.password);
    const pass: Pass = { id: newId(), sub: me, reason: input.reason, until: Date.now() + OPEN_MS };
    await this.db.run(null, (tx) => this.log(tx, null, "database.unlocked", "database", `Opened the database for 30 minutes: ${input.reason}`));
    return { key: this.box.seal(JSON.stringify(pass), ABOUT), until: new Date(pass.until).toISOString() };
  }

  private pass(key: string | undefined): Pass {
    const me = this.owner();
    let p: Pass | null = null;
    try {
      p = JSON.parse(this.box.open(key ?? "", ABOUT)) as Pass;
    } catch { /* below */ }
    if (!p || p.sub !== me || p.until < Date.now()) throw new AppError("forbidden", "Type your password again to open the rows.", { reason: "database_locked" });
    return p;
  }

  /** A shop's private rows: once in an opening it is written down, in the log of that shop. */
  private async noted(p: Pass, t: Table, shop: string | null): Promise<void> {
    const fresh = await this.redis.client.set(`dbseen:${p.id}:${t.name}:${shop ?? "-"}`, "1", "EX", OPEN_MS / 1000, "NX");
    if (fresh) await this.db.run(shop, (tx) => this.log(tx, shop, "database.viewed", `table:${t.name}`, `Looked at "${said(t.name)}" in the database: ${p.reason}`));
  }

  async rows(key: string | undefined, name: string, q: In<typeof RowsInput>): Promise<RowsPage> {
    const p = this.pass(key);
    const [t, out] = await this.said(() => this.db.run(q.shop, async (tx) => {
      const t = await this.open(tx, name, q.shop);
      return [t, await page(tx, t, q.shop, where(t, q.shop, q.q, q.filters), q.sort, q.desc, q.page)] as const;
    }, { readOnly: true, timeout: 12_000 }));
    await this.noted(p, t, q.shop);
    return out;
  }

  /** The words this column holds now, for the form. */
  async words(key: string | undefined, name: string, column: string, shop: string | null): Promise<string[]> {
    this.pass(key);
    return this.db.run(shop, async (tx) => {
      const t = await this.open(tx, name, shop), c = t.columns.find((x) => x.name === column);
      if (!c || c.secret || c.kind !== "text" || !WORD_COLUMN.test(c.name)) return [];
      return (await tx.$queryRaw<{ w: string }[]>`select distinct t.${ident(c.name)} as w from public.${ident(t.name)} t where t.${ident(c.name)} is not null order by 1 limit 30`).map((r) => r.w);
    }, { readOnly: true });
  }

  async row(key: string | undefined, name: string, input: In<typeof RowInput>): Promise<RowView> {
    const p = this.pass(key), shop = input.shop;
    const [t, view] = await this.said(() => this.db.run(shop, async (tx) => {
      const t = await this.open(tx, name, shop), values = await readRow(tx, t, input.key, shop);
      if (!values) throw new AppError("not_found", "This row is gone. Somebody may have deleted it.");
      const all = await scopes(tx), at = t.hasTenant ? values.tenant_id : null;
      const seen = new Set([...all].filter(([, s]) => s.scope === "all" || (s.scope === "shop" && shop)).map(([n]) => n));
      const names = await namesOf(tx, t, values, (n) => (seen.has(n) ? readTable(tx, n) : Promise.resolve(null)));
      return [t, { key: input.key, shop: at, values, names, usedBy: await pointing(tx, t, values, seen) }] as const;
    }, { readOnly: true }));
    await this.noted(p, t, shop);
    return view;
  }

  // ── changing ──────────────────────────────────────────────────────────────────────────
  async save(key: string | undefined, name: string, input: In<typeof SaveRowInput>): Promise<{ key: string[]; changed: string[] }> {
    const p = this.pass(key);
    return this.said(() => this.db.run(input.shop, async (tx) => {
      const t = await this.open(tx, name, input.shop, true);
      this.may(t, input.key ? "edit" : "add");
      if (!input.key) {
        const made = await insert(tx, t, input.shop, input.values);
        await this.log(tx, input.shop, "database.added", `table:${name}`, `Added a row to "${said(name)}": ${p.reason}`, { row: made });
        return { key: made, changed: Object.keys(input.values) };
      }
      const { changed, old } = await update(tx, t, input.key, input.shop, input.values, input.before);
      if (changed.length) {
        // Old and new only where the value can't be about a person (audit.ts).
        const values = Object.fromEntries(changed.map((n) => { const c = t.columns.find((x) => x.name === n)!; return [n, PLAIN_KINDS.has(c.kind) || c.choices ? { from: old[n], to: input.values[n] } : "changed"]; }));
        await this.log(tx, input.shop, "database.changed", `table:${name}`, `Changed ${changed.map(said).join(", ")} in "${said(name)}": ${p.reason}`, { row: input.key, values });
      }
      return { key: input.key, changed };
    }));
  }

  /** All of them or none. A row that others still point to stays. */
  async delete(key: string | undefined, name: string, input: In<typeof DeleteRowsInput>): Promise<{ deleted: number }> {
    const p = this.pass(key);
    return this.said(() => this.db.run(input.shop, async (tx) => {
      const t = await this.open(tx, name, input.shop, true), n = input.keys.length;
      this.may(t, "delete");
      for (const k of input.keys) await remove(tx, t, k);
      await this.log(tx, input.shop, "database.deleted", `table:${name}`, `Deleted ${n === 1 ? "a row" : `${n} rows`} from "${said(name)}": ${p.reason}`, { rows: input.keys });
      return { deleted: n };
    }), "delete");
  }

  // ── files ─────────────────────────────────────────────────────────────────────────────
  async export(key: string | undefined, name: string, q: In<typeof ExportRowsInput>): Promise<{ file: Buffer; type: string; name: string }> {
    const p = this.pass(key);
    await this.limiter.hit(`db-export:${p.sub}`, 60, 3600);
    return this.said(() => this.db.run(q.shop, async (tx) => {
      const t = await this.open(tx, name, q.shop), cond = where(t, q.shop, q.q, q.filters);
      const [{ n }] = await tx.$queryRaw<{ n: bigint }[]>`select count(*) as n from (select 1 from public.${ident(name)} t where ${cond} limit ${int(EXPORT_ROWS + 1)}) x`;
      if (n > BigInt(EXPORT_ROWS)) throw new AppError("validation_failed", "That is more than 100,000 rows. Filter them first, or download the whole database.");
      const out: string[] = [];
      for await (const part of lines(tx, t, cond, q.format)) out.push(part);
      await this.log(tx, q.shop, "database.exported", `table:${name}`, `Downloaded ${Number(n)} ${n === 1n ? "row" : "rows"} of "${said(name)}": ${p.reason}`);
      return { file: Buffer.from(out.join(""), "utf8"), type: q.format === "csv" ? "text/csv; charset=utf-8" : "application/json; charset=utf-8", name: `${name}.${q.format}` };
    }, { timeout: 120_000 }));
  }

  /** Every table that can be shown, as a ZIP of CSV files. Shop tables are read shop by shop, like everywhere. */
  async exportAll(key: string | undefined): Promise<Buffer> {
    const p = this.pass(key);
    await this.limiter.hit("db-export-all", 10, 3600, "The whole database was downloaded many times this hour. Try again later.");
    await this.db.run(null, (tx) => this.log(tx, null, "database.exported", "database", `Downloaded the whole database: ${p.reason}`));
    const { names, shops } = await this.db.run(null, async (tx) => ({ names: [...(await scopes(tx))].filter(([n, s]) => s.scope !== "closed" && !CLOSED.has(n)).sort(([a], [b]) => a.localeCompare(b)), shops: (await tx.tenant.findMany({ select: { id: true } })).map((s) => s.id) }), { readOnly: true });
    // The log of each shop says that a copy of its rows was made.
    for (const s of shops) await this.db.run(s, (tx) => this.log(tx, s, "database.exported", "database", `Downloaded the whole database with this shop in it: ${p.reason}`));
    const zip = new Zip(), db = this.db, long = { readOnly: true, timeout: 300_000 };
    for (const [name, { scope }] of names) {
      const parts: string[] = [];
      let table: Table | undefined; // the same for every shop, and slow to look up
      for (const shop of scope === "shop" ? shops : [null]) {
        await db.run(shop, async (tx) => {
          const t = (table ??= await this.open(tx, name, shop));
          for await (const part of lines(tx, t, where(t, shop, "", []), "csv", !parts.length)) parts.push(part);
        }, long);
      }
      await zip.add(`${groupOf(name)}/${name}.csv`, parts);
    }
    return zip.end();
  }

  // ── helpers ───────────────────────────────────────────────────────────────────────────
  private owner(): string {
    const me = this.cls.get("userId");
    if (!me || !platformRoleCan(this.cls.get("platformRole") ?? "", "database.manage")) throw new AppError("forbidden", "Only an owner of DevEngine can open the database.");
    return me;
  }

  /** The table, if it may be seen like this: a shop's private table needs its shop, and so does changing any row of a shop. */
  private async open(tx: Tx, name: string, shop?: string | null, change = false): Promise<Table> {
    const t = await readTable(tx, name);
    if (!t) throw new AppError("not_found", "There is no such table.");
    if (shop === null && (t.scope === "shop" || (change && t.hasTenant))) throw new AppError("validation_failed", "Choose a shop first. Its rows are private to it.", [{ path: "shop", message: "required" }]);
    if (shop && !(await tx.tenant.count({ where: { id: shop } }))) throw new AppError("not_found", "There is no such shop.");
    return t;
  }

  private may(t: Table, act: "add" | "edit" | "delete"): void {
    if (!t.can[act]) throw new AppError("forbidden", t.locked ?? "This can't be done in this table.");
  }

  /** The database's refusals in plain words. */
  private async said<T>(work: () => Promise<T>, act?: "delete"): Promise<T> {
    try {
      return await work();
    } catch (e) {
      if (e instanceof AppError) throw e;
      const r = dbRefusal(e);
      if (!r) throw e;
      const column = /column "(\w+)"/.exec(r.text)?.[1], table = /on table "(\w+)"\.?\s*$/.exec(r.text)?.[1], rule = /constraint "(\w+)"/.exec(r.text)?.[1];
      const no = (message: string) => new AppError("validation_failed", message, column ? [{ path: column, message }] : undefined);
      if (r.code === "23503" || r.code === "23001") throw no(act === "delete" ? `It is still used in "${said(table ?? "another table")}", so nothing was deleted. Delete those rows first, or fill in archived_at to hide it instead.` : "It points to a row that isn't there. Check the ids.");
      if (r.code === "23505") throw new AppError("already_exists", `Another row has the same value already${rule ? ` (${said(rule)})` : ""}.`);
      if (r.code === "23514") throw no(`The value breaks a rule of this table${rule ? ` (${said(rule)})` : ""}. The rules are under Structure.`);
      if (r.code === "23502") throw no(column ? `"${column}" needs a value.` : "A value is missing.");
      if (r.code.startsWith("22")) throw no("A value has the wrong form for its column, for example letters in a number or a date that doesn't exist.");
      if (r.code === "42501") throw new AppError("forbidden", "The database doesn't allow this for these rows.");
      if (r.code === "57014") throw new AppError("unavailable", "That took too long. Choose a filter to look at fewer rows.");
      if (r.code === "P0001") throw no("A rule of this table doesn't allow it. Finished papers stay as they are.");
      throw e;
    }
  }

  /** `summary` is "what was done: why"; the shop's name goes in between. */
  private async log(tx: Tx, tenantId: string | null, action: string, target: string, text: string, more: Record<string, unknown> = {}): Promise<void> {
    const shop = tenantId ? await tx.tenant.findUnique({ where: { id: tenantId }, select: { nameEn: true } }) : null, at = text.indexOf(": ");
    const summary = shop ? `${text.slice(0, at)} (${shop.nameEn})${text.slice(at)}` : text;
    await audit(tx, { tenantId, actorKind: "platform", actorId: this.cls.get("userId") ?? null, action, target, details: { summary, ...more } as never, requestId: this.cls.getId() });
  }
}

async function* lines(tx: Tx, t: Table, cond: ReturnType<typeof joinSql>, format: "csv" | "json", head = true): AsyncGenerator<string> {
  if (format === "csv") {
    if (head) yield `﻿${csvLine(t.columns.filter((c) => !c.secret).map((c) => c.name))}`;
    for await (const rows of stream(tx, t, cond, "csv")) yield rows.map((r) => csvLine(r)).join("");
    return;
  }
  let first = true;
  yield "[";
  for await (const rows of stream(tx, t, cond, "json")) {
    yield `${first ? "\n" : ",\n"}${rows.map((r) => r[0]).join(",\n")}`;
    first = false;
  }
  yield "\n]\n";
}

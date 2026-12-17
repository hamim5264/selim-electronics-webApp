import { Inject, Injectable } from "@nestjs/common";
import { ClsService } from "nestjs-cls";
import type { RequestContext } from "../common/context/request-context.js";
import { isUuid } from "../common/ids.js";
import { Prisma } from "../generated/prisma/client.js";
import { PrismaService } from "./prisma.service.js";
import type { Tx, TxOptions } from "./tenant-db.js";

export type ServerStats = {
  bytes: number; version: string; used: number; max: number; cacheHitPct: number | null; since: string | null; inserted: number; updated: number; deleted: number; deadlocks: number;
};
export type TableSize = { name: string; rows: number; bytes: number; indexBytes: number };

/**
 * The database manager of Super Admin (ADR-012). It opens what platform mode and the sign-in flow may see, plus the
 * rows of one shop when one is chosen: row-level security stays on, so there is no way to read every shop's private
 * tables at once. Only modules/database may use it (architecture test); what is shown or changed is decided there.
 */
@Injectable()
export class DataDb {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService, @Inject(ClsService) private readonly cls: ClsService<RequestContext>) {}

  async run<T>(shop: string | null, fn: (tx: Tx) => Promise<T>, opts: TxOptions & { readOnly?: boolean } = {}): Promise<T> {
    if (shop !== null && !isUuid(shop)) throw new Error("DataDb: the shop's id must be a UUID.");
    const userId = (this.cls.isActive() ? this.cls.get("userId") : undefined) ?? "", timeout = opts.timeout ?? 15_000;
    return this.prisma.client.$transaction(
      async (tx) => {
        await tx.$queryRaw`select set_config('app.database', 'on', true), set_config('app.platform', 'on', true), set_config('app.scope', 'auth', true), set_config('app.tenant_id', ${shop ?? ""}, true),
          set_config('app.user_id', ${userId}, true), set_config('statement_timeout', ${String(timeout)}, true), set_config('TimeZone', 'UTC', true), set_config('transaction_read_only', ${opts.readOnly ? "on" : "off"}, true)`;
        return fn(tx);
      },
      { maxWait: opts.maxWait ?? 5_000, timeout: timeout + 1_000 },
    );
  }

  async server(): Promise<ServerStats> {
    const [r] = await this.prisma.client.$queryRaw<Record<string, bigint | number | string | Date | null>[]>`
      select pg_database_size(current_database()) as bytes, current_setting('server_version') as version, current_setting('max_connections')::int as max,
             (select count(*) from pg_stat_activity where datname = current_database()) as used,
             round(100.0 * d.blks_hit / nullif(d.blks_hit + d.blks_read, 0), 1)::float8 as hit, d.stats_reset as since, d.tup_inserted as ins, d.tup_updated as upd, d.tup_deleted as del, d.deadlocks
        from pg_stat_database d where d.datname = current_database()`;
    return {
      bytes: Number(r.bytes), version: String(r.version).split(" ")[0], used: Number(r.used), max: Number(r.max), cacheHitPct: r.hit === null ? null : Number(r.hit), since: r.since ? (r.since as Date).toISOString() : null,
      inserted: Number(r.ins), updated: Number(r.upd), deleted: Number(r.del), deadlocks: Number(r.deadlocks),
    };
  }

  /** Sizes and row counts as the database keeps them for itself: row-level security doesn't narrow them, and nothing is read. */
  async sizes(): Promise<TableSize[]> {
    const rows = await this.prisma.client.$queryRaw<{ name: string; rows: bigint; bytes: bigint; idx: bigint }[]>`
      select c.relname::text as name, greatest(s.n_live_tup, 0) as rows, pg_total_relation_size(c.oid) as bytes, pg_indexes_size(c.oid) as idx
        from pg_class c join pg_stat_user_tables s on s.relid = c.oid
       where c.relnamespace = 'public'::regnamespace and c.relkind = 'r' and has_table_privilege(c.oid, 'select') order by c.relname`;
    return rows.map((r) => ({ name: r.name, rows: Number(r.rows), bytes: Number(r.bytes), indexBytes: Number(r.idx) }));
  }

  /** The queries that cost the most time in all. Values are never part of them. Empty where the database doesn't keep count. */
  async slow(): Promise<{ query: string; calls: number; meanMs: number; totalMs: number }[]> {
    try {
      const rows = await this.prisma.client.$queryRaw<{ query: string; calls: bigint; mean: number; total: number }[]>`
        select left(regexp_replace(query, '\\s+', ' ', 'g'), 600) as query, calls, mean_exec_time as mean, total_exec_time as total from pg_stat_statements
         where dbid = (select oid from pg_database where datname = current_database()) and query ~* '^\\s*(select|insert|update|delete|with)\\M' and query !~* 'set_config|pg_stat_|pg_class'
         order by total_exec_time desc limit 10`;
      return rows.map((r) => ({ query: r.query, calls: Number(r.calls), meanMs: r.mean, totalMs: r.total }));
    } catch {
      return [];
    }
  }
}

/** What the database says about a refused statement: its code and its own words, which can hold values and stay on the server. */
export function dbRefusal(e: unknown): { code: string; text: string } | null {
  for (let x = e as Record<string, unknown> | undefined, i = 0; x && i < 5; i++) {
    const code = x.originalCode ?? x.code;
    if (typeof code === "string" && /^[0-9A-Z]{5}$/.test(code) && !/^P\d/.test(code)) return { code, text: String(x.originalMessage ?? x.message ?? "") };
    x = ((x.meta as Record<string, unknown> | undefined)?.driverAdapterError ?? x.cause) as Record<string, unknown> | undefined;
  }
  return null;
}

/** A name that came out of the database's own catalogue, as part of a query. */
export function ident(name: string): Prisma.Sql {
  if (!/^[a-z_][a-z0-9_]{0,62}$/.test(name)) throw new Error("ident: not a plain name");
  return Prisma.raw(`"${name}"`);
}
/** A type as format_type() writes it. */
export function typeName(type: string): Prisma.Sql {
  if (!/^[a-z][a-z0-9 ]*(\(\d+(,\d+)?\)( with(out)? time zone)?)?( with(out)? time zone)?(\[\])?$/.test(type)) throw new Error("typeName: not a plain type");
  return Prisma.raw(type);
}
export const joinSql = (parts: Prisma.Sql[], by = ", "): Prisma.Sql => (parts.length ? Prisma.join(parts, by) : Prisma.empty);
/** A whole number as part of a query, where a parameter isn't allowed. */
export const int = (n: number): Prisma.Sql => Prisma.raw(String(Math.trunc(n)));

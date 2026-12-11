// The tenant-isolation suite (design §5.4). For EVERY table with a tenant_id column, acting as
// shop A it tries to read, change, delete and create shop B's rows, and expects nothing to happen.
// It finds the tables itself, so new tables are covered automatically (they need a row factory).
import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { TENANT_ROW_FACTORIES } from "./fixtures/tenant-rows.js";
import { connect, createTenant } from "./setup/helpers.js";

const RLS_VIOLATION = "42501"; // insufficient_privilege: RLS "with check" failure or a missing grant

/** Every table with a tenant_id column, found in the migrated database when this file loads. */
async function shopTables(): Promise<string[]> {
  const c = await connect("admin");
  try {
    const r = await c.query(`
      select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
       where n.nspname = 'public' and c.relkind in ('r','p')
         and exists (select 1 from pg_attribute a where a.attrelid = c.oid and a.attname = 'tenant_id' and not a.attisdropped)
       order by 1`);
    return r.rows.map((row) => row.relname as string);
  } finally {
    await c.end();
  }
}

const tables = await shopTables();

let admin: pg.Client;
let app: pg.Client;
let A: string;
let B: string;

/** Runs fn as the app role inside a transaction with the given tenant (or none), then rolls back. */
async function asTenant<T>(tenant: string | null, fn: () => Promise<T>): Promise<T> {
  await app.query("begin");
  try {
    if (tenant) await app.query("select set_config('app.tenant_id', $1, true)", [tenant]);
    return await fn();
  } finally {
    await app.query("rollback");
  }
}

async function expectRlsError(p: Promise<unknown>) {
  await expect(p).rejects.toMatchObject({ code: RLS_VIOLATION });
}

beforeAll(async () => {
  admin = await connect("admin");
  app = await connect("app");
  A = await createTenant(admin, "shop-a");
  B = await createTenant(admin, "shop-b");
  for (const t of tables) {
    const factory = TENANT_ROW_FACTORIES[t];
    if (!factory) continue;
    for (const tenant of [A, B]) {
      const { before = [], sql, params } = factory(tenant);
      for (const b of before) await admin.query(b.sql, b.params);
      await admin.query(sql, params);
    }
  }
});

afterAll(async () => {
  await app?.end();
  await admin?.end();
});

describe("tenant isolation", () => {
  it("finds the shop tables", () => {
    expect(tables).toContain("branches");
  });

  it("has a row factory for every shop table", () => {
    const missing = tables.filter((t) => !TENANT_ROW_FACTORIES[t]);
    expect(missing, "add a factory in test/fixtures/tenant-rows.ts").toEqual([]);
  });

  describe.each(tables)("%s", (table) => {
    it("shop A sees only its own rows", async () => {
      const rows = await asTenant(A, () => app.query(`select tenant_id from ${table}`));
      expect(rows.rowCount).toBeGreaterThan(0);
      expect(rows.rows.every((r) => r.tenant_id === A)).toBe(true);
    });

    it("shop A can't read shop B's rows even when asking for them", async () => {
      const r = await asTenant(A, () => app.query(`select count(*)::int as n from ${table} where tenant_id = $1`, [B]));
      expect(r.rows[0].n).toBe(0);
    });

    it("shop A can't update or delete shop B's rows", async () => {
      await asTenant(A, async () => {
        const u = await app
          .query(`update ${table} set tenant_id = tenant_id where tenant_id = $1`, [B])
          .catch((e: { code?: string }) => (e.code === RLS_VIOLATION ? { rowCount: 0 } : Promise.reject(e)));
        expect(u.rowCount).toBe(0);
      });
      await asTenant(A, async () => {
        const d = await app
          .query(`delete from ${table} where tenant_id = $1`, [B])
          .catch((e: { code?: string }) => (e.code === RLS_VIOLATION ? { rowCount: 0 } : Promise.reject(e)));
        expect(d.rowCount).toBe(0);
      });
      const still = await admin.query(`select count(*)::int as n from ${table} where tenant_id = $1`, [B]);
      expect(still.rows[0].n).toBeGreaterThan(0);
    });

    it("shop A can't create a row for shop B", async () => {
      const { before = [], sql, params } = TENANT_ROW_FACTORIES[table](B);
      for (const b of before) await admin.query(b.sql, b.params);
      await asTenant(A, () => expectRlsError(app.query(sql, params)));
    });

    it("shop A can't move its own row to shop B", async () => {
      await asTenant(A, () => expectRlsError(app.query(`update ${table} set tenant_id = $1 where tenant_id = $2`, [B, A])));
    });

    it("with no tenant set, nothing is visible (fails closed)", async () => {
      const r = await asTenant(null, () => app.query(`select count(*)::int as n from ${table}`));
      expect(r.rows[0].n).toBe(0);
    });
  });
});

describe("tenants table (platform)", () => {
  it("a shop sees only its own tenant row and can't change it", async () => {
    await asTenant(A, async () => {
      const r = await app.query("select id from tenants");
      expect(r.rows.map((x) => x.id)).toEqual([A]);
      const u = await app.query("update tenants set status = 'active' where id = $1", [A]);
      expect(u.rowCount).toBe(0);
    });
  });

  it("platform mode sees every tenant", async () => {
    await app.query("begin");
    try {
      await app.query("select set_config('app.platform', 'on', true)");
      const r = await app.query("select id from tenants where id = any($1)", [[A, B]]);
      expect(r.rowCount).toBe(2);
    } finally {
      await app.query("rollback");
    }
  });
});

// The RLS check passes on the real schema, and catches each kind of mistake (the guard rail bites).
import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { checkRls } from "../src/db/rls-check.js";
import { connect, createTenant } from "./setup/helpers.js";

let admin: pg.Client;

beforeAll(async () => {
  admin = await connect("admin");
});
afterAll(async () => {
  await admin?.end();
});

/** Applies a breaking change inside a transaction, runs the check, and always rolls back. */
async function problemsAfter(breakingSql: string) {
  await admin.query("begin");
  try {
    await admin.query(breakingSql);
    return await checkRls(admin);
  } finally {
    await admin.query("rollback");
  }
}

describe("RLS check", () => {
  it("passes on the migrated schema", async () => {
    const owner = await connect("owner");
    try {
      expect(await checkRls(owner)).toEqual([]);
    } finally {
      await owner.end();
    }
  });

  it("catches RLS that isn't forced", async () => {
    const p = await problemsAfter("alter table branches no force row level security");
    expect(p).toContainEqual({ table: "branches", problem: "row-level security is not enabled and forced" });
  });

  it("catches a missing tenant policy", async () => {
    const p = await problemsAfter("drop policy tenant_isolation on branches");
    expect(p.map((x) => x.problem)).toContain("shop table without the tenant_isolation policy: call app.enable_tenant_rls()");
  });

  it("catches a table created without the helpers", async () => {
    const p = await problemsAfter("create table rogue (id uuid primary key, tenant_id uuid not null)");
    expect(p.filter((x) => x.table === "rogue").length).toBeGreaterThanOrEqual(2);
  });

  it("catches a business table opened to Super Admin", async () => {
    const p = await problemsAfter(`
      create table demo_sales (id uuid primary key, tenant_id uuid not null);
      select app.enable_tenant_rls('demo_sales');
      select app.enable_platform_access('demo_sales');
      select app.grant_app('demo_sales', 'record');`);
    expect(p).toContainEqual({ table: "demo_sales", problem: "shop table open to Super Admin (platform_all or platform_read policy) but not in PLATFORM_MANAGED_SHOP_TABLES" });
  });

  it("catches a ledger the app role can change", async () => {
    const p = await problemsAfter(`
      create table demo_ledger (id uuid primary key, tenant_id uuid not null);
      select app.enable_tenant_rls('demo_ledger');
      select app.grant_app('demo_ledger', 'ledger');
      grant update on demo_ledger to devengine_app;`);
    expect(p).toContainEqual({ table: "demo_ledger", problem: "ledger table is updatable or deletable by the app role" });
  });

  it("catches a view that would show every shop's rows", async () => {
    const p = await problemsAfter("create view all_sales as select * from sales");
    expect(p.map((x) => x.table)).toEqual(["all_sales"]);
    expect(await problemsAfter("create view my_sales with (security_invoker = true) as select * from sales")).toEqual([]);
  });

  it("catches a superuser or BYPASSRLS app role", async () => {
    const p = await problemsAfter("alter role devengine_app bypassrls");
    expect(p).toContainEqual({ table: "-", problem: "devengine_app is superuser or BYPASSRLS" });
  });

  it("without RLS, shop A really would see shop B's rows (so the isolation suite would fail)", async () => {
    const A = await createTenant(admin, "leak-a");
    const B = await createTenant(admin, "leak-b");
    await admin.query("insert into branches (id, tenant_id, code, name_en) values (gen_random_uuid(), $1, 'LEAK', 'x')", [B]);
    await admin.query("begin");
    try {
      await admin.query("alter table branches disable row level security");
      await admin.query("set local role devengine_app");
      await admin.query("select set_config('app.tenant_id', $1, true)", [A]);
      const r = await admin.query("select count(*)::int as n from branches where tenant_id = $1", [B]);
      expect(r.rows[0].n).toBe(1);
    } finally {
      await admin.query("rollback");
    }
  });
});

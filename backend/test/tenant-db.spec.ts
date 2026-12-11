// TenantDb sets the tenant per transaction and never leaks it into the next one.
import { Test } from "@nestjs/testing";
import { ClsModule, ClsService } from "nestjs-cls";
import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ConfigModule } from "../src/config/config.module.js";
import { DbModule } from "../src/db/db.module.js";
import { PlatformDb } from "../src/db/platform-db.js";
import { PrismaService } from "../src/db/prisma.service.js";
import { TenantDb } from "../src/db/tenant-db.js";
import { connect, createTenant, useTestEnv } from "./setup/helpers.js";

let admin: pg.Client;
let db: TenantDb;
let platform: PlatformDb;
let prisma: PrismaService;
let cls: ClsService;
let close: () => Promise<void>;
let A: string;
let B: string;

beforeAll(async () => {
  useTestEnv({ DB_POOL_MAX: "1" }); // one pooled connection: any leak would show up
  const moduleRef = await Test.createTestingModule({
    imports: [ConfigModule, ClsModule.forRoot({ global: true }), DbModule],
  }).compile();
  await moduleRef.init();
  db = moduleRef.get(TenantDb);
  platform = moduleRef.get(PlatformDb);
  prisma = moduleRef.get(PrismaService);
  cls = moduleRef.get(ClsService);
  close = () => moduleRef.close();

  admin = await connect("admin");
  A = await createTenant(admin, "tdb-a");
  B = await createTenant(admin, "tdb-b");
  for (const t of [A, B]) {
    await admin.query("insert into branches (id, tenant_id, code, name_en) values (gen_random_uuid(), $1, 'MAIN', 'Main')", [t]);
  }
});

afterAll(async () => {
  await close?.();
  await admin?.end();
});

describe("TenantDb", () => {
  it("shows each tenant only its own rows, 100 times in a row on one pooled connection", async () => {
    for (let i = 0; i < 100; i++) {
      const tenant = i % 2 === 0 ? A : B;
      const rows = await db.runAs(tenant, (tx) => tx.branch.findMany({ select: { tenantId: true } }));
      expect(rows).toEqual([{ tenantId: tenant }]);
    }
  });

  it("leaves no tenant behind on the connection after the transaction", async () => {
    await db.runAs(A, (tx) => tx.branch.count());
    const r = await prisma.client.$queryRaw<{ t: string | null }[]>`select current_setting('app.tenant_id', true) as t`;
    expect(r[0].t ?? "").toBe("");
    expect(await prisma.client.branch.count()).toBe(0);
  });

  it("run() takes the tenant from the request context", async () => {
    const rows = await cls.run(async () => {
      cls.set("tenantId", B);
      return db.run((tx) => tx.branch.findMany());
    });
    expect(rows.every((r) => r.tenantId === B)).toBe(true);
  });

  it("run() refuses to work without a tenant", async () => {
    await expect(cls.run(() => db.run((tx) => tx.branch.count()))).rejects.toThrow(/needs a tenant/);
  });

  it("runAs() refuses a tenant id that isn't a UUID", async () => {
    await expect(db.runAs("t_selim", (tx) => tx.branch.count())).rejects.toThrow(/must be a UUID/);
  });

  it("rolls back everything when the work fails", async () => {
    await expect(
      db.runAs(A, async (tx) => {
        await tx.branch.create({ data: { id: crypto.randomUUID(), tenantId: A, code: "ROLLBACK", nameEn: "x" } });
        throw new Error("boom");
      }),
    ).rejects.toThrow("boom");
    const r = await admin.query("select count(*)::int as n from branches where code = 'ROLLBACK'");
    expect(r.rows[0].n).toBe(0);
  });

  it("PlatformDb sees every tenant and their account tables (branches), across shops", async () => {
    const { tenants, branches } = await platform.run("test.list", async (tx) => ({
      tenants: await tx.tenant.count({ where: { id: { in: [A, B] } } }),
      branches: await tx.branch.count({ where: { tenantId: { in: [A, B] } } }),
    }));
    expect(tenants).toBe(2);
    expect(branches).toBeGreaterThanOrEqual(2);
  });
});

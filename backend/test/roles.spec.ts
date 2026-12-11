// The app role must not be able to escape row-level security or change the schema (design §5.2).
import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { connect } from "./setup/helpers.js";

let app: pg.Client;

beforeAll(async () => {
  app = await connect("app");
});
afterAll(async () => {
  await app?.end();
});

describe("devengine_app role", () => {
  it("is not a superuser and can't bypass RLS", async () => {
    const r = await app.query("select current_user, rolsuper, rolbypassrls from pg_roles where rolname = current_user");
    expect(r.rows[0]).toEqual({ current_user: "devengine_app", rolsuper: false, rolbypassrls: false });
  });

  it("can't create tables", async () => {
    await expect(app.query("create table x (id int)")).rejects.toMatchObject({ code: "42501" });
  });

  it("can't turn off row-level security", async () => {
    await expect(app.query("alter table branches disable row level security")).rejects.toMatchObject({ code: "42501" });
  });

  it("can't use the migration helpers", async () => {
    await expect(app.query("select app.grant_app('branches', 'ephemeral')")).rejects.toMatchObject({ code: "42501" });
  });

  it("can't read the migration history", async () => {
    await expect(app.query("select * from _prisma_migrations")).rejects.toMatchObject({ code: "42501" });
  });
});

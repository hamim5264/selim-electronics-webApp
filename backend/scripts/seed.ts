// npm run db:seed: the product's plans, plan versions and add-ons (real configuration, every
// environment). No demo shops: shops are created only by signing up and being approved.
// Runs as the schema owner (DATABASE_OWNER_URL) and is safe to run again.
import { existsSync } from "node:fs";
import pg from "pg";
import { seedPlatformDefaults } from "../src/db/platform-defaults.ts";

if (!process.env.DATABASE_OWNER_URL && existsSync(".env")) process.loadEnvFile(".env");
const url = process.env.DATABASE_OWNER_URL;
if (!url) {
  console.error("DATABASE_OWNER_URL is not set.");
  process.exit(2);
}

// H0 put three demo shops (fixed ids) into local databases; remove them if they're still there.
// Only these exact ids, and only while nothing else refers to them.
const H0_DEMO = ["01900000-0000-7000-8000-000000000001", "01900000-0000-7000-8000-000000000002", "01900000-0000-7000-8000-000000000003"];

const client = new pg.Client({ connectionString: url });
await client.connect();
try {
  const added = await seedPlatformDefaults(client);
  console.log(`Plans: ${added.plans} added · versions: ${added.versions} added · add-ons: ${added.addons} added (existing rows left as they are).`);

  await client.query("begin");
  await client.query("select set_config('app.platform', 'on', true)");
  const members = await client.query("select count(*)::int as n from tenant_members where tenant_id = any($1::uuid[])", [H0_DEMO]);
  if (members.rows[0].n === 0) {
    await client.query("delete from branches where tenant_id = any($1::uuid[])", [H0_DEMO]);
    const r = await client.query("delete from tenants where id = any($1::uuid[])", [H0_DEMO]);
    if (r.rowCount) console.log(`Removed ${r.rowCount} demo shops left over from H0.`);
  }
  await client.query("commit");
} catch (e) {
  await client.query("rollback").catch(() => {});
  throw e;
} finally {
  await client.end();
}

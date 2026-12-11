// npm run db:check-rls: fails (exit 1) if any table breaks the tenant-isolation rules.
// Runs against DATABASE_OWNER_URL (backend/.env locally; the environment in CI).
import { existsSync } from "node:fs";
import pg from "pg";
import { checkRls } from "../src/db/rls-check.ts";

if (!process.env.DATABASE_OWNER_URL && existsSync(".env")) process.loadEnvFile(".env");
const url = process.env.DATABASE_OWNER_URL;
if (!url) {
  console.error("DATABASE_OWNER_URL is not set.");
  process.exit(2);
}

const client = new pg.Client({ connectionString: url });
await client.connect();
try {
  const problems = await checkRls(client);
  if (problems.length === 0) {
    console.log("RLS check passed: every table is registered, RLS is forced, and grants match the table kinds.");
  } else {
    console.error(`RLS check failed (${problems.length}):`);
    for (const p of problems) console.error(`  ${p.table}: ${p.problem}`);
    process.exitCode = 1;
  }
} finally {
  await client.end();
}

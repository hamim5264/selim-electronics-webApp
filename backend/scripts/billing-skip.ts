// npm run billing:skip -- --shop my-shop --days 8
// Local only: lets days go by for one shop's bill, so you can see reminders, read-only, suspension and payment without
// waiting. Afterwards press "Run billing jobs" in Super Admin → Dashboard (reminders and locks work 10:00–20:00 Dhaka time).
import { existsSync } from "node:fs";
import { parseArgs } from "node:util";
import pg from "pg";
import { skipDays } from "../src/db/skip-days.ts";

if (!process.env.DATABASE_OWNER_URL && existsSync(".env")) process.loadEnvFile(".env");
const url = process.env.DATABASE_OWNER_URL, stop = (text: string): never => { console.error(text); process.exit(2); };
if (!url) stop("DATABASE_OWNER_URL is not set.");
if (process.env.NODE_ENV === "production" || process.env.NODE_ENV === "staging" || !["localhost", "127.0.0.1"].includes(new URL(url!).hostname)) stop("This only works on your own computer's database.");
const { values } = parseArgs({ options: { shop: { type: "string" }, days: { type: "string" } } });
const days = Number(values.days);
if (!values.shop || !Number.isInteger(days) || days < 1 || days > 400) stop("Usage: npm run billing:skip -- --shop <address of the shop> --days <1–400>");

const client = new pg.Client({ connectionString: url });
await client.connect();
try {
  await client.query("begin");
  await client.query("select set_config('app.platform', 'on', true)");
  const { rows } = await client.query("select id, name_en, status from tenants where slug = $1", [values.shop]);
  await client.query("commit");
  if (!rows.length) stop(`No shop with the address "${values.shop}".`);
  await skipDays(client, rows[0].id, days);
  console.log(`${days} days went by for ${rows[0].name_en} (${rows[0].status}). Now press "Run billing jobs" in Super Admin → Dashboard, or wait for the next full hour.`);
} finally {
  await client.end();
}

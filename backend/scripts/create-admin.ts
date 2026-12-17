// npm run admin:create -- --email you@example.com --name "Your Name" [--role owner]
// Creates (or resets the password of) a Super Admin account. The password is asked for in the
// terminal (or read from ADMIN_PASSWORD for automation). Two-step sign-in is set up on the
// first sign-in: the workspace shows a code to scan with an authenticator app.
import { existsSync } from "node:fs";
import { stdin, stdout } from "node:process";
import { createInterface } from "node:readline/promises";
import { parseArgs } from "node:util";
import pg from "pg";
import { newId } from "../src/common/ids.ts";
import { hashSecret } from "../src/common/crypto/passwords.ts";

if (!process.env.DATABASE_OWNER_URL && existsSync(".env")) process.loadEnvFile(".env");
const url = process.env.DATABASE_OWNER_URL;
if (!url) {
  console.error("DATABASE_OWNER_URL is not set.");
  process.exit(2);
}

const ROLES = ["owner", "finance", "support", "reviewer", "viewer"];
const { values } = parseArgs({ options: { email: { type: "string" }, name: { type: "string" }, role: { type: "string", default: "owner" }, "reset-2fa": { type: "boolean", default: false }, "clear-ip-allowlist": { type: "boolean", default: false } } });
const email = values.email?.trim().toLowerCase();
if (!email || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || !values.name?.trim() || !ROLES.includes(values.role ?? "")) {
  console.error(`Usage: npm run admin:create -- --email you@example.com --name "Your Name" [--role ${ROLES.join("|")}] [--reset-2fa] [--clear-ip-allowlist]`);
  process.exit(2);
}

let password = process.env.ADMIN_PASSWORD;
if (!password) {
  const rl = createInterface({ input: stdin, output: stdout });
  password = await rl.question("Password (min 12 characters): ");
  rl.close();
}
if (password.length < 12) {
  console.error("The password must have at least 12 characters.");
  process.exit(2);
}

const client = new pg.Client({ connectionString: url });
await client.connect();
try {
  await client.query("begin");
  await client.query("select set_config('app.platform', 'on', true)");
  const hash = await hashSecret(password);
  const r = await client.query(
    `insert into platform_users (id, email, name, password_hash, role) values ($1, $2, $3, $4, $5)
     on conflict (email) do update set name = excluded.name, password_hash = excluded.password_hash, role = excluded.role,
       failed_logins = 0, locked_until = null, updated_at = now()
     returning (xmax = 0) as created`,
    [newId(), email, values.name.trim(), hash, values.role],
  );
  if (values["reset-2fa"]) {
    await client.query("update platform_users set totp_secret_enc = null, totp_enabled_at = null, totp_last_step = null where email = $1", [email]);
  }
  if (values["clear-ip-allowlist"]) {
    await client.query("update platform_settings set value = jsonb_set(value, '{ipAllowlist}', '\"\"') where key = 'security'");
  }
  await client.query("commit");
  console.log(`${r.rows[0].created ? "Created" : "Updated"} Super Admin ${email} (${values.role}).${values["reset-2fa"] ? " Two-step sign-in was reset." : ""}`);
} catch (e) {
  await client.query("rollback").catch(() => {});
  throw e;
} finally {
  await client.end();
}

// The tenant-isolation guard rail (design §5.4), used by `npm run db:check-rls`, CI and the tests.
// Only type imports here: scripts/check-rls.ts runs this file directly with Node.

export type Queryable = { query: (sql: string) => Promise<{ rows: unknown[] }> };
export type RlsProblem = { table: string; problem: string };

/**
 * Shop tables Super Admin may reach in platform mode (the platform_all policy): account and
 * subscription data needed to create and manage shops. Business data (products, sales, khata,
 * customers, …) is never on this list: Super Admin sees it only through a consented support
 * session (design §5.3 point 4). Adding a table here is a security decision: note it in MEMORY.md.
 */
export const PLATFORM_MANAGED_SHOP_TABLES = [
  "audit_log",
  "support_sessions",
  "branches",
  "subscription_events",
  "tenant_addons",
  "tenant_members",
  "tenant_overrides",
  "tenant_usage",
];

type TableRow = {
  tbl: string;
  rls: boolean;
  forced: boolean;
  has_tenant: boolean;
  has_policy: boolean;
  has_platform: boolean;
  policies: number;
  kind: string | null;
  can_update: boolean;
  can_delete: boolean;
};

const TABLES_SQL = `
  select c.relname as tbl, c.relrowsecurity as rls, c.relforcerowsecurity as forced,
         exists (select 1 from pg_attribute a where a.attrelid = c.oid and a.attname = 'tenant_id' and not a.attisdropped) as has_tenant,
         exists (select 1 from pg_policy p where p.polrelid = c.oid and p.polname = 'tenant_isolation') as has_policy,
         exists (select 1 from pg_policy p where p.polrelid = c.oid and p.polname = 'platform_all') as has_platform,
         (select count(*)::int from pg_policy p where p.polrelid = c.oid) as policies,
         k.kind,
         has_table_privilege('devengine_app', c.oid, 'UPDATE') as can_update,
         has_table_privilege('devengine_app', c.oid, 'DELETE') as can_delete
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    left join app.table_kinds k on k.tbl = c.oid
   where n.nspname = 'public' and c.relkind in ('r', 'p') and c.relname <> '_prisma_migrations'
   order by c.relname`;

const ROLE_SQL = `select rolsuper, rolbypassrls from pg_roles where rolname = 'devengine_app'`;

/** Returns every problem found; an empty list means the database is safe. */
export async function checkRls(db: Queryable): Promise<RlsProblem[]> {
  const problems: RlsProblem[] = [];
  const role = (await db.query(ROLE_SQL)).rows[0] as { rolsuper: boolean; rolbypassrls: boolean } | undefined;
  if (!role) problems.push({ table: "-", problem: "role devengine_app does not exist" });
  else if (role.rolsuper || role.rolbypassrls) problems.push({ table: "-", problem: "devengine_app is superuser or BYPASSRLS" });

  for (const t of (await db.query(TABLES_SQL)).rows as TableRow[]) {
    const add = (problem: string) => problems.push({ table: t.tbl, problem });
    if (!t.kind) add("not registered: call app.grant_app('<table>', '<kind>') in its migration");
    if (!t.rls || !t.forced) add("row-level security is not enabled and forced");
    if (t.policies === 0) add("has no row-level security policy");
    if (t.has_tenant && !t.has_policy) add("shop table without the tenant_isolation policy: call app.enable_tenant_rls()");
    const global = t.kind?.startsWith("platform") ?? false;
    if (t.has_tenant && global) add("has tenant_id but is registered as a global (platform*) table");
    if (!t.has_tenant && t.kind && !global) add("shop table without a tenant_id column");
    if (t.has_tenant && t.has_platform && !PLATFORM_MANAGED_SHOP_TABLES.includes(t.tbl)) {
      add("shop table open to Super Admin (platform_all policy) but not in PLATFORM_MANAGED_SHOP_TABLES");
    }
    if ((t.kind === "ledger" || t.kind === "platform_ledger") && (t.can_update || t.can_delete)) add("ledger table is updatable or deletable by the app role");
    if ((t.kind === "record" || t.kind === "platform") && t.can_delete) add("the app role can delete rows (records are archived, not deleted)");
  }
  return problems;
}

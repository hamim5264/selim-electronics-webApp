import { newId } from "../../src/common/ids.js";

/**
 * One valid row per shop table, for the isolation suite (test/isolation.spec.ts).
 * Every table with a tenant_id column MUST have a factory here: the suite fails when one
 * is missing, so a new table can't skip the isolation checks.
 * `before` holds parent rows the suite inserts as admin first (e.g. the user of a membership);
 * `sql`/`params` is the INSERT for the table itself.
 */
export type Stmt = { sql: string; params: unknown[] };
export type RowFactory = (tenantId: string) => Stmt & { before?: Stmt[] };

const user = (): { id: string; stmt: Stmt } => {
  const id = newId();
  return {
    id,
    stmt: {
      sql: "insert into users (id, phone, name, password_hash) values ($1, $2, $3, $4)",
      params: [id, `+8801${String(Math.floor(Math.random() * 1e9)).padStart(9, "0")}`, "Test user", "x"],
    },
  };
};

export const TENANT_ROW_FACTORIES: Record<string, RowFactory> = {
  branches: (tenantId) => ({
    sql: "insert into branches (id, tenant_id, code, name_en) values ($1, $2, $3, $4)",
    params: [newId(), tenantId, `B${newId().slice(-6)}`, "Test branch"],
  }),
  tenant_members: (tenantId) => {
    const u = user();
    return {
      before: [u.stmt],
      sql: "insert into tenant_members (id, tenant_id, user_id, role_id) values ($1, $2, $3, 'role_cashier')",
      params: [newId(), tenantId, u.id],
    };
  },
  tenant_addons: (tenantId) => ({
    sql: "insert into tenant_addons (id, tenant_id, addon_id, qty) values ($1, $2, 'ad_staff', 1)",
    params: [newId(), tenantId],
  }),
  tenant_overrides: (tenantId) => ({
    sql: "insert into tenant_overrides (id, tenant_id, kind, key, value, reason, created_by) values ($1, $2, 'feature', 'promo.coupons', 'true', 'test', 'test')",
    params: [newId(), tenantId],
  }),
  tenant_usage: (tenantId) => ({
    sql: "insert into tenant_usage (tenant_id, key, used) values ($1, $2, 1)",
    params: [tenantId, `limit.test_${newId().slice(-8)}`],
  }),
  subscription_events: (tenantId) => ({
    sql: "insert into subscription_events (id, tenant_id, to_status, reason, actor) values ($1, $2, 'active', 'test', 'test')",
    params: [newId(), tenantId],
  }),
  audit_log: (tenantId) => ({
    sql: "insert into audit_log (id, tenant_id, actor_kind, action) values ($1, $2, 'system', 'test')",
    params: [newId(), tenantId],
  }),
  idempotency_keys: (tenantId) => ({
    sql: "insert into idempotency_keys (id, tenant_id, key, method, path, request_hash, expires_at) values ($1, $2, $3, 'POST', '/test', 'hash', now() + interval '1 day')",
    params: [newId(), tenantId, `k-${newId()}`],
  }),
  devices: (tenantId) => {
    const u = user();
    return {
      before: [u.stmt],
      sql: "insert into devices (id, tenant_id, name, token_hash, created_by) values ($1, $2, 'Test till', $3, $4)",
      params: [newId(), tenantId, `h-${newId()}`, u.id],
    };
  },
  support_sessions: (tenantId) => ({
    sql: "insert into support_sessions (id, tenant_id, staff_id, staff_name, reason) values ($1, $2, $3, 'Support', 'test')",
    params: [newId(), tenantId, newId()],
  }),
};

// Moves one shop's billing dates into the past, as if `days` days had gone by. For trying out the lifecycle on a
// developer's machine (scripts/billing-skip.ts) and in the tests; never part of the server.
import type pg from "pg";

/** Give it a connection that may write these tables (owner or admin). Dates of closed invoices stay: they can't change. */
export async function skipDays(db: pg.Client, tenantId: string, days: number): Promise<void> {
  const by = `${Math.trunc(days)} days`;
  await db.query("begin");
  try {
    await db.query("select set_config('app.platform', 'on', true), set_config('app.tenant_id', $1, true)", [tenantId]);
    await db.query("update tenants set trial_ends_at = trial_ends_at - $2::interval, current_period_end = current_period_end - $2::interval where id = $1", [tenantId, by]);
    await db.query("update subscriptions s set anchor_day = extract(day from coalesce(t.current_period_end, t.trial_ends_at) at time zone 'Asia/Dhaka')::int from tenants t where t.id = s.tenant_id and s.tenant_id = $1 and s.anchor_day is not null and coalesce(t.current_period_end, t.trial_ends_at) is not null", [tenantId]);
    await db.query("update platform_invoices set due_at = due_at - $2::interval, period_start = period_start - $2::interval, period_end = period_end - $2::interval where tenant_id = $1 and status = 'open'", [tenantId, by]);
    await db.query("update subscription_events set at = at - $2::interval where tenant_id = $1", [tenantId, by]);
    await db.query("update payment_attempts set created_at = created_at - $2::interval where tenant_id = $1", [tenantId, by]);
    await db.query("update tenant_addons set ends_at = ends_at - $2::interval where tenant_id = $1 and ends_at is not null", [tenantId, by]);
    await db.query("commit");
  } catch (e) {
    await db.query("rollback");
    throw e;
  }
}

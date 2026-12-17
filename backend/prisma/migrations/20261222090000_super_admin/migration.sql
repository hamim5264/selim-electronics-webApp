-- AlterTable
ALTER TABLE "tenants" ADD COLUMN     "erased_at" TIMESTAMPTZ(3);

-- AlterTable
ALTER TABLE "notices" ADD COLUMN     "to_user_id" UUID;

-- AlterTable
ALTER TABLE "platform_invites" ADD COLUMN     "purpose" TEXT NOT NULL DEFAULT 'invite',
ALTER COLUMN "created_by" DROP NOT NULL;

-- CreateTable
CREATE TABLE "application_files" (
    "id" UUID NOT NULL,
    "application_id" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "mime" TEXT NOT NULL,
    "size" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "application_files_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "application_messages" (
    "id" UUID NOT NULL,
    "application_id" UUID NOT NULL,
    "side" TEXT NOT NULL,
    "author_name" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "application_messages_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "platform_messages" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "application_id" UUID,
    "shop_id" UUID,
    "template" TEXT NOT NULL,
    "subject" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "link" TEXT,
    "sms" TEXT NOT NULL DEFAULT 'waiting',
    "email" TEXT NOT NULL DEFAULT 'waiting',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "done_at" TIMESTAMPTZ(3),

    CONSTRAINT "platform_messages_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "shop_notes" (
    "id" UUID NOT NULL,
    "shop_id" UUID NOT NULL,
    "body" TEXT NOT NULL,
    "pinned" BOOLEAN NOT NULL DEFAULT false,
    "author_id" UUID NOT NULL,
    "author_name" TEXT NOT NULL,
    "at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "archived_at" TIMESTAMPTZ(3),

    CONSTRAINT "shop_notes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "shop_activity" (
    "tenant_id" UUID NOT NULL,
    "active_days" INTEGER NOT NULL DEFAULT 0,
    "sales_7" INTEGER NOT NULL DEFAULT 0,
    "sales_30" INTEGER NOT NULL DEFAULT 0,
    "last_sale_at" TIMESTAMPTZ(3),
    "setup" TEXT[],
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "shop_activity_pkey" PRIMARY KEY ("tenant_id")
);

-- CreateTable
CREATE TABLE "shop_exports" (
    "id" UUID NOT NULL,
    "shop_id" UUID NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'queued',
    "file_key" TEXT,
    "size" INTEGER,
    "rows" INTEGER,
    "by_name" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "done_at" TIMESTAMPTZ(3),
    "expires_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "shop_exports_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "shop_deletions" (
    "id" UUID NOT NULL,
    "shop_id" UUID NOT NULL,
    "reason" TEXT NOT NULL,
    "by_name" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "due_at" TIMESTAMPTZ(3) NOT NULL,
    "cancelled_at" TIMESTAMPTZ(3),
    "done_at" TIMESTAMPTZ(3),

    CONSTRAINT "shop_deletions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "application_files_key_key" ON "application_files"("key");

-- CreateIndex
CREATE INDEX "application_files_application_id_idx" ON "application_files"("application_id");

-- CreateIndex
CREATE INDEX "application_messages_application_id_at_idx" ON "application_messages"("application_id", "at");

-- CreateIndex
CREATE INDEX "platform_messages_done_at_created_at_idx" ON "platform_messages"("done_at", "created_at");

-- CreateIndex
CREATE INDEX "platform_messages_application_id_idx" ON "platform_messages"("application_id");

-- CreateIndex
CREATE INDEX "platform_messages_shop_id_idx" ON "platform_messages"("shop_id");

-- CreateIndex
CREATE INDEX "shop_notes_shop_id_at_idx" ON "shop_notes"("shop_id", "at");

-- CreateIndex
CREATE INDEX "shop_exports_shop_id_created_at_idx" ON "shop_exports"("shop_id", "created_at");

-- CreateIndex
CREATE INDEX "shop_deletions_shop_id_idx" ON "shop_deletions"("shop_id");

-- CreateIndex
CREATE INDEX "audit_log_at_id_idx" ON "audit_log"("at", "id");

-- AddForeignKey
ALTER TABLE "application_files" ADD CONSTRAINT "application_files_application_id_fkey" FOREIGN KEY ("application_id") REFERENCES "shop_applications"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "application_messages" ADD CONSTRAINT "application_messages_application_id_fkey" FOREIGN KEY ("application_id") REFERENCES "shop_applications"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shop_activity" ADD CONSTRAINT "shop_activity_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


alter table platform_invites add constraint platform_invites_purpose_ok check (purpose in ('invite', 'reset'));
alter table application_files add constraint application_files_status_ok check (status in ('pending', 'ready'));
alter table application_messages add constraint application_messages_side_ok check (side in ('staff', 'applicant'));
alter table platform_messages add constraint platform_messages_state_ok check (sms in ('waiting', 'sent', 'failed', 'off') and email in ('waiting', 'sent', 'failed', 'off'));
alter table shop_exports add constraint shop_exports_status_ok check (status in ('queued', 'done', 'failed'));
-- an answer to a ticket is a notice of its own
alter table notices drop constraint notices_kind_check;
alter table notices add constraint notices_kind_check check (kind in ('low_stock', 'online_order', 'large_discount', 'void', 'khata_due', 'session_variance', 'plan_usage', 'leave_request', 'billing', 'support'));
-- One deletion of a shop waits at a time.
create unique index shop_deletions_one_open on shop_deletions (shop_id) where cancelled_at is null and done_at is null;

-- Papers and messages of applications: the applicant (sign-in scope; the service checks whose they are) and Super Admin.
select app.force_rls('application_files');    select app.enable_auth_access('application_files', false);
select app.enable_platform_access('application_files');    select app.grant_app('application_files', 'platform_ephemeral');
select app.force_rls('application_messages'); select app.enable_auth_access('application_messages', false);
select app.enable_platform_access('application_messages'); select app.grant_app('application_messages', 'platform_ledger');
select app.force_rls('platform_messages');    select app.enable_auth_access('platform_messages', false);
select app.enable_platform_access('platform_messages');    select app.grant_app('platform_messages', 'platform');

-- What was said so far starts the conversation.
select set_config('app.platform', 'on', true); -- the owner role is held by row-level security too
insert into application_messages (id, application_id, side, author_name, body, at)
  select gen_random_uuid(), id, 'staff', 'DevEngine', message, coalesce(decided_at, updated_at) from shop_applications where coalesce(message, '') <> '';
select set_config('app.platform', '', true);

-- Super Admin signs a team member out (disabled, two-step sign-in reset). Until now only the sign-in scope reached these rows.
select app.enable_platform_access('platform_sessions');

-- Only Super Admin. They have no tenant_id on purpose: a shop has no way to reach them.
select app.force_rls('shop_notes');     select app.enable_platform_access('shop_notes');     select app.grant_app('shop_notes', 'platform');
select app.force_rls('shop_exports');   select app.enable_platform_access('shop_exports');   select app.grant_app('shop_exports', 'platform');
select app.force_rls('shop_deletions'); select app.enable_platform_access('shop_deletions'); select app.grant_app('shop_deletions', 'platform');

select app.enable_tenant_rls('shop_activity'); select app.grant_app('shop_activity', 'record');
create policy platform_read on shop_activity for select using (current_setting('app.platform', true) = 'on');

-- Deletes everything a shop stored, for good. The app role can't delete ledgers, so this runs with the owner's rights and
-- checks for itself that the shop is closed and a deletion is due. What DevEngine must keep stays: its own invoices,
-- payments, credit and coupons, the shop's status history and the audit log.
create function erase_shop(shop uuid) returns bigint
language plpgsql security definer set search_path = pg_catalog, public, app as $fn$
declare
  kept constant text[] := array['platform_invoices', 'platform_payments', 'payment_attempts', 'billing_credit_ledger', 'coupon_redemptions', 'subscriptions', 'subscription_events', 'audit_log'];
  todo text[];
  blocked text[];
  t text;
  n bigint;
  total bigint := 0;
begin
  perform set_config('app.platform', 'on', true);
  perform set_config('app.tenant_id', shop::text, true);
  perform 1 from shop_deletions where shop_id = shop and cancelled_at is null and done_at is null and due_at <= now() for update;
  if not found then raise exception 'no deletion of this shop is due'; end if;
  perform 1 from tenants where id = shop and status = 'closed' for update;
  if not found then raise exception 'the shop is not closed'; end if;

  select array_agg(c.relname::text) into todo
    from app.table_kinds k join pg_class c on c.oid = k.tbl
   where k.kind not like 'platform%' and c.relname <> all (kept);
  -- Children before parents, found by trying: a table that is still referred to waits for the next round.
  while coalesce(array_length(todo, 1), 0) > 0 loop
    blocked := array[]::text[];
    foreach t in array todo loop
      begin
        execute format('delete from public.%I where tenant_id = $1', t) using shop;
        get diagnostics n = row_count;
        total := total + n;
      exception when foreign_key_violation or restrict_violation then
        blocked := blocked || t;
      end;
    end loop;
    if array_length(blocked, 1) = array_length(todo, 1) then raise exception 'these tables refer to each other: %', blocked; end if;
    todo := blocked;
  end loop;

  -- The name stays for DevEngine's own books; the address is free again.
  update tenants set slug = 'deleted-' || replace(id::text, '-', ''), owner_name = null, owner_phone = null, district = null, erased_at = now() where id = shop;
  update shop_deletions set done_at = now() where shop_id = shop and cancelled_at is null and done_at is null;
  return total;
end
$fn$;
revoke all on function erase_shop(uuid) from public;
grant execute on function erase_shop(uuid) to devengine_app;

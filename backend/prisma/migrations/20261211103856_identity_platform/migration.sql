-- AlterTable
ALTER TABLE "tenants" ADD COLUMN     "current_period_end" TIMESTAMPTZ(3),
ADD COLUMN     "default_lang" TEXT NOT NULL DEFAULT 'en',
ADD COLUMN     "district" TEXT,
ADD COLUMN     "owner_name" TEXT,
ADD COLUMN     "owner_phone" TEXT,
ADD COLUMN     "plan_version_id" TEXT,
ADD COLUMN     "trial_ends_at" TIMESTAMPTZ(3),
ADD COLUMN     "vertical" TEXT NOT NULL DEFAULT 'general',
ALTER COLUMN "status" SET DEFAULT 'trialing';

-- CreateTable
CREATE TABLE "users" (
    "id" UUID NOT NULL,
    "phone" TEXT NOT NULL,
    "email" TEXT,
    "name" TEXT NOT NULL,
    "password_hash" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'active',
    "phone_verified_at" TIMESTAMPTZ(3),
    "last_login_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "auth_sessions" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "family_id" UUID NOT NULL,
    "token_hash" TEXT NOT NULL,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "replaced_at" TIMESTAMPTZ(3),
    "revoked_at" TIMESTAMPTZ(3),
    "user_agent" TEXT,
    "ip" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "auth_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "otp_codes" (
    "id" UUID NOT NULL,
    "phone" TEXT NOT NULL,
    "purpose" TEXT NOT NULL,
    "code_hash" TEXT NOT NULL,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "consumed_at" TIMESTAMPTZ(3),
    "ip" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "otp_codes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "platform_users" (
    "id" UUID NOT NULL,
    "email" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "password_hash" TEXT NOT NULL,
    "role" TEXT NOT NULL DEFAULT 'viewer',
    "status" TEXT NOT NULL DEFAULT 'active',
    "totp_secret_enc" TEXT,
    "totp_enabled_at" TIMESTAMPTZ(3),
    "failed_logins" INTEGER NOT NULL DEFAULT 0,
    "locked_until" TIMESTAMPTZ(3),
    "last_login_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "platform_users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "platform_sessions" (
    "id" UUID NOT NULL,
    "platform_user_id" UUID NOT NULL,
    "family_id" UUID NOT NULL,
    "token_hash" TEXT NOT NULL,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "replaced_at" TIMESTAMPTZ(3),
    "revoked_at" TIMESTAMPTZ(3),
    "user_agent" TEXT,
    "ip" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "platform_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "plans" (
    "id" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "name_en" TEXT NOT NULL,
    "name_bn" TEXT NOT NULL,
    "visibility" TEXT NOT NULL,
    "sort" INTEGER NOT NULL,
    "badge" TEXT,
    "archived_at" TIMESTAMPTZ(3),

    CONSTRAINT "plans_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "plan_versions" (
    "id" TEXT NOT NULL,
    "plan_id" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "note" TEXT,
    "price_month" BIGINT NOT NULL,
    "price_year" BIGINT NOT NULL,
    "setup_fee" BIGINT NOT NULL,
    "trial_days" INTEGER NOT NULL,
    "overage_allowed" BOOLEAN NOT NULL,
    "features" TEXT[],
    "limits" JSONB NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "plan_versions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "addons" (
    "id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "name_en" TEXT NOT NULL,
    "name_bn" TEXT NOT NULL,
    "description" TEXT,
    "billing" TEXT NOT NULL,
    "price" BIGINT NOT NULL,
    "grants_features" TEXT[],
    "limit_increments" JSONB NOT NULL,
    "max_qty" INTEGER NOT NULL,
    "allowed_plan_ids" TEXT[],
    "archived" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "addons_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "feature_settings" (
    "key" TEXT NOT NULL,
    "label_en" TEXT,
    "label_bn" TEXT,
    "description" TEXT,
    "beta" BOOLEAN,
    "show_on_pricing" BOOLEAN,
    "paused_at" TIMESTAMPTZ(3),
    "paused_reason" TEXT,
    "paused_by" TEXT,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "feature_settings_pkey" PRIMARY KEY ("key")
);

-- CreateTable
CREATE TABLE "tenant_members" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "role_id" TEXT NOT NULL,
    "is_owner" BOOLEAN NOT NULL DEFAULT false,
    "branch_ids" UUID[],
    "status" TEXT NOT NULL DEFAULT 'active',
    "pin_hash" TEXT,
    "pin_failed" INTEGER NOT NULL DEFAULT 0,
    "pin_locked_until" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "tenant_members_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tenant_addons" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "addon_id" TEXT NOT NULL,
    "qty" INTEGER NOT NULL DEFAULT 1,
    "starts_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "ends_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "tenant_addons_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tenant_overrides" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "value" JSONB NOT NULL,
    "reason" TEXT NOT NULL,
    "expires_at" TIMESTAMPTZ(3),
    "created_by" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "revoked_at" TIMESTAMPTZ(3),

    CONSTRAINT "tenant_overrides_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tenant_usage" (
    "tenant_id" UUID NOT NULL,
    "key" TEXT NOT NULL,
    "used" BIGINT NOT NULL DEFAULT 0,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "tenant_usage_pkey" PRIMARY KEY ("tenant_id","key")
);

-- CreateTable
CREATE TABLE "subscription_events" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "from_status" TEXT,
    "to_status" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "actor" TEXT NOT NULL,
    "at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "subscription_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "shop_applications" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "business_name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "owner_name" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "email" TEXT,
    "vertical" TEXT NOT NULL DEFAULT 'general',
    "district" TEXT,
    "address" TEXT,
    "requested_plan_id" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "details" JSONB NOT NULL DEFAULT '{}',
    "checklist" JSONB NOT NULL DEFAULT '{}',
    "message" TEXT,
    "decided_at" TIMESTAMPTZ(3),
    "decided_by" TEXT,
    "tenant_id" UUID,
    "submitted_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "shop_applications_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "audit_log" (
    "id" UUID NOT NULL,
    "tenant_id" UUID,
    "actor_kind" TEXT NOT NULL,
    "actor_id" TEXT,
    "action" TEXT NOT NULL,
    "target" TEXT,
    "details" JSONB NOT NULL DEFAULT '{}',
    "request_id" TEXT,
    "at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "audit_log_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "users_phone_key" ON "users"("phone");

-- CreateIndex
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");

-- CreateIndex
CREATE UNIQUE INDEX "auth_sessions_token_hash_key" ON "auth_sessions"("token_hash");

-- CreateIndex
CREATE INDEX "auth_sessions_family_id_idx" ON "auth_sessions"("family_id");

-- CreateIndex
CREATE INDEX "otp_codes_phone_purpose_created_at_idx" ON "otp_codes"("phone", "purpose", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "platform_users_email_key" ON "platform_users"("email");

-- CreateIndex
CREATE UNIQUE INDEX "platform_sessions_token_hash_key" ON "platform_sessions"("token_hash");

-- CreateIndex
CREATE INDEX "platform_sessions_family_id_idx" ON "platform_sessions"("family_id");

-- CreateIndex
CREATE UNIQUE INDEX "plans_slug_key" ON "plans"("slug");

-- CreateIndex
CREATE UNIQUE INDEX "plan_versions_plan_id_version_key" ON "plan_versions"("plan_id", "version");

-- CreateIndex
CREATE UNIQUE INDEX "addons_key_key" ON "addons"("key");

-- CreateIndex
CREATE INDEX "tenant_members_user_id_idx" ON "tenant_members"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "tenant_members_tenant_id_id_key" ON "tenant_members"("tenant_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "tenant_members_tenant_id_user_id_key" ON "tenant_members"("tenant_id", "user_id");

-- CreateIndex
CREATE UNIQUE INDEX "tenant_addons_tenant_id_id_key" ON "tenant_addons"("tenant_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "tenant_overrides_tenant_id_id_key" ON "tenant_overrides"("tenant_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "subscription_events_tenant_id_id_key" ON "subscription_events"("tenant_id", "id");

-- CreateIndex
CREATE INDEX "shop_applications_status_submitted_at_idx" ON "shop_applications"("status", "submitted_at");

-- CreateIndex
CREATE INDEX "audit_log_tenant_id_at_idx" ON "audit_log"("tenant_id", "at");

-- AddForeignKey
ALTER TABLE "tenants" ADD CONSTRAINT "tenants_plan_version_id_fkey" FOREIGN KEY ("plan_version_id") REFERENCES "plan_versions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "auth_sessions" ADD CONSTRAINT "auth_sessions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "platform_sessions" ADD CONSTRAINT "platform_sessions_platform_user_id_fkey" FOREIGN KEY ("platform_user_id") REFERENCES "platform_users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "plan_versions" ADD CONSTRAINT "plan_versions_plan_id_fkey" FOREIGN KEY ("plan_id") REFERENCES "plans"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tenant_members" ADD CONSTRAINT "tenant_members_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tenant_members" ADD CONSTRAINT "tenant_members_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tenant_addons" ADD CONSTRAINT "tenant_addons_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tenant_overrides" ADD CONSTRAINT "tenant_overrides_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tenant_usage" ADD CONSTRAINT "tenant_usage_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "subscription_events" ADD CONSTRAINT "subscription_events_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shop_applications" ADD CONSTRAINT "shop_applications_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ═════════════════════════════════════════════════════════════════════════════════════
-- Row-level security for H1. Three scopes, each set per transaction by a wrapper in src/db/:
--   shop      app.tenant_id = <uuid>   TenantDb      the tenant_isolation policy
--   platform  app.platform  = 'on'     PlatformDb    Super Admin (every call audited)
--   auth      app.scope     = 'auth'   AuthDb        sign-in, sessions, OTP, applications
-- ═════════════════════════════════════════════════════════════════════════════════════

-- Global (non-shop) tables come in three kinds too.
alter table app.table_kinds drop constraint table_kinds_kind_check;
alter table app.table_kinds add constraint table_kinds_kind_check
  check (kind in ('ledger', 'record', 'ephemeral', 'platform', 'platform_ledger', 'platform_ephemeral'));

create or replace function app.grant_app(tbl regclass, kind text) returns void
language plpgsql as $fn$
begin
  insert into app.table_kinds (tbl, kind) values (tbl, kind)
    on conflict on constraint table_kinds_pkey do update set kind = excluded.kind;
  execute format('revoke all on %s from devengine_app', tbl);
  case kind
    when 'ledger', 'platform_ledger' then
      execute format('grant select, insert on %s to devengine_app', tbl);
    when 'record', 'platform' then
      execute format('grant select, insert, update on %s to devengine_app', tbl);
    when 'ephemeral', 'platform_ephemeral' then
      execute format('grant select, insert, update, delete on %s to devengine_app', tbl);
    else raise exception 'unknown table kind %', kind;
  end case;
end
$fn$;

-- Super Admin may read and change a table (shop tables keep tenant_isolation for the shop itself).
create function app.enable_platform_access(tbl regclass) returns void
language plpgsql as $fn$
begin
  execute format('drop policy if exists platform_all on %s', tbl);
  execute format($p$create policy platform_all on %s for all
      using (current_setting('app.platform', true) = 'on')
      with check (current_setting('app.platform', true) = 'on')$p$, tbl);
end
$fn$;

-- The sign-in flow may read and write a table.
create function app.enable_auth_access(tbl regclass, read_only boolean) returns void
language plpgsql as $fn$
begin
  execute format('drop policy if exists auth_scope on %s', tbl);
  if read_only then
    execute format($p$create policy auth_scope on %s for select
        using (current_setting('app.scope', true) = 'auth')$p$, tbl);
  else
    execute format($p$create policy auth_scope on %s for all
        using (current_setting('app.scope', true) = 'auth')
        with check (current_setting('app.scope', true) = 'auth')$p$, tbl);
  end if;
end
$fn$;

-- Everyone may read a table (plan catalogue: shops show "included in Growth" hints).
create function app.enable_public_read(tbl regclass) returns void
language plpgsql as $fn$
begin
  execute format('drop policy if exists public_read on %s', tbl);
  execute format('create policy public_read on %s for select using (true)', tbl);
end
$fn$;

-- Turns RLS on and forces it, for global tables (shop tables use app.enable_tenant_rls).
create function app.force_rls(tbl regclass) returns void
language plpgsql as $fn$
begin
  execute format('alter table %s enable row level security', tbl);
  execute format('alter table %s force row level security', tbl);
end
$fn$;

-- People and sign-in: only the auth scope (Super Admin may read users for shop owner contact).
select app.force_rls('users');              select app.enable_auth_access('users', false);
select app.enable_platform_access('users'); select app.grant_app('users', 'platform');
select app.force_rls('auth_sessions');      select app.enable_auth_access('auth_sessions', false);     select app.grant_app('auth_sessions', 'platform_ephemeral');
select app.force_rls('otp_codes');          select app.enable_auth_access('otp_codes', false);         select app.grant_app('otp_codes', 'platform_ephemeral');
select app.force_rls('platform_users');     select app.enable_auth_access('platform_users', false);
select app.enable_platform_access('platform_users');                                                    select app.grant_app('platform_users', 'platform');
select app.force_rls('platform_sessions');  select app.enable_auth_access('platform_sessions', false); select app.grant_app('platform_sessions', 'platform_ephemeral');

-- Plan catalogue: everyone reads, Super Admin writes; plan versions are never edited.
select app.force_rls('plans');            select app.enable_public_read('plans');            select app.enable_platform_access('plans');            select app.grant_app('plans', 'platform');
select app.force_rls('plan_versions');    select app.enable_public_read('plan_versions');    select app.enable_platform_access('plan_versions');    select app.grant_app('plan_versions', 'platform_ledger');
select app.force_rls('addons');           select app.enable_public_read('addons');           select app.enable_platform_access('addons');           select app.grant_app('addons', 'platform');
select app.force_rls('feature_settings'); select app.enable_public_read('feature_settings'); select app.enable_platform_access('feature_settings'); select app.grant_app('feature_settings', 'platform');

-- tenants: sign-in may look a shop up by slug.
select app.enable_auth_access('tenants', true);

-- Shop tables: the shop sees its own rows; Super Admin manages them; sign-in reads memberships.
select app.enable_tenant_rls('tenant_members');      select app.enable_platform_access('tenant_members');
select app.enable_auth_access('tenant_members', true);                                                  select app.grant_app('tenant_members', 'record');
select app.enable_tenant_rls('tenant_addons');       select app.enable_platform_access('tenant_addons');       select app.grant_app('tenant_addons', 'record');
select app.enable_tenant_rls('tenant_overrides');    select app.enable_platform_access('tenant_overrides');    select app.grant_app('tenant_overrides', 'record');
select app.enable_tenant_rls('tenant_usage');        select app.enable_platform_access('tenant_usage');        select app.grant_app('tenant_usage', 'record');
select app.enable_tenant_rls('subscription_events'); select app.enable_platform_access('subscription_events'); select app.grant_app('subscription_events', 'ledger');
select app.enable_platform_access('branches');

-- Applications: written by the applicant (auth scope), decided by Super Admin.
select app.force_rls('shop_applications'); select app.enable_auth_access('shop_applications', false);
select app.enable_platform_access('shop_applications');                                                select app.grant_app('shop_applications', 'platform');

-- Audit log: append-only; a shop reads its own lines, Super Admin all; any scope may write.
select app.enable_tenant_rls('audit_log'); select app.enable_platform_access('audit_log');
create policy auth_insert on audit_log for insert with check (current_setting('app.scope', true) = 'auth');
select app.grant_app('audit_log', 'ledger');

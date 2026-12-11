-- CreateTable
CREATE TABLE "idempotency_keys" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "key" TEXT NOT NULL,
    "user_id" UUID,
    "method" TEXT NOT NULL,
    "path" TEXT NOT NULL,
    "request_hash" TEXT NOT NULL,
    "response_status" INTEGER,
    "response_body" JSONB,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "idempotency_keys_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "devices" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "branch_id" UUID,
    "name" TEXT NOT NULL,
    "token_hash" TEXT NOT NULL,
    "created_by" UUID NOT NULL,
    "last_seen_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "revoked_at" TIMESTAMPTZ(3),

    CONSTRAINT "devices_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "support_sessions" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "staff_id" UUID NOT NULL,
    "staff_name" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "emergency" BOOLEAN NOT NULL DEFAULT false,
    "status" TEXT NOT NULL DEFAULT 'requested',
    "requested_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "decided_at" TIMESTAMPTZ(3),
    "decided_by" TEXT,
    "starts_at" TIMESTAMPTZ(3),
    "ends_at" TIMESTAMPTZ(3),
    "ended_at" TIMESTAMPTZ(3),
    "ended_by" TEXT,

    CONSTRAINT "support_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "platform_settings" (
    "key" TEXT NOT NULL,
    "value" JSONB NOT NULL,
    "updated_by" TEXT,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "platform_settings_pkey" PRIMARY KEY ("key")
);

-- CreateTable
CREATE TABLE "platform_invites" (
    "id" UUID NOT NULL,
    "platform_user_id" UUID NOT NULL,
    "token_hash" TEXT NOT NULL,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "used_at" TIMESTAMPTZ(3),
    "created_by" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "platform_invites_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "idempotency_keys_expires_at_idx" ON "idempotency_keys"("expires_at");

-- CreateIndex
CREATE UNIQUE INDEX "idempotency_keys_tenant_id_id_key" ON "idempotency_keys"("tenant_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "idempotency_keys_tenant_id_key_key" ON "idempotency_keys"("tenant_id", "key");

-- CreateIndex
CREATE UNIQUE INDEX "devices_token_hash_key" ON "devices"("token_hash");

-- CreateIndex
CREATE UNIQUE INDEX "devices_tenant_id_id_key" ON "devices"("tenant_id", "id");

-- CreateIndex
CREATE INDEX "support_sessions_tenant_id_requested_at_idx" ON "support_sessions"("tenant_id", "requested_at");

-- CreateIndex
CREATE UNIQUE INDEX "support_sessions_tenant_id_id_key" ON "support_sessions"("tenant_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "platform_invites_token_hash_key" ON "platform_invites"("token_hash");

-- AddForeignKey
ALTER TABLE "devices" ADD CONSTRAINT "devices_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "support_sessions" ADD CONSTRAINT "support_sessions_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Row-level security ---------------------------------------------------------------------

-- idempotency_keys: the shop's own rows; deleted by the cleanup job after 7 days.
select app.enable_tenant_rls('idempotency_keys');   select app.grant_app('idempotency_keys', 'ephemeral');

-- devices: the shop's own tills. Never deleted (revoked_at).
select app.enable_tenant_rls('devices');            select app.grant_app('devices', 'record');

-- support_sessions: the shop sees and decides its own; Super Admin asks and ends; the
-- sign-in scope reads them to let a support token into the shop.
select app.enable_tenant_rls('support_sessions');   select app.enable_platform_access('support_sessions');
select app.enable_auth_access('support_sessions', true);
select app.grant_app('support_sessions', 'record');

-- platform_settings and invites: Super Admin only (the sign-in scope reads invites to accept them,
-- and reads settings for the default language and reserved shop addresses).
select app.force_rls('platform_settings'); select app.enable_platform_access('platform_settings');
select app.enable_auth_access('platform_settings', true);
select app.grant_app('platform_settings', 'platform');
select app.force_rls('platform_invites');  select app.enable_platform_access('platform_invites');
select app.enable_auth_access('platform_invites', false);
select app.grant_app('platform_invites', 'platform');

-- Usage counters for shops that already exist: staff (active members) and branches.
select set_config('app.platform', 'on', true);
insert into tenant_usage (tenant_id, key, used)
  select tenant_id, 'limit.staff', count(*) from tenant_members where status = 'active' group by tenant_id
  on conflict (tenant_id, key) do update set used = excluded.used;
insert into tenant_usage (tenant_id, key, used)
  select tenant_id, 'limit.branches', count(*) from branches where archived_at is null group by tenant_id
  on conflict (tenant_id, key) do update set used = excluded.used;

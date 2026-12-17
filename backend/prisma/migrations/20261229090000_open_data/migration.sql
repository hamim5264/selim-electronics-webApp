-- A shop's data is its own: the owner's copy of everything, moving in from a file, keys for other software, and webhooks.

-- AlterTable
ALTER TABLE "shop_exports" ADD COLUMN     "by_id" UUID,
ADD COLUMN     "kind" TEXT NOT NULL DEFAULT 'team';

-- CreateTable
CREATE TABLE "data_imports" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "file_name" TEXT NOT NULL,
    "branch_id" UUID,
    "on_existing" TEXT NOT NULL DEFAULT 'skip',
    "stock_mode" TEXT NOT NULL DEFAULT 'set',
    "status" TEXT NOT NULL DEFAULT 'queued',
    "total" INTEGER NOT NULL,
    "created_by" UUID NOT NULL,
    "created_by_name" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finished_at" TIMESTAMPTZ(3),
    "undone_at" TIMESTAMPTZ(3),
    "undone_by" UUID,
    "undone_by_name" TEXT,

    CONSTRAINT "data_imports_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "data_import_rows" (
    "tenant_id" UUID NOT NULL,
    "import_id" UUID NOT NULL,
    "line" INTEGER NOT NULL,
    "state" TEXT NOT NULL DEFAULT 'waiting',
    "data" JSONB NOT NULL DEFAULT '{}',
    "problem" JSONB,
    "entity_id" UUID,
    "undo" JSONB,

    CONSTRAINT "data_import_rows_pkey" PRIMARY KEY ("tenant_id","import_id","line")
);

-- CreateTable
CREATE TABLE "api_keys" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "key_hash" TEXT NOT NULL,
    "hint" TEXT NOT NULL,
    "scopes" TEXT[],
    "created_by" UUID NOT NULL,
    "created_by_name" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "last_used_at" TIMESTAMPTZ(3),
    "revoked_at" TIMESTAMPTZ(3),

    CONSTRAINT "api_keys_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "webhook_endpoints" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "url" TEXT NOT NULL,
    "events" TEXT[],
    "active" BOOLEAN NOT NULL DEFAULT true,
    "failures" INTEGER NOT NULL DEFAULT 0,
    "off_at" TIMESTAMPTZ(3),
    "last_ok_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "webhook_endpoints_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "webhook_deliveries" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "endpoint_id" UUID NOT NULL,
    "event" TEXT NOT NULL,
    "entity_id" UUID,
    "meta" JSONB NOT NULL DEFAULT '{}',
    "body" TEXT,
    "status" TEXT NOT NULL DEFAULT 'waiting',
    "tries" INTEGER NOT NULL DEFAULT 0,
    "next_try_at" TIMESTAMPTZ(3) DEFAULT CURRENT_TIMESTAMP,
    "http_status" INTEGER,
    "error" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "last_try_at" TIMESTAMPTZ(3),

    CONSTRAINT "webhook_deliveries_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "data_imports_tenant_id_created_at_idx" ON "data_imports"("tenant_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "data_imports_tenant_id_id_key" ON "data_imports"("tenant_id", "id");

-- CreateIndex
CREATE INDEX "data_import_rows_tenant_id_import_id_state_idx" ON "data_import_rows"("tenant_id", "import_id", "state");

-- CreateIndex
CREATE UNIQUE INDEX "api_keys_key_hash_key" ON "api_keys"("key_hash");

-- CreateIndex
CREATE UNIQUE INDEX "api_keys_tenant_id_id_key" ON "api_keys"("tenant_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "webhook_endpoints_tenant_id_id_key" ON "webhook_endpoints"("tenant_id", "id");

-- CreateIndex
CREATE INDEX "webhook_deliveries_tenant_id_status_next_try_at_idx" ON "webhook_deliveries"("tenant_id", "status", "next_try_at");

-- CreateIndex
CREATE INDEX "webhook_deliveries_tenant_id_endpoint_id_created_at_idx" ON "webhook_deliveries"("tenant_id", "endpoint_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "webhook_deliveries_tenant_id_id_key" ON "webhook_deliveries"("tenant_id", "id");

-- AddForeignKey
ALTER TABLE "data_imports" ADD CONSTRAINT "data_imports_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "data_import_rows" ADD CONSTRAINT "data_import_rows_tenant_id_import_id_fkey" FOREIGN KEY ("tenant_id", "import_id") REFERENCES "data_imports"("tenant_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "api_keys" ADD CONSTRAINT "api_keys_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "webhook_endpoints" ADD CONSTRAINT "webhook_endpoints_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "webhook_deliveries" ADD CONSTRAINT "webhook_deliveries_tenant_id_endpoint_id_fkey" FOREIGN KEY ("tenant_id", "endpoint_id") REFERENCES "webhook_endpoints"("tenant_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;


-- ═════ rules Prisma doesn't know ═════
alter table shop_exports add constraint shop_exports_kind_check check (kind in ('team', 'owner'));
-- one copy at a time for the owner, however often the button is pressed
create unique index shop_exports_one_owner_copy on shop_exports (shop_id) where kind = 'owner' and status = 'queued';

alter table data_imports add constraint data_imports_kind_check check (kind in ('customers', 'suppliers', 'products', 'stock'));
alter table data_imports add constraint data_imports_status_check check (status in ('queued', 'running', 'done', 'failed', 'undoing', 'undone'));
-- one at a time in a shop
create unique index data_imports_one_running on data_imports (tenant_id) where status in ('queued', 'running', 'undoing');
alter table data_import_rows add constraint data_import_rows_state_check check (state in ('waiting', 'created', 'updated', 'skipped', 'failed', 'undone', 'kept'));
alter table webhook_endpoints add constraint webhook_endpoints_url_check check (url like 'https://%' or url like 'http://127.0.0.1:%');
alter table webhook_deliveries add constraint webhook_deliveries_status_check check (status in ('waiting', 'sent', 'failed'));

-- ═════ row-level security and grants ═════
select app.enable_tenant_rls('data_imports');       select app.grant_app('data_imports', 'record');
select app.enable_tenant_rls('data_import_rows');   select app.grant_app('data_import_rows', 'record');
select app.enable_tenant_rls('api_keys');           select app.grant_app('api_keys', 'record');
-- A request with a key says only the key: which shop it belongs to is looked up by its hash, in the sign-in scope.
select app.enable_auth_access('api_keys', true);
-- The job that sends webhooks asks every minute which shops have one waiting, without opening each shop.
select app.enable_auth_access('webhook_deliveries', true);
create index webhook_deliveries_due on webhook_deliveries (next_try_at) where status = 'waiting';
select app.enable_tenant_rls('webhook_endpoints');  select app.grant_app('webhook_endpoints', 'ephemeral');
select app.enable_tenant_rls('webhook_deliveries'); select app.grant_app('webhook_deliveries', 'ephemeral');

-- ═════ lists that grew ═════
alter table export_jobs drop constraint export_jobs_format_ok;
alter table export_jobs add constraint export_jobs_format_ok check (format in ('csv', 'pdf', 'xlsx'));
-- One more kind of notice, added to whatever kinds there are by now: other changes add theirs too.
do $do$
declare def text;
begin
  select pg_get_constraintdef(oid) into def from pg_constraint where conname = 'notices_kind_check' and conrelid = 'notices'::regclass;
  execute 'alter table notices drop constraint notices_kind_check';
  execute 'alter table notices add constraint notices_kind_check check (kind = ''data'' or ' || regexp_replace(def, '^CHECK ', '') || ')';
end
$do$;

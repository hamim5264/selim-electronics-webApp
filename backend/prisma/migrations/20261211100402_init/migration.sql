-- H0 foundation: tenant-isolation helpers, then the first two tables.
-- Every later migration that creates a table ends with the two helper calls (backend/AGENTS.md §3):
--   select app.enable_tenant_rls('<table>');            -- shop tables
--   select app.grant_app('<table>', '<kind>');          -- every table: 'ledger' | 'record' | 'ephemeral' | 'platform'

create schema if not exists app;
revoke all on schema app from public;

-- Which kind each table is. The RLS check (npm run db:check-rls, and the test suite) uses it to
-- verify grants: ledgers get no update/delete, records no delete.
create table app.table_kinds (
  tbl  regclass primary key,
  kind text not null check (kind in ('ledger', 'record', 'ephemeral', 'platform'))
);

-- Enable + force row-level security on a shop table and add the tenant_isolation policy.
-- With no tenant set, current_setting(..., true) is null or '' -> the policy matches no rows (fails closed).
create function app.enable_tenant_rls(tbl regclass) returns void
language plpgsql as $fn$
begin
  execute format('alter table %s enable row level security', tbl);
  execute format('alter table %s force row level security', tbl);
  execute format('drop policy if exists tenant_isolation on %s', tbl);
  execute format(
    'create policy tenant_isolation on %s
       using      (tenant_id = nullif(current_setting(''app.tenant_id'', true), '''')::uuid)
       with check (tenant_id = nullif(current_setting(''app.tenant_id'', true), '''')::uuid)', tbl);
end
$fn$;

-- Grant the app role exactly what the table kind allows, and record the kind.
--   ledger    select, insert            (append-only; corrections are reversing entries)
--   record    select, insert, update    (business records are archived, never deleted)
--   ephemeral select, insert, update, delete  (sessions, idempotency keys, carts, ...)
--   platform  select, insert, update    (platform tables; row access decided by their own policies)
create function app.grant_app(tbl regclass, kind text) returns void
language plpgsql as $fn$
begin
  insert into app.table_kinds (tbl, kind) values (tbl, kind)
    on conflict on constraint table_kinds_pkey do update set kind = excluded.kind;
  execute format('revoke all on %s from devengine_app', tbl);
  case kind
    when 'ledger'    then execute format('grant select, insert on %s to devengine_app', tbl);
    when 'record'    then execute format('grant select, insert, update on %s to devengine_app', tbl);
    when 'platform'  then execute format('grant select, insert, update on %s to devengine_app', tbl);
    when 'ephemeral' then execute format('grant select, insert, update, delete on %s to devengine_app', tbl);
    else raise exception 'unknown table kind %', kind;
  end case;
end
$fn$;

alter default privileges for role devengine_owner in schema public grant usage, select on sequences to devengine_app;

-- CreateTable
CREATE TABLE "tenants" (
    "id" UUID NOT NULL,
    "slug" TEXT NOT NULL,
    "name_en" TEXT NOT NULL,
    "name_bn" TEXT,
    "status" TEXT NOT NULL DEFAULT 'trial',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "tenants_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "branches" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "name_en" TEXT NOT NULL,
    "name_bn" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "archived_at" TIMESTAMPTZ(3),

    CONSTRAINT "branches_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "tenants_slug_key" ON "tenants"("slug");

-- CreateIndex
CREATE UNIQUE INDEX "branches_tenant_id_id_key" ON "branches"("tenant_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "branches_tenant_id_code_key" ON "branches"("tenant_id", "code");

-- AddForeignKey
ALTER TABLE "branches" ADD CONSTRAINT "branches_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Row-level security -------------------------------------------------------

-- tenants (platform table): a shop sees only its own row and can't change it;
-- Super Admin (PlatformDb sets app.platform = 'on') sees and changes all rows.
alter table tenants enable row level security;
alter table tenants force row level security;
create policy tenant_self on tenants for select
  using (id = nullif(current_setting('app.tenant_id', true), '')::uuid);
create policy platform_all on tenants for all
  using (current_setting('app.platform', true) = 'on')
  with check (current_setting('app.platform', true) = 'on');
select app.grant_app('tenants', 'platform');

-- branches (shop table)
select app.enable_tenant_rls('branches');
select app.grant_app('branches', 'record');

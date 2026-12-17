-- AlterTable
ALTER TABLE "users" ADD COLUMN     "prefs" JSONB NOT NULL DEFAULT '{}';

-- CreateTable
CREATE TABLE "feature_flags" (
    "key" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "mode" TEXT NOT NULL DEFAULT 'off',
    "percent" INTEGER NOT NULL DEFAULT 0,
    "tenant_ids" UUID[] DEFAULT ARRAY[]::UUID[],
    "updated_by" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "feature_flags_pkey" PRIMARY KEY ("key")
);

-- CreateTable
CREATE TABLE "announcements" (
    "id" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "tone" TEXT NOT NULL,
    "title_en" TEXT NOT NULL,
    "title_bn" TEXT NOT NULL DEFAULT '',
    "body_en" TEXT NOT NULL,
    "body_bn" TEXT NOT NULL DEFAULT '',
    "cta_label" TEXT,
    "cta_url" TEXT,
    "target" JSONB NOT NULL,
    "starts_at" TIMESTAMPTZ(3) NOT NULL,
    "ends_at" TIMESTAMPTZ(3),
    "created_by" UUID NOT NULL,
    "created_by_name" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "archived_at" TIMESTAMPTZ(3),

    CONSTRAINT "announcements_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "support_tickets" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "no" SERIAL NOT NULL,
    "subject" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "priority" TEXT NOT NULL DEFAULT 'normal',
    "status" TEXT NOT NULL DEFAULT 'open',
    "assignee_id" UUID,
    "opened_by" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "sla_due_at" TIMESTAMPTZ(3) NOT NULL,
    "solved_at" TIMESTAMPTZ(3),

    CONSTRAINT "support_tickets_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "support_messages" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "ticket_id" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "author_id" UUID NOT NULL,
    "author_name" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "support_messages_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "doc_sequences" (
    "tenant_id" UUID NOT NULL,
    "scope" TEXT NOT NULL DEFAULT 'shop',
    "doc" TEXT NOT NULL,
    "year" INTEGER NOT NULL,
    "next" INTEGER NOT NULL DEFAULT 1,

    CONSTRAINT "doc_sequences_pkey" PRIMARY KEY ("tenant_id","scope","doc","year")
);

-- CreateIndex
CREATE INDEX "announcements_starts_at_idx" ON "announcements"("starts_at");

-- CreateIndex
CREATE UNIQUE INDEX "support_tickets_no_key" ON "support_tickets"("no");

-- CreateIndex
CREATE INDEX "support_tickets_status_sla_due_at_idx" ON "support_tickets"("status", "sla_due_at");

-- CreateIndex
CREATE UNIQUE INDEX "support_tickets_tenant_id_id_key" ON "support_tickets"("tenant_id", "id");

-- CreateIndex
CREATE INDEX "support_messages_tenant_id_ticket_id_at_idx" ON "support_messages"("tenant_id", "ticket_id", "at");

-- CreateIndex
CREATE UNIQUE INDEX "support_messages_tenant_id_id_key" ON "support_messages"("tenant_id", "id");

-- AddForeignKey
ALTER TABLE "support_tickets" ADD CONSTRAINT "support_tickets_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "support_messages" ADD CONSTRAINT "support_messages_tenant_id_ticket_id_fkey" FOREIGN KEY ("tenant_id", "ticket_id") REFERENCES "support_tickets"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Row-level security ---------------------------------------------------------------------

-- Super Admin writes; shops read them (the server decides what is for them and returns only that).
select app.force_rls('feature_flags');  select app.enable_platform_access('feature_flags');
select app.enable_public_read('feature_flags'); select app.grant_app('feature_flags', 'platform');
select app.force_rls('announcements');  select app.enable_platform_access('announcements');
select app.enable_public_read('announcements'); select app.grant_app('announcements', 'platform');

-- Tickets: the shop sees its own; Super Admin sees and answers all of them.
select app.enable_tenant_rls('support_tickets');   select app.enable_platform_access('support_tickets');
select app.grant_app('support_tickets', 'record');
grant usage on sequence support_tickets_no_seq to devengine_app;
alter sequence support_tickets_no_seq restart with 1001;
select app.enable_tenant_rls('support_messages');  select app.enable_platform_access('support_messages');
select app.grant_app('support_messages', 'ledger');
-- Internal notes never reach a shop, whatever query the shop's code runs; a shop can't write as staff either.
create policy internal_notes_hidden on support_messages as restrictive for select
  using (kind <> 'note' or current_setting('app.platform', true) = 'on');
create policy shop_writes_as_shop on support_messages as restrictive for insert
  with check (kind = 'shop' or current_setting('app.platform', true) = 'on');

-- Document numbers: rows are created on first use and only ever increase.
select app.enable_tenant_rls('doc_sequences');     select app.grant_app('doc_sequences', 'record');

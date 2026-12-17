-- CreateTable
CREATE TABLE "service_jobs" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "number" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'received',
    "branch_id" UUID NOT NULL,
    "customer_id" UUID,
    "name" TEXT NOT NULL DEFAULT '',
    "phone" TEXT NOT NULL DEFAULT '',
    "product_id" UUID,
    "serial_id" UUID,
    "sale_id" UUID,
    "sale_line" INTEGER,
    "device" TEXT NOT NULL,
    "serial_no" TEXT,
    "warranty_until" TIMESTAMPTZ(3),
    "problem" TEXT NOT NULL,
    "condition" TEXT,
    "accessories" TEXT,
    "technician_id" UUID,
    "technician_name" TEXT,
    "promised_on" DATE,
    "estimate" BIGINT,
    "service_charge" BIGINT NOT NULL DEFAULT 0,
    "supplier_id" UUID,
    "result" TEXT,
    "result_note" TEXT,
    "new_serial_id" UUID,
    "bill_sale_id" UUID,
    "search_text" TEXT NOT NULL,
    "by_id" UUID NOT NULL,
    "by_name" TEXT NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "closed_at" TIMESTAMPTZ(3),

    CONSTRAINT "service_jobs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "service_job_parts" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "job_id" UUID NOT NULL,
    "product_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "qty" DECIMAL(14,3) NOT NULL,
    "price" BIGINT NOT NULL,
    "cost" BIGINT NOT NULL,
    "free" BOOLEAN NOT NULL DEFAULT false,
    "serial_ids" UUID[] DEFAULT ARRAY[]::UUID[],
    "serial_nos" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "batches" JSONB,
    "by_name" TEXT NOT NULL,
    "at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "removed_at" TIMESTAMPTZ(3),

    CONSTRAINT "service_job_parts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "service_job_events" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "job_id" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "from_status" TEXT,
    "to_status" TEXT,
    "note" TEXT,
    "by_name" TEXT NOT NULL,
    "at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "service_job_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "service_job_photos" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "job_id" UUID NOT NULL,
    "photo_key" TEXT NOT NULL,
    "at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "service_job_photos_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "kisti_plans" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "number" TEXT NOT NULL,
    "customer_id" UUID NOT NULL,
    "sale_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'running',
    "principal" BIGINT NOT NULL,
    "charge" BIGINT NOT NULL DEFAULT 0,
    "charge_entry_id" UUID,
    "every" TEXT NOT NULL,
    "count" INTEGER NOT NULL,
    "paid" BIGINT NOT NULL DEFAULT 0,
    "returned" BIGINT NOT NULL DEFAULT 0,
    "next_due" DATE,
    "guarantor_name" TEXT,
    "guarantor_phone" TEXT,
    "guarantor_nid" TEXT,
    "guarantor_address" TEXT,
    "guarantor_photo_key" TEXT,
    "remind" BOOLEAN NOT NULL DEFAULT true,
    "reminded_due" DATE,
    "reminded_on" DATE,
    "note" TEXT,
    "close_reason" TEXT,
    "by_id" UUID NOT NULL,
    "by_name" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "closed_at" TIMESTAMPTZ(3),

    CONSTRAINT "kisti_plans_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "kisti_dues" (
    "tenant_id" UUID NOT NULL,
    "plan_id" UUID NOT NULL,
    "pos" INTEGER NOT NULL,
    "due_on" DATE NOT NULL,
    "amount" BIGINT NOT NULL,

    CONSTRAINT "kisti_dues_pkey" PRIMARY KEY ("tenant_id","plan_id","pos")
);

-- CreateTable
CREATE TABLE "kisti_payments" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "plan_id" UUID NOT NULL,
    "entry_id" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "amount" BIGINT NOT NULL,
    "at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "kisti_payments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "used_purchases" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "number" TEXT NOT NULL,
    "branch_id" UUID NOT NULL,
    "product_id" UUID NOT NULL,
    "grn_id" UUID NOT NULL,
    "supplier_id" UUID NOT NULL,
    "serial_id" UUID,
    "serial_no" TEXT,
    "grade" TEXT NOT NULL,
    "condition" TEXT,
    "price" BIGINT NOT NULL,
    "method" TEXT NOT NULL,
    "reference" TEXT,
    "session_id" UUID,
    "seller_name" TEXT NOT NULL,
    "seller_phone" TEXT NOT NULL,
    "seller_nid" TEXT NOT NULL,
    "seller_address" TEXT,
    "nid_photo_key" TEXT,
    "item_photo_key" TEXT,
    "note" TEXT,
    "search_text" TEXT NOT NULL,
    "by_id" UUID NOT NULL,
    "by_name" TEXT NOT NULL,
    "at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "used_purchases_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "service_jobs_tenant_id_status_promised_on_idx" ON "service_jobs"("tenant_id", "status", "promised_on");

-- CreateIndex
CREATE INDEX "service_jobs_tenant_id_serial_id_idx" ON "service_jobs"("tenant_id", "serial_id");

-- CreateIndex
CREATE INDEX "service_jobs_tenant_id_sale_id_idx" ON "service_jobs"("tenant_id", "sale_id");

-- CreateIndex
CREATE INDEX "service_jobs_tenant_id_customer_id_idx" ON "service_jobs"("tenant_id", "customer_id");

-- CreateIndex
CREATE INDEX "service_jobs_tenant_id_created_at_idx" ON "service_jobs"("tenant_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "service_jobs_tenant_id_id_key" ON "service_jobs"("tenant_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "service_jobs_tenant_id_number_key" ON "service_jobs"("tenant_id", "number");

-- CreateIndex
CREATE UNIQUE INDEX "service_jobs_tenant_id_bill_sale_id_key" ON "service_jobs"("tenant_id", "bill_sale_id");

-- CreateIndex
CREATE INDEX "service_job_parts_tenant_id_job_id_idx" ON "service_job_parts"("tenant_id", "job_id");

-- CreateIndex
CREATE UNIQUE INDEX "service_job_parts_tenant_id_id_key" ON "service_job_parts"("tenant_id", "id");

-- CreateIndex
CREATE INDEX "service_job_events_tenant_id_job_id_at_idx" ON "service_job_events"("tenant_id", "job_id", "at");

-- CreateIndex
CREATE UNIQUE INDEX "service_job_events_tenant_id_id_key" ON "service_job_events"("tenant_id", "id");

-- CreateIndex
CREATE INDEX "service_job_photos_tenant_id_job_id_idx" ON "service_job_photos"("tenant_id", "job_id");

-- CreateIndex
CREATE UNIQUE INDEX "service_job_photos_tenant_id_id_key" ON "service_job_photos"("tenant_id", "id");

-- CreateIndex
CREATE INDEX "kisti_plans_tenant_id_status_next_due_idx" ON "kisti_plans"("tenant_id", "status", "next_due");

-- CreateIndex
CREATE INDEX "kisti_plans_tenant_id_customer_id_idx" ON "kisti_plans"("tenant_id", "customer_id");

-- CreateIndex
CREATE INDEX "kisti_plans_tenant_id_sale_id_idx" ON "kisti_plans"("tenant_id", "sale_id");

-- CreateIndex
CREATE UNIQUE INDEX "kisti_plans_tenant_id_id_key" ON "kisti_plans"("tenant_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "kisti_plans_tenant_id_number_key" ON "kisti_plans"("tenant_id", "number");

-- CreateIndex
CREATE UNIQUE INDEX "kisti_plans_tenant_id_charge_entry_id_key" ON "kisti_plans"("tenant_id", "charge_entry_id");

-- CreateIndex
CREATE INDEX "kisti_payments_tenant_id_entry_id_idx" ON "kisti_payments"("tenant_id", "entry_id");

-- CreateIndex
CREATE UNIQUE INDEX "kisti_payments_tenant_id_id_key" ON "kisti_payments"("tenant_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "kisti_payments_tenant_id_plan_id_entry_id_kind_key" ON "kisti_payments"("tenant_id", "plan_id", "entry_id", "kind");

-- CreateIndex
CREATE INDEX "used_purchases_tenant_id_at_idx" ON "used_purchases"("tenant_id", "at");

-- CreateIndex
CREATE INDEX "used_purchases_tenant_id_serial_id_idx" ON "used_purchases"("tenant_id", "serial_id");

-- CreateIndex
CREATE UNIQUE INDEX "used_purchases_tenant_id_id_key" ON "used_purchases"("tenant_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "used_purchases_tenant_id_number_key" ON "used_purchases"("tenant_id", "number");

-- CreateIndex
CREATE UNIQUE INDEX "used_purchases_tenant_id_grn_id_key" ON "used_purchases"("tenant_id", "grn_id");

-- AddForeignKey
ALTER TABLE "service_jobs" ADD CONSTRAINT "service_jobs_tenant_id_branch_id_fkey" FOREIGN KEY ("tenant_id", "branch_id") REFERENCES "branches"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "service_jobs" ADD CONSTRAINT "service_jobs_tenant_id_customer_id_fkey" FOREIGN KEY ("tenant_id", "customer_id") REFERENCES "customers"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "service_jobs" ADD CONSTRAINT "service_jobs_tenant_id_product_id_fkey" FOREIGN KEY ("tenant_id", "product_id") REFERENCES "products"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "service_jobs" ADD CONSTRAINT "service_jobs_tenant_id_serial_id_fkey" FOREIGN KEY ("tenant_id", "serial_id") REFERENCES "serials"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "service_jobs" ADD CONSTRAINT "service_jobs_tenant_id_new_serial_id_fkey" FOREIGN KEY ("tenant_id", "new_serial_id") REFERENCES "serials"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "service_jobs" ADD CONSTRAINT "service_jobs_tenant_id_sale_id_fkey" FOREIGN KEY ("tenant_id", "sale_id") REFERENCES "sales"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "service_jobs" ADD CONSTRAINT "service_jobs_tenant_id_bill_sale_id_fkey" FOREIGN KEY ("tenant_id", "bill_sale_id") REFERENCES "sales"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "service_jobs" ADD CONSTRAINT "service_jobs_tenant_id_technician_id_fkey" FOREIGN KEY ("tenant_id", "technician_id") REFERENCES "tenant_members"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "service_jobs" ADD CONSTRAINT "service_jobs_tenant_id_supplier_id_fkey" FOREIGN KEY ("tenant_id", "supplier_id") REFERENCES "suppliers"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "service_job_parts" ADD CONSTRAINT "service_job_parts_tenant_id_job_id_fkey" FOREIGN KEY ("tenant_id", "job_id") REFERENCES "service_jobs"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "service_job_parts" ADD CONSTRAINT "service_job_parts_tenant_id_product_id_fkey" FOREIGN KEY ("tenant_id", "product_id") REFERENCES "products"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "service_job_events" ADD CONSTRAINT "service_job_events_tenant_id_job_id_fkey" FOREIGN KEY ("tenant_id", "job_id") REFERENCES "service_jobs"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "service_job_photos" ADD CONSTRAINT "service_job_photos_tenant_id_job_id_fkey" FOREIGN KEY ("tenant_id", "job_id") REFERENCES "service_jobs"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "kisti_plans" ADD CONSTRAINT "kisti_plans_tenant_id_customer_id_fkey" FOREIGN KEY ("tenant_id", "customer_id") REFERENCES "customers"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "kisti_plans" ADD CONSTRAINT "kisti_plans_tenant_id_sale_id_fkey" FOREIGN KEY ("tenant_id", "sale_id") REFERENCES "sales"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "kisti_plans" ADD CONSTRAINT "kisti_plans_tenant_id_branch_id_fkey" FOREIGN KEY ("tenant_id", "branch_id") REFERENCES "branches"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "kisti_plans" ADD CONSTRAINT "kisti_plans_tenant_id_charge_entry_id_fkey" FOREIGN KEY ("tenant_id", "charge_entry_id") REFERENCES "khata_entries"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "kisti_dues" ADD CONSTRAINT "kisti_dues_tenant_id_plan_id_fkey" FOREIGN KEY ("tenant_id", "plan_id") REFERENCES "kisti_plans"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "kisti_payments" ADD CONSTRAINT "kisti_payments_tenant_id_plan_id_fkey" FOREIGN KEY ("tenant_id", "plan_id") REFERENCES "kisti_plans"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "kisti_payments" ADD CONSTRAINT "kisti_payments_tenant_id_entry_id_fkey" FOREIGN KEY ("tenant_id", "entry_id") REFERENCES "khata_entries"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "used_purchases" ADD CONSTRAINT "used_purchases_tenant_id_branch_id_fkey" FOREIGN KEY ("tenant_id", "branch_id") REFERENCES "branches"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "used_purchases" ADD CONSTRAINT "used_purchases_tenant_id_product_id_fkey" FOREIGN KEY ("tenant_id", "product_id") REFERENCES "products"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "used_purchases" ADD CONSTRAINT "used_purchases_tenant_id_grn_id_fkey" FOREIGN KEY ("tenant_id", "grn_id") REFERENCES "grns"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "used_purchases" ADD CONSTRAINT "used_purchases_tenant_id_supplier_id_fkey" FOREIGN KEY ("tenant_id", "supplier_id") REFERENCES "suppliers"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "used_purchases" ADD CONSTRAINT "used_purchases_tenant_id_serial_id_fkey" FOREIGN KEY ("tenant_id", "serial_id") REFERENCES "serials"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- ── rules ────────────────────────────────────────────────────────────────────
alter table service_jobs
  add constraint service_jobs_kind_check check (kind in ('claim', 'repair')),
  add constraint service_jobs_status_check check (status in ('received', 'checking', 'waiting_parts', 'with_supplier', 'at_brand', 'ready', 'not_repairable', 'delivered', 'cancelled')),
  add constraint service_jobs_result_check check (result in ('repaired', 'replaced', 'money_back', 'refused')),
  add constraint service_jobs_replaced_check check (new_serial_id is null or (result is not null and result = 'replaced')),
  add constraint service_jobs_money_check check (coalesce(estimate, 0) >= 0 and service_charge >= 0);
alter table service_job_parts add constraint service_job_parts_qty_check check (qty > 0 and price >= 0 and cost >= 0);
-- One open job per piece: the same phone can't be at the counter twice.
create unique index service_jobs_one_open on service_jobs (tenant_id, serial_id) where serial_id is not null and status not in ('delivered', 'cancelled');

alter table kisti_plans
  add constraint kisti_plans_status_check check (status in ('running', 'finished', 'cancelled')),
  add constraint kisti_plans_every_check check (every in ('week', 'month')),
  add constraint kisti_plans_money_check check (principal > 0 and charge >= 0 and paid >= 0 and returned >= 0 and paid + returned <= principal + charge),
  add constraint kisti_plans_count_check check (count between 1 and 60);
-- One plan per sale at a time. A cancelled one makes room for another.
create unique index kisti_plans_one_per_sale on kisti_plans (tenant_id, sale_id) where status <> 'cancelled';
alter table kisti_dues add constraint kisti_dues_amount_check check (amount > 0);
alter table kisti_payments add constraint kisti_payments_kind_check check (kind in ('paid', 'returned') and amount <> 0);

alter table used_purchases
  add constraint used_purchases_grade_check check (grade in ('A', 'B', 'C', 'D')),
  add constraint used_purchases_price_check check (price > 0),
  add constraint used_purchases_session_check check (session_id is null or method = 'cash');

-- A serial is looked up by its number alone, in any product.
create index serials_tenant_id_serial_idx on serials (tenant_id, upper(serial));

-- ── who may do what ──────────────────────────────────────────────────────────
select app.enable_tenant_rls('service_jobs');       select app.grant_app('service_jobs', 'record');
select app.enable_tenant_rls('service_job_parts');  select app.grant_app('service_job_parts', 'record');
select app.enable_tenant_rls('service_job_events'); select app.grant_app('service_job_events', 'ledger');
select app.enable_tenant_rls('service_job_photos'); select app.grant_app('service_job_photos', 'ephemeral');
select app.enable_tenant_rls('kisti_plans');        select app.grant_app('kisti_plans', 'record');
select app.enable_tenant_rls('kisti_dues');         select app.grant_app('kisti_dues', 'ledger');
select app.enable_tenant_rls('kisti_payments');     select app.grant_app('kisti_payments', 'ledger');
select app.enable_tenant_rls('used_purchases');     select app.grant_app('used_purchases', 'ledger');

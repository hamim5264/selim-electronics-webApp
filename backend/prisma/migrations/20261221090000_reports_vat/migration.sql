-- H9 reports and VAT: the supplier's Mushak-6.3 on goods received, a buyer's BIN, debit notes (Mushak-6.8), exports, and the indexes reports read by date.
-- AlterTable
ALTER TABLE "customers" ADD COLUMN     "tax_id" TEXT;

-- AlterTable
ALTER TABLE "grns" ADD COLUMN     "vat_amount" BIGINT,
ADD COLUMN     "vat_invoice_date" DATE,
ADD COLUMN     "vat_invoice_no" TEXT,
ADD COLUMN     "vat_paid_by_bank" BOOLEAN;

-- CreateTable
CREATE TABLE "debit_notes" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "number" TEXT NOT NULL,
    "sale_id" UUID NOT NULL,
    "amount" BIGINT NOT NULL,
    "vat" BIGINT NOT NULL,
    "reason" TEXT NOT NULL,
    "by_id" UUID NOT NULL,
    "by_name" TEXT NOT NULL,
    "at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "debit_notes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "export_jobs" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "report" TEXT NOT NULL,
    "format" TEXT NOT NULL,
    "params" JSONB NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'queued',
    "file_name" TEXT NOT NULL,
    "file_key" TEXT,
    "error" TEXT,
    "by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "done_at" TIMESTAMPTZ(3),
    "expires_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "export_jobs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "debit_notes_tenant_id_at_idx" ON "debit_notes"("tenant_id", "at");

-- CreateIndex
CREATE INDEX "debit_notes_tenant_id_sale_id_idx" ON "debit_notes"("tenant_id", "sale_id");

-- CreateIndex
CREATE UNIQUE INDEX "debit_notes_tenant_id_id_key" ON "debit_notes"("tenant_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "debit_notes_tenant_id_number_key" ON "debit_notes"("tenant_id", "number");

-- CreateIndex
CREATE INDEX "export_jobs_tenant_id_expires_at_idx" ON "export_jobs"("tenant_id", "expires_at");

-- CreateIndex
CREATE INDEX "gift_card_txns_tenant_id_at_idx" ON "gift_card_txns"("tenant_id", "at");

-- CreateIndex
CREATE INDEX "grns_tenant_id_at_idx" ON "grns"("tenant_id", "at");

-- CreateIndex
CREATE INDEX "returns_tenant_id_at_idx" ON "returns"("tenant_id", "at");

-- CreateIndex
CREATE INDEX "stock_movements_tenant_id_at_idx" ON "stock_movements"("tenant_id", "at");

-- CreateIndex
CREATE INDEX "supplier_entries_tenant_id_at_idx" ON "supplier_entries"("tenant_id", "at");

-- CreateIndex
CREATE INDEX "transfers_tenant_id_sent_at_idx" ON "transfers"("tenant_id", "sent_at");

-- AddForeignKey
ALTER TABLE "debit_notes" ADD CONSTRAINT "debit_notes_tenant_id_sale_id_fkey" FOREIGN KEY ("tenant_id", "sale_id") REFERENCES "sales"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "export_jobs" ADD CONSTRAINT "export_jobs_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


alter table grns add constraint grns_vat_invoice_whole check (num_nonnulls(vat_invoice_no, vat_invoice_date, vat_amount, vat_paid_by_bank) in (0, 4));
alter table grns add constraint grns_vat_amount_ok check (vat_amount >= 0);
-- One supplier invoice is deducted once.
create unique index grns_vat_invoice_once on grns (tenant_id, supplier_id, upper(vat_invoice_no)) where vat_invoice_no is not null;
alter table debit_notes add constraint debit_notes_amount_ok check (amount > 0 and vat >= 0 and vat <= amount);
alter table export_jobs add constraint export_jobs_format_ok check (format in ('csv', 'pdf'));
alter table export_jobs add constraint export_jobs_status_ok check (status in ('queued', 'running', 'done', 'failed'));

select app.enable_tenant_rls('debit_notes'); select app.grant_app('debit_notes', 'ledger');
select app.enable_tenant_rls('export_jobs'); select app.grant_app('export_jobs', 'ephemeral');
-- A goods receipt stays as it was written, except for the supplier's tax invoice, which often comes later.
grant update (vat_invoice_no, vat_invoice_date, vat_amount, vat_paid_by_bank) on grns to devengine_app;

-- Bank, wallet and cash accounts; quotations and challans; monthly targets with commission.
-- CreateTable
CREATE TABLE "money_accounts" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "digits" TEXT,
    "branch_id" UUID,
    "opening" BIGINT NOT NULL DEFAULT 0,
    "start_day" DATE NOT NULL,
    "by_id" UUID NOT NULL,
    "by_name" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "archived_at" TIMESTAMPTZ(3),

    CONSTRAINT "money_accounts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "account_methods" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "account_id" UUID NOT NULL,
    "method" TEXT NOT NULL,
    "branch_id" UUID,
    "from_at" TIMESTAMPTZ(3) NOT NULL,
    "until_at" TIMESTAMPTZ(3),

    CONSTRAINT "account_methods_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "loans" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "number" TEXT NOT NULL,
    "direction" TEXT NOT NULL,
    "party" TEXT NOT NULL,
    "phone" TEXT,
    "note" TEXT,
    "by_id" UUID NOT NULL,
    "by_name" TEXT NOT NULL,
    "at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "loans_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "account_entries" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "number" TEXT NOT NULL,
    "account_id" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "amount" BIGINT NOT NULL,
    "group_id" UUID NOT NULL,
    "category" TEXT,
    "loan_id" UUID,
    "expense_id" UUID,
    "cash_move_id" UUID,
    "note" TEXT,
    "reverses" UUID,
    "reason" TEXT,
    "by_id" UUID NOT NULL,
    "by_name" TEXT NOT NULL,
    "at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "account_entries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "quotations" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "number" TEXT NOT NULL,
    "branch_id" UUID NOT NULL,
    "customer_id" UUID,
    "name" TEXT NOT NULL,
    "phone" TEXT,
    "address" TEXT,
    "status" TEXT NOT NULL DEFAULT 'draft',
    "valid_until" DATE NOT NULL,
    "terms" TEXT,
    "note" TEXT,
    "cart_discount" JSONB NOT NULL,
    "subtotal" BIGINT NOT NULL,
    "discount_total" BIGINT NOT NULL,
    "sd_total" BIGINT NOT NULL,
    "vat_total" BIGINT NOT NULL,
    "rounding" BIGINT NOT NULL,
    "total" BIGINT NOT NULL,
    "approved_by" TEXT,
    "sale_id" UUID,
    "by_id" UUID NOT NULL,
    "by_name" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "sent_at" TIMESTAMPTZ(3),
    "decided_at" TIMESTAMPTZ(3),

    CONSTRAINT "quotations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "quotation_lines" (
    "tenant_id" UUID NOT NULL,
    "quotation_id" UUID NOT NULL,
    "pos" INTEGER NOT NULL,
    "product_id" UUID,
    "name" TEXT NOT NULL,
    "qty" DECIMAL(14,3) NOT NULL,
    "unit_price" BIGINT NOT NULL,
    "discount" JSONB NOT NULL,
    "line_discount" BIGINT NOT NULL,
    "vat_rate" DECIMAL(5,2) NOT NULL,
    "sd_rate" DECIMAL(5,2) NOT NULL DEFAULT 0,
    "inclusive" BOOLEAN NOT NULL,
    "total" BIGINT NOT NULL,

    CONSTRAINT "quotation_lines_pkey" PRIMARY KEY ("tenant_id","quotation_id","pos")
);

-- CreateTable
CREATE TABLE "challans" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "number" TEXT NOT NULL,
    "branch_id" UUID NOT NULL,
    "sale_id" UUID,
    "quotation_id" UUID,
    "name" TEXT NOT NULL,
    "phone" TEXT,
    "address" TEXT NOT NULL,
    "vehicle" TEXT,
    "driver" TEXT,
    "driver_phone" TEXT,
    "note" TEXT,
    "by_id" UUID NOT NULL,
    "by_name" TEXT NOT NULL,
    "at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "cancelled_at" TIMESTAMPTZ(3),
    "cancel_reason" TEXT,
    "cancelled_by" TEXT,

    CONSTRAINT "challans_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "challan_lines" (
    "tenant_id" UUID NOT NULL,
    "challan_id" UUID NOT NULL,
    "pos" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "qty" DECIMAL(14,3) NOT NULL,
    "serial_nos" TEXT[] DEFAULT ARRAY[]::TEXT[],

    CONSTRAINT "challan_lines_pkey" PRIMARY KEY ("tenant_id","challan_id","pos")
);

-- CreateTable
CREATE TABLE "staff_targets" (
    "tenant_id" UUID NOT NULL,
    "member_id" UUID NOT NULL,
    "month" TEXT NOT NULL,
    "target" BIGINT NOT NULL DEFAULT 0,
    "base" TEXT NOT NULL DEFAULT 'sales',
    "rate" DECIMAL(5,2) NOT NULL DEFAULT 0,
    "above_only" BOOLEAN NOT NULL DEFAULT false,
    "in_payroll" BOOLEAN NOT NULL DEFAULT true,
    "by_name" TEXT NOT NULL,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "staff_targets_pkey" PRIMARY KEY ("tenant_id","member_id","month")
);

-- CreateIndex
CREATE UNIQUE INDEX "money_accounts_tenant_id_id_key" ON "money_accounts"("tenant_id", "id");

-- CreateIndex
CREATE INDEX "account_methods_tenant_id_method_idx" ON "account_methods"("tenant_id", "method");

-- CreateIndex
CREATE UNIQUE INDEX "account_methods_tenant_id_id_key" ON "account_methods"("tenant_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "loans_tenant_id_id_key" ON "loans"("tenant_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "loans_tenant_id_number_key" ON "loans"("tenant_id", "number");

-- CreateIndex
CREATE INDEX "account_entries_tenant_id_account_id_at_idx" ON "account_entries"("tenant_id", "account_id", "at");

-- CreateIndex
CREATE INDEX "account_entries_tenant_id_at_idx" ON "account_entries"("tenant_id", "at");

-- CreateIndex
CREATE INDEX "account_entries_tenant_id_group_id_idx" ON "account_entries"("tenant_id", "group_id");

-- CreateIndex
CREATE INDEX "account_entries_tenant_id_loan_id_idx" ON "account_entries"("tenant_id", "loan_id");

-- CreateIndex
CREATE UNIQUE INDEX "account_entries_tenant_id_id_key" ON "account_entries"("tenant_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "account_entries_tenant_id_reverses_key" ON "account_entries"("tenant_id", "reverses");

-- CreateIndex
CREATE UNIQUE INDEX "account_entries_tenant_id_expense_id_key" ON "account_entries"("tenant_id", "expense_id");

-- CreateIndex
CREATE INDEX "quotations_tenant_id_created_at_id_idx" ON "quotations"("tenant_id", "created_at", "id");

-- CreateIndex
CREATE UNIQUE INDEX "quotations_tenant_id_id_key" ON "quotations"("tenant_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "quotations_tenant_id_number_key" ON "quotations"("tenant_id", "number");

-- CreateIndex
CREATE UNIQUE INDEX "quotations_tenant_id_sale_id_key" ON "quotations"("tenant_id", "sale_id");

-- CreateIndex
CREATE INDEX "quotation_lines_tenant_id_product_id_idx" ON "quotation_lines"("tenant_id", "product_id");

-- CreateIndex
CREATE INDEX "challans_tenant_id_at_id_idx" ON "challans"("tenant_id", "at", "id");

-- CreateIndex
CREATE INDEX "challans_tenant_id_sale_id_idx" ON "challans"("tenant_id", "sale_id");

-- CreateIndex
CREATE INDEX "challans_tenant_id_quotation_id_idx" ON "challans"("tenant_id", "quotation_id");

-- CreateIndex
CREATE UNIQUE INDEX "challans_tenant_id_id_key" ON "challans"("tenant_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "challans_tenant_id_number_key" ON "challans"("tenant_id", "number");

-- AddForeignKey
ALTER TABLE "money_accounts" ADD CONSTRAINT "money_accounts_tenant_id_branch_id_fkey" FOREIGN KEY ("tenant_id", "branch_id") REFERENCES "branches"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "account_methods" ADD CONSTRAINT "account_methods_tenant_id_account_id_fkey" FOREIGN KEY ("tenant_id", "account_id") REFERENCES "money_accounts"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "account_entries" ADD CONSTRAINT "account_entries_tenant_id_account_id_fkey" FOREIGN KEY ("tenant_id", "account_id") REFERENCES "money_accounts"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "account_entries" ADD CONSTRAINT "account_entries_tenant_id_loan_id_fkey" FOREIGN KEY ("tenant_id", "loan_id") REFERENCES "loans"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "account_entries" ADD CONSTRAINT "account_entries_tenant_id_expense_id_fkey" FOREIGN KEY ("tenant_id", "expense_id") REFERENCES "expenses"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "account_entries" ADD CONSTRAINT "account_entries_tenant_id_cash_move_id_fkey" FOREIGN KEY ("tenant_id", "cash_move_id") REFERENCES "cash_movements"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "account_entries" ADD CONSTRAINT "account_entries_tenant_id_reverses_fkey" FOREIGN KEY ("tenant_id", "reverses") REFERENCES "account_entries"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "quotations" ADD CONSTRAINT "quotations_tenant_id_branch_id_fkey" FOREIGN KEY ("tenant_id", "branch_id") REFERENCES "branches"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "quotations" ADD CONSTRAINT "quotations_tenant_id_customer_id_fkey" FOREIGN KEY ("tenant_id", "customer_id") REFERENCES "customers"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "quotations" ADD CONSTRAINT "quotations_tenant_id_sale_id_fkey" FOREIGN KEY ("tenant_id", "sale_id") REFERENCES "sales"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "quotation_lines" ADD CONSTRAINT "quotation_lines_tenant_id_quotation_id_fkey" FOREIGN KEY ("tenant_id", "quotation_id") REFERENCES "quotations"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "quotation_lines" ADD CONSTRAINT "quotation_lines_tenant_id_product_id_fkey" FOREIGN KEY ("tenant_id", "product_id") REFERENCES "products"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "challans" ADD CONSTRAINT "challans_tenant_id_branch_id_fkey" FOREIGN KEY ("tenant_id", "branch_id") REFERENCES "branches"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "challans" ADD CONSTRAINT "challans_tenant_id_sale_id_fkey" FOREIGN KEY ("tenant_id", "sale_id") REFERENCES "sales"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "challans" ADD CONSTRAINT "challans_tenant_id_quotation_id_fkey" FOREIGN KEY ("tenant_id", "quotation_id") REFERENCES "quotations"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "challan_lines" ADD CONSTRAINT "challan_lines_tenant_id_challan_id_fkey" FOREIGN KEY ("tenant_id", "challan_id") REFERENCES "challans"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "staff_targets" ADD CONSTRAINT "staff_targets_tenant_id_member_id_fkey" FOREIGN KEY ("tenant_id", "member_id") REFERENCES "tenant_members"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- ── rules the database keeps by itself ───────────────────────────────────────
alter table money_accounts add constraint money_accounts_check check (kind in ('cash', 'bank', 'wallet', 'other'));
alter table account_methods add constraint account_methods_check check (until_at is null or until_at >= from_at);
-- A payment method goes into one account at a time (per branch, or for every branch without its own).
create unique index account_methods_one_open on account_methods (tenant_id, method, coalesce(branch_id, '00000000-0000-0000-0000-000000000000'::uuid)) where until_at is null;
alter table loans add constraint loans_check check (direction in ('taken', 'given'));
alter table account_entries add constraint account_entries_check check (
  amount <> 0 and kind in ('transfer', 'fee', 'income', 'capital', 'drawing', 'loan', 'loan_back', 'correction')
  and (reverses is null or reason is not null)
  and ((kind in ('loan', 'loan_back')) = (loan_id is not null))
  and (kind <> 'income' or category is not null)
  and (kind <> 'fee' or expense_id is not null or reverses is not null)
  and (kind <> 'correction' or reason is not null));
alter table quotations add constraint quotations_check check (
  status in ('draft', 'sent', 'accepted', 'refused', 'converted') and total >= 0 and subtotal >= 0 and discount_total >= 0 and (status <> 'converted' or sale_id is not null));
alter table quotation_lines add constraint quotation_lines_check check (qty > 0 and unit_price >= 0 and total >= 0 and vat_rate >= 0 and sd_rate >= 0);
alter table challans add constraint challans_check check (num_nonnulls(sale_id, quotation_id) = 1 and (cancelled_at is null or cancel_reason is not null));
alter table challan_lines add constraint challan_lines_check check (qty > 0);
alter table staff_targets add constraint staff_targets_check check (month ~ '^20\d{2}-(0[1-9]|1[0-2])$' and target >= 0 and base in ('sales', 'profit') and rate between 0 and 100);

select app.enable_tenant_rls('money_accounts');   select app.grant_app('money_accounts', 'record');
select app.enable_tenant_rls('account_methods');  select app.grant_app('account_methods', 'record');
select app.enable_tenant_rls('loans');            select app.grant_app('loans', 'ledger');
select app.enable_tenant_rls('account_entries');  select app.grant_app('account_entries', 'ledger');
select app.enable_tenant_rls('quotations');       select app.grant_app('quotations', 'record');
select app.enable_tenant_rls('quotation_lines');  select app.grant_app('quotation_lines', 'ephemeral');
select app.enable_tenant_rls('challans');         select app.grant_app('challans', 'record');
select app.enable_tenant_rls('challan_lines');    select app.grant_app('challan_lines', 'ledger');
select app.enable_tenant_rls('staff_targets');    select app.grant_app('staff_targets', 'record');

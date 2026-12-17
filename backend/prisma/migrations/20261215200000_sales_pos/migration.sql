-- H3: the till, sales, returns, register sessions, customers and shop settings.

-- AlterTable
ALTER TABLE "serials" ADD COLUMN     "sale_id" UUID,
ADD COLUMN     "warranty_until" TIMESTAMPTZ(3);

-- CreateTable
CREATE TABLE "registers" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "no" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "archived_at" TIMESTAMPTZ(3),

    CONSTRAINT "registers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tenant_settings" (
    "tenant_id" UUID NOT NULL,
    "section" TEXT NOT NULL,
    "value" JSONB NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "updated_by" UUID NOT NULL,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "tenant_settings_pkey" PRIMARY KEY ("tenant_id","section")
);

-- CreateTable
CREATE TABLE "customers" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "name_en" TEXT NOT NULL,
    "name_bn" TEXT,
    "phone" TEXT NOT NULL,
    "email" TEXT,
    "price_list_id" UUID,
    "credit_limit" BIGINT,
    "opt_in_sms" BOOLEAN NOT NULL DEFAULT true,
    "tags" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "notes" TEXT,
    "search_text" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "archived_at" TIMESTAMPTZ(3),

    CONSTRAINT "customers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "register_sessions" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "number" TEXT NOT NULL,
    "register_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'open',
    "opened_by_id" UUID NOT NULL,
    "opened_by_name" TEXT NOT NULL,
    "opened_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "float" BIGINT NOT NULL,
    "float_denoms" JSONB,
    "closed_by_id" UUID,
    "closed_by_name" TEXT,
    "closed_at" TIMESTAMPTZ(3),
    "counted" BIGINT,
    "counted_denoms" JSONB,
    "expected" BIGINT,
    "variance" BIGINT,
    "note" TEXT,
    "held_discarded" INTEGER,
    "summary" JSONB,

    CONSTRAINT "register_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "cash_movements" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "session_id" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "amount" BIGINT NOT NULL,
    "note" TEXT,
    "by_id" UUID NOT NULL,
    "by_name" TEXT NOT NULL,
    "at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "cash_movements_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sales" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "invoice_no" TEXT NOT NULL,
    "receipt_no" TEXT,
    "branch_id" UUID NOT NULL,
    "register_id" UUID NOT NULL,
    "session_id" UUID,
    "cashier_id" UUID NOT NULL,
    "cashier_name" TEXT NOT NULL,
    "customer_id" UUID,
    "subtotal" BIGINT NOT NULL,
    "discount_total" BIGINT NOT NULL,
    "sd_total" BIGINT NOT NULL,
    "vat_total" BIGINT NOT NULL,
    "rounding" BIGINT NOT NULL,
    "total" BIGINT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'completed',
    "note" TEXT,
    "exchange_of" UUID,
    "approved_by" TEXT,
    "receipt_version" INTEGER NOT NULL DEFAULT 1,
    "flags" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "sold_at" TIMESTAMPTZ(3) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "voided_at" TIMESTAMPTZ(3),
    "void_reason" TEXT,
    "void_session_id" UUID,

    CONSTRAINT "sales_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sale_lines" (
    "tenant_id" UUID NOT NULL,
    "sale_id" UUID NOT NULL,
    "pos" INTEGER NOT NULL,
    "product_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "unit_id" UUID NOT NULL,
    "category_id" UUID,
    "brand_id" UUID,
    "price_list_id" UUID,
    "qty" DECIMAL(14,3) NOT NULL,
    "unit_price" BIGINT NOT NULL,
    "discount" BIGINT NOT NULL,
    "cart_discount" BIGINT NOT NULL,
    "vat_rate" DECIMAL(5,2) NOT NULL,
    "vat_amount" BIGINT NOT NULL,
    "sd_amount" BIGINT NOT NULL,
    "total" BIGINT NOT NULL,
    "cost" BIGINT NOT NULL,
    "returned_qty" DECIMAL(14,3) NOT NULL DEFAULT 0,
    "serial_ids" UUID[] DEFAULT ARRAY[]::UUID[],
    "serial_nos" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "warranty_until" TIMESTAMPTZ(3),
    "batches" JSONB,
    "parts" JSONB,

    CONSTRAINT "sale_lines_pkey" PRIMARY KEY ("tenant_id","sale_id","pos")
);

-- CreateTable
CREATE TABLE "sale_payments" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "sale_id" UUID NOT NULL,
    "return_id" UUID,
    "session_id" UUID,
    "kind" TEXT NOT NULL,
    "method" TEXT NOT NULL,
    "amount" BIGINT NOT NULL,
    "trx_id" TEXT,
    "tendered" BIGINT,
    "change" BIGINT,
    "at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "sale_payments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "returns" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "number" TEXT NOT NULL,
    "sale_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "session_id" UUID,
    "exchange_sale_id" UUID,
    "total" BIGINT NOT NULL,
    "reason" TEXT NOT NULL,
    "approved_by" TEXT,
    "by_id" UUID NOT NULL,
    "by_name" TEXT NOT NULL,
    "at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "returns_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "return_lines" (
    "tenant_id" UUID NOT NULL,
    "return_id" UUID NOT NULL,
    "pos" INTEGER NOT NULL,
    "sale_line" INTEGER NOT NULL,
    "product_id" UUID NOT NULL,
    "qty" DECIMAL(14,3) NOT NULL,
    "amount" BIGINT NOT NULL,
    "restock" BOOLEAN NOT NULL,
    "serial_ids" UUID[] DEFAULT ARRAY[]::UUID[],

    CONSTRAINT "return_lines_pkey" PRIMARY KEY ("tenant_id","return_id","pos")
);

-- CreateTable
CREATE TABLE "approvals" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "permission" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "approver_id" UUID NOT NULL,
    "approver_name" TEXT NOT NULL,
    "requested_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "used_at" TIMESTAMPTZ(3),
    "used_for" TEXT,

    CONSTRAINT "approvals_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "registers_tenant_id_id_key" ON "registers"("tenant_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "registers_tenant_id_no_key" ON "registers"("tenant_id", "no");

-- CreateIndex
CREATE INDEX "customers_tenant_id_updated_at_idx" ON "customers"("tenant_id", "updated_at");

-- CreateIndex
CREATE UNIQUE INDEX "customers_tenant_id_id_key" ON "customers"("tenant_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "customers_tenant_id_phone_key" ON "customers"("tenant_id", "phone");

-- CreateIndex
CREATE INDEX "register_sessions_tenant_id_opened_at_idx" ON "register_sessions"("tenant_id", "opened_at");

-- CreateIndex
CREATE UNIQUE INDEX "register_sessions_tenant_id_id_key" ON "register_sessions"("tenant_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "register_sessions_tenant_id_number_key" ON "register_sessions"("tenant_id", "number");

-- CreateIndex
CREATE INDEX "cash_movements_tenant_id_session_id_idx" ON "cash_movements"("tenant_id", "session_id");

-- CreateIndex
CREATE UNIQUE INDEX "cash_movements_tenant_id_id_key" ON "cash_movements"("tenant_id", "id");

-- CreateIndex
CREATE INDEX "sales_tenant_id_sold_at_id_idx" ON "sales"("tenant_id", "sold_at", "id");

-- CreateIndex
CREATE INDEX "sales_tenant_id_customer_id_sold_at_idx" ON "sales"("tenant_id", "customer_id", "sold_at");

-- CreateIndex
CREATE INDEX "sales_tenant_id_session_id_idx" ON "sales"("tenant_id", "session_id");

-- CreateIndex
CREATE INDEX "sales_tenant_id_void_session_id_idx" ON "sales"("tenant_id", "void_session_id");

-- CreateIndex
CREATE UNIQUE INDEX "sales_tenant_id_id_key" ON "sales"("tenant_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "sales_tenant_id_invoice_no_key" ON "sales"("tenant_id", "invoice_no");

-- CreateIndex
CREATE INDEX "sale_lines_tenant_id_product_id_idx" ON "sale_lines"("tenant_id", "product_id");

-- CreateIndex
CREATE INDEX "sale_payments_tenant_id_sale_id_idx" ON "sale_payments"("tenant_id", "sale_id");

-- CreateIndex
CREATE INDEX "sale_payments_tenant_id_session_id_idx" ON "sale_payments"("tenant_id", "session_id");

-- CreateIndex
CREATE UNIQUE INDEX "sale_payments_tenant_id_id_key" ON "sale_payments"("tenant_id", "id");

-- CreateIndex
CREATE INDEX "returns_tenant_id_sale_id_idx" ON "returns"("tenant_id", "sale_id");

-- CreateIndex
CREATE INDEX "returns_tenant_id_session_id_idx" ON "returns"("tenant_id", "session_id");

-- CreateIndex
CREATE UNIQUE INDEX "returns_tenant_id_id_key" ON "returns"("tenant_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "returns_tenant_id_number_key" ON "returns"("tenant_id", "number");

-- CreateIndex
CREATE INDEX "return_lines_tenant_id_product_id_idx" ON "return_lines"("tenant_id", "product_id");

-- CreateIndex
CREATE INDEX "approvals_tenant_id_expires_at_idx" ON "approvals"("tenant_id", "expires_at");

-- CreateIndex
CREATE UNIQUE INDEX "approvals_tenant_id_id_key" ON "approvals"("tenant_id", "id");

-- CreateIndex
CREATE INDEX "products_tenant_id_updated_at_idx" ON "products"("tenant_id", "updated_at");

-- CreateIndex
CREATE INDEX "serials_tenant_id_sale_id_idx" ON "serials"("tenant_id", "sale_id");

-- CreateIndex
CREATE INDEX "stock_levels_tenant_id_updated_at_idx" ON "stock_levels"("tenant_id", "updated_at");

-- AddForeignKey
ALTER TABLE "serials" ADD CONSTRAINT "serials_tenant_id_sale_id_fkey" FOREIGN KEY ("tenant_id", "sale_id") REFERENCES "sales"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "registers" ADD CONSTRAINT "registers_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "registers" ADD CONSTRAINT "registers_tenant_id_branch_id_fkey" FOREIGN KEY ("tenant_id", "branch_id") REFERENCES "branches"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tenant_settings" ADD CONSTRAINT "tenant_settings_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customers" ADD CONSTRAINT "customers_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "register_sessions" ADD CONSTRAINT "register_sessions_tenant_id_register_id_fkey" FOREIGN KEY ("tenant_id", "register_id") REFERENCES "registers"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "register_sessions" ADD CONSTRAINT "register_sessions_tenant_id_branch_id_fkey" FOREIGN KEY ("tenant_id", "branch_id") REFERENCES "branches"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cash_movements" ADD CONSTRAINT "cash_movements_tenant_id_session_id_fkey" FOREIGN KEY ("tenant_id", "session_id") REFERENCES "register_sessions"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales" ADD CONSTRAINT "sales_tenant_id_branch_id_fkey" FOREIGN KEY ("tenant_id", "branch_id") REFERENCES "branches"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales" ADD CONSTRAINT "sales_tenant_id_register_id_fkey" FOREIGN KEY ("tenant_id", "register_id") REFERENCES "registers"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales" ADD CONSTRAINT "sales_tenant_id_session_id_fkey" FOREIGN KEY ("tenant_id", "session_id") REFERENCES "register_sessions"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales" ADD CONSTRAINT "sales_tenant_id_void_session_id_fkey" FOREIGN KEY ("tenant_id", "void_session_id") REFERENCES "register_sessions"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales" ADD CONSTRAINT "sales_tenant_id_customer_id_fkey" FOREIGN KEY ("tenant_id", "customer_id") REFERENCES "customers"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales" ADD CONSTRAINT "sales_tenant_id_exchange_of_fkey" FOREIGN KEY ("tenant_id", "exchange_of") REFERENCES "sales"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sale_lines" ADD CONSTRAINT "sale_lines_tenant_id_sale_id_fkey" FOREIGN KEY ("tenant_id", "sale_id") REFERENCES "sales"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sale_lines" ADD CONSTRAINT "sale_lines_tenant_id_product_id_fkey" FOREIGN KEY ("tenant_id", "product_id") REFERENCES "products"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sale_payments" ADD CONSTRAINT "sale_payments_tenant_id_sale_id_fkey" FOREIGN KEY ("tenant_id", "sale_id") REFERENCES "sales"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sale_payments" ADD CONSTRAINT "sale_payments_tenant_id_return_id_fkey" FOREIGN KEY ("tenant_id", "return_id") REFERENCES "returns"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "returns" ADD CONSTRAINT "returns_tenant_id_sale_id_fkey" FOREIGN KEY ("tenant_id", "sale_id") REFERENCES "sales"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "returns" ADD CONSTRAINT "returns_tenant_id_exchange_sale_id_fkey" FOREIGN KEY ("tenant_id", "exchange_sale_id") REFERENCES "sales"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "returns" ADD CONSTRAINT "returns_tenant_id_branch_id_fkey" FOREIGN KEY ("tenant_id", "branch_id") REFERENCES "branches"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "returns" ADD CONSTRAINT "returns_tenant_id_session_id_fkey" FOREIGN KEY ("tenant_id", "session_id") REFERENCES "register_sessions"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "return_lines" ADD CONSTRAINT "return_lines_tenant_id_return_id_fkey" FOREIGN KEY ("tenant_id", "return_id") REFERENCES "returns"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "return_lines" ADD CONSTRAINT "return_lines_tenant_id_product_id_fkey" FOREIGN KEY ("tenant_id", "product_id") REFERENCES "products"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "approvals" ADD CONSTRAINT "approvals_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Rules Prisma can't express ------------------------------------------------------------------

create unique index register_sessions_one_open on register_sessions (tenant_id, register_id) where status = 'open';
-- A till numbers its own offline receipts, so two tills that were given the same register can clash: not unique, only searchable.
create index sales_receipt_no_idx on sales (tenant_id, receipt_no) where receipt_no is not null;
create index sales_flagged_idx on sales (tenant_id, sold_at) where flags <> '{}';

alter table register_sessions add constraint register_sessions_money_check check ("float" >= 0 and (counted is null or counted >= 0));
alter table register_sessions add constraint register_sessions_closed_check check (status = 'open' or (status = 'closed' and closed_at is not null and counted is not null and expected is not null));
alter table cash_movements add constraint cash_movements_check check (amount > 0 and kind in ('cash_in', 'cash_out'));
alter table sales add constraint sales_status_check check (status in ('completed', 'partially_returned', 'returned', 'void'));
alter table sales add constraint sales_money_check check (total >= 0 and subtotal >= 0 and discount_total >= 0 and sd_total >= 0 and vat_total >= 0);
alter table sale_lines add constraint sale_lines_qty_check check (qty > 0 and returned_qty >= 0 and returned_qty <= qty);
alter table sale_payments add constraint sale_payments_sign_check check ((kind = 'payment' and amount >= 0) or (kind in ('refund', 'void') and amount <= 0));
alter table return_lines add constraint return_lines_qty_check check (qty > 0 and amount >= 0);
alter table customers add constraint customers_credit_check check (credit_limit is null or credit_limit >= 0);

-- Row-level security --------------------------------------------------------------------------

select app.enable_tenant_rls('registers');          select app.grant_app('registers', 'record');
select app.enable_tenant_rls('tenant_settings');    select app.grant_app('tenant_settings', 'record');
select app.enable_tenant_rls('customers');          select app.grant_app('customers', 'record');
select app.enable_tenant_rls('register_sessions');  select app.grant_app('register_sessions', 'record');
select app.enable_tenant_rls('cash_movements');     select app.grant_app('cash_movements', 'ledger');
select app.enable_tenant_rls('sales');              select app.grant_app('sales', 'record');
select app.enable_tenant_rls('sale_lines');         select app.grant_app('sale_lines', 'record');
select app.enable_tenant_rls('sale_payments');      select app.grant_app('sale_payments', 'ledger');
select app.enable_tenant_rls('returns');            select app.grant_app('returns', 'ledger');
select app.enable_tenant_rls('return_lines');       select app.grant_app('return_lines', 'ledger');
select app.enable_tenant_rls('approvals');          select app.grant_app('approvals', 'record');

-- Shops approved before H3 get the counter a new shop starts with (src/db/new-shop.ts).
do $$
declare
  shop uuid;
  branch uuid;
begin
  perform set_config('app.platform', 'on', true);
  for shop in select id from tenants loop
    perform set_config('app.tenant_id', shop::text, true);
    select id into branch from branches where tenant_id = shop and archived_at is null order by created_at, id limit 1;
    continue when branch is null;
    insert into registers (id, tenant_id, branch_id, no, name) values (uuidv7(), shop, branch, 1, 'Counter 1');
    insert into tenant_usage (tenant_id, key, used) values (shop, 'limit.registers', 1) on conflict (tenant_id, key) do update set used = 1;
  end loop;
  perform set_config('app.platform', '', true);
  perform set_config('app.tenant_id', '', true);
end
$$;

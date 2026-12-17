-- Selling units (1 carton = 24 pieces), dealer levels, size charts, more photos of a product, medicine details and
-- sales put on hold for any counter. Only adds: old products and sales keep working and print as they did.

-- AlterTable
ALTER TABLE "categories" ADD COLUMN     "size_chart_id" UUID;

-- AlterTable
ALTER TABLE "products" ADD COLUMN     "dosage_form" TEXT,
ADD COLUMN     "generic_name" TEXT,
ADD COLUMN     "manufacturer" TEXT,
ADD COLUMN     "needs_prescription" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "size_chart_id" UUID,
ADD COLUMN     "strength" TEXT;

-- AlterTable
ALTER TABLE "po_lines" ADD COLUMN     "pack_cost" BIGINT,
ADD COLUMN     "pack_factor" DECIMAL(14,3),
ADD COLUMN     "pack_name" TEXT,
ADD COLUMN     "pack_qty" DECIMAL(14,3),
ADD COLUMN     "pack_unit_id" UUID;

-- AlterTable
ALTER TABLE "grn_lines" ADD COLUMN     "pack_cost" BIGINT,
ADD COLUMN     "pack_factor" DECIMAL(14,3),
ADD COLUMN     "pack_name" TEXT,
ADD COLUMN     "pack_qty" DECIMAL(14,3),
ADD COLUMN     "pack_unit_id" UUID;

-- AlterTable
ALTER TABLE "sale_lines" ADD COLUMN     "pack_factor" DECIMAL(14,3),
ADD COLUMN     "pack_name" TEXT,
ADD COLUMN     "pack_name_bn" TEXT,
ADD COLUMN     "pack_price" BIGINT,
ADD COLUMN     "pack_qty" DECIMAL(14,3),
ADD COLUMN     "pack_unit_id" UUID;

-- AlterTable
ALTER TABLE "customer_groups" ADD COLUMN     "dealer" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "min_order" BIGINT,
ADD COLUMN     "suggest_months" INTEGER,
ADD COLUMN     "suggest_spent" BIGINT;

-- CreateTable
CREATE TABLE "product_units" (
    "tenant_id" UUID NOT NULL,
    "product_id" UUID NOT NULL,
    "unit_id" UUID NOT NULL,
    "pos" INTEGER NOT NULL DEFAULT 0,
    "factor" DECIMAL(14,3) NOT NULL,
    "price" BIGINT,
    "barcode" TEXT,
    "buy_default" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "product_units_pkey" PRIMARY KEY ("tenant_id","product_id","unit_id")
);

-- CreateTable
CREATE TABLE "product_images" (
    "tenant_id" UUID NOT NULL,
    "product_id" UUID NOT NULL,
    "file_id" UUID NOT NULL,
    "pos" INTEGER NOT NULL,

    CONSTRAINT "product_images_pkey" PRIMARY KEY ("tenant_id","product_id","file_id")
);

-- CreateTable
CREATE TABLE "size_charts" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "name_bn" TEXT NOT NULL,
    "unit" TEXT NOT NULL,
    "columns" JSONB NOT NULL,
    "rows" JSONB NOT NULL,
    "note" TEXT,
    "note_bn" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "size_charts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "dealer_rules" (
    "tenant_id" UUID NOT NULL,
    "group_id" UUID NOT NULL,
    "product_id" UUID NOT NULL,
    "min_qty" DECIMAL(14,3) NOT NULL,
    "step" DECIMAL(14,3),

    CONSTRAINT "dealer_rules_pkey" PRIMARY KEY ("tenant_id","group_id","product_id")
);

-- CreateTable
CREATE TABLE "held_sales" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "register_id" UUID,
    "label" TEXT NOT NULL,
    "customer_id" UUID,
    "cart" JSONB NOT NULL,
    "items" INTEGER NOT NULL,
    "total" BIGINT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'held',
    "held_by_id" UUID NOT NULL,
    "held_by_name" TEXT NOT NULL,
    "held_at" TIMESTAMPTZ(3) NOT NULL,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "taken_by_id" UUID,
    "taken_by_name" TEXT,
    "taken_at" TIMESTAMPTZ(3),
    "taken_register_id" UUID,

    CONSTRAINT "held_sales_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "product_units_tenant_id_barcode_idx" ON "product_units"("tenant_id", "barcode");

-- CreateIndex
CREATE INDEX "product_images_tenant_id_file_id_idx" ON "product_images"("tenant_id", "file_id");

-- CreateIndex
CREATE UNIQUE INDEX "size_charts_tenant_id_id_key" ON "size_charts"("tenant_id", "id");

-- CreateIndex
CREATE INDEX "held_sales_tenant_id_status_branch_id_idx" ON "held_sales"("tenant_id", "status", "branch_id");

-- CreateIndex
CREATE UNIQUE INDEX "held_sales_tenant_id_id_key" ON "held_sales"("tenant_id", "id");

-- AddForeignKey
ALTER TABLE "categories" ADD CONSTRAINT "categories_tenant_id_size_chart_id_fkey" FOREIGN KEY ("tenant_id", "size_chart_id") REFERENCES "size_charts"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "products" ADD CONSTRAINT "products_tenant_id_size_chart_id_fkey" FOREIGN KEY ("tenant_id", "size_chart_id") REFERENCES "size_charts"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "product_units" ADD CONSTRAINT "product_units_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "product_units" ADD CONSTRAINT "product_units_tenant_id_product_id_fkey" FOREIGN KEY ("tenant_id", "product_id") REFERENCES "products"("tenant_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "product_units" ADD CONSTRAINT "product_units_tenant_id_unit_id_fkey" FOREIGN KEY ("tenant_id", "unit_id") REFERENCES "units"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "product_images" ADD CONSTRAINT "product_images_tenant_id_product_id_fkey" FOREIGN KEY ("tenant_id", "product_id") REFERENCES "products"("tenant_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "product_images" ADD CONSTRAINT "product_images_tenant_id_file_id_fkey" FOREIGN KEY ("tenant_id", "file_id") REFERENCES "files"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "size_charts" ADD CONSTRAINT "size_charts_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "dealer_rules" ADD CONSTRAINT "dealer_rules_tenant_id_group_id_fkey" FOREIGN KEY ("tenant_id", "group_id") REFERENCES "customer_groups"("tenant_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "dealer_rules" ADD CONSTRAINT "dealer_rules_tenant_id_product_id_fkey" FOREIGN KEY ("tenant_id", "product_id") REFERENCES "products"("tenant_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "held_sales" ADD CONSTRAINT "held_sales_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "held_sales" ADD CONSTRAINT "held_sales_tenant_id_branch_id_fkey" FOREIGN KEY ("tenant_id", "branch_id") REFERENCES "branches"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Rules the screens can't be trusted with.
alter table product_units add constraint product_units_factor check (factor > 0 and factor <> 1), add constraint product_units_price check (price is null or price >= 0);
create unique index product_units_one_buy on product_units (tenant_id, product_id) where buy_default;
alter table size_charts add constraint size_charts_unit check (unit in ('cm', 'inch'));
alter table dealer_rules add constraint dealer_rules_qty check (min_qty > 0 and (step is null or step > 0));
alter table held_sales add constraint held_sales_status check (status in ('held', 'taken', 'removed', 'expired'));
-- A line sold or bought by the carton says all of it, and the pieces always follow from it.
alter table sale_lines add constraint sale_lines_pack check (num_nulls(pack_unit_id, pack_name, pack_factor, pack_qty, pack_price) in (0, 5) and (pack_qty is null or qty = round(pack_factor * pack_qty, 3)));
alter table po_lines add constraint po_lines_pack check (num_nulls(pack_unit_id, pack_name, pack_factor, pack_qty, pack_cost) in (0, 5) and (pack_qty is null or qty = round(pack_factor * pack_qty, 3)));
alter table grn_lines add constraint grn_lines_pack check (num_nulls(pack_unit_id, pack_name, pack_factor, pack_qty, pack_cost) in (0, 5) and (pack_qty is null or qty = round(pack_factor * pack_qty, 3)));

-- Row-level security and grants.
select app.enable_tenant_rls('product_units');   select app.grant_app('product_units', 'ephemeral');
select app.enable_tenant_rls('product_images');  select app.grant_app('product_images', 'ephemeral');
select app.enable_tenant_rls('size_charts');     select app.grant_app('size_charts', 'ephemeral');
select app.enable_tenant_rls('dealer_rules');    select app.grant_app('dealer_rules', 'ephemeral');
select app.enable_tenant_rls('held_sales');      select app.grant_app('held_sales', 'ephemeral');

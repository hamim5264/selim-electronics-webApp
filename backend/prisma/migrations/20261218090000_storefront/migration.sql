-- H6: online store (theme, pages, menus, domain), its customers, online payments, and which plans get which design.

-- AlterTable
ALTER TABLE "orders" ADD COLUMN     "pay_due" BIGINT NOT NULL DEFAULT 0,
ADD COLUMN     "pay_until" TIMESTAMPTZ(3);

-- AlterTable
ALTER TABLE "promotion_redemptions" DROP CONSTRAINT "promotion_redemptions_pkey",
ADD COLUMN     "id" UUID NOT NULL DEFAULT uuidv7(),
ADD COLUMN     "order_id" UUID,
ALTER COLUMN "sale_id" DROP NOT NULL,
ADD CONSTRAINT "promotion_redemptions_pkey" PRIMARY KEY ("id");

-- CreateTable
CREATE TABLE "storefronts" (
    "tenant_id" UUID NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'draft',
    "settings" JSONB NOT NULL,
    "menus" JSONB NOT NULL,
    "draft" JSONB NOT NULL,
    "draft_saved_at" TIMESTAMPTZ(3),
    "draft_version" INTEGER NOT NULL DEFAULT 0,
    "published" JSONB,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "storefronts_pkey" PRIMARY KEY ("tenant_id")
);

-- CreateTable
CREATE TABLE "theme_versions" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "doc" JSONB NOT NULL,
    "note" TEXT,
    "by_name" TEXT NOT NULL,
    "at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "theme_versions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "store_pages" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "slug" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "title_bn" TEXT,
    "body" TEXT NOT NULL,
    "published" BOOLEAN NOT NULL,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "store_pages_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "domains" (
    "tenant_id" UUID NOT NULL,
    "hostname" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'pending_dns',
    "token" TEXT NOT NULL,
    "checks" INTEGER NOT NULL DEFAULT 0,
    "misses" INTEGER NOT NULL DEFAULT 0,
    "problem" TEXT,
    "added_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "checked_at" TIMESTAMPTZ(3),

    CONSTRAINT "domains_pkey" PRIMARY KEY ("tenant_id")
);

-- CreateTable
CREATE TABLE "store_customers" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "phone" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "last_login" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "store_customers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "store_sessions" (
    "tenant_id" UUID NOT NULL,
    "token_hash" TEXT NOT NULL,
    "store_customer_id" UUID NOT NULL,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "store_sessions_pkey" PRIMARY KEY ("tenant_id","token_hash")
);

-- CreateTable
CREATE TABLE "store_addresses" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "store_customer_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "division" TEXT NOT NULL,
    "district" TEXT NOT NULL,
    "upazila" TEXT NOT NULL,
    "line" TEXT NOT NULL,
    "used_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "store_addresses_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "wishlists" (
    "tenant_id" UUID NOT NULL,
    "store_customer_id" UUID NOT NULL,
    "product_id" UUID NOT NULL,
    "at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "wishlists_pkey" PRIMARY KEY ("tenant_id","store_customer_id","product_id")
);

-- CreateTable
CREATE TABLE "payment_gateways" (
    "tenant_id" UUID NOT NULL,
    "store_id" TEXT NOT NULL,
    "sandbox" BOOLEAN NOT NULL,
    "hook_token" TEXT NOT NULL,
    "connected_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "payment_gateways_pkey" PRIMARY KEY ("tenant_id")
);

-- CreateTable
CREATE TABLE "payment_sessions" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "order_id" UUID NOT NULL,
    "tran_id" TEXT NOT NULL,
    "amount" BIGINT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'started',
    "val_id" TEXT,
    "bank_tran_id" TEXT,
    "method" TEXT,
    "risk" INTEGER NOT NULL DEFAULT 0,
    "problem" TEXT,
    "raw" JSONB,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "ended_at" TIMESTAMPTZ(3),

    CONSTRAINT "payment_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "store_visits" (
    "tenant_id" UUID NOT NULL,
    "day" DATE NOT NULL,
    "visits" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "store_visits_pkey" PRIMARY KEY ("tenant_id","day")
);

-- CreateTable
CREATE TABLE "store_status" (
    "tenant_id" UUID NOT NULL,
    "live" BOOLEAN NOT NULL DEFAULT false,
    "theme" TEXT NOT NULL,
    "template" TEXT,
    "palette" TEXT,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "store_status_pkey" PRIMARY KEY ("tenant_id")
);

-- CreateTable
CREATE TABLE "design_items" (
    "kind" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "rule" JSONB NOT NULL,
    "updated_by" TEXT,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "design_items_pkey" PRIMARY KEY ("kind","key")
);

-- CreateIndex
CREATE UNIQUE INDEX "theme_versions_tenant_id_id_key" ON "theme_versions"("tenant_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "store_pages_tenant_id_id_key" ON "store_pages"("tenant_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "store_pages_tenant_id_slug_key" ON "store_pages"("tenant_id", "slug");

-- CreateIndex
CREATE INDEX "domains_hostname_idx" ON "domains"("hostname");

-- CreateIndex
CREATE UNIQUE INDEX "store_customers_tenant_id_id_key" ON "store_customers"("tenant_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "store_customers_tenant_id_phone_key" ON "store_customers"("tenant_id", "phone");

-- CreateIndex
CREATE INDEX "store_sessions_tenant_id_store_customer_id_idx" ON "store_sessions"("tenant_id", "store_customer_id");

-- CreateIndex
CREATE UNIQUE INDEX "store_addresses_tenant_id_id_key" ON "store_addresses"("tenant_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "store_addresses_tenant_id_store_customer_id_phone_district__key" ON "store_addresses"("tenant_id", "store_customer_id", "phone", "district", "upazila", "line");

-- CreateIndex
CREATE UNIQUE INDEX "payment_gateways_hook_token_key" ON "payment_gateways"("hook_token");

-- CreateIndex
CREATE UNIQUE INDEX "payment_sessions_tran_id_key" ON "payment_sessions"("tran_id");

-- CreateIndex
CREATE INDEX "payment_sessions_tenant_id_order_id_idx" ON "payment_sessions"("tenant_id", "order_id");

-- CreateIndex
CREATE UNIQUE INDEX "payment_sessions_tenant_id_id_key" ON "payment_sessions"("tenant_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "promotion_redemptions_tenant_id_promotion_id_sale_id_key" ON "promotion_redemptions"("tenant_id", "promotion_id", "sale_id");

-- CreateIndex
CREATE UNIQUE INDEX "promotion_redemptions_tenant_id_promotion_id_order_id_key" ON "promotion_redemptions"("tenant_id", "promotion_id", "order_id");

-- AddForeignKey
ALTER TABLE "promotion_redemptions" ADD CONSTRAINT "promotion_redemptions_tenant_id_order_id_fkey" FOREIGN KEY ("tenant_id", "order_id") REFERENCES "orders"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "storefronts" ADD CONSTRAINT "storefronts_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "theme_versions" ADD CONSTRAINT "theme_versions_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "store_pages" ADD CONSTRAINT "store_pages_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "domains" ADD CONSTRAINT "domains_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "store_customers" ADD CONSTRAINT "store_customers_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "store_sessions" ADD CONSTRAINT "store_sessions_tenant_id_store_customer_id_fkey" FOREIGN KEY ("tenant_id", "store_customer_id") REFERENCES "store_customers"("tenant_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "store_addresses" ADD CONSTRAINT "store_addresses_tenant_id_store_customer_id_fkey" FOREIGN KEY ("tenant_id", "store_customer_id") REFERENCES "store_customers"("tenant_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "wishlists" ADD CONSTRAINT "wishlists_tenant_id_store_customer_id_fkey" FOREIGN KEY ("tenant_id", "store_customer_id") REFERENCES "store_customers"("tenant_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "wishlists" ADD CONSTRAINT "wishlists_tenant_id_product_id_fkey" FOREIGN KEY ("tenant_id", "product_id") REFERENCES "products"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_gateways" ADD CONSTRAINT "payment_gateways_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_sessions" ADD CONSTRAINT "payment_sessions_tenant_id_order_id_fkey" FOREIGN KEY ("tenant_id", "order_id") REFERENCES "orders"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "store_visits" ADD CONSTRAINT "store_visits_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "store_status" ADD CONSTRAINT "store_status_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Rules Prisma can't express ------------------------------------------------------------------
alter table orders add constraint orders_pay_check check (pay_due >= 0 and pay_due <= total and ((status = 'pending_payment') = (pay_until is not null)) and (status <> 'pending_payment' or pay_due > 0));
create index orders_unpaid on orders (tenant_id, pay_until) where status = 'pending_payment';
alter table promotion_redemptions add constraint promotion_redemptions_for_check check (sale_id is not null or order_id is not null);
alter table storefronts add constraint storefronts_status_check check (status = 'draft' or (status = 'live' and published is not null));
alter table domains add constraint domains_status_check check (status in ('pending_dns', 'verifying', 'ssl', 'live', 'failed') and hostname = lower(hostname));
-- Anybody may type a name; only one shop can have proved that it is theirs.
create unique index domains_proved on domains (hostname) where status in ('ssl', 'live');
alter table payment_sessions add constraint payment_sessions_check check (amount > 0 and status in ('started', 'paid', 'late', 'failed', 'cancelled', 'expired') and (status not in ('paid', 'late') or val_id is not null));
-- an order is paid once, and one confirmation of the gateway pays one order
create unique index payment_sessions_paid on payment_sessions (tenant_id, order_id) where status = 'paid';
create unique index payment_sessions_val on payment_sessions (tenant_id, val_id) where val_id is not null;
alter table store_visits add constraint store_visits_check check (visits >= 0);
alter table design_items add constraint design_items_kind_check check (kind in ('theme', 'template', 'palette'));

-- Row-level security --------------------------------------------------------------------------
select app.enable_tenant_rls('storefronts');       select app.grant_app('storefronts', 'record');
select app.enable_tenant_rls('theme_versions');    select app.grant_app('theme_versions', 'ledger');
select app.enable_tenant_rls('store_pages');       select app.grant_app('store_pages', 'ephemeral');
select app.enable_tenant_rls('store_customers');   select app.grant_app('store_customers', 'record');
select app.enable_tenant_rls('store_sessions');    select app.grant_app('store_sessions', 'ephemeral');
select app.enable_tenant_rls('store_addresses');   select app.grant_app('store_addresses', 'ephemeral');
select app.enable_tenant_rls('wishlists');         select app.grant_app('wishlists', 'ephemeral');
select app.enable_tenant_rls('payment_sessions');  select app.grant_app('payment_sessions', 'record');
select app.enable_tenant_rls('store_visits');      select app.grant_app('store_visits', 'ephemeral');
-- A shop is found by its own domain, and the gateway's report by the random part of its address, before any shop is known.
select app.enable_tenant_rls('domains');           select app.grant_app('domains', 'ephemeral');           select app.enable_auth_access('domains', true);
select app.enable_tenant_rls('payment_gateways');  select app.grant_app('payment_gateways', 'ephemeral');  select app.enable_auth_access('payment_gateways', true);
-- Super Admin sees which design each shop uses (read only), never its content.
select app.enable_tenant_rls('store_status');      select app.grant_app('store_status', 'record');
create policy platform_read on store_status for select using (current_setting('app.platform', true) = 'on');
-- Everyone reads the design rules (shops show "from the Growth plan"), Super Admin changes them.
select app.force_rls('design_items');  select app.enable_public_read('design_items');  select app.enable_platform_access('design_items');  select app.grant_app('design_items', 'platform');

-- What can be sold now, per product and branch: free of what online orders hold, without expired batches, and for a bundle
-- as many as its scarcest part allows. free = null: never runs out (services, products without stock keeping).
-- The same rule as StockBook.sellable(). security_invoker: the reader's row-level security applies, not the owner's.
create view sellable_stock with (security_invoker = true) as
with own as (
  select p.tenant_id, p.id as product_id, br.id as branch_id,
         case when p.kind = 'service' or not p.track_stock then null
              when p.tracking = 'batch' then (select coalesce(sum(b.qty), 0) from batches b where b.tenant_id = p.tenant_id and b.product_id = p.id and b.branch_id = br.id and b.qty > 0 and b.expiry_date >= (now() at time zone 'Asia/Dhaka')::date) - coalesce(l.reserved, 0)
              else coalesce(l.on_hand, 0) - coalesce(l.reserved, 0) end as free
    from products p
    join branches br on br.tenant_id = p.tenant_id
    left join stock_levels l on l.tenant_id = p.tenant_id and l.product_id = p.id and l.branch_id = br.id
   where p.kind in ('standard', 'service')
)
select tenant_id, product_id, branch_id, free from own
union all
select b.tenant_id, b.bundle_id, own.branch_id, min(floor(own.free / b.qty)) from bundle_items b join own on own.tenant_id = b.tenant_id and own.product_id = b.product_id group by 1, 2, 3;
grant select on sellable_stock to devengine_app;

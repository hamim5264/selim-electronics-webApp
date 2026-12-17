-- H5: online orders, parcels, couriers as data, COD payouts, disputes, encrypted shop secrets.

-- AlterTable
ALTER TABLE "sales" ADD COLUMN     "delivery_charge" BIGINT NOT NULL DEFAULT 0,
ADD COLUMN     "order_id" UUID,
ALTER COLUMN "register_id" DROP NOT NULL;

-- CreateTable
CREATE TABLE "orders" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "order_no" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "customer_id" UUID,
    "name" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "division" TEXT NOT NULL,
    "district" TEXT NOT NULL,
    "upazila" TEXT NOT NULL,
    "area" TEXT,
    "line" TEXT NOT NULL,
    "subtotal" BIGINT NOT NULL,
    "discount" BIGINT NOT NULL,
    "vat_total" BIGINT NOT NULL,
    "sd_total" BIGINT NOT NULL,
    "rounding" BIGINT NOT NULL,
    "delivery_charge" BIGINT NOT NULL,
    "total" BIGINT NOT NULL,
    "weight_kg" DECIMAL(8,3) NOT NULL,
    "advance" BIGINT NOT NULL DEFAULT 0,
    "cod_amount" BIGINT NOT NULL,
    "pay_method" TEXT,
    "trx_id" TEXT,
    "status" TEXT NOT NULL,
    "hold_from" TEXT,
    "branch_id" UUID NOT NULL,
    "notes" TEXT,
    "tags" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "risk" JSONB,
    "risk_level" TEXT,
    "risk_counted" BOOLEAN NOT NULL DEFAULT false,
    "cancel_reason" TEXT,
    "track_token" TEXT NOT NULL,
    "search_text" TEXT NOT NULL,
    "by_id" UUID,
    "by_name" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "ended_at" TIMESTAMPTZ(3),

    CONSTRAINT "orders_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "order_lines" (
    "tenant_id" UUID NOT NULL,
    "order_id" UUID NOT NULL,
    "pos" INTEGER NOT NULL,
    "product_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "unit_id" UUID NOT NULL,
    "category_id" UUID,
    "brand_id" UUID,
    "price_list_id" UUID,
    "qty" DECIMAL(14,3) NOT NULL,
    "unit_price" BIGINT NOT NULL,
    "price_override" BOOLEAN NOT NULL DEFAULT false,
    "cart_discount" BIGINT NOT NULL,
    "vat_rate" DECIMAL(5,2) NOT NULL,
    "vat_amount" BIGINT NOT NULL,
    "sd_amount" BIGINT NOT NULL,
    "total" BIGINT NOT NULL,
    "stock" JSONB,
    "serial_ids" UUID[] DEFAULT ARRAY[]::UUID[],
    "serial_nos" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "cost" BIGINT,
    "returned_good" DECIMAL(14,3),
    "returned_damaged" DECIMAL(14,3),

    CONSTRAINT "order_lines_pkey" PRIMARY KEY ("tenant_id","order_id","pos")
);

-- CreateTable
CREATE TABLE "order_events" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "order_id" UUID NOT NULL,
    "kind" TEXT NOT NULL DEFAULT 'status',
    "from" TEXT,
    "to" TEXT,
    "note" TEXT,
    "by_name" TEXT NOT NULL,
    "at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "order_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "courier_accounts" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "courier" TEXT NOT NULL,
    "sandbox" BOOLEAN NOT NULL DEFAULT false,
    "is_default" BOOLEAN NOT NULL DEFAULT false,
    "status" TEXT NOT NULL DEFAULT 'connected',
    "problem" TEXT,
    "store_name" TEXT,
    "values" JSONB NOT NULL,
    "hook_token" TEXT NOT NULL,
    "last_hook_at" TIMESTAMPTZ(3),
    "connected_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "courier_accounts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "shipments" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "order_id" UUID NOT NULL,
    "courier" TEXT NOT NULL,
    "sandbox" BOOLEAN NOT NULL DEFAULT false,
    "consignment_id" TEXT,
    "tracking_code" TEXT,
    "area" JSONB NOT NULL,
    "area_text" TEXT NOT NULL,
    "weight_kg" DECIMAL(8,3) NOT NULL,
    "weight_photo_key" TEXT,
    "charge" BIGINT NOT NULL,
    "cod_fee" BIGINT NOT NULL,
    "cod_amount" BIGINT NOT NULL,
    "status" TEXT NOT NULL,
    "problem" TEXT,
    "collected" BIGINT,
    "courier_fee" BIGINT,
    "payout_id" UUID,
    "rto_received_at" TIMESTAMPTZ(3),
    "booked_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "delivered_at" TIMESTAMPTZ(3),
    "by_id" UUID NOT NULL,
    "by_name" TEXT NOT NULL,
    "checked_at" TIMESTAMPTZ(3),
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "shipments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "shipment_events" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "shipment_id" UUID NOT NULL,
    "status" TEXT NOT NULL,
    "word" TEXT,
    "note" TEXT,
    "at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "shipment_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "courier_payouts" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "number" TEXT NOT NULL,
    "courier" TEXT NOT NULL,
    "ref" TEXT NOT NULL,
    "amount" BIGINT NOT NULL,
    "difference" BIGINT NOT NULL,
    "branch_id" UUID NOT NULL,
    "method" TEXT NOT NULL,
    "expense_id" UUID,
    "by_id" UUID NOT NULL,
    "by_name" TEXT NOT NULL,
    "at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "courier_payouts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "courier_payout_lines" (
    "tenant_id" UUID NOT NULL,
    "payout_id" UUID NOT NULL,
    "pos" INTEGER NOT NULL,
    "consignment_id" TEXT NOT NULL,
    "order_id" UUID,
    "collected" BIGINT NOT NULL,
    "delivery_fee" BIGINT NOT NULL,
    "cod_fee" BIGINT NOT NULL,
    "return_fee" BIGINT NOT NULL,
    "expected" BIGINT,
    "status" TEXT NOT NULL,

    CONSTRAINT "courier_payout_lines_pkey" PRIMARY KEY ("tenant_id","payout_id","pos")
);

-- CreateTable
CREATE TABLE "delivery_zones" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "name_bn" TEXT NOT NULL,
    "districts" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "upazilas" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "base_charge" BIGINT NOT NULL,
    "base_kg" DECIMAL(8,3) NOT NULL,
    "per_extra_kg" BIGINT NOT NULL,
    "cod_fee_pct" DECIMAL(5,2) NOT NULL,
    "free_above" BIGINT,
    "eta_text" TEXT NOT NULL DEFAULT '',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "delivery_zones_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "courier_area_map" (
    "tenant_id" UUID NOT NULL,
    "courier" TEXT NOT NULL,
    "sandbox" BOOLEAN NOT NULL,
    "district" TEXT NOT NULL,
    "upazila" TEXT NOT NULL,
    "area" JSONB NOT NULL,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "courier_area_map_pkey" PRIMARY KEY ("tenant_id","courier","sandbox","district","upazila")
);

-- CreateTable
CREATE TABLE "shop_blocklist" (
    "tenant_id" UUID NOT NULL,
    "phone" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "by_name" TEXT NOT NULL,
    "at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "shop_blocklist_pkey" PRIMARY KEY ("tenant_id","phone")
);

-- CreateTable
CREATE TABLE "disputes" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "number" TEXT NOT NULL,
    "order_id" UUID NOT NULL,
    "courier" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "claimed" BIGINT NOT NULL,
    "charged" BIGINT NOT NULL,
    "note" TEXT NOT NULL,
    "evidence" TEXT,
    "status" TEXT NOT NULL DEFAULT 'open',
    "credit" BIGINT,
    "by_name" TEXT NOT NULL,
    "at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "resolved_at" TIMESTAMPTZ(3),

    CONSTRAINT "disputes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "webhook_events" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "courier" TEXT NOT NULL,
    "dedupe" TEXT NOT NULL,
    "payload" JSONB NOT NULL,
    "received_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "processed_at" TIMESTAMPTZ(3),
    "result" TEXT,
    "attempts" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "webhook_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tenant_secrets" (
    "tenant_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "key_version" INTEGER NOT NULL,
    "wrapped_key" TEXT NOT NULL,
    "data" TEXT NOT NULL,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "tenant_secrets_pkey" PRIMARY KEY ("tenant_id","name")
);

-- CreateTable
CREATE TABLE "couriers" (
    "key" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "definition" JSONB NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "active" BOOLEAN NOT NULL DEFAULT false,
    "built_in" BOOLEAN NOT NULL DEFAULT false,
    "updated_by" TEXT,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "couriers_pkey" PRIMARY KEY ("key")
);

-- CreateTable
CREATE TABLE "courier_versions" (
    "key" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "definition" JSONB NOT NULL,
    "note" TEXT NOT NULL DEFAULT '',
    "by_name" TEXT NOT NULL,
    "at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "courier_versions_pkey" PRIMARY KEY ("key","version")
);

-- CreateTable
CREATE TABLE "courier_words" (
    "courier" TEXT NOT NULL,
    "word" TEXT NOT NULL,
    "times" INTEGER NOT NULL DEFAULT 1,
    "last_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "courier_words_pkey" PRIMARY KEY ("courier","word")
);

-- CreateTable
CREATE TABLE "risk_phone_stats" (
    "phone_hash" TEXT NOT NULL,
    "delivered" INTEGER NOT NULL DEFAULT 0,
    "returned" INTEGER NOT NULL DEFAULT 0,
    "cancelled" INTEGER NOT NULL DEFAULT 0,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "risk_phone_stats_pkey" PRIMARY KEY ("phone_hash")
);

-- CreateIndex
CREATE INDEX "orders_tenant_id_status_created_at_id_idx" ON "orders"("tenant_id", "status", "created_at", "id");

-- CreateIndex
CREATE INDEX "orders_tenant_id_created_at_id_idx" ON "orders"("tenant_id", "created_at", "id");

-- CreateIndex
CREATE INDEX "orders_tenant_id_phone_idx" ON "orders"("tenant_id", "phone");

-- CreateIndex
CREATE INDEX "orders_tenant_id_customer_id_idx" ON "orders"("tenant_id", "customer_id");

-- CreateIndex
CREATE UNIQUE INDEX "orders_tenant_id_id_key" ON "orders"("tenant_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "orders_tenant_id_order_no_key" ON "orders"("tenant_id", "order_no");

-- CreateIndex
CREATE UNIQUE INDEX "orders_tenant_id_track_token_key" ON "orders"("tenant_id", "track_token");

-- CreateIndex
CREATE INDEX "order_lines_tenant_id_product_id_idx" ON "order_lines"("tenant_id", "product_id");

-- CreateIndex
CREATE INDEX "order_events_tenant_id_order_id_id_idx" ON "order_events"("tenant_id", "order_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "order_events_tenant_id_id_key" ON "order_events"("tenant_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "courier_accounts_hook_token_key" ON "courier_accounts"("hook_token");

-- CreateIndex
CREATE UNIQUE INDEX "courier_accounts_tenant_id_id_key" ON "courier_accounts"("tenant_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "courier_accounts_tenant_id_courier_key" ON "courier_accounts"("tenant_id", "courier");

-- CreateIndex
CREATE INDEX "shipments_tenant_id_order_id_idx" ON "shipments"("tenant_id", "order_id");

-- CreateIndex
CREATE INDEX "shipments_tenant_id_courier_consignment_id_idx" ON "shipments"("tenant_id", "courier", "consignment_id");

-- CreateIndex
CREATE UNIQUE INDEX "shipments_tenant_id_id_key" ON "shipments"("tenant_id", "id");

-- CreateIndex
CREATE INDEX "shipment_events_tenant_id_shipment_id_id_idx" ON "shipment_events"("tenant_id", "shipment_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "shipment_events_tenant_id_id_key" ON "shipment_events"("tenant_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "courier_payouts_expense_id_key" ON "courier_payouts"("expense_id");

-- CreateIndex
CREATE UNIQUE INDEX "courier_payouts_tenant_id_id_key" ON "courier_payouts"("tenant_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "courier_payouts_tenant_id_number_key" ON "courier_payouts"("tenant_id", "number");

-- CreateIndex
CREATE UNIQUE INDEX "courier_payouts_tenant_id_expense_id_key" ON "courier_payouts"("tenant_id", "expense_id");

-- CreateIndex
CREATE UNIQUE INDEX "delivery_zones_tenant_id_id_key" ON "delivery_zones"("tenant_id", "id");

-- CreateIndex
CREATE INDEX "disputes_tenant_id_order_id_idx" ON "disputes"("tenant_id", "order_id");

-- CreateIndex
CREATE UNIQUE INDEX "disputes_tenant_id_id_key" ON "disputes"("tenant_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "disputes_tenant_id_number_key" ON "disputes"("tenant_id", "number");

-- CreateIndex
CREATE UNIQUE INDEX "webhook_events_tenant_id_id_key" ON "webhook_events"("tenant_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "webhook_events_tenant_id_courier_dedupe_key" ON "webhook_events"("tenant_id", "courier", "dedupe");

-- CreateIndex
CREATE UNIQUE INDEX "sales_tenant_id_order_id_key" ON "sales"("tenant_id", "order_id");

-- AddForeignKey
ALTER TABLE "sales" ADD CONSTRAINT "sales_tenant_id_order_id_fkey" FOREIGN KEY ("tenant_id", "order_id") REFERENCES "orders"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "orders" ADD CONSTRAINT "orders_tenant_id_branch_id_fkey" FOREIGN KEY ("tenant_id", "branch_id") REFERENCES "branches"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "orders" ADD CONSTRAINT "orders_tenant_id_customer_id_fkey" FOREIGN KEY ("tenant_id", "customer_id") REFERENCES "customers"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "order_lines" ADD CONSTRAINT "order_lines_tenant_id_order_id_fkey" FOREIGN KEY ("tenant_id", "order_id") REFERENCES "orders"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "order_lines" ADD CONSTRAINT "order_lines_tenant_id_product_id_fkey" FOREIGN KEY ("tenant_id", "product_id") REFERENCES "products"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "order_events" ADD CONSTRAINT "order_events_tenant_id_order_id_fkey" FOREIGN KEY ("tenant_id", "order_id") REFERENCES "orders"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shipments" ADD CONSTRAINT "shipments_tenant_id_order_id_fkey" FOREIGN KEY ("tenant_id", "order_id") REFERENCES "orders"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shipments" ADD CONSTRAINT "shipments_tenant_id_payout_id_fkey" FOREIGN KEY ("tenant_id", "payout_id") REFERENCES "courier_payouts"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shipment_events" ADD CONSTRAINT "shipment_events_tenant_id_shipment_id_fkey" FOREIGN KEY ("tenant_id", "shipment_id") REFERENCES "shipments"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "courier_payouts" ADD CONSTRAINT "courier_payouts_tenant_id_branch_id_fkey" FOREIGN KEY ("tenant_id", "branch_id") REFERENCES "branches"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "courier_payouts" ADD CONSTRAINT "courier_payouts_tenant_id_expense_id_fkey" FOREIGN KEY ("tenant_id", "expense_id") REFERENCES "expenses"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "courier_payout_lines" ADD CONSTRAINT "courier_payout_lines_tenant_id_payout_id_fkey" FOREIGN KEY ("tenant_id", "payout_id") REFERENCES "courier_payouts"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "disputes" ADD CONSTRAINT "disputes_tenant_id_order_id_fkey" FOREIGN KEY ("tenant_id", "order_id") REFERENCES "orders"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "courier_versions" ADD CONSTRAINT "courier_versions_key_fkey" FOREIGN KEY ("key") REFERENCES "couriers"("key") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Rules Prisma can't express ------------------------------------------------------------------

alter table sales add constraint sales_where_check check (register_id is not null or order_id is not null);
alter table sales add constraint sales_delivery_check check (delivery_charge >= 0);
alter table stock_levels add constraint stock_levels_reserved_check check (reserved >= 0);

alter table orders add constraint orders_status_check check (status in ('pending_payment', 'new', 'confirmed', 'packed', 'shipped', 'delivered', 'returned', 'cancelled', 'on_hold') and ((status = 'on_hold') = (hold_from is not null)));
alter table orders add constraint orders_hold_check check (hold_from is null or hold_from in ('new', 'confirmed', 'packed'));
alter table orders add constraint orders_money_check check (delivery_charge >= 0 and discount >= 0 and advance >= 0 and cod_amount >= 0 and advance + cod_amount = total and (advance = 0 or pay_method is not null));
alter table orders add constraint orders_cancel_check check (status <> 'cancelled' or cancel_reason is not null);
alter table order_lines add constraint order_lines_check check (qty > 0 and unit_price >= 0 and total >= 0);
alter table order_events add constraint order_events_check check ((kind = 'status' and "to" is not null) or (kind = 'comment' and note is not null));
create index orders_holding on orders (tenant_id, branch_id) where status in ('pending_payment', 'confirmed', 'packed', 'on_hold');

alter table shipments add constraint shipments_status_check check (status in ('booking', 'unsure', 'failed', 'booked', 'picked_up', 'in_transit', 'out_for_delivery', 'failed_attempt', 'delivered', 'returning', 'returned', 'cancelled'));
alter table shipments add constraint shipments_booked_check check (status in ('booking', 'unsure', 'failed') or consignment_id is not null);
alter table shipments add constraint shipments_money_check check (charge >= 0 and cod_fee >= 0 and cod_amount >= 0 and weight_kg > 0);
-- one parcel at a time per order, and a consignment number belongs to one parcel
create unique index shipments_one_per_order on shipments (tenant_id, order_id) where status not in ('failed', 'cancelled');
create unique index shipments_consignment on shipments (tenant_id, courier, consignment_id) where consignment_id is not null and status not in ('failed', 'cancelled');
create index shipments_to_check on shipments (tenant_id, checked_at) where status in ('booked', 'picked_up', 'in_transit', 'out_for_delivery', 'failed_attempt', 'returning');

create unique index courier_accounts_default on courier_accounts (tenant_id) where is_default;
alter table courier_accounts add constraint courier_accounts_status_check check (status in ('connected', 'error'));
create unique index courier_payouts_ref on courier_payouts (tenant_id, courier, lower(ref));
alter table courier_payouts add constraint courier_payouts_check check (amount >= 0 and method in ('bank', 'bkash', 'nagad'));
alter table courier_payout_lines add constraint courier_payout_lines_check check (status in ('matched', 'mismatch', 'unknown') and collected >= 0);
-- a parcel is paid once
create unique index courier_payout_lines_once on courier_payout_lines (tenant_id, order_id) where status <> 'unknown';
alter table delivery_zones add constraint delivery_zones_check check (base_charge >= 0 and per_extra_kg >= 0 and base_kg > 0 and cod_fee_pct between 0 and 10);
create unique index delivery_zones_fallback on delivery_zones (tenant_id) where cardinality(districts) = 0 and cardinality(upazilas) = 0;
alter table disputes add constraint disputes_check check (kind in ('weight', 'charge', 'cod') and status in ('open', 'sent', 'resolved', 'rejected') and claimed >= 0 and charged >= 0);
create unique index disputes_open on disputes (tenant_id, order_id, kind) where status in ('open', 'sent');
create index webhook_events_waiting on webhook_events (tenant_id, received_at) where processed_at is null;
alter table risk_phone_stats add constraint risk_phone_stats_check check (delivered >= 0 and returned >= 0 and cancelled >= 0);

-- Row-level security --------------------------------------------------------------------------

select app.enable_tenant_rls('orders');                select app.grant_app('orders', 'record');
-- lines are written again when an order is edited before it's packed
select app.enable_tenant_rls('order_lines');           select app.grant_app('order_lines', 'ephemeral');
select app.enable_tenant_rls('order_events');          select app.grant_app('order_events', 'ledger');
select app.enable_tenant_rls('shipments');             select app.grant_app('shipments', 'record');
select app.enable_tenant_rls('shipment_events');       select app.grant_app('shipment_events', 'ledger');
select app.enable_tenant_rls('courier_payouts');       select app.grant_app('courier_payouts', 'ledger');
select app.enable_tenant_rls('courier_payout_lines');  select app.grant_app('courier_payout_lines', 'ledger');
select app.enable_tenant_rls('delivery_zones');        select app.grant_app('delivery_zones', 'ephemeral');
select app.enable_tenant_rls('courier_area_map');      select app.grant_app('courier_area_map', 'ephemeral');
select app.enable_tenant_rls('shop_blocklist');        select app.grant_app('shop_blocklist', 'ephemeral');
select app.enable_tenant_rls('disputes');              select app.grant_app('disputes', 'record');
select app.enable_tenant_rls('webhook_events');        select app.grant_app('webhook_events', 'ephemeral');
select app.enable_tenant_rls('tenant_secrets');        select app.grant_app('tenant_secrets', 'ephemeral');

-- A webhook finds its shop by the random part of its address, before any shop is known. Super Admin counts how many
-- shops use a courier (read only; keys are not in this table).
select app.enable_tenant_rls('courier_accounts');      select app.grant_app('courier_accounts', 'ephemeral');
select app.enable_auth_access('courier_accounts', true);
create policy platform_read on courier_accounts for select using (current_setting('app.platform', true) = 'on');

-- Couriers: everyone reads them (they hold no keys), Super Admin changes them, old versions stay as they were.
select app.force_rls('couriers');          select app.enable_public_read('couriers'); select app.enable_platform_access('couriers'); select app.grant_app('couriers', 'platform');
select app.force_rls('courier_versions');  select app.enable_platform_access('courier_versions');                                  select app.grant_app('courier_versions', 'platform_ledger');
select app.force_rls('courier_words');     select app.enable_platform_access('courier_words');                                     select app.grant_app('courier_words', 'platform_ephemeral');
create policy shop_adds on courier_words for all using (nullif(current_setting('app.tenant_id', true), '') is not null) with check (nullif(current_setting('app.tenant_id', true), '') is not null);

-- Network risk counts: any shop's request may read and add to them. A row says nothing but a keyed hash and three numbers.
select app.force_rls('risk_phone_stats');  select app.grant_app('risk_phone_stats', 'platform');
create policy shop_shares on risk_phone_stats for all using (nullif(current_setting('app.tenant_id', true), '') is not null) with check (nullif(current_setting('app.tenant_id', true), '') is not null);

-- Shops from before H5: the usual delivery zones (src/db/new-shop.ts).
do $$
declare
  shop uuid;
begin
  perform set_config('app.platform', 'on', true);
  for shop in select id from tenants loop
    perform set_config('app.tenant_id', shop::text, true);
    insert into delivery_zones (id, tenant_id, name, name_bn, districts, upazilas, base_charge, base_kg, per_extra_kg, cod_fee_pct, eta_text)
    values (uuidv7(), shop, 'Inside Dhaka', 'ঢাকার ভেতরে', '{Dhaka}', '{}', 7000, 1, 1500, 0.5, '1–2 days'),
           (uuidv7(), shop, 'Sub-Dhaka', 'ঢাকার আশেপাশে', '{Gazipur,Narayanganj}', '{Savar,Keraniganj,Dhamrai,Nawabganj,Dohar}', 10000, 1, 2000, 1, '2–3 days'),
           (uuidv7(), shop, 'Outside Dhaka', 'ঢাকার বাইরে', '{}', '{}', 13000, 1, 2000, 1, '3–5 days');
  end loop;
  perform set_config('app.platform', '', true);
  perform set_config('app.tenant_id', '', true);
end
$$;

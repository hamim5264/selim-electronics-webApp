-- Online growth: unfinished orders, order messages, server tracking, WhatsApp, courier history, wallet payments,
-- SMS campaigns, sales pages and reviews.
-- AlterTable
ALTER TABLE "customers" ADD COLUMN     "no_offers" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "stop_code" TEXT;

-- AlterTable
ALTER TABLE "messages" ADD COLUMN     "campaign_id" UUID,
ADD COLUMN     "fallback" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "template" JSONB,
ADD COLUMN     "via" TEXT;

-- CreateTable
CREATE TABLE "store_growth_settings" (
    "tenant_id" UUID NOT NULL,
    "doc" JSONB NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 0,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "store_growth_settings_pkey" PRIMARY KEY ("tenant_id")
);

-- CreateTable
CREATE TABLE "store_checkout_drafts" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "visitor" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "district" TEXT NOT NULL,
    "upazila" TEXT NOT NULL,
    "line" TEXT NOT NULL,
    "items" JSONB NOT NULL,
    "value" BIGINT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'new',
    "note" TEXT,
    "order_id" UUID,
    "sms_at" TIMESTAMPTZ(3),
    "touched_at" TIMESTAMPTZ(3),
    "by_name" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "seen_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "store_checkout_drafts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "order_notices" (
    "tenant_id" UUID NOT NULL,
    "order_id" UUID NOT NULL,
    "moment" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'waiting',
    "message_id" UUID,
    "at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "order_notices_pkey" PRIMARY KEY ("tenant_id","order_id","moment")
);

-- CreateTable
CREATE TABLE "store_tracking_events" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "provider" TEXT NOT NULL,
    "event" TEXT NOT NULL,
    "event_id" TEXT NOT NULL,
    "order_id" UUID,
    "payload" JSONB,
    "status" TEXT NOT NULL DEFAULT 'waiting',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "next_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "error" TEXT,
    "at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "sent_at" TIMESTAMPTZ(3),

    CONSTRAINT "store_tracking_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "shop_whatsapp_accounts" (
    "tenant_id" UUID NOT NULL,
    "phone_number_id" TEXT NOT NULL,
    "business_id" TEXT NOT NULL,
    "number" TEXT,
    "hook_token" TEXT NOT NULL,
    "templates" JSONB NOT NULL DEFAULT '{}',
    "problem" TEXT,
    "connected_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "heard_at" TIMESTAMPTZ(3),

    CONSTRAINT "shop_whatsapp_accounts_pkey" PRIMARY KEY ("tenant_id")
);

-- CreateTable
CREATE TABLE "courier_histories" (
    "tenant_id" UUID NOT NULL,
    "courier" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "delivered" INTEGER NOT NULL,
    "returned" INTEGER NOT NULL,
    "at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "courier_histories_pkey" PRIMARY KEY ("tenant_id","courier","phone")
);

-- CreateTable
CREATE TABLE "wallet_payments" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "order_id" UUID NOT NULL,
    "method" TEXT NOT NULL,
    "number" TEXT NOT NULL,
    "trx_id" TEXT NOT NULL,
    "sender" TEXT NOT NULL,
    "amount" BIGINT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'waiting',
    "reason" TEXT,
    "by_id" UUID,
    "by_name" TEXT,
    "at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "decided_at" TIMESTAMPTZ(3),

    CONSTRAINT "wallet_payments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sms_campaigns" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "audience" JSONB NOT NULL,
    "body" TEXT NOT NULL,
    "promotion_id" UUID,
    "coupon" TEXT,
    "status" TEXT NOT NULL,
    "reason" TEXT,
    "send_at" TIMESTAMPTZ(3) NOT NULL,
    "people" INTEGER NOT NULL,
    "parts" INTEGER NOT NULL,
    "by_id" UUID,
    "by_name" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "started_at" TIMESTAMPTZ(3),
    "ended_at" TIMESTAMPTZ(3),

    CONSTRAINT "sms_campaigns_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sms_campaign_people" (
    "tenant_id" UUID NOT NULL,
    "campaign_id" UUID NOT NULL,
    "customer_id" UUID NOT NULL,
    "parts" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'waiting',
    "message_id" UUID,

    CONSTRAINT "sms_campaign_people_pkey" PRIMARY KEY ("tenant_id","campaign_id","customer_id")
);

-- CreateTable
CREATE TABLE "store_sales_pages" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "slug" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "product_id" UUID NOT NULL,
    "doc" JSONB NOT NULL,
    "published" BOOLEAN NOT NULL DEFAULT false,
    "version" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "store_sales_pages_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "store_reviews" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "product_id" UUID NOT NULL,
    "order_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "stars" INTEGER NOT NULL,
    "text" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'waiting',
    "at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "decided_at" TIMESTAMPTZ(3),
    "by_name" TEXT,

    CONSTRAINT "store_reviews_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "store_checkout_drafts_tenant_id_status_seen_at_idx" ON "store_checkout_drafts"("tenant_id", "status", "seen_at");

-- CreateIndex
CREATE INDEX "store_checkout_drafts_tenant_id_phone_idx" ON "store_checkout_drafts"("tenant_id", "phone");

-- CreateIndex
CREATE UNIQUE INDEX "store_checkout_drafts_tenant_id_id_key" ON "store_checkout_drafts"("tenant_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "store_checkout_drafts_tenant_id_visitor_key" ON "store_checkout_drafts"("tenant_id", "visitor");

-- CreateIndex
CREATE INDEX "store_tracking_events_tenant_id_at_idx" ON "store_tracking_events"("tenant_id", "at");

-- CreateIndex
CREATE INDEX "store_tracking_events_tenant_id_order_id_idx" ON "store_tracking_events"("tenant_id", "order_id");

-- CreateIndex
CREATE UNIQUE INDEX "store_tracking_events_tenant_id_id_key" ON "store_tracking_events"("tenant_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "store_tracking_events_tenant_id_provider_event_event_id_key" ON "store_tracking_events"("tenant_id", "provider", "event", "event_id");

-- CreateIndex
CREATE UNIQUE INDEX "shop_whatsapp_accounts_hook_token_key" ON "shop_whatsapp_accounts"("hook_token");

-- CreateIndex
CREATE INDEX "wallet_payments_tenant_id_order_id_idx" ON "wallet_payments"("tenant_id", "order_id");

-- CreateIndex
CREATE INDEX "wallet_payments_tenant_id_status_at_idx" ON "wallet_payments"("tenant_id", "status", "at");

-- CreateIndex
CREATE UNIQUE INDEX "wallet_payments_tenant_id_id_key" ON "wallet_payments"("tenant_id", "id");

-- CreateIndex
CREATE INDEX "sms_campaigns_tenant_id_created_at_id_idx" ON "sms_campaigns"("tenant_id", "created_at", "id");

-- CreateIndex
CREATE INDEX "sms_campaigns_tenant_id_promotion_id_idx" ON "sms_campaigns"("tenant_id", "promotion_id");

-- CreateIndex
CREATE UNIQUE INDEX "sms_campaigns_tenant_id_id_key" ON "sms_campaigns"("tenant_id", "id");

-- CreateIndex
CREATE INDEX "sms_campaign_people_tenant_id_customer_id_idx" ON "sms_campaign_people"("tenant_id", "customer_id");

-- CreateIndex
CREATE INDEX "store_sales_pages_tenant_id_product_id_idx" ON "store_sales_pages"("tenant_id", "product_id");

-- CreateIndex
CREATE UNIQUE INDEX "store_sales_pages_tenant_id_id_key" ON "store_sales_pages"("tenant_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "store_sales_pages_tenant_id_slug_key" ON "store_sales_pages"("tenant_id", "slug");

-- CreateIndex
CREATE INDEX "store_reviews_tenant_id_product_id_status_idx" ON "store_reviews"("tenant_id", "product_id", "status");

-- CreateIndex
CREATE INDEX "store_reviews_tenant_id_status_at_idx" ON "store_reviews"("tenant_id", "status", "at");

-- CreateIndex
CREATE UNIQUE INDEX "store_reviews_tenant_id_id_key" ON "store_reviews"("tenant_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "store_reviews_tenant_id_order_id_product_id_key" ON "store_reviews"("tenant_id", "order_id", "product_id");

-- CreateIndex
CREATE UNIQUE INDEX "customers_tenant_id_stop_code_key" ON "customers"("tenant_id", "stop_code");

-- CreateIndex
CREATE INDEX "messages_tenant_id_campaign_id_idx" ON "messages"("tenant_id", "campaign_id");

-- AddForeignKey
ALTER TABLE "store_checkout_drafts" ADD CONSTRAINT "store_checkout_drafts_tenant_id_order_id_fkey" FOREIGN KEY ("tenant_id", "order_id") REFERENCES "orders"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "order_notices" ADD CONSTRAINT "order_notices_tenant_id_order_id_fkey" FOREIGN KEY ("tenant_id", "order_id") REFERENCES "orders"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "store_tracking_events" ADD CONSTRAINT "store_tracking_events_tenant_id_order_id_fkey" FOREIGN KEY ("tenant_id", "order_id") REFERENCES "orders"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "wallet_payments" ADD CONSTRAINT "wallet_payments_tenant_id_order_id_fkey" FOREIGN KEY ("tenant_id", "order_id") REFERENCES "orders"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sms_campaigns" ADD CONSTRAINT "sms_campaigns_tenant_id_promotion_id_fkey" FOREIGN KEY ("tenant_id", "promotion_id") REFERENCES "promotions"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sms_campaign_people" ADD CONSTRAINT "sms_campaign_people_tenant_id_campaign_id_fkey" FOREIGN KEY ("tenant_id", "campaign_id") REFERENCES "sms_campaigns"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sms_campaign_people" ADD CONSTRAINT "sms_campaign_people_tenant_id_customer_id_fkey" FOREIGN KEY ("tenant_id", "customer_id") REFERENCES "customers"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "store_sales_pages" ADD CONSTRAINT "store_sales_pages_tenant_id_product_id_fkey" FOREIGN KEY ("tenant_id", "product_id") REFERENCES "products"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "store_reviews" ADD CONSTRAINT "store_reviews_tenant_id_product_id_fkey" FOREIGN KEY ("tenant_id", "product_id") REFERENCES "products"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "store_reviews" ADD CONSTRAINT "store_reviews_tenant_id_order_id_fkey" FOREIGN KEY ("tenant_id", "order_id") REFERENCES "orders"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- What the app relies on, checked by the database too.
alter table messages add constraint messages_via_check check (via is null or (via = 'cloud' and channel = 'whatsapp'));
create index messages_provider on messages (tenant_id, provider_id) where via = 'cloud';
alter table store_checkout_drafts add constraint store_checkout_drafts_check check (status in ('new', 'called', 'won', 'lost') and value >= 0);
alter table order_notices add constraint order_notices_check check (moment in ('received', 'confirmed', 'shipped', 'delivered', 'cancelled') and status in ('waiting', 'done', 'skipped'));
create index order_notices_waiting on order_notices (tenant_id, at) where status = 'waiting';
alter table store_tracking_events add constraint store_tracking_events_check check (provider in ('facebook', 'tiktok') and status in ('held', 'waiting', 'sent', 'failed'));
create index store_tracking_events_waiting on store_tracking_events (tenant_id, next_at) where status = 'waiting';
alter table courier_histories add constraint courier_histories_check check (delivered >= 0 and returned >= 0);
alter table wallet_payments add constraint wallet_payments_check check (status in ('waiting', 'confirmed', 'refused') and amount > 0);
-- One transaction number pays once. A refused one can be typed again: it may have been somebody's mistake.
create unique index wallet_payments_trx on wallet_payments (tenant_id, trx_id) where status <> 'refused';
create unique index wallet_payments_one_per_order on wallet_payments (tenant_id, order_id) where status <> 'refused';
alter table sms_campaigns add constraint sms_campaigns_check check (status in ('scheduled', 'sending', 'paused', 'done', 'cancelled') and people > 0 and parts > 0);
create index sms_campaigns_open on sms_campaigns (tenant_id, send_at) where status in ('scheduled', 'sending');
alter table sms_campaign_people add constraint sms_campaign_people_check check (status in ('waiting', 'done', 'skipped'));
create index sms_campaign_people_waiting on sms_campaign_people (tenant_id, campaign_id) where status = 'waiting';
alter table store_reviews add constraint store_reviews_check check (stars between 1 and 5 and status in ('waiting', 'approved', 'refused'));

select app.enable_tenant_rls('store_growth_settings');  select app.grant_app('store_growth_settings', 'record');
select app.enable_tenant_rls('store_checkout_drafts');  select app.grant_app('store_checkout_drafts', 'ephemeral');
select app.enable_tenant_rls('order_notices');          select app.grant_app('order_notices', 'record');
select app.enable_tenant_rls('store_tracking_events');  select app.grant_app('store_tracking_events', 'ephemeral');
select app.enable_tenant_rls('shop_whatsapp_accounts'); select app.grant_app('shop_whatsapp_accounts', 'ephemeral');  select app.enable_auth_access('shop_whatsapp_accounts', true);
select app.enable_tenant_rls('courier_histories');      select app.grant_app('courier_histories', 'ephemeral');
select app.enable_tenant_rls('wallet_payments');        select app.grant_app('wallet_payments', 'record');
select app.enable_tenant_rls('sms_campaigns');          select app.grant_app('sms_campaigns', 'record');
select app.enable_tenant_rls('sms_campaign_people');    select app.grant_app('sms_campaign_people', 'record');
select app.enable_tenant_rls('store_sales_pages');      select app.grant_app('store_sales_pages', 'ephemeral');
select app.enable_tenant_rls('store_reviews');          select app.grant_app('store_reviews', 'ephemeral');

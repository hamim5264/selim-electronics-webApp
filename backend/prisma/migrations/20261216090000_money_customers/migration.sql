-- H4: khata, customer groups, supplier ledger, offers, gift cards, loyalty, expenses, reminders and statements.

-- AlterTable
ALTER TABLE "customers" ADD COLUMN     "group_id" UUID;

-- AlterTable
ALTER TABLE "returns" ADD COLUMN     "points_reversed" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "sale_lines" ADD COLUMN     "promo_discount" BIGINT NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "sale_payments" ADD COLUMN     "gift_card_id" UUID,
ADD COLUMN     "points" INTEGER;

-- AlterTable
ALTER TABLE "sales" ADD COLUMN     "coupon_code" TEXT,
ADD COLUMN     "points_earned" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "points_redeemed" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "promotions" JSONB;

-- CreateTable
CREATE TABLE "customer_groups" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "name_bn" TEXT NOT NULL,
    "price_list_id" UUID,
    "discount_pct" DECIMAL(5,2) NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "customer_groups_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "customer_addresses" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "customer_id" UUID NOT NULL,
    "label" TEXT NOT NULL,
    "line" TEXT NOT NULL,
    "area" TEXT,
    "district" TEXT,
    "phone" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "customer_addresses_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "customer_balances" (
    "tenant_id" UUID NOT NULL,
    "customer_id" UUID NOT NULL,
    "due" BIGINT NOT NULL DEFAULT 0,
    "points" INTEGER NOT NULL DEFAULT 0,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "customer_balances_pkey" PRIMARY KEY ("tenant_id","customer_id")
);

-- CreateTable
CREATE TABLE "khata_entries" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "customer_id" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "amount" BIGINT NOT NULL,
    "ref_type" TEXT NOT NULL,
    "ref_id" UUID,
    "method" TEXT,
    "trx_id" TEXT,
    "branch_id" UUID,
    "session_id" UUID,
    "note" TEXT,
    "photo_key" TEXT,
    "reverses" UUID,
    "reason" TEXT,
    "by_id" UUID,
    "by_name" TEXT NOT NULL,
    "at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "khata_entries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "reminders" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "customer_id" UUID NOT NULL,
    "channel" TEXT NOT NULL,
    "every_days" INTEGER NOT NULL,
    "next_at" TIMESTAMPTZ(3) NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "by_id" UUID,
    "by_name" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "reminders_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "messages" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "customer_id" UUID,
    "channel" TEXT NOT NULL,
    "to" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "segments" INTEGER NOT NULL,
    "status" TEXT NOT NULL,
    "send_at" TIMESTAMPTZ(3) NOT NULL,
    "sent_at" TIMESTAMPTZ(3),
    "by_id" UUID,
    "by_name" TEXT NOT NULL,
    "at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "messages_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "share_links" (
    "tenant_id" UUID NOT NULL,
    "token" TEXT NOT NULL,
    "customer_id" UUID NOT NULL,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "revoked_at" TIMESTAMPTZ(3),
    "views" INTEGER NOT NULL DEFAULT 0,
    "by_id" UUID,
    "by_name" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "share_links_pkey" PRIMARY KEY ("tenant_id","token")
);

-- CreateTable
CREATE TABLE "supplier_entries" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "supplier_id" UUID NOT NULL,
    "number" TEXT,
    "kind" TEXT NOT NULL,
    "amount" BIGINT NOT NULL,
    "ref_id" UUID,
    "method" TEXT,
    "reference" TEXT,
    "branch_id" UUID,
    "session_id" UUID,
    "note" TEXT,
    "reverses" UUID,
    "reason" TEXT,
    "by_id" UUID,
    "by_name" TEXT NOT NULL,
    "at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "supplier_entries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "supplier_balances" (
    "tenant_id" UUID NOT NULL,
    "supplier_id" UUID NOT NULL,
    "payable" BIGINT NOT NULL DEFAULT 0,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "supplier_balances_pkey" PRIMARY KEY ("tenant_id","supplier_id")
);

-- CreateTable
CREATE TABLE "supplier_returns" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "number" TEXT NOT NULL,
    "supplier_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "total" BIGINT NOT NULL,
    "reason" TEXT NOT NULL,
    "by_id" UUID,
    "by_name" TEXT NOT NULL,
    "at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "supplier_returns_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "supplier_return_lines" (
    "tenant_id" UUID NOT NULL,
    "return_id" UUID NOT NULL,
    "pos" INTEGER NOT NULL,
    "product_id" UUID NOT NULL,
    "qty" DECIMAL(14,3) NOT NULL,
    "cost" BIGINT NOT NULL,
    "batch_id" UUID,

    CONSTRAINT "supplier_return_lines_pkey" PRIMARY KEY ("tenant_id","return_id","pos")
);

-- CreateTable
CREATE TABLE "promotions" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "name_bn" TEXT,
    "type" TEXT NOT NULL,
    "rule" JSONB NOT NULL,
    "coupon_code" TEXT,
    "usage_limit" INTEGER,
    "per_customer_limit" INTEGER,
    "starts_at" TIMESTAMPTZ(3) NOT NULL,
    "ends_at" TIMESTAMPTZ(3),
    "active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "archived_at" TIMESTAMPTZ(3),

    CONSTRAINT "promotions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "promotion_redemptions" (
    "tenant_id" UUID NOT NULL,
    "promotion_id" UUID NOT NULL,
    "sale_id" UUID NOT NULL,
    "customer_id" UUID,
    "amount" BIGINT NOT NULL,
    "at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "released_at" TIMESTAMPTZ(3),

    CONSTRAINT "promotion_redemptions_pkey" PRIMARY KEY ("tenant_id","promotion_id","sale_id")
);

-- CreateTable
CREATE TABLE "gift_cards" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "initial" BIGINT NOT NULL,
    "balance" BIGINT NOT NULL DEFAULT 0,
    "customer_id" UUID,
    "expires_at" TIMESTAMPTZ(3),
    "status" TEXT NOT NULL DEFAULT 'active',
    "by_id" UUID,
    "by_name" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "gift_cards_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "gift_card_txns" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "card_id" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "amount" BIGINT NOT NULL,
    "sale_id" UUID,
    "return_id" UUID,
    "method" TEXT,
    "trx_id" TEXT,
    "branch_id" UUID,
    "session_id" UUID,
    "note" TEXT,
    "by_id" UUID,
    "by_name" TEXT NOT NULL,
    "at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "gift_card_txns_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "loyalty_txns" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "customer_id" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "points" INTEGER NOT NULL,
    "sale_id" UUID,
    "return_id" UUID,
    "note" TEXT,
    "by_id" UUID,
    "by_name" TEXT NOT NULL,
    "at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "loyalty_txns_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "expense_categories" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "name_en" TEXT NOT NULL,
    "name_bn" TEXT NOT NULL,
    "icon" TEXT NOT NULL DEFAULT 'tag',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "archived_at" TIMESTAMPTZ(3),

    CONSTRAINT "expense_categories_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "expenses" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "number" TEXT NOT NULL,
    "branch_id" UUID NOT NULL,
    "category_id" UUID NOT NULL,
    "amount" BIGINT NOT NULL,
    "method" TEXT NOT NULL,
    "session_id" UUID,
    "vendor" TEXT,
    "note" TEXT,
    "photo_key" TEXT,
    "by_id" UUID,
    "by_name" TEXT NOT NULL,
    "at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "voided_at" TIMESTAMPTZ(3),
    "void_reason" TEXT,
    "voided_by" TEXT,

    CONSTRAINT "expenses_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "customer_groups_tenant_id_id_key" ON "customer_groups"("tenant_id", "id");

-- CreateIndex
CREATE INDEX "customer_addresses_tenant_id_customer_id_idx" ON "customer_addresses"("tenant_id", "customer_id");

-- CreateIndex
CREATE UNIQUE INDEX "customer_addresses_tenant_id_id_key" ON "customer_addresses"("tenant_id", "id");

-- CreateIndex
CREATE INDEX "customer_balances_tenant_id_updated_at_idx" ON "customer_balances"("tenant_id", "updated_at");

-- CreateIndex
CREATE INDEX "khata_entries_tenant_id_customer_id_at_id_idx" ON "khata_entries"("tenant_id", "customer_id", "at", "id");

-- CreateIndex
CREATE INDEX "khata_entries_tenant_id_at_idx" ON "khata_entries"("tenant_id", "at");

-- CreateIndex
CREATE INDEX "khata_entries_tenant_id_session_id_idx" ON "khata_entries"("tenant_id", "session_id");

-- CreateIndex
CREATE UNIQUE INDEX "khata_entries_tenant_id_id_key" ON "khata_entries"("tenant_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "khata_entries_tenant_id_reverses_key" ON "khata_entries"("tenant_id", "reverses");

-- CreateIndex
CREATE INDEX "reminders_tenant_id_next_at_idx" ON "reminders"("tenant_id", "next_at");

-- CreateIndex
CREATE UNIQUE INDEX "reminders_tenant_id_customer_id_key" ON "reminders"("tenant_id", "customer_id");

-- CreateIndex
CREATE INDEX "messages_tenant_id_at_idx" ON "messages"("tenant_id", "at");

-- CreateIndex
CREATE INDEX "messages_tenant_id_customer_id_at_idx" ON "messages"("tenant_id", "customer_id", "at");

-- CreateIndex
CREATE UNIQUE INDEX "messages_tenant_id_id_key" ON "messages"("tenant_id", "id");

-- CreateIndex
CREATE INDEX "share_links_tenant_id_customer_id_idx" ON "share_links"("tenant_id", "customer_id");

-- CreateIndex
CREATE INDEX "supplier_entries_tenant_id_supplier_id_at_id_idx" ON "supplier_entries"("tenant_id", "supplier_id", "at", "id");

-- CreateIndex
CREATE INDEX "supplier_entries_tenant_id_session_id_idx" ON "supplier_entries"("tenant_id", "session_id");

-- CreateIndex
CREATE UNIQUE INDEX "supplier_entries_tenant_id_id_key" ON "supplier_entries"("tenant_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "supplier_entries_tenant_id_reverses_key" ON "supplier_entries"("tenant_id", "reverses");

-- CreateIndex
CREATE INDEX "supplier_returns_tenant_id_supplier_id_idx" ON "supplier_returns"("tenant_id", "supplier_id");

-- CreateIndex
CREATE UNIQUE INDEX "supplier_returns_tenant_id_id_key" ON "supplier_returns"("tenant_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "supplier_returns_tenant_id_number_key" ON "supplier_returns"("tenant_id", "number");

-- CreateIndex
CREATE UNIQUE INDEX "promotions_tenant_id_id_key" ON "promotions"("tenant_id", "id");

-- CreateIndex
CREATE INDEX "promotion_redemptions_tenant_id_sale_id_idx" ON "promotion_redemptions"("tenant_id", "sale_id");

-- CreateIndex
CREATE INDEX "promotion_redemptions_tenant_id_promotion_id_customer_id_idx" ON "promotion_redemptions"("tenant_id", "promotion_id", "customer_id");

-- CreateIndex
CREATE INDEX "gift_cards_tenant_id_customer_id_idx" ON "gift_cards"("tenant_id", "customer_id");

-- CreateIndex
CREATE UNIQUE INDEX "gift_cards_tenant_id_id_key" ON "gift_cards"("tenant_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "gift_cards_tenant_id_code_key" ON "gift_cards"("tenant_id", "code");

-- CreateIndex
CREATE INDEX "gift_card_txns_tenant_id_card_id_id_idx" ON "gift_card_txns"("tenant_id", "card_id", "id");

-- CreateIndex
CREATE INDEX "gift_card_txns_tenant_id_session_id_idx" ON "gift_card_txns"("tenant_id", "session_id");

-- CreateIndex
CREATE UNIQUE INDEX "gift_card_txns_tenant_id_id_key" ON "gift_card_txns"("tenant_id", "id");

-- CreateIndex
CREATE INDEX "loyalty_txns_tenant_id_customer_id_id_idx" ON "loyalty_txns"("tenant_id", "customer_id", "id");

-- CreateIndex
CREATE INDEX "loyalty_txns_tenant_id_at_idx" ON "loyalty_txns"("tenant_id", "at");

-- CreateIndex
CREATE UNIQUE INDEX "loyalty_txns_tenant_id_id_key" ON "loyalty_txns"("tenant_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "expense_categories_tenant_id_id_key" ON "expense_categories"("tenant_id", "id");

-- CreateIndex
CREATE INDEX "expenses_tenant_id_at_id_idx" ON "expenses"("tenant_id", "at", "id");

-- CreateIndex
CREATE INDEX "expenses_tenant_id_session_id_idx" ON "expenses"("tenant_id", "session_id");

-- CreateIndex
CREATE UNIQUE INDEX "expenses_tenant_id_id_key" ON "expenses"("tenant_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "expenses_tenant_id_number_key" ON "expenses"("tenant_id", "number");

-- CreateIndex
CREATE INDEX "customers_tenant_id_group_id_idx" ON "customers"("tenant_id", "group_id");

-- AddForeignKey
ALTER TABLE "customers" ADD CONSTRAINT "customers_tenant_id_group_id_fkey" FOREIGN KEY ("tenant_id", "group_id") REFERENCES "customer_groups"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_groups" ADD CONSTRAINT "customer_groups_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_addresses" ADD CONSTRAINT "customer_addresses_tenant_id_customer_id_fkey" FOREIGN KEY ("tenant_id", "customer_id") REFERENCES "customers"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_balances" ADD CONSTRAINT "customer_balances_tenant_id_customer_id_fkey" FOREIGN KEY ("tenant_id", "customer_id") REFERENCES "customers"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "khata_entries" ADD CONSTRAINT "khata_entries_tenant_id_customer_id_fkey" FOREIGN KEY ("tenant_id", "customer_id") REFERENCES "customers"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "khata_entries" ADD CONSTRAINT "khata_entries_tenant_id_session_id_fkey" FOREIGN KEY ("tenant_id", "session_id") REFERENCES "register_sessions"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "khata_entries" ADD CONSTRAINT "khata_entries_tenant_id_reverses_fkey" FOREIGN KEY ("tenant_id", "reverses") REFERENCES "khata_entries"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reminders" ADD CONSTRAINT "reminders_tenant_id_customer_id_fkey" FOREIGN KEY ("tenant_id", "customer_id") REFERENCES "customers"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "messages" ADD CONSTRAINT "messages_tenant_id_customer_id_fkey" FOREIGN KEY ("tenant_id", "customer_id") REFERENCES "customers"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "share_links" ADD CONSTRAINT "share_links_tenant_id_customer_id_fkey" FOREIGN KEY ("tenant_id", "customer_id") REFERENCES "customers"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "supplier_entries" ADD CONSTRAINT "supplier_entries_tenant_id_supplier_id_fkey" FOREIGN KEY ("tenant_id", "supplier_id") REFERENCES "suppliers"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "supplier_entries" ADD CONSTRAINT "supplier_entries_tenant_id_session_id_fkey" FOREIGN KEY ("tenant_id", "session_id") REFERENCES "register_sessions"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "supplier_entries" ADD CONSTRAINT "supplier_entries_tenant_id_reverses_fkey" FOREIGN KEY ("tenant_id", "reverses") REFERENCES "supplier_entries"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "supplier_balances" ADD CONSTRAINT "supplier_balances_tenant_id_supplier_id_fkey" FOREIGN KEY ("tenant_id", "supplier_id") REFERENCES "suppliers"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "supplier_returns" ADD CONSTRAINT "supplier_returns_tenant_id_supplier_id_fkey" FOREIGN KEY ("tenant_id", "supplier_id") REFERENCES "suppliers"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "supplier_returns" ADD CONSTRAINT "supplier_returns_tenant_id_branch_id_fkey" FOREIGN KEY ("tenant_id", "branch_id") REFERENCES "branches"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "supplier_return_lines" ADD CONSTRAINT "supplier_return_lines_tenant_id_return_id_fkey" FOREIGN KEY ("tenant_id", "return_id") REFERENCES "supplier_returns"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "supplier_return_lines" ADD CONSTRAINT "supplier_return_lines_tenant_id_product_id_fkey" FOREIGN KEY ("tenant_id", "product_id") REFERENCES "products"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "promotions" ADD CONSTRAINT "promotions_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "promotion_redemptions" ADD CONSTRAINT "promotion_redemptions_tenant_id_promotion_id_fkey" FOREIGN KEY ("tenant_id", "promotion_id") REFERENCES "promotions"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "promotion_redemptions" ADD CONSTRAINT "promotion_redemptions_tenant_id_sale_id_fkey" FOREIGN KEY ("tenant_id", "sale_id") REFERENCES "sales"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "promotion_redemptions" ADD CONSTRAINT "promotion_redemptions_tenant_id_customer_id_fkey" FOREIGN KEY ("tenant_id", "customer_id") REFERENCES "customers"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "gift_cards" ADD CONSTRAINT "gift_cards_tenant_id_customer_id_fkey" FOREIGN KEY ("tenant_id", "customer_id") REFERENCES "customers"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "gift_card_txns" ADD CONSTRAINT "gift_card_txns_tenant_id_card_id_fkey" FOREIGN KEY ("tenant_id", "card_id") REFERENCES "gift_cards"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "gift_card_txns" ADD CONSTRAINT "gift_card_txns_tenant_id_session_id_fkey" FOREIGN KEY ("tenant_id", "session_id") REFERENCES "register_sessions"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "loyalty_txns" ADD CONSTRAINT "loyalty_txns_tenant_id_customer_id_fkey" FOREIGN KEY ("tenant_id", "customer_id") REFERENCES "customers"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "expense_categories" ADD CONSTRAINT "expense_categories_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_tenant_id_branch_id_fkey" FOREIGN KEY ("tenant_id", "branch_id") REFERENCES "branches"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_tenant_id_category_id_fkey" FOREIGN KEY ("tenant_id", "category_id") REFERENCES "expense_categories"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_tenant_id_session_id_fkey" FOREIGN KEY ("tenant_id", "session_id") REFERENCES "register_sessions"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Rules Prisma can't express ------------------------------------------------------------------

create unique index customer_groups_name on customer_groups (tenant_id, lower(name));
create unique index expense_categories_name on expense_categories (tenant_id, lower(name_en)) where archived_at is null;
create unique index gift_cards_store_credit on gift_cards (tenant_id, customer_id) where kind = 'store_credit' and status = 'active';
create index customer_balances_owing on customer_balances (tenant_id, due desc) where due <> 0;
create index messages_waiting on messages (tenant_id, send_at) where status in ('queued', 'held_dnd');
create index promotions_coupon on promotions (tenant_id, coupon_code) where coupon_code is not null and archived_at is null;
-- goods received are billed once
create unique index supplier_entries_bill on supplier_entries (tenant_id, ref_id) where kind = 'bill' and reverses is null;

alter table customer_groups add constraint customer_groups_discount_check check (discount_pct >= 0 and discount_pct <= 50);
alter table customer_balances add constraint customer_balances_points_check check (points >= 0);
alter table khata_entries add constraint khata_entries_check check (amount > 0 and kind in ('gave', 'got') and (session_id is null or method = 'cash') and (reverses is null or reason is not null));
alter table khata_entries add constraint khata_entries_ref_check check (ref_type in ('sale', 'return', 'void', 'collection', 'manual', 'payment_link', 'opening'));
alter table supplier_entries add constraint supplier_entries_check check (amount > 0 and kind in ('opening', 'bill', 'payment', 'return') and (session_id is null or method = 'cash') and (reverses is null or reason is not null));
alter table supplier_returns add constraint supplier_returns_total_check check (total >= 0);
alter table supplier_return_lines add constraint supplier_return_lines_check check (qty > 0 and cost >= 0);
alter table reminders add constraint reminders_check check (channel in ('sms', 'whatsapp') and every_days between 1 and 60);
alter table messages add constraint messages_check check (channel in ('sms', 'whatsapp') and status in ('queued', 'sent', 'failed', 'held_dnd', 'blocked_opt_out', 'blocked_limit') and segments >= 0);
alter table promotions add constraint promotions_limits_check check ((usage_limit is null or usage_limit > 0) and (per_customer_limit is null or per_customer_limit > 0) and (ends_at is null or ends_at > starts_at));
alter table promotion_redemptions add constraint promotion_redemptions_amount_check check (amount >= 0);
alter table gift_cards add constraint gift_cards_check check (balance >= 0 and initial >= 0 and kind in ('gift', 'store_credit') and status in ('active', 'void') and (kind = 'gift' or customer_id is not null));
alter table gift_card_txns add constraint gift_card_txns_check check (amount <> 0 and kind in ('issue', 'topup', 'redeem', 'refund', 'void', 'expire') and (session_id is null or method = 'cash') and ((kind in ('issue', 'topup', 'refund')) = (amount > 0)));
alter table loyalty_txns add constraint loyalty_txns_check check (points <> 0 and kind in ('earn', 'redeem', 'reverse', 'refund', 'expire', 'adjust'));
alter table expenses add constraint expenses_check check (amount > 0 and (session_id is null or method = 'cash') and (voided_at is null or void_reason is not null));
alter table sales add constraint sales_points_check check (points_earned >= 0 and points_redeemed >= 0);

-- Row-level security --------------------------------------------------------------------------

select app.enable_tenant_rls('customer_groups');        select app.grant_app('customer_groups', 'ephemeral');
select app.enable_tenant_rls('customer_addresses');     select app.grant_app('customer_addresses', 'ephemeral');
select app.enable_tenant_rls('customer_balances');      select app.grant_app('customer_balances', 'record');
select app.enable_tenant_rls('khata_entries');          select app.grant_app('khata_entries', 'ledger');
select app.enable_tenant_rls('reminders');              select app.grant_app('reminders', 'record');
select app.enable_tenant_rls('messages');               select app.grant_app('messages', 'record');
select app.enable_tenant_rls('share_links');            select app.grant_app('share_links', 'record');
select app.enable_tenant_rls('supplier_entries');       select app.grant_app('supplier_entries', 'ledger');
select app.enable_tenant_rls('supplier_balances');      select app.grant_app('supplier_balances', 'record');
select app.enable_tenant_rls('supplier_returns');       select app.grant_app('supplier_returns', 'ledger');
select app.enable_tenant_rls('supplier_return_lines');  select app.grant_app('supplier_return_lines', 'ledger');
select app.enable_tenant_rls('promotions');             select app.grant_app('promotions', 'record');
select app.enable_tenant_rls('promotion_redemptions');  select app.grant_app('promotion_redemptions', 'record');
select app.enable_tenant_rls('gift_cards');             select app.grant_app('gift_cards', 'record');
select app.enable_tenant_rls('gift_card_txns');         select app.grant_app('gift_card_txns', 'ledger');
select app.enable_tenant_rls('loyalty_txns');           select app.grant_app('loyalty_txns', 'ledger');
select app.enable_tenant_rls('expense_categories');     select app.grant_app('expense_categories', 'record');
select app.enable_tenant_rls('expenses');               select app.grant_app('expenses', 'record');

-- Shops from before H4: the usual expense categories (src/db/new-shop.ts), and a bill for goods already received.
do $$
declare
  shop uuid;
begin
  perform set_config('app.platform', 'on', true);
  for shop in select id from tenants loop
    perform set_config('app.tenant_id', shop::text, true);
    insert into expense_categories (id, tenant_id, name_en, name_bn, icon)
    select uuidv7(), shop, c.en, c.bn, c.icon from (values
      (1, 'Rent', 'ভাড়া', 'store'), (2, 'Salaries', 'বেতন', 'employees'), (3, 'Electricity', 'বিদ্যুৎ', 'zap'), (4, 'Internet & phone', 'ইন্টারনেট ও ফোন', 'globe'),
      (5, 'Transport & delivery', 'পরিবহন', 'truck'), (6, 'Shop supplies', 'দোকানের সরঞ্জাম', 'package'), (7, 'Tea & snacks', 'চা-নাস্তা', 'star'), (8, 'Repairs', 'মেরামত', 'settings'),
      (9, 'Marketing', 'মার্কেটিং', 'sparkle'), (10, 'Other', 'অন্যান্য', 'tag')) as c(n, en, bn, icon) order by c.n;
    insert into supplier_entries (id, tenant_id, supplier_id, number, kind, amount, ref_id, branch_id, by_id, by_name, at)
    select uuidv7(), shop, supplier_id, number, 'bill', total, id, branch_id, by_id, by_name, at from grns where total > 0 order by at, id;
    insert into supplier_balances (tenant_id, supplier_id, payable)
    select shop, supplier_id, sum(amount) from supplier_entries where tenant_id = shop group by supplier_id;
  end loop;
  perform set_config('app.platform', '', true);
  perform set_config('app.tenant_id', '', true);
end
$$;

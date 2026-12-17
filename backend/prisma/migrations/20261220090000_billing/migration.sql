-- AlterTable
ALTER TABLE "sms_credit_ledger" ADD COLUMN     "invoice_id" UUID;

-- AlterTable
ALTER TABLE "tenant_addons" ADD COLUMN     "next_qty" INTEGER;

-- CreateTable
CREATE TABLE "subscriptions" (
    "tenant_id" UUID NOT NULL,
    "cycle" TEXT NOT NULL DEFAULT 'month',
    "next_cycle" TEXT,
    "anchor_day" INTEGER,
    "credit" BIGINT NOT NULL DEFAULT 0,
    "auto_renew" BOOLEAN NOT NULL DEFAULT false,
    "auto_renew_at" TIMESTAMPTZ(3),
    "auto_renew_text" TEXT,
    "auto_renew_by" TEXT,
    "cancelled_at" TIMESTAMPTZ(3),
    "cancel_reason" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "subscriptions_pkey" PRIMARY KEY ("tenant_id")
);

-- CreateTable
CREATE TABLE "platform_invoices" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "number" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'open',
    "cycle" TEXT NOT NULL,
    "plan_version_id" TEXT,
    "period_start" TIMESTAMPTZ(3) NOT NULL,
    "period_end" TIMESTAMPTZ(3) NOT NULL,
    "lines" JSONB NOT NULL,
    "subtotal" BIGINT NOT NULL,
    "discount" BIGINT NOT NULL,
    "vat_pct" DECIMAL(5,2) NOT NULL,
    "vat" BIGINT NOT NULL,
    "total" BIGINT NOT NULL,
    "coupon_code" TEXT,
    "redemption_id" UUID,
    "effect" JSONB NOT NULL,
    "issuer" JSONB NOT NULL,
    "billed_to" JSONB NOT NULL,
    "issued_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "due_at" TIMESTAMPTZ(3) NOT NULL,
    "paid_at" TIMESTAMPTZ(3),
    "closed_at" TIMESTAMPTZ(3),
    "closed_reason" TEXT,

    CONSTRAINT "platform_invoices_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "platform_payments" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "invoice_id" UUID,
    "method" TEXT NOT NULL,
    "ref" TEXT NOT NULL,
    "amount" BIGINT NOT NULL,
    "to_credit" BIGINT NOT NULL DEFAULT 0,
    "reverses" UUID,
    "note" TEXT,
    "by_name" TEXT NOT NULL,
    "at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "platform_payments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "billing_credit_ledger" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "reason" TEXT NOT NULL,
    "delta" BIGINT NOT NULL,
    "invoice_id" UUID,
    "note" TEXT,
    "by_name" TEXT NOT NULL,
    "at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "billing_credit_ledger_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payment_attempts" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "invoice_id" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "tran_id" TEXT,
    "method" TEXT NOT NULL,
    "ref" TEXT,
    "amount" BIGINT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'open',
    "note" TEXT,
    "by_name" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "ended_at" TIMESTAMPTZ(3),
    "ended_by" TEXT,
    "reason" TEXT,

    CONSTRAINT "payment_attempts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "platform_coupons" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "value" BIGINT NOT NULL,
    "plan_ids" TEXT[],
    "cycles" INTEGER NOT NULL,
    "max_redemptions" INTEGER NOT NULL,
    "starts_at" TIMESTAMPTZ(3) NOT NULL,
    "ends_at" TIMESTAMPTZ(3),
    "active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "platform_coupons_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "coupon_redemptions" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "coupon_id" TEXT NOT NULL,
    "used" INTEGER NOT NULL DEFAULT 0,
    "by_name" TEXT NOT NULL,
    "at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "ended_at" TIMESTAMPTZ(3),

    CONSTRAINT "coupon_redemptions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "platform_counters" (
    "key" TEXT NOT NULL,
    "year" INTEGER NOT NULL,
    "next" INTEGER NOT NULL DEFAULT 1,

    CONSTRAINT "platform_counters_pkey" PRIMARY KEY ("key","year")
);

-- CreateTable
CREATE TABLE "sms_senders" (
    "tenant_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'requested',
    "provider_id" TEXT,
    "reason" TEXT,
    "requested_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "decided_at" TIMESTAMPTZ(3),
    "decided_by" TEXT,

    CONSTRAINT "sms_senders_pkey" PRIMARY KEY ("tenant_id")
);

-- CreateIndex
CREATE UNIQUE INDEX "platform_invoices_number_key" ON "platform_invoices"("number");

-- CreateIndex
CREATE INDEX "platform_invoices_tenant_id_issued_at_idx" ON "platform_invoices"("tenant_id", "issued_at");

-- CreateIndex
CREATE INDEX "platform_invoices_issued_at_idx" ON "platform_invoices"("issued_at");

-- CreateIndex
CREATE UNIQUE INDEX "platform_invoices_tenant_id_id_key" ON "platform_invoices"("tenant_id", "id");

-- CreateIndex
CREATE INDEX "platform_payments_tenant_id_at_idx" ON "platform_payments"("tenant_id", "at");

-- CreateIndex
CREATE UNIQUE INDEX "platform_payments_tenant_id_id_key" ON "platform_payments"("tenant_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "platform_payments_tenant_id_reverses_key" ON "platform_payments"("tenant_id", "reverses");

-- CreateIndex
CREATE INDEX "billing_credit_ledger_tenant_id_at_idx" ON "billing_credit_ledger"("tenant_id", "at");

-- CreateIndex
CREATE UNIQUE INDEX "billing_credit_ledger_tenant_id_id_key" ON "billing_credit_ledger"("tenant_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "payment_attempts_tran_id_key" ON "payment_attempts"("tran_id");

-- CreateIndex
CREATE INDEX "payment_attempts_tenant_id_status_idx" ON "payment_attempts"("tenant_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "payment_attempts_tenant_id_id_key" ON "payment_attempts"("tenant_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "platform_coupons_code_key" ON "platform_coupons"("code");

-- CreateIndex
CREATE UNIQUE INDEX "coupon_redemptions_tenant_id_id_key" ON "coupon_redemptions"("tenant_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "coupon_redemptions_tenant_id_coupon_id_key" ON "coupon_redemptions"("tenant_id", "coupon_id");

-- AddForeignKey
ALTER TABLE "sms_credit_ledger" ADD CONSTRAINT "sms_credit_ledger_tenant_id_invoice_id_fkey" FOREIGN KEY ("tenant_id", "invoice_id") REFERENCES "platform_invoices"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "subscriptions" ADD CONSTRAINT "subscriptions_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "platform_invoices" ADD CONSTRAINT "platform_invoices_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "platform_payments" ADD CONSTRAINT "platform_payments_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "platform_payments" ADD CONSTRAINT "platform_payments_tenant_id_invoice_id_fkey" FOREIGN KEY ("tenant_id", "invoice_id") REFERENCES "platform_invoices"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "platform_payments" ADD CONSTRAINT "platform_payments_tenant_id_reverses_fkey" FOREIGN KEY ("tenant_id", "reverses") REFERENCES "platform_payments"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "billing_credit_ledger" ADD CONSTRAINT "billing_credit_ledger_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "billing_credit_ledger" ADD CONSTRAINT "billing_credit_ledger_tenant_id_invoice_id_fkey" FOREIGN KEY ("tenant_id", "invoice_id") REFERENCES "platform_invoices"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_attempts" ADD CONSTRAINT "payment_attempts_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_attempts" ADD CONSTRAINT "payment_attempts_tenant_id_invoice_id_fkey" FOREIGN KEY ("tenant_id", "invoice_id") REFERENCES "platform_invoices"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "coupon_redemptions" ADD CONSTRAINT "coupon_redemptions_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "coupon_redemptions" ADD CONSTRAINT "coupon_redemptions_coupon_id_fkey" FOREIGN KEY ("coupon_id") REFERENCES "platform_coupons"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sms_senders" ADD CONSTRAINT "sms_senders_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Rules of the rows ------------------------------------------------------------------------
alter table tenant_addons add constraint tenant_addons_next_check check (next_qty is null or (next_qty >= 0 and next_qty < qty));
alter table subscriptions add constraint subscriptions_check check (cycle in ('month', 'year') and (next_cycle is null or next_cycle in ('month', 'year')) and credit >= 0
  and (anchor_day is null or anchor_day between 1 and 31) and (not auto_renew or (auto_renew_at is not null and auto_renew_text is not null and auto_renew_by is not null)));
alter table platform_invoices add constraint platform_invoices_check check (kind in ('subscription', 'upgrade', 'addon', 'sms', 'change') and status in ('open', 'paid', 'void', 'uncollectible', 'refunded')
  and cycle in ('month', 'year') and subtotal >= 0 and discount between 0 and subtotal and vat >= 0 and total = subtotal - discount + vat and period_end >= period_start and (status not in ('paid', 'refunded') or paid_at is not null));
-- One renewal at a time: no pile of unpaid months.
create unique index platform_invoices_one_renewal on platform_invoices (tenant_id) where kind = 'subscription' and status = 'open';
create index platform_invoices_open on platform_invoices (tenant_id, due_at) where status = 'open';
alter table platform_payments add constraint platform_payments_check check (amount <> 0 and method in ('bkash', 'nagad', 'rocket', 'card', 'bank', 'cash', 'credit') and (amount < 0) = (reverses is not null));
-- The same transaction number can't be booked twice, at whatever shop.
create unique index platform_payments_ref on platform_payments (method, upper(ref)) where amount > 0 and method not in ('cash', 'credit');
alter table billing_credit_ledger add constraint billing_credit_ledger_check check (delta <> 0 and reason in ('payment', 'used', 'unused_days', 'refund', 'adjust'));
alter table payment_attempts add constraint payment_attempts_check check (kind in ('gateway', 'claim') and status in ('open', 'paid', 'late', 'rejected', 'failed', 'cancelled', 'expired') and amount > 0 and (kind = 'gateway') = (tran_id is not null));
create unique index payment_attempts_one_claim on payment_attempts (tenant_id, invoice_id) where kind = 'claim' and status = 'open';
alter table platform_coupons add constraint platform_coupons_check check (kind in ('percent', 'fixed') and value > 0 and (kind = 'fixed' or value <= 100) and cycles >= 0 and max_redemptions > 0 and code = upper(code));
create unique index coupon_redemptions_one on coupon_redemptions (tenant_id) where ended_at is null;
create index coupon_redemptions_coupon on coupon_redemptions (coupon_id);
alter table sms_senders add constraint sms_senders_check check (status in ('requested', 'approved', 'rejected') and (status <> 'approved' or provider_id is not null));
alter table notices drop constraint notices_kind_check;
alter table notices add constraint notices_kind_check check (kind in ('low_stock', 'online_order', 'large_discount', 'void', 'khata_due', 'session_variance', 'plan_usage', 'leave_request', 'billing'));
-- one purchase of SMS per invoice
create unique index sms_credit_ledger_invoice on sms_credit_ledger (tenant_id, invoice_id, reason) where invoice_id is not null;

-- An invoice that was issued says the same thing for ever.
create function app.keep_invoice() returns trigger language plpgsql as $fn$
begin
  if (new.tenant_id, new.number, new.kind, new.cycle, new.plan_version_id, new.lines, new.subtotal, new.discount, new.vat_pct, new.vat, new.total, new.coupon_code, new.effect, new.issuer, new.billed_to, new.issued_at)
     is distinct from (old.tenant_id, old.number, old.kind, old.cycle, old.plan_version_id, old.lines, old.subtotal, old.discount, old.vat_pct, old.vat, old.total, old.coupon_code, old.effect, old.issuer, old.billed_to, old.issued_at) then
    raise exception 'an invoice cannot change after it was issued' using errcode = '42501';
  end if;
  if old.status <> 'open' and (new.period_start, new.period_end, new.paid_at, new.due_at) is distinct from (old.period_start, old.period_end, old.paid_at, old.due_at) then
    raise exception 'a closed invoice cannot change' using errcode = '42501';
  end if;
  if old.status in ('void', 'uncollectible', 'refunded') and new.status <> old.status then
    raise exception 'a closed invoice stays closed' using errcode = '42501';
  end if;
  return new;
end
$fn$;
create trigger keep_invoice before update on platform_invoices for each row execute function app.keep_invoice();

-- Row-level security -----------------------------------------------------------------------
-- The shop reads its own rows. Writing needs platform mode, so no shop request can change what it owes.
do $do$
declare t text;
begin
  foreach t in array array['subscriptions', 'platform_invoices', 'platform_payments', 'billing_credit_ledger', 'payment_attempts', 'coupon_redemptions', 'sms_senders'] loop
    perform app.enable_tenant_rls(t::regclass);
    perform app.enable_platform_access(t::regclass);
    execute format($p$create policy platform_inserts on %I as restrictive for insert with check (current_setting('app.platform', true) = 'on')$p$, t);
    execute format($p$create policy platform_updates on %I as restrictive for update using (true) with check (current_setting('app.platform', true) = 'on')$p$, t);
  end loop;
end
$do$;
select app.grant_app('subscriptions', 'record');
select app.grant_app('platform_invoices', 'record');
select app.grant_app('platform_payments', 'ledger');
select app.grant_app('billing_credit_ledger', 'ledger');
select app.grant_app('payment_attempts', 'record');
select app.grant_app('coupon_redemptions', 'record');
select app.grant_app('sms_senders', 'record');
-- A shop sees the coupon it uses; codes of others stay unknown to it (the server looks them up in platform mode).
select app.force_rls('platform_coupons');  select app.enable_platform_access('platform_coupons');  select app.grant_app('platform_coupons', 'platform');
select app.force_rls('platform_counters'); select app.enable_platform_access('platform_counters'); select app.grant_app('platform_counters', 'platform');

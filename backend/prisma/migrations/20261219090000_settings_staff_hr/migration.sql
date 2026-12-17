-- H7: branch details, the shop's own roles, invitations, HR (attendance, leave, salaries, advances, payroll),
-- the notification centre, bought SMS credits and push tokens.

-- AlterTable
ALTER TABLE "branches" ADD COLUMN     "address" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "district" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "kind" TEXT NOT NULL DEFAULT 'store',
ADD COLUMN     "phone" TEXT NOT NULL DEFAULT '';

-- AlterTable
ALTER TABLE "messages" ADD COLUMN     "credits" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "provider_id" TEXT;

-- AlterTable
ALTER TABLE "tenant_members" ADD COLUMN     "last_seen_at" TIMESTAMPTZ(3);

-- CreateTable
CREATE TABLE "roles" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "name_bn" TEXT NOT NULL,
    "permissions" TEXT[],
    "discount_limit_pct" DECIMAL(5,2) NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "archived_at" TIMESTAMPTZ(3),

    CONSTRAINT "roles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "invitations" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "email" TEXT,
    "role_id" TEXT NOT NULL,
    "branch_ids" UUID[],
    "token_hash" TEXT NOT NULL,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "by_id" UUID NOT NULL,
    "by_name" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "accepted_at" TIMESTAMPTZ(3),
    "revoked_at" TIMESTAMPTZ(3),

    CONSTRAINT "invitations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "staff_pay" (
    "tenant_id" UUID NOT NULL,
    "member_id" UUID NOT NULL,
    "designation" TEXT,
    "join_date" DATE,
    "base_salary" BIGINT NOT NULL,
    "allowances" JSONB NOT NULL DEFAULT '[]',
    "meal_eligible" BOOLEAN NOT NULL DEFAULT true,
    "pay_method" TEXT NOT NULL DEFAULT 'cash',
    "pay_account" TEXT,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "staff_pay_pkey" PRIMARY KEY ("tenant_id","member_id")
);

-- CreateTable
CREATE TABLE "attendance_days" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "member_id" UUID NOT NULL,
    "day" DATE NOT NULL,
    "in_at" TIMESTAMPTZ(3),
    "out_at" TIMESTAMPTZ(3),
    "status" TEXT NOT NULL,
    "note" TEXT,
    "by_name" TEXT NOT NULL,
    "edited_by" TEXT,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "attendance_days_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "attendance_corrections" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "member_id" UUID NOT NULL,
    "day" DATE NOT NULL,
    "before" JSONB,
    "after" JSONB,
    "by_id" UUID NOT NULL,
    "by_name" TEXT NOT NULL,
    "at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "attendance_corrections_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "leave_requests" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "member_id" UUID NOT NULL,
    "type_id" TEXT NOT NULL,
    "from_day" DATE NOT NULL,
    "to_day" DATE NOT NULL,
    "days" INTEGER NOT NULL,
    "reason" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "by_name" TEXT NOT NULL,
    "at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "decided_by" TEXT,
    "decided_at" TIMESTAMPTZ(3),
    "decision_note" TEXT,

    CONSTRAINT "leave_requests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "salary_advances" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "member_id" UUID NOT NULL,
    "amount" BIGINT NOT NULL,
    "per_month" BIGINT NOT NULL,
    "note" TEXT,
    "expense_id" UUID NOT NULL,
    "by_id" UUID NOT NULL,
    "by_name" TEXT NOT NULL,
    "at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "cancelled_at" TIMESTAMPTZ(3),
    "cancelled_by" TEXT,

    CONSTRAINT "salary_advances_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "advance_repayments" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "advance_id" UUID NOT NULL,
    "run_id" UUID NOT NULL,
    "amount" BIGINT NOT NULL,
    "at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "advance_repayments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payroll_runs" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "number" TEXT NOT NULL,
    "month" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'draft',
    "by_name" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finalized_at" TIMESTAMPTZ(3),
    "paid_at" TIMESTAMPTZ(3),
    "paid_by" TEXT,
    "method" TEXT,

    CONSTRAINT "payroll_runs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payroll_lines" (
    "tenant_id" UUID NOT NULL,
    "run_id" UUID NOT NULL,
    "member_id" UUID NOT NULL,
    "adjustment" BIGINT NOT NULL DEFAULT 0,
    "adjustment_note" TEXT,
    "gross" BIGINT NOT NULL,
    "net" BIGINT NOT NULL,
    "data" JSONB NOT NULL,
    "expense_id" UUID,

    CONSTRAINT "payroll_lines_pkey" PRIMARY KEY ("tenant_id","run_id","member_id")
);

-- CreateTable
CREATE TABLE "notices" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "key" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "branch_id" UUID,
    "title" TEXT NOT NULL,
    "title_bn" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "body_bn" TEXT NOT NULL,
    "link" TEXT NOT NULL,
    "at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "sent_at" TIMESTAMPTZ(3),

    CONSTRAINT "notices_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "notice_reads" (
    "tenant_id" UUID NOT NULL,
    "notice_id" UUID NOT NULL,
    "member_id" UUID NOT NULL,
    "at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "notice_reads_pkey" PRIMARY KEY ("tenant_id","notice_id","member_id")
);

-- CreateTable
CREATE TABLE "sms_credit_ledger" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "reason" TEXT NOT NULL,
    "delta" INTEGER NOT NULL,
    "message_id" UUID,
    "note" TEXT,
    "by_name" TEXT NOT NULL,
    "at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "sms_credit_ledger_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "push_tokens" (
    "tenant_id" UUID NOT NULL,
    "token_hash" TEXT NOT NULL,
    "member_id" UUID NOT NULL,
    "token" TEXT NOT NULL,
    "platform" TEXT NOT NULL,
    "seen_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "push_tokens_pkey" PRIMARY KEY ("tenant_id","token_hash")
);

-- CreateIndex
CREATE UNIQUE INDEX "roles_tenant_id_id_key" ON "roles"("tenant_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "invitations_token_hash_key" ON "invitations"("token_hash");

-- CreateIndex
CREATE UNIQUE INDEX "invitations_tenant_id_id_key" ON "invitations"("tenant_id", "id");

-- CreateIndex
CREATE INDEX "attendance_days_tenant_id_day_idx" ON "attendance_days"("tenant_id", "day");

-- CreateIndex
CREATE UNIQUE INDEX "attendance_days_tenant_id_id_key" ON "attendance_days"("tenant_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "attendance_days_tenant_id_member_id_day_key" ON "attendance_days"("tenant_id", "member_id", "day");

-- CreateIndex
CREATE INDEX "attendance_corrections_tenant_id_member_id_day_idx" ON "attendance_corrections"("tenant_id", "member_id", "day");

-- CreateIndex
CREATE UNIQUE INDEX "attendance_corrections_tenant_id_id_key" ON "attendance_corrections"("tenant_id", "id");

-- CreateIndex
CREATE INDEX "leave_requests_tenant_id_member_id_from_day_idx" ON "leave_requests"("tenant_id", "member_id", "from_day");

-- CreateIndex
CREATE INDEX "leave_requests_tenant_id_from_day_idx" ON "leave_requests"("tenant_id", "from_day");

-- CreateIndex
CREATE UNIQUE INDEX "leave_requests_tenant_id_id_key" ON "leave_requests"("tenant_id", "id");

-- CreateIndex
CREATE INDEX "salary_advances_tenant_id_member_id_idx" ON "salary_advances"("tenant_id", "member_id");

-- CreateIndex
CREATE UNIQUE INDEX "salary_advances_tenant_id_id_key" ON "salary_advances"("tenant_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "salary_advances_tenant_id_expense_id_key" ON "salary_advances"("tenant_id", "expense_id");

-- CreateIndex
CREATE UNIQUE INDEX "advance_repayments_tenant_id_id_key" ON "advance_repayments"("tenant_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "advance_repayments_tenant_id_advance_id_run_id_key" ON "advance_repayments"("tenant_id", "advance_id", "run_id");

-- CreateIndex
CREATE UNIQUE INDEX "payroll_runs_tenant_id_id_key" ON "payroll_runs"("tenant_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "payroll_runs_tenant_id_month_key" ON "payroll_runs"("tenant_id", "month");

-- CreateIndex
CREATE UNIQUE INDEX "payroll_runs_tenant_id_number_key" ON "payroll_runs"("tenant_id", "number");

-- CreateIndex
CREATE UNIQUE INDEX "payroll_lines_tenant_id_expense_id_key" ON "payroll_lines"("tenant_id", "expense_id");

-- CreateIndex
CREATE INDEX "notices_tenant_id_at_idx" ON "notices"("tenant_id", "at");

-- CreateIndex
CREATE UNIQUE INDEX "notices_tenant_id_id_key" ON "notices"("tenant_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "notices_tenant_id_key_key" ON "notices"("tenant_id", "key");

-- CreateIndex
CREATE INDEX "sms_credit_ledger_tenant_id_at_idx" ON "sms_credit_ledger"("tenant_id", "at");

-- CreateIndex
CREATE UNIQUE INDEX "sms_credit_ledger_tenant_id_id_key" ON "sms_credit_ledger"("tenant_id", "id");

-- CreateIndex
CREATE INDEX "push_tokens_tenant_id_member_id_idx" ON "push_tokens"("tenant_id", "member_id");

-- AddForeignKey
ALTER TABLE "roles" ADD CONSTRAINT "roles_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "invitations" ADD CONSTRAINT "invitations_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "staff_pay" ADD CONSTRAINT "staff_pay_tenant_id_member_id_fkey" FOREIGN KEY ("tenant_id", "member_id") REFERENCES "tenant_members"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "attendance_days" ADD CONSTRAINT "attendance_days_tenant_id_member_id_fkey" FOREIGN KEY ("tenant_id", "member_id") REFERENCES "tenant_members"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "attendance_corrections" ADD CONSTRAINT "attendance_corrections_tenant_id_member_id_fkey" FOREIGN KEY ("tenant_id", "member_id") REFERENCES "tenant_members"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "leave_requests" ADD CONSTRAINT "leave_requests_tenant_id_member_id_fkey" FOREIGN KEY ("tenant_id", "member_id") REFERENCES "tenant_members"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "salary_advances" ADD CONSTRAINT "salary_advances_tenant_id_member_id_fkey" FOREIGN KEY ("tenant_id", "member_id") REFERENCES "tenant_members"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "salary_advances" ADD CONSTRAINT "salary_advances_tenant_id_expense_id_fkey" FOREIGN KEY ("tenant_id", "expense_id") REFERENCES "expenses"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "advance_repayments" ADD CONSTRAINT "advance_repayments_tenant_id_advance_id_fkey" FOREIGN KEY ("tenant_id", "advance_id") REFERENCES "salary_advances"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "advance_repayments" ADD CONSTRAINT "advance_repayments_tenant_id_run_id_fkey" FOREIGN KEY ("tenant_id", "run_id") REFERENCES "payroll_runs"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payroll_runs" ADD CONSTRAINT "payroll_runs_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payroll_lines" ADD CONSTRAINT "payroll_lines_tenant_id_run_id_fkey" FOREIGN KEY ("tenant_id", "run_id") REFERENCES "payroll_runs"("tenant_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payroll_lines" ADD CONSTRAINT "payroll_lines_tenant_id_member_id_fkey" FOREIGN KEY ("tenant_id", "member_id") REFERENCES "tenant_members"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payroll_lines" ADD CONSTRAINT "payroll_lines_tenant_id_expense_id_fkey" FOREIGN KEY ("tenant_id", "expense_id") REFERENCES "expenses"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notices" ADD CONSTRAINT "notices_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notice_reads" ADD CONSTRAINT "notice_reads_tenant_id_notice_id_fkey" FOREIGN KEY ("tenant_id", "notice_id") REFERENCES "notices"("tenant_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notice_reads" ADD CONSTRAINT "notice_reads_tenant_id_member_id_fkey" FOREIGN KEY ("tenant_id", "member_id") REFERENCES "tenant_members"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sms_credit_ledger" ADD CONSTRAINT "sms_credit_ledger_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sms_credit_ledger" ADD CONSTRAINT "sms_credit_ledger_tenant_id_message_id_fkey" FOREIGN KEY ("tenant_id", "message_id") REFERENCES "messages"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "push_tokens" ADD CONSTRAINT "push_tokens_tenant_id_member_id_fkey" FOREIGN KEY ("tenant_id", "member_id") REFERENCES "tenant_members"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Rules Prisma can't express ------------------------------------------------------------------
alter table branches add constraint branches_kind_check check (kind in ('store', 'warehouse'));
create unique index roles_name on roles (tenant_id, lower(name)) where archived_at is null;
alter table roles add constraint roles_discount_check check (discount_limit_pct between 0 and 100);
-- one open invitation per phone number and shop
create unique index invitations_open on invitations (tenant_id, phone) where accepted_at is null and revoked_at is null;
alter table staff_pay add constraint staff_pay_check check (base_salary >= 0 and pay_method in ('cash', 'bkash', 'nagad', 'bank'));
alter table attendance_days add constraint attendance_days_check check (status in ('present', 'late', 'half_day', 'absent') and (out_at is null or in_at is null or out_at > in_at));
alter table leave_requests add constraint leave_requests_check check (status in ('pending', 'approved', 'rejected', 'cancelled') and to_day >= from_day and days > 0);
alter table salary_advances add constraint salary_advances_check check (amount > 0 and per_month > 0 and per_month <= amount);
alter table advance_repayments add constraint advance_repayments_check check (amount > 0);
alter table payroll_runs add constraint payroll_runs_check check (status in ('draft', 'final', 'paid') and month ~ '^\d{4}-(0[1-9]|1[0-2])$' and ((status = 'paid') = (paid_at is not null)));
alter table payroll_lines add constraint payroll_lines_check check (net >= 0);
alter table notices add constraint notices_kind_check check (kind in ('low_stock', 'online_order', 'large_discount', 'void', 'khata_due', 'session_variance', 'plan_usage', 'leave_request'));
create index notices_unsent on notices (tenant_id, at) where sent_at is null;
alter table sms_credit_ledger add constraint sms_credit_ledger_check check (delta <> 0 and reason in ('purchase', 'send', 'refund', 'adjust'));
-- the parts of one message are taken once and given back once
create unique index sms_credit_ledger_once on sms_credit_ledger (tenant_id, message_id, reason) where message_id is not null;
alter table messages drop constraint messages_check;
alter table messages add constraint messages_check check (channel in ('sms', 'whatsapp') and status in ('queued', 'sent', 'delivered', 'failed', 'held_dnd', 'blocked_opt_out', 'blocked_limit') and segments >= 0);
alter table messages add constraint messages_credits_check check (credits between 0 and segments);

-- Row-level security --------------------------------------------------------------------------
select app.enable_tenant_rls('roles');                   select app.grant_app('roles', 'record');
select app.enable_tenant_rls('invitations');             select app.grant_app('invitations', 'record');
select app.enable_tenant_rls('staff_pay');               select app.grant_app('staff_pay', 'record');
select app.enable_tenant_rls('attendance_days');         select app.grant_app('attendance_days', 'ephemeral');
select app.enable_tenant_rls('attendance_corrections');  select app.grant_app('attendance_corrections', 'ledger');
select app.enable_tenant_rls('leave_requests');          select app.grant_app('leave_requests', 'record');
select app.enable_tenant_rls('salary_advances');         select app.grant_app('salary_advances', 'record');
select app.enable_tenant_rls('advance_repayments');      select app.grant_app('advance_repayments', 'ledger');
select app.enable_tenant_rls('payroll_runs');            select app.grant_app('payroll_runs', 'ephemeral');
select app.enable_tenant_rls('payroll_lines');           select app.grant_app('payroll_lines', 'ephemeral');
select app.enable_tenant_rls('notices');                 select app.grant_app('notices', 'ephemeral');
select app.enable_tenant_rls('notice_reads');            select app.grant_app('notice_reads', 'ephemeral');
select app.enable_tenant_rls('sms_credit_ledger');       select app.grant_app('sms_credit_ledger', 'ledger');
select app.enable_tenant_rls('push_tokens');             select app.grant_app('push_tokens', 'ephemeral');
-- The person with the link isn't a member of any shop yet.
select app.enable_auth_access('invitations', true);

-- A payroll can be deleted while it is a draft, never after. Its lines are fixed once it is final: paying only adds the expense.
create policy drafts_only on payroll_runs as restrictive for delete using (status = 'draft');
create policy drafts_only on payroll_lines as restrictive for delete using (exists (select 1 from payroll_runs r where r.tenant_id = payroll_lines.tenant_id and r.id = run_id and r.status = 'draft'));
create function app.keep_final_payroll() returns trigger language plpgsql as $fn$
begin
  if (new.gross, new.net, new.adjustment, new.data) is distinct from (old.gross, old.net, old.adjustment, old.data)
     and exists (select 1 from payroll_runs r where r.tenant_id = old.tenant_id and r.id = old.run_id and r.status <> 'draft') then
    raise exception 'a final payroll cannot change';
  end if;
  return new;
end
$fn$;
create trigger keep_final_payroll before update on payroll_lines for each row execute function app.keep_final_payroll();

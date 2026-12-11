-- H1 part 2: Super Admin plans, shops and catalogue on real data.

-- Plans a shop on this plan may move to (Super Admin → Plans → upgrade & downgrade rules).
ALTER TABLE "plans" ADD COLUMN "upgrade_to" TEXT[] DEFAULT ARRAY[]::TEXT[];

-- A plan change scheduled for the shop's next renewal.
ALTER TABLE "tenants" ADD COLUMN "pending_plan_version_id" TEXT;

-- Fill the default rules for the five product plans already in this database.
-- RLS is forced even for the owner, so open the platform scope for this transaction.
select set_config('app.platform', 'on', true);
update plans set upgrade_to = case id
  when 'plan_lite'       then array['plan_starter', 'plan_growth', 'plan_business']
  when 'plan_starter'    then array['plan_lite', 'plan_growth', 'plan_business']
  when 'plan_growth'     then array['plan_starter', 'plan_business', 'plan_enterprise']
  when 'plan_business'   then array['plan_growth', 'plan_enterprise']
  when 'plan_enterprise' then array['plan_business']
  else upgrade_to end;

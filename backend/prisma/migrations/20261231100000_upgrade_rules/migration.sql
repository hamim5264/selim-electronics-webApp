-- The first try at this (20261211150000_platform_admin) changed nothing in databases that already had plans: Prisma runs
-- the statements of a migration one by one, and the platform setting was gone at the update. Only empty rules are filled.
do $do$
begin
perform set_config('app.platform', 'on', true);
update plans set upgrade_to = case id
  when 'plan_lite'       then array['plan_starter', 'plan_growth', 'plan_business']
  when 'plan_starter'    then array['plan_lite', 'plan_growth', 'plan_business']
  when 'plan_growth'     then array['plan_starter', 'plan_business', 'plan_enterprise']
  when 'plan_business'   then array['plan_growth', 'plan_enterprise']
  when 'plan_enterprise' then array['plan_business'] end
 where upgrade_to = '{}' and id in ('plan_lite', 'plan_starter', 'plan_growth', 'plan_business', 'plan_enterprise');
perform set_config('app.platform', '', true);
end
$do$;

-- Super Admin -> Database: how big the database was each day, and deleting a row of a table the app may not delete from.

-- CreateTable
CREATE TABLE "platform_database_days" (
    "day" DATE NOT NULL,
    "bytes" BIGINT NOT NULL,
    "rows" BIGINT NOT NULL,
    "tables" JSONB NOT NULL,

    CONSTRAINT "platform_database_days_pkey" PRIMARY KEY ("day")
);
select app.force_rls('platform_database_days'); select app.enable_platform_access('platform_database_days'); select app.grant_app('platform_database_days', 'platform_ephemeral');

-- The app role can't delete business records (they are archived), and that stays so. An owner of DevEngine who deletes
-- one row in the database manager goes through this function (ADR-012): one row by its whole key, only in that
-- manager's scope, never a ledger. Row-level security still applies: the function's owner is bound by the same policies,
-- so a shop's row goes only while that shop is the one that is open. What still refers to the row stops it.
create function delete_row(of_table text, row_key text[]) returns bigint
language plpgsql security definer set search_path = pg_catalog, public, app as $fn$
declare
  t oid;
  k text;
  parts int;
  cond text;
  n bigint;
begin
  if current_setting('app.database', true) is distinct from 'on' then raise exception 'rows are deleted in the database manager only' using errcode = '42501'; end if;
  select c.oid, tk.kind into t, k from pg_class c join app.table_kinds tk on tk.tbl = c.oid where c.relnamespace = 'public'::regnamespace and c.relname = of_table;
  if t is null then raise exception 'unknown table' using errcode = '42501'; end if;
  if k in ('ledger', 'platform_ledger') then raise exception 'this table is history and is only added to' using errcode = '42501'; end if;
  select count(*), string_agg(format('%I = (%L)::%s', a.attname, row_key[x.ord], format_type(a.atttypid, a.atttypmod)), ' and ')
    into parts, cond
    from pg_index i cross join unnest(i.indkey::int2[]) with ordinality x(att, ord) join pg_attribute a on a.attrelid = i.indrelid and a.attnum = x.att
   where i.indrelid = t and i.indisprimary;
  if parts = 0 or parts is distinct from array_length(row_key, 1) or array_position(row_key, null) is not null then raise exception 'the whole key is needed' using errcode = '42501'; end if;
  execute format('delete from public.%I where %s', of_table, cond);
  get diagnostics n = row_count;
  if n > 1 then raise exception 'more than one row' using errcode = '42501'; end if;
  return n;
end
$fn$;
revoke all on function delete_row(text, text[]) from public;
grant execute on function delete_row(text, text[]) to devengine_app;

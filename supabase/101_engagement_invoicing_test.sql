-- =============================================================================
-- 101_engagement_invoicing_test.sql
-- Checks supabase/migrations/101_engagement_invoicing.sql. RUN ORDER: after 101 (twice is fine). Dry run only, on a
-- local stand-in or the test project, inside a transaction that is rolled back.
--
-- WHAT IT CHECKS
--   a  each of the four ways is kept on an engagement, and nothing (not chosen yet) too; any other word is refused
--   b  a coach sets how their own engagement is invoiced under their own rules (when the database has a coach with an
--      engagement: the seeded practice does)
--   c  invoices.engagement_id is there and lets go when its engagement is deleted
--   d  101 is recorded
-- It ends with 101 CHECKS PASSED, or stops with FAILED.
-- =============================================================================
create or replace function pg_temp.p100_try(p_sql text) returns text language plpgsql as $f$
declare n int;
begin
  execute p_sql;
  get diagnostics n = row_count;
  return case when n = 0 then 'none' else 'ok' end;
exception when others then
  return sqlstate;
end $f$;

do $t$
declare
  f text[] := '{}';
  e record;
  got text;
  way text;
begin
  select x.id, x.coach_id, c.user_id into e from public.engagements x join public.coaches c on c.id = x.coach_id and c.active limit 1;
  if e.id is not null then
    -- a
    foreach way in array array['up_front', 'monthly', 'per_session', 'organisation'] loop
      got := pg_temp.p100_try(format('update public.engagements set invoicing = %L where id = %L', way, e.id));
      if got <> 'ok' then f := f || format('a %s should be kept, got %s', way, got); end if;
    end loop;
    got := pg_temp.p100_try(format('update public.engagements set invoicing = null where id = %L', e.id));
    if got <> 'ok' then f := f || format('a nothing should be kept, got %s', got); end if;
    got := pg_temp.p100_try(format('update public.engagements set invoicing = %L where id = %L', 'yearly', e.id));
    if got <> '23514' then f := f || format('a "yearly" should be refused (23514), got %s', got); end if;
    -- b  as the coach, with the 6-digit code (054)
    perform set_config('request.jwt.claims', json_build_object('sub', e.user_id, 'role', 'authenticated', 'aal', 'aal2')::text, true);
    perform set_config('role', 'authenticated', true);
    got := pg_temp.p100_try(format('update public.engagements set invoicing = %L where id = %L', 'per_session', e.id));
    perform set_config('role', 'none', true);
    perform set_config('request.jwt.claims', '', true);
    if got <> 'ok' then f := f || format('b the coach sets their own engagement''s invoicing, got %s', got); end if;
    if (select invoicing from public.engagements where id = e.id) is distinct from 'per_session' then f := f || 'b per_session is kept'::text; end if;
  else
    raise notice '101: no coach with an engagement here, so a and b were skipped';
  end if;
  -- c
  if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'invoices' and column_name = 'engagement_id') then
    f := f || 'c invoices.engagement_id is there'::text;
  end if;
  if (select confdeltype from pg_constraint where conrelid = 'public.invoices'::regclass and contype = 'f'
        and conkey = array[(select attnum from pg_attribute where attrelid = 'public.invoices'::regclass and attname = 'engagement_id')]) is distinct from 'n' then
    f := f || 'c invoices.engagement_id is set null when its engagement goes'::text;
  end if;
  -- d
  if (select count(*) from public.migration_log where number = 101) <> 1 then f := f || 'd 101 is recorded'::text; end if;
  if cardinality(f) > 0 then
    raise exception E'101 FAILED (%):\n%', cardinality(f), array_to_string(f, E'\n');
  end if;
  raise notice '101 CHECKS PASSED';
end
$t$;

-- =============================================================================
-- 105_invoiced_from_test.sql
-- Checks supabase/migrations/105_invoiced_from.sql. RUN ORDER: after 105 (twice is fine). Dry run only, on a local
-- stand-in or the test project, inside a transaction that is rolled back.
--
-- WHAT IT CHECKS
--   a  the two columns are there
--   b  switching invoicing on with no day sets today; a day given is kept; an engagement with no invoicing gets none
--   c  the one-time offer's answer is kept (a list, or none), and more than 500 is refused
--   d  a coach sets their own engagement's day and answer under their own rules (when the database has a coach with
--      an engagement: the seeded practice does)
--   e  105 is recorded
-- It ends with 105 CHECKS PASSED, or stops with FAILED.
-- =============================================================================
begin;

create or replace function pg_temp.p105_try(p_sql text) returns text language plpgsql as $f$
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
begin
  -- a
  if (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'engagements' and column_name in ('invoiced_from', 'earlier_invoiced')) <> 2 then
    f := f || 'a both columns are there'::text;
  end if;
  select x.id, x.coach_id, c.user_id into e from public.engagements x join public.coaches c on c.id = x.coach_id and c.active limit 1;
  if e.id is not null then
    -- b
    update public.engagements set invoicing = null, invoiced_from = null where id = e.id;
    if (select invoiced_from from public.engagements where id = e.id) is not null then f := f || 'b no invoicing, no day'::text; end if;
    update public.engagements set invoicing = 'per_session', price_minor = coalesce(price_minor, 18000), currency = coalesce(currency, 'GBP') where id = e.id;
    if (select invoiced_from from public.engagements where id = e.id) is distinct from current_date then f := f || 'b switched on with no day: today'::text; end if;
    update public.engagements set invoiced_from = date '2026-11-01' where id = e.id;
    if (select invoiced_from from public.engagements where id = e.id) is distinct from date '2026-11-01' then f := f || 'b a day given is kept'::text; end if;
    -- c
    got := pg_temp.p105_try(format('update public.engagements set earlier_invoiced = %L::uuid[] where id = %L', '{}', e.id));
    if got <> 'ok' then f := f || format('c none is kept, got %s', got); end if;
    got := pg_temp.p105_try(format('update public.engagements set earlier_invoiced = array[gen_random_uuid(), gen_random_uuid()] where id = %L', e.id));
    if got <> 'ok' then f := f || format('c a list is kept, got %s', got); end if;
    got := pg_temp.p105_try(format('update public.engagements set earlier_invoiced = (select array_agg(gen_random_uuid()) from generate_series(1, 501)) where id = %L', e.id));
    if got <> '23514' then f := f || format('c 501 should be refused (23514), got %s', got); end if;
    -- d  as the coach, with the 6-digit code (054)
    perform set_config('request.jwt.claims', json_build_object('sub', e.user_id, 'role', 'authenticated', 'aal', 'aal2')::text, true);
    perform set_config('role', 'authenticated', true);
    got := pg_temp.p105_try(format('update public.engagements set invoiced_from = %L, earlier_invoiced = %L::uuid[] where id = %L', '2026-12-01', '{}', e.id));
    perform set_config('role', 'none', true);
    perform set_config('request.jwt.claims', '', true);
    if got <> 'ok' then f := f || format('d the coach sets their own engagement''s day, got %s', got); end if;
  else
    raise notice '105: no coach with an engagement here, so b to d were skipped';
  end if;
  -- e
  if not exists (select 1 from public.migration_log where number = 105) then f := f || 'e 105 is recorded'::text; end if;
  if cardinality(f) > 0 then raise exception '105 FAILED: %', array_to_string(f, '; '); end if;
  raise notice '105 CHECKS PASSED';
end
$t$;

rollback;

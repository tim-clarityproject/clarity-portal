-- =============================================================================
-- 104_setup_carry_test.sql
-- Checks supabase/migrations/104_setup_carry.sql. RUN ORDER: after 104 (twice is fine). Dry run only, on a local
-- stand-in, inside a transaction that is rolled back.
--
-- WHAT IT CHECKS
--   a  an agreement keeps the engagement it was made from, and lets go when the engagement is deleted
--   b  a client keeps one copied address; something that isn't an address is refused
--   c  104 is recorded
-- It ends with 104 CHECKS PASSED, or stops with FAILED.
-- =============================================================================
create or replace function pg_temp.p104_try(p_sql text) returns text language plpgsql as $f$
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
  a record;
  e record;
  p record;
  got text;
begin
  if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'agreements' and column_name = 'engagement_id') then
    f := f || 'a agreements.engagement_id is missing'::text;
  end if;
  select x.id, x.profile_id into a from public.agreements x where x.profile_id is not null limit 1;
  select x.id into e from public.engagements x where x.profile_id = a.profile_id limit 1;
  if a.id is not null and e.id is not null then
    got := pg_temp.p104_try(format('update public.agreements set engagement_id = %L where id = %L', e.id, a.id));
    if got <> 'ok' then f := f || format('a the link should be kept, got %s', got); end if;
    delete from public.engagements where id = e.id;
    if (select engagement_id from public.agreements where id = a.id) is not null then f := f || 'a the link should let go'::text; end if;
  end if;
  select x.id into p from public.client_profiles x limit 1;
  if p.id is not null then
    got := pg_temp.p104_try(format('update public.client_profiles set cc_email = %L where id = %L', 'assistant.one@example.com', p.id));
    if got <> 'ok' then f := f || format('b an address should be kept, got %s', got); end if;
    got := pg_temp.p104_try(format('update public.client_profiles set cc_email = %L where id = %L', 'not an address', p.id));
    if got <> '23514' then f := f || format('b a non-address should be refused, got %s', got); end if;
  end if;
  if not exists (select 1 from public.migration_log where number = 104) then f := f || 'c 104 is not recorded'::text; end if;
  if array_length(f, 1) > 0 then raise exception 'FAILED: %', array_to_string(f, '; '); end if;
  raise notice '104 CHECKS PASSED';
end
$t$;

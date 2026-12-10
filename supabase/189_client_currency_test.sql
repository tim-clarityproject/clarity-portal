-- =============================================================================
-- 189_client_currency_test.sql
-- Checks supabase/migrations/189_client_currency.sql. RUN ORDER: after 189 (twice is fine). Dry run only, on a local
-- stand-in or the test project. Everything it touches is undone at the end. Uses two clients already there.
--
-- WHAT IT CHECKS (NEXT.md 10 Dec 02:22, answer 3)
--   a  client_profiles.currency is there, empty by default
--   b  a currency that isn't one of the 15 is refused
--   c  the server (this session) sets it; a coach's own save never sets or changes it
--   d  189 is recorded
-- It ends with 189 CHECKS PASSED, or stops with FAILED.
-- =============================================================================
create or replace function pg_temp.c189_eq(p_name text, p_got text, p_want text) returns text[] language sql as $f$
  select case when p_got is distinct from p_want then array[format('%s: expected %s, got %s', p_name, p_want, coalesce(p_got, 'nothing'))] else '{}'::text[] end;
$f$;

do $t$
declare
  f text[] := '{}';
  v_coach uuid;
  v_a uuid;
  v_b uuid;
begin
  f := f || pg_temp.c189_eq('a the column', (select coalesce(column_default, 'none') || ',' || is_nullable from information_schema.columns
      where table_schema = 'public' and table_name = 'client_profiles' and column_name = 'currency'), 'none,YES');

  select cp.coach_id, cp.id into v_coach, v_a from public.client_profiles cp where cp.merged_into is null order by cp.id limit 1;
  select cp.id into v_b from public.client_profiles cp where cp.coach_id = v_coach and cp.merged_into is null and cp.id <> v_a order by cp.id limit 1;
  if v_a is null or v_b is null then
    raise exception '189 FAILED: the test needs one coach with two clients (seed a practice first).';
  end if;

  begin
    -- b shapes
    begin
      update public.client_profiles set currency = 'XYZ' where id = v_a;
      f := f || array['b a currency that isn''t one of the 15 was kept'];
    exception when check_violation then null;
    end;

    -- c the server (this session) sets it; a coach's own save never does
    update public.client_profiles set currency = null where id in (v_a, v_b);
    update public.client_profiles set currency = 'CAD' where id = v_a;
    alter table public.client_profiles disable row level security;
    perform set_config('role', 'authenticated', true);
    update public.client_profiles set currency = 'USD' where id = v_a;
    update public.client_profiles set currency = 'EUR' where id = v_b;
    perform set_config('role', 'none', true);
    alter table public.client_profiles enable row level security;
    f := f || pg_temp.c189_eq('c a coach''s save keeps the server''s currency and never sets one',
      (select string_agg(coalesce(currency, 'none'), ',' order by id) from public.client_profiles where id in (v_a, v_b)),
      (select string_agg(case when id = v_a then 'CAD' else 'none' end, ',' order by id) from public.client_profiles where id in (v_a, v_b)));

    -- d recorded
    if not exists (select 1 from public.migration_log where number = 189) then f := f || array['d 189 recorded']; end if;

    raise exception 'undo' using errcode = 'P0189';
  exception when sqlstate 'P0189' then null;
  end;

  if array_length(f, 1) > 0 then
    raise exception '189 FAILED: %', array_to_string(f, '; ');
  end if;
  raise notice '189 CHECKS PASSED (everything it touched was undone)';
end
$t$;

-- =============================================================================
-- 070_peak_next_chance_test.sql
-- Checks supabase/migrations/070_peak_next_chance.sql. RUN ORDER: 048 onwards,
-- then 070 (twice is fine), then this, then 070_peak_next_chance_breakit_test.sql.
-- Dry run only, on a local stand-in or the test project. Everything it makes
-- is undone at the end (and by the dry run's rollback).
--
-- WHAT IT CHECKS
--   - peak_reviews has next_chance (text) with its check;
--   - a review saved without it leaves it empty;
--   - the person saves words of 600 characters on their own review, the
--     app's upsert by moment and day keeps them, and they can be emptied;
--   - 070 is recorded.
--   It ends with the notice 070 CHECKS PASSED, or stops with FAILED.
-- =============================================================================
create or replace function pg_temp.t70_as(p uuid) returns void language plpgsql as $f$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  perform set_config('role', 'authenticated', true);
end $f$;
create or replace function pg_temp.t70_anon() returns void language plpgsql as $f$
begin
  perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
  perform set_config('role', 'anon', true);
end $f$;
create or replace function pg_temp.t70_admin() returns void language plpgsql as $f$
begin
  perform set_config('role', 'none', true);
  perform set_config('request.jwt.claims', '', true);
end $f$;
create or replace function pg_temp.t70_user(p_label text) returns uuid language plpgsql as $f$
declare u uuid := gen_random_uuid();
begin
  insert into auth.users (id, email, aud, role, email_confirmed_at)
  values (u, 'stage-e-070-' || p_label || '-' || u || '@example.invalid', 'authenticated', 'authenticated', now());
  return u;
end $f$;
create or replace function pg_temp.t70_n(p_sql text) returns text language plpgsql as $f$
declare v text;
begin
  execute p_sql into v;
  return coalesce(v, 'null');
exception when others then
  return 'error ' || sqlstate;
end $f$;
create or replace function pg_temp.t70_rows(p_sql text) returns text language plpgsql as $f$
declare n bigint;
begin
  execute p_sql;
  get diagnostics n = row_count;
  return n::text;
exception when others then
  return 'error ' || sqlstate;
end $f$;
-- Refused or no rows: either way nothing.
create or replace function pg_temp.t70_none(p text) returns text language sql as $f$
  select case when p in ('0', 'error 42501') then 'nothing' else p end;
$f$;
create or replace function pg_temp.t70_eq(p_name text, p_got text, p_want text) returns text[] language sql as $f$
  select case when p_got is distinct from p_want
              then array[format('%s: expected %s, got %s', p_name, p_want, coalesce(p_got, 'nothing'))]
              else '{}'::text[] end;
$f$;

do $t$
declare
  f text[] := '{}';
  u uuid; m uuid; r uuid;
begin
  f := f || pg_temp.t70_eq('a next_chance is text',
    (select data_type from information_schema.columns where table_schema = 'public' and table_name = 'peak_reviews' and column_name = 'next_chance'), 'text');
  f := f || pg_temp.t70_eq('b its check is there', (select count(*)::text from pg_constraint where conname = 'peak_reviews_next_chance'), '1');
  begin
    perform pg_temp.t70_admin();
    u := pg_temp.t70_user('sam');
    perform pg_temp.t70_as(u);
    insert into public.peak_moments (user_id, name, area, kind, starts_on, ends_on)
    values (u, 'Cup final', 'work', 'perform', current_date - 2, current_date - 2) returning id into m;
    insert into public.peak_reviews (user_id, moment_id, occurs_on, answer, kept)
    values (u, m, current_date - 2, 'well', 'An early night') returning id into r;
    f := f || pg_temp.t70_eq('c a review saved without it leaves it empty',
      pg_temp.t70_n(format('select coalesce(next_chance, ''-'') from public.peak_reviews where id = %L', r)), '-');
    update public.peak_reviews set next_chance = 'The board meeting on Thursday' where id = r;
    f := f || pg_temp.t70_eq('d the person saves their next chance',
      pg_temp.t70_n(format('select next_chance from public.peak_reviews where id = %L', r)), 'The board meeting on Thursday');
    update public.peak_reviews set next_chance = repeat('a', 600) where id = r;
    f := f || pg_temp.t70_eq('e 600 characters are kept',
      pg_temp.t70_n(format('select char_length(next_chance)::text from public.peak_reviews where id = %L', r)), '600');
    insert into public.peak_reviews (user_id, moment_id, occurs_on, answer, next_chance)
    values (u, m, current_date - 2, 'very_well', 'Saturday''s race')
    on conflict (moment_id, occurs_on) do update set answer = excluded.answer, next_chance = excluded.next_chance;
    f := f || pg_temp.t70_eq('f the app''s upsert by moment and day keeps it',
      pg_temp.t70_n(format('select answer || '':'' || next_chance from public.peak_reviews where id = %L', r)), 'very_well:Saturday''s race');
    update public.peak_reviews set next_chance = null where id = r;
    f := f || pg_temp.t70_eq('g it can be emptied again',
      pg_temp.t70_n(format('select coalesce(next_chance, ''-'') from public.peak_reviews where id = %L', r)), '-');
    perform pg_temp.t70_admin();
    raise exception 'undo' using errcode = 'P0070';
  exception when sqlstate 'P0070' then
    perform pg_temp.t70_admin();
  end;
  f := f || pg_temp.t70_eq('h 070 is recorded', (select count(*)::text from public.migration_log where number = 70), '1');
  f := f || pg_temp.t70_eq('z everything the checks made is undone',
    (select count(*)::text from auth.users where email like 'stage-e-070-%@example.invalid'), '0');
  if cardinality(f) > 0 then
    raise exception E'070 FAILED (%):\n%', cardinality(f), array_to_string(f, E'\n');
  end if;
  raise notice '070 CHECKS PASSED';
end
$t$;

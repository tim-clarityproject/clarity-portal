-- =============================================================================
-- 070_peak_next_chance_breakit_test.sql
-- Tries to break supabase/migrations/070_peak_next_chance.sql. RUN ORDER: 048
-- onwards, then 070, then 070_peak_next_chance_test.sql, then this. Safe to run
-- again: everything it makes is undone at the end.
--
-- WHAT IT TRIES
--   b1  wrong values: 601 characters, and 601 wide characters (emoji); each
--       refused, the review unchanged;
--   b2  another person: Ola reads nothing of Sam's review, her update changes
--       nothing, and her review with a next chance on Sam's moment is refused
--       (048's same-person trigger);
--   b3  someone signed out: no read, no write;
--   b4  a coach of nobody here: reads nothing of a personal moment's review,
--       and can never write a next chance.
--   It ends with the notice 070 BREAK-IT CHECKS PASSED, or stops with FAILED.
-- =============================================================================
create or replace function pg_temp.b70_as(p uuid) returns void language plpgsql as $f$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  perform set_config('role', 'authenticated', true);
end $f$;
create or replace function pg_temp.b70_anon() returns void language plpgsql as $f$
begin
  perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
  perform set_config('role', 'anon', true);
end $f$;
create or replace function pg_temp.b70_admin() returns void language plpgsql as $f$
begin
  perform set_config('role', 'none', true);
  perform set_config('request.jwt.claims', '', true);
end $f$;
create or replace function pg_temp.b70_user(p_label text) returns uuid language plpgsql as $f$
declare u uuid := gen_random_uuid();
begin
  insert into auth.users (id, email, aud, role, email_confirmed_at)
  values (u, 'stage-e-break70-' || p_label || '-' || u || '@example.invalid', 'authenticated', 'authenticated', now());
  return u;
end $f$;
create or replace function pg_temp.b70_n(p_sql text) returns text language plpgsql as $f$
declare v text;
begin
  execute p_sql into v;
  return coalesce(v, 'null');
exception when others then
  return 'error ' || sqlstate;
end $f$;
create or replace function pg_temp.b70_rows(p_sql text) returns text language plpgsql as $f$
declare n bigint;
begin
  execute p_sql;
  get diagnostics n = row_count;
  return n::text;
exception when others then
  return 'error ' || sqlstate;
end $f$;
-- Refused or no rows: either way nothing.
create or replace function pg_temp.b70_none(p text) returns text language sql as $f$
  select case when p in ('0', 'error 42501') then 'nothing' else p end;
$f$;
create or replace function pg_temp.b70_eq(p_name text, p_got text, p_want text) returns text[] language sql as $f$
  select case when p_got is distinct from p_want
              then array[format('%s: expected %s, got %s', p_name, p_want, coalesce(p_got, 'nothing'))]
              else '{}'::text[] end;
$f$;

do $b$
declare
  f text[] := '{}';
  sam uuid; ola uuid; cory uuid; m uuid; r uuid;
begin
  begin
    perform pg_temp.b70_admin();
    sam := pg_temp.b70_user('sam'); ola := pg_temp.b70_user('ola'); cory := pg_temp.b70_user('cory');
    insert into public.peak_moments (user_id, name, area, kind, starts_on, ends_on)
    values (sam, 'Wedding', 'personal', 'present', current_date - 3, current_date - 3) returning id into m;
    insert into public.peak_reviews (user_id, moment_id, occurs_on, answer, next_chance)
    values (sam, m, current_date - 3, 'yes', 'Sam''s own words') returning id into r;

    perform pg_temp.b70_as(sam);
    f := f || pg_temp.b70_eq('b1 601 characters are refused',
      left(pg_temp.b70_rows(format('update public.peak_reviews set next_chance = repeat(''x'', 601) where id = %L', r)), 5), 'error');
    f := f || pg_temp.b70_eq('b1 601 emoji are refused',
      left(pg_temp.b70_rows(format('update public.peak_reviews set next_chance = repeat(U&''\+01F600'', 601) where id = %L', r)), 5), 'error');
    f := f || pg_temp.b70_eq('b1 an insert with 601 characters is refused',
      left(pg_temp.b70_rows(format('insert into public.peak_reviews (user_id, moment_id, occurs_on, answer, next_chance) values (%L, %L, current_date - 10, ''yes'', repeat(''x'', 601))', sam, m)), 5), 'error');
    f := f || pg_temp.b70_eq('b1 the review is unchanged',
      pg_temp.b70_n(format('select next_chance from public.peak_reviews where id = %L', r)), 'Sam''s own words');

    perform pg_temp.b70_as(ola);
    f := f || pg_temp.b70_eq('b2 Ola reads nothing of Sam''s',
      pg_temp.b70_n(format('select count(*)::text from public.peak_reviews where id = %L', r)), '0');
    f := f || pg_temp.b70_eq('b2 Ola''s update of Sam''s next chance changes nothing',
      pg_temp.b70_rows(format('update public.peak_reviews set next_chance = ''Ola was here'' where id = %L', r)), '0');
    f := f || pg_temp.b70_eq('b2 Ola''s review of Sam''s moment is refused',
      pg_temp.b70_rows(format('insert into public.peak_reviews (user_id, moment_id, occurs_on, answer, next_chance) values (%L, %L, current_date - 4, ''yes'', ''x'')', ola, m)), 'error 42501');
    f := f || pg_temp.b70_eq('b2 nor can she write one as Sam',
      left(pg_temp.b70_rows(format('insert into public.peak_reviews (user_id, moment_id, occurs_on, answer, next_chance) values (%L, %L, current_date - 5, ''yes'', ''x'')', sam, m)), 5), 'error');

    perform pg_temp.b70_anon();
    f := f || pg_temp.b70_eq('b3 signed out reads nothing',
      pg_temp.b70_none(pg_temp.b70_n(format('select count(*)::text from public.peak_reviews where id = %L', r))), 'nothing');
    f := f || pg_temp.b70_eq('b3 signed out writes nothing',
      pg_temp.b70_none(pg_temp.b70_rows(format('update public.peak_reviews set next_chance = ''x'' where id = %L', r))), 'nothing');

    perform pg_temp.b70_as(cory);
    f := f || pg_temp.b70_eq('b4 someone else reads nothing of a personal moment''s review',
      pg_temp.b70_n(format('select count(*)::text from public.peak_reviews where id = %L', r)), '0');
    f := f || pg_temp.b70_eq('b4 and writes nothing',
      pg_temp.b70_rows(format('update public.peak_reviews set next_chance = ''x'' where id = %L', r)), '0');

    perform pg_temp.b70_admin();
    f := f || pg_temp.b70_eq('b5 after it all, Sam''s review is as she left it',
      (select next_chance from public.peak_reviews where id = r), 'Sam''s own words');
    raise exception 'undo' using errcode = 'P0070';
  exception when sqlstate 'P0070' then
    perform pg_temp.b70_admin();
  end;
  f := f || pg_temp.b70_eq('z everything the checks made is undone',
    (select count(*)::text from auth.users where email like 'stage-e-break70-%@example.invalid'), '0');
  if cardinality(f) > 0 then
    raise exception E'070 BREAK-IT FAILED (%):\n%', cardinality(f), array_to_string(f, E'\n');
  end if;
  raise notice '070 BREAK-IT CHECKS PASSED';
end
$b$;

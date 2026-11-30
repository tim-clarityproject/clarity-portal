-- =============================================================================
-- 069_debrief_scaling_breakit_test.sql
-- Tries to break supabase/migrations/069_debrief_scaling.sql. RUN ORDER: 028
-- onwards, then 069, then 069_debrief_scaling_test.sql, then this. Safe to run
-- again: everything it makes is undone at the end.
--
-- WHAT IT TRIES
--   b1  wrong values: 0, 11, -1, a half sent as the app sends it ("7.5"), words, 4001
--       characters of words; each refused, and the row unchanged;
--   b2  another person's row: Ola reads nothing of Sam's debrief, and her
--       update and upsert of Sam's rating change nothing;
--   b3  someone signed out: no read, no write;
--   b4  a coach who isn't sharing (Sam's debrief not shared): reads nothing,
--       and can never write the rating, shared or not;
--   b6  week_rating_at (Tim, 30 Nov): an older time can't empty or replace a
--       later answer; a time in the future is taken as now, so it can't hold
--       the answer for ever; moving the time alone, without the answer,
--       changes nothing; another person can't write it.
--   It ends with the notice 069 BREAK-IT CHECKS PASSED, or stops with FAILED.
-- =============================================================================
create or replace function pg_temp.b69_as(p uuid) returns void language plpgsql as $f$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  perform set_config('role', 'authenticated', true);
end $f$;
create or replace function pg_temp.b69_anon() returns void language plpgsql as $f$
begin
  perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
  perform set_config('role', 'anon', true);
end $f$;
create or replace function pg_temp.b69_admin() returns void language plpgsql as $f$
begin
  perform set_config('role', 'none', true);
  perform set_config('request.jwt.claims', '', true);
end $f$;
create or replace function pg_temp.b69_user(p_label text) returns uuid language plpgsql as $f$
declare u uuid := gen_random_uuid();
begin
  insert into auth.users (id, email, aud, role, email_confirmed_at)
  values (u, 'stage-e-break69-' || p_label || '-' || u || '@example.invalid', 'authenticated', 'authenticated', now());
  return u;
end $f$;
create or replace function pg_temp.b69_n(p_sql text) returns text language plpgsql as $f$
declare v text;
begin
  execute p_sql into v;
  return coalesce(v, 'null');
exception when others then
  return 'error ' || sqlstate;
end $f$;
create or replace function pg_temp.b69_rows(p_sql text) returns text language plpgsql as $f$
declare n bigint;
begin
  execute p_sql;
  get diagnostics n = row_count;
  return n::text;
exception when others then
  return 'error ' || sqlstate;
end $f$;
-- Refused or no rows: either way nothing.
create or replace function pg_temp.b69_none(p text) returns text language sql as $f$
  select case when p in ('0', 'error 42501') then 'nothing' else p end;
$f$;
create or replace function pg_temp.b69_eq(p_name text, p_got text, p_want text) returns text[] language sql as $f$
  select case when p_got is distinct from p_want
              then array[format('%s: expected %s, got %s', p_name, p_want, coalesce(p_got, 'nothing'))]
              else '{}'::text[] end;
$f$;

do $b$
declare
  f text[] := '{}';
  sam uuid; ola uuid; coach_u uuid;
  plan uuid; spr uuid; deb uuid;
  what text;
  was_at timestamptz;
begin
  begin
    perform pg_temp.b69_admin();
    sam := pg_temp.b69_user('sam'); ola := pg_temp.b69_user('ola'); coach_u := pg_temp.b69_user('coach');
    insert into public.performance_plans (user_id) values (sam) returning id into plan;
    insert into public.sprints (user_id, plan_id, number, start_on) values (sam, plan, 1, current_date - 14) returning id into spr;
    insert into public.weekly_debriefs (user_id, sprint_id, sprint_week, week_rating, not_lower)
    values (sam, spr, 1, 6, 'Sam''s own words') returning id into deb;
    -- A coach of Sam's, where 049 is there (the coach's read is 028's checked read, never these columns' own rule).
    if to_regclass('public.coaches') is not null then
      begin
        execute format('insert into public.coaches (user_id, role, display_first_name) values (%L, ''coach'', ''Cory'')', coach_u);
      exception when others then null;
      end;
    end if;

    -- b1 wrong values, as Sam on her own row
    perform pg_temp.b69_as(sam);
    foreach what in array array['0', '11', '-1', '''7.5''', '''seven''', '2147483648'] loop
      f := f || pg_temp.b69_eq('b1 week_rating ' || what || ' is refused',
        left(pg_temp.b69_rows(format('update public.weekly_debriefs set week_rating = %s where id = %L', what, deb)), 5), 'error');
    end loop;
    f := f || pg_temp.b69_eq('b1 4001 characters are refused',
      left(pg_temp.b69_rows(format('update public.weekly_debriefs set not_lower = repeat(''x'', 4001) where id = %L', deb)), 5), 'error');
    f := f || pg_temp.b69_eq('b1 an insert with 11 is refused',
      left(pg_temp.b69_rows(format('insert into public.weekly_debriefs (user_id, sprint_id, sprint_week, week_rating) values (%L, %L, 2, 11)', sam, spr)), 5), 'error');
    f := f || pg_temp.b69_eq('b1 the row is unchanged',
      pg_temp.b69_n(format('select week_rating || '':'' || not_lower from public.weekly_debriefs where id = %L', deb)), '6:Sam''s own words');

    -- b2 another person
    perform pg_temp.b69_as(ola);
    f := f || pg_temp.b69_eq('b2 Ola reads nothing of Sam''s',
      pg_temp.b69_n(format('select count(*)::text from public.weekly_debriefs where id = %L', deb)), '0');
    f := f || pg_temp.b69_eq('b2 Ola''s update of Sam''s rating changes nothing',
      pg_temp.b69_rows(format('update public.weekly_debriefs set week_rating = 1, not_lower = ''Ola was here'' where id = %L', deb)), '0');
    f := f || pg_temp.b69_eq('b2 Ola''s upsert onto Sam''s sprint is refused',
      left(pg_temp.b69_rows(format($q$insert into public.weekly_debriefs (user_id, sprint_id, sprint_week, week_rating) values (%L, %L, 1, 1)
        on conflict (sprint_id, sprint_week) do update set week_rating = 1$q$, ola, spr)), 5), 'error');
    f := f || pg_temp.b69_eq('b2 nor can she write it as Sam',
      left(pg_temp.b69_rows(format('insert into public.weekly_debriefs (user_id, sprint_id, sprint_week, week_rating) values (%L, %L, 3, 2)', sam, spr)), 5), 'error');

    -- b3 signed out
    perform pg_temp.b69_anon();
    f := f || pg_temp.b69_eq('b3 signed out reads nothing',
      pg_temp.b69_none(pg_temp.b69_n(format('select count(*)::text from public.weekly_debriefs where id = %L', deb))), 'nothing');
    f := f || pg_temp.b69_eq('b3 signed out writes nothing',
      pg_temp.b69_none(pg_temp.b69_rows(format('update public.weekly_debriefs set week_rating = 2 where id = %L', deb))), 'nothing');

    -- b4 a coach
    perform pg_temp.b69_as(coach_u);
    f := f || pg_temp.b69_eq('b4 a coach reads nothing of a debrief not shared',
      pg_temp.b69_n(format('select count(*)::text from public.weekly_debriefs where id = %L', deb)), '0');
    f := f || pg_temp.b69_eq('b4 a coach writes nothing',
      pg_temp.b69_rows(format('update public.weekly_debriefs set week_rating = 9 where id = %L', deb)), '0');

    -- b6 week_rating_at, as Sam on her own row.
    perform pg_temp.b69_as(sam);
    update public.weekly_debriefs set week_rating = 6, not_lower = 'Sam''s own words', week_rating_at = now() - interval '1 hour' where id = deb;
    update public.weekly_debriefs set week_rating = null, not_lower = null, week_rating_at = now() - interval '2 hours' where id = deb;
    f := f || pg_temp.b69_eq('b6 an older time can''t empty a later answer',
      pg_temp.b69_n(format('select week_rating || '':'' || not_lower from public.weekly_debriefs where id = %L', deb)), '6:Sam''s own words');
    update public.weekly_debriefs set week_rating = 2, week_rating_at = date_trunc('day', now() - interval '1 day') where id = deb;
    f := f || pg_temp.b69_eq('b6 nor can an older time replace it',
      pg_temp.b69_n(format('select week_rating::text from public.weekly_debriefs where id = %L', deb)), '6');
    select week_rating_at into was_at from public.weekly_debriefs where id = deb;
    update public.weekly_debriefs set week_rating_at = now() - interval '10 days' where id = deb;
    f := f || pg_temp.b69_eq('b6 moving the time alone changes nothing',
      pg_temp.b69_n(format('select (week_rating_at = %L::timestamptz)::text from public.weekly_debriefs where id = %L', was_at, deb)), 'true');
    update public.weekly_debriefs set week_rating = 10, week_rating_at = now() + interval '1 year' where id = deb;
    f := f || pg_temp.b69_eq('b6 a time in the future is taken as now',
      pg_temp.b69_n(format('select week_rating || '':'' || (week_rating_at = now()) from public.weekly_debriefs where id = %L', deb)), '10:true');
    update public.weekly_debriefs set week_rating = 6, week_rating_at = now() where id = deb;
    f := f || pg_temp.b69_eq('b6 so a later honest answer still wins after it',
      pg_temp.b69_n(format('select week_rating::text from public.weekly_debriefs where id = %L', deb)), '6');
    perform pg_temp.b69_as(ola);
    f := f || pg_temp.b69_eq('b6 Ola can''t write Sam''s time',
      pg_temp.b69_rows(format('update public.weekly_debriefs set week_rating_at = now() where id = %L', deb)), '0');

    perform pg_temp.b69_admin();
    f := f || pg_temp.b69_eq('b5 after it all, Sam''s row is as she left it',
      (select week_rating || ':' || not_lower from public.weekly_debriefs where id = deb), '6:Sam''s own words');
    raise exception 'undo' using errcode = 'P0069';
  exception when sqlstate 'P0069' then
    perform pg_temp.b69_admin();
  end;

  f := f || pg_temp.b69_eq('z everything the checks made is undone',
    (select count(*)::text from auth.users where email like 'stage-e-break69-%@example.invalid'), '0');
  if cardinality(f) > 0 then
    raise exception E'069 BREAK-IT FAILED (%):\n%', cardinality(f), array_to_string(f, E'\n');
  end if;
  raise notice '069 BREAK-IT CHECKS PASSED';
end
$b$;

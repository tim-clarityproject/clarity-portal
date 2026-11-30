-- =============================================================================
-- 069_debrief_scaling_test.sql
-- Checks supabase/migrations/069_debrief_scaling.sql. RUN ORDER: 028 onwards,
-- then 069 (twice is fine), then this, then 069_debrief_scaling_breakit_test.sql.
-- Dry run only, on a local stand-in or the test project. Everything it makes
-- is undone at the end (and by the dry run's rollback).
--
-- WHAT IT CHECKS
--   - weekly_debriefs has week_rating (integer) and not_lower (text), both
--     empty for a debrief made without them, and both checks are there;
--   - the person saves 1, 10 and words of 4000 characters on their own row,
--     and empties them again;
--   - an upsert as the app sends it (sprint and week) keeps them;
--   - 069 is recorded.
--   It ends with the notice 069 CHECKS PASSED, or stops with FAILED.
-- =============================================================================
create or replace function pg_temp.t69_as(p uuid) returns void language plpgsql as $f$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
end $f$;
create or replace function pg_temp.t69_admin() returns void language plpgsql as $f$
begin
  perform set_config('role', 'none', true);
  perform set_config('request.jwt.claims', '', true);
end $f$;
create or replace function pg_temp.t69_n(p_sql text) returns text language plpgsql as $f$
declare v text;
begin
  execute p_sql into v;
  return coalesce(v, 'null');
exception when others then
  return 'error ' || sqlstate;
end $f$;
create or replace function pg_temp.t69_eq(p_name text, p_got text, p_want text) returns text[] language sql as $f$
  select case when p_got is distinct from p_want
              then array[format('%s: expected %s, got %s', p_name, p_want, coalesce(p_got, 'nothing'))]
              else '{}'::text[] end;
$f$;

do $t$
declare
  f text[] := '{}';
  u uuid := gen_random_uuid();
  plan uuid; spr uuid; deb uuid;
begin
  f := f || pg_temp.t69_eq('a week_rating is an integer',
    (select data_type from information_schema.columns where table_schema = 'public' and table_name = 'weekly_debriefs' and column_name = 'week_rating'), 'integer');
  f := f || pg_temp.t69_eq('b not_lower is text',
    (select data_type from information_schema.columns where table_schema = 'public' and table_name = 'weekly_debriefs' and column_name = 'not_lower'), 'text');
  f := f || pg_temp.t69_eq('c both checks are there',
    (select count(*)::text from pg_constraint where conname in ('weekly_debriefs_week_rating_ok', 'weekly_debriefs_not_lower_ok')), '2');

  begin
    perform pg_temp.t69_admin();
    insert into auth.users (id, email, aud, role, email_confirmed_at)
    values (u, 'stage-e-069-' || u || '@example.invalid', 'authenticated', 'authenticated', now());
    insert into public.performance_plans (user_id) values (u) returning id into plan;
    insert into public.sprints (user_id, plan_id, number, start_on) values (u, plan, 1, current_date - 14) returning id into spr;

    perform pg_temp.t69_as(u);
    insert into public.weekly_debriefs (user_id, sprint_id, sprint_week) values (u, spr, 1) returning id into deb;
    f := f || pg_temp.t69_eq('d a debrief made without them leaves both empty',
      pg_temp.t69_n(format('select coalesce(week_rating::text, ''-'') || coalesce(not_lower, ''-'') from public.weekly_debriefs where id = %L', deb)), '--');
    update public.weekly_debriefs set week_rating = 7, not_lower = 'I planned the week on Sunday.' where id = deb;
    f := f || pg_temp.t69_eq('e the person saves a rating and their words',
      pg_temp.t69_n(format('select week_rating || '':'' || not_lower from public.weekly_debriefs where id = %L', deb)), '7:I planned the week on Sunday.');
    update public.weekly_debriefs set week_rating = 1 where id = deb;
    update public.weekly_debriefs set week_rating = 10, not_lower = repeat('a', 4000) where id = deb;
    f := f || pg_temp.t69_eq('f 1, 10 and 4000 characters are kept',
      pg_temp.t69_n(format('select week_rating || '':'' || char_length(not_lower) from public.weekly_debriefs where id = %L', deb)), '10:4000');
    insert into public.weekly_debriefs (user_id, sprint_id, sprint_week, week_rating, not_lower)
    values (u, spr, 1, 6, 'Two good days.')
    on conflict (sprint_id, sprint_week) do update set week_rating = excluded.week_rating, not_lower = excluded.not_lower;
    f := f || pg_temp.t69_eq('g the app''s upsert by sprint and week keeps them',
      pg_temp.t69_n(format('select week_rating || '':'' || not_lower from public.weekly_debriefs where id = %L', deb)), '6:Two good days.');
    update public.weekly_debriefs set week_rating = null, not_lower = null where id = deb;
    f := f || pg_temp.t69_eq('h both can be emptied again',
      pg_temp.t69_n(format('select coalesce(week_rating::text, ''-'') || coalesce(not_lower, ''-'') from public.weekly_debriefs where id = %L', deb)), '--');

    perform pg_temp.t69_admin();
    raise exception 'undo' using errcode = 'P0069';
  exception when sqlstate 'P0069' then
    perform pg_temp.t69_admin();
  end;

  f := f || pg_temp.t69_eq('i 069 is recorded', (select count(*)::text from public.migration_log where number = 69), '1');
  f := f || pg_temp.t69_eq('z everything the checks made is undone',
    (select count(*)::text from auth.users where email like 'stage-e-069-%@example.invalid'), '0');
  if cardinality(f) > 0 then
    raise exception E'069 FAILED (%):\n%', cardinality(f), array_to_string(f, E'\n');
  end if;
  raise notice '069 CHECKS PASSED';
end
$t$;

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
--   - week_rating_at (Tim, 30 Nov): kept as sent; the later answer wins
--     whichever device sends first, by update and by the app's upsert; a
--     change with no time is stamped now; other answers leave it alone;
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
  f := f || pg_temp.t69_eq('c2 week_rating_at is a timestamp with time zone',
    (select data_type from information_schema.columns where table_schema = 'public' and table_name = 'weekly_debriefs' and column_name = 'week_rating_at'), 'timestamp with time zone');
  f := f || pg_temp.t69_eq('c3 the later-answer trigger is there',
    (select count(*)::text from pg_trigger where tgname = 'weekly_debriefs_rating_newest' and not tgisinternal), '1');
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


    -- week_rating_at: the later answer wins (Tim, 30 Nov). now() is this transaction's one time, so times are set round
    -- it. On a row of its own (week 6): emptying the answers above was itself an answer, stamped now.
    perform pg_temp.t69_admin();
    perform pg_temp.t69_as(u);
    insert into public.weekly_debriefs (user_id, sprint_id, sprint_week) values (u, spr, 6) returning id into deb;
    update public.weekly_debriefs set week_rating = 5, not_lower = 'Device A', week_rating_at = now() - interval '2 hours' where id = deb;
    f := f || pg_temp.t69_eq('j an answer keeps the time it was given',
      pg_temp.t69_n(format('select week_rating || '':'' || (week_rating_at = now() - interval ''2 hours'') from public.weekly_debriefs where id = %L', deb)), '5:true');
    update public.weekly_debriefs set week_rating = 8, not_lower = 'Device B', week_rating_at = now() - interval '1 hour' where id = deb;
    f := f || pg_temp.t69_eq('k a later answer wins',
      pg_temp.t69_n(format('select week_rating || '':'' || not_lower from public.weekly_debriefs where id = %L', deb)), '8:Device B');
    update public.weekly_debriefs set week_rating = 3, not_lower = 'Device A, late', week_rating_at = now() - interval '3 hours' where id = deb;
    f := f || pg_temp.t69_eq('l an older answer sent after it changes nothing',
      pg_temp.t69_n(format('select week_rating || '':'' || not_lower || '':'' || (week_rating_at = now() - interval ''1 hour'') from public.weekly_debriefs where id = %L', deb)), '8:Device B:true');
    insert into public.weekly_debriefs (user_id, sprint_id, sprint_week, week_rating, not_lower, week_rating_at)
    values (u, spr, 6, 2, 'Upsert, older', now() - interval '5 hours')
    on conflict (sprint_id, sprint_week) do update set week_rating = excluded.week_rating, not_lower = excluded.not_lower, week_rating_at = excluded.week_rating_at;
    f := f || pg_temp.t69_eq('m the app''s upsert with an older answer changes nothing',
      pg_temp.t69_n(format('select week_rating || '':'' || not_lower from public.weekly_debriefs where id = %L', deb)), '8:Device B');
    insert into public.weekly_debriefs (user_id, sprint_id, sprint_week, week_rating, not_lower, week_rating_at)
    values (u, spr, 6, 9, 'Upsert, newer', now() - interval '30 minutes')
    on conflict (sprint_id, sprint_week) do update set week_rating = excluded.week_rating, not_lower = excluded.not_lower, week_rating_at = excluded.week_rating_at;
    f := f || pg_temp.t69_eq('n the app''s upsert with a later answer wins',
      pg_temp.t69_n(format('select week_rating || '':'' || not_lower from public.weekly_debriefs where id = %L', deb)), '9:Upsert, newer');
    update public.weekly_debriefs set went_well = 'Other answers' where id = deb;
    f := f || pg_temp.t69_eq('o saving the other answers leaves the time alone',
      pg_temp.t69_n(format('select (week_rating_at = now() - interval ''30 minutes'')::text from public.weekly_debriefs where id = %L', deb)), 'true');
    update public.weekly_debriefs set week_rating = 4 where id = deb;
    f := f || pg_temp.t69_eq('p a change with no time of its own is stamped now',
      pg_temp.t69_n(format('select week_rating || '':'' || (week_rating_at = now()) from public.weekly_debriefs where id = %L', deb)), '4:true');

    -- Tim's case: two devices both answered before 069. Whichever opens first, the later answer is the one kept.
    insert into public.weekly_debriefs (user_id, sprint_id, sprint_week) values (u, spr, 2);
    update public.weekly_debriefs set week_rating = 9, not_lower = 'Later device', week_rating_at = now() - interval '1 day' where sprint_id = spr and sprint_week = 2;
    update public.weekly_debriefs set week_rating = 6, not_lower = 'Earlier device', week_rating_at = now() - interval '2 days' where sprint_id = spr and sprint_week = 2;
    f := f || pg_temp.t69_eq('q the later device opening first keeps its answer',
      pg_temp.t69_n('select week_rating || '':'' || not_lower from public.weekly_debriefs where sprint_week = 2 and sprint_id = ' || quote_literal(spr)), '9:Later device');
    insert into public.weekly_debriefs (user_id, sprint_id, sprint_week) values (u, spr, 3);
    update public.weekly_debriefs set week_rating = 6, not_lower = 'Earlier device', week_rating_at = now() - interval '2 days' where sprint_id = spr and sprint_week = 3;
    update public.weekly_debriefs set week_rating = 9, not_lower = 'Later device', week_rating_at = now() - interval '1 day' where sprint_id = spr and sprint_week = 3;
    f := f || pg_temp.t69_eq('r the earlier device opening first is replaced by the later one',
      pg_temp.t69_n('select week_rating || '':'' || not_lower from public.weekly_debriefs where sprint_week = 3 and sprint_id = ' || quote_literal(spr)), '9:Later device');
    insert into public.weekly_debriefs (user_id, sprint_id, sprint_week, week_rating) values (u, spr, 4, 7);
    f := f || pg_temp.t69_eq('s a new row with an answer and no time is stamped now',
      pg_temp.t69_n('select (week_rating_at = now())::text from public.weekly_debriefs where sprint_week = 4 and sprint_id = ' || quote_literal(spr)), 'true');
    insert into public.weekly_debriefs (user_id, sprint_id, sprint_week, week_rating_at) values (u, spr, 5, now() - interval '1 hour');
    f := f || pg_temp.t69_eq('t a row with no answer has no time',
      pg_temp.t69_n('select coalesce(week_rating_at::text, ''-'') from public.weekly_debriefs where sprint_week = 5 and sprint_id = ' || quote_literal(spr)), '-');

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

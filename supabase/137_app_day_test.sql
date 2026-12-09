-- =============================================================================
-- 137_app_day_test.sql
-- Checks supabase/migrations/137_app_day.sql. RUN ORDER: after 137 (twice is fine). Dry run only, on a local stand-in
-- or the test project. Everything it makes is undone at the end.
--
-- WHAT IT CHECKS
--   a  app_day: 23:30, 00:30 and 03:59 London belong to the evening's day, 04:01 to the new day; the clock changes
--      (28 Mar 2027 forward; 31 Oct 2027 and 25 Oct 2026 back, both 01:30s); an unknown zone falls back to London;
--      another zone reads its own clock (the hook for clients abroad)
--   b  person_today is the app's day for everyone, whatever zone the person saved
--   c  the clean-up: a review first saved at 00:30 moves to the day before with its priorities and Strategies; one at
--      23:30 or 04:01 stays; one whose day before has a review is a clash and both are left alone; two nights in a row
--      both move; a second run moves nothing more; another zone's review standing on its own date is left alone
--   d  the clean-up is the database owner's alone; app_day is anyone's
--   e  a to-do's created_on defaults to the app's day; a move is recorded on the app's day
--   f  137 is recorded
-- It ends with 137 CHECKS PASSED, or stops with FAILED.
-- =============================================================================

create or replace function pg_temp.t_user(p_label text) returns uuid language plpgsql as $f$
declare u uuid := gen_random_uuid();
begin
  insert into auth.users (id, email, aud, role)
  values (u, 't137-' || p_label || '-' || u || '@example.invalid', 'authenticated', 'authenticated');
  return u;
end $f$;
create or replace function pg_temp.t_eq(p_name text, p_got text, p_want text) returns text[] language plpgsql as $f$
begin
  if p_got is distinct from p_want then
    return array[format('%s: got %s, wanted %s', p_name, coalesce(p_got, 'null'), coalesce(p_want, 'null'))];
  end if;
  return '{}'::text[];
end $f$;
create or replace function pg_temp.t_can(p_role text, p_sql text) returns text language plpgsql as $f$
begin
  perform set_config('role', p_role, true);
  execute p_sql;
  perform set_config('role', 'none', true);
  return 'ran';
exception when others then
  perform set_config('role', 'none', true);
  return 'error ' || sqlstate;
end $f$;
create or replace function pg_temp.t_review(p_user uuid, p_day date, p_at timestamptz, p_tomorrow text[] default '{}') returns uuid language plpgsql as $f$
declare r uuid;
begin
  insert into public.day_reviews (user_id, local_date, tomorrow, status, created_at, finished_at)
  values (p_user, p_day, p_tomorrow, 'finished', p_at, p_at) returning id into r;
  return r;
end $f$;

do $t$
declare
  f text[] := '{}';
  a uuid; b uuid; c uuid; d uuid; e uuid; g uuid; h uuid;
  ra uuid; rb uuid; rb0 uuid; rc uuid; rd uuid; re1 uuid; re2 uuid; rg uuid;
  plan uuid; strat uuid; got record;
begin
  begin
    -- a ---------------------------------------------------------------- the app's day
    f := f || pg_temp.t_eq('a1 23:30 London is the evening''s day', public.app_day('2026-12-07 23:30+00')::text, '2026-12-07');
    f := f || pg_temp.t_eq('a2 00:30 London is the evening''s day', public.app_day('2026-12-08 00:30+00')::text, '2026-12-07');
    f := f || pg_temp.t_eq('a3 03:59 London is the evening''s day', public.app_day('2026-12-08 03:59+00')::text, '2026-12-07');
    f := f || pg_temp.t_eq('a4 04:01 London is the new day', public.app_day('2026-12-08 04:01+00')::text, '2026-12-08');
    f := f || pg_temp.t_eq('a5 forward: 01:30 UTC (02:30 BST) is Sat', public.app_day('2027-03-28 01:30+00')::text, '2027-03-27');
    f := f || pg_temp.t_eq('a6 forward: 03:30 BST (02:30 UTC) is Sat', public.app_day('2027-03-28 02:30+00')::text, '2027-03-27');
    f := f || pg_temp.t_eq('a7 forward: 04:00 BST (03:00 UTC) is Sun', public.app_day('2027-03-28 03:00+00')::text, '2027-03-28');
    f := f || pg_temp.t_eq('a8 back 2027: the first 01:30 (00:30 UTC) is Sat', public.app_day('2027-10-31 00:30+00')::text, '2027-10-30');
    f := f || pg_temp.t_eq('a9 back 2027: the second 01:30 (01:30 UTC) is Sat', public.app_day('2027-10-31 01:30+00')::text, '2027-10-30');
    f := f || pg_temp.t_eq('a10 back 2027: 03:59 GMT is Sat', public.app_day('2027-10-31 03:59+00')::text, '2027-10-30');
    f := f || pg_temp.t_eq('a11 back 2027: 04:00 GMT is Sun', public.app_day('2027-10-31 04:00+00')::text, '2027-10-31');
    f := f || pg_temp.t_eq('a12 back 2026: the first 01:30 (00:30 UTC) is Sat', public.app_day('2026-10-25 00:30+00')::text, '2026-10-24');
    f := f || pg_temp.t_eq('a13 back 2026: the second 01:30 (01:30 UTC) is Sat', public.app_day('2026-10-25 01:30+00')::text, '2026-10-24');
    f := f || pg_temp.t_eq('a14 back 2026: 03:59 GMT is Sat', public.app_day('2026-10-25 03:59+00')::text, '2026-10-24');
    f := f || pg_temp.t_eq('a15 back 2026: 04:00 GMT is Sun', public.app_day('2026-10-25 04:00+00')::text, '2026-10-25');
    f := f || pg_temp.t_eq('a16 an unknown zone falls back to London', public.app_day('2026-12-08 00:30+00', 'Nowhere/Atall')::text, '2026-12-07');
    f := f || pg_temp.t_eq('a17 another zone reads its own clock', public.app_day('2026-12-08 05:30+00', 'America/Chicago')::text, '2026-12-07');
    f := f || pg_temp.t_eq('a18 the cut-off is 4', public.app_day_rollover_hour()::text, '4');
    f := f || pg_temp.t_eq('a19 nothing in, nothing out', public.app_day(null)::text, null);

    -- b ---------------------------------------------------------------- the database's own today
    a := pg_temp.t_user('a');
    insert into public.person_settings (user_id, time_zone) values (a, 'America/Chicago')
      on conflict (user_id) do update set time_zone = excluded.time_zone;
    -- After 163 the database's own today is the person's own day (their saved zone); before it, London's for everyone.
    f := f || pg_temp.t_eq('b1 person_today is the app''s day (the saved zone''s after 163)', public.person_today(a)::text,
      case when exists (select 1 from public.migration_log where number = 163) then public.app_day(now(), 'America/Chicago') else public.app_day(now()) end::text);

    -- c ---------------------------------------------------------------- the clean-up
    -- a: 00:30 on Tue 8 Dec (Tim's night), with priorities and a Strategy
    ra := pg_temp.t_review(a, '2026-12-08', '2026-12-08 00:30+00', array['Call Evan before 09:00', 'Book the dentist']);
    -- b: a clash: Mon 7 Dec already reviewed, then a second one at 01:00 on the 8th
    b := pg_temp.t_user('b');
    rb0 := pg_temp.t_review(b, '2026-12-07', '2026-12-07 21:00+00');
    rb := pg_temp.t_review(b, '2026-12-08', '2026-12-08 01:00+00');
    -- c: 23:30 and d: 04:01 stay
    c := pg_temp.t_user('c');
    rc := pg_temp.t_review(c, '2026-12-07', '2026-12-07 23:30+00');
    d := pg_temp.t_user('d');
    rd := pg_temp.t_review(d, '2026-12-08', '2026-12-08 04:01+00');
    -- e: two nights in a row, both at 00:30
    e := pg_temp.t_user('e');
    re1 := pg_temp.t_review(e, '2026-12-08', '2026-12-08 00:30+00');
    re2 := pg_temp.t_review(e, '2026-12-09', '2026-12-09 00:30+00');
    -- g: a client in Chicago at 20:00 their time (02:00 London), saved on their own date: left alone
    g := pg_temp.t_user('g');
    rg := pg_temp.t_review(g, '2026-12-07', '2026-12-08 02:00+00');

    -- a Strategy on a's review, to see it go with it
    begin
      insert into public.performance_plans (id, user_id, mission) values (gen_random_uuid(), a, 'A test Mission') returning id into plan;
      insert into public.plan_strategies (id, plan_id, user_id, name) values (gen_random_uuid(), plan, a, 'A test Strategy') returning id into strat;
      insert into public.day_review_strategies (day_review_id, strategy_id, user_id, level) values (ra, strat, a, 2);
    exception when others then
      strat := null;  -- the plan tables' own rules may ask for more; the review's own columns are the check then
    end;

    select * into got from public.app_day_fix_reviews();
    f := f || pg_temp.t_eq('c1 three moved (a, and e twice) on the first run', got.moved::text, '3');
    f := f || pg_temp.t_eq('c2 one clash', got.clashes::text, '1');
    f := f || pg_temp.t_eq('c3 00:30 moved to Mon 7 Dec', (select local_date::text from public.day_reviews where id = ra), '2026-12-07');
    f := f || pg_temp.t_eq('c4 its priorities went with it', (select array_to_string(tomorrow, '|') from public.day_reviews where id = ra), 'Call Evan before 09:00|Book the dentist');
    if strat is not null then
      f := f || pg_temp.t_eq('c5 its Strategy went with it', (select count(*)::text from public.day_review_strategies s join public.day_reviews r on r.id = s.day_review_id where r.id = ra and r.local_date = '2026-12-07'), '1');
    end if;
    f := f || pg_temp.t_eq('c6 the clash is left alone', (select local_date::text from public.day_reviews where id = rb), '2026-12-08');
    f := f || pg_temp.t_eq('c7 the clash''s earlier review is left alone', (select local_date::text from public.day_reviews where id = rb0), '2026-12-07');
    f := f || pg_temp.t_eq('c8 23:30 stays', (select local_date::text from public.day_reviews where id = rc), '2026-12-07');
    f := f || pg_temp.t_eq('c9 04:01 stays', (select local_date::text from public.day_reviews where id = rd), '2026-12-08');
    f := f || pg_temp.t_eq('c10 two nights in a row: the first', (select local_date::text from public.day_reviews where id = re1), '2026-12-07');
    f := f || pg_temp.t_eq('c11 two nights in a row: the second', (select local_date::text from public.day_reviews where id = re2), '2026-12-08');
    f := f || pg_temp.t_eq('c12 another zone''s review on its own date stays', (select local_date::text from public.day_reviews where id = rg), '2026-12-07');
    -- a Daily plan for Tue 8 Dec reads the newest finished review before it: a's priorities are there now
    f := f || pg_temp.t_eq('c13 Tuesday''s plan finds Monday''s review', (select id::text from public.day_reviews where user_id = a and status = 'finished' and local_date < '2026-12-08' and local_date >= '2026-12-05' order by local_date desc limit 1), ra::text);
    f := f || pg_temp.t_eq('c14 and Tuesday has no review of its own (no "Your day''s done")', (select count(*)::text from public.day_reviews where user_id = a and local_date = '2026-12-08'), '0');
    select * into got from public.app_day_fix_reviews();
    f := f || pg_temp.t_eq('c15 a second run moves nothing', got.moved::text, '0');
    f := f || pg_temp.t_eq('c16 a second run finds the one clash again', got.clashes::text, '1');
    f := f || pg_temp.t_eq('c17 nothing doubled', (select count(*)::text from public.day_reviews where user_id in (a, b, c, d, e, g)), '8');

    -- d ---------------------------------------------------------------- who may run what
    f := f || pg_temp.t_eq('d1 signed in can''t run the clean-up', pg_temp.t_can('authenticated', 'select public.app_day_fix_reviews()'), 'error 42501');
    f := f || pg_temp.t_eq('d2 signed out can''t run the clean-up', pg_temp.t_can('anon', 'select public.app_day_fix_reviews()'), 'error 42501');
    f := f || pg_temp.t_eq('d3 anyone can ask the app''s day', pg_temp.t_can('authenticated', 'select public.app_day(now())'), 'ran');

    -- e ---------------------------------------------------------------- a to-do's days
    f := f || pg_temp.t_eq('e1 created_on defaults to the app''s day', ((select pg_get_expr(adbin, adrelid) from pg_attrdef where adrelid = 'public.todos'::regclass and adnum = (select attnum from pg_attribute where attrelid = 'public.todos'::regclass and attname = 'created_on')) like '%app_day%')::text, 'true');
    f := f || pg_temp.t_eq('e2 todos_record_move reads the app''s day', ((select prosrc from pg_proc where oid = 'public.todos_record_move()'::regprocedure) like '%app_day(now()%')::text, 'true');  -- 163 adds the person's zone

    -- f ---------------------------------------------------------------- recorded
    f := f || pg_temp.t_eq('f1 137 recorded', (select count(*)::text from public.migration_log where number = 137), '1');

    raise exception using errcode = 'TT001', message = 'undo the test';
  exception when sqlstate 'TT001' then null;
  end;
  if cardinality(f) > 0 then
    raise exception 'FAILED (% of the checks): %', cardinality(f), array_to_string(f, ' | ');
  end if;
  raise notice '137 CHECKS PASSED';
end
$t$;

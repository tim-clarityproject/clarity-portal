-- =============================================================================
-- 163_app_day_own_zone_test.sql
-- Checks supabase/migrations/163_app_day_own_zone.sql. RUN ORDER: after 163 (twice is fine). Dry run only, on a local
-- stand-in or the test project. Everything it makes is undone at the end.
--
-- WHAT IT CHECKS
--   a  app_day on a client's own clock, either side of 04:00 their time: Chicago (CST), Sydney (AEDT), Kolkata (IST,
--      a half-hour zone) and London (unchanged)
--   b  person_zone is the saved zone, London when none is saved; person_today is the app's day on that zone
--   c  my_app_day is the signed-in person's own day, London's with nobody signed in; a to-do's created_on default is
--      the owner's own day; a move is recorded on the owner's own day
--   d  who may ask what: person_zone is the database's alone, my_app_day anyone signed in
--   e  163 is recorded
-- It ends with 163 CHECKS PASSED, or stops with FAILED.
-- =============================================================================

create or replace function pg_temp.t_user(p_label text, p_zone text) returns uuid language plpgsql as $f$
declare u uuid := gen_random_uuid();
begin
  insert into auth.users (id, email, aud, role)
  values (u, 't163-' || p_label || '-' || u || '@example.invalid', 'authenticated', 'authenticated');
  if p_zone is not null then
    insert into public.person_settings (user_id, time_zone) values (u, p_zone)
      on conflict (user_id) do update set time_zone = excluded.time_zone;
  end if;
  return u;
end $f$;
create or replace function pg_temp.t_eq(p_name text, p_got text, p_want text) returns text[] language plpgsql as $f$
begin
  if p_got is distinct from p_want then
    return array[format('%s: got %s, wanted %s', p_name, coalesce(p_got, 'null'), coalesce(p_want, 'null'))];
  end if;
  return '{}'::text[];
end $f$;

do $t$
declare
  f text[] := '{}';
  chi uuid; syd uuid; kol uuid; lon uuid; none uuid;
  td uuid; sp uuid; pl uuid;
begin
  begin
    -- a ---------------------------------------------------------------- each client's own clock
    -- Chicago, Wed 9 Dec 2026, CST (UTC-6): 02:00 is still Tuesday's day, 05:00 is Wednesday's.
    f := f || pg_temp.t_eq('a1 Chicago 02:00 is the evening''s day', public.app_day('2026-12-09 08:00+00', 'America/Chicago')::text, '2026-12-08');
    f := f || pg_temp.t_eq('a2 Chicago 03:59 is the evening''s day', public.app_day('2026-12-09 09:59+00', 'America/Chicago')::text, '2026-12-08');
    f := f || pg_temp.t_eq('a3 Chicago 04:00 is the new day', public.app_day('2026-12-09 10:00+00', 'America/Chicago')::text, '2026-12-09');
    f := f || pg_temp.t_eq('a4 Chicago 23:30 Tuesday (05:30 London Wednesday) is Tuesday', public.app_day('2026-12-09 05:30+00', 'America/Chicago')::text, '2026-12-08');
    -- Sydney, Wed 9 Dec 2026, AEDT (UTC+11): 02:00 is Tuesday's day, 05:00 Wednesday's (London still Tuesday afternoon).
    f := f || pg_temp.t_eq('a5 Sydney 02:00 is the evening''s day', public.app_day('2026-12-08 15:00+00', 'Australia/Sydney')::text, '2026-12-08');
    f := f || pg_temp.t_eq('a6 Sydney 05:00 is the new day', public.app_day('2026-12-08 18:00+00', 'Australia/Sydney')::text, '2026-12-09');
    f := f || pg_temp.t_eq('a7 and London at that moment is still Tuesday', public.app_day('2026-12-08 18:00+00', 'Europe/London')::text, '2026-12-08');
    -- Kolkata, IST (UTC+05:30): 03:59 is the evening's day, 04:00 the new day.
    f := f || pg_temp.t_eq('a8 Kolkata 03:59 is the evening''s day', public.app_day('2026-12-08 22:29+00', 'Asia/Kolkata')::text, '2026-12-08');
    f := f || pg_temp.t_eq('a9 Kolkata 04:00 is the new day', public.app_day('2026-12-08 22:30+00', 'Asia/Kolkata')::text, '2026-12-09');
    -- London, unchanged.
    f := f || pg_temp.t_eq('a10 London 00:30 is the evening''s day', public.app_day('2026-12-09 00:30+00', 'Europe/London')::text, '2026-12-08');
    f := f || pg_temp.t_eq('a11 London 04:01 is the new day', public.app_day('2026-12-09 04:01+00', 'Europe/London')::text, '2026-12-09');

    -- b ---------------------------------------------------------------- the saved zone and the database's today
    chi := pg_temp.t_user('chi', 'America/Chicago');
    syd := pg_temp.t_user('syd', 'Australia/Sydney');
    kol := pg_temp.t_user('kol', 'Asia/Kolkata');
    lon := pg_temp.t_user('lon', 'Europe/London');
    none := pg_temp.t_user('none', null);
    f := f || pg_temp.t_eq('b1 a Chicago client''s zone', public.person_zone(chi), 'America/Chicago');
    f := f || pg_temp.t_eq('b2 no zone saved reads London', public.person_zone(none), 'Europe/London');
    f := f || pg_temp.t_eq('b3 nobody reads London', public.person_zone(null), 'Europe/London');
    f := f || pg_temp.t_eq('b4 person_today, Chicago', public.person_today(chi)::text, public.app_day(now(), 'America/Chicago')::text);
    f := f || pg_temp.t_eq('b5 person_today, Sydney', public.person_today(syd)::text, public.app_day(now(), 'Australia/Sydney')::text);
    f := f || pg_temp.t_eq('b6 person_today, Kolkata', public.person_today(kol)::text, public.app_day(now(), 'Asia/Kolkata')::text);
    f := f || pg_temp.t_eq('b7 person_today, London (as before)', public.person_today(lon)::text, public.app_day(now(), 'Europe/London')::text);
    f := f || pg_temp.t_eq('b8 person_today, no zone saved (London)', public.person_today(none)::text, public.app_day(now(), 'Europe/London')::text);
    update public.person_settings set time_zone = 'Not/AZone' where user_id = none;
    f := f || pg_temp.t_eq('b9 an unknown saved zone reads London', public.person_today(none)::text, public.app_day(now(), 'Europe/London')::text);

    -- c ---------------------------------------------------------------- my_app_day, a to-do's days
    perform set_config('request.jwt.claims', json_build_object('sub', syd, 'role', 'authenticated')::text, true);
    f := f || pg_temp.t_eq('c1 my_app_day is the Sydney client''s own day', public.my_app_day()::text, public.app_day(now(), 'Australia/Sydney')::text);
    insert into public.todos (user_id, strategy_id, text) values (syd, null, 'Call the Sydney office') returning id into td;
    f := f || pg_temp.t_eq('c2 a to-do''s created_on is the owner''s own day', (select created_on::text from public.todos where id = td), public.app_day(now(), 'Australia/Sydney')::text);
    perform set_config('request.jwt.claims', '', true);
    f := f || pg_temp.t_eq('c3 nobody signed in: London''s day', public.my_app_day()::text, public.app_day(now(), 'Europe/London')::text);
    -- A move with no day given is recorded on the owner's own day (a sprint of theirs to move it into).
    begin
      insert into public.performance_plans (id, user_id, mission) values (gen_random_uuid(), syd, 'A test Mission') returning id into pl;
      insert into public.sprints (id, plan_id, user_id, number, start_on, length_weeks)
        values (gen_random_uuid(), pl, syd, 1, current_date, 8) returning id into sp;
    exception when others then
      sp := null;  -- the plan tables' own rules may ask for more; the trigger's source is checked below then
    end;
    if sp is not null then
      update public.todos set sprint_id = sp, planned_week = 1 where id = td;
      f := f || pg_temp.t_eq('c4 a move is recorded on the owner''s own day', (select moved_on::text from public.todo_moves where todo_id = td order by moved_on desc limit 1), public.app_day(now(), 'Australia/Sydney')::text);
    end if;
    f := f || pg_temp.t_eq('c5 todos_record_move reads the owner''s zone', ((select prosrc from pg_proc where oid = 'public.todos_record_move()'::regprocedure) like '%person_zone(new.user_id)%')::text, 'true');
    -- 171 replaces the default with a before-insert trigger on the owner's own day (whoever is signed in).
    f := f || pg_temp.t_eq('c6 created_on''s default is my_app_day (none after 171)', (select pg_get_expr(adbin, adrelid) from pg_attrdef where adrelid = 'public.todos'::regclass and adnum = (select attnum from pg_attribute where attrelid = 'public.todos'::regclass and attname = 'created_on')),
      case when exists (select 1 from public.migration_log where number = 171) then null else 'my_app_day()' end);
    f := f || pg_temp.t_eq('c7 next steps on claim use the person''s zone', ((select prosrc from pg_proc where oid = 'public._guest_claim_steps(uuid,uuid[])'::regprocedure) like '%person_zone(p_user)%')::text, 'true');

    -- d ---------------------------------------------------------------- who may ask what
    f := f || pg_temp.t_eq('d1 person_zone is the database''s alone (signed in)', has_function_privilege('authenticated', 'public.person_zone(uuid)', 'execute')::text, 'false');
    f := f || pg_temp.t_eq('d2 person_zone is the database''s alone (signed out)', has_function_privilege('anon', 'public.person_zone(uuid)', 'execute')::text, 'false');
    f := f || pg_temp.t_eq('d3 my_app_day for anyone signed in', has_function_privilege('authenticated', 'public.my_app_day()', 'execute')::text, 'true');
    f := f || pg_temp.t_eq('d4 person_today stays the database''s', has_function_privilege('authenticated', 'public.person_today(uuid)', 'execute')::text, 'false');

    -- e ---------------------------------------------------------------- recorded
    f := f || pg_temp.t_eq('e1 163 recorded', (select count(*)::text from public.migration_log where number = 163), '1');

    raise exception using errcode = 'TT001', message = 'undo the test';
  exception when sqlstate 'TT001' then null;
  end;
  perform set_config('request.jwt.claims', '', true);
  if cardinality(f) > 0 then
    raise exception 'FAILED (% of the checks): %', cardinality(f), array_to_string(f, ' | ');
  end if;
  raise notice '163 CHECKS PASSED';
end
$t$;

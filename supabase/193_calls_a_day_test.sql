-- =============================================================================
-- 193_calls_a_day_test.sql
-- Checks supabase/migrations/193_calls_a_day.sql. RUN ORDER: after 193 (twice is fine). Dry run only, on a local
-- stand-in or the test project. Everything it makes is undone at the end. Invented people only.
--
-- WHAT IT CHECKS (cycle 33, B411; Joaquín Ferrer-Ruiz, a coach in Chicago, c04, with 7 calls on Monday 4 January 2027)
--   a  a call type's calls a day may be empty (No limit); 1 to 20 otherwise, 0 and 21 refused
--   b  _cal_day_cap: 5 with nothing set, 8 for '8', 20 for '30', null for 'none' (No limit)
--   c  a coaching session (no call type, 5 passed as before): Settings 8 offers an 8th call that day, never a 9th;
--      nothing set still holds at 5; No limit offers times on a day with 9 calls
--   d  a booking page: its call type's own 3 holds under Settings' 8; its No limit leaves Settings' 8
--   e  193 is recorded
-- It ends with 193 CHECKS PASSED, or stops with FAILED.
-- =============================================================================
create or replace function pg_temp.f193_eq(p_name text, p_got text, p_want text) returns text[] language sql as $f$
  select case when p_got is distinct from p_want then array[format('%s: expected %s, got %s', p_name, p_want, coalesce(p_got, 'nothing'))] else '{}'::text[] end;
$f$;
-- How many 30-minute starts Monday 4 January 2027 (Chicago) offers, from the coach's hours or a call type's page.
create or replace function pg_temp.f193_count(p_coach uuid, p_type uuid default null) returns text language sql as $f$
  select count(*)::text
    from public._cal_free_times(p_coach, 'hours', 30, 0, 0, 0, 4, 5, timestamptz '2027-01-04 06:00+00', timestamptz '2027-01-05 06:00+00', null, p_type, timestamptz '2027-01-01 00:00+00') as t;
$f$;

do $t$
declare
  f text[] := '{}';
  u uuid := gen_random_uuid();
  c uuid;
  ct uuid;
  i integer;
  refused boolean;
begin
  begin
    perform set_config('role', 'none', true);
    insert into auth.users (id, email, aud, role, email_confirmed_at) values (u, 'joaquin-193@example.invalid', 'authenticated', 'authenticated', now());
    insert into public.coaches (user_id, role, display_first_name, full_name, email)
      values (u, 'coach', 'Joaquín', 'Joaquín Ferrer-Ruiz', 'hello.joaquin-193@example.invalid') returning id into c;
    insert into public.coach_settings (coach_id, time_zone, working_hours, calendars, booking)
      values (c, 'America/Chicago', '{"mon":{"from":"08:00","to":"18:00"}}'::jsonb, '{}'::jsonb, '{}'::jsonb)
      on conflict (coach_id) do update set time_zone = excluded.time_zone, working_hours = excluded.working_hours, calendars = excluded.calendars, booking = excluded.booking;

    -- a: the column
    f := f || pg_temp.f193_eq('a day_limit may be empty', (select is_nullable from information_schema.columns
        where table_schema = 'public' and table_name = 'coach_call_types' and column_name = 'day_limit'), 'YES');
    insert into public.coach_call_types (coach_id, key, name, minutes, day_limit, page_key)
      values (c, 'page_193', 'Connection call', 30, 3, gen_random_uuid()) returning id into ct;
    update public.coach_call_types set day_limit = null where id = ct;
    f := f || pg_temp.f193_eq('a No limit is kept', (select coalesce(day_limit::text, 'empty') from public.coach_call_types where id = ct), 'empty');
    update public.coach_call_types set day_limit = 12 where id = ct;
    begin
      refused := false;
      update public.coach_call_types set day_limit = 0 where id = ct;
    exception when check_violation then refused := true;
    end;
    f := f || pg_temp.f193_eq('a 0 is refused', refused::text, 'true');
    begin
      refused := false;
      update public.coach_call_types set day_limit = 21 where id = ct;
    exception when check_violation then refused := true;
    end;
    f := f || pg_temp.f193_eq('a 21 is refused', refused::text, 'true');

    -- b: Settings' calls a day
    f := f || pg_temp.f193_eq('b nothing set is 5', public._cal_day_cap(c)::text, '5');
    update public.coach_settings set booking = '{"per_day": 8}'::jsonb where coach_id = c;
    f := f || pg_temp.f193_eq('b 8', public._cal_day_cap(c)::text, '8');
    update public.coach_settings set booking = '{"per_day": "30"}'::jsonb where coach_id = c;
    f := f || pg_temp.f193_eq('b 30 keeps to 20', public._cal_day_cap(c)::text, '20');
    update public.coach_settings set booking = '{"per_day": "none"}'::jsonb where coach_id = c;
    f := f || pg_temp.f193_eq('b none is No limit', coalesce(public._cal_day_cap(c)::text, 'none'), 'none');

    -- c: seven 30-minute calls on Monday, one an hour from 08:00 Chicago time
    for i in 0..6 loop
      insert into public.coach_cal_items (coach_id, kind, title, starts_at, ends_at, time_zone)
        values (c, 'client_call', 'Coaching with Grace', timestamptz '2027-01-04 14:00+00' + make_interval(hours => i),
                timestamptz '2027-01-04 14:30+00' + make_interval(hours => i), 'America/Chicago');
    end loop;
    update public.coach_settings set booking = '{}'::jsonb where coach_id = c;
    f := f || pg_temp.f193_eq('c nothing set: 7 calls, no 8th', pg_temp.f193_count(c), '0');
    update public.coach_settings set booking = '{"per_day": 8}'::jsonb where coach_id = c;
    f := f || pg_temp.f193_eq('c Settings 8: the 8th is offered', (pg_temp.f193_count(c)::integer > 0)::text, 'true');
    insert into public.coach_cal_items (coach_id, kind, title, starts_at, ends_at, time_zone)
      values (c, 'client_call', 'Coaching with Dana', timestamptz '2027-01-04 21:00+00', timestamptz '2027-01-04 21:30+00', 'America/Chicago');
    f := f || pg_temp.f193_eq('c Settings 8: 8 calls, no 9th', pg_temp.f193_count(c), '0');
    insert into public.coach_cal_items (coach_id, kind, title, starts_at, ends_at, time_zone)
      values (c, 'client_call', 'Coaching with Sam', timestamptz '2027-01-04 22:00+00', timestamptz '2027-01-04 22:30+00', 'America/Chicago');
    update public.coach_settings set booking = '{"per_day": "none"}'::jsonb where coach_id = c;
    f := f || pg_temp.f193_eq('c No limit: 9 calls, still offered', (pg_temp.f193_count(c)::integer > 0)::text, 'true');

    -- d: a booking page's own limit
    update public.coach_settings set booking = '{"per_day": 8}'::jsonb where coach_id = c;
    delete from public.coach_cal_items where coach_id = c and title in ('Coaching with Dana', 'Coaching with Sam');
    update public.coach_call_types set day_limit = 3 where id = ct;
    f := f || pg_temp.f193_eq('d the page''s own 3 holds', pg_temp.f193_count(c, ct), '0');
    update public.coach_call_types set day_limit = null where id = ct;
    f := f || pg_temp.f193_eq('d its No limit leaves Settings'' 8', (pg_temp.f193_count(c, ct)::integer > 0)::text, 'true');

    raise exception 'undo' using errcode = 'P0193';
  exception
    when sqlstate 'P0193' then perform set_config('role', 'none', true);
  end;
  f := f || pg_temp.f193_eq('e 193 is recorded', (select count(*)::text from public.migration_log where number = 193), '1');
  f := f || pg_temp.f193_eq('e everything made is undone', (select count(*)::text from auth.users where email like '%-193@example.invalid'), '0');
  if cardinality(f) > 0 then
    raise exception E'193 FAILED (%):\n%', cardinality(f), array_to_string(f, E'\n');
  end if;
  raise notice '193 CHECKS PASSED';
end
$t$;

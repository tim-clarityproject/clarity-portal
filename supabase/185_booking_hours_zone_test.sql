-- =============================================================================
-- 185_booking_hours_zone_test.sql
-- Checks supabase/migrations/185_booking_hours_zone.sql. RUN ORDER: after 185 (twice is fine). Dry run only, on a local
-- stand-in or the test project. Everything it makes is undone at the end. Invented people only.
--
-- WHAT IT CHECKS (NEXT.md 9 Dec 20:22, answer 5; Rowan Ashby-Kerr, a London coach, c01, flying to Chicago)
--   a  at home (no travel zone): booking hours Monday 09:00 to 17:00 UK time are offered from 09:00 UK time; the
--      coach's day and the hours' zone are both London
--   b  "Use Chicago time" with the tick left off (calendars.travel_zone Chicago, Settings' zone London): the coach's
--      day is Chicago (_cal_coach_zone), the hours' zone London, and the very same UK-time starts are offered, never
--      09:00 Chicago time (15:00 UK)
--   c  "Move my booking hours to Chicago time too" (Settings' zone Chicago, home_zone London): the starts move to
--      09:00 Chicago time
--   d  a travel zone that isn't a real place is ignored; 185 is recorded
-- It ends with 185 CHECKS PASSED, or stops with FAILED.
-- =============================================================================
create or replace function pg_temp.f185_eq(p_name text, p_got text, p_want text) returns text[] language sql as $f$
  select case when p_got is distinct from p_want then array[format('%s: expected %s, got %s', p_name, p_want, coalesce(p_got, 'nothing'))] else '{}'::text[] end;
$f$;
-- The first start offered on Monday 4 January 2027 (UTC), for an hour's call.
create or replace function pg_temp.f185_first(p_coach uuid) returns text language sql as $f$
  select to_char(min(t) at time zone 'UTC', 'YYYY-MM-DD HH24:MI')
    from public._cal_free_times(p_coach, 'hours', 60, 0, 0, 0, 4, 5, timestamptz '2027-01-04 00:00+00', timestamptz '2027-01-05 06:00+00', null, null, timestamptz '2027-01-01 00:00+00') as t;
$f$;

do $t$
declare
  f text[] := '{}';
  rowan_u uuid := gen_random_uuid();
  c uuid;
  hours jsonb := '{"mon":{"from":"09:00","to":"17:00"}}'::jsonb;
begin
  begin
    perform set_config('role', 'none', true);
    insert into auth.users (id, email, aud, role, email_confirmed_at) values (rowan_u, 'rowan-185@example.invalid', 'authenticated', 'authenticated', now());
    insert into public.coaches (user_id, role, display_first_name, full_name, email)
      values (rowan_u, 'coach', 'Rowan', 'Dr Rowan Ashby-Kerr', 'hello.rowan-185@example.invalid') returning id into c;
    insert into public.coach_settings (coach_id, time_zone, working_hours, calendars) values (c, 'Europe/London', hours, '{}'::jsonb)
      on conflict (coach_id) do update set time_zone = excluded.time_zone, working_hours = excluded.working_hours, calendars = excluded.calendars;

    -- a: at home
    f := f || pg_temp.f185_eq('a the coach''s day', public._cal_coach_zone(c), 'Europe/London');
    f := f || pg_temp.f185_eq('a the hours'' zone', public._cal_hours_zone(c), 'Europe/London');
    f := f || pg_temp.f185_eq('a first start 09:00 UK time', pg_temp.f185_first(c), '2027-01-04 09:00');

    -- b: Use Chicago time, hours left at home
    update public.coach_settings set calendars = '{"travel_zone":"America/Chicago","zone_answers":{"America/Chicago":"use"}}'::jsonb where coach_id = c;
    f := f || pg_temp.f185_eq('b the coach''s day is Chicago', public._cal_coach_zone(c), 'America/Chicago');
    f := f || pg_temp.f185_eq('b the hours stay London', public._cal_hours_zone(c), 'Europe/London');
    f := f || pg_temp.f185_eq('b first start still 09:00 UK time', pg_temp.f185_first(c), '2027-01-04 09:00');

    -- c: the tick: Settings' zone moves too
    update public.coach_settings set time_zone = 'America/Chicago',
      calendars = '{"home_zone":"Europe/London","zone_answers":{"America/Chicago":"use"}}'::jsonb where coach_id = c;
    f := f || pg_temp.f185_eq('c the hours'' zone is Chicago', public._cal_hours_zone(c), 'America/Chicago');
    f := f || pg_temp.f185_eq('c first start 09:00 Chicago time (15:00 UTC)', pg_temp.f185_first(c), '2027-01-04 15:00');

    -- d: a travel zone that isn't a place
    update public.coach_settings set time_zone = 'Europe/London', calendars = '{"travel_zone":"-05:00"}'::jsonb where coach_id = c;
    f := f || pg_temp.f185_eq('d an offset is never a travel zone', public._cal_coach_zone(c), 'Europe/London');

    raise exception 'undo' using errcode = 'P0185';
  exception
    when sqlstate 'P0185' then perform set_config('role', 'none', true);
  end;
  f := f || pg_temp.f185_eq('z 185 is recorded', (select count(*)::text from public.migration_log where number = 185), '1');
  f := f || pg_temp.f185_eq('z everything made is undone', (select count(*)::text from auth.users where email like '%-185@example.invalid'), '0');
  if cardinality(f) > 0 then
    raise exception E'185 FAILED (%):\n%', cardinality(f), array_to_string(f, E'\n');
  end if;
  raise notice '185 CHECKS PASSED';
end
$t$;

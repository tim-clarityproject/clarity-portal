-- =============================================================================
-- 188_client_zone_fallback_test.sql
-- Checks supabase/migrations/188_client_zone_fallback.sql. RUN ORDER: after 188 (twice is fine). Dry run only, on a
-- local stand-in or the test project. Everything it makes is undone at the end. Invented people only.
--
-- WHAT IT CHECKS (NEXT.md 10 Dec 00:22, answer 5; c01 Rowan Ashby-Kerr, a London coach, flying to Chicago with "Move my
-- booking hours" left unticked; Wren Halloway-Pike, an invented UK client with no zone saved; Kenji Arakawa-Bell, one
-- with Tokyo saved)
--   a  at home: Wren's zone is London everywhere (_my_coaching, _link_coaching, _link_row)
--   b  away (calendars.travel_zone Chicago, Settings' zone London): the coach's own day is Chicago, but Wren's zone is
--      still London in all three, never Chicago; a session Wren books from My coaching is written in London time
--      (coach_cal_items.time_zone and coach_bookings.time_zone)
--   c  Kenji's own saved zone wins, at home and away
--   d  the coach ticks "Move my booking hours to Chicago time too" (Settings' zone Chicago): Wren's fallback follows the
--      hours to Chicago, as the hours she is offered are Chicago's
--   e  188 is recorded; everything made is undone
-- It ends with 188 CHECKS PASSED, or stops with FAILED.
-- =============================================================================
create or replace function pg_temp.f188_eq(p_name text, p_got text, p_want text) returns text[] language sql as $f$
  select case when p_got is distinct from p_want then array[format('%s: expected %s, got %s', p_name, p_want, coalesce(p_got, 'nothing'))] else '{}'::text[] end;
$f$;

do $t$
declare
  f text[] := '{}';
  rowan_u uuid := gen_random_uuid();
  wren_u uuid := gen_random_uuid();
  c uuid;
  wren uuid;
  kenji uuid;
  e uuid := gen_random_uuid();
  tok text;
  got jsonb;
  slot timestamptz;
  z text;
begin
  begin
    perform set_config('role', 'none', true);
    insert into auth.users (id, email, aud, role, email_confirmed_at) values
      (rowan_u, 'rowan-188@example.invalid', 'authenticated', 'authenticated', now()),
      (wren_u, 'wren-188@example.invalid', 'authenticated', 'authenticated', now());
    insert into public.coaches (user_id, role, display_first_name, full_name, email)
      values (rowan_u, 'coach', 'Rowan', 'Dr Rowan Ashby-Kerr', 'hello.rowan-188@example.invalid') returning id into c;
    insert into public.coach_settings (coach_id, time_zone, working_hours, calendars)
      values (c, 'Europe/London', '{"mon":{"from":"09:00","to":"17:00"},"tue":{"from":"09:00","to":"17:00"},"wed":{"from":"09:00","to":"17:00"},"thu":{"from":"09:00","to":"17:00"},"fri":{"from":"09:00","to":"17:00"}}'::jsonb, '{}'::jsonb)
      on conflict (coach_id) do update set time_zone = excluded.time_zone, working_hours = excluded.working_hours, calendars = excluded.calendars;
    perform set_config('clarity.linking', 'on', true);
    insert into public.client_profiles (coach_id, user_id, name, email, time_zone, status, created_by)
      values (c, wren_u, 'Wren Halloway-Pike', 'wren-188@example.invalid', null, 'active', rowan_u) returning id into wren;
    insert into public.client_profiles (coach_id, name, email, time_zone, status, created_by)
      values (c, 'Kenji Arakawa-Bell', 'kenji-188@example.invalid', 'Asia/Tokyo', 'active', rowan_u) returning id into kenji;
    perform set_config('clarity.linking', '', true);
    insert into public.engagements (id, coach_id, profile_id, kind, sessions_held, status, default_minutes)
      values (e, c, wren, 'pay_as_you_go', 0, 'active', 60);
    insert into public.one_click_links (coach_id, profile_id, kind, email, expires_at)
      values (c, wren, 'book', 'wren-188@example.invalid', now() + interval '90 days') returning token into tok;

    -- a: at home
    perform set_config('request.jwt.claims', json_build_object('sub', wren_u, 'role', 'authenticated')::text, true);
    f := f || pg_temp.f188_eq('a _my_coaching at home', (select m.time_zone from public._my_coaching() m), 'Europe/London');
    f := f || pg_temp.f188_eq('a _link_coaching at home', (select m.time_zone from public._link_coaching(wren) m), 'Europe/London');
    f := f || pg_temp.f188_eq('a _link_row at home', (select l.profile_zone from public._link_row(tok) l), 'Europe/London');

    -- b: away in Chicago, the hours left at home
    update public.coach_settings set calendars = '{"travel_zone":"America/Chicago","zone_answers":{"America/Chicago":"use"}}'::jsonb where coach_id = c;
    f := f || pg_temp.f188_eq('b the coach''s own day is Chicago (185)', public._cal_coach_zone(c), 'America/Chicago');
    f := f || pg_temp.f188_eq('b _my_coaching away stays London', (select m.time_zone from public._my_coaching() m), 'Europe/London');
    f := f || pg_temp.f188_eq('b _link_coaching away stays London', (select m.time_zone from public._link_coaching(wren) m), 'Europe/London');
    f := f || pg_temp.f188_eq('b _link_row away stays London', (select l.profile_zone from public._link_row(tok) l), 'Europe/London');
    -- Wren books her first free time from My coaching, as herself.
    perform set_config('role', 'authenticated', true);
    select min(t.starts_at) into slot from public.my_booking_times(now() + interval '2 days', now() + interval '16 days', 60) t;
    if slot is null then
      f := f || array['b Wren is offered no time to book'];
    else
      got := public.my_session_book(slot, 60);
      f := f || pg_temp.f188_eq('b the booking is made', got ->> 'status', 'booked');
      f := f || pg_temp.f188_eq('b the booking answers London', got ->> 'time_zone', 'Europe/London');
      perform set_config('role', 'none', true);
      select i.time_zone into z from public.coach_cal_items i where i.id = (select b.item_id from public.coach_bookings b where b.session_id = (got ->> 'session_id')::uuid);
      f := f || pg_temp.f188_eq('b the call is written in London time', z, 'Europe/London');
      f := f || pg_temp.f188_eq('b the booking row is in London time', (select b.time_zone from public.coach_bookings b where b.session_id = (got ->> 'session_id')::uuid), 'Europe/London');
      -- Offered on the UK hours: the first time falls inside 09:00 to 17:00 UK time.
      f := f || pg_temp.f188_eq('b the time offered is inside the UK hours',
        ((slot at time zone 'Europe/London')::time between time '09:00' and time '16:00')::text, 'true');
    end if;
    perform set_config('role', 'none', true);

    -- c: Kenji's own zone wins
    f := f || pg_temp.f188_eq('c Kenji keeps Tokyo away', (select m.time_zone from public._link_coaching(kenji) m), 'Asia/Tokyo');
    update public.coach_settings set calendars = '{}'::jsonb where coach_id = c;
    f := f || pg_temp.f188_eq('c Kenji keeps Tokyo at home', (select m.time_zone from public._link_coaching(kenji) m), 'Asia/Tokyo');

    -- d: the tick moves the hours, and Wren's fallback with them
    update public.coach_settings set time_zone = 'America/Chicago',
      calendars = '{"home_zone":"Europe/London","zone_answers":{"America/Chicago":"use"}}'::jsonb where coach_id = c;
    f := f || pg_temp.f188_eq('d with the hours moved, Wren''s fallback is Chicago', (select m.time_zone from public._link_coaching(wren) m), 'America/Chicago');

    raise exception 'undo' using errcode = 'P0188';
  exception
    when sqlstate 'P0188' then perform set_config('role', 'none', true);
  end;
  perform set_config('request.jwt.claims', '', true);
  f := f || pg_temp.f188_eq('e 188 is recorded', (select count(*)::text from public.migration_log where number = 188), '1');
  f := f || pg_temp.f188_eq('e everything made is undone', (select count(*)::text from auth.users where email like '%-188@example.invalid'), '0');
  if cardinality(f) > 0 then
    raise exception E'188 FAILED (%):\n%', cardinality(f), array_to_string(f, E'\n');
  end if;
  raise notice '188 CHECKS PASSED';
end
$t$;

-- =============================================================================
-- 171_travel_zone_test.sql
-- Checks supabase/migrations/171_travel_zone.sql. RUN ORDER: after 171 (twice is fine). Dry run only, on a local
-- stand-in or the test project. Everything it makes is undone at the end.
--
-- WHAT IT CHECKS
--   a  person_zone reads the travel zone first (a London client using Chicago time), then the saved zone; an unknown
--      travel zone is ignored; person_today follows
--   b  set_my_travel_zone copies the client's answer onto their own client_profiles row only, clears with null,
--      refuses a zone that isn't a place name, and refuses nobody signed in
--   c  a to-do made with nobody signed in and no day given is on its owner's own app day (Chicago, not London); a
--      day given is kept; created_on has no default
--   d  who may ask what; 171 recorded
-- It ends with 171 CHECKS PASSED, or stops with FAILED.
-- =============================================================================

create or replace function pg_temp.t_user(p_label text, p_zone text, p_travel text) returns uuid language plpgsql as $f$
declare u uuid := gen_random_uuid();
begin
  insert into auth.users (id, email, aud, role)
  values (u, 't171-' || p_label || '-' || u || '@example.invalid', 'authenticated', 'authenticated');
  insert into public.person_settings (user_id, time_zone, page_preferences)
  values (u, p_zone, case when p_travel is null then '{}'::jsonb else jsonb_build_object('travel_zone', p_travel) end)
    on conflict (user_id) do update set time_zone = excluded.time_zone, page_preferences = excluded.page_preferences;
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
  tomasz uuid; daniela uuid; odd uuid; other uuid;
  coach_id uuid; prof uuid; prof_other uuid; td uuid; n integer; refused text;
begin
  begin
    -- a ---------------------------------------------------------------- the travel zone first
    tomasz := pg_temp.t_user('tomasz', 'Europe/London', 'America/Chicago');   -- a London client in Chicago, "Use Chicago time"
    daniela := pg_temp.t_user('daniela', 'America/Chicago', null);
    odd := pg_temp.t_user('odd', 'Asia/Dubai', 'Not/AZone');
    other := pg_temp.t_user('other', 'Europe/London', null);
    f := f || pg_temp.t_eq('a1 travelling: the travel zone', public.person_zone(tomasz), 'America/Chicago');
    f := f || pg_temp.t_eq('a2 at home: the saved zone', public.person_zone(daniela), 'America/Chicago');
    f := f || pg_temp.t_eq('a3 an unknown travel zone is ignored', public.person_zone(odd), 'Asia/Dubai');
    f := f || pg_temp.t_eq('a4 person_today on the travel zone', public.person_today(tomasz)::text, public.app_day(now(), 'America/Chicago')::text);
    update public.person_settings set page_preferences = page_preferences - 'travel_zone' where user_id = tomasz;
    f := f || pg_temp.t_eq('a5 home again: London', public.person_zone(tomasz), 'Europe/London');

    -- b ---------------------------------------------------------------- the client's answer onto the coach's record
    select c.id into coach_id from public.coaches c limit 1;
    if coach_id is not null then
      perform set_config('clarity.linking', 'on', true);  -- as accepting an invite links the account (049's guard)
      insert into public.client_profiles (id, coach_id, user_id, name, time_zone)
        values (gen_random_uuid(), coach_id, tomasz, 'Tomasz Test', 'Europe/London') returning id into prof;
      insert into public.client_profiles (id, coach_id, user_id, name, time_zone)
        values (gen_random_uuid(), coach_id, other, 'Other Test', 'Europe/London') returning id into prof_other;
      perform set_config('clarity.linking', '', true);
      perform set_config('request.jwt.claims', json_build_object('sub', tomasz, 'role', 'authenticated')::text, true);
      n := public.set_my_travel_zone('America/Chicago');
      f := f || pg_temp.t_eq('b1 one row of theirs', n::text, '1');
      f := f || pg_temp.t_eq('b2 the coach sees Chicago', (select travel_zone from public.client_profiles where id = prof), 'America/Chicago');
      f := f || pg_temp.t_eq('b3 nobody else''s row', (select travel_zone from public.client_profiles where id = prof_other), null);
      refused := null;
      begin perform public.set_my_travel_zone('-05:00'); exception when others then refused := sqlerrm; end;
      f := f || pg_temp.t_eq('b4 an offset is refused', refused, 'not_a_zone');
      refused := null;
      begin perform public.set_my_travel_zone('Mars/Olympus'); exception when others then refused := sqlerrm; end;
      f := f || pg_temp.t_eq('b5 an unknown place is refused', refused, 'not_a_zone');
      perform public.set_my_travel_zone(null);
      f := f || pg_temp.t_eq('b6 null clears it', (select travel_zone from public.client_profiles where id = prof), null);
      perform set_config('request.jwt.claims', '', true);
      refused := null;
      begin perform public.set_my_travel_zone('America/Chicago'); exception when others then refused := sqlerrm; end;
      f := f || pg_temp.t_eq('b7 nobody signed in is refused', refused, 'not_signed_in');
    end if;

    -- c ---------------------------------------------------------------- a to-do with no day: the owner's own day
    perform set_config('request.jwt.claims', '', true);
    insert into public.todos (user_id, strategy_id, text) values (daniela, null, 'Send the Q1 board pack') returning id into td;
    f := f || pg_temp.t_eq('c1 nobody signed in: Daniela''s Chicago day', (select created_on::text from public.todos where id = td), public.app_day(now(), 'America/Chicago')::text);
    insert into public.todos (user_id, strategy_id, text, created_on) values (daniela, null, 'Book the offsite', date '2026-12-01') returning id into td;
    f := f || pg_temp.t_eq('c2 a day given is kept', (select created_on::text from public.todos where id = td), '2026-12-01');
    other := gen_random_uuid();
    insert into auth.users (id, email, aud, role) values (other, 't171-none-' || other || '@example.invalid', 'authenticated', 'authenticated');
    insert into public.todos (user_id, strategy_id, text) values (other, null, 'No settings at all') returning id into td;
    f := f || pg_temp.t_eq('c3 no zone saved: London', (select created_on::text from public.todos where id = td), public.app_day(now(), 'Europe/London')::text);
    f := f || pg_temp.t_eq('c4 created_on has no default', (select count(*)::text from pg_attrdef where adrelid = 'public.todos'::regclass and adnum = (select attnum from pg_attribute where attrelid = 'public.todos'::regclass and attname = 'created_on')), '0');

    -- d ---------------------------------------------------------------- who may ask what; recorded
    f := f || pg_temp.t_eq('d1 set_my_travel_zone for anyone signed in', has_function_privilege('authenticated', 'public.set_my_travel_zone(text)', 'execute')::text, 'true');
    f := f || pg_temp.t_eq('d2 not for the signed out', has_function_privilege('anon', 'public.set_my_travel_zone(text)', 'execute')::text, 'false');
    f := f || pg_temp.t_eq('d3 person_zone stays the database''s', has_function_privilege('authenticated', 'public.person_zone(uuid)', 'execute')::text, 'false');
    f := f || pg_temp.t_eq('d4 171 recorded', (select count(*)::text from public.migration_log where number = 171), '1');

    raise exception using errcode = 'TT001', message = 'undo the test';
  exception when sqlstate 'TT001' then null;
  end;
  perform set_config('request.jwt.claims', '', true);
  if cardinality(f) > 0 then
    raise exception 'FAILED (% of the checks): %', cardinality(f), array_to_string(f, ' | ');
  end if;
  raise notice '171 CHECKS PASSED';
end
$t$;

-- =============================================================================
-- 138_lead_person_and_call_booked_test.sql
-- Checks supabase/migrations/138_lead_person_and_call_booked.sql. RUN ORDER: after 138 (twice is fine). Dry run only,
-- on a local stand-in. Everything it makes is undone at the end. Nothing is sent.
--
-- WHAT IT CHECKS (invented people)
--   a  _lead_name_is_person: a person, an accented name, one word; not an organisation, a role, a short capital word,
--      a title of five words, the organisation's own name, or a figure
--   b  a lead inserted with no person takes one from a person's name; an organisation's lead stays without one
--   c  a person given by the app is kept as given (an organisation's title with its person)
--   d  B108: a Discovery call booked through a page moves its New lead to Call booked, with a stage line, and makes
--      the call its next step on the coach's own clock (London)
--   e  a lead already further on stays where it is; a won lead isn't touched
--   f  the call moved moves the next step; cancelled, the next step goes
--   g  138 is recorded
-- It ends with 138 CHECKS PASSED, or stops with FAILED.
-- =============================================================================
create or replace function pg_temp.n_as(p uuid, p_aal text default 'aal2') returns void language plpgsql as $f$
declare sid uuid := gen_random_uuid();
begin
  perform set_config('role', 'none', true);
  perform set_config('request.jwt.claims', '', true);
  if to_regclass('auth.sessions') is not null and p is not null then
    begin
      execute 'insert into auth.sessions (id, user_id, created_at, updated_at) values ($1, $2, $3, $3)' using sid, p, now();
    exception when others then
      null;
    end;
  end if;
  perform set_config('request.jwt.claims', json_build_object('sub', p, 'role', 'authenticated', 'aal', p_aal,
    'amr', json_build_array(json_build_object('method', 'password', 'timestamp', floor(extract(epoch from now()))::bigint)),
    'iat', floor(extract(epoch from now()))::bigint, 'session_id', sid)::text, true);
  perform set_config('role', 'authenticated', true);
end $f$;
create or replace function pg_temp.n_admin() returns void language plpgsql as $f$
begin
  perform set_config('role', 'none', true);
  perform set_config('request.jwt.claims', '', true);
end $f$;
create or replace function pg_temp.n_eq(p_name text, p_got text, p_want text) returns text[] language sql as $f$
  select case when p_got is distinct from p_want then array[format('%s: expected %s, got %s', p_name, p_want, coalesce(p_got, 'nothing'))] else '{}'::text[] end;
$f$;
create or replace function pg_temp.n_try(p_sql text) returns text language plpgsql as $f$
begin
  execute p_sql;
  return 'ran';
exception when others then
  return 'error ' || sqlstate;
end $f$;

do $t$
declare
  f text[] := '{}';
  u1 uuid := gen_random_uuid();
  c1 uuid;
  s_new uuid := gen_random_uuid(); s_call uuid := gen_random_uuid(); s_prop uuid := gen_random_uuid(); s_won uuid := gen_random_uuid();
  l1 uuid := gen_random_uuid(); l2 uuid := gen_random_uuid(); l3 uuid := gen_random_uuid(); l4 uuid := gen_random_uuid(); l5 uuid := gen_random_uuid();
  i1 uuid := gen_random_uuid(); i2 uuid := gen_random_uuid(); i3 uuid := gen_random_uuid();
  b1 uuid := gen_random_uuid(); b2 uuid := gen_random_uuid(); b3 uuid := gen_random_uuid();
  t timestamptz := date_trunc('day', now()) + interval '3 days' + interval '10 hours';
begin
  f := f || pg_temp.n_eq('a person', public._lead_name_is_person('Saoirse Ní Bhraonáin', null, null)::text, 'true');
  f := f || pg_temp.n_eq('a one word', public._lead_name_is_person('Cher', null, null)::text, 'true');
  f := f || pg_temp.n_eq('a hyphen and apostrophe', public._lead_name_is_person('Jean-Luc O’Neill', null, null)::text, 'true');
  f := f || pg_temp.n_eq('a organisation word', public._lead_name_is_person('Harbour Rowing', null, null)::text, 'false');
  f := f || pg_temp.n_eq('a five words', public._lead_name_is_person('Mount Sinai Rehab Dept Physician', null, null)::text, 'false');
  f := f || pg_temp.n_eq('a role alone', public._lead_name_is_person('Physician', null, null)::text, 'false');
  f := f || pg_temp.n_eq('a capitals', public._lead_name_is_person('NHS Fife', null, null)::text, 'false');
  f := f || pg_temp.n_eq('a the organisation''s name', public._lead_name_is_person('Dubuque Fighting Saints', 'Dubuque Fighting Saints', null)::text, 'false');
  f := f || pg_temp.n_eq('a the role typed', public._lead_name_is_person('Wren Halloway', null, 'Wren')::text, 'false');
  f := f || pg_temp.n_eq('a a figure', public._lead_name_is_person('Team 7', null, null)::text, 'false');
  begin
    perform pg_temp.n_admin();
    insert into auth.users (id, email, aud, role, email_confirmed_at) values (u1, 'lead-138-one@example.invalid', 'authenticated', 'authenticated', now());
    insert into public.coaches (user_id, role, display_first_name, full_name) values (u1, 'coach', 'Nia', 'Nia Invented') returning id into c1;
    insert into public.coach_settings (coach_id, time_zone) values (c1, 'Europe/London') on conflict (coach_id) do update set time_zone = 'Europe/London';
    insert into public.coach_lead_stages (id, coach_id, name, position, is_won, likelihood) values
      (s_new, c1, 'New', 0, false, 10), (s_call, c1, 'Call booked', 1, false, 25), (s_prop, c1, 'Proposal sent', 2, false, 50), (s_won, c1, 'Won', 9, true, 100);

    -- b
    insert into public.coach_leads (id, coach_id, name, email, source) values (l1, c1, 'Saoirse Ní Bhraonáin', 'saoirse-138@example.invalid', 'chemistry_page');
    f := f || pg_temp.n_eq('b person from the name', (select concat_ws('|', first_name, last_name) from public.coach_leads where id = l1), 'Saoirse|Ní Bhraonáin');
    f := f || pg_temp.n_eq('b new lead in New', (select stage_id::text from public.coach_leads where id = l1), s_new::text);
    insert into public.coach_leads (id, coach_id, name, organisation, job_title) values (l2, c1, 'Mount Sinai Rehab Dept, Physician', 'Mount Sinai Rehab Dept', 'Physician');
    f := f || pg_temp.n_eq('b organisation has no person', (select concat_ws('|', first_name, last_name) from public.coach_leads where id = l2), '');
    -- c
    insert into public.coach_leads (id, coach_id, name, organisation, first_name, last_name) values (l3, c1, 'Mount Sinai Rehab Dept', 'Mount Sinai Rehab Dept', 'Imani', 'Okafor-Reyes');
    f := f || pg_temp.n_eq('c person kept', (select concat_ws('|', first_name, last_name) from public.coach_leads where id = l3), 'Imani|Okafor-Reyes');

    -- d
    insert into public.coach_cal_items (id, coach_id, kind, title, starts_at, ends_at, time_zone) values (i1, c1, 'chemistry', 'Saoirse Ní Bhraonáin', t, t + interval '30 minutes', 'Europe/London');
    insert into public.coach_bookings (id, coach_id, item_id, lead_id, name, email, time_zone, starts_at, ends_at, source)
    values (b1, c1, i1, l1, 'Saoirse Ní Bhraonáin', 'saoirse-138@example.invalid', 'Europe/London', t, t + interval '30 minutes', 'page');
    f := f || pg_temp.n_eq('d Call booked', (select stage_id::text from public.coach_leads where id = l1), s_call::text);
    f := f || pg_temp.n_eq('d next step', (select concat_ws('|', next_step, next_step_on, to_char(next_step_time, 'HH24:MI')) from public.coach_leads where id = l1),
                           concat_ws('|', 'Discovery call', (t at time zone 'Europe/London')::date, to_char(t at time zone 'Europe/London', 'HH24:MI')));
    f := f || pg_temp.n_eq('d stage line', (select count(*)::text from public.coach_lead_events where lead_id = l1 and kind = 'stage' and title = 'Moved to Call booked'), '1');

    -- e
    insert into public.coach_leads (id, coach_id, name, stage_id) values (l4, c1, 'Wren Halloway', s_prop);
    insert into public.coach_cal_items (id, coach_id, kind, title, starts_at, ends_at, time_zone) values (i2, c1, 'chemistry', 'Wren Halloway', t + interval '1 day', t + interval '1 day 30 minutes', 'Europe/London');
    insert into public.coach_bookings (id, coach_id, item_id, lead_id, name, time_zone, starts_at, ends_at, source)
    values (b2, c1, i2, l4, 'Wren Halloway', 'Europe/London', t + interval '1 day', t + interval '1 day 30 minutes', 'link');
    f := f || pg_temp.n_eq('e further on stays', (select stage_id::text from public.coach_leads where id = l4), s_prop::text);
    f := f || pg_temp.n_eq('e still gets the next step', (select next_step from public.coach_leads where id = l4), 'Discovery call');
    insert into public.coach_leads (id, coach_id, name, won_at) values (l5, c1, 'Tobin Ashgrove', now());
    insert into public.coach_cal_items (id, coach_id, kind, title, starts_at, ends_at, time_zone) values (i3, c1, 'chemistry', 'Tobin Ashgrove', t + interval '2 days', t + interval '2 days 30 minutes', 'Europe/London');
    insert into public.coach_bookings (id, coach_id, item_id, lead_id, name, time_zone, starts_at, ends_at, source)
    values (b3, c1, i3, l5, 'Tobin Ashgrove', 'Europe/London', t + interval '2 days', t + interval '2 days 30 minutes', 'page');
    f := f || pg_temp.n_eq('e won untouched', (select concat_ws('|', stage_id = s_new, next_step) from public.coach_leads where id = l5), 't');

    -- f
    update public.coach_bookings set starts_at = t + interval '5 days', ends_at = t + interval '5 days 30 minutes', moved_from = t, moved_at = now() where id = b1;
    f := f || pg_temp.n_eq('f moved', (select next_step_on::text from public.coach_leads where id = l1), ((t + interval '5 days') at time zone 'Europe/London')::date::text);
    update public.coach_bookings set status = 'cancelled', cancelled_at = now() where id = b1;
    f := f || pg_temp.n_eq('f cancelled', (select coalesce(next_step, 'none') from public.coach_leads where id = l1), 'none');

    raise exception 'undo' using errcode = 'P0138';
  exception when sqlstate 'P0138' then
    perform pg_temp.n_admin();
  end;
  f := f || pg_temp.n_eq('g 138 is recorded', (select count(*)::text from public.migration_log where number = 138), '1');
  f := f || pg_temp.n_eq('z everything made is undone', (select count(*)::text from auth.users where email like 'lead-138-%'), '0');
  if cardinality(f) > 0 then
    raise exception E'138 FAILED (%):\n%', cardinality(f), array_to_string(f, E'\n');
  end if;
  raise notice '138 CHECKS PASSED';
end
$t$;

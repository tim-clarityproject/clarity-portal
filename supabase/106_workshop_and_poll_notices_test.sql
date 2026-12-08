-- =============================================================================
-- 106_workshop_and_poll_notices_test.sql
-- Checks supabase/migrations/106_workshop_and_poll_notices.sql. RUN ORDER: after 106 (twice is fine). Dry run only, on a
-- local stand-in. Everything it makes is undone at the end. Nothing is sent: the wake asks pg_net only when Vault has
-- the live address, and this test never adds it.
--
-- WHAT IT CHECKS (invented people: Dana in New York registers; Ola joins the waiting list)
--   a  someone registers on the public page with their own zone (the 5-argument workshop_register): their row keeps the
--      zone, one 'registered' notice is due at once; the waiting list's notice is 'waiting'
--   b  the coach pastes someone in, and gives Ola a place: each notice waits 15 seconds (the page's Undo)
--   c  moving the workshop: one 'moved' notice with the old times; changing only its title adds none
--   d  the guards: a device writing rows back from older copies keeps told_at, a registrant's zone, the workshop's
--      notice times and a poll person's asked_at
--   e  the open page: a place that is a link is never shown ('online' instead); cancelling it: one 'cancelled' notice,
--      the page says cancelled and refuses registration
--   f  Cancel my place by the person's own key: their place goes, the coach is told in the portal; a second press is
--      'already'; another key finds nothing
--   g  a poll: someone asked with an email makes an 'asked' notice; confirming a time as 'other' (nobody asked is a
--      client) makes 095's 'booked' notice, and deleting that call keeps who was asked in its snapshot
--   h  the server claims a workshop's notices together and finishes them; signed-in people can't claim, finish or
--      write them; the coach reads their own; invite_notices_ready() answers true
--   i  106 is recorded
-- It ends with 106 CHECKS PASSED, or stops with FAILED.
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
create or replace function pg_temp.n_anon() returns void language plpgsql as $f$
begin
  perform set_config('role', 'none', true);
  perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
  perform set_config('role', 'anon', true);
end $f$;
create or replace function pg_temp.n_server() returns void language plpgsql as $f$
begin
  perform set_config('role', 'none', true);
  perform set_config('request.jwt.claims', json_build_object('role', 'service_role')::text, true);
  perform set_config('role', 'service_role', true);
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
  coach_u uuid := gen_random_uuid(); other_u uuid := gen_random_uuid();
  coach_c uuid; other_c uuid;
  w uuid := gen_random_uuid(); pk uuid := gen_random_uuid();
  t0 timestamptz := date_trunc('hour', now()) + interval '10 days';
  dana uuid; ola uuid; pasted uuid := gen_random_uuid();
  dana_key uuid;
  poll uuid := gen_random_uuid(); opt uuid := gen_random_uuid(); hold uuid := gen_random_uuid(); person uuid := gen_random_uuid();
  n record;
  ids uuid[];
  got text;
begin
  begin
    perform pg_temp.n_admin();
    insert into auth.users (id, email, aud, role, email_confirmed_at) values
      (coach_u, 'notices-106-coach@example.invalid', 'authenticated', 'authenticated', now()),
      (other_u, 'notices-106-other@example.invalid', 'authenticated', 'authenticated', now());
    insert into public.coaches (user_id, role, display_first_name, full_name) values (coach_u, 'coach', 'Nia', 'Nia Invented') returning id into coach_c;
    insert into public.coaches (user_id, role, display_first_name, full_name) values (other_u, 'coach', 'Ola', 'Ola Invented') returning id into other_c;
    insert into public.workshops (id, coach_id, title, starts_at, ends_at, time_zone, place, capacity, page_key, registration_open)
    values (w, coach_c, 'Leading under pressure', t0, t0 + interval '3 hours', 'Europe/London', 'https://zoom.us/j/106106', 1, pk, true);

    -- a
    perform pg_temp.n_anon();
    got := public.workshop_register(pk, 'Dana Reyes', 'dana-106@example.invalid', '{}'::jsonb, 'America/New_York');
    f := f || pg_temp.n_eq('a registered', got, 'registered');
    got := public.workshop_register(pk, 'Ola Berg', 'ola-106@example.invalid', '{}'::jsonb, '+05:00');
    f := f || pg_temp.n_eq('a the waiting list (one place)', got, 'waiting');
    perform pg_temp.n_admin();
    select id, survey_key into dana, dana_key from public.workshop_attendees where workshop_id = w and email = 'dana-106@example.invalid';
    select id into ola from public.workshop_attendees where workshop_id = w and email = 'ola-106@example.invalid';
    f := f || pg_temp.n_eq('a Dana''s zone is kept', (select time_zone from public.workshop_attendees where id = dana), 'America/New_York');
    f := f || pg_temp.n_eq('a a zone that isn''t one is left out', (select coalesce(time_zone, 'none') from public.workshop_attendees where id = ola), 'none');
    select * into n from public.coach_invite_notices where attendee_id = dana;
    f := f || pg_temp.n_eq('a one notice, due at once', concat_ws(':', n.what, n.coach_id = coach_c, n.due_at <= now()), 'registered:t:t');
    f := f || pg_temp.n_eq('a the waiting list''s', (select string_agg(what, ',') from public.coach_invite_notices where attendee_id = ola), 'waiting');

    -- b
    perform pg_temp.n_as(coach_u);
    insert into public.workshop_attendees (id, workshop_id, name, email, status, source) values (pasted, w, 'Pat Invented', 'pat-106@example.invalid', 'waiting', 'pasted');
    update public.workshop_attendees set status = 'registered' where id = ola;
    perform pg_temp.n_admin();
    f := f || pg_temp.n_eq('b pasted: waits for the Undo', (select concat_ws(':', what, due_at > now() + interval '10 seconds') from public.coach_invite_notices where attendee_id = pasted), 'waiting:t');
    f := f || pg_temp.n_eq('b Ola given a place: registered, waits', (select concat_ws(':', what, due_at > now() + interval '10 seconds') from public.coach_invite_notices where attendee_id = ola and what = 'registered'), 'registered:t');

    -- c
    perform pg_temp.n_as(coach_u);
    update public.workshops set title = 'Leading under pressure, part 1' where id = w;
    f := f || pg_temp.n_eq('c a new title tells nobody', (select count(*)::text from public.coach_invite_notices where workshop_id = w and what = 'moved'), '0');
    update public.workshops set starts_at = t0 + interval '1 day', ends_at = t0 + interval '1 day 3 hours' where id = w;
    perform pg_temp.n_admin();
    f := f || pg_temp.n_eq('c moved, with the old times', (select concat_ws(':', count(*), min(was_starts_at) = t0, min(was_ends_at) = t0 + interval '3 hours') from public.coach_invite_notices where workshop_id = w and what = 'moved'), '1:t:t');

    -- d
    perform pg_temp.n_server();
    update public.workshop_attendees set told_at = now() where id = dana;
    update public.workshops set notice_starts_at = starts_at, notice_ends_at = ends_at where id = w;
    perform pg_temp.n_as(coach_u);
    update public.workshop_attendees set told_at = null, time_zone = null, attended = true where id = dana;
    update public.workshops set notice_starts_at = null, notice_ends_at = null, follow_up = 'Thank you' where id = w;
    perform pg_temp.n_admin();
    f := f || pg_temp.n_eq('d an older copy keeps told_at and the zone', (select concat_ws(':', attended, told_at is not null, time_zone) from public.workshop_attendees where id = dana), 't:t:America/New_York');
    f := f || pg_temp.n_eq('d ... and the workshop''s notice times', (select concat_ws(':', follow_up, notice_starts_at is not null, notice_ends_at is not null) from public.workshops where id = w), 'Thank you:t:t');

    -- e
    perform pg_temp.n_anon();
    f := f || pg_temp.n_eq('e the link stays off the open page', (select concat_ws(':', coalesce(public.workshop_page(pk) ->> 'place', 'none'), public.workshop_page(pk) ->> 'online', public.workshop_page(pk) ->> 'emails')), 'none:true:true');
    perform pg_temp.n_as(coach_u);
    update public.workshops set cancelled_at = now(), registration_open = false where id = w;
    perform pg_temp.n_admin();
    f := f || pg_temp.n_eq('e cancelled, with the times it had', (select concat_ws(':', count(*), min(was_starts_at) = t0 + interval '1 day') from public.coach_invite_notices where workshop_id = w and what = 'cancelled'), '1:t');
    perform pg_temp.n_anon();
    f := f || pg_temp.n_eq('e the page says so', concat_ws(':', public.workshop_page(pk) ->> 'cancelled', public.workshop_page(pk) ->> 'open'), 'true:false');
    f := f || pg_temp.n_eq('e and refuses registration', public.workshop_register(pk, 'Late Invented', 'late-106@example.invalid', '{}'::jsonb, 'Europe/London'), 'closed');
    perform pg_temp.n_admin();
    update public.workshops set cancelled_at = null, registration_open = true where id = w;

    -- f
    perform pg_temp.n_anon();
    f := f || pg_temp.n_eq('f the place, by its key', (public.workshop_place(dana_key) ->> 'status'), 'registered');
    f := f || pg_temp.n_eq('f Cancel my place', public.workshop_leave(dana_key), 'left');
    f := f || pg_temp.n_eq('f a second press', public.workshop_leave(dana_key), 'already');
    f := f || pg_temp.n_eq('f another key', public.workshop_leave(gen_random_uuid()), 'not_found');
    perform pg_temp.n_admin();
    f := f || pg_temp.n_eq('f the place is gone', (select status from public.workshop_attendees where id = dana), 'cancelled');
    f := f || pg_temp.n_eq('f the coach is told in the portal', (select count(*)::text from public.coach_notifications where coach_id = coach_c and title like 'Dana Reyes can no longer come to %'), '1');

    -- g
    perform pg_temp.n_as(coach_u);
    insert into public.coach_polls (id, coach_id, title, minutes, place_kind, time_zone, status) values (poll, coach_c, 'Board prep', 60, 'zoom', 'Europe/London', 'open');
    insert into public.coach_poll_options (id, poll_id, coach_id, starts_at, ends_at) values (opt, poll, coach_c, t0 + interval '2 days', t0 + interval '2 days 1 hour');
    insert into public.coach_cal_items (id, coach_id, kind, title, starts_at, ends_at, time_zone, poll_option_id) values (hold, coach_c, 'hold', 'Mia', t0 + interval '2 days', t0 + interval '2 days 1 hour', 'Europe/London', opt);
    insert into public.coach_poll_people (id, poll_id, coach_id, name, email, time_zone) values (person, poll, coach_c, 'Mia Hartley', 'mia-106@example.invalid', 'America/New_York');
    insert into public.coach_poll_people (poll_id, coach_id, name) values (poll, coach_c, 'No Email Invented');
    f := f || pg_temp.n_eq('g asked, with an email only', (select string_agg(what, ',') from public.coach_invite_notices where poll_id = poll), 'asked');
    -- Confirm, as confirmPollPlan saves it: the poll first, then its held time becomes the call.
    update public.coach_polls set status = 'confirmed', confirmed_option_id = opt, confirmed_item_id = hold where id = poll;
    update public.coach_cal_items set kind = 'other', title = 'Board prep', place_kind = 'zoom', poll_option_id = null where id = hold;
    perform pg_temp.n_admin();
    f := f || pg_temp.n_eq('g confirming makes 095''s booked notice', (select string_agg(what, ',') from public.coach_session_notices where item_id = hold), 'booked');
    perform pg_temp.n_as(coach_u);
    update public.coach_poll_people set asked_at = null, name = 'Mia H' where id = person;
    perform pg_temp.n_admin();
    perform pg_temp.n_server();
    update public.coach_poll_people set asked_at = now() where id = person;
    perform pg_temp.n_as(coach_u);
    update public.coach_poll_people set asked_at = null where id = person;
    perform pg_temp.n_admin();
    f := f || pg_temp.n_eq('d a poll person''s asked_at is kept', (select (asked_at is not null)::text from public.coach_poll_people where id = person), 'true');
    perform pg_temp.n_as(coach_u);
    delete from public.coach_cal_items where id = hold;
    perform pg_temp.n_admin();
    f := f || pg_temp.n_eq('g deleting the call keeps who was asked', (select snapshot #>> '{poll,people,0,email}' from public.coach_session_notices where item_id = hold and what = 'cancelled'), 'mia-106@example.invalid');

    -- h
    perform pg_temp.n_as(coach_u);
    f := f || pg_temp.n_eq('h a coach can''t claim', pg_temp.n_try('select public.invite_notices_claim(10)'), 'error 42501');
    f := f || pg_temp.n_eq('h ... or finish', pg_temp.n_try('select public.invite_notices_finish(''{}''::uuid[], false, null)'), 'error 42501');
    f := f || pg_temp.n_eq('h ... or write one', pg_temp.n_try(format('insert into public.coach_invite_notices (coach_id, what, workshop_id) values (%L, ''moved'', %L)', coach_c, w)), 'error 42501');
    f := f || pg_temp.n_eq('h the coach reads their own', (select (count(*) > 0)::text from public.coach_invite_notices), 'true');
    f := f || pg_temp.n_eq('h ready', public.invite_notices_ready()::text, 'true');
    perform pg_temp.n_as(other_u);
    f := f || pg_temp.n_eq('h another coach reads none', (select count(*)::text from public.coach_invite_notices where coach_id = coach_c), '0');
    perform pg_temp.n_admin();
    update public.coach_invite_notices set due_at = now() - interval '1 second' where workshop_id = w;
    perform pg_temp.n_server();
    select array_agg(x.id) into ids from public.invite_notices_claim(50) x;
    f := f || pg_temp.n_eq('h the workshop''s notices claimed together', (select count(*)::text from public.coach_invite_notices where id = any(ids) and workshop_id = w), (select count(*)::text from public.coach_invite_notices where workshop_id = w));
    perform public.invite_notices_finish(ids, false, '{"step":"done"}'::jsonb);
    f := f || pg_temp.n_eq('h finished', (select count(*)::text from public.coach_invite_notices where id = any(ids) and done_at is null), '0');

    raise exception 'undo' using errcode = 'P0106';
  exception when sqlstate 'P0106' then
    perform pg_temp.n_admin();
  end;
  f := f || pg_temp.n_eq('i 106 is recorded', (select count(*)::text from public.migration_log where number = 106), '1');
  f := f || pg_temp.n_eq('z everything made is undone', (select count(*)::text from auth.users where email like 'notices-106-%'), '0');
  if cardinality(f) > 0 then
    raise exception E'106 FAILED (%):\n%', cardinality(f), array_to_string(f, E'\n');
  end if;
  raise notice '106 CHECKS PASSED';
end
$t$;

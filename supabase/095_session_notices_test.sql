-- =============================================================================
-- 095_session_notices_test.sql
-- Checks supabase/migrations/095_session_notices.sql. RUN ORDER: after 095 (twice is fine). Dry run only, on a local
-- stand-in or the test project. Everything it makes is undone at the end. Nothing is sent: the wake asks pg_net only
-- when Vault has the live address, and this test never adds it.
--
-- WHAT IT CHECKS
--   a  the coach adds a client call still to come: one 'booked' notice, due 15 seconds later (the calendar's Undo)
--   b  moving it: one 'moved' notice with the old time; changing only its title adds none
--   c  a booking function's call (clarity.booking on) is due at once
--   d  the coach's own time, a past call and travel make no notice
--   e  the guard: a device writing the row back from an older copy keeps the Google event, the Zoom meeting and when
--      the client was told; the server writes them freely
--   f  deleting it: one 'cancelled' notice whose snapshot keeps the Google event, the Zoom meeting, the client's email
--      and the guests; unticking Tell (tell_client false) makes tell false
--   g  the server claims a call's notices together (a later change not yet due holds the call back), finishes them,
--      and a retry gives them back; signed-in people can't claim or finish
--   h  the coach reads their own notices and nobody else's; session_notices_ready() answers true when signed in
--   i  095 is recorded
-- It ends with 095 CHECKS PASSED, or stops with FAILED.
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
  p_sam uuid := gen_random_uuid();
  it uuid := gen_random_uuid(); it2 uuid := gen_random_uuid(); own uuid := gen_random_uuid(); past uuid := gen_random_uuid();
  t0 timestamptz := date_trunc('hour', now()) + interval '3 days';
  n record;
  ids uuid[];
  got integer;
begin
  begin
    perform pg_temp.n_admin();
    insert into auth.users (id, email, aud, role, email_confirmed_at) values
      (coach_u, 'notices-095-coach@example.invalid', 'authenticated', 'authenticated', now()),
      (other_u, 'notices-095-other@example.invalid', 'authenticated', 'authenticated', now());
    insert into public.coaches (user_id, role, display_first_name, full_name) values (coach_u, 'coach', 'Nia', 'Nia Invented') returning id into coach_c;
    insert into public.coaches (user_id, role, display_first_name, full_name) values (other_u, 'coach', 'Ola', 'Ola Invented') returning id into other_c;
    insert into public.client_profiles (id, coach_id, name, email, time_zone) values (p_sam, coach_c, 'Sam Invented', 'sam-095@example.invalid', 'America/New_York');

    -- a
    insert into public.coach_cal_items (id, coach_id, kind, title, starts_at, ends_at, time_zone, place_kind, profile_id)
    values (it, coach_c, 'client_call', 'Sam Invented', t0, t0 + interval '60 minutes', 'America/New_York', 'zoom', p_sam);
    select * into n from public.coach_session_notices where item_id = it;
    f := f || pg_temp.n_eq('a one booked notice', (select count(*)::text from public.coach_session_notices where item_id = it), '1');
    f := f || pg_temp.n_eq('a ... booked, to tell', concat_ws(':', n.what, n.tell), 'booked:t');
    f := f || pg_temp.n_eq('a ... due 15 seconds later', (n.due_at - now())::text, '00:00:15');

    -- b
    update public.coach_cal_items set starts_at = t0 + interval '1 day', ends_at = t0 + interval '1 day 60 minutes' where id = it;
    f := f || pg_temp.n_eq('b a moved notice with the old time', (select concat_ws(':', what, was_starts_at = t0) from public.coach_session_notices where item_id = it and what = 'moved'), 'moved:t');
    update public.coach_cal_items set title = 'Sam I.' where id = it;
    f := f || pg_temp.n_eq('b a title alone adds none', (select count(*)::text from public.coach_session_notices where item_id = it), '2');

    -- c
    perform set_config('clarity.booking', 'on', true);
    insert into public.coach_cal_items (id, coach_id, kind, title, starts_at, ends_at, time_zone, place_kind, profile_id)
    values (it2, coach_c, 'client_call', 'Sam Invented', t0 + interval '7 days', t0 + interval '7 days 30 minutes', 'America/New_York', 'zoom', p_sam);
    perform set_config('clarity.booking', '', true);
    f := f || pg_temp.n_eq('c a booking function''s call is due at once', (select (due_at = now())::text from public.coach_session_notices where item_id = it2), 'true');

    -- d
    insert into public.coach_cal_items (id, coach_id, kind, title, starts_at, ends_at, time_zone) values (own, coach_c, 'own_time', 'Writing', t0, t0 + interval '1 hour', 'Europe/London');
    insert into public.coach_cal_items (id, coach_id, kind, title, starts_at, ends_at, time_zone, profile_id) values (past, coach_c, 'client_call', 'Sam Invented', now() - interval '2 days', now() - interval '2 days' + interval '1 hour', 'Europe/London', p_sam);
    insert into public.coach_cal_items (coach_id, kind, title, starts_at, ends_at, time_zone, travel_for) values (coach_c, 'travel', 'Travel', t0 - interval '30 minutes', t0, 'Europe/London', it);
    f := f || pg_temp.n_eq('d own time, a past call and travel make none', (select count(*)::text from public.coach_session_notices where item_id in (own, past) or item_id in (select id from public.coach_cal_items where travel_for = it)), '0');

    -- e
    perform pg_temp.n_server();
    update public.coach_cal_items set google_event_id = 'evt095', google_etag = 'e1 p', meeting_id = '95095', meeting_link = 'https://zoom.us/j/95095', notice_starts_at = starts_at, notice_sent_at = now() where id = it;
    f := f || pg_temp.n_eq('e the server writes them', (select concat_ws(':', google_event_id, meeting_id, notice_starts_at = starts_at) from public.coach_cal_items where id = it), 'evt095:95095:t');
    perform pg_temp.n_as(coach_u);
    perform pg_temp.n_try(format('update public.coach_cal_items set google_event_id = null, google_etag = null, meeting_id = null, meeting_link = null, notice_starts_at = null, notice_sent_at = null, notes = %L where id = %L', 'From an older copy', it));
    perform pg_temp.n_admin();
    f := f || pg_temp.n_eq('e an older copy keeps them', (select concat_ws(':', notes, google_event_id, meeting_id, meeting_link, notice_starts_at is not null, notice_sent_at is not null) from public.coach_cal_items where id = it),
      'From an older copy:evt095:95095:https://zoom.us/j/95095:t:t');

    -- f
    insert into public.coach_cal_guests (item_id, coach_id, name, email) values (it, coach_c, 'Ann Guest', 'ann-095@example.invalid');
    update public.coach_cal_items set tell_client = false where id = it;
    delete from public.coach_cal_items where id = it;
    select * into n from public.coach_session_notices where item_id = it and what = 'cancelled';
    f := f || pg_temp.n_eq('f a cancelled notice, not to tell', concat_ws(':', n.what, n.tell), 'cancelled:f');
    f := f || pg_temp.n_eq('f ... keeping the event, the meeting, the client and the guests',
      concat_ws(':', n.snapshot ->> 'google_event_id', n.snapshot ->> 'meeting_id', n.snapshot #>> '{client,email}', n.snapshot #>> '{guests,0,email}', n.snapshot ->> 'notice_starts_at' is not null),
      'evt095:95095:sam-095@example.invalid:ann-095@example.invalid:t');

    -- g
    perform pg_temp.n_as(coach_u);
    f := f || pg_temp.n_eq('g a coach can''t claim', pg_temp.n_try('select public.session_notices_claim(10)'), 'error 42501');
    f := f || pg_temp.n_eq('g ... or finish', pg_temp.n_try('select public.session_notices_finish(''{}''::uuid[], false, null)'), 'error 42501');
    perform pg_temp.n_admin();
    -- A seeded database (seed part 6's calls) already has notices waiting: they're set aside as done here, inside this
    -- rolled-back test, so the claims below read only this test's two calls (C5-14, cycle 6).
    update public.coach_session_notices set done_at = now() where done_at is null and item_id is distinct from it and item_id is distinct from it2;
    -- it2 is due; the first call's last notice (the cancel) is due only in 15 seconds, so it waits.
    perform pg_temp.n_server();
    select array_agg(x.id) into ids from public.session_notices_claim(10) x;
    f := f || pg_temp.n_eq('g only the call that is due is claimed', (select string_agg(distinct item_id::text, ',') from public.coach_session_notices where id = any(ids)), it2::text);
    got := public.session_notices_finish(ids, true, '{"step":"retry"}'::jsonb);
    f := f || pg_temp.n_eq('g a retry gives it back', (select concat_ws(':', done_at is null, claimed_at is null, tries) from public.coach_session_notices where item_id = it2), 't:t:1');
    perform pg_temp.n_admin();
    update public.coach_session_notices set due_at = now() - interval '1 second' where item_id = it;
    perform pg_temp.n_server();
    select array_agg(x.id) into ids from public.session_notices_claim(10) x;
    f := f || pg_temp.n_eq('g all of a call''s notices are claimed together', (select count(*)::text from public.coach_session_notices where id = any(ids) and item_id = it), '3');
    got := public.session_notices_finish(ids, false, '{"step":"done"}'::jsonb);
    f := f || pg_temp.n_eq('g finished', (select count(*)::text from public.coach_session_notices where id = any(ids) and done_at is not null), cardinality(ids)::text);
    f := f || pg_temp.n_eq('g nothing more to claim', (select count(*)::text from public.session_notices_claim(10)), '0');

    -- h
    perform pg_temp.n_as(coach_u);
    f := f || pg_temp.n_eq('h the coach reads their own', (select (count(*) > 0)::text from public.coach_session_notices), 'true');
    f := f || pg_temp.n_eq('h ready', public.session_notices_ready()::text, 'true');
    perform pg_temp.n_as(other_u);
    f := f || pg_temp.n_eq('h another coach reads none', (select count(*)::text from public.coach_session_notices), '0');
    f := f || pg_temp.n_eq('h nobody writes them', pg_temp.n_try(format('insert into public.coach_session_notices (coach_id, item_id, what) values (%L, %L, ''booked'')', other_c, gen_random_uuid())), 'error 42501');

    raise exception 'undo' using errcode = 'P0095';
  exception when sqlstate 'P0095' then
    perform pg_temp.n_admin();
  end;
  f := f || pg_temp.n_eq('i 095 is recorded', (select count(*)::text from public.migration_log where number = 95), '1');
  f := f || pg_temp.n_eq('z everything made is undone', (select count(*)::text from auth.users where email like 'notices-095-%'), '0');
  if cardinality(f) > 0 then
    raise exception E'095 FAILED (%):\n%', cardinality(f), array_to_string(f, E'\n');
  end if;
  raise notice '095 CHECKS PASSED';
end
$t$;

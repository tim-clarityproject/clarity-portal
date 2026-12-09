-- =============================================================================
-- 147_fathom_choose_client_test.sql
-- Checks supabase/migrations/147_fathom_choose_client.sql. RUN ORDER: after 147 (twice is fine), then 080's two tests
-- again (080's matching still holds inside 147's fathom_take). Dry run only, on a local stand-in or the test project.
-- Everything it makes is undone at the end. Invented people only.
--
-- WHAT IT CHECKS (NEXT.md 8 Dec 16:40, items 1 to 3)
--   a  a call booked in the portal: its session, within 2 hours, by the invitee's email
--   b  a call only on the calendar with the client as a guest: matched (calendar), a held session made at the
--      recording's time and length, counted towards their engagement; nothing sent
--   c  no session, no calendar, the client's email from Fathom: matched (email)
--   d  a lead's email: kept as a call on the lead's timeline
--   e  no email and the client's name in the title: never matched by itself (waits)
--   f  the coach chooses the client (a review, a held session made); the next recording with the same title pattern
--      matches by itself (remembered); so does one with the same invitee email
--   g  a client with a session that day: choosing them joins it
--   h  Change: a matched recording moved to another client; the held session it made is deleted, a joined session
--      loses Fathom's draft; never once sent
--   i  two clients with the same first name in the title: waits; "It wasn't a client call" after Change: released,
--      then dismissed
--   j  another coach can't choose or release it
--   k  a second recording of a call whose summary is sent waits (never a second counted session by itself)
-- It ends with 147 CHECKS PASSED, or stops with FAILED.
-- =============================================================================
create or replace function pg_temp.f147_as(p uuid) returns void language plpgsql as $f$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  perform set_config('role', 'authenticated', true);
end $f$;
create or replace function pg_temp.f147_server() returns void language plpgsql as $f$
begin
  perform set_config('request.jwt.claims', json_build_object('role', 'service_role')::text, true);
  perform set_config('role', 'service_role', true);
end $f$;
create or replace function pg_temp.f147_admin() returns void language plpgsql as $f$
begin
  perform set_config('role', 'none', true);
  perform set_config('request.jwt.claims', '', true);
end $f$;
create or replace function pg_temp.f147_eq(p_name text, p_got text, p_want text) returns text[] language sql as $f$
  select case when p_got is distinct from p_want then array[format('%s: expected %s, got %s', p_name, p_want, coalesce(p_got, 'nothing'))] else '{}'::text[] end;
$f$;
create or replace function pg_temp.f147_meeting(p_id bigint, p_title text, p_start timestamptz, p_emails text[]) returns jsonb language sql as $f$
  select jsonb_build_object('recordingId', p_id, 'title', p_title, 'startsAt', p_start, 'endsAt', p_start + interval '58 minutes',
    'recorderEmail', 'coach-147@example.invalid',
    'invitees', coalesce((select jsonb_agg(jsonb_build_object('email', e, 'name', 'Someone')) from unnest(p_emails) e), '[]'::jsonb),
    'summary', 'We talked about the season ahead.', 'actions', jsonb_build_array(jsonb_build_object('text', 'Write the first week''s plan')));
$f$;

do $t$
declare
  f text[] := '{}';
  coach_u uuid := gen_random_uuid(); other_u uuid := gen_random_uuid();
  c uuid; c2 uuid;
  dan uuid := gen_random_uuid(); eddy uuid := gen_random_uuid(); priya uuid := gen_random_uuid();
  sam1 uuid := gen_random_uuid(); sam2 uuid := gen_random_uuid(); lead uuid := gen_random_uuid();
  eng uuid := gen_random_uuid(); item uuid := gen_random_uuid();
  sa uuid := gen_random_uuid(); sg uuid := gen_random_uuid();
  t0 timestamptz := date_trunc('hour', now()) - interval '3 days';
  r jsonb; rb uuid; re uuid; rf uuid; sb uuid; held_before int;
begin
  begin
    perform pg_temp.f147_admin();
    insert into auth.users (id, email, aud, role, email_confirmed_at) values
      (coach_u, 'coach-147@example.invalid', 'authenticated', 'authenticated', now()),
      (other_u, 'other-147@example.invalid', 'authenticated', 'authenticated', now());
    insert into public.coaches (user_id, role, display_first_name, email) values (coach_u, 'coach', 'Cory', 'coach-147@example.invalid') returning id into c;
    insert into public.coaches (user_id, role, display_first_name, email) values (other_u, 'coach', 'Odile', 'other-147@example.invalid') returning id into c2;
    insert into public.client_profiles (id, coach_id, name, email) values
      (dan, c, 'Dan Merrow', 'dan-147@example.invalid'), (eddy, c, 'Eddy Vantroy', 'eddy-147@example.invalid'),
      (priya, c, 'Priya Lund', null), (sam1, c, 'Sam Okoro', 'sam1-147@example.invalid'), (sam2, c, 'Sam Pell', 'sam2-147@example.invalid');
    insert into public.engagements (id, coach_id, profile_id, kind, name, status) values (eng, c, dan, 'pay_as_you_go', 'Per session', 'active');
    insert into public.coach_leads (id, coach_id, name, email) values (lead, c, 'Maren Holt', 'maren-147@example.invalid');
    -- a: a session booked in the portal for Eddy, 90 minutes before the recording
    insert into public.coach_sessions (id, coach_id, profile_id, kind, starts_at, minutes) values (sa, c, eddy, 'coaching', t0 - interval '90 minutes', 60);
    -- b: Dan's call only on the calendar (read back from Google), with him as a guest
    insert into public.coach_cal_items (id, coach_id, kind, title, starts_at, ends_at, time_zone) values (item, c, 'other', 'Dan & Tim - High-Performance Call 6', t0 + interval '1 day', t0 + interval '1 day' + interval '1 hour', 'Europe/London');
    insert into public.coach_cal_guests (item_id, coach_id, name, email) values (item, c, 'Dan', 'dan-147@example.invalid');
    -- and a neighbouring call 45 minutes later with Eddy: the nearer item decides
    insert into public.coach_cal_items (coach_id, kind, title, starts_at, ends_at, time_zone, profile_id) values (c, 'other', 'Eddy', t0 + interval '1 day' + interval '45 minutes', t0 + interval '1 day' + interval '105 minutes', 'Europe/London', eddy);

    -- a
    perform pg_temp.f147_server();
    r := public.fathom_take('msg_a_147', pg_temp.f147_meeting(147001, 'Coaching', t0, array['coach-147@example.invalid', 'eddy-147@example.invalid']));
    f := f || pg_temp.f147_eq('a the portal session within 2 hours', concat_ws(':', r ->> 'status', (r ->> 'session') = sa::text), 'attached:t');
    perform pg_temp.f147_admin();
    f := f || pg_temp.f147_eq('a matched by its session', (select concat_ws(':', matched_by, profile_id = eddy, made_session) from public.fathom_recordings where recording_id = 147001), 'session:t:f');

    -- b
    select sessions_held into held_before from public.engagements where id = eng;
    perform pg_temp.f147_server();
    r := public.fathom_take('msg_b_147', pg_temp.f147_meeting(147002, 'Dan & Tim - High-Performance Call 6', t0 + interval '1 day' + interval '2 minutes', '{}'));
    f := f || pg_temp.f147_eq('b the calendar call matches', concat_ws(':', r ->> 'status', r ->> 'matched_by'), 'attached:calendar');
    rb := (r ->> 'recording')::uuid;
    perform pg_temp.f147_admin();
    select session_id into sb from public.fathom_recordings where id = rb;
    f := f || pg_temp.f147_eq('b a held session for Dan at the recording''s time and length, on his engagement, nothing sent',
      (select concat_ws(':', s.profile_id = dan, s.starts_at = t0 + interval '1 day' + interval '2 minutes', s.minutes, s.kind, s.outcome, s.engagement_id = eng, s.summary_source, s.recap_sent_at is null)
         from public.coach_sessions s where s.id = sb), 't:t:60:coaching:held:t:fathom:t');
    f := f || pg_temp.f147_eq('b it counts towards his sessions', (select (sessions_held - held_before)::text from public.engagements where id = eng), '1');
    f := f || pg_temp.f147_eq('b made by matching', (select concat_ws(':', profile_id = dan, made_session) from public.fathom_recordings where id = rb), 't:t');

    -- c
    perform pg_temp.f147_server();
    r := public.fathom_take('msg_c_147', pg_temp.f147_meeting(147003, 'Leadership Check-In', t0 + interval '2 days', array['Eddy-147@example.invalid']));
    f := f || pg_temp.f147_eq('c the client''s email from Fathom', concat_ws(':', r ->> 'status', r ->> 'matched_by'), 'attached:email');

    -- d
    r := public.fathom_take('msg_d_147', pg_temp.f147_meeting(147004, 'Intro call', t0 + interval '2 days' + interval '3 hours', array['maren-147@example.invalid']));
    f := f || pg_temp.f147_eq('d a lead''s email', concat_ws(':', r ->> 'status', r ->> 'matched_by', (r ->> 'lead') = lead::text), 'attached:email:t');
    perform pg_temp.f147_admin();
    f := f || pg_temp.f147_eq('d a call on the lead''s timeline', (select concat_ws(':', kind, title, detail) from public.coach_lead_events where lead_id = lead and data ->> 'fathom' is not null), 'call:Intro call:We talked about the season ahead.');

    -- e
    perform pg_temp.f147_server();
    r := public.fathom_take('msg_e_147', pg_temp.f147_meeting(147005, 'Priya & Tim - Call 1', t0 + interval '4 days', '{}'));
    f := f || pg_temp.f147_eq('e a name alone waits', r ->> 'status', 'waiting');
    re := (r ->> 'recording')::uuid;

    -- f
    perform pg_temp.f147_as(coach_u);
    r := public.fathom_choose(re, p_profile => priya, p_kind => 'review');
    f := f || pg_temp.f147_eq('f the coach chooses Priya', r ->> 'status', 'attached');
    f := f || pg_temp.f147_eq('f a held review for Priya', (select concat_ws(':', s.profile_id = priya, s.kind, s.outcome) from public.coach_sessions s where s.id = (r ->> 'session')::uuid), 't:review:held');
    perform pg_temp.f147_admin();
    f := f || pg_temp.f147_eq('f remembered by title', (select count(*)::text from public.fathom_match_rules where coach_id = c and kind = 'title' and key = 'priya & tim' and profile_id = priya), '1');
    perform pg_temp.f147_server();
    r := public.fathom_take('msg_f2_147', pg_temp.f147_meeting(147006, 'Priya & Tim - Call 2', t0 + interval '5 days', '{}'));
    f := f || pg_temp.f147_eq('f the next with that title matches by itself', concat_ws(':', r ->> 'status', r ->> 'matched_by'), 'attached:remembered');
    perform pg_temp.f147_admin();
    f := f || pg_temp.f147_eq('f its client', (select (profile_id = priya)::text from public.fathom_recordings where recording_id = 147006), 'true');
    -- an email remembered: Priya's personal address on a recording Tim matched
    perform pg_temp.f147_server();
    r := public.fathom_take('msg_f3_147', pg_temp.f147_meeting(147007, 'Catch-up', t0 + interval '6 days', array['priya.home-147@example.invalid']));
    rf := (r ->> 'recording')::uuid;
    perform pg_temp.f147_as(coach_u);
    perform public.fathom_choose(rf, p_profile => priya, p_join => true);
    perform pg_temp.f147_server();
    r := public.fathom_take('msg_f4_147', pg_temp.f147_meeting(147008, 'Quick one', t0 + interval '7 days', array['priya.home-147@example.invalid']));
    -- 168 (cycle 28, NEXT.md 9 Dec 17:22 item 8): once it has run, only the visible "Remember <email> for Priya?" saves an
    -- email, so the next call from that address waits until the coach says so.
    if to_regprocedure('public._fathom_forget_coach_own(uuid)') is not null then
      f := f || pg_temp.f147_eq('f after 168 an email is never remembered by itself', r ->> 'status', 'waiting');
    else
      f := f || pg_temp.f147_eq('f the same invitee email matches by itself', concat_ws(':', r ->> 'status', r ->> 'matched_by'), 'attached:remembered');
    end if;

    -- g: a session that day for Sam Okoro; choosing him joins it
    perform pg_temp.f147_admin();
    insert into public.coach_sessions (id, coach_id, profile_id, kind, starts_at, minutes) values (sg, c, sam1, 'coaching', t0 + interval '8 days' + interval '4 hours', 60);
    perform pg_temp.f147_server();
    r := public.fathom_take('msg_g_147', pg_temp.f147_meeting(147009, 'Sam & Tim - Week 2', t0 + interval '8 days', '{}'));
    f := f || pg_temp.f147_eq('i two Sams in the title: waits', r ->> 'status', 'waiting');
    perform pg_temp.f147_as(coach_u);
    r := public.fathom_choose((r ->> 'recording')::uuid, p_profile => sam1, p_join => true);
    f := f || pg_temp.f147_eq('g choosing Sam joins his session that day', concat_ws(':', r ->> 'status', (r ->> 'session') = sg::text), 'attached:t');

    -- h: Change b's match from Dan to Eddy: Dan's held session goes
    r := public.fathom_choose(rb, p_profile => eddy, p_join => true);
    f := f || pg_temp.f147_eq('h changed to Eddy', r ->> 'status', 'attached');
    perform pg_temp.f147_admin();
    f := f || pg_temp.f147_eq('h the held session matching made is gone', (select count(*)::text from public.coach_sessions where id = sb), '0');
    f := f || pg_temp.f147_eq('h Dan''s count back as it was', (select (sessions_held - held_before)::text from public.engagements where id = eng), '0');
    -- and the joined one (Sam's) moved to Priya: Sam's session keeps itself, without Fathom's draft
    perform pg_temp.f147_as(coach_u);
    r := public.fathom_choose((select id from public.fathom_recordings where recording_id = 147009), p_profile => priya, p_join => false, p_kind => 'coaching');
    perform pg_temp.f147_admin();
    f := f || pg_temp.f147_eq('h a joined session loses only Fathom''s draft', (select concat_ws(':', count(*), bool_and(recap is null), bool_and(summary_source is null), bool_and(outcome is null),
        (select count(*) from public.coach_session_actions a where a.session_id = sg)) from public.coach_sessions where id = sg), '1:t:t:t:0');
    -- never once sent
    perform pg_temp.f147_as(coach_u);
    perform public.session_send_recap((select session_id from public.fathom_recordings where recording_id = 147009), 'We talked about the season ahead.');
    f := f || pg_temp.f147_eq('h a sent one can''t change', public.fathom_choose((select id from public.fathom_recordings where recording_id = 147009), p_profile => dan, p_join => true) ->> 'status', 'sent');

    -- k: a second recording of a call whose summary is sent never makes a second, counted session by itself
    perform pg_temp.f147_server();
    r := public.fathom_take('msg_k_147', pg_temp.f147_meeting(147011, 'Priya & Tim - Call 9', t0 + interval '8 days' + interval '10 minutes', '{}'));
    f := f || pg_temp.f147_eq('k a second recording of a sent call waits', r ->> 'status', 'waiting');
    perform pg_temp.f147_as(coach_u);

    -- i: "It wasn't a client call" after Change: released, then dismissed
    f := f || pg_temp.f147_eq('i released', public.fathom_release(rb), 'waiting');
    f := f || pg_temp.f147_eq('i then dismissed', public.fathom_dismiss(rb), 'dismissed');

    -- j
    perform pg_temp.f147_as(other_u);
    f := f || pg_temp.f147_eq('j another coach can''t choose', public.fathom_choose(re, p_profile => priya) ->> 'status', 'not_found');
    f := f || pg_temp.f147_eq('j nor release', public.fathom_release(re), 'not_found');
    f := f || pg_temp.f147_eq('j nor read the rules', has_table_privilege('authenticated', 'public.fathom_match_rules', 'select')::text, 'false');

    raise exception 'undo' using errcode = 'P0147';
  exception
    when sqlstate 'P0147' then perform pg_temp.f147_admin();
    when insufficient_privilege then
      perform pg_temp.f147_admin();
      f := f || array['the rules table is refused to a coach, as it should be: ' || sqlerrm];
  end;
  f := f || pg_temp.f147_eq('z 147 is recorded', (select count(*)::text from public.migration_log where number = 147), '1');
  f := f || pg_temp.f147_eq('z everything made is undone', (select count(*)::text from auth.users where email like '%-147@example.invalid'), '0');
  if cardinality(f) > 0 then
    raise exception E'147 FAILED (%):\n%', cardinality(f), array_to_string(f, E'\n');
  end if;
  raise notice '147 CHECKS PASSED';
end
$t$;

-- =============================================================================
-- 080_fathom_summaries_test.sql
-- Checks supabase/migrations/080_fathom_summaries.sql. RUN ORDER: after 080 (twice is fine), then
-- 080_fathom_summaries_breakit_test.sql. Dry run only, on a local stand-in or the test project. Everything it makes is
-- undone at the end.
--
-- WHAT IT CHECKS
--   a  one client, one session within 45 minutes: attached; the draft holds the summary, the actions to send (This week),
--      Summary ready, the session marked as having happened; nothing sent
--   b  the same delivery again, or the same recording under another id: nothing more
--   c  a recorder who is no coach: kept nowhere
--   d  two sessions that match, or none: waiting; the coach picks one (attached), or dismisses one (no words kept)
--   e  a group session: matched by a member's email
--   f  sent: the client reads the summary and its actions; Did it happen? from the client and from the coach
--   g  the summary link finds a group's summary for each member
--   h  080 is recorded
-- It ends with 080 CHECKS PASSED, or stops with FAILED.
-- =============================================================================
create or replace function pg_temp.f80_as(p uuid, p_aal text default 'aal2') returns void language plpgsql as $f$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p, 'role', 'authenticated', 'aal', p_aal)::text, true);
  perform set_config('role', 'authenticated', true);
end $f$;
create or replace function pg_temp.f80_server() returns void language plpgsql as $f$
begin
  perform set_config('request.jwt.claims', json_build_object('role', 'service_role')::text, true);
  perform set_config('role', 'service_role', true);
end $f$;
create or replace function pg_temp.f80_admin() returns void language plpgsql as $f$
begin
  perform set_config('role', 'none', true);
  perform set_config('request.jwt.claims', '', true);
end $f$;
create or replace function pg_temp.f80_eq(p_name text, p_got text, p_want text) returns text[] language sql as $f$
  select case when p_got is distinct from p_want then array[format('%s: expected %s, got %s', p_name, p_want, coalesce(p_got, 'nothing'))] else '{}'::text[] end;
$f$;
-- A meeting as the Edge Function hands it on.
create or replace function pg_temp.f80_meeting(p_id bigint, p_start timestamptz, p_emails text[]) returns jsonb language sql as $f$
  select jsonb_build_object('recordingId', p_id, 'title', 'Coaching', 'startsAt', p_start, 'endsAt', p_start + interval '1 hour',
    'recorderEmail', 'COACH-080@example.invalid',
    'invitees', (select jsonb_agg(jsonb_build_object('email', e, 'name', 'Someone')) from unnest(p_emails) e),
    'summary', 'We talked about the board meeting.', 'actions', jsonb_build_array(jsonb_build_object('text', 'Send the board pack early'), jsonb_build_object('text', 'Book the offsite')),
    'shareUrl', 'https://fathom.video/share/abc');
$f$;

do $t$
declare
  f text[] := '{}';
  coach_u uuid := gen_random_uuid(); sam_u uuid := gen_random_uuid(); ann_u uuid := gen_random_uuid();
  c uuid; sam uuid := gen_random_uuid(); ann uuid := gen_random_uuid(); g uuid := gen_random_uuid();
  s1 uuid := gen_random_uuid(); s2 uuid := gen_random_uuid(); s3 uuid := gen_random_uuid(); sg uuid := gen_random_uuid();
  t0 timestamptz := date_trunc('hour', now()) - interval '2 days';
  r jsonb; rec uuid; act uuid; tok text;
begin
  begin
    perform pg_temp.f80_admin();
    insert into auth.users (id, email, aud, role, email_confirmed_at) values
      (coach_u, 'coach-080@example.invalid', 'authenticated', 'authenticated', now()),
      (sam_u, 'sam-080@example.invalid', 'authenticated', 'authenticated', now()),
      (ann_u, 'ann-080@example.invalid', 'authenticated', 'authenticated', now());
    insert into public.coaches (user_id, role, display_first_name, email) values (coach_u, 'coach', 'Cory', 'coach-080@example.invalid') returning id into c;
    insert into public.client_profiles (id, coach_id, name, email) values (sam, c, 'Sam F080', 'sam-080@example.invalid'), (ann, c, 'Ann F080', 'ann-080@example.invalid');
    perform set_config('clarity.linking', 'on', true);
    update public.client_profiles set user_id = sam_u where id = sam;
    update public.client_profiles set user_id = ann_u where id = ann;
    perform set_config('clarity.linking', '', true);
    insert into public.coach_sessions (id, coach_id, profile_id, kind, starts_at, minutes) values
      (s1, c, sam, 'coaching', t0, 60),
      (s2, c, ann, 'coaching', t0 + interval '1 day', 60),
      (s3, c, ann, 'coaching', t0 + interval '1 day' + interval '20 minutes', 60);
    insert into public.coach_groups (id, coach_id, name) values (g, c, 'Board team F080');
    insert into public.coach_group_members (group_id, profile_id, name, email) values (g, sam, 'Sam F080', 'sam-080@example.invalid'), (g, ann, 'Ann F080', 'ann-080@example.invalid');
    insert into public.coach_sessions (id, coach_id, group_id, kind, starts_at, minutes) values (sg, c, g, 'group', t0 - interval '3 days', 90);

    -- a
    perform pg_temp.f80_server();
    r := public.fathom_take('msg_a_080', pg_temp.f80_meeting(808001, t0 + interval '3 minutes', array['coach-080@example.invalid', 'SAM-080@example.invalid']));
    f := f || pg_temp.f80_eq('a attached to the one session', concat_ws(':', r ->> 'status', (r ->> 'session') = s1::text), 'attached:t');
    perform pg_temp.f80_admin();
    f := f || pg_temp.f80_eq('a the draft holds the summary, Summary ready, happened, nothing sent',
      (select concat_ws(':', recap, summary_ready_at is not null, summary_source, outcome, recap_sent_at is null) from public.coach_sessions where id = s1),
      'We talked about the board meeting.:t:fathom:held:t');
    f := f || pg_temp.f80_eq('a the actions to send, This week, from Fathom',
      (select string_agg(concat_ws('|', title, send, goes_to, from_fathom), ',' order by position) from public.coach_session_actions where session_id = s1),
      'Send the board pack early|t|week|t,Book the offsite|t|week|t');

    -- b
    perform pg_temp.f80_server();
    f := f || pg_temp.f80_eq('b the same delivery again', public.fathom_take('msg_a_080', pg_temp.f80_meeting(808001, t0, array['sam-080@example.invalid'])) ->> 'status', 'duplicate');
    f := f || pg_temp.f80_eq('b the same recording under another id', public.fathom_take('msg_a2_080', pg_temp.f80_meeting(808001, t0, array['sam-080@example.invalid'])) ->> 'status', 'duplicate');
    perform pg_temp.f80_admin();
    f := f || pg_temp.f80_eq('b still two actions', (select count(*)::text from public.coach_session_actions where session_id = s1), '2');

    -- c
    perform pg_temp.f80_server();
    f := f || pg_temp.f80_eq('c no coach recorded it', public.fathom_take('msg_c_080', pg_temp.f80_meeting(808003, t0, array['sam-080@example.invalid']) || '{"recorderEmail":"stranger@example.invalid"}') ->> 'status', 'no_coach');
    perform pg_temp.f80_admin();
    f := f || pg_temp.f80_eq('c kept nowhere', (select count(*)::text from public.fathom_recordings where recording_id = 808003), '0');

    -- d: two of Ann's sessions within 45 minutes, then a call with nobody
    perform pg_temp.f80_server();
    r := public.fathom_take('msg_d_080', pg_temp.f80_meeting(808004, t0 + interval '1 day' + interval '10 minutes', array['ann-080@example.invalid']));
    f := f || pg_temp.f80_eq('d two match: it waits', concat_ws(':', r ->> 'status', r ->> 'matches'), 'waiting:2');
    rec := (r ->> 'recording')::uuid;
    r := public.fathom_take('msg_e_080', pg_temp.f80_meeting(808005, t0 + interval '5 days', array['colleague@example.invalid']));
    f := f || pg_temp.f80_eq('d none match: it waits', concat_ws(':', r ->> 'status', r ->> 'matches'), 'waiting:0');
    perform pg_temp.f80_as(coach_u);
    f := f || pg_temp.f80_eq('d the coach sees both waiting', (select count(*)::text from public.fathom_recordings where status = 'waiting'), '2');
    f := f || pg_temp.f80_eq('d the coach picks a session', public.fathom_attach(rec, s3), 'attached');
    f := f || pg_temp.f80_eq('d and dismisses the other', public.fathom_dismiss((r ->> 'recording')::uuid), 'dismissed');
    perform pg_temp.f80_admin();
    f := f || pg_temp.f80_eq('d the picked session holds the draft', (select concat_ws(':', summary_source, recap) from public.coach_sessions where id = s3), 'fathom:We talked about the board meeting.');
    f := f || pg_temp.f80_eq('d a dismissed one keeps no words', (select concat_ws(':', status, title, summary, jsonb_array_length(actions), jsonb_array_length(invitees)) from public.fathom_recordings where id = (r ->> 'recording')::uuid), 'dismissed:::0:0');

    -- e: the group session, matched by a member
    perform pg_temp.f80_server();
    r := public.fathom_take('msg_g_080', pg_temp.f80_meeting(808006, t0 - interval '3 days' + interval '5 minutes', array['ann-080@example.invalid', 'sam-080@example.invalid']));
    f := f || pg_temp.f80_eq('e a group session by its members', concat_ws(':', r ->> 'status', (r ->> 'session') = sg::text), 'attached:t');

    -- f: sent (as session_send_recap does), then read and answered
    perform pg_temp.f80_as(coach_u);
    f := f || pg_temp.f80_eq('f sent', public.session_send_recap(s1, 'We talked about the board meeting.'), 'sent');
    perform pg_temp.f80_as(sam_u, 'aal1');
    f := f || pg_temp.f80_eq('f the client reads the summary and its actions',
      (select concat_ws(':', recap, jsonb_array_length(actions)) from public.my_session_recaps() where session_id = s1), 'We talked about the board meeting.:2');
    select (a ->> 'id')::uuid into act from public.my_session_recaps() x, jsonb_array_elements(x.actions) a where x.session_id = s1 limit 1;
    perform public.my_session_action_happened(act, 'partly');
    perform pg_temp.f80_admin();
    f := f || pg_temp.f80_eq('f the client says Partly', (select concat_ws(':', happened, happened_by) from public.coach_session_actions where id = act), 'partly:client');
    perform pg_temp.f80_as(coach_u);
    perform public.session_action_happened(act, 'yes');
    f := f || pg_temp.f80_eq('f the coach says Yes', (select concat_ws(':', happened, happened_by) from public.coach_session_actions where id = act), 'yes:coach');

    -- g: the group's summary on Ann's summary link
    perform public.session_send_recap(sg, 'We talked about the board meeting.');
    perform pg_temp.f80_server();
    tok := public.link_make_for(c, ann, 'summary', null) ->> 'token';
    perform pg_temp.f80_admin();
    f := f || pg_temp.f80_eq('g a member''s summary link finds the group''s summary',
      (select ((public.link_open(tok) -> 'summary' ->> 'id') = sg::text)::text), 'true');

    -- h: in the group's session, each member's commitments are their own (the functionality tester, 2 Dec)
    perform pg_temp.f80_as(ann_u, 'aal1');
    select (a ->> 'id')::uuid into act from public.my_session_recaps() x, jsonb_array_elements(x.actions) a where x.session_id = sg limit 1;
    perform public.my_session_action(act, true, true);
    perform public.my_session_action_happened(act, 'no');
    f := f || pg_temp.f80_eq('h Ann''s own: done, placed, No',
      (select concat_ws(':', a ->> 'done', a ->> 'placed', a ->> 'happened') from public.my_session_recaps() x, jsonb_array_elements(x.actions) a where x.session_id = sg and (a ->> 'id')::uuid = act), 'true:true:no');
    perform pg_temp.f80_as(sam_u, 'aal1');
    f := f || pg_temp.f80_eq('h Sam''s copy is untouched',
      (select concat_ws(':', a ->> 'done', a ->> 'placed', coalesce(a ->> 'happened', '-')) from public.my_session_recaps() x, jsonb_array_elements(x.actions) a where x.session_id = sg and (a ->> 'id')::uuid = act), 'false:false:-');
    perform pg_temp.f80_admin();
    f := f || pg_temp.f80_eq('h the shared action itself is untouched', (select concat_ws(':', done_at is null, placed_at is null, happened is null) from public.coach_session_actions where id = act), 't:t:t');
    f := f || pg_temp.f80_eq('h Ann''s link shows her own answer', (select a ->> 'happened' from jsonb_array_elements(public.link_open(tok) -> 'summary' -> 'actions') a limit 1), 'no');
    perform pg_temp.f80_as(coach_u);
    f := f || pg_temp.f80_eq('h the coach reads each member''s answer', (select string_agg(happened, ',') from public.coach_session_action_people where action_id = act), 'no');

    -- i: an action Fathom gave the coach comes unticked
    perform pg_temp.f80_admin();
    insert into public.coach_sessions (id, coach_id, profile_id, kind, starts_at, minutes) values (gen_random_uuid(), c, sam, 'coaching', t0 + interval '9 days', 60);
    perform pg_temp.f80_server();
    r := public.fathom_take('msg_i_080', pg_temp.f80_meeting(808009, t0 + interval '9 days', array['sam-080@example.invalid'])
      || jsonb_build_object('actions', jsonb_build_array(jsonb_build_object('text', 'Send Sam the article', 'assigneeEmail', 'Coach-080@example.invalid'), jsonb_build_object('text', 'Draft the plan', 'assigneeEmail', 'sam-080@example.invalid'))));
    perform pg_temp.f80_admin();
    f := f || pg_temp.f80_eq('i the coach''s own item is unticked, the client''s ticked',
      (select string_agg(concat_ws('|', title, send), ',' order by position) from public.coach_session_actions where session_id = (r ->> 'session')::uuid), 'Send Sam the article|f,Draft the plan|t');

    raise exception 'undo' using errcode = 'P0080';
  exception when sqlstate 'P0080' then
    perform pg_temp.f80_admin();
  end;
  f := f || pg_temp.f80_eq('h 080 is recorded', (select count(*)::text from public.migration_log where number = 80), '1');
  f := f || pg_temp.f80_eq('z everything made is undone', (select count(*)::text from auth.users where email like '%-080@example.invalid'), '0');
  if cardinality(f) > 0 then
    raise exception E'080 FAILED (%):\n%', cardinality(f), array_to_string(f, E'\n');
  end if;
  raise notice '080 CHECKS PASSED';
end
$t$;

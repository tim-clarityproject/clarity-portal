-- =============================================================================
-- 080_fathom_summaries_breakit_test.sql
-- Tries to break supabase/migrations/080_fathom_summaries.sql. RUN ORDER: after 080 and its own test. Dry run only, on
-- a local stand-in or the test project. Everything it makes is undone at the end.
--
-- WHAT IT TRIES
--   a  fathom_take by a client, another coach, a coach, or anyone signed out
--   b  a forged, oversized or odd meeting: a huge webhook id, no recording id, text for a number, 100 actions, 100
--      invitees, a summary past 20,000 characters, a share link that isn't Fathom's
--   c  another coach reading, attaching or dismissing a coach's recording; a coach attaching to another's session;
--      a coach without the 6-digit code
--   d  a sent summary changed by a late delivery
--   e  Did it happen? with a wrong answer, on another person's action, on an unsent action; a sponsor or another
--      client reading a summary
--   f  the recordings table written straight
-- It ends with 080 BREAK-IT CHECKS PASSED, or stops with FAILED.
-- =============================================================================
create or replace function pg_temp.k80_as(p uuid, p_aal text default 'aal2') returns void language plpgsql as $f$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p, 'role', 'authenticated', 'aal', p_aal)::text, true);
  perform set_config('role', 'authenticated', true);
end $f$;
create or replace function pg_temp.k80_anon() returns void language plpgsql as $f$
begin
  perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
  perform set_config('role', 'anon', true);
end $f$;
create or replace function pg_temp.k80_server() returns void language plpgsql as $f$
begin
  perform set_config('request.jwt.claims', json_build_object('role', 'service_role')::text, true);
  perform set_config('role', 'service_role', true);
end $f$;
create or replace function pg_temp.k80_admin() returns void language plpgsql as $f$
begin
  perform set_config('role', 'none', true);
  perform set_config('request.jwt.claims', '', true);
end $f$;
create or replace function pg_temp.k80_try(p_sql text) returns text language plpgsql as $f$
declare v text;
begin
  execute p_sql into v;
  return coalesce(v, 'null');
exception when others then
  return 'error ' || sqlstate;
end $f$;
create or replace function pg_temp.k80_rows(p_sql text) returns text language plpgsql as $f$
declare n bigint;
begin
  execute p_sql;
  get diagnostics n = row_count;
  return n::text;
exception when others then
  return 'error ' || sqlstate;
end $f$;
create or replace function pg_temp.k80_none(p text) returns text language sql as $f$
  select case when p = '0' or p = 'null' or p like 'error %' then 'nothing' else p end;
$f$;
create or replace function pg_temp.k80_eq(p_name text, p_got text, p_want text) returns text[] language sql as $f$
  select case when p_got is distinct from p_want then array[format('%s: expected %s, got %s', p_name, p_want, coalesce(p_got, 'nothing'))] else '{}'::text[] end;
$f$;

do $t$
declare
  f text[] := '{}';
  coach_u uuid := gen_random_uuid(); other_u uuid := gen_random_uuid(); sam_u uuid := gen_random_uuid(); eve_u uuid := gen_random_uuid();
  c uuid; o uuid; sam uuid := gen_random_uuid(); eve uuid := gen_random_uuid();
  s1 uuid := gen_random_uuid(); so uuid := gen_random_uuid();
  t0 timestamptz := date_trunc('hour', now()) - interval '2 days';
  r jsonb; rec uuid; act uuid; big jsonb;
  meet jsonb;
begin
  begin
    perform pg_temp.k80_admin();
    insert into auth.users (id, email, aud, role, email_confirmed_at) values
      (coach_u, 'coach-080b@example.invalid', 'authenticated', 'authenticated', now()),
      (other_u, 'other-080b@example.invalid', 'authenticated', 'authenticated', now()),
      (sam_u, 'sam-080b@example.invalid', 'authenticated', 'authenticated', now()),
      (eve_u, 'eve-080b@example.invalid', 'authenticated', 'authenticated', now());
    insert into public.coaches (user_id, role, display_first_name, email) values (coach_u, 'coach', 'Cory', 'coach-080b@example.invalid') returning id into c;
    insert into public.coaches (user_id, role, display_first_name, email) values (other_u, 'coach', 'Olly', 'other-080b@example.invalid') returning id into o;
    insert into public.client_profiles (id, coach_id, name, email) values (sam, c, 'Sam K080', 'sam-080b@example.invalid'), (eve, o, 'Eve K080', 'eve-080b@example.invalid');
    perform set_config('clarity.linking', 'on', true);
    update public.client_profiles set user_id = sam_u where id = sam;
    update public.client_profiles set user_id = eve_u where id = eve;
    perform set_config('clarity.linking', '', true);
    insert into public.coach_sessions (id, coach_id, profile_id, kind, starts_at, minutes) values (s1, c, sam, 'coaching', t0, 60), (so, o, eve, 'coaching', t0, 60);
    meet := jsonb_build_object('recordingId', 818001, 'title', 'Coaching', 'startsAt', t0, 'recorderEmail', 'coach-080b@example.invalid',
      'invitees', jsonb_build_array(jsonb_build_object('email', 'sam-080b@example.invalid')), 'summary', 'Board.', 'actions', jsonb_build_array(jsonb_build_object('text', 'Do it')));

    -- a
    perform pg_temp.k80_as(sam_u, 'aal1');
    f := f || pg_temp.k80_eq('a a client can''t hand in a recording', pg_temp.k80_try(format('select public.fathom_take(%L, %L::jsonb)::text', 'x1', meet)), 'error 42501');
    perform pg_temp.k80_as(coach_u);
    f := f || pg_temp.k80_eq('a nor a coach', pg_temp.k80_try(format('select public.fathom_take(%L, %L::jsonb)::text', 'x2', meet)), 'error 42501');
    perform pg_temp.k80_anon();
    f := f || pg_temp.k80_eq('a nor anyone signed out', pg_temp.k80_try(format('select public.fathom_take(%L, %L::jsonb)::text', 'x3', meet)), 'error 42501');

    -- b
    perform pg_temp.k80_server();
    f := f || pg_temp.k80_eq('b a webhook id past 200 characters', public.fathom_take(repeat('w', 201), meet) ->> 'status', 'refused');
    f := f || pg_temp.k80_eq('b no recording id', public.fathom_take('b2', meet - 'recordingId') ->> 'status', 'refused');
    f := f || pg_temp.k80_eq('b words for a recording id', public.fathom_take('b3', meet || '{"recordingId":"twelve"}') ->> 'status', 'refused');
    f := f || pg_temp.k80_eq('b not an object', public.fathom_take('b4', '[1,2]'::jsonb) ->> 'status', 'refused');
    big := meet || jsonb_build_object('recordingId', 818002, 'startsAt', t0 + interval '9 days',
      'actions', (select jsonb_agg(jsonb_build_object('text', 'Act ' || g)) from generate_series(1, 100) g),
      'invitees', (select jsonb_agg(jsonb_build_object('email', 'p' || g || '@example.invalid')) from generate_series(1, 100) g),
      'summary', repeat('s', 30000), 'shareUrl', 'https://evil.example/fathom', 'title', repeat('t', 500));
    f := f || pg_temp.k80_eq('b an oversized meeting is cut to size', public.fathom_take('b5', big) ->> 'status', 'waiting');
    perform pg_temp.k80_admin();
    f := f || pg_temp.k80_eq('b 40 actions, 50 invitees, 20,000 characters, 200 title, no outside link',
      (select concat_ws(':', jsonb_array_length(actions), jsonb_array_length(invitees), char_length(summary), char_length(title), coalesce(share_url, '-')) from public.fathom_recordings where recording_id = 818002),
      '40:50:20000:200:-');

    -- c
    perform pg_temp.k80_server();
    r := public.fathom_take('c1', meet || '{"recordingId": 818003, "invitees": []}');
    rec := (r ->> 'recording')::uuid;
    perform pg_temp.k80_as(other_u);
    f := f || pg_temp.k80_eq('c another coach reads none of it', (select count(*)::text from public.fathom_recordings where coach_id = c), '0');
    f := f || pg_temp.k80_eq('c nor attaches it', public.fathom_attach(rec, so), 'not_found');
    f := f || pg_temp.k80_eq('c nor dismisses it', public.fathom_dismiss(rec), 'not_found');
    perform pg_temp.k80_as(coach_u);
    f := f || pg_temp.k80_eq('c a coach can''t attach to another''s session', public.fathom_attach(rec, so), 'not_found');
    perform pg_temp.k80_as(coach_u, 'aal1');
    f := f || pg_temp.k80_eq('c without the code: nothing read', (select count(*)::text from public.fathom_recordings), '0');
    f := f || pg_temp.k80_eq('c without the code: nothing attached', pg_temp.k80_try(format('select public.fathom_attach(%L, %L)', rec, s1)), 'error 42501');

    -- d: attached, sent, then a late delivery of another recording at the same time
    perform pg_temp.k80_as(coach_u);
    f := f || pg_temp.k80_eq('d attached', public.fathom_attach(rec, s1), 'attached');
    f := f || pg_temp.k80_eq('d sent', public.session_send_recap(s1, 'Board.'), 'sent');
    perform pg_temp.k80_server();
    r := public.fathom_take('d2', meet || jsonb_build_object('recordingId', 818004, 'summary', 'A late, different summary.'));
    f := f || pg_temp.k80_eq('d a late delivery never changes a sent summary', concat_ws(':', r ->> 'status', (select recap from public.coach_sessions where id = s1)), 'waiting:Board.');

    -- e
    perform pg_temp.k80_admin();
    select id into act from public.coach_session_actions where session_id = s1 and send limit 1;
    perform pg_temp.k80_as(sam_u, 'aal1');
    f := f || pg_temp.k80_eq('e a wrong answer', pg_temp.k80_try(format('select public.my_session_action_happened(%L, %L)::text', act, 'maybe')), 'error 22023');
    perform pg_temp.k80_as(eve_u, 'aal1');
    f := f || pg_temp.k80_eq('e another client can''t answer for it', pg_temp.k80_try(format('select public.my_session_action_happened(%L, %L)::text', act, 'yes')), 'error 42501');
    f := f || pg_temp.k80_eq('e nor read the summary', (select count(*)::text from public.my_session_recaps() where session_id = s1), '0');
    perform pg_temp.k80_as(other_u);
    f := f || pg_temp.k80_eq('e another coach can''t answer for it', pg_temp.k80_try(format('select public.session_action_happened(%L, %L)::text', act, 'yes')), 'error 42501');
    perform pg_temp.k80_as(sam_u, 'aal1');
    perform public.my_session_action(act, true, true);
    f := f || pg_temp.k80_eq('e a client reads no member''s row straight', (select count(*)::text from public.coach_session_action_people), '0');
    perform pg_temp.k80_as(coach_u, 'aal1');
    f := f || pg_temp.k80_eq('e nor a coach without the code', (select count(*)::text from public.coach_session_action_people), '0');
    perform pg_temp.k80_as(other_u);
    f := f || pg_temp.k80_eq('e nor another coach', (select count(*)::text from public.coach_session_action_people), '0');
    perform pg_temp.k80_as(sam_u, 'aal1');
    f := f || pg_temp.k80_eq('e nor writes one', pg_temp.k80_none(pg_temp.k80_rows(format('update public.coach_session_action_people set happened = %L', 'yes'))), 'nothing');
    perform pg_temp.k80_anon();
    f := f || pg_temp.k80_eq('e nobody signed out reads it', pg_temp.k80_none(pg_temp.k80_rows('select * from public.coach_session_actions')), 'nothing');

    -- f
    perform pg_temp.k80_as(coach_u);
    f := f || pg_temp.k80_eq('f the coach can''t write the recordings straight', pg_temp.k80_none(pg_temp.k80_rows(format('update public.fathom_recordings set summary = %L', 'x'))), 'nothing');
    f := f || pg_temp.k80_eq('f nor add one', pg_temp.k80_none(pg_temp.k80_rows(format('insert into public.fathom_recordings (coach_id, webhook_id, recording_id) values (%L, %L, 1)', c, 'f1'))), 'nothing');

    -- g: what the break-it tester found (2 Dec)
    perform pg_temp.k80_server();
    f := f || pg_temp.k80_eq('g an empty recorder email belongs to no coach', public.fathom_take('g1', meet || '{"recordingId": 818010, "recorderEmail": ""}') ->> 'status', 'no_coach');
    f := f || pg_temp.k80_eq('g nor a missing one', public.fathom_take('g2', (meet - 'recorderEmail') || '{"recordingId": 818011}') ->> 'status', 'no_coach');
    r := public.fathom_take('g3', meet || jsonb_build_object('recordingId', 818012, 'invitees', '[]'::jsonb, 'startsAt', t0 + interval '20 days'));
    rec := (r ->> 'recording')::uuid;
    perform pg_temp.k80_as(coach_u);
    f := f || pg_temp.k80_eq('g dismissed in one tab', public.fathom_dismiss(rec), 'dismissed');
    perform pg_temp.k80_admin();
    insert into public.coach_sessions (id, coach_id, profile_id, kind, starts_at, minutes) values (gen_random_uuid(), c, sam, 'coaching', t0 + interval '20 days', 60);
    perform pg_temp.k80_as(coach_u);
    f := f || pg_temp.k80_eq('g then attached in another: refused as taken', public.fathom_attach(rec, (select id from public.coach_sessions where coach_id = c and starts_at = t0 + interval '20 days')), 'taken');
    perform pg_temp.k80_admin();
    f := f || pg_temp.k80_eq('g and its emptied words land nowhere', (select concat_ws(':', count(*) filter (where summary_source = 'fathom'), count(*)) from public.coach_sessions where coach_id = c and starts_at = t0 + interval '20 days'), '0:1');
    f := f || pg_temp.k80_eq('g even straight into the inner step', public._fathom_attach(rec, (select id from public.coach_sessions where coach_id = c and starts_at = t0 + interval '20 days')), 'taken');
    perform pg_temp.k80_as(coach_u);
    f := f || pg_temp.k80_eq('g the coach can''t write a client''s answer straight', pg_temp.k80_try(format('update public.coach_session_actions set happened = %L, happened_by = %L where id = %L returning id::text', 'yes', 'client', act)), 'error 42501');
    f := f || pg_temp.k80_eq('g but still edits nothing else wrongly: the answer stays', (select coalesce(happened, '-') from public.coach_session_actions where id = act), '-');
    perform pg_temp.k80_as(sam_u, 'aal1');
    perform public.my_session_action(act, true, null);
    perform pg_temp.k80_server();
    f := f || pg_temp.k80_eq('g a one-to-one action done shows Done on the link',
      (select a ->> 'done' from jsonb_array_elements(public.link_open(public.link_make_for(c, sam, 'summary', null) ->> 'token', s1) -> 'summary' -> 'actions') a where a ->> 'title' = (select title from public.coach_session_actions where id = act)), 'true');

    raise exception 'undo' using errcode = 'P0080';
  exception when sqlstate 'P0080' then
    perform pg_temp.k80_admin();
  end;
  f := f || pg_temp.k80_eq('z everything made is undone', (select count(*)::text from auth.users where email like '%-080b@example.invalid'), '0');
  if cardinality(f) > 0 then
    raise exception E'080 BREAK-IT FAILED (%):\n%', cardinality(f), array_to_string(f, E'\n');
  end if;
  raise notice '080 BREAK-IT CHECKS PASSED';
end
$t$;

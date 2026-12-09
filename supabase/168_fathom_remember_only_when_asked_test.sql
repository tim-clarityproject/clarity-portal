-- =============================================================================
-- 168_fathom_remember_only_when_asked_test.sql
-- Checks supabase/migrations/168_fathom_remember_only_when_asked.sql. RUN ORDER: after 168 (twice is fine), then 164's,
-- 147's and supabase/147_fathom_coach_own_test.sql again. Dry run only, on a local stand-in or the test project.
-- Everything it makes is undone at the end. Invented people only.
--
-- WHAT IT CHECKS (NEXT.md 9 Dec 17:22, item 8; Rowan Ashby-Kerr in London, c01; Joaquín Ferrer in Chicago, c04)
--   a  no silent remembering: Rowan chooses Dan for a call from an address nobody knows; no email is remembered, only
--      the title's pattern; the next call from that address under another title waits
--   b  the visible "Remember <email> for Dan?" saves it; the next call from it matches Dan by email
--   c  emails 147 remembered stay (Dan's old one) and still match
--   d  a remembered email that is the coach's own is refused: "Email clients see", the sign-in (any case), a calendar's
--   e  when "Email clients see" changes to an address remembered for a client, that rule goes at once
--   f  when a Google calendar of the coach's is added with an address remembered for a client, the rule and the
--      client's extra email go at once; another coach's rules stay
--   g  _fathom_forget_coach_own takes out a coach's own rule made before 168 (the clean-up 168 runs)
--   h  Joaquín's own calendar address on Marisol's call is never remembered; his next call with it and a stranger waits
-- It ends with 168 CHECKS PASSED, or stops with FAILED.
-- =============================================================================
create or replace function pg_temp.f168_as(p uuid) returns void language plpgsql as $f$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  perform set_config('role', 'authenticated', true);
end $f$;
create or replace function pg_temp.f168_server() returns void language plpgsql as $f$
begin
  perform set_config('request.jwt.claims', json_build_object('role', 'service_role')::text, true);
  perform set_config('role', 'service_role', true);
end $f$;
create or replace function pg_temp.f168_admin() returns void language plpgsql as $f$
begin
  perform set_config('role', 'none', true);
  perform set_config('request.jwt.claims', '', true);
end $f$;
create or replace function pg_temp.f168_eq(p_name text, p_got text, p_want text) returns text[] language sql as $f$
  select case when p_got is distinct from p_want then array[format('%s: expected %s, got %s', p_name, p_want, coalesce(p_got, 'nothing'))] else '{}'::text[] end;
$f$;
create or replace function pg_temp.f168_meeting(p_id bigint, p_recorder text, p_title text, p_start timestamptz, p_people jsonb) returns jsonb language sql as $f$
  select jsonb_build_object('recordingId', p_id, 'title', p_title, 'startsAt', p_start, 'endsAt', p_start + interval '55 minutes',
    'recorderEmail', p_recorder, 'invitees', p_people,
    'summary', 'We talked about the season ahead.', 'actions', jsonb_build_array(jsonb_build_object('text', 'Draft the selection plan')));
$f$;
-- Whether writing a remembered email for Dan is refused.
create or replace function pg_temp.f168_refused(p_coach uuid, p_key text, p_profile uuid) returns text language plpgsql as $f$
begin
  insert into public.fathom_match_rules (coach_id, kind, key, profile_id) values (p_coach, 'email', p_key, p_profile);
  delete from public.fathom_match_rules where coach_id = p_coach and kind = 'email' and key = p_key;
  return 'written';
exception when sqlstate '23514' then
  return 'refused';
end $f$;

do $t$
declare
  f text[] := '{}';
  rowan_u uuid := gen_random_uuid(); joaquin_u uuid := gen_random_uuid();
  c uuid; c4 uuid;
  dan uuid := gen_random_uuid(); marisol uuid := gen_random_uuid();
  t0 timestamptz := date_trunc('hour', now()) - interval '30 days';
  r jsonb; rdan uuid; rmar uuid;
  rowan_self jsonb := jsonb_build_array(jsonb_build_object('email', 'rowan-168@example.invalid', 'name', 'Rowan'),
                                        jsonb_build_object('email', 'dr.rowan.office-168@example.invalid', 'name', 'Dr'));
begin
  begin
    perform pg_temp.f168_admin();
    insert into auth.users (id, email, aud, role, email_confirmed_at) values
      (rowan_u, 'rowan-168@example.invalid', 'authenticated', 'authenticated', now()),
      (joaquin_u, 'joaquin-168@example.invalid', 'authenticated', 'authenticated', now());
    insert into public.coaches (user_id, role, display_first_name, full_name, email)
      values (rowan_u, 'coach', 'Rowan', 'Dr Rowan Ashby-Kerr', 'hello.rowan-168@example.invalid') returning id into c;
    insert into public.coaches (user_id, role, display_first_name, full_name, email)
      values (joaquin_u, 'coach', 'Joaquín', 'Joaquín Ferrer', 'joaquin-168@example.invalid') returning id into c4;
    insert into public.coach_google_calendars (coach_id, google_id, name, is_main) values (c4, 'joaquin.cal-168@example.invalid', 'Joaquín', true);
    insert into public.client_profiles (id, coach_id, name, email) values
      (dan, c, 'Dan Merrow', 'dan-168@example.invalid'),
      (marisol, c4, 'Marisol Quintero', 'marisol-168@example.invalid');
    -- c: an email 147 remembered for Dan before 168
    insert into public.fathom_match_rules (coach_id, kind, key, profile_id) values (c, 'email', 'dan.old-168@example.invalid', dan);

    -- a: no silent remembering
    perform pg_temp.f168_server();
    r := public.fathom_take('msg_a_168', pg_temp.f168_meeting(168001, 'rowan-168@example.invalid', 'Dan & Rowan - Performance Call 4', t0,
           rowan_self || jsonb_build_array(jsonb_build_object('email', 'dan.home-168@example.invalid', 'name', 'Dan'))));
    f := f || pg_temp.f168_eq('a Dan''s call waits', r ->> 'status', 'waiting');
    rdan := (r ->> 'recording')::uuid;
    perform pg_temp.f168_admin();
    perform pg_temp.f168_as(rowan_u);
    r := public.fathom_choose(rdan, p_profile => dan);
    f := f || pg_temp.f168_eq('a Rowan chooses Dan', r ->> 'status', 'attached');
    perform pg_temp.f168_admin();
    f := f || pg_temp.f168_eq('a no email remembered by itself',
           (select coalesce(string_agg(key, ', ' order by key), '') from public.fathom_match_rules where coach_id = c and kind = 'email'), 'dan.old-168@example.invalid');
    f := f || pg_temp.f168_eq('a the title''s pattern is', (select count(*)::text from public.fathom_match_rules where coach_id = c and kind = 'title' and profile_id = dan), '1');
    perform pg_temp.f168_server();
    r := public.fathom_take('msg_a2_168', pg_temp.f168_meeting(168002, 'rowan-168@example.invalid', 'Weekly catch-up', t0 + interval '1 day',
           rowan_self || jsonb_build_array(jsonb_build_object('email', 'dan.home-168@example.invalid', 'name', 'Daniel'))));
    f := f || pg_temp.f168_eq('a the next call from that address waits until Rowan says to remember it', r ->> 'status', 'waiting');

    -- b: the visible Remember saves it, and the next call matches by email
    perform pg_temp.f168_admin();
    perform pg_temp.f168_as(rowan_u);
    f := f || pg_temp.f168_eq('b Remember dan.home for Dan', public.client_fathom_email_add(dan, 'dan.home-168@example.invalid'), 'saved');
    perform pg_temp.f168_admin();
    perform pg_temp.f168_server();
    r := public.fathom_take('msg_b_168', pg_temp.f168_meeting(168003, 'rowan-168@example.invalid', 'Catch-up', t0 + interval '2 days',
           rowan_self || jsonb_build_array(jsonb_build_object('email', 'dan.home-168@example.invalid', 'name', 'Daniel'))));
    f := f || pg_temp.f168_eq('b then matched by email', concat_ws(':', r ->> 'status', r ->> 'matched_by'), 'attached:email');

    -- c: 147's own remembered email stays and still matches
    r := public.fathom_take('msg_c_168', pg_temp.f168_meeting(168004, 'rowan-168@example.invalid', 'Season planning', t0 + interval '3 days',
           rowan_self || jsonb_build_array(jsonb_build_object('email', 'dan.old-168@example.invalid', 'name', 'Dan'))));
    f := f || pg_temp.f168_eq('c a remembered email from before stays', concat_ws(':', r ->> 'status', r ->> 'matched_by'), 'attached:remembered');

    -- d: the coach's own is refused
    perform pg_temp.f168_admin();
    f := f || pg_temp.f168_eq('d "Email clients see" refused', pg_temp.f168_refused(c, 'hello.rowan-168@example.invalid', dan), 'refused');
    f := f || pg_temp.f168_eq('d the sign-in refused', pg_temp.f168_refused(c, 'rowan-168@example.invalid', dan), 'refused');
    f := f || pg_temp.f168_eq('d a client''s other address written', pg_temp.f168_refused(c, 'dan.gym-168@example.invalid', dan), 'written');

    -- e: "Email clients see" changes to an address remembered for Dan
    insert into public.fathom_match_rules (coach_id, kind, key, profile_id) values (c, 'email', 'rowan.new-168@example.invalid', dan);
    update public.coaches set email = 'rowan.new-168@example.invalid' where id = c;
    f := f || pg_temp.f168_eq('e the rule goes when it becomes the coach''s', (select count(*)::text from public.fathom_match_rules where coach_id = c and key = 'rowan.new-168@example.invalid'), '0');

    -- f: a calendar of the coach's with an address remembered for Dan (a rule and an extra email)
    insert into public.fathom_match_rules (coach_id, kind, key, profile_id) values (c, 'email', 'rowan.cal-168@example.invalid', dan),
      (c4, 'email', 'rowan.cal-168@example.invalid', marisol);
    perform set_config('clarity.fathom_emails', 'on', true);
    update public.client_profiles set fathom_emails = array['dan.home-168@example.invalid', 'rowan.cal-168@example.invalid'] where id = dan;
    perform set_config('clarity.fathom_emails', '', true);
    insert into public.coach_google_calendars (coach_id, google_id, name, is_main) values (c, 'rowan.cal-168@example.invalid', 'Rowan', true);
    f := f || pg_temp.f168_eq('f the rule goes', (select count(*)::text from public.fathom_match_rules where coach_id = c and key = 'rowan.cal-168@example.invalid'), '0');
    f := f || pg_temp.f168_eq('f and the extra email, Dan''s own kept', (select array_to_string(fathom_emails, ',') from public.client_profiles where id = dan), 'dan.home-168@example.invalid');
    f := f || pg_temp.f168_eq('f another coach''s rule stays', (select count(*)::text from public.fathom_match_rules where coach_id = c4 and key = 'rowan.cal-168@example.invalid'), '1');

    -- g: the clean-up takes out a coach's own rule made before 168
    alter table public.fathom_match_rules disable trigger fathom_match_rules_not_coach;
    insert into public.fathom_match_rules (coach_id, kind, key, profile_id) values (c, 'email', 'rowan-168@example.invalid', dan);
    alter table public.fathom_match_rules enable trigger fathom_match_rules_not_coach;
    f := f || pg_temp.f168_eq('g the clean-up takes it out', public._fathom_forget_coach_own(c)::text, '1');
    f := f || pg_temp.f168_eq('g gone', (select count(*)::text from public.fathom_match_rules where coach_id = c and key = 'rowan-168@example.invalid'), '0');
    f := f || pg_temp.f168_eq('g never for a client''s address', (select count(*)::text from public.fathom_match_rules where coach_id = c and key = 'dan.old-168@example.invalid'), '1');
    f := f || pg_temp.f168_eq('g not callable by people', has_function_privilege('authenticated', 'public._fathom_forget_coach_own(uuid)', 'execute')::text, 'false');

    -- h: Joaquín in Chicago
    perform pg_temp.f168_server();
    r := public.fathom_take('msg_h_168', pg_temp.f168_meeting(168005, 'joaquin-168@example.invalid', 'Marisol / Joaquín', t0 + interval '4 days',
           jsonb_build_array(jsonb_build_object('email', 'joaquin.cal-168@example.invalid', 'name', 'Joaquín Ferrer'),
                             jsonb_build_object('email', 'marisol.work-168@example.invalid', 'name', 'Marisol'))));
    rmar := (r ->> 'recording')::uuid;
    perform pg_temp.f168_admin();
    perform pg_temp.f168_as(joaquin_u);
    r := public.fathom_choose(rmar, p_profile => marisol);
    f := f || pg_temp.f168_eq('h Joaquín chooses Marisol', r ->> 'status', 'attached');
    perform pg_temp.f168_admin();
    f := f || pg_temp.f168_eq('h no email of his remembered', (select count(*)::text from public.fathom_match_rules where coach_id = c4 and kind = 'email' and key like 'joaquin%'), '0');
    perform pg_temp.f168_server();
    r := public.fathom_take('msg_h2_168', pg_temp.f168_meeting(168006, 'joaquin-168@example.invalid', 'Quarterly review', t0 + interval '5 days',
           jsonb_build_array(jsonb_build_object('email', 'joaquin.cal-168@example.invalid', 'name', 'Joaquín Ferrer'),
                             jsonb_build_object('email', 'teo.stranger-168@example.invalid', 'name', 'Teo'))));
    f := f || pg_temp.f168_eq('h his next call with a stranger waits', r ->> 'status', 'waiting');

    raise exception 'undo' using errcode = 'P0168';
  exception
    when sqlstate 'P0168' then perform pg_temp.f168_admin();
  end;
  f := f || pg_temp.f168_eq('z 168 is recorded', (select count(*)::text from public.migration_log where number = 168), '1');
  f := f || pg_temp.f168_eq('z everything made is undone', (select count(*)::text from auth.users where email like '%-168@example.invalid'), '0');
  if cardinality(f) > 0 then
    raise exception E'168 FAILED (%):\n%', cardinality(f), array_to_string(f, E'\n');
  end if;
  raise notice '168 CHECKS PASSED';
end
$t$;

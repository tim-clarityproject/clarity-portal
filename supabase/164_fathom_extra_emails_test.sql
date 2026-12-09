-- =============================================================================
-- 164_fathom_extra_emails_test.sql
-- Checks supabase/migrations/164_fathom_extra_emails.sql. RUN ORDER: after 164 (twice is fine), then 147's test again
-- (147's matching still holds inside 164's fathom_take). Dry run only, on a local stand-in or the test project.
-- Everything it makes is undone at the end. Invented people only.
--
-- WHAT IT CHECKS (NEXT.md 9 Dec 10:35 and 10:40 item 3; the two real shapes from live, with invented names)
--   a  Eddy's shape: three invitees with emails, "Dr Cory Dutton" (the coach's other address) and "Cory" (the coach's
--      own), and "testing" whose email is a client's: matched by email to that client, whatever the name says
--   b  the coach's own invitees never count as the client: the other address is never remembered for Eddy, so the next
--      call with it on (Dan's) is not taken for Eddy
--   c  Dan's shape: no email the portal knows, the title "Dan & Cory - High-Performance Call 6": waits (a name is only
--      ever a suggestion); the coach chooses Dan; "Remember <email> for Dan?" saves the email on Dan's profile
--   d  the next call from that email, under another title, matches Dan by email
--   e  the remember step refuses the coach's own address, another client's, a non-address; says already for a known one
--   f  a coach can't write the extra emails directly; another coach can't add one to Dan
--   g  a client who shares the coach's first name still matches by their own email
--   h  coach_group_owner_name: a coach of the practice reads whose group it is; no group, nothing
-- It ends with 164 CHECKS PASSED, or stops with FAILED.
-- =============================================================================
create or replace function pg_temp.f164_as(p uuid) returns void language plpgsql as $f$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  perform set_config('role', 'authenticated', true);
end $f$;
create or replace function pg_temp.f164_server() returns void language plpgsql as $f$
begin
  perform set_config('request.jwt.claims', json_build_object('role', 'service_role')::text, true);
  perform set_config('role', 'service_role', true);
end $f$;
create or replace function pg_temp.f164_admin() returns void language plpgsql as $f$
begin
  perform set_config('role', 'none', true);
  perform set_config('request.jwt.claims', '', true);
end $f$;
create or replace function pg_temp.f164_eq(p_name text, p_got text, p_want text) returns text[] language sql as $f$
  select case when p_got is distinct from p_want then array[format('%s: expected %s, got %s', p_name, p_want, coalesce(p_got, 'nothing'))] else '{}'::text[] end;
$f$;
-- A meeting as Fathom sends it, each invitee { email, name }.
create or replace function pg_temp.f164_meeting(p_id bigint, p_title text, p_start timestamptz, p_people jsonb) returns jsonb language sql as $f$
  select jsonb_build_object('recordingId', p_id, 'title', p_title, 'startsAt', p_start, 'endsAt', p_start + interval '55 minutes',
    'recorderEmail', 'coach-164@example.invalid', 'invitees', p_people,
    'summary', 'We talked about the quarter ahead.', 'actions', jsonb_build_array(jsonb_build_object('text', 'Draft the hiring plan')));
$f$;

do $t$
declare
  f text[] := '{}';
  coach_u uuid := gen_random_uuid(); other_u uuid := gen_random_uuid();
  c uuid; c2 uuid;
  dan uuid := gen_random_uuid(); eddy uuid := gen_random_uuid(); cory2 uuid := gen_random_uuid();
  grp uuid := gen_random_uuid();
  t0 timestamptz := date_trunc('hour', now()) - interval '4 days';
  coach_people jsonb := jsonb_build_array(
    jsonb_build_object('email', 'cory.dutton.alt-164@example.invalid', 'name', 'Dr Cory Dutton'),
    jsonb_build_object('email', 'coach-164@example.invalid', 'name', 'Cory'));
  r jsonb; rdan uuid;
begin
  begin
    perform pg_temp.f164_admin();
    insert into auth.users (id, email, aud, role, email_confirmed_at) values
      (coach_u, 'coach-164@example.invalid', 'authenticated', 'authenticated', now()),
      (other_u, 'other-164@example.invalid', 'authenticated', 'authenticated', now());
    insert into public.coaches (user_id, role, display_first_name, full_name, email) values (coach_u, 'coach', 'Cory', 'Cory Dutton', 'coach-164@example.invalid') returning id into c;
    insert into public.coaches (user_id, role, display_first_name, full_name, email) values (other_u, 'coach', 'Odile', 'Odile Fenn', 'other-164@example.invalid') returning id into c2;
    insert into public.client_profiles (id, coach_id, name, email) values
      (dan, c, 'Dan Merrow', 'dan-164@example.invalid'), (eddy, c, 'Eddy Vantroy', 'eddy-164@example.invalid'),
      (cory2, c, 'Cory Banks', 'cory.banks-164@example.invalid');
    insert into public.coach_groups (id, coach_id, name) values (grp, c, 'Harbour pit crew leads');

    -- a: Eddy's shape
    perform pg_temp.f164_server();
    r := public.fathom_take('msg_a_164', pg_temp.f164_meeting(164001, 'Eddy & Cory - Leadership Call 3', t0,
           coach_people || jsonb_build_array(jsonb_build_object('email', 'eddy-164@example.invalid', 'name', 'testing'))));
    f := f || pg_temp.f164_eq('a Eddy''s shape matches by his email', concat_ws(':', r ->> 'status', r ->> 'matched_by'), 'attached:email');
    f := f || pg_temp.f164_eq('a to Eddy', (select (profile_id = eddy)::text from public.fathom_recordings where recording_id = 164001), 'true');
    perform pg_temp.f164_admin();
    -- b: the coach's own addresses are never remembered for a client
    f := f || pg_temp.f164_eq('b the coach''s other address is not remembered',
           (select count(*)::text from public.fathom_match_rules where coach_id = c and kind = 'email' and key like 'cory%'), '0');
    f := f || pg_temp.f164_eq('b the coach by name', public._fathom_coach_own(c, 'cory.dutton.alt-164@example.invalid', 'Dr Cory Dutton')::text, 'true');
    f := f || pg_temp.f164_eq('b the title alone', public._fathom_coach_own(c, 'x-164@example.invalid', 'Dr.')::text, 'true');
    f := f || pg_temp.f164_eq('b the coach''s sign-in', public._fathom_coach_own(c, 'COACH-164@example.invalid', '')::text, 'true');
    f := f || pg_temp.f164_eq('b a client is not the coach', public._fathom_coach_own(c, 'eddy-164@example.invalid', 'testing')::text, 'false');

    -- c: Dan's shape: an email nobody knows, his name only in the title and on the call
    perform pg_temp.f164_server();
    r := public.fathom_take('msg_c_164', pg_temp.f164_meeting(164002, 'Dan & Cory - High-Performance Call 6', t0 + interval '1 day',
           coach_people || jsonb_build_array(jsonb_build_object('email', 'dan.m.home-164@example.invalid', 'name', 'Dan'))));
    f := f || pg_temp.f164_eq('c Dan''s shape waits (a name is only a suggestion)', r ->> 'status', 'waiting');
    rdan := (r ->> 'recording')::uuid;
    perform pg_temp.f164_admin();
    perform pg_temp.f164_as(coach_u);
    r := public.fathom_choose(rdan, p_profile => dan);
    f := f || pg_temp.f164_eq('c the coach chooses Dan', r ->> 'status', 'attached');
    f := f || pg_temp.f164_eq('c Remember the email for Dan', public.client_fathom_email_add(dan, ' Dan.M.Home-164@example.invalid '), 'saved');
    f := f || pg_temp.f164_eq('c a second time: already', public.client_fathom_email_add(dan, 'dan.m.home-164@example.invalid'), 'already');
    f := f || pg_temp.f164_eq('c his own email: already', public.client_fathom_email_add(dan, 'dan-164@example.invalid'), 'already');
    perform pg_temp.f164_admin();
    f := f || pg_temp.f164_eq('c kept on Dan''s profile', (select array_to_string(fathom_emails, ',') from public.client_profiles where id = dan), 'dan.m.home-164@example.invalid');
    -- the remembered title still works as 147 says (no coach's address among the rules)
    f := f || pg_temp.f164_eq('c no coach address remembered for Dan',
           (select count(*)::text from public.fathom_match_rules where coach_id = c and kind = 'email' and key like 'cor%'), '0');

    -- d: the next call from that email, another title, matches Dan by email
    delete from public.fathom_match_rules where coach_id = c and kind = 'email' and key = 'dan.m.home-164@example.invalid';
    perform pg_temp.f164_server();
    r := public.fathom_take('msg_d_164', pg_temp.f164_meeting(164003, 'Weekly catch-up', t0 + interval '2 days',
           coach_people || jsonb_build_array(jsonb_build_object('email', 'dan.m.home-164@example.invalid', 'name', 'Daniel'))));
    f := f || pg_temp.f164_eq('d the remembered email matches Dan by email', concat_ws(':', r ->> 'status', r ->> 'matched_by'), 'attached:email');
    f := f || pg_temp.f164_eq('d to Dan', (select (profile_id = dan)::text from public.fathom_recordings where recording_id = 164003), 'true');
    -- b again: a call with only the coach's addresses and Dan's name in the title is never Eddy's (nor anyone's)
    r := public.fathom_take('msg_b2_164', pg_temp.f164_meeting(164004, 'Planning', t0 + interval '3 days', coach_people));
    f := f || pg_temp.f164_eq('b a call with only the coach on it waits', r ->> 'status', 'waiting');

    -- e: what the remember step refuses
    perform pg_temp.f164_as(coach_u);
    f := f || pg_temp.f164_eq('e the coach''s own address', public.client_fathom_email_add(dan, 'coach-164@example.invalid'), 'refused');
    f := f || pg_temp.f164_eq('e another client''s', public.client_fathom_email_add(dan, 'eddy-164@example.invalid'), 'refused');
    f := f || pg_temp.f164_eq('e not an address', public.client_fathom_email_add(dan, 'dan at home'), 'refused');

    -- f: written only through the function, and only by the client's coach
    update public.client_profiles set fathom_emails = array['sneaky-164@example.invalid'] where id = dan;
    perform pg_temp.f164_admin();
    f := f || pg_temp.f164_eq('f a direct write changes nothing', (select array_to_string(fathom_emails, ',') from public.client_profiles where id = dan), 'dan.m.home-164@example.invalid');
    perform pg_temp.f164_as(other_u);
    f := f || pg_temp.f164_eq('f another coach can''t', public.client_fathom_email_add(dan, 'x-164@example.invalid'), 'not_found');

    -- g: a client who shares the coach's first name still matches by their own email
    perform pg_temp.f164_server();
    r := public.fathom_take('msg_g_164', pg_temp.f164_meeting(164005, 'Check-in', t0 + interval '5 days',
           coach_people || jsonb_build_array(jsonb_build_object('email', 'cory.banks-164@example.invalid', 'name', 'Cory'))));
    f := f || pg_temp.f164_eq('g Cory Banks by his email', concat_ws(':', r ->> 'status', r ->> 'matched_by'), 'attached:email');
    f := f || pg_temp.f164_eq('g to Cory Banks', (select (profile_id = cory2)::text from public.fathom_recordings where recording_id = 164005), 'true');

    -- h: whose group it is
    perform pg_temp.f164_as(other_u);
    f := f || pg_temp.f164_eq('h a coach reads whose group', public.coach_group_owner_name(grp), 'Cory');
    f := f || pg_temp.f164_eq('h no such group', public.coach_group_owner_name(gen_random_uuid()), null);
    f := f || pg_temp.f164_eq('h never for anon', has_function_privilege('anon', 'public.coach_group_owner_name(uuid)', 'execute')::text, 'false');

    raise exception 'undo' using errcode = 'P0164';
  exception
    when sqlstate 'P0164' then perform pg_temp.f164_admin();
  end;
  f := f || pg_temp.f164_eq('z 164 is recorded', (select count(*)::text from public.migration_log where number = 164), '1');
  f := f || pg_temp.f164_eq('z everything made is undone', (select count(*)::text from auth.users where email like '%-164@example.invalid'), '0');
  if cardinality(f) > 0 then
    raise exception E'164 FAILED (%):\n%', cardinality(f), array_to_string(f, E'\n');
  end if;
  raise notice '164 CHECKS PASSED';
end
$t$;

-- =============================================================================
-- 147_fathom_coach_own_test.sql
-- NEXT.md 9 Dec 17:22, rule 9 point 3: can 147 remember the coach's own email (or the coach's own invitees) for a
-- client? If it could, every later call with that address on it would be matched to that client by itself.
-- RUN ORDER: after 147 (and on next after 164 and 168 too; twice is fine). Dry run only, on a local stand-in or the
-- test project. Everything it makes is undone at the end. Invented people only.
--
-- WHAT IT CHECKS (Rowan Ashby-Kerr's practice in London, c01; Joaquín Ferrer's in Chicago, c04)
--   a  Dan's shape: Dan from an address nobody knows, "Dr" (Rowan's other address), "Rowan" (his sign-in), his "Email
--      clients see" and his Google calendar's own address: waits; Rowan chooses Dan
--   b  none of Rowan's addresses is remembered for Dan (sign-in, "Email clients see", the calendar's address, the "Dr"
--      address, his own name on any address)
--   c  the next call, Priya from an address nobody knows with Rowan's addresses on it, is not taken for Dan: it waits
--   d  a call with only Rowan's own addresses on it waits
--   e  Joaquín (Chicago): his calendar address on a call he matched to Marisol is never remembered for her, and his
--      next call with only that address and a stranger waits
-- It ends with 147 COACH OWN CHECKS PASSED, or stops with FAILED.
-- =============================================================================
create or replace function pg_temp.f147o_as(p uuid) returns void language plpgsql as $f$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  perform set_config('role', 'authenticated', true);
end $f$;
create or replace function pg_temp.f147o_server() returns void language plpgsql as $f$
begin
  perform set_config('request.jwt.claims', json_build_object('role', 'service_role')::text, true);
  perform set_config('role', 'service_role', true);
end $f$;
create or replace function pg_temp.f147o_admin() returns void language plpgsql as $f$
begin
  perform set_config('role', 'none', true);
  perform set_config('request.jwt.claims', '', true);
end $f$;
create or replace function pg_temp.f147o_eq(p_name text, p_got text, p_want text) returns text[] language sql as $f$
  select case when p_got is distinct from p_want then array[format('%s: expected %s, got %s', p_name, p_want, coalesce(p_got, 'nothing'))] else '{}'::text[] end;
$f$;
create or replace function pg_temp.f147o_meeting(p_id bigint, p_recorder text, p_title text, p_start timestamptz, p_people jsonb) returns jsonb language sql as $f$
  select jsonb_build_object('recordingId', p_id, 'title', p_title, 'startsAt', p_start, 'endsAt', p_start + interval '55 minutes',
    'recorderEmail', p_recorder, 'invitees', p_people,
    'summary', 'We talked about the season ahead.', 'actions', jsonb_build_array(jsonb_build_object('text', 'Draft the selection plan')));
$f$;

do $t$
declare
  f text[] := '{}';
  rowan_u uuid := gen_random_uuid(); joaquin_u uuid := gen_random_uuid();
  c uuid; c4 uuid;
  dan uuid := gen_random_uuid(); marisol uuid := gen_random_uuid();
  t0 timestamptz := date_trunc('hour', now()) - interval '20 days';
  rowan_people jsonb := jsonb_build_array(
    jsonb_build_object('email', 'dr.rowan.office-147o@example.invalid', 'name', 'Dr'),
    jsonb_build_object('email', 'rowan-147o@example.invalid', 'name', 'Rowan'),
    jsonb_build_object('email', 'hello.rowan-147o@example.invalid', 'name', 'Rowan Ashby-Kerr'),
    jsonb_build_object('email', 'rowan.calendar-147o@example.invalid', 'name', ''));
  r jsonb; rdan uuid; rmar uuid;
begin
  begin
    perform pg_temp.f147o_admin();
    insert into auth.users (id, email, aud, role, email_confirmed_at) values
      (rowan_u, 'rowan-147o@example.invalid', 'authenticated', 'authenticated', now()),
      (joaquin_u, 'joaquin-147o@example.invalid', 'authenticated', 'authenticated', now());
    -- coaches.email is "Email clients see"; the sign-in is auth.users.email. Fathom's recorder email is the sign-in.
    insert into public.coaches (user_id, role, display_first_name, full_name, email)
      values (rowan_u, 'coach', 'Rowan', 'Dr Rowan Ashby-Kerr', 'hello.rowan-147o@example.invalid') returning id into c;
    insert into public.coaches (user_id, role, display_first_name, full_name, email)
      values (joaquin_u, 'coach', 'Joaquín', 'Joaquín Ferrer', 'joaquin-147o@example.invalid') returning id into c4;
    insert into public.coach_google_calendars (coach_id, google_id, name, is_main) values
      (c, 'rowan.calendar-147o@example.invalid', 'Rowan', true),
      (c4, 'joaquin.cal-147o@example.invalid', 'Joaquín', true);
    insert into public.client_profiles (id, coach_id, name, email) values
      (dan, c, 'Dan Merrow', 'dan-147o@example.invalid'),
      (marisol, c4, 'Marisol Quintero', 'marisol-147o@example.invalid');

    -- a: Dan's shape waits; Rowan chooses Dan
    perform pg_temp.f147o_server();
    r := public.fathom_take('msg_a_147o', pg_temp.f147o_meeting(147901, 'rowan-147o@example.invalid', 'Dan & Rowan - Performance Call 4', t0,
           rowan_people || jsonb_build_array(jsonb_build_object('email', 'dan.home-147o@example.invalid', 'name', 'Dan'))));
    f := f || pg_temp.f147o_eq('a Dan''s shape waits', r ->> 'status', 'waiting');
    rdan := (r ->> 'recording')::uuid;
    perform pg_temp.f147o_admin();
    perform pg_temp.f147o_as(rowan_u);
    r := public.fathom_choose(rdan, p_profile => dan);
    f := f || pg_temp.f147o_eq('a Rowan chooses Dan', r ->> 'status', 'attached');
    perform pg_temp.f147o_admin();

    -- b: none of Rowan's own addresses is remembered for Dan
    f := f || pg_temp.f147o_eq('b no address of Rowan''s is remembered',
           (select coalesce(string_agg(key, ', ' order by key), '') from public.fathom_match_rules
             where coach_id = c and kind = 'email' and key like '%rowan%'), '');

    -- c: Priya's call with Rowan's addresses on it is not taken for Dan
    perform pg_temp.f147o_server();
    r := public.fathom_take('msg_c_147o', pg_temp.f147o_meeting(147902, 'rowan-147o@example.invalid', 'Priya & Rowan - Intro', t0 + interval '2 days',
           rowan_people || jsonb_build_array(jsonb_build_object('email', 'priya.n-147o@example.invalid', 'name', 'Priya'))));
    f := f || pg_temp.f147o_eq('c Priya''s call is not taken for Dan', concat_ws(':', r ->> 'status', r ->> 'matched_by'), 'waiting');

    -- d: a call with only Rowan's addresses waits
    r := public.fathom_take('msg_d_147o', pg_temp.f147o_meeting(147903, 'rowan-147o@example.invalid', 'Planning', t0 + interval '3 days', rowan_people));
    f := f || pg_temp.f147o_eq('d only Rowan on the call waits', r ->> 'status', 'waiting');

    -- e: Joaquín in Chicago: his calendar's own address never remembered for Marisol
    r := public.fathom_take('msg_e_147o', pg_temp.f147o_meeting(147904, 'joaquin-147o@example.invalid', 'Marisol / Joaquín', t0 + interval '4 days',
           jsonb_build_array(jsonb_build_object('email', 'joaquin.cal-147o@example.invalid', 'name', 'Joaquín Ferrer'),
                             jsonb_build_object('email', 'marisol.work-147o@example.invalid', 'name', 'Marisol'))));
    f := f || pg_temp.f147o_eq('e Marisol''s call waits', r ->> 'status', 'waiting');
    rmar := (r ->> 'recording')::uuid;
    perform pg_temp.f147o_admin();
    perform pg_temp.f147o_as(joaquin_u);
    r := public.fathom_choose(rmar, p_profile => marisol);
    f := f || pg_temp.f147o_eq('e Joaquín chooses Marisol', r ->> 'status', 'attached');
    perform pg_temp.f147o_admin();
    f := f || pg_temp.f147o_eq('e Joaquín''s calendar address is not remembered',
           (select count(*)::text from public.fathom_match_rules where coach_id = c4 and kind = 'email' and key = 'joaquin.cal-147o@example.invalid'), '0');
    perform pg_temp.f147o_server();
    r := public.fathom_take('msg_e2_147o', pg_temp.f147o_meeting(147905, 'joaquin-147o@example.invalid', 'Quarterly review', t0 + interval '5 days',
           jsonb_build_array(jsonb_build_object('email', 'joaquin.cal-147o@example.invalid', 'name', 'Joaquín Ferrer'),
                             jsonb_build_object('email', 'teo.stranger-147o@example.invalid', 'name', 'Teo'))));
    f := f || pg_temp.f147o_eq('e Joaquín''s next call with a stranger waits', r ->> 'status', 'waiting');

    raise exception 'undo' using errcode = 'P0147';
  exception
    when sqlstate 'P0147' then perform pg_temp.f147o_admin();
  end;
  f := f || pg_temp.f147o_eq('z everything made is undone', (select count(*)::text from auth.users where email like '%-147o@example.invalid'), '0');
  if cardinality(f) > 0 then
    raise exception E'147 COACH OWN FAILED (%):\n%', cardinality(f), array_to_string(f, E'\n');
  end if;
  raise notice '147 COACH OWN CHECKS PASSED';
end
$t$;

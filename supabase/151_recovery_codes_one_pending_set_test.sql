-- =============================================================================
-- 151_recovery_codes_one_pending_set_test.sql
-- Checks supabase/migrations/151_recovery_codes_one_pending_set.sql. RUN ORDER: after 151 (twice is fine). On the
-- local stand-in only; everything it makes is undone at the end (the checks run in a block that is rolled back).
--
-- WHAT IT CHECKS (an invented owner, Tess; an associate, Maya; a client, Sam)
--   1  the pending table is nobody's to read; cancel is open to someone signed in, not to anyone signed out
--   2  a first set-up: make asks for the code at aal1; at aal2 the set is made once and the SAME set (codes and id)
--      comes back on every later ask (a second tab, a reload, another page); the state says it waits, not saved
--   3  Keep my old codes at a first set-up keeps the new set (there are no old codes)
--   4  the tick puts it in force: 10 left, saved, nothing waiting, and no plain code left in the database
--   5  Make new codes: a new set waits, the same on every ask, while the old codes still count and stay saved
--   6  Keep my old codes deletes the waiting set; an old code still works afterwards
--   7  a newer set, ticked: the cancelled set is 'replaced'; then the old codes stop working, the new ones work
--   8  a set shown but never ticked: a code from it works on a new device, and that set comes into force
--   9  the owner's reset deletes a waiting set
--  10  a client makes, saves and cancels nothing
--  11  B140: the owner reads each invited coach's invited and set-up dates; an associate and an aal1 owner can't
-- It ends with 151 CHECKS PASSED, or stops with FAILED and each check that failed.
-- =============================================================================
create or replace function pg_temp.k_as(p uuid, p_aal text, p_began timestamptz, p_session uuid) returns void language plpgsql as $f$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p, 'role', 'authenticated', 'aal', p_aal,
    'amr', json_build_array(json_build_object('method', 'password', 'timestamp', floor(extract(epoch from p_began))::bigint)),
    'iat', floor(extract(epoch from now()))::bigint, 'session_id', p_session)::text, true);
  perform set_config('role', 'authenticated', true);
end $f$;
create or replace function pg_temp.k_admin() returns void language plpgsql as $f$
begin
  perform set_config('role', 'none', true);
  perform set_config('request.jwt.claims', '', true);
end $f$;
create or replace function pg_temp.k_n(p_sql text) returns text language plpgsql as $f$
declare v text;
begin
  execute p_sql into v;
  return coalesce(v, 'null');
exception when others then
  return 'error ' || sqlstate;
end $f$;
create or replace function pg_temp.k_eq(p_name text, p_got text, p_want text) returns text[] language sql as $f$
  select case when p_got is distinct from p_want
              then array[format('%s: expected %s, got %s', p_name, p_want, coalesce(p_got, 'nothing'))]
              else '{}'::text[] end;
$f$;

do $t$
declare
  f text[] := '{}';
  tess_u uuid := gen_random_uuid(); maya_u uuid := gen_random_uuid(); sam_u uuid := gen_random_uuid();
  maya_c uuid;
  s1 uuid := gen_random_uuid(); s2 uuid := gen_random_uuid(); s3 uuid := gen_random_uuid(); s4 uuid := gen_random_uuid();
  j jsonb; j2 jsonb;
  first_codes text[]; old_codes text[]; b_codes text[]; c_codes text[]; d_codes text[];
  b_set uuid; c_set uuid;
begin
  -- 1
  f := f || pg_temp.k_eq('1a the pending table is nobody''s to read', concat_ws('/',
    has_table_privilege('authenticated', 'public.coach_recovery_pending', 'select'),
    has_table_privilege('anon', 'public.coach_recovery_pending', 'select')), 'f/f');
  f := f || pg_temp.k_eq('1b cancel: signed in yes, signed out no; the helpers nobody''s', concat_ws('/',
    has_function_privilege('authenticated', 'public.coach_recovery_codes_cancel(uuid)', 'execute'),
    has_function_privilege('anon', 'public.coach_recovery_codes_cancel(uuid)', 'execute'),
    has_function_privilege('authenticated', 'public._coach_codes_promote(uuid)', 'execute')), 't/f/f');

  begin
    perform pg_temp.k_admin();
    insert into auth.users (id, email, aud, role, email_confirmed_at) values
      (tess_u, 'c56-test-tess-' || tess_u || '@example.invalid', 'authenticated', 'authenticated', now()),
      (maya_u, 'c56-test-maya-' || maya_u || '@example.invalid', 'authenticated', 'authenticated', now()),
      (sam_u, 'c56-test-sam-' || sam_u || '@example.invalid', 'authenticated', 'authenticated', now());
    -- The test's own owner goes first in time only if there is no other: coach_auth_state names the first owner.
    insert into public.coaches (user_id, role, display_first_name) values (tess_u, 'owner', 'Tess');
    insert into public.coaches (user_id, role, display_first_name) values (maya_u, 'coach', 'Maya') returning id into maya_c;

    -- 2 a first set-up
    perform pg_temp.k_as(maya_u, 'aal1', now() - interval '1 hour', s1);
    f := f || pg_temp.k_eq('2a at aal1 no codes are made', public.coach_recovery_codes_make() ->> 'status', 'needs_code');
    perform pg_temp.k_as(maya_u, 'aal2', now() - interval '1 hour', s1);
    j := public.coach_recovery_codes_make();
    first_codes := array(select jsonb_array_elements_text(j -> 'codes'));
    f := f || pg_temp.k_eq('2b made: ten codes, waiting, nothing old to keep', concat_ws('/', j ->> 'status', cardinality(first_codes), j ->> 'pending', j ->> 'keeps_old'), 'made/10/true/false');
    j2 := public.coach_recovery_codes_make();
    f := f || pg_temp.k_eq('2c asked again (a second tab): the same codes and set', ((j2 -> 'codes') = (j -> 'codes') and (j2 ->> 'set_id') = (j ->> 'set_id'))::text, 'true');
    j2 := public.coach_recovery_codes_make();
    f := f || pg_temp.k_eq('2d asked a third time (a reload, another page): still the same', ((j2 -> 'codes') = (j -> 'codes') and (j2 ->> 'set_id') = (j ->> 'set_id'))::text, 'true');
    j2 := public.coach_auth_state();
    f := f || pg_temp.k_eq('2e the state: waiting, not saved, none in force', concat_ws('/', j2 ->> 'codes_pending', j2 ->> 'codes_saved', j2 ->> 'codes_total'), 'true/false/0');

    -- 3
    f := f || pg_temp.k_eq('3a Keep my old codes with none to keep', public.coach_recovery_codes_cancel((j ->> 'set_id')::uuid) ->> 'status', 'nothing_to_keep');
    f := f || pg_temp.k_eq('3b the set still waits', (public.coach_recovery_codes_make() -> 'codes' = j -> 'codes')::text, 'true');

    -- 4
    f := f || pg_temp.k_eq('4a the tick for that set', public.coach_recovery_codes_saved((j ->> 'set_id')::uuid) ->> 'status', 'saved');
    j2 := public.coach_auth_state();
    f := f || pg_temp.k_eq('4b in force: 10 of 10, saved, nothing waiting', concat_ws('/', j2 ->> 'codes_left', j2 ->> 'codes_total', j2 ->> 'codes_saved', j2 ->> 'codes_pending'), '10/10/true/false');
    perform pg_temp.k_admin();
    f := f || pg_temp.k_eq('4c no plain code is left in the database', (select count(*)::text from public.coach_recovery_pending where user_id = maya_u), '0');
    f := f || pg_temp.k_eq('4d the set in force is the set shown', (select count(distinct set_id)::text || '/' || bool_and(set_id = (j ->> 'set_id')::uuid)::text from public.coach_recovery_codes where user_id = maya_u), '1/true');
    perform pg_temp.k_as(maya_u, 'aal2', now() - interval '1 hour', s1);
    f := f || pg_temp.k_eq('4e the same tick again (another tab) is fine', public.coach_recovery_codes_saved((j ->> 'set_id')::uuid) ->> 'status', 'saved');
    old_codes := first_codes;

    -- 5 Make new codes
    j := public.coach_recovery_codes_make();
    b_codes := array(select jsonb_array_elements_text(j -> 'codes'));
    b_set := (j ->> 'set_id')::uuid;
    f := f || pg_temp.k_eq('5a a new set, keeping the old meanwhile', concat_ws('/', j ->> 'status', j ->> 'keeps_old', (b_codes <> old_codes)::text), 'made/true/true');
    f := f || pg_temp.k_eq('5b the same new set on every ask', (public.coach_recovery_codes_make() ->> 'set_id'), b_set::text);
    j2 := public.coach_auth_state();
    f := f || pg_temp.k_eq('5c the old codes still count and stay saved (no other page is sent to the codes)', concat_ws('/', j2 ->> 'codes_left', j2 ->> 'codes_saved', j2 ->> 'codes_pending'), '10/true/true');

    -- 6 Keep my old codes
    f := f || pg_temp.k_eq('6a Keep my old codes', public.coach_recovery_codes_cancel(b_set) ->> 'status', 'kept');
    f := f || pg_temp.k_eq('6b nothing waits', public.coach_auth_state() ->> 'codes_pending', 'false');
    f := f || pg_temp.k_eq('6c cancelled again (another tab): nothing waits', public.coach_recovery_codes_cancel(b_set) ->> 'status', 'none');

    -- 7 a newer set, ticked
    j := public.coach_recovery_codes_make();
    c_codes := array(select jsonb_array_elements_text(j -> 'codes'));
    c_set := (j ->> 'set_id')::uuid;
    f := f || pg_temp.k_eq('7a the cancelled set''s tick is refused', public.coach_recovery_codes_saved(b_set) ->> 'status', 'replaced');
    f := f || pg_temp.k_eq('7b the newer set is ticked', public.coach_recovery_codes_saved(c_set) ->> 'status', 'saved');
    -- An old code on a new device (aal1), now that the newer set is in force: refused.
    perform pg_temp.k_as(maya_u, 'aal1', now() - interval '30 minutes', s2);
    f := f || pg_temp.k_eq('7c an old code no longer works', public.coach_recovery_code_use(old_codes[2]) ->> 'status', 'no_match');
    f := f || pg_temp.k_eq('7d a cancelled set''s code never worked', public.coach_recovery_code_use(b_codes[1]) ->> 'status', 'no_match');
    j2 := public.coach_recovery_code_use(upper(replace(c_codes[3], '-', ' ')));
    f := f || pg_temp.k_eq('7e a code from the set in force works, typed any way', concat_ws('/', j2 ->> 'status', j2 ->> 'codes_left'), 'used/9');

    -- 8 a set shown but never ticked (a later sign-in, its new phone on)
    perform pg_temp.k_as(maya_u, 'aal2', now() + interval '1 minute', s3);
    j := public.coach_recovery_codes_make();
    d_codes := array(select jsonb_array_elements_text(j -> 'codes'));
    perform pg_temp.k_as(maya_u, 'aal1', now() + interval '2 minutes', s4);
    j2 := public.coach_recovery_code_use(d_codes[5]);
    f := f || pg_temp.k_eq('8a a code from the set shown, never ticked, works on a new device', concat_ws('/', j2 ->> 'status', j2 ->> 'codes_left'), 'used/9');
    j2 := public.coach_auth_state();
    f := f || pg_temp.k_eq('8b that set is now in force and saved; nothing waits', concat_ws('/', j2 ->> 'codes_total', j2 ->> 'codes_saved', j2 ->> 'codes_pending'), '10/true/false');
    f := f || pg_temp.k_eq('8c the same code again is refused', public.coach_recovery_code_use(d_codes[5]) ->> 'status', 'no_match');
    f := f || pg_temp.k_eq('8d the set before it no longer works', public.coach_recovery_code_use(c_codes[4]) ->> 'status', 'no_match');

    -- 9 the owner's reset deletes a waiting set
    perform pg_temp.k_as(maya_u, 'aal2', now() + interval '3 minutes', s4);
    perform public.coach_recovery_codes_make();
    perform pg_temp.k_admin();
    update public.coach_authenticators set last_reset_at = now() + interval '4 minutes' where user_id = maya_u;
    f := f || pg_temp.k_eq('9 a reset leaves no waiting set', (select count(*)::text from public.coach_recovery_pending where user_id = maya_u), '0');

    -- 11 B140: the owner sees when Maya was invited and set up; Maya (an associate) is refused
    perform pg_temp.k_admin();
    update auth.users set invited_at = now() - interval '2 days' where id = maya_u;
    perform pg_temp.k_as(tess_u, 'aal2', now() - interval '1 hour', gen_random_uuid());
    f := f || pg_temp.k_eq('11a the owner: Maya invited and set up', (select concat_ws('/', invited_at is not null, set_up_at is not null) from public.coach_invite_states() where coach_id = maya_c), 't/t');
    perform pg_temp.k_as(tess_u, 'aal1', now() - interval '1 hour', gen_random_uuid());
    f := f || pg_temp.k_eq('11b the owner before the code is refused', pg_temp.k_n('select count(*)::text from public.coach_invite_states()'), 'error 42501');
    perform pg_temp.k_as(maya_u, 'aal2', now() + interval '5 minutes', s4);
    f := f || pg_temp.k_eq('11c an associate is refused', pg_temp.k_n('select count(*)::text from public.coach_invite_states()'), 'error 42501');

    -- 10 a client
    perform pg_temp.k_as(sam_u, 'aal2', now() - interval '1 hour', gen_random_uuid());
    f := f || pg_temp.k_eq('10 a client makes, saves and cancels nothing', concat_ws('/',
      pg_temp.k_n('select public.coach_recovery_codes_make()::text'),
      pg_temp.k_n('select public.coach_recovery_codes_saved()::text'),
      pg_temp.k_n('select public.coach_recovery_codes_cancel()::text')), 'error 42501/error 42501/error 42501');

    perform pg_temp.k_admin();
    raise exception using errcode = 'P0001', message = 'c56-undo', detail = array_to_string(f, ' | ');
  exception when sqlstate 'P0001' then
    declare d text; m text;
    begin
      get stacked diagnostics m = message_text, d = pg_exception_detail;
      if m <> 'c56-undo' then raise exception '151 FAILED (error): %', m; end if;
      perform pg_temp.k_admin();
      if coalesce(d, '') <> '' then
        raise exception '151 FAILED: %', d;
      end if;
    end;
  end;
  if cardinality(f) > 0 then
    raise exception '151 FAILED: %', array_to_string(f, ' | ');
  end if;
  raise notice '151 CHECKS PASSED';
end
$t$;

-- =============================================================================
-- 086_signing_choices_breakit_test.sql
-- Tries to get round supabase/migrations/086_signing_choices.sql. RUN ORDER: after 086 and its test. Dry run only, on
-- a local stand-in or the test project. Everything it makes is undone at the end.
--
-- WHAT IT TRIES
--   1  the coach sets "consent" or "don't record" on a version they make or send: nothing is set
--   2  the coach changes them after the client has signed (a device's stale copy too): they stay as signed
--   3  the client changes their own after signing, directly: refused or unchanged
--   4  even the server can't change a signed record
--   5  nobody signed out signs in the portal; another client can't sign Sam's, with any choices
--   6  a wrong or used link signs nothing; a link signs only its own version, once
--   7  nobody can call the guard itself
-- It ends with 086 BREAK-IT CHECKS PASSED, or stops with FAILED.
-- =============================================================================
create or replace function pg_temp.b86_as(p uuid) returns void language plpgsql as $f$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  perform set_config('role', 'authenticated', true);
end $f$;
create or replace function pg_temp.b86_anon() returns void language plpgsql as $f$
begin
  perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
  perform set_config('role', 'anon', true);
end $f$;
create or replace function pg_temp.b86_server() returns void language plpgsql as $f$
begin
  perform set_config('request.jwt.claims', json_build_object('role', 'service_role')::text, true);
  perform set_config('role', 'service_role', true);
end $f$;
create or replace function pg_temp.b86_admin() returns void language plpgsql as $f$
begin
  perform set_config('role', 'none', true);
  perform set_config('request.jwt.claims', '', true);
end $f$;
create or replace function pg_temp.b86_user(p_label text) returns uuid language plpgsql as $f$
declare u uuid := gen_random_uuid();
begin
  insert into auth.users (id, email, aud, role, email_confirmed_at)
  values (u, p_label || '.b086-' || u || '@example.invalid', 'authenticated', 'authenticated', now());
  return u;
end $f$;
-- Runs a statement and says 'ok' or 'error <sqlstate>'.
create or replace function pg_temp.b86_try(p_sql text) returns text language plpgsql as $f$
begin
  execute p_sql;
  return 'ok';
exception when others then
  return 'error ' || sqlstate;
end $f$;
create or replace function pg_temp.b86_eq(p_name text, p_got text, p_want text) returns text[] language sql as $f$
  select case when p_got is distinct from p_want then array[format('%s: expected %s, got %s', p_name, p_want, coalesce(p_got, 'nothing'))] else '{}'::text[] end;
$f$;
create or replace function pg_temp.b86_png() returns text language sql as $f$
  select 'data:image/png;base64,' || repeat('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg', 3) || '==';
$f$;

do $t$
declare
  f text[] := '{}';
  coach_u uuid; sam_u uuid; zoe_u uuid; c uuid;
  p_sam uuid := gen_random_uuid(); p_zoe uuid := gen_random_uuid(); p_ola uuid := gen_random_uuid();
  a_sam uuid; a_zoe uuid; a_ola uuid; a_ola2 uuid;
  v_sam uuid; v_zoe uuid; v_ola uuid; v_ola2 uuid; v_draft uuid;
  sig_sam uuid; sig_zoe uuid;
  terms jsonb := '{"kind":"sessions","coaching":"6-month coaching","sessions":12,"minutes":60,"noticeHours":24,"startsOn":"2027-01-04","endsOn":"2027-06-18","settle":"full","offerUpfront":false}';
  clauses jsonb := '[{"key":"coaching","number":1,"title":"The coaching","paragraphs":[{"text":"You have 12 coaching sessions.","why":null}]}]';
  tok text; fp text;
begin
  begin
    perform pg_temp.b86_admin();
    coach_u := pg_temp.b86_user('cory'); sam_u := pg_temp.b86_user('sam'); zoe_u := pg_temp.b86_user('zoe');
    insert into public.coaches (user_id, role, display_first_name, full_name) values (coach_u, 'coach', 'Cory', 'Dr Cory Invented') returning id into c;
    insert into public.client_profiles (id, coach_id, name, email, time_zone) values
      (p_sam, c, 'Sam Breakit', 'sam.b086@example.invalid', 'Europe/London'),
      (p_zoe, c, 'Zoe Breakit', 'zoe.b086@example.invalid', 'Europe/London'),
      (p_ola, c, 'Ola Breakit', 'ola.b086@example.invalid', 'Europe/London');
    perform set_config('clarity.linking', 'on', true);
    update public.client_profiles set user_id = sam_u where id = p_sam;
    update public.client_profiles set user_id = zoe_u where id = p_zoe;
    perform set_config('clarity.linking', '', true);
    insert into public.signatures (user_id, kind, typed_name) values (sam_u, 'typed', 'Sam Breakit') returning id into sig_sam;
    insert into public.signatures (user_id, kind, typed_name) values (zoe_u, 'typed', 'Zoe Breakit') returning id into sig_zoe;
    insert into public.agreements (coach_id, profile_id, status) values (c, p_sam, 'sent') returning id into a_sam;
    insert into public.agreements (coach_id, profile_id, status) values (c, p_zoe, 'sent') returning id into a_zoe;
    insert into public.agreements (coach_id, profile_id, status) values (c, p_ola, 'sent') returning id into a_ola;
    insert into public.agreements (coach_id, profile_id, status) values (c, p_ola, 'sent') returning id into a_ola2;
    insert into public.agreement_versions (agreement_id, coach_id, version, status, terms, clauses, total_minor, sent_at, coach_signed_at)
      values (a_zoe, c, 1, 'sent', terms, clauses, 960000, now(), now()) returning id into v_zoe;
    insert into public.agreement_versions (agreement_id, coach_id, version, status, terms, clauses, total_minor, sent_at, coach_signed_at)
      values (a_ola, c, 1, 'sent', terms, clauses, 960000, now(), now()) returning id into v_ola;
    insert into public.agreement_versions (agreement_id, coach_id, version, status, terms, clauses, total_minor, sent_at, coach_signed_at)
      values (a_ola2, c, 1, 'sent', terms, clauses, 960000, now(), now()) returning id into v_ola2;

    -- 1: the coach makes and sends a version with the choices set: nothing is set
    perform pg_temp.b86_as(coach_u);
    insert into public.agreement_versions (agreement_id, coach_id, version, status, terms, clauses, total_minor, health_consent, no_recording)
      values (a_sam, c, 1, 'draft', terms, clauses, 960000, true, true) returning id into v_draft;
    v_sam := v_draft;
    perform pg_temp.b86_admin();
    f := f || pg_temp.b86_eq('1 a coach''s new version holds no choices', (select concat_ws('/', coalesce(health_consent::text, '-'), coalesce(no_recording::text, '-')) from public.agreement_versions where id = v_sam), '-/-');
    perform pg_temp.b86_as(coach_u);
    perform pg_temp.b86_try(format('update public.agreement_versions set health_consent = true, no_recording = true where id = %L', v_sam));
    perform pg_temp.b86_try(format('update public.agreement_versions set status = ''sent'', sent_at = now(), coach_signed_at = now(), health_consent = true where id = %L', v_sam));
    perform pg_temp.b86_admin();
    -- Sent by the admin if the coach's own send needs approval this database's way; the choices are the point here.
    update public.agreement_versions set status = 'sent', sent_at = coalesce(sent_at, now()), coach_signed_at = coalesce(coach_signed_at, now()) where id = v_sam;
    f := f || pg_temp.b86_eq('1 nor on an edit or a send', (select concat_ws('/', coalesce(health_consent::text, '-'), coalesce(no_recording::text, '-')) from public.agreement_versions where id = v_sam), '-/-');

    -- Sam signs: no consent, don't record.
    perform pg_temp.b86_as(sam_u);
    perform public.sign_agreement_v2(v_sam, 'Sam Breakit', sig_sam, public.agreement_fingerprint(v_sam), false, null, false, true);
    perform pg_temp.b86_admin();
    f := f || pg_temp.b86_eq('  (Sam signed)', (select concat_ws('/', status, health_consent, no_recording) from public.agreement_versions where id = v_sam), 'signed/f/t');

    -- 2: the coach changes them after signing, or a stale copy writes them back empty: they stay as signed
    perform pg_temp.b86_as(coach_u);
    perform pg_temp.b86_try(format('update public.agreement_versions set health_consent = true, no_recording = false where id = %L', v_sam));
    perform pg_temp.b86_try(format('update public.agreement_versions set health_consent = null, no_recording = null where id = %L', v_sam));
    perform pg_temp.b86_admin();
    f := f || pg_temp.b86_eq('2 the coach can''t change them', (select concat_ws('/', health_consent, no_recording) from public.agreement_versions where id = v_sam), 'f/t');

    -- 3: the client, directly
    perform pg_temp.b86_as(sam_u);
    perform pg_temp.b86_try(format('update public.agreement_versions set health_consent = true where id = %L', v_sam));
    perform pg_temp.b86_admin();
    f := f || pg_temp.b86_eq('3 nor the client, directly', (select concat_ws('/', health_consent, no_recording) from public.agreement_versions where id = v_sam), 'f/t');

    -- 4: the server can't change a signed record
    perform pg_temp.b86_server();
    f := f || pg_temp.b86_eq('4 nor the server', pg_temp.b86_try(format('update public.agreement_versions set health_consent = true where id = %L', v_sam)), 'error 23514');
    perform pg_temp.b86_admin();
    f := f || pg_temp.b86_eq('4 a signed record never changes, even for the owner of the database',
      pg_temp.b86_try(format('update public.agreement_versions set no_recording = false where id = %L', v_sam)), 'error 23514');

    -- 5: signed out, or another client
    perform pg_temp.b86_anon();
    f := f || pg_temp.b86_eq('5 nobody signed out signs in the portal',
      pg_temp.b86_try(format('select public.sign_agreement_v2(%L, ''Zoe Breakit'', %L, %L, false, null, true, true)', v_zoe, sig_zoe, 'x')), 'error 42501');
    perform pg_temp.b86_as(sam_u);
    f := f || pg_temp.b86_eq('5 Sam can''t sign Zoe''s, with any choices',
      pg_temp.b86_try(format('select public.sign_agreement_v2(%L, ''Sam Breakit'', %L, public.agreement_fingerprint(%L), false, null, true, true)', v_zoe, sig_sam, v_zoe)), 'error 42501');
    perform pg_temp.b86_admin();
    f := f || pg_temp.b86_eq('5 Zoe''s is untouched', (select concat_ws('/', status, coalesce(health_consent::text, '-'), coalesce(no_recording::text, '-')) from public.agreement_versions where id = v_zoe), 'sent/-/-');

    -- 6: links
    perform pg_temp.b86_as(coach_u);
    tok := public.link_make(p_ola, 'agreement', v_ola) ->> 'token';
    perform pg_temp.b86_anon();
    fp := public.link_open(tok) ->> 'fingerprint';
    f := f || pg_temp.b86_eq('6 a made-up link signs nothing',
      pg_temp.b86_try(format('select public.link_sign(%L, ''Ola Breakit'', %L, null, %L, false, null, true, true)', repeat('ab', 32), pg_temp.b86_png(), fp)), 'error P0002');
    perform public.link_sign(tok, 'Ola Breakit', pg_temp.b86_png(), null, fp, false, null, true, false);
    f := f || pg_temp.b86_eq('6 once only: a second signing can''t change the choices',
      pg_temp.b86_try(format('select public.link_sign(%L, ''Ola Breakit'', %L, null, %L, false, null, false, true)', tok, pg_temp.b86_png(), fp)), 'error CC409');
    perform pg_temp.b86_admin();
    f := f || pg_temp.b86_eq('6 the link signed its own version only, with the first choices',
      concat_ws(':', (select concat_ws('/', status, health_consent, no_recording) from public.agreement_versions where id = v_ola),
                     (select concat_ws('/', status, coalesce(health_consent::text, '-')) from public.agreement_versions where id = v_ola2)), 'signed/t/f:sent/-');

    -- 7: the guard itself
    f := f || pg_temp.b86_eq('7 nobody can call the guard',
      concat_ws(':', has_function_privilege('authenticated', 'public.agreement_versions_choices_guard()', 'execute'),
                     has_function_privilege('anon', 'public.agreement_versions_choices_guard()', 'execute'),
                     has_function_privilege('service_role', 'public.agreement_versions_choices_guard()', 'execute')), 'f:f:f');

    raise exception 'undo' using errcode = 'P0086';
  exception when sqlstate 'P0086' then
    perform pg_temp.b86_admin();
  end;
  f := f || pg_temp.b86_eq('z everything made is undone', (select count(*)::text from auth.users where email like '%.b086-%@example.invalid'), '0');
  if cardinality(f) > 0 then
    raise exception E'086 BREAK-IT FAILED (%):\n%', cardinality(f), array_to_string(f, E'\n');
  end if;
  raise notice '086 BREAK-IT CHECKS PASSED';
end
$t$;

-- =============================================================================
-- 086_signing_choices_test.sql
-- Checks supabase/migrations/086_signing_choices.sql. RUN ORDER: after 086 (twice is fine), then
-- 086_signing_choices_breakit_test.sql, then 065's and 073's tests again. Dry run only, on a local stand-in or the test
-- project. Everything it makes is undone at the end.
--
-- WHAT IT CHECKS
--   a  the two columns; both signing functions SECURITY DEFINER with an empty search_path, the old argument lists gone,
--      the client may sign in the portal and anyone with the link by link
--   b  signing in the portal with "I agree…" ticked and "Please don't record my sessions" not ticked keeps true and
--      false with the signing, and hands them back
--   c  signing by link (an organisation funds it) with neither consent nor recording keeps false and true
--   d  a caller that sends neither (an older page) still signs, with both not ticked
--   e  a later version signed records its own choices; the first version keeps its own
--   f  the coach reads them with the version (no new rule)
--   g  086 is recorded
-- It ends with 086 CHECKS PASSED, or stops with FAILED.
-- =============================================================================
create or replace function pg_temp.c86_as(p uuid) returns void language plpgsql as $f$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  perform set_config('role', 'authenticated', true);
end $f$;
create or replace function pg_temp.c86_anon() returns void language plpgsql as $f$
begin
  perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
  perform set_config('role', 'anon', true);
end $f$;
create or replace function pg_temp.c86_admin() returns void language plpgsql as $f$
begin
  perform set_config('role', 'none', true);
  perform set_config('request.jwt.claims', '', true);
end $f$;
create or replace function pg_temp.c86_user(p_label text) returns uuid language plpgsql as $f$
declare u uuid := gen_random_uuid();
begin
  insert into auth.users (id, email, aud, role, email_confirmed_at)
  values (u, p_label || '.c086-' || u || '@example.invalid', 'authenticated', 'authenticated', now());
  return u;
end $f$;
create or replace function pg_temp.c86_eq(p_name text, p_got text, p_want text) returns text[] language sql as $f$
  select case when p_got is distinct from p_want then array[format('%s: expected %s, got %s', p_name, p_want, coalesce(p_got, 'nothing'))] else '{}'::text[] end;
$f$;
create or replace function pg_temp.c86_png() returns text language sql as $f$
  select 'data:image/png;base64,' || repeat('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg', 3) || '==';
$f$;

do $t$
declare
  f text[] := '{}';
  coach_u uuid; sam_u uuid; nia_u uuid; c uuid;
  p_sam uuid := gen_random_uuid(); p_ola uuid := gen_random_uuid(); p_nia uuid := gen_random_uuid();
  a_sam uuid; a_ola uuid; a_nia uuid;
  v_sam uuid; v_sam2 uuid; v_ola uuid; v_nia uuid;
  sig_sam uuid; sig_nia uuid;
  terms jsonb := '{"kind":"sessions","coaching":"6-month coaching","sessions":12,"minutes":60,"noticeHours":24,"startsOn":"2027-01-04","endsOn":"2027-06-18","settle":"full","offerUpfront":false}';
  clauses jsonb := '[{"key":"coaching","number":1,"title":"The coaching","paragraphs":[{"text":"You have 12 coaching sessions.","why":null}]}]';
  j jsonb;
  tok text;
begin
  f := f || pg_temp.c86_eq('a the two columns',
    (select count(*)::text from information_schema.columns where table_schema = 'public' and table_name = 'agreement_versions'
       and column_name in ('health_consent', 'no_recording') and data_type = 'boolean'), '2');
  f := f || pg_temp.c86_eq('a both functions SECURITY DEFINER with an empty search_path',
    (select count(*)::text from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in ('sign_agreement_v2', 'link_sign')
       and p.prosecdef and array_to_string(p.proconfig, ',') = 'search_path=""'), '2');
  f := f || pg_temp.c86_eq('a the old argument lists are gone',
    concat_ws(':', to_regprocedure('public.sign_agreement_v2(uuid,text,uuid,text,boolean,text)') is null,
                   to_regprocedure('public.link_sign(text,text,text,text,text,boolean,text)') is null), 't:t');
  f := f || pg_temp.c86_eq('a a client signs in the portal, anyone with the link by link',
    concat_ws(':', has_function_privilege('authenticated', 'public.sign_agreement_v2(uuid,text,uuid,text,boolean,text,boolean,boolean)', 'execute'),
                   has_function_privilege('anon', 'public.sign_agreement_v2(uuid,text,uuid,text,boolean,text,boolean,boolean)', 'execute'),
                   has_function_privilege('anon', 'public.link_sign(text,text,text,text,text,boolean,text,boolean,boolean)', 'execute')), 't:f:t');

  begin
    perform pg_temp.c86_admin();
    coach_u := pg_temp.c86_user('cory'); sam_u := pg_temp.c86_user('sam'); nia_u := pg_temp.c86_user('nia');
    insert into public.coaches (user_id, role, display_first_name, full_name) values (coach_u, 'coach', 'Cory', 'Dr Cory Invented') returning id into c;
    insert into public.client_profiles (id, coach_id, name, email, time_zone) values
      (p_sam, c, 'Sam Choices', 'sam.c086@example.invalid', 'Europe/London'),
      (p_ola, c, 'Ola Choices', 'ola.c086@example.invalid', 'Europe/London'),
      (p_nia, c, 'Nia Choices', 'nia.c086@example.invalid', 'Europe/London');
    perform set_config('clarity.linking', 'on', true);
    update public.client_profiles set user_id = sam_u where id = p_sam;
    update public.client_profiles set user_id = nia_u where id = p_nia;
    perform set_config('clarity.linking', '', true);
    insert into public.agreements (coach_id, profile_id, status) values (c, p_sam, 'sent') returning id into a_sam;
    insert into public.agreements (coach_id, profile_id, status) values (c, p_ola, 'sent') returning id into a_ola;
    insert into public.agreements (coach_id, profile_id, status) values (c, p_nia, 'sent') returning id into a_nia;
    insert into public.agreement_versions (agreement_id, coach_id, version, status, terms, clauses, total_minor, sent_at, coach_signed_at)
      values (a_sam, c, 1, 'sent', terms, clauses, 960000, now(), now()) returning id into v_sam;
    insert into public.agreement_versions (agreement_id, coach_id, version, status, terms, clauses, total_minor, sent_at, coach_signed_at, funded_by)
      values (a_ola, c, 1, 'sent', terms, clauses, 960000, now(), now(), 'Harbour C086') returning id into v_ola;
    insert into public.agreement_versions (agreement_id, coach_id, version, status, terms, clauses, total_minor, sent_at, coach_signed_at)
      values (a_nia, c, 1, 'sent', terms, clauses, 960000, now(), now()) returning id into v_nia;
    insert into public.signatures (user_id, kind, typed_name) values (sam_u, 'typed', 'Sam Choices') returning id into sig_sam;
    insert into public.signatures (user_id, kind, typed_name) values (nia_u, 'typed', 'Nia Choices') returning id into sig_nia;

    -- b: in the portal, consent ticked, recording not ticked
    perform pg_temp.c86_as(sam_u);
    j := public.sign_agreement_v2(v_sam, 'Sam Choices', sig_sam, public.agreement_fingerprint(v_sam), false, null, true, false);
    f := f || pg_temp.c86_eq('b handed back with the signing', concat_ws(':', j ->> 'health_consent', j ->> 'no_recording'), 'true:false');
    perform pg_temp.c86_admin();
    f := f || pg_temp.c86_eq('b kept with the other signing choices',
      (select concat_ws(':', status, health_consent, no_recording, client_signed_at is not null) from public.agreement_versions where id = v_sam), 'signed:t:f:t');

    -- c: by link, an organisation funds it: no consent, don't record
    perform pg_temp.c86_as(coach_u);
    tok := public.link_make(p_ola, 'agreement', v_ola) ->> 'token';
    perform pg_temp.c86_anon();
    j := public.link_sign(tok, 'Ola Choices', pg_temp.c86_png(), null, public.link_open(tok) ->> 'fingerprint', false, null, false, true);
    f := f || pg_temp.c86_eq('c signed by link without consent: still signed', concat_ws(':', j ->> 'health_consent', j ->> 'no_recording', j ->> 'self_funded'), 'false:true:false');
    perform pg_temp.c86_admin();
    f := f || pg_temp.c86_eq('c kept', (select concat_ws(':', status, health_consent, no_recording) from public.agreement_versions where id = v_ola), 'signed:f:t');

    -- d: an older caller sends neither
    perform pg_temp.c86_as(nia_u);
    perform public.sign_agreement_v2(v_nia, 'Nia Choices', sig_nia, public.agreement_fingerprint(v_nia), false, null);
    perform pg_temp.c86_admin();
    f := f || pg_temp.c86_eq('d still signs, both not ticked', (select concat_ws(':', status, health_consent, no_recording) from public.agreement_versions where id = v_nia), 'signed:f:f');

    -- e: a later version records its own; the first keeps its own
    insert into public.agreement_versions (agreement_id, coach_id, version, status, terms, clauses, total_minor, sent_at, coach_signed_at)
      values (a_sam, c, 2, 'sent', terms, clauses, 960000, now(), now()) returning id into v_sam2;
    update public.agreements set current_version = 2 where id = a_sam;
    perform pg_temp.c86_as(sam_u);
    j := public.sign_agreement_v2(v_sam2, 'Sam Choices', sig_sam, public.agreement_fingerprint(v_sam2), false, null, false, true);
    perform pg_temp.c86_admin();
    f := f || pg_temp.c86_eq('e the later version keeps its own, the first its own',
      concat_ws(':', (select concat_ws('/', health_consent, no_recording) from public.agreement_versions where id = v_sam2),
                     (select concat_ws('/', health_consent, no_recording) from public.agreement_versions where id = v_sam)), 'f/t:t/f');

    -- f: the coach reads them with the version
    perform pg_temp.c86_as(coach_u);
    f := f || pg_temp.c86_eq('f the coach reads them',
      (select string_agg(concat_ws('/', health_consent, no_recording), ',' order by agreement_id = a_ola, version) from public.agreement_versions where agreement_id in (a_sam, a_ola)),
      't/f,f/t,f/t');
    perform pg_temp.c86_admin();

    raise exception 'undo' using errcode = 'P0086';
  exception when sqlstate 'P0086' then
    perform pg_temp.c86_admin();
  end;
  f := f || pg_temp.c86_eq('g 086 is recorded', (select count(*)::text from public.migration_log where number = 86), '1');
  f := f || pg_temp.c86_eq('z everything made is undone', (select count(*)::text from auth.users where email like '%.c086-%@example.invalid'), '0');
  if cardinality(f) > 0 then
    raise exception E'086 FAILED (%):\n%', cardinality(f), array_to_string(f, E'\n');
  end if;
  raise notice '086 CHECKS PASSED';
end
$t$;

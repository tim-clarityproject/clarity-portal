-- =============================================================================
-- 081_two_year_cleanups_breakit_test.sql
-- Tries to break supabase/migrations/081_two_year_cleanups.sql. RUN ORDER: after 081 and its test. Dry run only, on a
-- local stand-in or the test project. Everything it makes is undone at the end.
--
-- WHAT IT TRIES
--   a  nobody signed out, no client, no coach, no partner can run either clean-up or the daily job
--   b  the server and the owner can run the Health Check clean-up, but never the daily job itself
--   c  no visit is stamped without the right details: a disabled link, a locked link, a partner's ended link,
--      a wrong email, a wrong code, an unknown link
--   d  the last visit can't be emptied or pushed into the past by anyone signed in (no table rights at all)
--   e  a Health Check visited lately is never deleted, however old its saves, its creation or its completion
-- It ends with 081 BREAK-IT CHECKS PASSED, or stops with FAILED.
-- =============================================================================
-- 092: a partner works only once they have signed the current partner agreement. Each partner this test makes signs it
-- here (undone with everything else at the end); before 092 there is nothing to sign.
create or replace function pg_temp.sign_092() returns void language plpgsql as $f$
begin
  if to_regclass('public.partner_agreement_signatures') is null then
    return;
  end if;
  execute $s$insert into public.partner_agreement_signatures (coach_id, user_id, version, party_name, registered_address, signer_name,
      signer_role, signed_name, signed_text, text_sha256, published_at, signed_for)
    select c.id, c.user_id, v.version, 'A test partner', 'A test address', 'A test signer', 'Director', 'A test signer', 'A test',
           repeat('0', 64), v.published_at, v.signed_for
      from public.coaches c cross join (select * from public.partner_agreement_versions order by version desc limit 1) v
     where c.role = 'partner'
    on conflict (coach_id, version) do nothing$s$;
end $f$;

create or replace function pg_temp.k81_as(p uuid) returns void language plpgsql as $f$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  perform set_config('role', 'authenticated', true);
end $f$;
create or replace function pg_temp.k81_anon() returns void language plpgsql as $f$
begin
  perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
  perform set_config('role', 'anon', true);
end $f$;
create or replace function pg_temp.k81_server() returns void language plpgsql as $f$
begin
  perform set_config('request.jwt.claims', json_build_object('role', 'service_role')::text, true);
  perform set_config('role', 'service_role', true);
end $f$;
create or replace function pg_temp.k81_admin() returns void language plpgsql as $f$
begin
  perform set_config('role', 'none', true);
  perform set_config('request.jwt.claims', '', true);
end $f$;
create or replace function pg_temp.k81_eq(p_name text, p_got text, p_want text) returns text[] language sql as $f$
  select case when p_got is distinct from p_want then array[format('%s: expected %s, got %s', p_name, p_want, coalesce(p_got, 'nothing'))] else '{}'::text[] end;
$f$;
-- Runs one statement as whoever is set, and says 'refused' when it is refused for want of rights.
create or replace function pg_temp.k81_try(p_sql text) returns text language plpgsql as $f$
begin
  execute p_sql;
  return 'ran';
exception when insufficient_privilege then
  return 'refused';
end $f$;

do $t$
declare
  f text[] := '{}';
  partner_u uuid := gen_random_uuid(); coach_u uuid := gen_random_uuid(); client_u uuid := gen_random_uuid(); owner_u uuid := gen_random_uuid();
  partner_c uuid; coach_c uuid;
  l jsonb; l_off jsonb; t_dis text; t_lock text; t_lately text;
  v_at timestamptz; who text; caller uuid;
begin
  begin
    perform pg_temp.k81_admin();
    insert into auth.users (id, email, aud, role, email_confirmed_at) values
      (partner_u, 'partner.k081@example.invalid', 'authenticated', 'authenticated', now()),
      (coach_u, 'coach.k081@example.invalid', 'authenticated', 'authenticated', now()),
      (client_u, 'client.k081@example.invalid', 'authenticated', 'authenticated', now()),
      (owner_u, 'owner.k081@example.invalid', 'authenticated', 'authenticated', now());
    insert into public.coaches (user_id, role, display_first_name) values (partner_u, 'partner', 'Pax') returning id into partner_c;
    perform pg_temp.sign_092();
    insert into public.coaches (user_id, role, display_first_name) values (coach_u, 'coach', 'Cai') returning id into coach_c;
    insert into public.coaches (user_id, role, display_first_name) values (owner_u, 'owner', 'Ola') on conflict do nothing;

    perform pg_temp.k81_as(partner_u);
    l := public.partner_hc_create('Team K081', 'one.k081@example.invalid');
    l_off := public.partner_hc_create('Ended team K081', 'two.k081@example.invalid');

    -- a: nobody but the server, the owner or the database itself
    foreach who in array array['anon', 'client', 'coach', 'partner'] loop
      caller := case who when 'client' then client_u when 'coach' then coach_u when 'partner' then partner_u end;
      if who = 'anon' then perform pg_temp.k81_anon(); else perform pg_temp.k81_as(caller); end if;
      f := f || pg_temp.k81_eq('a ' || who || ' can''t run the Health Check clean-up', pg_temp.k81_try('select public.alignment_purge_old()'), 'refused');
      f := f || pg_temp.k81_eq('a ' || who || ' can''t run the guest clean-up', pg_temp.k81_try('select public.guest_purge_old()'), 'refused');
      f := f || pg_temp.k81_eq('a ' || who || ' can''t run the daily job', pg_temp.k81_try('select public.run_cleanups()'), 'refused');
    end loop;

    -- b
    perform pg_temp.k81_server();
    f := f || pg_temp.k81_eq('b the server can run the Health Check clean-up', pg_temp.k81_try('select public.alignment_purge_old()'), 'ran');
    f := f || pg_temp.k81_eq('b the server can''t run the daily job', pg_temp.k81_try('select public.run_cleanups()'), 'refused');
    perform pg_temp.k81_as(owner_u);
    f := f || pg_temp.k81_eq('b the owner can run the Health Check clean-up', pg_temp.k81_try('select public.alignment_purge_old()'), 'ran');
    f := f || pg_temp.k81_eq('b the owner can''t run the daily job', pg_temp.k81_try('select public.run_cleanups()'), 'refused');

    -- c: no stamp without the right details
    perform pg_temp.k81_admin();
    t_dis := 'k081-dis-' || gen_random_uuid(); t_lock := 'k081-lock-' || gen_random_uuid();
    insert into public.alignment_sessions (token, access_code_hash, client_label, respondent_email, link_disabled, last_visit_at)
      values (t_dis, extensions.crypt('ABC123', extensions.gen_salt('bf')), 'Disabled K081', 'dis.k081@example.invalid', true, now() - interval '1 year');
    insert into public.alignment_sessions (token, access_code_hash, client_label, respondent_email, locked_until, last_visit_at)
      values (t_lock, extensions.crypt('ABC123', extensions.gen_salt('bf')), 'Locked K081', 'lock.k081@example.invalid', now() + interval '10 minutes', now() - interval '1 year');
    update public.alignment_sessions set last_visit_at = now() - interval '1 year' where token in (l ->> 'token', l_off ->> 'token');
    -- the partner is switched off, so their unstarted link has ended (076)
    update public.coaches set active = false where id = partner_c;
    perform pg_temp.k81_anon();
    perform public.alignment_open(t_dis, 'dis.k081@example.invalid', 'ABC123');
    perform public.alignment_open(t_lock, 'lock.k081@example.invalid', 'ABC123');
    perform public.alignment_open(l_off ->> 'token', 'two.k081@example.invalid', l_off ->> 'access_code');
    perform pg_temp.k81_admin();
    update public.coaches set active = true where id = partner_c;
    perform pg_temp.k81_anon();
    perform public.alignment_open(l ->> 'token', 'someone.else.k081@example.invalid', l ->> 'access_code');
    perform public.alignment_open(l ->> 'token', 'one.k081@example.invalid', 'ZZZ999');
    perform public.alignment_open('k081-no-such-link', 'one.k081@example.invalid', l ->> 'access_code');
    perform pg_temp.k81_admin();
    f := f || pg_temp.k81_eq('c a disabled link isn''t stamped', (select (last_visit_at < now() - interval '300 days')::text from public.alignment_sessions where token = t_dis), 'true');
    f := f || pg_temp.k81_eq('c a locked link isn''t stamped', (select (last_visit_at < now() - interval '300 days')::text from public.alignment_sessions where token = t_lock), 'true');
    f := f || pg_temp.k81_eq('c an ended partner link isn''t stamped', (select (last_visit_at < now() - interval '300 days')::text from public.alignment_sessions where token = l_off ->> 'token'), 'true');
    f := f || pg_temp.k81_eq('c a wrong email or code isn''t stamped', (select (last_visit_at < now() - interval '300 days')::text from public.alignment_sessions where token = l ->> 'token'), 'true');

    -- d: no table rights for anyone signed in or signed out
    foreach who in array array['anon', 'partner', 'coach'] loop
      caller := case who when 'coach' then coach_u when 'partner' then partner_u end;
      if who = 'anon' then perform pg_temp.k81_anon(); else perform pg_temp.k81_as(caller); end if;
      f := f || pg_temp.k81_eq('d ' || who || ' can''t move a last visit',
        pg_temp.k81_try(format('update public.alignment_sessions set last_visit_at = now() - interval ''5 years'' where token = %L', l ->> 'token')), 'refused');
    end loop;
    perform pg_temp.k81_admin();
    f := f || pg_temp.k81_eq('d the last visit stayed', (select (last_visit_at > now() - interval '2 years')::text from public.alignment_sessions where token = l ->> 'token'), 'true');
    begin
      update public.alignment_sessions set last_visit_at = null where token = l ->> 'token';
      f := f || array['d an empty last visit was taken'];
    exception when not_null_violation then null;
    end;

    -- e: visited lately, everything else ancient
    t_lately := 'k081-lately-' || gen_random_uuid();
    insert into public.alignment_sessions (token, access_code_hash, client_label, respondent_email, status, created_at, updated_at, completed_at, notified_at, last_visit_at)
      values (t_lately, 'x', 'Lately K081', 'lately.k081@example.invalid', 'complete', now() - interval '6 years', now() - interval '6 years', now() - interval '6 years', now() - interval '6 years', now() - interval '1 day');
    perform pg_temp.k81_server();
    perform public.alignment_purge_old();
    perform pg_temp.k81_admin();
    f := f || pg_temp.k81_eq('e visited lately is kept, however old the rest', (select count(*)::text from public.alignment_sessions where token = t_lately), '1');

    raise exception 'undo' using errcode = 'P0081';
  exception when sqlstate 'P0081' then
    perform pg_temp.k81_admin();
  end;
  f := f || pg_temp.k81_eq('z everything made is undone', (select count(*)::text from auth.users where email like '%.k081@example.invalid'), '0');
  if cardinality(f) > 0 then
    raise exception E'081 BREAK-IT FAILED (%):\n%', cardinality(f), array_to_string(f, E'\n');
  end if;
  raise notice '081 BREAK-IT CHECKS PASSED';
end
$t$;

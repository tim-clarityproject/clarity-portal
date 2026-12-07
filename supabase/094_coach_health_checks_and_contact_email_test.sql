-- =============================================================================
-- 094_coach_health_checks_and_contact_email_test.sql
-- Checks supabase/migrations/094_coach_health_checks_and_contact_email.sql. RUN ORDER: after 094 (twice is fine).
-- Dry run only, on a local stand-in or the test project. Everything it makes is undone at the end.
--
-- WHAT IT CHECKS
--   a  an associate, signed in with the code, sends a Health Check: the link is theirs (its coach), not a partner's,
--      and the code opens it
--   b  the email server is given the associate's address for the answers (whoever sent it)
--   c  refused: before the code (aal1), a client, a partner, someone signed out; a missing name or a wrong email
--   d  coach_hc_list: an associate sees their own only; the owner sees every coach's, each marked mine or not; a
--      partner's link is never listed; a partner and a client are refused
--   e  coach_save_contact_email: saved in lower case on the coach's own row; a wrong email, a client, a partner and
--      aal1 refused
--   f  094 is recorded
-- It ends with 094 CHECKS PASSED, or stops with FAILED.
-- =============================================================================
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
create or replace function pg_temp.p94_as(p uuid, p_aal text default 'aal2') returns void language plpgsql as $f$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p, 'role', 'authenticated', 'aal', p_aal)::text, true);
  perform set_config('role', 'authenticated', true);
end $f$;
create or replace function pg_temp.p94_anon() returns void language plpgsql as $f$
begin
  perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
  perform set_config('role', 'anon', true);
end $f$;
create or replace function pg_temp.p94_server() returns void language plpgsql as $f$
begin
  perform set_config('request.jwt.claims', json_build_object('role', 'service_role')::text, true);
  perform set_config('role', 'service_role', true);
end $f$;
create or replace function pg_temp.p94_admin() returns void language plpgsql as $f$
begin
  perform set_config('role', 'none', true);
  perform set_config('request.jwt.claims', '', true);
end $f$;
create or replace function pg_temp.p94_eq(p_name text, p_got text, p_want text) returns text[] language sql as $f$
  select case when p_got is distinct from p_want then array[format('%s: expected %s, got %s', p_name, p_want, coalesce(p_got, 'nothing'))] else '{}'::text[] end;
$f$;
-- The SQLSTATE a call raises as someone, or 'none'.
create or replace function pg_temp.p94_err(p_sql text) returns text language plpgsql as $f$
begin
  execute p_sql;
  return 'none';
exception when others then
  return sqlstate;
end $f$;

do $t$
declare
  f text[] := '{}';
  owner_u uuid; assoc_u uuid := gen_random_uuid(); partner_u uuid := gen_random_uuid(); client_u uuid := gen_random_uuid();
  made_owner boolean := false;
  l_a jsonb; l_o jsonb; l_p jsonb;
  r jsonb;
begin
  begin
    perform pg_temp.p94_admin();
    select user_id into owner_u from public.coaches where role = 'owner' and active limit 1;
    if owner_u is null then
      owner_u := gen_random_uuid();
      made_owner := true;
    end if;
    insert into auth.users (id, email, aud, role, email_confirmed_at) values
      (assoc_u, 'coaches-094-assoc@example.invalid', 'authenticated', 'authenticated', now()),
      (partner_u, 'coaches-094-partner@example.invalid', 'authenticated', 'authenticated', now()),
      (client_u, 'coaches-094-client@example.invalid', 'authenticated', 'authenticated', now());
    if made_owner then
      insert into auth.users (id, email, aud, role, email_confirmed_at) values (owner_u, 'coaches-094-owner@example.invalid', 'authenticated', 'authenticated', now());
      insert into public.coaches (user_id, role, display_first_name) values (owner_u, 'owner', 'Ona');
    end if;
    insert into public.coaches (user_id, role, display_first_name, email) values (assoc_u, 'coach', 'Ari', 'coaches-094-assoc@example.invalid');
    insert into public.coaches (user_id, role, display_first_name) values (partner_u, 'partner', 'Pax');
    perform pg_temp.sign_092();

    -- a
    perform pg_temp.p94_as(assoc_u);
    l_a := public.coach_hc_create('  Harbour   Rowing ', 'Guest.A094@Example.invalid');
    perform pg_temp.p94_admin();
    f := f || pg_temp.p94_eq('a the link is the associate''s, not a partner''s', (select concat_ws(':', coach_user_id = assoc_u, partner_owned, created_by, client_label, respondent_email, coach_name)
      from public.alignment_sessions where token = l_a ->> 'token'), 't:f:coach:Harbour Rowing:guest.a094@example.invalid:Ari');
    f := f || pg_temp.p94_eq('a the answer carries the coach''s contact email for the Reply-To', l_a ->> 'reply_to', 'coaches-094-assoc@example.invalid');
    f := f || pg_temp.p94_eq('a the answer carries the link and a 6-character code', concat_ws(':', l_a ->> 'link_path' = '/health-check/' || (l_a ->> 'token'), char_length(l_a ->> 'access_code')), 't:6');
    perform pg_temp.p94_anon();
    f := f || pg_temp.p94_eq('a the code opens it', public.alignment_open(l_a ->> 'token', 'guest.a094@example.invalid', l_a ->> 'access_code') ->> 'ok', 'true');

    -- b
    perform pg_temp.p94_server();
    r := public.alignment_recipients(l_a ->> 'token');
    f := f || pg_temp.p94_eq('b the answers go to the associate who sent it', concat_ws(':', r ->> 'ok', r ->> 'coach_email', coalesce(r ->> 'partner_owned', 'false')), 'true:coaches-094-assoc@example.invalid:false');

    -- c
    perform pg_temp.p94_as(assoc_u, 'aal1');
    f := f || pg_temp.p94_eq('c refused before the code', pg_temp.p94_err($$select public.coach_hc_create('X', 'x@example.invalid')$$), '42501');
    perform pg_temp.p94_as(client_u);
    f := f || pg_temp.p94_eq('c refused for a client', pg_temp.p94_err($$select public.coach_hc_create('X', 'x@example.invalid')$$), '42501');
    perform pg_temp.p94_as(partner_u);
    f := f || pg_temp.p94_eq('c refused for a partner', pg_temp.p94_err($$select public.coach_hc_create('X', 'x@example.invalid')$$), '42501');
    perform pg_temp.p94_anon();
    f := f || pg_temp.p94_eq('c refused signed out', pg_temp.p94_err($$select public.coach_hc_create('X', 'x@example.invalid')$$), '42501');
    perform pg_temp.p94_as(assoc_u);
    f := f || pg_temp.p94_eq('c refused with no name', pg_temp.p94_err($$select public.coach_hc_create('  ', 'x@example.invalid')$$), '22023');
    f := f || pg_temp.p94_eq('c refused with a wrong email', pg_temp.p94_err($$select public.coach_hc_create('X', 'not an email')$$), '22023');

    -- d
    perform pg_temp.p94_as(owner_u);
    l_o := public.coach_hc_create('Calder Wolfe', 'guest.o094@example.invalid');
    perform pg_temp.p94_as(partner_u);
    l_p := public.partner_hc_create('Tessaline', 'guest.p094@example.invalid');
    -- One transaction gives every row the same time: the associate's is put a minute earlier, so "newest first" shows.
    perform pg_temp.p94_admin();
    update public.alignment_sessions set created_at = now() - interval '1 minute' where token = l_a ->> 'token';
    perform pg_temp.p94_as(assoc_u);
    r := public.coach_hc_list();
    f := f || pg_temp.p94_eq('d the associate sees their own only', (select string_agg(e ->> 'label' || '/' || (e ->> 'mine'), ',') from jsonb_array_elements(r) e), 'Harbour Rowing/true');
    perform pg_temp.p94_as(owner_u);
    r := public.coach_hc_list();
    f := f || pg_temp.p94_eq('d the owner sees every coach''s, newest first, never a partner''s',
      (select string_agg(e ->> 'label' || '/' || (e ->> 'mine'), ',') from jsonb_array_elements(r) e where e ->> 'token' in (l_a ->> 'token', l_o ->> 'token', l_p ->> 'token')),
      'Calder Wolfe/true,Harbour Rowing/false');
    f := f || pg_temp.p94_eq('d each names its coach', (select e ->> 'coach_first_name' from jsonb_array_elements(r) e where e ->> 'token' = l_a ->> 'token'), 'Ari');
    f := f || pg_temp.p94_eq('d no answer is listed', (select count(*)::text from jsonb_array_elements(r) e where e ? 'answers' or e ? 'data'), '0');
    perform pg_temp.p94_as(partner_u);
    f := f || pg_temp.p94_eq('d refused for a partner', pg_temp.p94_err($$select public.coach_hc_list()$$), '42501');
    perform pg_temp.p94_as(client_u);
    f := f || pg_temp.p94_eq('d refused for a client', pg_temp.p94_err($$select public.coach_hc_list()$$), '42501');

    -- e
    perform pg_temp.p94_as(assoc_u);
    perform public.coach_save_contact_email('  Ari.Contact@Example.invalid ');
    perform pg_temp.p94_admin();
    f := f || pg_temp.p94_eq('e saved in lower case on the coach''s own row', (select email from public.coaches where user_id = assoc_u), 'ari.contact@example.invalid');
    f := f || pg_temp.p94_eq('e nobody else''s row changed', (select count(*)::text from public.coaches where email = 'ari.contact@example.invalid'), '1');
    perform pg_temp.p94_as(assoc_u);
    f := f || pg_temp.p94_eq('e a wrong email refused', pg_temp.p94_err($$select public.coach_save_contact_email('ari at example')$$), '22023');
    perform pg_temp.p94_as(assoc_u, 'aal1');
    f := f || pg_temp.p94_eq('e refused before the code', pg_temp.p94_err($$select public.coach_save_contact_email('a@example.invalid')$$), '42501');
    perform pg_temp.p94_as(client_u);
    f := f || pg_temp.p94_eq('e refused for a client', pg_temp.p94_err($$select public.coach_save_contact_email('a@example.invalid')$$), '42501');
    perform pg_temp.p94_as(partner_u);
    f := f || pg_temp.p94_eq('e refused for a partner', pg_temp.p94_err($$select public.coach_save_contact_email('a@example.invalid')$$), '42501');
    perform pg_temp.p94_anon();
    f := f || pg_temp.p94_eq('e refused signed out', pg_temp.p94_err($$select public.coach_save_contact_email('a@example.invalid')$$), '42501');

    raise exception 'undo' using errcode = 'P0094';
  exception when sqlstate 'P0094' then
    perform pg_temp.p94_admin();
  end;
  f := f || pg_temp.p94_eq('f 094 is recorded', (select count(*)::text from public.migration_log where number = 94), '1');
  f := f || pg_temp.p94_eq('z everything made is undone', (select count(*)::text from auth.users where email like 'coaches-094-%'), '0');
  if cardinality(f) > 0 then
    raise exception E'094 FAILED (%):\n%', cardinality(f), array_to_string(f, E'\n');
  end if;
  raise notice '094 CHECKS PASSED';
end
$t$;

-- =============================================================================
-- 091_partner_answers_always_test.sql
-- Checks supabase/migrations/091_partner_answers_always.sql. RUN ORDER: after 091 (twice is fine), then
-- 091_partner_answers_always_breakit_test.sql. Dry run only, on a local stand-in or the test project. Everything it
-- makes is undone at the end.
--
-- WHAT IT CHECKS
--   a  a partner's link is shared from the start
--   b  the partner's guest choosing Only you: answered as shared, no new code, the code they have still opens it,
--      and the row stays shared
--   c  so the reads treat it as shared: the email server is given the partner's address, the finished email may go
--      (not 'private'), and the partner's list says shared
--   d  a partner's link made private before 091 (as Only you left it) is shared by 091's one-off update
--   e  an ordinary coach's link is unchanged: Only you still makes it private, with a new code, and the email server
--      hears 'private'
--   f  091 is recorded
-- It ends with 091 CHECKS PASSED, or stops with FAILED.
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

create or replace function pg_temp.p91_as(p uuid, p_aal text default 'aal2') returns void language plpgsql as $f$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p, 'role', 'authenticated', 'aal', p_aal)::text, true);
  perform set_config('role', 'authenticated', true);
end $f$;
create or replace function pg_temp.p91_anon() returns void language plpgsql as $f$
begin
  perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
  perform set_config('role', 'anon', true);
end $f$;
create or replace function pg_temp.p91_server() returns void language plpgsql as $f$
begin
  perform set_config('request.jwt.claims', json_build_object('role', 'service_role')::text, true);
  perform set_config('role', 'service_role', true);
end $f$;
create or replace function pg_temp.p91_admin() returns void language plpgsql as $f$
begin
  perform set_config('role', 'none', true);
  perform set_config('request.jwt.claims', '', true);
end $f$;
create or replace function pg_temp.p91_eq(p_name text, p_got text, p_want text) returns text[] language sql as $f$
  select case when p_got is distinct from p_want then array[format('%s: expected %s, got %s', p_name, p_want, coalesce(p_got, 'nothing'))] else '{}'::text[] end;
$f$;

do $t$
declare
  f text[] := '{}';
  partner_u uuid := gen_random_uuid(); assoc_u uuid := gen_random_uuid();
  em_p  constant text := 'guest.p091@example.invalid';
  em_o  constant text := 'old.p091@example.invalid';
  em_c  constant text := 'coach.p091@example.invalid';
  l_p jsonb; l_o jsonb; l_c jsonb;
  t_p text; t_o text; t_c text;
  hash_before text;
  r jsonb;
begin
  begin
    perform pg_temp.p91_admin();
    insert into auth.users (id, email, aud, role, email_confirmed_at) values
      (partner_u, 'partners-091-partner@example.invalid', 'authenticated', 'authenticated', now()),
      (assoc_u, 'partners-091-assoc@example.invalid', 'authenticated', 'authenticated', now());
    insert into public.coaches (user_id, role, display_first_name) values (partner_u, 'partner', 'Pax');
    perform pg_temp.sign_092();
    insert into public.coaches (user_id, role, display_first_name) values (assoc_u, 'coach', 'Ari');

    perform pg_temp.p91_as(partner_u);
    l_p := public.partner_hc_create('Harbour Rowing', em_p);
    l_o := public.partner_hc_create('Calder Wolfe', em_o);
    l_c := public.partner_hc_create('Tessaline', em_c);
    t_p := l_p ->> 'token'; t_o := l_o ->> 'token'; t_c := l_c ->> 'token';
    -- The third stands for an ordinary coach's link (e).
    perform pg_temp.p91_admin();
    update public.alignment_sessions set coach_user_id = assoc_u, coach_name = 'Ari', partner_owned = false where token = t_c;

    -- a
    f := f || pg_temp.p91_eq('a shared from the start', (select shared_with_coach::text from public.alignment_sessions where token = t_p), 'true');

    -- b
    select access_code_hash into hash_before from public.alignment_sessions where token = t_p;
    perform pg_temp.p91_anon();
    r := public.alignment_set_sharing(t_p, em_p, l_p ->> 'access_code', false);
    f := f || pg_temp.p91_eq('b Only you is answered as shared, with no new code', concat_ws(':', r ->> 'ok', r ->> 'shared_with_coach', r ->> 'new_code'), 'true:true:false');
    f := f || pg_temp.p91_eq('b the code they have still opens it', public.alignment_open(t_p, em_p, l_p ->> 'access_code') ->> 'shared_with_coach', 'true');
    perform pg_temp.p91_admin();
    f := f || pg_temp.p91_eq('b the row stays shared, its code unchanged', (select concat_ws(':', shared_with_coach, access_code_hash = hash_before, code_reissued_at is null, new_code is null)
      from public.alignment_sessions where token = t_p), 't:t:t:t');
    perform pg_temp.p91_anon();
    r := public.alignment_set_sharing(t_p, em_p, l_p ->> 'access_code', true);
    f := f || pg_temp.p91_eq('b You and the partner still answers', concat_ws(':', r ->> 'ok', r ->> 'shared_with_coach', r ->> 'new_code'), 'true:true:false');

    -- c
    f := f || pg_temp.p91_eq('c the finished email may go', coalesce(public.alignment_save(t_p, em_p, l_p ->> 'access_code', '{"objective": "091"}'::jsonb, null, 0, true) ->> 'status', '-')
      || ':' || coalesce(public.alignment_email_check(t_p, em_p, l_p ->> 'access_code', 'complete') ->> 'error', 'none'), 'complete:none');
    perform pg_temp.p91_server();
    r := public.alignment_recipients(t_p);
    f := f || pg_temp.p91_eq('c the email server is given the partner', concat_ws(':', r ->> 'ok', r ->> 'coach_email', r ->> 'partner_owned'), 'true:partners-091-partner@example.invalid:true');
    perform pg_temp.p91_as(partner_u);
    f := f || pg_temp.p91_eq('c the partner''s list says shared', (select e ->> 'shared' from jsonb_array_elements(public.partner_hc_list()) e where e ->> 'token' = t_p), 'true');

    -- d (a row left private before 091: written with the trigger off, then 091's one-off update)
    perform pg_temp.p91_admin();
    alter table public.alignment_sessions disable trigger alignment_partner_shared_091;
    update public.alignment_sessions set shared_with_coach = false where token = t_o;
    alter table public.alignment_sessions enable trigger alignment_partner_shared_091;
    f := f || pg_temp.p91_eq('d private before', (select shared_with_coach::text from public.alignment_sessions where token = t_o), 'false');
    update public.alignment_sessions set shared_with_coach = true where partner_owned and not shared_with_coach;
    f := f || pg_temp.p91_eq('d shared by the one-off update', (select shared_with_coach::text from public.alignment_sessions where token = t_o), 'true');

    -- e
    perform pg_temp.p91_anon();
    r := public.alignment_set_sharing(t_c, em_c, l_c ->> 'access_code', false);
    f := f || pg_temp.p91_eq('e an ordinary coach''s link: Only you, with a new code', concat_ws(':', r ->> 'ok', r ->> 'shared_with_coach', r ->> 'new_code'), 'true:false:true');
    perform pg_temp.p91_server();
    f := f || pg_temp.p91_eq('e ... and the email server hears private', public.alignment_recipients(t_c) ->> 'error', 'private');
    perform pg_temp.p91_admin();
    f := f || pg_temp.p91_eq('e ... and the row is private', (select shared_with_coach::text from public.alignment_sessions where token = t_c), 'false');

    raise exception 'undo' using errcode = 'P0091';
  exception when sqlstate 'P0091' then
    perform pg_temp.p91_admin();
  end;
  f := f || pg_temp.p91_eq('f 091 is recorded', (select count(*)::text from public.migration_log where number = 91), '1');
  f := f || pg_temp.p91_eq('z everything made is undone', (select count(*)::text from auth.users where email like 'partners-091-%'), '0');
  if cardinality(f) > 0 then
    raise exception E'091 FAILED (%):\n%', cardinality(f), array_to_string(f, E'\n');
  end if;
  raise notice '091 CHECKS PASSED';
end
$t$;

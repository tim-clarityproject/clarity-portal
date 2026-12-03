-- =============================================================================
-- 091_partner_answers_always_breakit_test.sql
-- Tries to hide a partner's guest's answers from the partner after 091. RUN ORDER: after
-- 091_partner_answers_always_test.sql. Dry run only, on a local stand-in or the test project. Everything it makes is
-- undone at the end.
--
-- WHAT IT TRIES
--   a  Only you again and again, then You and the partner, then Only you: never private, never a new code
--   b  Only you with a wrong code, the wrong email, or no choice: refused, nothing changed, the code not replaced
--   c  signed out, a signed-in stranger, and the partner themself writing the table straight: no row changes
--      (shared_with_coach or partner_owned)
--   d  the server's key writing shared_with_coach false on a partner's link: it stays shared
--   e  a partner's link inserted private: it is stored shared
--   f  the reads, after all of that: the email server is given the partner, never 'private'
-- It ends with 091 BREAK-IT CHECKS PASSED, or stops with FAILED.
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

create or replace function pg_temp.b91_as(p uuid, p_aal text default 'aal2') returns void language plpgsql as $f$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p, 'role', 'authenticated', 'aal', p_aal)::text, true);
  perform set_config('role', 'authenticated', true);
end $f$;
create or replace function pg_temp.b91_anon() returns void language plpgsql as $f$
begin
  perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
  perform set_config('role', 'anon', true);
end $f$;
create or replace function pg_temp.b91_server() returns void language plpgsql as $f$
begin
  perform set_config('request.jwt.claims', json_build_object('role', 'service_role')::text, true);
  perform set_config('role', 'service_role', true);
end $f$;
create or replace function pg_temp.b91_admin() returns void language plpgsql as $f$
begin
  perform set_config('role', 'none', true);
  perform set_config('request.jwt.claims', '', true);
end $f$;
create or replace function pg_temp.b91_eq(p_name text, p_got text, p_want text) returns text[] language sql as $f$
  select case when p_got is distinct from p_want then array[format('%s: expected %s, got %s', p_name, p_want, coalesce(p_got, 'nothing'))] else '{}'::text[] end;
$f$;
-- A write that may be refused outright (no grant) or change no row (row rules): either way, nothing changes.
create or replace function pg_temp.b91_try(p_sql text) returns void language plpgsql as $f$
begin
  execute p_sql;
exception when others then
  null;
end $f$;

do $t$
declare
  f text[] := '{}';
  partner_u uuid := gen_random_uuid(); stranger_u uuid := gen_random_uuid();
  em constant text := 'guest.b091@example.invalid';
  l jsonb; t text; code text; hash_before text;
  r jsonb; i int;
  t_ins constant text := 'b091-' || md5(random()::text) || md5(random()::text);
begin
  begin
    perform pg_temp.b91_admin();
    insert into auth.users (id, email, aud, role, email_confirmed_at) values
      (partner_u, 'partners-b091-partner@example.invalid', 'authenticated', 'authenticated', now()),
      (stranger_u, 'partners-b091-stranger@example.invalid', 'authenticated', 'authenticated', now());
    insert into public.coaches (user_id, role, display_first_name) values (partner_u, 'partner', 'Pax');
    perform pg_temp.sign_092();
    perform pg_temp.b91_as(partner_u);
    l := public.partner_hc_create('Harbour Rowing', em);
    t := l ->> 'token'; code := l ->> 'access_code';
    perform pg_temp.b91_admin();
    select access_code_hash into hash_before from public.alignment_sessions where token = t;

    -- a
    perform pg_temp.b91_anon();
    for i in 1..3 loop
      r := public.alignment_set_sharing(t, em, code, false);
    end loop;
    r := public.alignment_set_sharing(t, em, code, true);
    r := public.alignment_set_sharing(t, em, code, false);
    f := f || pg_temp.b91_eq('a never private, never a new code', concat_ws(':', r ->> 'shared_with_coach', r ->> 'new_code'), 'true:false');

    -- b
    r := public.alignment_set_sharing(t, em, 'WRONG1', false);
    f := f || pg_temp.b91_eq('b a wrong code is refused', r ->> 'ok', 'false');
    r := public.alignment_set_sharing(t, 'someone.else@example.invalid', code, false);
    f := f || pg_temp.b91_eq('b the wrong email is refused', r ->> 'ok', 'false');
    r := public.alignment_set_sharing(t, em, code, null);
    f := f || pg_temp.b91_eq('b no choice is refused', r ->> 'error', 'invalid');
    perform pg_temp.b91_admin();
    f := f || pg_temp.b91_eq('b nothing changed, the code not replaced', (select concat_ws(':', shared_with_coach, access_code_hash = hash_before, code_reissued_at is null)
      from public.alignment_sessions where token = t), 't:t:t');
    -- (the wrong attempts above count towards the lockout as before; clear them for the rest)
    update public.alignment_sessions set failed_attempts = 0, locked_until = null where token = t;

    -- c
    perform pg_temp.b91_anon();
    perform pg_temp.b91_try(format('update public.alignment_sessions set shared_with_coach = false, partner_owned = false where token = %L', t));
    perform pg_temp.b91_as(stranger_u);
    perform pg_temp.b91_try(format('update public.alignment_sessions set shared_with_coach = false, partner_owned = false where token = %L', t));
    perform pg_temp.b91_as(partner_u);
    perform pg_temp.b91_try(format('update public.alignment_sessions set shared_with_coach = false, partner_owned = false where token = %L', t));
    perform pg_temp.b91_admin();
    f := f || pg_temp.b91_eq('c no one signed in or out changes the row', (select concat_ws(':', shared_with_coach, partner_owned) from public.alignment_sessions where token = t), 't:t');

    -- d
    perform pg_temp.b91_server();
    perform pg_temp.b91_try(format('update public.alignment_sessions set shared_with_coach = false where token = %L', t));
    perform pg_temp.b91_admin();
    update public.alignment_sessions set shared_with_coach = false where token = t;
    f := f || pg_temp.b91_eq('d the server''s key and the owner of the database can''t make it private', (select shared_with_coach::text from public.alignment_sessions where token = t), 'true');

    -- e
    insert into public.alignment_sessions (token, access_code_hash, client_label, respondent_email, created_by, coach_name, coach_user_id, partner_owned, shared_with_coach)
      values (t_ins, extensions.crypt('ABC234', extensions.gen_salt('bf')), 'Insert', 'insert.b091@example.invalid', 'partner', 'Pax', partner_u, true, false);
    f := f || pg_temp.b91_eq('e inserted private, stored shared', (select shared_with_coach::text from public.alignment_sessions where token = t_ins), 'true');

    -- f
    perform pg_temp.b91_server();
    r := public.alignment_recipients(t);
    f := f || pg_temp.b91_eq('f the email server is given the partner', concat_ws(':', r ->> 'ok', r ->> 'coach_email'), 'true:partners-b091-partner@example.invalid');
    perform pg_temp.b91_anon();
    f := f || pg_temp.b91_eq('f the finished email is never refused as private', case when coalesce(public.alignment_email_check(t, em, code, 'complete') ->> 'error', 'none') = 'private' then 'private' else 'ok' end, 'ok');

    raise exception 'undo' using errcode = 'P0091';
  exception when sqlstate 'P0091' then
    perform pg_temp.b91_admin();
  end;
  f := f || pg_temp.b91_eq('z everything made is undone', (select count(*)::text from auth.users where email like 'partners-b091-%'), '0');
  if cardinality(f) > 0 then
    raise exception E'091 BREAK-IT FAILED (%):\n%', cardinality(f), array_to_string(f, E'\n');
  end if;
  raise notice '091 BREAK-IT CHECKS PASSED';
end
$t$;

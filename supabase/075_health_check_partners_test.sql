-- =============================================================================
-- 075_health_check_partners_test.sql
-- Checks supabase/migrations/075_health_check_partners.sql. RUN ORDER: after 075 (twice is fine), then
-- 075_health_check_partners_breakit_test.sql. Dry run only, on a local stand-in or the test project. Everything it
-- makes is undone at the end.
--
-- WHAT IT CHECKS
--   a  a partner, signed in with the code, is no coach (is_coach, my_coach_id, coach_code_ok) but is a partner
--   b  a partner makes a link: its token and code once, their own first name on it, the link theirs
--   c  the partner's list shows their own link alone; their answers show once the guest shares them
--   d  the owner can't read a partner's guest's answers, and sees only counts (sent, finished)
--   e  the guest's welcome reads the partner's first name, and nothing for a link with no coach
--   f  a coach with clients can't become a partner; a partner can't be given a client
--   g  075 is recorded
-- It ends with 075 CHECKS PASSED, or stops with FAILED.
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

create or replace function pg_temp.p75_as(p uuid, p_aal text default 'aal2') returns void language plpgsql as $f$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p, 'role', 'authenticated', 'aal', p_aal)::text, true);
  perform set_config('role', 'authenticated', true);
end $f$;
create or replace function pg_temp.p75_anon() returns void language plpgsql as $f$
begin
  perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
  perform set_config('role', 'anon', true);
end $f$;
create or replace function pg_temp.p75_admin() returns void language plpgsql as $f$
begin
  perform set_config('role', 'none', true);
  perform set_config('request.jwt.claims', '', true);
end $f$;
create or replace function pg_temp.p75_try(p_sql text) returns text language plpgsql as $f$
declare v text;
begin
  execute p_sql into v;
  return coalesce(v, 'null');
exception when others then
  return 'error ' || sqlstate;
end $f$;
create or replace function pg_temp.p75_eq(p_name text, p_got text, p_want text) returns text[] language sql as $f$
  select case when p_got is distinct from p_want then array[format('%s: expected %s, got %s', p_name, p_want, coalesce(p_got, 'nothing'))] else '{}'::text[] end;
$f$;

do $t$
declare
  v91 constant boolean := exists (select 1 from public.migration_log where number = 91); -- 091 ran: a partner's link is always shared
  f text[] := '{}';
  owner_u uuid := gen_random_uuid(); partner_u uuid := gen_random_uuid(); assoc_u uuid := gen_random_uuid();
  owner_c uuid; partner_c uuid; assoc_c uuid;
  p uuid := gen_random_uuid();
  made jsonb; tok text; r jsonb;
begin
  begin
    perform pg_temp.p75_admin();
    insert into auth.users (id, email, aud, role, email_confirmed_at) values
      (owner_u, 'partners-075-owner@example.invalid', 'authenticated', 'authenticated', now()),
      (partner_u, 'partners-075-partner@example.invalid', 'authenticated', 'authenticated', now()),
      (assoc_u, 'partners-075-assoc@example.invalid', 'authenticated', 'authenticated', now());
    -- The stand-in may already have an owner; this test's owner is one more, enough for is_owner().
    insert into public.coaches (user_id, role, display_first_name) values (owner_u, 'owner', 'Olive') returning id into owner_c;
    insert into public.coaches (user_id, role, display_first_name) values (partner_u, 'partner', 'Pax') returning id into partner_c;
    perform pg_temp.sign_092();
    insert into public.coaches (user_id, role, display_first_name) values (assoc_u, 'coach', 'Ari') returning id into assoc_c;
    insert into public.client_profiles (id, coach_id, name, email) values (p, assoc_c, 'Cleo P075', 'cleo.p075@example.invalid');

    -- a
    perform pg_temp.p75_as(partner_u);
    f := f || pg_temp.p75_eq('a not a coach', concat_ws(':', public.is_coach(), public.coach_code_ok(), coalesce(public.my_coach_id()::text, '-')), 'f:f:-');
    f := f || pg_temp.p75_eq('a but a partner', public.partner_code_ok()::text, 'true');
    perform pg_temp.p75_as(partner_u, 'aal1');
    f := f || pg_temp.p75_eq('a only with the code', public.partner_code_ok()::text, 'false');

    -- b
    perform pg_temp.p75_as(partner_u);
    made := public.partner_hc_create('  Harbour   Rowing ', 'Sam.P075@Example.invalid');
    tok := made ->> 'token';
    f := f || pg_temp.p75_eq('b a token and a six-letter code', concat_ws(':', char_length(tok) >= 40, char_length(made ->> 'access_code'), made ->> 'coach_name'), 't:6:Pax');
    perform pg_temp.p75_admin();
    f := f || pg_temp.p75_eq('b the link is the partner''s, its email and name tidied',
      (select concat_ws(':', coach_user_id = partner_u, client_label, respondent_email, status) from public.alignment_sessions where token = tok),
      't:Harbour Rowing:sam.p075@example.invalid:invited');

    -- c
    -- The guest chose "Only you" (044's sharing).
    update public.alignment_sessions set shared_with_coach = false, data = '{"answers":1}'::jsonb where token = tok;
    perform pg_temp.p75_as(partner_u);
    r := public.partner_hc_list();
    f := f || pg_temp.p75_eq('c their own link, alone', concat_ws(':', jsonb_array_length(r), r -> 0 ->> 'label', r -> 0 ->> 'status'), '1:Harbour Rowing:invited');
    f := f || pg_temp.p75_eq('c no answers before the guest shares', concat_ws(':', public.partner_hc_answers(tok) ->> 'shared', public.partner_hc_answers(tok) ? 'data'),
      -- 091 (3 Dec): a partner always sees their guests' answers, so Only you can't hide them any more.
      case when v91 then 'true:t' else 'false:f' end);
    perform pg_temp.p75_admin();
    update public.alignment_sessions set shared_with_coach = true, status = 'complete', completed_at = now() where token = tok;
    perform pg_temp.p75_as(partner_u);
    f := f || pg_temp.p75_eq('c the answers once shared', public.partner_hc_answers(tok) -> 'data' ->> 'answers', '1');

    -- d
    perform pg_temp.p75_as(owner_u);
    f := f || pg_temp.p75_eq('d the owner can''t read them', public.alignment_coach_answers(tok) ->> 'error', 'invalid');
    f := f || pg_temp.p75_eq('d the owner sees only counts', public.partner_hc_counts() -> partner_c::text #>> '{}', '{"sent": 1, "finished": 1}');
    f := f || pg_temp.p75_eq('d nor a partner''s functions', pg_temp.p75_try(format('select public.partner_hc_answers(%L)::text', tok)), 'error 42501');

    -- e
    perform pg_temp.p75_anon();
    f := f || pg_temp.p75_eq('e the guest reads who sent it', public.alignment_sender(tok), 'Pax');
    f := f || pg_temp.p75_eq('e nothing for a made-up token', coalesce(public.alignment_sender(repeat('x', 43)), '-'), '-');

    -- f
    perform pg_temp.p75_admin();
    f := f || pg_temp.p75_eq('f a coach with clients can''t become a partner', pg_temp.p75_try(format('update public.coaches set role = %L where id = %L returning id::text', 'partner', assoc_c)), 'error 23514');
    f := f || pg_temp.p75_eq('f a partner can''t be given a client', pg_temp.p75_try(format('insert into public.client_profiles (coach_id, name, email) values (%L, %L, %L) returning id::text', partner_c, 'Dee P075', 'dee.p075@example.invalid')), 'error 23514');

    raise exception 'undo' using errcode = 'P0075';
  exception when sqlstate 'P0075' then
    perform pg_temp.p75_admin();
  end;
  f := f || pg_temp.p75_eq('g 075 is recorded', (select count(*)::text from public.migration_log where number = 75), '1');
  f := f || pg_temp.p75_eq('z everything made is undone', (select count(*)::text from auth.users where email like 'partners-075-%'), '0');
  if cardinality(f) > 0 then
    raise exception E'075 FAILED (%):\n%', cardinality(f), array_to_string(f, E'\n');
  end if;
  raise notice '075 CHECKS PASSED';
end
$t$;

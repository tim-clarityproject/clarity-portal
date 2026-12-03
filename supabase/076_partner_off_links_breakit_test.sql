-- =============================================================================
-- 076_partner_off_links_breakit_test.sql
-- Tries to break supabase/migrations/076_partner_off_links.sql. RUN ORDER: after 076 and its own test. Dry run only,
-- on a local stand-in or the test project. Everything it makes is undone at the end.
--
-- WHAT IT TRIES
--   a  the helpers and the email server's function, signed out or signed in: refused
--   b  learning anything from an ended link: no answers, no email, no label; a made-up or short token says nothing
--   c  reopening an ended link: the new-code email, a guessed code, many tries (no lockout used up, nothing written)
--   d  the owner, or the switched-off partner, reading or reviving it: refused; the table stays closed
--   e  a disabled link of a switched-off partner stays 'invalid', never naming them
--   f  a long or odd name on the link: one word, at most 60 characters
--   g  the switched-off partner's started guest who chose Only you: the owner is still told nothing
-- It ends with 076 BREAK-IT CHECKS PASSED, or stops with FAILED.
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

create or replace function pg_temp.q76_as(p uuid, p_aal text default 'aal2') returns void language plpgsql as $f$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p, 'role', 'authenticated', 'aal', p_aal)::text, true);
  perform set_config('role', 'authenticated', true);
end $f$;
create or replace function pg_temp.q76_anon() returns void language plpgsql as $f$
begin
  perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
  perform set_config('role', 'anon', true);
end $f$;
create or replace function pg_temp.q76_server() returns void language plpgsql as $f$
begin
  perform set_config('request.jwt.claims', json_build_object('role', 'service_role')::text, true);
  perform set_config('role', 'service_role', true);
end $f$;
create or replace function pg_temp.q76_admin() returns void language plpgsql as $f$
begin
  perform set_config('role', 'none', true);
  perform set_config('request.jwt.claims', '', true);
end $f$;
create or replace function pg_temp.q76_try(p_sql text) returns text language plpgsql as $f$
declare v text;
begin
  execute p_sql into v;
  return coalesce(v, 'null');
exception when others then
  return 'error ' || sqlstate;
end $f$;
create or replace function pg_temp.q76_eq(p_name text, p_got text, p_want text) returns text[] language sql as $f$
  select case when p_got is distinct from p_want then array[format('%s: expected %s, got %s', p_name, p_want, coalesce(p_got, 'nothing'))] else '{}'::text[] end;
$f$;

do $t$
declare
  v91 constant boolean := exists (select 1 from public.migration_log where number = 91); -- 091 ran: a partner's link is always shared
  f text[] := '{}';
  owner_u uuid := gen_random_uuid(); partner_u uuid := gen_random_uuid();
  owner_c uuid; partner_c uuid;
  em constant text := 'guest.q076@example.invalid';
  em2 constant text := 'private.q076@example.invalid';
  em3 constant text := 'off.q076@example.invalid';
  l jsonb; l2 jsonb; l3 jsonb; t text; t2 text; t3 text; r jsonb; i int;
  answers constant jsonb := '{"objective": "076 break-it objective", "csfs": [{"id": "f1", "text": "076 CSF"}], "projects": [{"id": "p1", "text": "076 project"}]}';
begin
  begin
    perform pg_temp.q76_admin();
    insert into auth.users (id, email, aud, role, email_confirmed_at) values
      (owner_u, 'partners-q076-owner@example.invalid', 'authenticated', 'authenticated', now()),
      (partner_u, 'partners-q076-partner@example.invalid', 'authenticated', 'authenticated', now());
    insert into public.coaches (user_id, role, display_first_name) values (owner_u, 'owner', 'Olive') returning id into owner_c;
    insert into public.coaches (user_id, role, display_first_name) values (partner_u, 'partner', 'Pax') returning id into partner_c;
    perform pg_temp.sign_092();
    perform pg_temp.q76_as(partner_u);
    l := public.partner_hc_create('Harbour Rowing', em);
    l2 := public.partner_hc_create('Calder Wolfe', em2);
    l3 := public.partner_hc_create('Tessaline', em3);
    t := l ->> 'token'; t2 := l2 ->> 'token'; t3 := l3 ->> 'token';
    -- The second guest starts and chooses Only you; then the partner is switched off.
    perform pg_temp.q76_anon();
    perform public.alignment_save(t2, em2, l2 ->> 'access_code', answers, null, 0, false);
    perform public.alignment_set_sharing(t2, em2, l2 ->> 'access_code', false);
    perform pg_temp.q76_admin();
    update public.alignment_sessions set link_disabled = true where token = t3;
    update public.coaches set active = false where id = partner_c;

    -- a
    perform pg_temp.q76_anon();
    f := f || pg_temp.q76_eq('a the helper, signed out', pg_temp.q76_try(format('select public._alignment_partner_off(true, %L)::text', partner_u)), 'error 42501');
    f := f || pg_temp.q76_eq('a the name helper, signed out', pg_temp.q76_try('select public._alignment_first_word(''x'')'), 'error 42501');
    f := f || pg_temp.q76_eq('a the recipients, signed out', pg_temp.q76_try(format('select public.alignment_recipients(%L)::text', t)), 'error 42501');
    perform pg_temp.q76_as(owner_u);
    f := f || pg_temp.q76_eq('a the recipients, as the owner', pg_temp.q76_try(format('select public.alignment_recipients(%L)::text', t)), 'error 42501');
    f := f || pg_temp.q76_eq('a the helper, as the owner', pg_temp.q76_try(format('select public._alignment_partner_off(true, %L)::text', partner_u)), 'error 42501');

    -- b
    perform pg_temp.q76_anon();
    r := public.alignment_link_ended(t);
    f := f || pg_temp.q76_eq('b the ended answer holds two things only', (select string_agg(k, ',' order by k) from jsonb_object_keys(r) k), 'ended,name');
    r := public.alignment_open(t, 'someone.else@example.invalid', 'AAAAAA');
    f := f || pg_temp.q76_eq('b wrong details on an ended link learn nothing more', (select string_agg(k, ',' order by k) from jsonb_object_keys(r) k), 'error,message,name,ok');
    f := f || pg_temp.q76_eq('b a made-up token', public.alignment_link_ended(repeat('x', 43))::text, '{"ended": false}');
    f := f || pg_temp.q76_eq('b a short piece of a real token', public.alignment_link_ended(left(t, 31))::text, '{"ended": false}');
    f := f || pg_temp.q76_eq('b no token at all', public.alignment_link_ended(null)::text, '{"ended": false}');

    -- c
    for i in 1..7 loop
      r := public.alignment_open(t, em, 'WRONG' || i);
    end loop;
    f := f || pg_temp.q76_eq('c many tries: still ended, never locked', r ->> 'error', 'ended');
    perform pg_temp.q76_server();
    f := f || pg_temp.q76_eq('c the new-code email for an ended link', public.alignment_new_code_to_send(t, em, l ->> 'access_code') ->> 'error', 'ended');
    perform pg_temp.q76_admin();
    f := f || pg_temp.q76_eq('c nothing was written', (select concat_ws(':', status, version, failed_attempts, locked_until is null, new_code is null) from public.alignment_sessions where token = t), 'invited:0:0:t:t');

    -- d
    perform pg_temp.q76_as(owner_u);
    f := f || pg_temp.q76_eq('d the owner reads nothing', public.alignment_coach_answers(t2) ->> 'error', 'invalid');
    f := f || pg_temp.q76_eq('d the owner can''t start it for them', pg_temp.q76_try(format('update public.alignment_sessions set status = %L where token = %L returning status', 'in_progress', t)), 'error 42501');
    perform pg_temp.q76_as(partner_u);
    f := f || pg_temp.q76_eq('d the switched-off partner lists nothing', pg_temp.q76_try('select public.partner_hc_list()::text'), 'error 42501');
    f := f || pg_temp.q76_eq('d ... can''t make a new link', pg_temp.q76_try('select public.partner_hc_create(''X'', ''x.q076@example.invalid'')::text'), 'error 42501');
    f := f || pg_temp.q76_eq('d ... nor switch themself on', pg_temp.q76_try(format('update public.coaches set active = true where id = %L returning id::text', partner_c)), 'null');
    perform pg_temp.q76_admin();
    f := f || pg_temp.q76_eq('d still switched off', (select active::text from public.coaches where id = partner_c), 'false');

    -- e
    perform pg_temp.q76_anon();
    f := f || pg_temp.q76_eq('e a disabled link stays invalid', concat_ws(':', public.alignment_link_ended(t3) ->> 'ended', coalesce(public.alignment_sender(t3), '-'),
      public.alignment_open(t3, em3, l3 ->> 'access_code') ->> 'error'), 'false:-:invalid');

    -- f
    perform pg_temp.q76_admin();
    update public.alignment_sessions set coach_name = E'  <b>Adie</b>​ ' || repeat('z', 80) where token = t;
    perform pg_temp.q76_anon();
    f := f || pg_temp.q76_eq('f one word of the name', public.alignment_link_ended(t) ->> 'name', E'<b>Adie</b>​');
    perform pg_temp.q76_admin();
    update public.alignment_sessions set coach_name = repeat('y', 90) where token = t;
    perform pg_temp.q76_anon();
    f := f || pg_temp.q76_eq('f at most 60 characters', char_length(public.alignment_link_ended(t) ->> 'name')::text, '60');
    perform pg_temp.q76_admin();
    update public.alignment_sessions set coach_name = '   ' where token = t;
    perform pg_temp.q76_anon();
    r := public.alignment_open(t, em, l ->> 'access_code');
    f := f || pg_temp.q76_eq('f no name: the words still read', concat_ws(':', coalesce(r ->> 'name', '-'), r ->> 'message'), '-:This link has ended. Ask the person who sent it for a new one.');

    -- g
    perform pg_temp.q76_anon();
    f := f || pg_temp.q76_eq('g the started Only you guest''s link has not ended', public.alignment_link_ended(t2) ->> 'ended', 'false');
    perform pg_temp.q76_server();
    r := public.alignment_recipients(t2);
    f := f || pg_temp.q76_eq('g Only you on an off partner: private, and partner_off', concat_ws(':', r ->> 'error', r ->> 'partner_off', r ? 'coach_email'),
      -- 091 (3 Dec): a partner's link is always shared, so the answers still go to the partner (partner_off true).
      case when v91 then 'true:t' else 'private:true:f' end);

    raise exception 'undo' using errcode = 'P0076';
  exception when sqlstate 'P0076' then
    perform pg_temp.q76_admin();
  end;
  f := f || pg_temp.q76_eq('z everything made is undone', (select count(*)::text from auth.users where email like 'partners-q076-%'), '0');
  if cardinality(f) > 0 then
    raise exception E'076 BREAK-IT FAILED (%):\n%', cardinality(f), array_to_string(f, E'\n');
  end if;
  raise notice '076 BREAK-IT CHECKS PASSED';
end
$t$;

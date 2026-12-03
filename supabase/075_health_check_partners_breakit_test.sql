-- =============================================================================
-- 075_health_check_partners_breakit_test.sql
-- Tries to break supabase/migrations/075_health_check_partners.sql. RUN ORDER: after 075 and its own test. Dry run
-- only, on a local stand-in or the test project. Everything it makes is undone at the end.
--
-- WHAT IT TRIES, as a partner signed in with the code, straight at the database (as the API does):
--   a  reading every table in public and the file store: a partner sees no more than any signed-in stranger
--   b  writing a client, a lead, a coaching session, a to-do or an invoice of their own
--   c  the coach functions: the coach list, the client list
--   d  another partner's or the owner's link, by its token
--   e  making themselves owner, or switching themselves back on
--   f  their functions without the code, signed out, or once switched off
--   g  a link for someone else's name, a flood of links, a disabled link's sender
-- It ends with 075 BREAK-IT CHECKS PASSED, or stops with FAILED.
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

create or replace function pg_temp.q75_as(p uuid, p_aal text default 'aal2') returns void language plpgsql as $f$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p, 'role', 'authenticated', 'aal', p_aal)::text, true);
  perform set_config('role', 'authenticated', true);
end $f$;
create or replace function pg_temp.q75_server() returns void language plpgsql as $f$
begin
  perform set_config('request.jwt.claims', json_build_object('role', 'service_role')::text, true);
  perform set_config('role', 'service_role', true);
end $f$;
create or replace function pg_temp.q75_anon() returns void language plpgsql as $f$
begin
  perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
  perform set_config('role', 'anon', true);
end $f$;
create or replace function pg_temp.q75_admin() returns void language plpgsql as $f$
begin
  perform set_config('role', 'none', true);
  perform set_config('request.jwt.claims', '', true);
end $f$;
create or replace function pg_temp.q75_try(p_sql text) returns text language plpgsql as $f$
declare v text;
begin
  execute p_sql into v;
  return coalesce(v, 'null');
exception when others then
  return 'error ' || sqlstate;
end $f$;
-- Rows a statement changed, or its refusal.
create or replace function pg_temp.q75_rows(p_sql text) returns text language plpgsql as $f$
declare n bigint;
begin
  execute p_sql;
  get diagnostics n = row_count;
  return n::text;
exception when others then
  return 'error ' || sqlstate;
end $f$;
create or replace function pg_temp.q75_none(p text) returns text language sql as $f$
  select case when p = '0' or p = 'null' or p = '[]' or p like 'error %' then 'nothing' else p end;
$f$;
create or replace function pg_temp.q75_eq(p_name text, p_got text, p_want text) returns text[] language sql as $f$
  select case when p_got is distinct from p_want then array[format('%s: expected %s, got %s', p_name, p_want, coalesce(p_got, 'nothing'))] else '{}'::text[] end;
$f$;
-- How many rows of each readable table the signed-in caller sees, as one jsonb.
create or replace function pg_temp.q75_seen() returns jsonb language plpgsql as $f$
declare
  t record; n bigint; acc jsonb := '{}'::jsonb;
begin
  for t in
    select c.relname from pg_class c join pg_namespace s on s.oid = c.relnamespace
     where s.nspname = 'public' and c.relkind in ('r', 'p', 'v') and has_table_privilege('authenticated', c.oid, 'select')
     order by 1
  loop
    begin
      execute format('select count(*) from public.%I', t.relname) into n;
    exception when others then
      n := -1;
    end;
    acc := acc || jsonb_build_object(t.relname, n);
  end loop;
  if to_regclass('storage.objects') is not null then
    begin
      execute 'select count(*) from storage.objects' into n;
    exception when others then
      n := -1;
    end;
    acc := acc || jsonb_build_object('storage.objects', n);
  end if;
  return acc;
end $f$;

do $t$
declare
  f text[] := '{}';
  owner_u uuid := gen_random_uuid(); partner_u uuid := gen_random_uuid(); other_u uuid := gen_random_uuid(); stranger_u uuid := gen_random_uuid();
  assoc_u uuid := gen_random_uuid();
  owner_c uuid; partner_c uuid; other_c uuid; assoc_c uuid;
  p uuid := gen_random_uuid();
  tok_mine text; tok_other text; tok_owner text;
  seen_p jsonb; seen_s jsonb; k text; more text[] := '{}';
begin
  begin
    perform pg_temp.q75_admin();
    insert into auth.users (id, email, aud, role, email_confirmed_at) values
      (owner_u, 'partners-075b-owner@example.invalid', 'authenticated', 'authenticated', now()),
      (partner_u, 'partners-075b-partner@example.invalid', 'authenticated', 'authenticated', now()),
      (other_u, 'partners-075b-other@example.invalid', 'authenticated', 'authenticated', now()),
      (stranger_u, 'partners-075b-stranger@example.invalid', 'authenticated', 'authenticated', now()),
      (assoc_u, 'partners-075b-assoc@example.invalid', 'authenticated', 'authenticated', now());
    insert into public.coaches (user_id, role, display_first_name) values (owner_u, 'owner', 'Olive') returning id into owner_c;
    insert into public.coaches (user_id, role, display_first_name) values (partner_u, 'partner', 'Pax') returning id into partner_c;
    perform pg_temp.sign_092();
    insert into public.coaches (user_id, role, display_first_name) values (other_u, 'partner', 'Quin') returning id into other_c;
    perform pg_temp.sign_092();
    insert into public.coaches (user_id, role, display_first_name) values (assoc_u, 'coach', 'Ari') returning id into assoc_c;
    insert into public.client_profiles (id, coach_id, name, email) values (p, assoc_c, 'Cleo Q075', 'cleo.q075@example.invalid');

    perform pg_temp.q75_as(other_u);
    tok_other := public.partner_hc_create('Other Org', 'x.q075@example.invalid') ->> 'token';
    perform pg_temp.q75_as(partner_u);
    tok_mine := public.partner_hc_create('My Org', 'y.q075@example.invalid') ->> 'token';
    perform pg_temp.q75_admin();
    tok_owner := 'q075' || md5(random()::text) || md5(random()::text);
    insert into public.alignment_sessions (token, access_code_hash, client_label, respondent_email, created_by, coach_name, coach_user_id, status, shared_with_coach, data)
      values (tok_owner, 'x', 'Owner Org', 'z.q075@example.invalid', 'test', 'Olive', owner_u, 'complete', true, '{"a":1}');

    -- a: every table, the partner against a signed-in stranger (the partner's own coaches row is the one row more).
    perform pg_temp.q75_as(stranger_u);
    seen_s := pg_temp.q75_seen();
    perform pg_temp.q75_as(partner_u);
    seen_p := pg_temp.q75_seen();
    perform pg_temp.q75_admin();
    for k in select jsonb_object_keys(seen_p) loop
      if (seen_p ->> k)::bigint > coalesce((seen_s ->> k)::bigint, 0) + (case when k = 'coaches' then 1 else 0 end) then
        more := more || format('%s (%s against %s)', k, seen_p ->> k, coalesce(seen_s ->> k, '0'));
      end if;
    end loop;
    f := f || pg_temp.q75_eq('a no table shows a partner more than a stranger', coalesce(array_to_string(more, ', '), ''), '');
    f := f || pg_temp.q75_eq('a the check read the tables', ((select count(*) from jsonb_object_keys(seen_p)) > 50)::text, 'true');

    -- b: writes of their own
    perform pg_temp.q75_as(partner_u);
    f := f || pg_temp.q75_eq('b a client', pg_temp.q75_none(pg_temp.q75_rows(format('insert into public.client_profiles (coach_id, name, email) values (%L, %L, %L)', partner_c, 'Dee', 'dee.q075@example.invalid'))), 'nothing');
    f := f || pg_temp.q75_eq('b a lead', pg_temp.q75_none(pg_temp.q75_rows(format('insert into public.coach_leads (coach_id, name) values (%L, %L)', partner_c, 'Lee'))), 'nothing');
    f := f || pg_temp.q75_eq('b a coaching session', pg_temp.q75_none(pg_temp.q75_rows(format('insert into public.coach_sessions (coach_id, profile_id, starts_at) values (%L, %L, now())', partner_c, p))), 'nothing');
    f := f || pg_temp.q75_eq('b an invoice', pg_temp.q75_none(pg_temp.q75_rows(format('insert into public.invoices (coach_id, profile_id, status, total_minor) values (%L, %L, %L, 1)', partner_c, p, 'draft'))), 'nothing');
    f := f || pg_temp.q75_eq('b another coach''s client changed', pg_temp.q75_none(pg_temp.q75_rows(format('update public.client_profiles set name = %L where id = %L', 'Hacked', p))), 'nothing');

    -- c: the coach functions
    f := f || pg_temp.q75_eq('c the coach list', pg_temp.q75_none(pg_temp.q75_try('select public.coach_list()::text')), 'nothing');
    f := f || pg_temp.q75_eq('c the client list', pg_temp.q75_none(pg_temp.q75_try('select public.coach_client_list()::text')), 'nothing');

    -- d: links not theirs
    f := f || pg_temp.q75_eq('d another partner''s link', public.partner_hc_answers(tok_other) ->> 'error', 'invalid');
    f := f || pg_temp.q75_eq('d the owner''s link', public.partner_hc_answers(tok_owner) ->> 'error', 'invalid');
    f := f || pg_temp.q75_eq('d nor through 044''s own function', public.alignment_coach_answers(tok_owner) ->> 'error', 'invalid');
    f := f || pg_temp.q75_eq('d their list holds theirs alone', (select string_agg(x ->> 'label', ',') from jsonb_array_elements(public.partner_hc_list()) x), 'My Org');
    f := f || pg_temp.q75_eq('d no 036 link maker', pg_temp.q75_try('select public.create_alignment_session(''A'', ''a@example.invalid'', '''')::text'), 'error 42501');
    perform pg_temp.q75_as(owner_u);
    f := f || pg_temp.q75_eq('d the owner can''t read a partner''s', public.alignment_coach_answers(tok_mine) ->> 'error', 'invalid');

    -- e: their own row
    perform pg_temp.q75_as(partner_u);
    f := f || pg_temp.q75_eq('e made owner by themselves', pg_temp.q75_none(pg_temp.q75_rows(format('update public.coaches set role = %L where id = %L', 'owner', partner_c))), 'nothing');
    perform pg_temp.q75_admin();
    f := f || pg_temp.q75_eq('e still a partner', (select role from public.coaches where id = partner_c), 'partner');

    -- f: without the code, signed out, switched off
    perform pg_temp.q75_as(partner_u, 'aal1');
    f := f || pg_temp.q75_eq('f no code: no link made', pg_temp.q75_try('select public.partner_hc_create(''A'', ''a@example.invalid'')::text'), 'error 42501');
    f := f || pg_temp.q75_eq('f no code: no list', pg_temp.q75_try('select public.partner_hc_list()::text'), 'error 42501');
    perform pg_temp.q75_anon();
    f := f || pg_temp.q75_eq('f signed out: nothing', pg_temp.q75_try('select public.partner_hc_list()::text'), 'error 42501');
    perform pg_temp.q75_admin();
    update public.coaches set active = false where id = partner_c;
    perform pg_temp.q75_as(partner_u);
    f := f || pg_temp.q75_eq('f switched off: nothing', pg_temp.q75_try('select public.partner_hc_list()::text'), 'error 42501');
    f := f || pg_temp.q75_eq('f switched off: still no coach', pg_temp.q75_try('select public.my_coach_id()::text'), 'null');
    f := f || pg_temp.q75_eq('f nor back on by themselves', pg_temp.q75_none(pg_temp.q75_rows(format('update public.coaches set active = true where id = %L', partner_c))), 'nothing');
    perform pg_temp.q75_admin();
    update public.coaches set active = true where id = partner_c;

    -- g: names, floods, a disabled link
    perform pg_temp.q75_as(partner_u);
    f := f || pg_temp.q75_eq('g no organisation', pg_temp.q75_try('select public.partner_hc_create(''  '', ''a@example.invalid'')::text'), 'error 22023');
    f := f || pg_temp.q75_eq('g no real email', pg_temp.q75_try('select public.partner_hc_create(''A'', ''not an email'')::text'), 'error 22023');
    perform pg_temp.q75_admin();
    insert into public.alignment_sessions (token, access_code_hash, client_label, respondent_email, created_by, coach_user_id)
      select 'q075flood' || g || md5(random()::text), 'x', 'Flood', 'f@example.invalid', 'test', partner_u from generate_series(1, 49) g;
    perform pg_temp.q75_as(partner_u);
    f := f || pg_temp.q75_eq('g 50 a day at most', pg_temp.q75_try('select public.partner_hc_create(''A'', ''a@example.invalid'')::text'), 'error CC429');
    perform pg_temp.q75_admin();
    update public.alignment_sessions set link_disabled = true where token = tok_mine;
    perform pg_temp.q75_anon();
    f := f || pg_temp.q75_eq('g a disabled link names nobody', coalesce(public.alignment_sender(tok_mine), '-'), '-');
    f := f || pg_temp.q75_eq('g the sender gives a name and nothing else', pg_typeof(public.alignment_sender(tok_other))::text || ':' || public.alignment_sender(tok_other), 'text:Quin');

    -- h: the break-it tester's round (1 Dec): 044's own answers function, without the code, switched off or reset.
    perform pg_temp.q75_admin();
    update public.alignment_sessions set status = 'complete', shared_with_coach = true, data = '{"a":1}', link_disabled = false where token = tok_mine;
    perform pg_temp.q75_as(partner_u);
    f := f || pg_temp.q75_eq('h with the code the partner reads their own', public.alignment_coach_answers(tok_mine) -> 'data' ->> 'a', '1');
    perform pg_temp.q75_as(partner_u, 'aal1');
    f := f || pg_temp.q75_eq('h without the code, nothing', public.alignment_coach_answers(tok_mine) ->> 'error', 'invalid');
    perform pg_temp.q75_admin();
    update public.coaches set active = false where id = partner_c;
    perform pg_temp.q75_as(partner_u);
    f := f || pg_temp.q75_eq('h switched off, nothing', public.alignment_coach_answers(tok_mine) ->> 'error', 'invalid');
    perform pg_temp.q75_admin();
    update public.coaches set active = true where id = partner_c;
    if to_regclass('public.coach_authenticators') is not null then
      insert into public.coach_authenticators (user_id, last_reset_at) values (partner_u, now())
        on conflict (user_id) do update set last_reset_at = now();
      -- A sign-in issued an hour before the reset.
      perform set_config('request.jwt.claims', json_build_object('sub', partner_u, 'role', 'authenticated', 'aal', 'aal2', 'iat', extract(epoch from now() - interval '1 hour')::bigint)::text, true);
      perform set_config('role', 'authenticated', true);
      f := f || pg_temp.q75_eq('h after an authenticator reset, nothing', public.alignment_coach_answers(tok_mine) ->> 'error', 'invalid');
      perform pg_temp.q75_admin();
      delete from public.coach_authenticators where user_id = partner_u;
    end if;

    -- i: the partner's account gone (coach_user_id set null): never the owner's to read.
    update public.alignment_sessions set coach_user_id = null where token = tok_mine;
    perform pg_temp.q75_as(owner_u);
    f := f || pg_temp.q75_eq('i a gone partner''s link is never the owner''s', public.alignment_coach_answers(tok_mine) ->> 'error', 'invalid');
    perform pg_temp.q75_server();
    f := f || pg_temp.q75_eq('i the email server learns it was a partner''s', public.alignment_recipients(tok_mine) ->> 'partner_owned', 'true');
    perform pg_temp.q75_admin();

    -- j: as the owner, through the rules (not as the database's owner): an associate with clients can't become a partner,
    -- and a partner covers no client.
    perform pg_temp.q75_as(owner_u);
    f := f || pg_temp.q75_eq('j the owner can''t make an associate with clients a partner', pg_temp.q75_none(pg_temp.q75_rows(format('update public.coaches set role = %L where id = %L', 'partner', assoc_c))), 'nothing');
    perform pg_temp.q75_admin();
    f := f || pg_temp.q75_eq('j still an associate', (select role from public.coaches where id = assoc_c), 'coach');
    f := f || pg_temp.q75_eq('j a partner covers no client', pg_temp.q75_try(format('insert into public.coach_cover (coach_id, cover_coach_id, profile_id, starts_on, ends_on) values (%L, %L, %L, current_date, current_date + 7) returning id::text', assoc_c, partner_c, p)), 'error 23514');

    -- k: a label's hidden characters are taken out by the database too.
    perform pg_temp.q75_admin();
    delete from public.alignment_sessions where token like 'q075flood%';
    perform pg_temp.q75_as(partner_u);
    tok_other := public.partner_hc_create(E'Ha\u202Erb\u200Bour', 'k.q075@example.invalid') ->> 'token';
    f := f || pg_temp.q75_eq('k no hidden or direction characters', (select x ->> 'label' from jsonb_array_elements(public.partner_hc_list()) x where x ->> 'token' = tok_other), 'Harbour');

    raise exception 'undo' using errcode = 'P0075';
  exception when sqlstate 'P0075' then
    perform pg_temp.q75_admin();
  end;
  f := f || pg_temp.q75_eq('z everything made is undone', (select count(*)::text from auth.users where email like 'partners-075b-%'), '0');
  if cardinality(f) > 0 then
    raise exception E'075 BREAK-IT FAILED (%):\n%', cardinality(f), array_to_string(f, E'\n');
  end if;
  raise notice '075 BREAK-IT CHECKS PASSED';
end
$t$;

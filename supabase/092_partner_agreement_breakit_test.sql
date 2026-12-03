-- =============================================================================
-- 092_partner_agreement_breakit_test.sql
-- Tries to break supabase/migrations/092_partner_agreement.sql. RUN ORDER: after 092 and 092_partner_agreement_test.sql.
-- Dry run only, on a local stand-in or the test project. Everything it makes is undone at the end.
--
-- WHAT IT TRIES
--   a  two signings of one version (two tabs): one record; a second row for the same version is refused outright
--   b  a partner without the 6-digit code, or switched off, can't read or sign the agreement
--   c  nobody but the owner (with the code) saves a partner's details: not the partner, not an associate, not the
--      owner without the code, not someone signed out; and only for a partner
--   d  details carrying the text's own marks (**, {{…}}) or control characters are cleaned, so they can't change the text
--   e  a signed record can't be changed or deleted, and its version's text can't be changed; a published version can't
--      be skipped, and nobody signed in or the server can publish one
--   f  the server-only functions refuse a partner and the owner; the tables refuse everyone signed in or out
--   g  a partner reads only their own record, never another partner's, and can't ask as the owner
--   h  the IP address is the request's own: a partner can't hand one in (there is no such argument), and a missing
--      header leaves it empty
-- It ends with 092 BREAK-IT CHECKS PASSED, or stops with FAILED.
-- =============================================================================
create or replace function pg_temp.q92_as(p uuid, p_aal text default 'aal2') returns void language plpgsql as $f$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p, 'role', 'authenticated', 'aal', p_aal)::text, true);
  perform set_config('role', 'authenticated', true);
end $f$;
create or replace function pg_temp.q92_anon() returns void language plpgsql as $f$
begin
  perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
  perform set_config('role', 'anon', true);
end $f$;
create or replace function pg_temp.q92_server() returns void language plpgsql as $f$
begin
  perform set_config('request.jwt.claims', json_build_object('role', 'service_role')::text, true);
  perform set_config('role', 'service_role', true);
end $f$;
create or replace function pg_temp.q92_admin() returns void language plpgsql as $f$
begin
  perform set_config('role', 'none', true);
  perform set_config('request.jwt.claims', '', true);
end $f$;
create or replace function pg_temp.q92_eq(p_name text, p_got text, p_want text) returns text[] language sql as $f$
  select case when p_got is distinct from p_want then array[format('%s: expected %s, got %s', p_name, p_want, coalesce(p_got, 'nothing'))] else '{}'::text[] end;
$f$;
create or replace function pg_temp.q92_try(p_sql text) returns text language plpgsql as $f$
begin
  execute p_sql;
  return 'ok';
exception when others then
  return sqlstate;
end $f$;

do $t$
declare
  f text[] := '{}';
  owner_u uuid := gen_random_uuid(); partner_u uuid := gen_random_uuid(); other_u uuid := gen_random_uuid(); assoc_u uuid := gen_random_uuid();
  owner_c uuid; partner_c uuid; other_c uuid; assoc_c uuid;
  m jsonb; r1 jsonb; r2 jsonb; v_cur integer; v_id uuid;
  who text; caller uuid;
begin
  begin
    perform pg_temp.q92_admin();
    insert into auth.users (id, email, aud, role, email_confirmed_at) values
      (owner_u, 'partners-q092-owner@example.invalid', 'authenticated', 'authenticated', now()),
      (partner_u, 'partners-q092-partner@example.invalid', 'authenticated', 'authenticated', now()),
      (other_u, 'partners-q092-other@example.invalid', 'authenticated', 'authenticated', now()),
      (assoc_u, 'partners-q092-assoc@example.invalid', 'authenticated', 'authenticated', now());
    insert into public.coaches (user_id, role, display_first_name) values (owner_u, 'owner', 'Olive') returning id into owner_c;
    insert into public.coaches (user_id, role, display_first_name) values (partner_u, 'partner', 'Pax') returning id into partner_c;
    insert into public.coaches (user_id, role, display_first_name) values (other_u, 'partner', 'Quin') returning id into other_c;
    insert into public.coaches (user_id, role, display_first_name) values (assoc_u, 'coach', 'Ari') returning id into assoc_c;
    select max(version) into v_cur from public.partner_agreement_versions;

    -- c (first, so the others have details)
    for who in select unnest(array['partner', 'assoc', 'owner-no-code', 'anon']) loop
      if who = 'anon' then perform pg_temp.q92_anon();
      else perform pg_temp.q92_as(case who when 'partner' then partner_u when 'assoc' then assoc_u else owner_u end, case when who = 'owner-no-code' then 'aal1' else 'aal2' end);
      end if;
      f := f || pg_temp.q92_eq('c ' || who || ' can''t save details', pg_temp.q92_try(format(
        'select public.partner_details_save(%L, ''X Ltd'', null, ''1 Road'', ''Pax Partner'', ''Director'')', partner_c)), '42501');
    end loop;
    perform pg_temp.q92_as(owner_u);
    f := f || pg_temp.q92_eq('c only for a partner', pg_temp.q92_try(format(
      'select public.partner_details_save(%L, ''X Ltd'', null, ''1 Road'', ''Ari Coach'', ''Director'')', assoc_c)), '22023');
    f := f || pg_temp.q92_eq('c the legal name is needed', pg_temp.q92_try(format(
      'select public.partner_details_save(%L, ''  '', null, ''1 Road'', ''Pax Partner'', ''Director'')', partner_c)), '22023');

    -- d
    perform public.partner_details_save(partner_c, E'**Pax {{signer_name}} Ltd**​', '', E'1 Road,\nLeeds', 'Pax  Partner', 'Director');
    perform public.partner_details_save(other_c, 'Quin Ltd', '7654321', '2 Road', 'Quin Other', 'Owner');
    perform pg_temp.q92_admin();
    f := f || pg_temp.q92_eq('d the marks and control characters are cleaned', (select concat_ws('|', party_name, coalesce(company_number, 'none'), registered_address, signer_name)
      from public.partner_details where coach_id = partner_c), 'Pax signer_name Ltd|none|1 Road, Leeds|Pax Partner');
    perform pg_temp.q92_as(partner_u);
    m := public.partner_agreement_mine();
    f := f || pg_temp.q92_eq('d the text keeps its own shape', concat_ws(':', position('**Pax signer_name Ltd**, 1 Road, Leeds ("the Partner")' in m ->> 'text') > 0,
      position('{{' in m ->> 'text') = 0), 't:t');

    -- a
    r1 := public.partner_agreement_sign(v_cur, m ->> 'sha256', 'Pax Partner', true);
    r2 := public.partner_agreement_sign(v_cur, m ->> 'sha256', 'Pax Partner', true);
    f := f || pg_temp.q92_eq('a two signings: the second is "already", the same record', concat_ws(':', r1 ->> 'already', r2 ->> 'already', r1 ->> 'id' = r2 ->> 'id'), 'false:true:t');
    perform pg_temp.q92_admin();
    f := f || pg_temp.q92_eq('a one record', (select count(*)::text from public.partner_agreement_signatures where coach_id = partner_c), '1');
    f := f || pg_temp.q92_eq('a a second row for the version is refused', pg_temp.q92_try(format(
      'insert into public.partner_agreement_signatures (coach_id, version, party_name, registered_address, signer_name, signer_role, signed_name, signed_text, text_sha256, published_at, signed_for) '
      || 'select %L, %s, ''x'', ''x'', ''x'', ''x'', ''xx'', ''x'', repeat(''0'', 64), now(), ''x''', partner_c, v_cur)), '23505');
    v_id := (r1 ->> 'id')::uuid;

    -- b
    perform pg_temp.q92_as(partner_u, 'aal1');
    f := f || pg_temp.q92_eq('b without the code: no reading', pg_temp.q92_try('select public.partner_agreement_mine()'), '42501');
    f := f || pg_temp.q92_eq('b without the code: no signing', pg_temp.q92_try(format('select public.partner_agreement_sign(%s, %L, ''Pax Partner'', true)', v_cur, m ->> 'sha256')), '42501');
    perform pg_temp.q92_admin();
    update public.coaches set active = false where id = other_c;
    perform pg_temp.q92_as(other_u);
    f := f || pg_temp.q92_eq('b switched off: no reading', pg_temp.q92_try('select public.partner_agreement_mine()'), '42501');
    perform pg_temp.q92_admin();
    update public.coaches set active = true where id = other_c;

    -- e
    f := f || pg_temp.q92_eq('e the signed name can''t change', pg_temp.q92_try(format('update public.partner_agreement_signatures set signed_name = ''Someone Else'' where id = %L', v_id)), '23514');
    f := f || pg_temp.q92_eq('e the signed text can''t change', pg_temp.q92_try(format('update public.partner_agreement_signatures set signed_text = ''x'' where id = %L', v_id)), '23514');
    f := f || pg_temp.q92_eq('e the IP can''t change', pg_temp.q92_try(format('update public.partner_agreement_signatures set ip_address = ''1.1.1.1'' where id = %L', v_id)), '23514');
    f := f || pg_temp.q92_eq('e a record can''t be deleted', pg_temp.q92_try(format('delete from public.partner_agreement_signatures where id = %L', v_id)), '23514');
    f := f || pg_temp.q92_eq('e a non-PDF is refused', pg_temp.q92_try(format('update public.partner_agreement_signatures set pdf = convert_to(''hello'', ''UTF8'') where id = %L', v_id)), '22023');
    f := f || pg_temp.q92_eq('e a version''s text can''t change', pg_temp.q92_try(format('update public.partner_agreement_versions set body = body || ''x'' where version = %s', v_cur)), '23514');
    f := f || pg_temp.q92_eq('e a version can''t be deleted', pg_temp.q92_try(format('delete from public.partner_agreement_versions where version = %s', v_cur)), '23514');
    f := f || pg_temp.q92_eq('e a version can''t be skipped', pg_temp.q92_try(format('select public.partner_agreement_publish(%s, (select body from public.partner_agreement_versions where version = %s))', v_cur + 2, v_cur)), '22023');
    perform pg_temp.q92_as(owner_u);
    f := f || pg_temp.q92_eq('e the owner can''t publish through the API', pg_temp.q92_try(format('select public.partner_agreement_publish(%s, ''x'')', v_cur + 1)), '42501');
    perform pg_temp.q92_server();
    f := f || pg_temp.q92_eq('e the server can''t publish', pg_temp.q92_try(format('select public.partner_agreement_publish(%s, ''x'')', v_cur + 1)), '42501');

    -- f
    foreach who in array array['partner', 'owner'] loop
      perform pg_temp.q92_as(case who when 'partner' then partner_u else owner_u end);
      f := f || pg_temp.q92_eq('f ' || who || ': no PDF source', pg_temp.q92_try(format('select public.partner_agreement_pdf_source(%L)', v_id)), '42501');
      f := f || pg_temp.q92_eq('f ' || who || ': no PDF keeping', pg_temp.q92_try(format('select public.partner_agreement_pdf_keep(%L, %L, ''a.pdf'')', v_id, encode(convert_to('%PDF-1', 'UTF8'), 'base64'))), '42501');
      f := f || pg_temp.q92_eq('f ' || who || ': no email claim', pg_temp.q92_try(format('select public.partner_agreement_emailed(%L)', v_id)), '42501');
      f := f || pg_temp.q92_eq('f ' || who || ': no clean-up', pg_temp.q92_try('select public.partner_agreements_cleanup()'), '42501');
      f := f || pg_temp.q92_eq('f ' || who || ': no table read (signatures)', pg_temp.q92_try('select count(*) from public.partner_agreement_signatures'), '42501');
      f := f || pg_temp.q92_eq('f ' || who || ': no table read (details)', pg_temp.q92_try('select count(*) from public.partner_details'), '42501');
      f := f || pg_temp.q92_eq('f ' || who || ': no table read (versions)', pg_temp.q92_try('select count(*) from public.partner_agreement_versions'), '42501');
    end loop;
    perform pg_temp.q92_anon();
    f := f || pg_temp.q92_eq('f signed out: no reading', pg_temp.q92_try('select public.partner_agreement_mine()'), '42501');
    f := f || pg_temp.q92_eq('f signed out: no table', pg_temp.q92_try('select count(*) from public.partner_agreement_signatures'), '42501');

    -- g
    perform pg_temp.q92_as(other_u);
    f := f || pg_temp.q92_eq('g another partner has no record of theirs', public.partner_agreement_record(v_cur) ->> 'error', 'not_signed');
    f := f || pg_temp.q92_eq('g another partner can''t ask as the owner', pg_temp.q92_try(format('select public.partner_agreement_record(%s, %L)', v_cur, partner_c)), '42501');
    f := f || pg_temp.q92_eq('g nor see the owner''s list', pg_temp.q92_try('select public.partner_agreements_for_owner()'), '42501');
    perform pg_temp.q92_as(assoc_u);
    f := f || pg_temp.q92_eq('g an associate can''t read a partner''s record', pg_temp.q92_try(format('select public.partner_agreement_record(%s, %L)', v_cur, partner_c)), '42501');

    -- h
    f := f || pg_temp.q92_eq('h no argument takes an IP', (select count(*)::text from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public' and p.proname = 'partner_agreement_sign' and array_to_string(p.proargnames, ',') ~ 'ip'), '0');
    perform set_config('request.headers', '{}', true);
    perform pg_temp.q92_as(other_u);
    m := public.partner_agreement_mine();
    perform public.partner_agreement_sign(v_cur, m ->> 'sha256', 'Quin Other', true);
    perform pg_temp.q92_admin();
    f := f || pg_temp.q92_eq('h a missing header leaves the IP and browser empty', (select concat_ws(':', coalesce(ip_address, 'none'), coalesce(user_agent, 'none'))
      from public.partner_agreement_signatures where coach_id = other_c), 'none:none');

    raise exception 'undo' using errcode = 'P0092';
  exception when sqlstate 'P0092' then
    perform pg_temp.q92_admin();
  end;
  f := f || pg_temp.q92_eq('z everything made is undone', (select count(*)::text from auth.users where email like 'partners-q092-%'), '0');
  if cardinality(f) > 0 then
    raise exception E'092 BREAK-IT FAILED (%):\n%', cardinality(f), array_to_string(f, E'\n');
  end if;
  raise notice '092 BREAK-IT CHECKS PASSED';
end
$t$;

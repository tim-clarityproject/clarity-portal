-- =============================================================================
-- 092_partner_agreement_test.sql
-- Checks supabase/migrations/092_partner_agreement.sql. RUN ORDER: after 092 (twice is fine), then
-- 092_partner_agreement_breakit_test.sql, then 075's, 076's, 081's and 091's tests again (each now signs its partners).
-- Dry run only, on a local stand-in or the test project. Everything it makes is undone at the end.
--
-- WHAT IT CHECKS
--   a  version 1 is published, with the partner's details as placeholders
--   b  a partner who hasn't signed, signed in with the code: partner_code_ok is false, and no link can be made, listed
--      or read (partner_hc_create, partner_hc_list, partner_hc_answers all refuse)
--   c  before Tim enters the details the agreement isn't ready, and can't be signed
--   d  the owner enters the details; the partner reads the filled text and its SHA-256
--   e  signing is refused without the tick, without a full name, for a text that has changed, and for an old version
--   f  signing keeps the evidence: the exact text and its SHA-256, the name, the time, the version, the IP address and
--      browser from the request (never from the caller), Tim's side (published, "Signed for …")
--   g  then partner_code_ok is true and a link can be made
--   h  signing again (a second tab) answers "already" and keeps one record
--   i  version 2 published: the partner is stopped again until they sign it; a link already sent still opens; after
--      signing both records are kept
--   j  the owner sees each partner's state and records; the PDF is kept once, by the server only
--   k  switched off, the agreement ends; the clean-up deletes records only 6 years after the end
--   l  092 is recorded
-- It ends with 092 CHECKS PASSED, or stops with FAILED.
-- =============================================================================
create or replace function pg_temp.p92_as(p uuid, p_aal text default 'aal2') returns void language plpgsql as $f$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p, 'role', 'authenticated', 'aal', p_aal)::text, true);
  perform set_config('role', 'authenticated', true);
end $f$;
create or replace function pg_temp.p92_anon() returns void language plpgsql as $f$
begin
  perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
  perform set_config('role', 'anon', true);
end $f$;
create or replace function pg_temp.p92_server() returns void language plpgsql as $f$
begin
  perform set_config('request.jwt.claims', json_build_object('role', 'service_role')::text, true);
  perform set_config('role', 'service_role', true);
end $f$;
create or replace function pg_temp.p92_admin() returns void language plpgsql as $f$
begin
  perform set_config('role', 'none', true);
  perform set_config('request.jwt.claims', '', true);
end $f$;
create or replace function pg_temp.p92_eq(p_name text, p_got text, p_want text) returns text[] language sql as $f$
  select case when p_got is distinct from p_want then array[format('%s: expected %s, got %s', p_name, p_want, coalesce(p_got, 'nothing'))] else '{}'::text[] end;
$f$;
-- The error code a statement raises, or 'ok'.
create or replace function pg_temp.p92_try(p_sql text) returns text language plpgsql as $f$
begin
  execute p_sql;
  return 'ok';
exception when others then
  return sqlstate;
end $f$;

do $t$
declare
  f text[] := '{}';
  owner_u uuid := gen_random_uuid(); partner_u uuid := gen_random_uuid();
  owner_c uuid; partner_c uuid;
  m jsonb; r jsonb; l jsonb; rec jsonb;
  v_text text; v_hash text; v_count integer;
begin
  begin
    perform pg_temp.p92_admin();
    -- a
    f := f || pg_temp.p92_eq('a version 1 is published with placeholders',
      (select concat_ws(':', count(*), bool_and(body like '%{{party_name}}%' and body like '%{{signer_name}}%' and body like '# Health Check partner agreement%'))
         from public.partner_agreement_versions where version = 1), '1:t');

    insert into auth.users (id, email, aud, role, email_confirmed_at) values
      (owner_u, 'partners-092-owner@example.invalid', 'authenticated', 'authenticated', now()),
      (partner_u, 'partners-092-partner@example.invalid', 'authenticated', 'authenticated', now());
    insert into public.coaches (user_id, role, display_first_name) values (owner_u, 'owner', 'Olive') returning id into owner_c;
    insert into public.coaches (user_id, role, display_first_name) values (partner_u, 'partner', 'Pax') returning id into partner_c;
    -- The newest version, whatever this database has published since.
    perform set_config('p92.v', (select max(version)::text from public.partner_agreement_versions), true);

    -- b
    perform pg_temp.p92_as(partner_u);
    f := f || pg_temp.p92_eq('b partner_code_ok is false before signing', public.partner_code_ok()::text, 'false');
    f := f || pg_temp.p92_eq('b no link is made', pg_temp.p92_try('select public.partner_hc_create(''Harbour Rowing'', ''guest.p092@example.invalid'')'), '42501');
    f := f || pg_temp.p92_eq('b no list', pg_temp.p92_try('select public.partner_hc_list()'), '42501');
    f := f || pg_temp.p92_eq('b no answers', pg_temp.p92_try('select public.partner_hc_answers(''x'')'), '42501');

    -- c
    m := public.partner_agreement_mine();
    f := f || pg_temp.p92_eq('c not ready before the details', concat_ws(':', m ->> 'ok', m ->> 'ready', m ->> 'signed', coalesce(m ->> 'text', 'none')), 'true:false:false:none');
    f := f || pg_temp.p92_eq('c can''t be signed yet', pg_temp.p92_try(format('select public.partner_agreement_sign(%s, %L, ''Pax Partner'', true)', m ->> 'version', repeat('0', 64))), 'CC409');

    -- d
    perform pg_temp.p92_as(owner_u);
    r := public.partner_details_save(partner_c, 'Example Partners Limited', '01234567', '1 Example Street, Leeds, LS1 1AA', 'Pax Partner', 'Director');
    f := f || pg_temp.p92_eq('d the owner saves the details', r ->> 'ok', 'true');
    perform pg_temp.p92_as(partner_u);
    m := public.partner_agreement_mine();
    v_text := m ->> 'text'; v_hash := m ->> 'sha256';
    f := f || pg_temp.p92_eq('d the text is filled', concat_ws(':',
        position('**Example Partners Limited**, company number 01234567, 1 Example Street, Leeds, LS1 1AA ("the Partner"). The Partner acts through its director, Pax Partner,' in v_text) > 0,
        position('acting through Pax.' in v_text) > 0,
        position('The Partner signs through its director, Pax Partner, by signing it in the Portal.' in v_text) > 0,
        position('{{' in v_text) = 0), 't:t:t:t');
    f := f || pg_temp.p92_eq('d its SHA-256', v_hash, encode(sha256(convert_to(v_text, 'UTF8')), 'hex'));

    -- e
    f := f || pg_temp.p92_eq('e no tick', pg_temp.p92_try(format('select public.partner_agreement_sign(%s, %L, ''Pax Partner'', false)', m ->> 'version', v_hash)), '22023');
    f := f || pg_temp.p92_eq('e no name', pg_temp.p92_try(format('select public.partner_agreement_sign(%s, %L, '' '', true)', m ->> 'version', v_hash)), '22023');
    f := f || pg_temp.p92_eq('e a changed text', pg_temp.p92_try(format('select public.partner_agreement_sign(%s, %L, ''Pax Partner'', true)', m ->> 'version', repeat('a', 64))), 'CC409');
    f := f || pg_temp.p92_eq('e an old version', pg_temp.p92_try(format('select public.partner_agreement_sign(%s, %L, ''Pax Partner'', true)', (m ->> 'version')::int + 1, v_hash)), 'CC409');

    -- f
    perform set_config('request.headers', '{"x-forwarded-for": "203.0.113.9, 10.0.0.1", "user-agent": "Test browser 092"}', true);
    r := public.partner_agreement_sign((m ->> 'version')::int, v_hash, '  Pax   Partner ', true);
    f := f || pg_temp.p92_eq('f signed', concat_ws(':', r ->> 'ok', r ->> 'already'), 'true:false');
    perform pg_temp.p92_admin();
    f := f || pg_temp.p92_eq('f the evidence', (select concat_ws('|', signed_name, signed_text = v_text, text_sha256 = v_hash, ip_address, user_agent,
        version::text = current_setting('p92.v'), signed_for, published_at = (select published_at from public.partner_agreement_versions v where v.version = s.version),
        partner_email, party_name, signer_role, signed_at > now() - interval '1 minute')
      from public.partner_agreement_signatures s where coach_id = partner_c),
      'Pax Partner|t|t|203.0.113.9|Test browser 092|t|Signed for The Clarity Project LTD by Dr Tim Dutton, Director|t|partners-092-partner@example.invalid|Example Partners Limited|Director|t');

    -- g
    perform pg_temp.p92_as(partner_u);
    f := f || pg_temp.p92_eq('g partner_code_ok is true', public.partner_code_ok()::text, 'true');
    l := public.partner_hc_create('Harbour Rowing', 'guest.p092@example.invalid');
    f := f || pg_temp.p92_eq('g a link is made', (l ->> 'token' is not null)::text, 'true');
    f := f || pg_temp.p92_eq('g the agreement reads signed', public.partner_agreement_mine() ->> 'signed', 'true');

    -- h
    r := public.partner_agreement_sign((m ->> 'version')::int, v_hash, 'Pax Partner', true);
    f := f || pg_temp.p92_eq('h again: already', r ->> 'already', 'true');
    f := f || pg_temp.p92_eq('h the partner can''t read the table itself', pg_temp.p92_try('select count(*) from public.partner_agreement_signatures'), '42501');
    perform pg_temp.p92_admin();
    f := f || pg_temp.p92_eq('h one record', (select count(*)::text from public.partner_agreement_signatures where coach_id = partner_c), '1');

    -- i
    perform pg_temp.p92_admin();
    perform public.partner_agreement_publish(current_setting('p92.v')::int + 1,
      replace((select body from public.partner_agreement_versions where version = current_setting('p92.v')::int), 'Version 1, 3 December 2026', 'Version 2'));
    perform pg_temp.p92_as(partner_u);
    m := public.partner_agreement_mine();
    f := f || pg_temp.p92_eq('i a new version stops the partner again', concat_ws(':', m ->> 'signed', public.partner_code_ok(),
      pg_temp.p92_try('select public.partner_hc_create(''Calder Wolfe'', ''guest2.p092@example.invalid'')')), 'false:f:42501');
    perform pg_temp.p92_anon();
    f := f || pg_temp.p92_eq('i a link already sent still opens', public.alignment_open(l ->> 'token', 'guest.p092@example.invalid', l ->> 'access_code') ->> 'ok', 'true');
    perform pg_temp.p92_as(partner_u);
    r := public.partner_agreement_sign((m ->> 'version')::int, m ->> 'sha256', 'Pax Partner', true);
    m := public.partner_agreement_mine();
    f := f || pg_temp.p92_eq('i signed again, both records kept', concat_ws(':', r ->> 'already', m ->> 'signed', jsonb_array_length(m -> 'signatures'), public.partner_code_ok()), 'false:true:2:t');

    -- j
    perform pg_temp.p92_as(owner_u);
    r := public.partner_agreements_for_owner();
    f := f || pg_temp.p92_eq('j the owner sees the state', concat_ws(':', r -> 'partners' -> partner_c::text ->> 'signed_current',
      jsonb_array_length(r -> 'partners' -> partner_c::text -> 'signatures'), r -> 'partners' -> partner_c::text -> 'details' ->> 'party_name'), 'true:2:Example Partners Limited');
    rec := public.partner_agreement_record(current_setting('p92.v')::int, partner_c);
    f := f || pg_temp.p92_eq('j the owner reads a record', concat_ws(':', rec ->> 'ok', rec ->> 'text' = v_text, rec ->> 'ip_address', rec ->> 'pdf_made'), 'true:t:203.0.113.9:false');
    perform pg_temp.p92_as(partner_u);
    f := f || pg_temp.p92_eq('j the partner reads their own', public.partner_agreement_record(current_setting('p92.v')::int) ->> 'sha256', v_hash);
    f := f || pg_temp.p92_eq('j the partner can''t keep a PDF', pg_temp.p92_try(format('select public.partner_agreement_pdf_keep(%L, %L, ''a.pdf'')', rec ->> 'id', encode(convert_to('%PDF-1.7 x', 'UTF8'), 'base64'))), '42501');
    perform pg_temp.p92_server();
    r := public.partner_agreement_pdf_keep((rec ->> 'id')::uuid, encode(convert_to('%PDF-1.7 first', 'UTF8'), 'base64'), 'Partner agreement.pdf');
    f := f || pg_temp.p92_eq('j the server keeps the PDF', r ->> 'kept', 'true');
    r := public.partner_agreement_pdf_keep((rec ->> 'id')::uuid, encode(convert_to('%PDF-1.7 second', 'UTF8'), 'base64'), 'Partner agreement.pdf');
    f := f || pg_temp.p92_eq('j a second PDF is never kept', r ->> 'kept', 'false');
    f := f || pg_temp.p92_eq('j the email is claimed once', concat_ws(':', public.partner_agreement_emailed((rec ->> 'id')::uuid), public.partner_agreement_emailed((rec ->> 'id')::uuid)), 't:f');
    f := f || pg_temp.p92_eq('j the source has both emails', concat_ws(':', public.partner_agreement_pdf_source((rec ->> 'id')::uuid) ->> 'partner_email', (public.partner_agreement_pdf_source((rec ->> 'id')::uuid) ->> 'owner_email') is not null), 'partners-092-partner@example.invalid:t');
    perform pg_temp.p92_as(partner_u);
    f := f || pg_temp.p92_eq('j the partner gets the kept PDF', convert_from(decode(public.partner_agreement_record(current_setting('p92.v')::int) ->> 'pdf', 'base64'), 'UTF8'), '%PDF-1.7 first');

    -- k
    perform pg_temp.p92_admin();
    update public.coaches set active = false where id = partner_c;
    f := f || pg_temp.p92_eq('k switched off, the agreement ends', (select count(*)::text from public.partner_agreement_signatures where coach_id = partner_c and agreement_ended_at is not null), '2');
    f := f || pg_temp.p92_eq('k the clean-up keeps a recent end', public.partner_agreements_cleanup()::text, '0');
    update public.partner_agreement_signatures set agreement_ended_at = now() - interval '6 years 1 day' where coach_id = partner_c;
    select public.partner_agreements_cleanup() into v_count;
    f := f || pg_temp.p92_eq('k 6 years on, the clean-up deletes them', concat_ws(':', v_count >= 2, (select count(*) from public.partner_agreement_signatures where coach_id = partner_c)), 't:0');

    raise exception 'undo' using errcode = 'P0092';
  exception when sqlstate 'P0092' then
    perform pg_temp.p92_admin();
  end;
  f := f || pg_temp.p92_eq('l 092 is recorded', (select count(*)::text from public.migration_log where number = 92), '1');
  f := f || pg_temp.p92_eq('z everything made is undone', (select count(*)::text from auth.users where email like 'partners-092-%'), '0');
  if cardinality(f) > 0 then
    raise exception E'092 FAILED (%):\n%', cardinality(f), array_to_string(f, E'\n');
  end if;
  raise notice '092 CHECKS PASSED';
end
$t$;

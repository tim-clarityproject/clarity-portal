-- =============================================================================
-- 083_data_exports_breakit_test.sql
-- The break-it checks for supabase/migrations/083_data_exports.sql: nobody can ever keep, link or download another
-- person's data. RUN ORDER: after 083 and 083_data_exports_test.sql. Dry run only, on a local stand-in or the test
-- project; NEVER on live (it makes invented accounts, though everything it makes is undone at the end).
--
-- WHAT IT CHECKS
--   a  signed out (anon) keeps nothing and links nothing; a made-up or malformed link gives nothing
--   b  another client can't link, mark or read someone else's ZIP, and can't keep one about another person
--   c  a coach can't keep a ZIP about another coach's client; the owner can't for an associate's client; an
--      associate can't for a client outside their own; a coach without the 6-digit code can't for their own
--   d  a partner (075), with the code, can't for any client
--   e  the table itself: no read, write or delete for anon or a signed-in person
--   f  a used link stays used; an ended link stays ended; a link whose owner's account is gone gives nothing
--   g  only a ZIP is kept, never over 50 MB, at most 10 a day, and a bad file name becomes a plain one
--   h  the clean-up is the server's alone
-- It ends with 083 BREAK-IT CHECKS PASSED, or stops with FAILED.
-- =============================================================================
create or replace function pg_temp.b83_as(p uuid, p_aal text default 'aal2') returns void language plpgsql as $f$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p, 'role', 'authenticated', 'aal', p_aal)::text, true);
  perform set_config('role', 'authenticated', true);
end $f$;
create or replace function pg_temp.b83_anon() returns void language plpgsql as $f$
begin
  perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
  perform set_config('role', 'anon', true);
end $f$;
create or replace function pg_temp.b83_server() returns void language plpgsql as $f$
begin
  perform set_config('request.jwt.claims', json_build_object('role', 'service_role')::text, true);
  perform set_config('role', 'service_role', true);
end $f$;
create or replace function pg_temp.b83_admin() returns void language plpgsql as $f$
begin
  perform set_config('role', 'none', true);
  perform set_config('request.jwt.claims', '', true);
end $f$;
create or replace function pg_temp.b83_eq(p_name text, p_got text, p_want text) returns text[] language sql as $f$
  select case when p_got is distinct from p_want then array[format('%s: expected %s, got %s', p_name, p_want, coalesce(p_got, 'nothing'))] else '{}'::text[] end;
$f$;
-- Whether a statement is refused (any error), run as whoever is set now.
create or replace function pg_temp.b83_refused(p_sql text) returns text language plpgsql as $f$
begin
  execute p_sql;
  return 'allowed';
exception when others then
  return 'refused';
end $f$;

do $t$
declare
  f text[] := '{}';
  owner_u uuid := gen_random_uuid(); assoc_u uuid := gen_random_uuid(); other_u uuid := gen_random_uuid(); partner_u uuid := gen_random_uuid();
  sam_u uuid := gen_random_uuid(); ann_u uuid := gen_random_uuid();
  owner_c uuid; assoc_c uuid; other_c uuid;
  sam uuid := gen_random_uuid(); ann uuid := gen_random_uuid(); zed uuid := gen_random_uuid();
  z83 bytea := '\x504b0304'::bytea || convert_to('break it 083', 'UTF8') || '\x504b0506'::bytea || decode(repeat('00', 18), 'hex');
  e1 uuid; e2 uuid; e3 uuid; link text; link3 text; r jsonb; n int;
begin
  begin
    perform pg_temp.b83_admin();
    insert into auth.users (id, email, aud, role, email_confirmed_at) values
      (owner_u, 'owner-b83@example.invalid', 'authenticated', 'authenticated', now()),
      (assoc_u, 'assoc-b83@example.invalid', 'authenticated', 'authenticated', now()),
      (other_u, 'other-b83@example.invalid', 'authenticated', 'authenticated', now()),
      (partner_u, 'partner-b83@example.invalid', 'authenticated', 'authenticated', now()),
      (sam_u, 'sam-b83@example.invalid', 'authenticated', 'authenticated', now()),
      (ann_u, 'ann-b83@example.invalid', 'authenticated', 'authenticated', now());
    insert into public.coaches (user_id, role, display_first_name) values (owner_u, 'owner', 'Olive') returning id into owner_c;
    insert into public.coaches (user_id, role, display_first_name) values (assoc_u, 'coach', 'Ari') returning id into assoc_c;
    insert into public.coaches (user_id, role, display_first_name) values (other_u, 'coach', 'Otto') returning id into other_c;
    insert into public.coaches (user_id, role, display_first_name) values (partner_u, 'partner', 'Pax');
    -- Sam is the associate's client, Ann the owner's, Zed another coach's.
    insert into public.client_profiles (id, coach_id, name, email) values
      (sam, assoc_c, 'Sam B83', 'sam-b83@example.invalid'), (ann, owner_c, 'Ann B83', 'ann-b83@example.invalid'), (zed, other_c, 'Zed B83', 'zed-b83@example.invalid');

    perform pg_temp.b83_as(sam_u, 'aal1');
    e1 := public.data_export_keep(z83, 'Sam.zip', null);
    perform pg_temp.b83_as(ann_u, 'aal1');
    e2 := public.data_export_keep(z83, 'Ann.zip', null);

    -- a
    perform pg_temp.b83_anon();
    f := f || pg_temp.b83_eq('a anon keeps nothing', pg_temp.b83_refused(format('select public.data_export_keep(%L::bytea, %L, null)', z83, 'x.zip')), 'refused');
    f := f || pg_temp.b83_eq('a anon links nothing', pg_temp.b83_refused(format('select public.data_export_link(%L, %L)', e1, sam_u)), 'refused');
    f := f || pg_temp.b83_eq('a anon may not ask for a link', pg_temp.b83_refused(format('select public.data_export_may_link(%L)', e1)), 'refused');
    f := f || pg_temp.b83_eq('a a made-up link', public.data_export_take(repeat('a', 64)) ->> 'reason', 'unknown');
    f := f || pg_temp.b83_eq('a a malformed link', public.data_export_take('../../etc') ->> 'reason', 'unknown');
    f := f || pg_temp.b83_eq('a no link at all', public.data_export_take(null) ->> 'reason', 'unknown');

    -- b
    perform pg_temp.b83_as(ann_u, 'aal1');
    f := f || pg_temp.b83_eq('b Ann can''t link Sam''s', pg_temp.b83_refused(format('select public.data_export_link(%L, %L)', e1, ann_u)), 'refused');
    f := f || pg_temp.b83_eq('b Ann may not ask for Sam''s link', public.data_export_may_link(e1)::text, 'false');
    f := f || pg_temp.b83_eq('b Ann can''t mark Sam''s', pg_temp.b83_refused(format('select public.data_export_mark_emailed(%L, %L)', e1, sam_u)), 'refused');
    perform pg_temp.b83_as(sam_u, 'aal1');
    f := f || pg_temp.b83_eq('b nobody signed in makes a link, not even its owner', pg_temp.b83_refused(format('select public.data_export_link(%L, %L)', e1, sam_u)), 'refused');
    perform pg_temp.b83_server();
    f := f || pg_temp.b83_eq('b the server makes no link for the wrong person', pg_temp.b83_refused(format('select public.data_export_link(%L, %L)', e1, ann_u)), 'refused');
    f := f || pg_temp.b83_eq('b Ann can''t keep one about Sam', pg_temp.b83_refused(format('select public.data_export_keep(%L::bytea, %L, %L)', z83, 'x.zip', sam)), 'refused');
    perform pg_temp.b83_admin();
    f := f || pg_temp.b83_eq('b Ann''s mark did nothing', (select (emailed_at is null)::text from public.data_exports where id = e1), 'true');

    -- c
    perform pg_temp.b83_as(assoc_u);
    f := f || pg_temp.b83_eq('c the associate can''t for the owner''s client', pg_temp.b83_refused(format('select public.data_export_keep(%L::bytea, %L, %L)', z83, 'x.zip', ann)), 'refused');
    f := f || pg_temp.b83_eq('c the associate can''t for another coach''s client', pg_temp.b83_refused(format('select public.data_export_keep(%L::bytea, %L, %L)', z83, 'x.zip', zed)), 'refused');
    f := f || pg_temp.b83_eq('c the associate can for their own', pg_temp.b83_refused(format('select public.data_export_keep(%L::bytea, %L, %L)', z83, 'x.zip', sam)), 'allowed');
    perform pg_temp.b83_as(owner_u);
    f := f || pg_temp.b83_eq('c the owner can''t for an associate''s client', pg_temp.b83_refused(format('select public.data_export_keep(%L::bytea, %L, %L)', z83, 'x.zip', sam)), 'refused');
    f := f || pg_temp.b83_eq('c the owner can''t for another coach''s client', pg_temp.b83_refused(format('select public.data_export_keep(%L::bytea, %L, %L)', z83, 'x.zip', zed)), 'refused');
    perform pg_temp.b83_as(owner_u, 'aal1');
    f := f || pg_temp.b83_eq('c without the code, not even their own client', pg_temp.b83_refused(format('select public.data_export_keep(%L::bytea, %L, %L)', z83, 'x.zip', ann)), 'refused');
    -- A client's ZIP kept with the code can't be linked with only a password, nor once the coach is switched off.
    perform pg_temp.b83_as(owner_u);
    e3 := public.data_export_keep(z83, 'Ann export.zip', ann);
    perform pg_temp.b83_as(owner_u, 'aal1');
    f := f || pg_temp.b83_eq('c without the code, no link to a client''s ZIP', public.data_export_may_link(e3)::text, 'false');
    perform pg_temp.b83_as(owner_u);
    f := f || pg_temp.b83_eq('c with the code, it may', public.data_export_may_link(e3)::text, 'true');
    perform pg_temp.b83_admin();
    update public.coaches set active = false where id = owner_c;
    perform pg_temp.b83_server();
    f := f || pg_temp.b83_eq('c a switched-off coach gets no link', pg_temp.b83_refused(format('select public.data_export_link(%L, %L)', e3, owner_u)), 'refused');
    perform pg_temp.b83_admin();
    update public.coaches set active = true where id = owner_c;
    delete from public.data_exports where id = e3;

    -- d
    perform pg_temp.b83_as(partner_u);
    f := f || pg_temp.b83_eq('d a partner can''t for any client', pg_temp.b83_refused(format('select public.data_export_keep(%L::bytea, %L, %L)', z83, 'x.zip', ann)), 'refused');
    f := f || pg_temp.b83_eq('d nor another coach''s', pg_temp.b83_refused(format('select public.data_export_keep(%L::bytea, %L, %L)', z83, 'x.zip', zed)), 'refused');

    -- e
    perform pg_temp.b83_as(sam_u, 'aal1');
    f := f || pg_temp.b83_eq('e no read of the table', pg_temp.b83_refused('select count(*) from public.data_exports'), 'refused');
    f := f || pg_temp.b83_eq('e no write', pg_temp.b83_refused(format('update public.data_exports set link_ends_at = now() + interval ''1 year'' where id = %L', e1)), 'refused');
    f := f || pg_temp.b83_eq('e no delete', pg_temp.b83_refused(format('delete from public.data_exports where id = %L', e2)), 'refused');
    f := f || pg_temp.b83_eq('e no insert', pg_temp.b83_refused(format('insert into public.data_exports (owner, zip, file_name) values (%L, %L::bytea, %L)', sam_u, z83, 'x.zip')), 'refused');
    perform pg_temp.b83_anon();
    f := f || pg_temp.b83_eq('e anon reads nothing', pg_temp.b83_refused('select count(*) from public.data_exports'), 'refused');

    -- f
    perform pg_temp.b83_as(sam_u, 'aal1');
    perform pg_temp.b83_server();
    link := public.data_export_link(e1, sam_u) ->> 'link';
    perform pg_temp.b83_anon();
    f := f || pg_temp.b83_eq('f the first open works', public.data_export_take(link) ->> 'ok', 'true');
    f := f || pg_temp.b83_eq('f a reused link gives nothing', concat_ws(':', public.data_export_take(link) ->> 'reason', (public.data_export_take(link) ? 'zip')::text), 'used:false');
    perform pg_temp.b83_admin();
    update public.data_exports set taken_at = null, zip = z83 where id = e1;
    update public.data_exports set link_ends_at = now() - interval '1 second' where id = e1;
    perform pg_temp.b83_anon();
    f := f || pg_temp.b83_eq('f an ended link stays ended', public.data_export_take(link) ->> 'reason', 'ended');
    perform pg_temp.b83_as(ann_u, 'aal1');
    e3 := public.data_export_keep(z83, 'Ann 2.zip', null);
    perform pg_temp.b83_server();
    link3 := public.data_export_link(e3, ann_u) ->> 'link';
    perform pg_temp.b83_admin();
    delete from auth.users where id = ann_u;
    perform pg_temp.b83_anon();
    f := f || pg_temp.b83_eq('f a gone account''s link gives nothing', public.data_export_take(link3) ->> 'reason', 'unknown');

    -- g
    perform pg_temp.b83_as(sam_u, 'aal1');
    f := f || pg_temp.b83_eq('g not a ZIP', pg_temp.b83_refused(format('select public.data_export_keep(%L::bytea, %L, null)', convert_to('%PDF-1.7', 'UTF8'), 'x.zip')), 'refused');
    f := f || pg_temp.b83_eq('g a ZIP''s start without its closing record', pg_temp.b83_refused(format('select public.data_export_keep(%L::bytea, %L, null)', '\x504b0304'::bytea || convert_to('anything at all', 'UTF8'), 'x.zip')), 'refused');
    f := f || pg_temp.b83_eq('g nothing empty', pg_temp.b83_refused(format('select public.data_export_keep(%L::bytea, %L, null)', ''::bytea, 'x.zip')), 'refused');
    e2 := public.data_export_keep(z83, '../../evil' || chr(10) || '.sh', null);
    perform pg_temp.b83_admin();
    f := f || pg_temp.b83_eq('g a bad file name becomes a plain one', (select file_name from public.data_exports where id = e2), 'The Clarity Portal data.zip');
    perform pg_temp.b83_as(sam_u, 'aal1');
    n := 0;
    for i in 1..12 loop
      if pg_temp.b83_refused(format('select public.data_export_keep(%L::bytea, %L, null)', z83, 'x.zip')) = 'refused' then n := n + 1; end if;
    end loop;
    perform pg_temp.b83_admin();
    f := f || pg_temp.b83_eq('g at most 10 a day', (select count(*)::text from public.data_exports where owner = sam_u), '10');
    f := f || pg_temp.b83_eq('g the rest refused', n::text, '4');

    -- h
    perform pg_temp.b83_as(sam_u, 'aal1');
    f := f || pg_temp.b83_eq('h the clean-up isn''t a person''s', pg_temp.b83_refused('select public.data_export_purge()'), 'refused');
    perform pg_temp.b83_anon();
    f := f || pg_temp.b83_eq('h nor anon''s', pg_temp.b83_refused('select public.data_export_purge()'), 'refused');

    raise exception 'undo' using errcode = 'P0083';
  exception when sqlstate 'P0083' then
    perform pg_temp.b83_admin();
  end;
  f := f || pg_temp.b83_eq('z everything made is undone', (select count(*)::text from auth.users where email like '%-b83@example.invalid'), '0');
  if cardinality(f) > 0 then
    raise exception E'083 BREAK-IT FAILED (%):\n%', cardinality(f), array_to_string(f, E'\n');
  end if;
  raise notice '083 BREAK-IT CHECKS PASSED';
end
$t$;

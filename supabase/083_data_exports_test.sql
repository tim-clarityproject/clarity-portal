-- =============================================================================
-- 083_data_exports_test.sql
-- Checks supabase/migrations/083_data_exports.sql. RUN ORDER: after 083 (twice is fine), then
-- 083_data_exports_breakit_test.sql. Dry run only, on a local stand-in or the test project; NEVER on live (it makes
-- invented accounts, though everything it makes is undone at the end).
--
-- WHAT IT CHECKS
--   a  a client keeps their own ZIP; it is theirs, with no link yet
--   b  its link: made once (64 hex characters, 7 days), the email their own account's; a second ask makes none
--   c  the link gives the ZIP once, exactly as kept; then it says used, and the bytes are emptied
--   d  a link past its 7 days says ended and gives nothing
--   e  a coach with the code keeps one of their own client's ZIPs, with its link
--   f  the clean-up deletes what is 8 days old and keeps what is newer
--   g  083 is recorded
-- It ends with 083 CHECKS PASSED, or stops with FAILED.
-- =============================================================================
create or replace function pg_temp.f83_as(p uuid, p_aal text default 'aal2') returns void language plpgsql as $f$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p, 'role', 'authenticated', 'aal', p_aal)::text, true);
  perform set_config('role', 'authenticated', true);
end $f$;
create or replace function pg_temp.f83_anon() returns void language plpgsql as $f$
begin
  perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
  perform set_config('role', 'anon', true);
end $f$;
create or replace function pg_temp.f83_server() returns void language plpgsql as $f$
begin
  perform set_config('request.jwt.claims', json_build_object('role', 'service_role')::text, true);
  perform set_config('role', 'service_role', true);
end $f$;
create or replace function pg_temp.f83_admin() returns void language plpgsql as $f$
begin
  perform set_config('role', 'none', true);
  perform set_config('request.jwt.claims', '', true);
end $f$;
create or replace function pg_temp.f83_eq(p_name text, p_got text, p_want text) returns text[] language sql as $f$
  select case when p_got is distinct from p_want then array[format('%s: expected %s, got %s', p_name, p_want, coalesce(p_got, 'nothing'))] else '{}'::text[] end;
$f$;

do $t$
declare
  f text[] := '{}';
  coach_u uuid := gen_random_uuid(); sam_u uuid := gen_random_uuid();
  c uuid; sam uuid := gen_random_uuid();
  -- A ZIP's first and closing records round some words, as data_export_keep checks.
  z83 bytea := '\x504b0304'::bytea || convert_to('a small zip for 083', 'UTF8') || '\x504b0506'::bytea || decode(repeat('00', 18), 'hex');
  e1 uuid; e2 uuid; old uuid; r jsonb; link text; link2 text;
begin
  begin
    perform pg_temp.f83_admin();
    insert into auth.users (id, email, aud, role, email_confirmed_at) values
      (coach_u, 'coach-083@example.invalid', 'authenticated', 'authenticated', now()),
      (sam_u, 'sam-083@example.invalid', 'authenticated', 'authenticated', now());
    insert into public.coaches (user_id, role, display_first_name, email) values (coach_u, 'coach', 'Cory', 'coach-083@example.invalid') returning id into c;
    insert into public.client_profiles (id, coach_id, name, email) values (sam, c, 'Sam F083', 'sam-083@example.invalid');

    -- a
    perform pg_temp.f83_as(sam_u, 'aal1');
    e1 := public.data_export_keep(z83, 'Sam F083, The Clarity Portal data, 2026-12-02.zip', null);
    perform pg_temp.f83_admin();
    f := f || pg_temp.f83_eq('a kept, theirs, no link', (select concat_ws(':', owner = sam_u, profile_id is null, link_hash is null, file_name) from public.data_exports where id = e1),
      't:t:t:Sam F083, The Clarity Portal data, 2026-12-02.zip');

    -- b: the server checks as Sam, then makes the link with its own key
    perform pg_temp.f83_as(sam_u, 'aal1');
    f := f || pg_temp.f83_eq('b Sam may have its link', public.data_export_may_link(e1)::text, 'true');
    perform pg_temp.f83_server();
    r := public.data_export_link(e1, sam_u);
    link := r ->> 'link';
    f := f || pg_temp.f83_eq('b the link is 64 hex characters', (link ~ '^[0-9a-f]{64}$')::text, 'true');
    f := f || pg_temp.f83_eq('b it goes to their own email', r ->> 'email', 'sam-083@example.invalid');
    f := f || pg_temp.f83_eq('b a second ask makes none', public.data_export_link(e1, sam_u) ->> 'reason', 'made');
    perform public.data_export_mark_emailed(e1, sam_u);
    perform pg_temp.f83_as(sam_u, 'aal1');
    f := f || pg_temp.f83_eq('b once made, Sam may not ask again', public.data_export_may_link(e1)::text, 'false');
    perform pg_temp.f83_admin();
    f := f || pg_temp.f83_eq('b 7 days, the hash kept and never the link', (select concat_ws(':', link_ends_at between now() + interval '6 days 23 hours' and now() + interval '7 days 1 minute', link_hash <> link, emailed_at is not null) from public.data_exports where id = e1), 't:t:t');

    -- c
    perform pg_temp.f83_anon();
    r := public.data_export_take(link);
    f := f || pg_temp.f83_eq('c the link gives the ZIP as kept', concat_ws(':', r ->> 'ok', decode(r ->> 'zip', 'base64') = z83, r ->> 'file_name'), 'true:t:Sam F083, The Clarity Portal data, 2026-12-02.zip');
    f := f || pg_temp.f83_eq('c a second open says used', public.data_export_take(link) ->> 'reason', 'used');
    perform pg_temp.f83_admin();
    f := f || pg_temp.f83_eq('c the bytes are emptied', (select octet_length(zip)::text from public.data_exports where id = e1), '0');

    -- d
    perform pg_temp.f83_as(sam_u, 'aal1');
    e2 := public.data_export_keep(z83, 'x.zip', null);
    perform pg_temp.f83_server();
    link2 := public.data_export_link(e2, sam_u) ->> 'link';
    perform pg_temp.f83_admin();
    update public.data_exports set link_ends_at = now() - interval '1 minute', created_at = now() - interval '8 days 1 minute' where id = e2;
    perform pg_temp.f83_anon();
    r := public.data_export_take(link2);
    f := f || pg_temp.f83_eq('d an ended link gives nothing', concat_ws(':', r ->> 'ok', r ->> 'reason', r ? 'zip'), 'false:ended:f');

    -- e
    perform pg_temp.f83_as(coach_u);
    old := public.data_export_keep(z83, 'Sam F083 export.zip', sam);
    f := f || pg_temp.f83_eq('e the coach may have its link', public.data_export_may_link(old)::text, 'true');
    perform pg_temp.f83_server();
    f := f || pg_temp.f83_eq('e a coach''s own client: kept and linked', public.data_export_link(old, coach_u) ->> 'client', 'true');
    perform pg_temp.f83_admin();
    f := f || pg_temp.f83_eq('e it is the coach''s, about Sam', (select concat_ws(':', owner = coach_u, profile_id = sam) from public.data_exports where id = old), 't:t');

    -- f
    perform public.data_export_purge();
    f := f || pg_temp.f83_eq('f the 8-day-old one is gone, the newer kept', (select string_agg((id = e2)::text, ',') from public.data_exports where id in (e1, e2, old)), 'false,false');

    raise exception 'undo' using errcode = 'P0083';
  exception when sqlstate 'P0083' then
    perform pg_temp.f83_admin();
  end;
  f := f || pg_temp.f83_eq('g 083 is recorded', (select count(*)::text from public.migration_log where number = 83), '1');
  f := f || pg_temp.f83_eq('z everything made is undone', (select count(*)::text from auth.users where email like '%-083@example.invalid'), '0');
  if cardinality(f) > 0 then
    raise exception E'083 FAILED (%):\n%', cardinality(f), array_to_string(f, E'\n');
  end if;
  raise notice '083 CHECKS PASSED';
end
$t$;

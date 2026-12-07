-- =============================================================================
-- 100_app_errors_test.sql
-- Checks supabase/migrations/100_app_errors.sql. RUN ORDER: after 100 (twice is fine). Dry run only, on a local
-- stand-in or the test project. Everything it makes is undone at the end.
--
-- WHAT IT CHECKS
--   a  the table holds no person: no user id, email or name column; row security on, nobody may read or write it
--      directly; the functions are SECURITY DEFINER with an empty search_path
--   b  the role is worked out by the database: visitor, guest (only when not signed in), client, coach, owner,
--      partner, server; a client can't claim to be a guest, and only the server's reports are kind 'server'
--   c  scrubbing: email addresses, ids, tokens, keys, link queries and long numbers never reach the table; a page's
--      ids and tokens read :id; lengths are capped; a browser that isn't plain words is Unknown
--   d  the same error within an hour adds to its count (one row); after an hour it's a new row
--   e  limits: at most 10 reports a call and 8,000 characters; 30 from one tab in 10 minutes, then nothing kept;
--      another tab still goes; a new 10 minutes starts again
--   f  only the owner with the 6-digit code reads the summary: counts by page for the last 7 days and the newest 10;
--      an older error isn't counted; a coach, a client and anyone signed out are refused
--   g  the nightly clean-up deletes errors last seen over 90 days ago and keeps the rest
--   h  100 is recorded
-- It ends with 100 CHECKS PASSED, or stops with FAILED.
-- =============================================================================
create or replace function pg_temp.e100_as(p uuid, p_aal text default 'aal2') returns void language plpgsql as $f$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p, 'role', 'authenticated', 'aal', p_aal)::text, true);
  perform set_config('role', 'authenticated', true);
end $f$;
create or replace function pg_temp.e100_anon() returns void language plpgsql as $f$
begin
  perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
  perform set_config('role', 'anon', true);
end $f$;
create or replace function pg_temp.e100_server() returns void language plpgsql as $f$
begin
  perform set_config('request.jwt.claims', json_build_object('role', 'service_role')::text, true);
  perform set_config('role', 'service_role', true);
end $f$;
create or replace function pg_temp.e100_admin() returns void language plpgsql as $f$
begin
  perform set_config('role', 'none', true);
  perform set_config('request.jwt.claims', '', true);
end $f$;
create or replace function pg_temp.e100_eq(p_name text, p_got text, p_want text) returns text[] language sql as $f$
  select case when p_got is distinct from p_want then array[format('%s: expected %s, got %s', p_name, p_want, coalesce(p_got, 'nothing'))] else '{}'::text[] end;
$f$;
create or replace function pg_temp.e100_try(p_sql text) returns text language plpgsql as $f$
begin
  execute p_sql;
  return 'ok';
exception when others then
  return sqlstate;
end $f$;
create or replace function pg_temp.e100_one(p_msg text, p_page text default '/welcome', p_kind text default 'error') returns jsonb language sql as $f$
  select jsonb_build_array(jsonb_build_object('kind', p_kind, 'page', p_page, 'message', p_msg, 'browser', 'Chrome 131, macOS', 'count', 1));
$f$;

do $t$
declare
  f text[] := '{}';
  owner_u uuid := gen_random_uuid(); coach_u uuid := gen_random_uuid(); partner_u uuid := gen_random_uuid(); client_u uuid := gen_random_uuid();
  got text := '';
  s jsonb;
  i int;
  v_big jsonb;
begin
  begin
    perform pg_temp.e100_admin();
    delete from public.app_errors;
    delete from public.app_error_limits;
    -- a
    f := f || pg_temp.e100_eq('a no person in the table',
      (select string_agg(column_name, ',' order by ordinal_position) from information_schema.columns where table_schema = 'public' and table_name = 'app_errors'),
      'id,kind,page,role,message,browser,count,first_at,last_at,fingerprint');
    f := f || pg_temp.e100_eq('a row security on, no rules',
      (select concat_ws(':', c.relrowsecurity, (select count(*) from pg_policies p where p.tablename in ('app_errors', 'app_error_limits')))
         from pg_class c where c.oid = 'public.app_errors'::regclass), 't:0');
    f := f || pg_temp.e100_eq('a SECURITY DEFINER with an empty search_path',
      (select string_agg(concat_ws(':', proname, prosecdef, array_to_string(proconfig, ',')), ' ' order by proname) from pg_proc
        where pronamespace = 'public'::regnamespace and proname in ('app_error_report', 'app_errors_summary', 'app_errors_purge')),
      'app_error_report:t:search_path="" app_errors_purge:t:search_path="" app_errors_summary:t:search_path=""');

    insert into auth.users (id, email, aud, role, email_confirmed_at) values
      (owner_u, 'owner.e100@example.invalid', 'authenticated', 'authenticated', now()),
      (coach_u, 'coach.e100@example.invalid', 'authenticated', 'authenticated', now()),
      (partner_u, 'partner.e100@example.invalid', 'authenticated', 'authenticated', now()),
      (client_u, 'client.e100@example.invalid', 'authenticated', 'authenticated', now());
    update public.coaches set role = 'coach' where role = 'owner';
    insert into public.coaches (user_id, role, display_first_name) values (owner_u, 'owner', 'Olive'), (coach_u, 'coach', 'Cora'), (partner_u, 'partner', 'Pax');

    -- the tables themselves: nobody reads or writes them directly
    perform pg_temp.e100_anon();
    f := f || pg_temp.e100_eq('a signed out can''t read the table', pg_temp.e100_try('select * from public.app_errors'), '42501');
    perform pg_temp.e100_as(owner_u);
    f := f || pg_temp.e100_eq('a the owner can''t read the table directly', pg_temp.e100_try('select * from public.app_errors'), '42501');
    f := f || pg_temp.e100_eq('a nor write it', pg_temp.e100_try('insert into public.app_errors (kind, page, role, message, browser, fingerprint) values (''error'', ''/'', ''owner'', ''x'', ''x'', md5(''x''))'), '42501');
    f := f || pg_temp.e100_eq('a nor the limits', pg_temp.e100_try('select * from public.app_error_limits'), '42501');
    f := f || pg_temp.e100_eq('a nor run the clean-up', pg_temp.e100_try('select public.app_errors_purge()'), '42501');

    -- b
    perform pg_temp.e100_anon();
    perform public.app_error_report('tabvisitor000001', false, pg_temp.e100_one('b visitor'));
    perform public.app_error_report('tabguest00000001', true, pg_temp.e100_one('b guest'));
    perform pg_temp.e100_as(client_u, 'aal1');
    perform public.app_error_report('tabclient0000001', true, pg_temp.e100_one('b client'));
    perform public.app_error_report('tabclient0000001', false, pg_temp.e100_one('b client says server', '/welcome', 'server'));
    perform pg_temp.e100_as(coach_u);
    perform public.app_error_report('tabcoach00000001', false, pg_temp.e100_one('b coach'));
    perform pg_temp.e100_as(owner_u, 'aal1');
    perform public.app_error_report('tabowner00000001', false, pg_temp.e100_one('b owner'));
    perform pg_temp.e100_as(partner_u);
    perform public.app_error_report('tabpartner000001', false, pg_temp.e100_one('b partner'));
    perform pg_temp.e100_server();
    perform public.app_error_report('server-routes', false, pg_temp.e100_one('b server', '/api/coach-send', 'server'));
    perform pg_temp.e100_admin();
    f := f || pg_temp.e100_eq('b each role worked out by the database',
      (select string_agg(message || '=' || role || ':' || kind, ' ' order by id) from public.app_errors),
      'b visitor=visitor:error b guest=guest:error b client=client:error b client says server=client:error b coach=coach:error b owner=owner:error b partner=partner:error b server=server:server');

    -- c
    delete from public.app_errors;
    perform pg_temp.e100_anon();
    perform public.app_error_report('tabscrub00000001', false, jsonb_build_array(jsonb_build_object(
      'kind', 'error',
      'page', '/coach/clients/5eed0600-0000-4000-8000-000000000001?tab=notes#x',
      'message', 'Failed for sam.e100@example.invalid at https://x.example/l/abc?code=SECRET123 id 5eed0600-0000-4000-8000-000000000002 key sb_secret_abcdef123 jwt eyJhbGciOiJ.eyJzdWIiOiJ4.sig phone 07700900123' || repeat(' long', 200),
      'browser', 'Mozilla/5.0 (Macintosh; <script>)')));
    perform public.app_error_report('tabscrub00000001', false, jsonb_build_array(jsonb_build_object(
      'kind', 'request', 'page', '/l/AbC123token_456xyzLONG/sign', 'message', 'answered 500')));
    perform pg_temp.e100_admin();
    select string_agg(page || ' | ' || message || ' | ' || browser, E'\n' order by id) into got from public.app_errors;
    f := f || pg_temp.e100_eq('c nothing personal kept',
      (got ~ '(sam\.e100|example\.invalid|SECRET123|5eed0600|sb_secret_abc|eyJhbGci|07700900123|tab=notes|<script>)')::text, 'false');
    f := f || pg_temp.e100_eq('c the page''s ids read :id', (select string_agg(page, ' ' order by id) from public.app_errors), '/coach/clients/:id /l/:id/sign');
    f := f || pg_temp.e100_eq('c the words are capped, the browser plain', (select concat_ws(':', max(char_length(message)) <= 300, min(browser)) from public.app_errors), 't:Unknown');
    f := f || pg_temp.e100_eq('c the scrubbed words', (select left(message, 80) from public.app_errors order by id limit 1),
      left('Failed for [email] at https://x.example/l/abc id [id] key [key] jwt [token] phone [number] long long', 80));

    -- d
    delete from public.app_errors;
    perform pg_temp.e100_as(client_u);
    perform public.app_error_report('tabdedupe0000001', false, pg_temp.e100_one('d the same fault'));
    perform public.app_error_report('tabdedupe0000001', false, pg_temp.e100_one('d the same fault') || pg_temp.e100_one('d the same fault'));
    perform pg_temp.e100_admin();
    f := f || pg_temp.e100_eq('d one row, counted 3', (select concat_ws(':', count(*), sum(count)) from public.app_errors), '1:3');
    update public.app_errors set last_at = now() - interval '2 hours', first_at = now() - interval '2 hours';
    perform pg_temp.e100_as(client_u);
    perform public.app_error_report('tabdedupe0000001', false, pg_temp.e100_one('d the same fault'));
    perform pg_temp.e100_admin();
    f := f || pg_temp.e100_eq('d after an hour a new row', (select count(*)::text from public.app_errors), '2');

    -- e
    delete from public.app_errors;
    perform pg_temp.e100_anon();
    select jsonb_agg(jsonb_build_object('kind', 'error', 'page', '/', 'message', 'e ' || g)) into v_big from generate_series(1, 11) g;
    f := f || pg_temp.e100_eq('e more than 10 in a call refused', pg_temp.e100_try(format('select public.app_error_report(%L, false, %L::jsonb)', 'tablimit00000001', v_big::text)), '22023');
    f := f || pg_temp.e100_eq('e over 8,000 characters refused', pg_temp.e100_try(format('select public.app_error_report(%L, false, %L::jsonb)', 'tablimit00000001',
      jsonb_build_array(jsonb_build_object('kind', 'error', 'page', '/', 'message', repeat('x', 9000)))::text)), '22023');
    f := f || pg_temp.e100_eq('e a session that isn''t an id refused', pg_temp.e100_try('select public.app_error_report(''x'', false, ''[{"kind":"error","page":"/","message":"x"}]''::jsonb)'), '22023');
    got := '';
    for i in 1..4 loop
      got := got || public.app_error_report('tablimit00000001', false,
        (select jsonb_agg(jsonb_build_object('kind', 'error', 'page', '/', 'message', 'e ' || i || '.' || g)) from generate_series(1, 10) g)) || ' ';
    end loop;
    f := f || pg_temp.e100_eq('e 30 from a tab in 10 minutes, then nothing', btrim(got), '10 10 10 0');
    f := f || pg_temp.e100_eq('e another tab still goes', public.app_error_report('tabother00000001', false, pg_temp.e100_one('e other'))::text, '1');
    perform pg_temp.e100_admin();
    update public.app_error_limits set window_start = now() - interval '11 minutes' where session = 'tablimit00000001';
    perform pg_temp.e100_anon();
    f := f || pg_temp.e100_eq('e a new 10 minutes starts again', public.app_error_report('tablimit00000001', false, pg_temp.e100_one('e again'))::text, '1');

    -- f
    perform pg_temp.e100_admin();
    delete from public.app_errors;
    perform pg_temp.e100_as(client_u);
    perform public.app_error_report('tabsummary000001', false,
      pg_temp.e100_one('f one', '/welcome') || pg_temp.e100_one('f two', '/welcome') || pg_temp.e100_one('f three', '/daily-plan', 'crash'));
    perform public.app_error_report('tabsummary000001', false, pg_temp.e100_one('f one', '/welcome'));
    perform pg_temp.e100_admin();
    insert into public.app_errors (kind, page, role, message, browser, first_at, last_at, fingerprint)
      values ('error', '/old', 'client', 'f old', 'Unknown', now() - interval '8 days', now() - interval '8 days', md5('old'));
    perform pg_temp.e100_as(owner_u);
    s := public.app_errors_summary(7);
    f := f || pg_temp.e100_eq('f the owner''s summary', concat_ws(' ', s ->> 'total', s -> 'pages' -> 0 ->> 'page', s -> 'pages' -> 0 ->> 'count',
        s -> 'pages' -> 1 ->> 'page', jsonb_array_length(s -> 'newest'), s -> 'newest' -> 0 ->> 'role'), '4 /welcome 3 /daily-plan 3 client');
    f := f || pg_temp.e100_eq('f the newest 10 carry their counts', (select x ->> 'count' from jsonb_array_elements(s -> 'newest') x where x ->> 'message' = 'f one'), '2');
    f := f || pg_temp.e100_eq('f 30 days takes in the older one', (public.app_errors_summary(30) ->> 'total'), '5');
    perform pg_temp.e100_as(owner_u, 'aal1');
    f := f || pg_temp.e100_eq('f the owner without the code refused', pg_temp.e100_try('select public.app_errors_summary(7)'), '42501');
    perform pg_temp.e100_as(coach_u);
    f := f || pg_temp.e100_eq('f a coach refused', pg_temp.e100_try('select public.app_errors_summary(7)'), '42501');
    perform pg_temp.e100_as(partner_u);
    f := f || pg_temp.e100_eq('f a partner refused', pg_temp.e100_try('select public.app_errors_summary(7)'), '42501');
    perform pg_temp.e100_as(client_u);
    f := f || pg_temp.e100_eq('f a client refused', pg_temp.e100_try('select public.app_errors_summary(7)'), '42501');
    perform pg_temp.e100_anon();
    f := f || pg_temp.e100_eq('f signed out refused', pg_temp.e100_try('select public.app_errors_summary(7)'), '42501');

    -- g
    perform pg_temp.e100_admin();
    update public.app_errors set last_at = now() - interval '91 days', first_at = now() - interval '91 days' where message = 'f old';
    got := public.app_errors_purge()::text;
    f := f || pg_temp.e100_eq('g the clean-up deletes what''s over 90 days', concat_ws(':', got,
        (select count(*) from public.app_errors where message = 'f old'), (select count(*) from public.app_errors)), '1:0:3');

    raise exception 'undo' using errcode = 'P0100';
  exception when sqlstate 'P0100' then
    perform pg_temp.e100_admin();
  end;
  f := f || pg_temp.e100_eq('h 100 is recorded', (select count(*)::text from public.migration_log where number = 100), '1');
  if cardinality(f) > 0 then
    raise exception E'100 FAILED (%):\n%', cardinality(f), array_to_string(f, E'\n');
  end if;
  raise notice '100 CHECKS PASSED';
end
$t$;

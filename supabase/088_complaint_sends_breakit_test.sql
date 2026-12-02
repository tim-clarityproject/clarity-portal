-- =============================================================================
-- 088_complaint_sends_breakit_test.sql
-- Tries to get round supabase/migrations/088_complaint_sends.sql. RUN ORDER: after 088 and its test. Dry run only, on
-- a local stand-in or the test project. Everything it makes is undone at the end.
--
-- WHAT IT TRIES
--   1  nobody signed out and no signed-in person (a client or a coach) claims a send, reads the rows or clears them
--   2  a readable email address or anything that isn't a scrambled form is refused, never stored
--   3  past 100 sends in a day from everyone, the next is 'busy', whatever its address and place
-- It ends with 088 BREAK-IT CHECKS PASSED, or stops with FAILED.
-- =============================================================================
create or replace function pg_temp.b88_as(p uuid) returns void language plpgsql as $f$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  perform set_config('role', 'authenticated', true);
end $f$;
create or replace function pg_temp.b88_anon() returns void language plpgsql as $f$
begin
  perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
  perform set_config('role', 'anon', true);
end $f$;
create or replace function pg_temp.b88_server() returns void language plpgsql as $f$
begin
  perform set_config('request.jwt.claims', json_build_object('role', 'service_role')::text, true);
  perform set_config('role', 'service_role', true);
end $f$;
create or replace function pg_temp.b88_admin() returns void language plpgsql as $f$
begin
  perform set_config('role', 'none', true);
  perform set_config('request.jwt.claims', '', true);
end $f$;
create or replace function pg_temp.b88_try(p_sql text) returns text language plpgsql as $f$
declare v text;
begin
  execute p_sql into v;
  return coalesce(v, 'ok');
exception when others then
  return 'error ' || sqlstate;
end $f$;
create or replace function pg_temp.b88_eq(p_name text, p_got text, p_want text) returns text[] language sql as $f$
  select case when p_got is distinct from p_want then array[format('%s: expected %s, got %s', p_name, p_want, coalesce(p_got, 'nothing'))] else '{}'::text[] end;
$f$;
create or replace function pg_temp.b88_h(p text) returns text language sql as $f$ select encode(sha256(convert_to(p, 'UTF8')), 'hex') $f$;

do $t$
declare
  f text[] := '{}';
  someone uuid := gen_random_uuid();
  i int;
  claim text;
begin
  begin
    perform pg_temp.b88_admin();
    delete from public.complaint_sends;
    claim := format('select public.complaint_claim(%L, null)', pg_temp.b88_h('x.b088@example.invalid'));
    perform pg_temp.b88_anon();
    f := f || pg_temp.b88_eq('1 nobody signed out claims, reads or clears', concat_ws(':', pg_temp.b88_try(claim),
        pg_temp.b88_try('select count(*)::text from public.complaint_sends'), pg_temp.b88_try('delete from public.complaint_sends')), 'error 42501:error 42501:error 42501');
    perform pg_temp.b88_as(someone);
    f := f || pg_temp.b88_eq('1 nor anyone signed in', concat_ws(':', pg_temp.b88_try(claim),
        pg_temp.b88_try('select count(*)::text from public.complaint_sends'),
        pg_temp.b88_try(format('insert into public.complaint_sends (who) values (%L)', pg_temp.b88_h('y')))), 'error 42501:error 42501:error 42501');

    perform pg_temp.b88_server();
    f := f || pg_temp.b88_eq('2 a readable address is refused', concat_ws(':',
        pg_temp.b88_try('select public.complaint_claim(''sam@example.invalid'', null)'),
        pg_temp.b88_try(format('select public.complaint_claim(%L, %L)', pg_temp.b88_h('a'), '203.0.113.9')),
        pg_temp.b88_try('select public.complaint_claim(null, null)')), 'error 22023:error 22023:error 22023');
    perform pg_temp.b88_admin();
    f := f || pg_temp.b88_eq('2 and nothing was stored', (select count(*)::text from public.complaint_sends), '0');

    perform pg_temp.b88_server();
    for i in 1..100 loop
      perform public.complaint_claim(pg_temp.b88_h('many' || i), pg_temp.b88_h('place' || i));
    end loop;
    f := f || pg_temp.b88_eq('3 past 100 a day, busy', public.complaint_claim(pg_temp.b88_h('fresh.b088@example.invalid'), pg_temp.b88_h('fresh place')), 'busy');

    raise exception 'undo' using errcode = 'P0088';
  exception when sqlstate 'P0088' then
    perform pg_temp.b88_admin();
  end;
  if cardinality(f) > 0 then
    raise exception E'088 BREAK-IT FAILED (%):\n%', cardinality(f), array_to_string(f, E'\n');
  end if;
  raise notice '088 BREAK-IT CHECKS PASSED';
end
$t$;

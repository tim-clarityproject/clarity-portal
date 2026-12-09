-- =============================================================================
-- 088_complaint_sends_test.sql
-- Checks supabase/migrations/088_complaint_sends.sql. RUN ORDER: after 088 (twice is fine), then
-- 088_complaint_sends_breakit_test.sql. Dry run only, on a local stand-in or the test project. Everything it makes is
-- undone at the end.
--
-- WHAT IT CHECKS
--   a  the table holds only scrambled forms and a time; the function is SECURITY DEFINER with an empty search_path
--   b  the server sends three from one email address in a day, then 'wait'; another address still goes
--   c  ten from one place in a day, then 'wait'
--   d  rows over a day old are cleared and no longer count
--   f  the nightly job clears a day-old row with no complaint following, and runs six clean-ups
--   e  088 is recorded
-- It ends with 088 CHECKS PASSED, or stops with FAILED.
-- =============================================================================
create or replace function pg_temp.c88_server() returns void language plpgsql as $f$
begin
  perform set_config('request.jwt.claims', json_build_object('role', 'service_role')::text, true);
  perform set_config('role', 'service_role', true);
end $f$;
create or replace function pg_temp.c88_admin() returns void language plpgsql as $f$
begin
  perform set_config('role', 'none', true);
  perform set_config('request.jwt.claims', '', true);
end $f$;
create or replace function pg_temp.c88_eq(p_name text, p_got text, p_want text) returns text[] language sql as $f$
  select case when p_got is distinct from p_want then array[format('%s: expected %s, got %s', p_name, p_want, coalesce(p_got, 'nothing'))] else '{}'::text[] end;
$f$;
create or replace function pg_temp.c88_h(p text) returns text language sql as $f$ select encode(sha256(convert_to(p, 'UTF8')), 'hex') $f$;

do $t$
declare
  f text[] := '{}';
  got text := '';
  i int;
begin
  f := f || pg_temp.c88_eq('a only scrambled forms and a time',
    (select string_agg(column_name, ',' order by ordinal_position) from information_schema.columns where table_schema = 'public' and table_name = 'complaint_sends'), 'id,who,place,sent_at');
  f := f || pg_temp.c88_eq('a SECURITY DEFINER with an empty search_path',
    (select concat_ws(':', prosecdef, array_to_string(proconfig, ',')) from pg_proc where proname = 'complaint_claim' and pronamespace = 'public'::regnamespace), 't:search_path=""');

  begin
    perform pg_temp.c88_admin();
    delete from public.complaint_sends;
    perform pg_temp.c88_server();
    for i in 1..4 loop
      got := got || public.complaint_claim(pg_temp.c88_h('sam.c088@example.invalid'), pg_temp.c88_h('place one ' || i)) || ' ';
    end loop;
    f := f || pg_temp.c88_eq('b three from one email address, then wait', btrim(got), 'ok ok ok wait');
    f := f || pg_temp.c88_eq('b another address still goes', public.complaint_claim(pg_temp.c88_h('zoe.c088@example.invalid'), null), 'ok');
    got := '';
    for i in 1..11 loop
      got := got || public.complaint_claim(pg_temp.c88_h('person' || i || '.c088@example.invalid'), pg_temp.c88_h('place two')) || ' ';
    end loop;
    f := f || pg_temp.c88_eq('c ten from one place, then wait', btrim(got), btrim(repeat('ok ', 10)) || ' wait');
    perform pg_temp.c88_admin();
    update public.complaint_sends set sent_at = now() - interval '25 hours' where who = pg_temp.c88_h('sam.c088@example.invalid');
    perform pg_temp.c88_server();
    f := f || pg_temp.c88_eq('d a day later it goes again', public.complaint_claim(pg_temp.c88_h('sam.c088@example.invalid'), null), 'ok');
    perform pg_temp.c88_admin();
    insert into public.complaint_sends (who, sent_at) values (pg_temp.c88_h('old.c088'), now() - interval '2 days');
    got := (select count(*)::text from jsonb_object_keys(public.run_cleanups()));
    f := f || pg_temp.c88_eq('f the nightly job clears it, with six clean-ups', concat_ws(':', got,
        (select count(*) from public.complaint_sends where who = pg_temp.c88_h('old.c088'))),
      -- 182 adds a seventh (the organisation invoices), so a database with 182 has seven.
      case when exists (select 1 from public.migration_log where number = 182) then '7:0' else '6:0' end);
    f := f || pg_temp.c88_eq('d and the old rows are gone', (select count(*)::text from public.complaint_sends where sent_at < now() - interval '1 day'), '0');

    raise exception 'undo' using errcode = 'P0088';
  exception when sqlstate 'P0088' then
    perform pg_temp.c88_admin();
  end;
  f := f || pg_temp.c88_eq('e 088 is recorded', (select count(*)::text from public.migration_log where number = 88), '1');
  if cardinality(f) > 0 then
    raise exception E'088 FAILED (%):\n%', cardinality(f), array_to_string(f, E'\n');
  end if;
  raise notice '088 CHECKS PASSED';
end
$t$;

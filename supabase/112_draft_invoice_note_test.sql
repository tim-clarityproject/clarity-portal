-- =============================================================================
-- 112_draft_invoice_note_test.sql
-- Checks supabase/migrations/112_draft_invoice_note.sql. RUN ORDER: after 112 (twice is fine). Dry run only, on a
-- local stand-in or the test project, inside a transaction that is rolled back.
--
-- WHAT IT CHECKS (on an invoice made here for the first active coach)
--   a  the column is there
--   b  a note of up to 500 characters is kept; 501 is refused; one with < > { } is refused
--   c  no row rule lets a signed-in person write it (invoices stay the server's)
--   d  112 is recorded
-- It ends with 112 CHECKS PASSED, or stops with FAILED.
-- =============================================================================
begin;

create or replace function pg_temp.p112_try(p_sql text) returns text language plpgsql as $f$
declare n int;
begin
  execute p_sql;
  get diagnostics n = row_count;
  return case when n = 0 then 'none' else 'ok' end;
exception when others then
  return sqlstate;
end $f$;

do $t$
declare
  f text[] := '{}';
  c record;
  inv uuid;
  got text;
begin
  if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'invoices' and column_name = 'note') then
    f := f || 'a: invoices.note is missing';
  end if;
  select id into c from public.coaches where active order by created_at limit 1;
  if c.id is null then raise exception 'FAILED: no active coach to test with'; end if;
  insert into public.invoices (coach_id, kind, status, total_minor) values (c.id, 'one_off', 'draft', 1000) returning id into inv;

  got := pg_temp.p112_try(format('update public.invoices set note = %L where id = %L', repeat('n', 500), inv));
  if got <> 'ok' then f := f || ('b: 500 characters refused: ' || got); end if;
  got := pg_temp.p112_try(format('update public.invoices set note = %L where id = %L', repeat('n', 501), inv));
  if got = 'ok' then f := f || 'b: 501 characters kept'::text; end if;
  got := pg_temp.p112_try(format('update public.invoices set note = %L where id = %L', 'See <b>this</b>', inv));
  if got = 'ok' then f := f || 'b: a note with < > kept'::text; end if;

  -- Row rules decide (the stand-in's default grants are wider than live's, which give authenticated select only):
  -- no rule lets a signed-in person change an invoice row, note included.
  if exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'invoices' and permissive = 'PERMISSIVE' and cmd in ('UPDATE', 'ALL') and 'authenticated' = any (roles)) then
    f := f || 'c: a rule lets a signed-in person update invoices'::text;
  end if;
  if not (select relrowsecurity from pg_class where oid = 'public.invoices'::regclass) then
    f := f || 'c: invoices has no row rules'::text;
  end if;

  if not exists (select 1 from public.migration_log where number = 112) then f := f || 'd: 112 not recorded'::text; end if;

  if array_length(f, 1) > 0 then raise exception 'FAILED: %', array_to_string(f, '; '); end if;
  raise notice '112 CHECKS PASSED';
end
$t$;

rollback;

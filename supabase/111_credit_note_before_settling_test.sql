-- =============================================================================
-- 111_credit_note_before_settling_test.sql
-- Checks supabase/migrations/111_credit_note_before_settling.sql. RUN ORDER: after 111 (twice is fine). Dry run only,
-- on a local stand-in or the test project, inside a transaction that is rolled back.
--
-- WHAT IT CHECKS (on an invoice made here for the first active coach and a client of theirs)
--   a  the column and the new kind are there
--   b  a sent invoice nobody has settled is lowered; lowered_minor follows (900 lowered by 300 owes 600)
--   c  never more than is still owed (another 700 refused); a refund is never taken from what was lowered: with nothing
--      settled a refund is refused
--   d  part settled (paid 450 of 900, 300 lowered): lowering 150 more is allowed (nothing left), 1 more refused; a refund
--      of the 450 settled is still allowed, never counting what was lowered
--   e  a voided or settled invoice can't be lowered
--   f  deleting a lowered credit note puts lowered_minor back
--   g  my_invoices() gives the client lowered_minor
--   h  111 is recorded
-- It ends with 111 CHECKS PASSED, or stops with FAILED.
-- =============================================================================
begin;

create or replace function pg_temp.p111_try(p_sql text) returns text language plpgsql as $f$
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
  p record;
  inv uuid;
  inv2 uuid;
  got text;
  lowered bigint;
  mine jsonb;
  cn uuid;
begin
  -- a
  if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'invoices' and column_name = 'lowered_minor') then
    f := f || 'a invoices.lowered_minor is there'::text;
  end if;
  select x.id, x.user_id into c from public.coaches x where x.active order by x.created_at limit 1;
  select cp.id, cp.user_id into p from public.client_profiles cp where cp.user_id is not null order by cp.created_at limit 1;
  if c.id is null or p.id is null then
    raise notice '111: no coach and client here, so b to g were skipped';
  else
    insert into public.invoices (coach_id, profile_id, kind, status, currency, total_minor, paid_minor, settles_to, payer_name, stripe_number, issued_on, due_on, sent_at)
      values (c.id, p.id, 'one_off', 'sent', 'AED', 90000, 0, 'client', 'Noor Haddad', 'CLARITY-911101', current_date, current_date + 14, now()) returning id into inv;
    -- b
    got := pg_temp.p111_try(format('insert into public.credit_notes (invoice_id, coach_id, kind, amount_minor, currency) values (%L, %L, ''lowered'', 30000, ''AED'')', inv, c.id));
    if got <> 'ok' then f := f || format('b a sent invoice is lowered, got %s', got); end if;
    select lowered_minor into lowered from public.invoices where id = inv;
    if lowered is distinct from 30000 then f := f || format('b lowered_minor is 30000, got %s', lowered); end if;
    -- c
    got := pg_temp.p111_try(format('insert into public.credit_notes (invoice_id, coach_id, kind, amount_minor, currency) values (%L, %L, ''lowered'', 70000, ''AED'')', inv, c.id));
    if got <> '23514' then f := f || format('c more than is owed is refused (23514), got %s', got); end if;
    got := pg_temp.p111_try(format('insert into public.credit_notes (invoice_id, coach_id, kind, amount_minor, currency) values (%L, %L, ''refund'', 100, ''AED'')', inv, c.id));
    if got <> '23514' then f := f || format('c a refund with nothing settled is refused (23514), got %s', got); end if;
    -- d
    update public.invoices set paid_minor = 45000 where id = inv;
    got := pg_temp.p111_try(format('insert into public.credit_notes (invoice_id, coach_id, kind, amount_minor, currency) values (%L, %L, ''lowered'', 15001, ''AED'')', inv, c.id));
    if got <> '23514' then f := f || format('d 1 more than the 150 left is refused (23514), got %s', got); end if;
    got := pg_temp.p111_try(format('insert into public.credit_notes (invoice_id, coach_id, kind, amount_minor, currency) values (%L, %L, ''lowered'', 15000, ''AED'')', inv, c.id));
    if got <> 'ok' then f := f || format('d the 150 left can be lowered, got %s', got); end if;
    got := pg_temp.p111_try(format('insert into public.credit_notes (invoice_id, coach_id, kind, amount_minor, currency) values (%L, %L, ''refund'', 45000, ''AED'')', inv, c.id));
    if got <> 'ok' then f := f || format('d the 450 settled can still be refunded, got %s', got); end if;
    got := pg_temp.p111_try(format('insert into public.credit_notes (invoice_id, coach_id, kind, amount_minor, currency) values (%L, %L, ''refund'', 1, ''AED'')', inv, c.id));
    if got <> '23514' then f := f || format('d a refund past what was settled is refused (23514), got %s', got); end if;
    select lowered_minor into lowered from public.invoices where id = inv;
    if lowered is distinct from 45000 then f := f || format('d lowered_minor is 45000 (refunds not counted), got %s', lowered); end if;
    -- e
    insert into public.invoices (coach_id, profile_id, kind, status, currency, total_minor, paid_minor, settles_to, payer_name, stripe_number, issued_on, due_on, sent_at, voided_at)
      values (c.id, p.id, 'one_off', 'void', 'AED', 30000, 0, 'client', 'Noor Haddad', 'CLARITY-911102', current_date, current_date + 14, now(), now()) returning id into inv2;
    got := pg_temp.p111_try(format('insert into public.credit_notes (invoice_id, coach_id, kind, amount_minor, currency) values (%L, %L, ''lowered'', 100, ''AED'')', inv2, c.id));
    if got <> '23514' then f := f || format('e a voided invoice is never lowered (23514), got %s', got); end if;
    update public.invoices set status = 'paid', voided_at = null, paid_minor = 30000, paid_at = now() where id = inv2;
    got := pg_temp.p111_try(format('insert into public.credit_notes (invoice_id, coach_id, kind, amount_minor, currency) values (%L, %L, ''lowered'', 100, ''AED'')', inv2, c.id));
    if got <> '23514' then f := f || format('e a settled invoice is never lowered (23514), got %s', got); end if;
    -- f
    select id into cn from public.credit_notes where invoice_id = inv and kind = 'lowered' and amount_minor = 15000;
    delete from public.credit_notes where id = cn;
    select lowered_minor into lowered from public.invoices where id = inv;
    if lowered is distinct from 30000 then f := f || format('f deleting one puts it back to 30000, got %s', lowered); end if;
    -- g  as the client
    perform set_config('request.jwt.claims', json_build_object('sub', p.user_id, 'role', 'authenticated')::text, true);
    perform set_config('role', 'authenticated', true);
    mine := public.my_invoices();
    perform set_config('role', 'none', true);
    perform set_config('request.jwt.claims', '', true);
    if not exists (select 1 from jsonb_array_elements(mine) x where x->>'id' = inv::text and (x->>'lowered_minor')::bigint = 30000) then
      f := f || 'g my_invoices gives lowered_minor'::text;
    end if;
  end if;
  -- h
  if not exists (select 1 from public.migration_log where number = 111) then f := f || 'h 111 is recorded'::text; end if;
  if cardinality(f) > 0 then raise exception '111 FAILED: %', array_to_string(f, '; '); end if;
  raise notice '111 CHECKS PASSED';
end
$t$;

rollback;

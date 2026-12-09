-- =============================================================================
-- 128_refund_and_credit_note_ids_test.sql
-- Checks supabase/migrations/128_refund_and_credit_note_ids.sql. RUN ORDER: after 128 (twice is fine). Dry run only, on
-- a local stand-in (seed parts 5 and 6: Alex Morgan's practice), never on anything hosted.
--
-- WHAT IT CHECKS (invented people only)
--   a  credit_notes.stripe_refund_id and stripe_credit_note_id are there, each kept apart
--   b  invoices.owed_back_minor is there, 0 to start with, never below 0
--   c  111's check counts what's owed again: on an open invoice part settled (AED 600 of AED 1,000) and refunded
--      (owed back AED 600), a credit note may lower it by up to AED 1,000, never more; a refund is still never more than
--      was settled
--   d  128 is recorded
-- It ends with 128 CHECKS PASSED, or stops with FAILED.
-- =============================================================================
do $t$
declare
  f text[] := '{}';
  v_inv record;
  v_id uuid := gen_random_uuid();
begin
  select i.coach_id, i.profile_id into v_inv from public.invoices i where i.profile_id is not null order by i.created_at limit 1;
  if v_inv.coach_id is null then
    -- No invoice to copy (a project without seed part 6): any client and their coach will do (cycle 26).
    select p.coach_id, p.id as profile_id into v_inv from public.client_profiles p order by p.created_at limit 1;
  end if;
  if v_inv.coach_id is null then raise exception '128 FAILED: no client to make an invoice for'; end if;

  -- a
  if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'credit_notes' and column_name = 'stripe_refund_id') then f := f || 'a stripe_refund_id'; end if;
  if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'credit_notes' and column_name = 'stripe_credit_note_id') then f := f || 'a stripe_credit_note_id'; end if;

  -- b
  insert into public.invoices (id, coach_id, profile_id, kind, status, currency, total_minor, paid_minor, stripe_number, lines)
  values (v_id, v_inv.coach_id, v_inv.profile_id, 'one_off', 'sent', 'GBP', 100000, 60000, 'CLARITY-12801', '[]'::jsonb);
  if (select owed_back_minor from public.invoices where id = v_id) <> 0 then f := f || 'b owed_back_minor starts at 0'; end if;
  begin
    update public.invoices set owed_back_minor = -1 where id = v_id;
    f := f || 'b below 0 was kept';
  exception when check_violation then null;
  end;

  -- c: a refund of the AED 600 settled, kept with both ids
  insert into public.credit_notes (invoice_id, coach_id, kind, amount_minor, currency, stripe_id, stripe_refund_id)
  values (v_id, v_inv.coach_id, 'refund', 60000, 'GBP', 're_test_128', 're_test_128');
  update public.invoices set owed_back_minor = 60000 where id = v_id;
  begin
    insert into public.credit_notes (invoice_id, coach_id, kind, amount_minor, currency) values (v_id, v_inv.coach_id, 'refund', 1, 'GBP');
    f := f || 'c a refund past what was settled was kept';
  exception when check_violation then null;
  end;
  begin
    insert into public.credit_notes (invoice_id, coach_id, kind, amount_minor, currency) values (v_id, v_inv.coach_id, 'lowered', 100001, 'GBP');
    f := f || 'c a lowering past what is owed was kept';
  exception when check_violation then null;
  end;
  begin
    insert into public.credit_notes (invoice_id, coach_id, kind, amount_minor, currency, stripe_credit_note_id) values (v_id, v_inv.coach_id, 'lowered', 60000, 'GBP', 'cn_test_128');
  exception when check_violation then f := f || 'c lowering by what is owed again (AED 600 of AED 1,000) was refused';
  end;
  if not exists (select 1 from public.credit_notes where invoice_id = v_id and stripe_refund_id = 're_test_128' and stripe_credit_note_id is null) then f := f || 'c the refund keeps its own id alone'; end if;
  if not exists (select 1 from public.credit_notes where invoice_id = v_id and kind = 'lowered' and stripe_credit_note_id = 'cn_test_128' and stripe_refund_id is null) then f := f || 'c the credit note keeps its own id alone'; end if;
  delete from public.credit_notes where invoice_id = v_id;
  delete from public.invoices where id = v_id;

  -- d
  if not exists (select 1 from public.migration_log where number = 128) then f := f || 'd 128 is recorded'; end if;

  if cardinality(f) > 0 then raise exception '128 FAILED: %', array_to_string(f, '; '); end if;
  raise notice '128 CHECKS PASSED';
end;
$t$;

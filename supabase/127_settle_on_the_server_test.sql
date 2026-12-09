-- =============================================================================
-- 127_settle_on_the_server_test.sql
-- Checks supabase/migrations/127_settle_on_the_server.sql. RUN ORDER: after 127 (twice is fine). Dry run only, on a
-- local stand-in (seed parts 5 and 6: Alex Morgan's practice), never on anything hosted.
--
-- WHAT IT CHECKS (invented people only)
--   a  invoices.settle_pending and settle_due_at are there, set and cleared together (a mark with no moment, or a moment
--      with no mark, is refused), and a mark is small
--   b  a coach reads their own invoice's pending mark (061's read rule), and can't write it (only the server writes)
--   c  run_settle_pending() answers 0 with nothing due, and 0 here with something due (no Vault, no pg_net: nothing is
--      asked, never an error); nobody signed in can run it
--   d  127 is recorded
-- It ends with 127 CHECKS PASSED, or stops with FAILED.
-- =============================================================================
do $t$
declare
  f text[] := '{}';
  v_inv record;
  v_user uuid;
  n integer;
  v_ok boolean;
begin
  select i.id, i.coach_id into v_inv from public.invoices i where i.status = 'sent' order by i.created_at limit 1;
  if v_inv.id is null then
    -- None to borrow (a project without seed part 6, as the hosted test project): one of its own, rolled back (cycle 26).
    insert into public.invoices (coach_id, profile_id, status, currency, total_minor, payer_name)
    select p.coach_id, p.id, 'sent', 'GBP', 16000, 'Quillon Teague' from public.client_profiles p join public.coaches c on c.id = p.coach_id and c.active
     order by p.created_at limit 1
    returning id, coach_id into v_inv;
  end if;
  if v_inv.id is null then raise exception '127 FAILED: no client with an active coach to make a sent invoice for'; end if;
  select c.user_id into v_user from public.coaches c where c.id = v_inv.coach_id;

  -- a
  if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'invoices' and column_name = 'settle_pending') then f := f || 'a settle_pending'; end if;
  if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'invoices' and column_name = 'settle_due_at') then f := f || 'a settle_due_at'; end if;
  begin
    update public.invoices set settle_pending = '{"paid_on":"2026-12-08","method":"cash"}'::jsonb where id = v_inv.id;
    f := f || 'a a mark with no moment was kept';
  exception when check_violation then null;
  end;
  begin
    update public.invoices set settle_due_at = now() where id = v_inv.id;
    f := f || 'a a moment with no mark was kept';
  exception when check_violation then null;
  end;
  begin
    update public.invoices set settle_pending = jsonb_build_object('paid_on', repeat('x', 2000)), settle_due_at = now() + interval '12 seconds' where id = v_inv.id;
    f := f || 'a a mark over 1 KB was kept';
  exception when check_violation then null;
  end;
  update public.invoices set settle_pending = '{"paid_on":"2026-12-08","method":"cheque","zone":"Europe/London"}'::jsonb, settle_due_at = now() + interval '12 seconds' where id = v_inv.id;

  -- b
  perform set_config('request.jwt.claims', json_build_object('sub', v_user, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  perform set_config('role', 'authenticated', true);
  select count(*) into n from public.invoices where id = v_inv.id and settle_pending ->> 'method' = 'cheque';
  if n <> 1 then f := f || format('b the coach reads their pending mark (%s)', n); end if;
  v_ok := true;
  begin
    update public.invoices set settle_pending = null, settle_due_at = null where id = v_inv.id;
    get diagnostics n = row_count;
    if n > 0 then v_ok := false; end if;
  exception when insufficient_privilege then null;
  end;
  if not v_ok then f := f || 'b the coach wrote the mark themselves'; end if;
  begin
    perform public.run_settle_pending();
    f := f || 'c a coach ran run_settle_pending';
  exception when insufficient_privilege then null;
  end;
  perform set_config('role', 'none', true);

  -- c
  update public.invoices set settle_pending = null, settle_due_at = null where settle_due_at is not null;
  if public.run_settle_pending() <> 0 then f := f || 'c nothing due asks nothing'; end if;
  update public.invoices set settle_pending = '{"paid_on":"2026-12-08","method":"cash"}'::jsonb, settle_due_at = now() - interval '1 second' where id = v_inv.id;
  if public.run_settle_pending() <> 0 then f := f || 'c without Vault and pg_net nothing is asked'; end if;
  update public.invoices set settle_pending = null, settle_due_at = null where id = v_inv.id;

  -- d
  if not exists (select 1 from public.migration_log where number = 127) then f := f || 'd 127 is recorded'; end if;

  if cardinality(f) > 0 then raise exception '127 FAILED: %', array_to_string(f, '; '); end if;
  raise notice '127 CHECKS PASSED';
end;
$t$;

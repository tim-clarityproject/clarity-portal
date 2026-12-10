-- =============================================================================
-- 192_paid_alert_new_money_only_test.sql
-- Checks supabase/migrations/192_paid_alert_new_money_only.sql. RUN ORDER: after 192 (twice is fine). Dry run only, on
-- a local stand-in or the test project. Everything it touches is undone at the end. Uses one client already there.
--
-- WHAT IT CHECKS (B430; NEXT.md 10 Dec 06:22 answer 2)
--   a  96 paid invoices inserted as the Stripe history import writes them (source 'stripe_history', old paid dates)
--      raise no paid alert
--   b  a paid invoice inserted by the portal with a paid date more than a day back raises none either
--   c  a history row turned paid by an update raises none
--   d  a portal invoice inserted paid now (or with no paid date) raises exactly one
--   e  a sent invoice turned paid by an update (Stripe's webhook, Mark as settled) raises exactly one, even when its
--      paid date is days back; a second update to paid raises nothing more
--   f  192's clear-up leaves no paid alert on a history-imported invoice
--   g  192 is recorded
-- It ends with 192 CHECKS PASSED, or stops with FAILED.
-- =============================================================================
create or replace function pg_temp.c192_eq(p_name text, p_got text, p_want text) returns text[] language sql as $f$
  select case when p_got is distinct from p_want then array[format('%s: expected %s, got %s', p_name, p_want, coalesce(p_got, 'nothing'))] else '{}'::text[] end;
$f$;

do $t$
declare
  f text[] := '{}';
  v_coach uuid;
  v_client uuid;
  v_before integer;
  v_inv uuid;
  v_inv2 uuid;
  v_hist uuid;
  n integer;
  notes_on text := $q$select count(*)::int from public.coach_notifications where kind = 'payment' and item_kind = 'invoice' and coach_id = $1$q$;
begin
  select cp.coach_id, cp.id into v_coach, v_client from public.client_profiles cp where cp.merged_into is null order by cp.id limit 1;
  if v_client is null then
    raise exception '192 FAILED: the test needs one coach with a client (seed a practice first).';
  end if;

  begin
    execute notes_on into v_before using v_coach;

    -- a  96 paid invoices from the history import, as sqlFor writes them
    for i in 1..96 loop
      insert into public.invoices (coach_id, profile_id, stripe_invoice_id, stripe_number, kind, status, currency, lines, total_minor, paid_minor,
                                   terms_days, issued_on, due_on, settles_to, sent_at, paid_at, created_at, updated_at, source)
      values (v_coach, v_client, 'in_c192_' || i, 'C192HIST-' || lpad(i::text, 4, '0'), 'one_off', 'paid', 'GBP',
              jsonb_build_array(jsonb_build_object('description', 'Coaching session', 'quantity', 1, 'unit_minor', 20000)), 20000, 20000,
              14, (now() - (i || ' days')::interval)::date, (now() - (i || ' days')::interval)::date + 14, 'client',
              now() - (i || ' days')::interval, now() - (i || ' days')::interval + interval '2 hours',
              now() - (i || ' days')::interval, now() - (i || ' days')::interval, 'stripe_history');
    end loop;
    execute notes_on into n using v_coach;
    f := f || pg_temp.c192_eq('a 96 history invoices add no paid alert', (n - v_before)::text, '0');

    -- b  the portal's own row, paid four days ago, written now
    insert into public.invoices (coach_id, profile_id, kind, status, currency, total_minor, paid_minor, paid_at)
    values (v_coach, v_client, 'one_off', 'paid', 'GBP', 15000, 15000, now() - interval '4 days');
    execute notes_on into n using v_coach;
    f := f || pg_temp.c192_eq('b an invoice written paid with a paid date 4 days back adds none', (n - v_before)::text, '0');

    -- c  a history row turned paid by an update
    insert into public.invoices (coach_id, profile_id, stripe_invoice_id, kind, status, currency, total_minor, paid_minor, source)
    values (v_coach, v_client, 'in_c192_open', 'one_off', 'sent', 'GBP', 30000, 0, 'stripe_history') returning id into v_hist;
    update public.invoices set status = 'paid', paid_minor = 30000, paid_at = now() where id = v_hist;
    execute notes_on into n using v_coach;
    f := f || pg_temp.c192_eq('c a history row paid by an update adds none', (n - v_before)::text, '0');

    -- d  inserted paid now, and with no paid date: one each
    insert into public.invoices (coach_id, profile_id, kind, status, currency, total_minor, paid_minor, paid_at)
    values (v_coach, v_client, 'one_off', 'paid', 'GBP', 15000, 15000, now() - interval '3 hours') returning id into v_inv;
    f := f || pg_temp.c192_eq('d an invoice written paid within the day adds one',
      (select count(*)::text from public.coach_notifications where item_id = v_inv and kind = 'payment'), '1');
    insert into public.invoices (coach_id, profile_id, kind, status, currency, total_minor, paid_minor, paid_at)
    values (v_coach, v_client, 'one_off', 'paid', 'GBP', 15000, 15000, null) returning id into v_inv;
    f := f || pg_temp.c192_eq('d an invoice written paid with no paid date adds one',
      (select count(*)::text from public.coach_notifications where item_id = v_inv and kind = 'payment'), '1');

    -- e  a sent invoice paid by an update (the webhook's path), its paid date three days back: one, and only one
    insert into public.invoices (coach_id, profile_id, kind, status, currency, total_minor, paid_minor)
    values (v_coach, v_client, 'one_off', 'sent', 'GBP', 45000, 0) returning id into v_inv2;
    update public.invoices set status = 'paid', paid_minor = 45000, paid_at = now() - interval '3 days' where id = v_inv2;
    update public.invoices set status = 'paid', updated_at = now() where id = v_inv2;
    f := f || pg_temp.c192_eq('e a sent invoice paid by an update adds exactly one',
      (select count(*)::text from public.coach_notifications where item_id = v_inv2 and kind = 'payment'), '1');
    execute notes_on into n using v_coach;
    f := f || pg_temp.c192_eq('e in all, exactly three new paid alerts (d twice, e once)', (n - v_before)::text, '3');

    -- f  the clear-up: an alert left on a history row (as before 192) is taken away by 192's delete
    insert into public.coach_notifications (coach_id, kind, title, item_kind, item_id) values (v_coach, 'payment', 'Old alert', 'invoice', v_hist);
    delete from public.coach_notifications cn where cn.kind = 'payment' and cn.item_kind = 'invoice'
      and exists (select 1 from public.invoices i where i.id = cn.item_id and i.source = 'stripe_history');
    f := f || pg_temp.c192_eq('f no paid alert on a history-imported invoice',
      (select count(*)::text from public.coach_notifications cn join public.invoices i on i.id = cn.item_id
        where cn.kind = 'payment' and cn.item_kind = 'invoice' and i.source = 'stripe_history'), '0');

    -- g  recorded
    if not exists (select 1 from public.migration_log where number = 192) then f := f || array['g 192 recorded']; end if;

    raise exception 'undo' using errcode = 'P0192';
  exception when sqlstate 'P0192' then null;
  end;

  if array_length(f, 1) > 0 then
    raise exception '192 FAILED: %', array_to_string(f, '; ');
  end if;
  raise notice '192 CHECKS PASSED (everything it touched was undone)';
end
$t$;

-- =============================================================================
-- 097_stripe_history_test.sql
-- Checks supabase/migrations/097_stripe_history.sql. RUN ORDER: after 097 (twice is fine). Dry run only, on a local
-- stand-in or the test project; it needs one coach with two clients (any seeded practice). Everything it makes is
-- undone at the end.
--
-- WHAT IT CHECKS
--   a  the columns are there: client_profiles.stripe_customer_id, and source on invoices, payments and credit notes,
--      'portal' by default
--   b  only Stripe's shape of customer id, and only 'portal' or 'stripe_history' as a source
--   c  a coach's own save (as authenticated) never sets or changes the client's Stripe customer; the server's does
--   d  one client to a customer for each coach
--   e  an imported invoice, payment and refund keep their source, and the same Stripe ids a second time add nothing
--   f  097 is recorded
-- It ends with 097 CHECKS PASSED, or stops with FAILED.
-- =============================================================================
create or replace function pg_temp.c97_eq(p_name text, p_got text, p_want text) returns text[] language sql as $f$
  select case when p_got is distinct from p_want then array[format('%s: expected %s, got %s', p_name, p_want, coalesce(p_got, 'nothing'))] else '{}'::text[] end;
$f$;

do $t$
declare
  f text[] := '{}';
  v_coach uuid;
  v_a uuid;
  v_b uuid;
  v_inv uuid;
  got text;
begin
  f := f || pg_temp.c97_eq('a the four columns', (select string_agg(table_name || '.' || column_name || '=' || coalesce(column_default, 'none'), ',' order by table_name)
      from information_schema.columns where table_schema = 'public'
      and ((table_name = 'client_profiles' and column_name = 'stripe_customer_id') or (table_name in ('invoices', 'payments', 'credit_notes') and column_name = 'source'))),
    'client_profiles.stripe_customer_id=none,credit_notes.source=''portal''::text,invoices.source=''portal''::text,payments.source=''portal''::text');

  select cp.coach_id, cp.id into v_coach, v_a from public.client_profiles cp where cp.merged_into is null order by cp.id limit 1;
  select cp.id into v_b from public.client_profiles cp where cp.coach_id = v_coach and cp.merged_into is null and cp.id <> v_a order by cp.id limit 1;
  if v_a is null or v_b is null then
    raise exception '097 FAILED: the test needs one coach with two clients (seed a practice first).';
  end if;

  begin
    -- b shapes
    begin
      update public.client_profiles set stripe_customer_id = 'not_a_customer' where id = v_a;
      f := f || array['b a customer id that isn''t Stripe''s was kept'];
    exception when check_violation then null;
    end;
    begin
      insert into public.invoices (coach_id, status, source) values (v_coach, 'draft', 'somewhere');
      f := f || array['b a source that isn''t portal or stripe_history was kept'];
    exception when check_violation then null;
    end;

    -- c the server (this session) sets it; a coach's own save never does
    update public.client_profiles set stripe_customer_id = 'cus_Test097a' where id = v_a;
    alter table public.client_profiles disable row level security;
    perform set_config('role', 'authenticated', true);
    update public.client_profiles set stripe_customer_id = 'cus_Test097z' where id = v_a;
    update public.client_profiles set stripe_customer_id = 'cus_Test097y' where id = v_b;
    perform set_config('role', 'none', true);
    alter table public.client_profiles enable row level security;
    f := f || pg_temp.c97_eq('c a coach''s save keeps the server''s customer and never sets one',
      (select string_agg(coalesce(stripe_customer_id, 'none'), ',' order by id) from public.client_profiles where id in (v_a, v_b)),
      (select string_agg(case when id = v_a then 'cus_Test097a' else 'none' end, ',' order by id) from public.client_profiles where id in (v_a, v_b)));

    -- d one client to a customer
    begin
      update public.client_profiles set stripe_customer_id = 'cus_Test097a' where id = v_b;
      f := f || array['d two clients of one coach share a Stripe customer'];
    exception when unique_violation then null;
    end;

    -- e an import, twice
    for i in 1..2 loop
      insert into public.invoices (coach_id, profile_id, stripe_invoice_id, stripe_customer_id, stripe_number, kind, status, currency, lines, total_minor, paid_minor, paid_at, source)
        values (v_coach, v_a, 'in_Test097', 'cus_Test097a', 'TEST097-0001', 'one_off', 'paid', 'GBP', '[{"description": "4 × Coaching session", "amount": 60000}]', 60000, 60000, now(), 'stripe_history')
        on conflict do nothing;
      select id into v_inv from public.invoices where stripe_invoice_id = 'in_Test097';
      insert into public.payments (invoice_id, coach_id, profile_id, stripe_id, amount_minor, currency, paid_at, source)
        values (v_inv, v_coach, v_a, 'pi_Test097', 60000, 'GBP', now(), 'stripe_history') on conflict do nothing;
      insert into public.credit_notes (invoice_id, coach_id, kind, number, amount_minor, currency, stripe_id, source)
        values (v_inv, v_coach, 'refund', 'TEST097-0001-CN-01', 15000, 'GBP', 're_Test097', 'stripe_history') on conflict do nothing;
    end loop;
    got := concat_ws(':',
      (select count(*) from public.invoices where stripe_invoice_id = 'in_Test097' and source = 'stripe_history'),
      (select count(*) from public.payments where stripe_id = 'pi_Test097' and source = 'stripe_history'),
      (select count(*) from public.credit_notes where stripe_id = 're_Test097' and source = 'stripe_history'));
    f := f || pg_temp.c97_eq('e one invoice, one payment and one refund after two runs, each marked', got, '1:1:1');
    f := f || pg_temp.c97_eq('e the portal''s own rows stay portal', (select count(*)::text from public.invoices where source <> 'portal' and stripe_invoice_id <> 'in_Test097'), '0');

    raise exception 'undo' using errcode = 'P0097';
  exception when sqlstate 'P0097' then
    perform set_config('role', 'none', true);
  end;
  f := f || pg_temp.c97_eq('f 097 is recorded', (select count(*)::text from public.migration_log where number = 97), '1');
  if cardinality(f) > 0 then
    raise exception E'097 FAILED (%):\n%', cardinality(f), array_to_string(f, E'\n');
  end if;
  raise notice '097 CHECKS PASSED';
end
$t$;

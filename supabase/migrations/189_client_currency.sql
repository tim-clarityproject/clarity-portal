-- =============================================================================
-- 189_client_currency.sql
-- A self-paying client's own currency (cycle 32; NEXT.md 10 Dec 02:22, answer 3; Stripe sets a customer's currency once,
-- with their first invoice).
--
-- WHAT THIS DOES (plain English)
--   New invoice opens in the client's own currency: the one saved on the client, then their engagement's or
--   agreement's, then their last invoice's, then the one where they are (src/lib/billing/invoiceCurrency.js). This
--   file gives the client a place to keep it: client_profiles.currency, one of the 15 currencies (currency_ok, 065),
--   empty until their first invoice to themselves is sent. The server's one-off invoice (api/_routes/coach-billing.js)
--   fills it when it is empty, so the second invoice opens in the same currency as the first. A currency picked by
--   hand on New invoice still wins for that invoice.
--   Only the server writes it: a coach's own save keeps what is there (as 097 does for stripe_customer_id).
--
-- WHO SEES WHAT
--   Unchanged. client_profiles is the coach's table; nothing new is shown to a client.
--
-- Additive and safe to run twice. Needs 065 (currency_ok) and 097.
-- Test: supabase/189_client_currency_test.sql (ends 189 CHECKS PASSED).
-- =============================================================================

do $$
begin
  if to_regprocedure('public.currency_ok(text)') is null
     or not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'client_profiles' and column_name = 'stripe_customer_id') then
    raise exception '189 needs 065 and 097 first.';
  end if;
end
$$;

alter table public.client_profiles add column if not exists currency text;
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'client_profiles_currency_ok') then
    alter table public.client_profiles add constraint client_profiles_currency_ok check (currency is null or public.currency_ok(currency));
  end if;
end
$$;
comment on column public.client_profiles.currency is
  'The client''s own billing currency (189): set by the server on their first invoice to themselves, never by a coach''s own save; New invoice opens in it.';

-- A coach's save never sets or changes it (the server runs as another role).
create or replace function public.client_profiles_currency_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_user = 'authenticated' then
    if tg_op = 'INSERT' then
      new.currency := null;
    else
      new.currency := old.currency;
    end if;
  end if;
  return new;
end;
$$;
revoke all on function public.client_profiles_currency_guard() from public, anon, authenticated, service_role;
drop trigger if exists client_profiles_currency_guard on public.client_profiles;
create trigger client_profiles_currency_guard before insert or update on public.client_profiles
  for each row execute function public.client_profiles_currency_guard();

select public.record_migration(189, '189_client_currency');

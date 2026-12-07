-- =============================================================================
-- 097_stripe_history.sql
-- The Stripe history import (Tim, 7 Dec 2026; stripe-history-import.md).
--
-- WHAT THIS DOES (plain English)
--   Tim billed his clients through Stripe for months before the portal. scripts/import-stripe-history.mjs brings each
--   client's past invoices and payments in, so their page and Finances show everything already paid. This file
--   gives it the places to keep that:
--   1. client_profiles.stripe_customer_id: the client's own Stripe customer ("cus_…"), so the server's next invoice
--      for them goes to the same customer. One client to a customer for each coach. Only the server and the import
--      write it: a coach's own save keeps what is there (as 065 does for an organisation's billing profile).
--   2. invoices.source, payments.source and credit_notes.source: 'portal' (everything made by the portal, the
--      default) or 'stripe_history' (brought in by the import). Imported rows look the same as the portal's own,
--      with a quiet "From Stripe" note on the coach's screens. Nothing else reads it.
--   The import matches on Stripe's own ids (invoices.stripe_invoice_id, payments.stripe_id and credit_notes.stripe_id
--   are unique since 061), so a second run adds nothing.
--
-- WHO SEES WHAT
--   Unchanged. Invoices, payments and credit notes are written only by the server (061); a client never reads
--   client_profiles' Stripe column (it is the coach's table, read with the 6-digit code).
--
-- Additive and safe to run twice. Needs 061 and 074 (stops without them).
-- Test: supabase/097_stripe_history_test.sql.
-- =============================================================================

do $$
begin
  if to_regclass('public.invoices') is null or to_regclass('public.payments') is null or to_regclass('public.credit_notes') is null
     or not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'invoices' and column_name = 'stripe_number') then
    raise exception '097 needs 061 and 074 first.';
  end if;
end
$$;

-- ---------------------------------------------------------------- 1. the client's Stripe customer
alter table public.client_profiles add column if not exists stripe_customer_id text;
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'client_profiles_stripe_customer_ok') then
    alter table public.client_profiles add constraint client_profiles_stripe_customer_ok
      check (stripe_customer_id is null or stripe_customer_id ~ '^cus_[A-Za-z0-9]{1,200}$');
  end if;
end
$$;
create unique index if not exists client_profiles_stripe_customer_once on public.client_profiles (coach_id, stripe_customer_id)
  where stripe_customer_id is not null and merged_into is null;
comment on column public.client_profiles.stripe_customer_id is
  'The client''s own Stripe customer (097): set by the Stripe history import or the server, never by a coach''s own save; the server''s next invoice for them goes to it.';

-- A coach's save never sets or changes it (the server and the import run as other roles).
create or replace function public.client_profiles_stripe_customer_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_user = 'authenticated' then
    if tg_op = 'INSERT' then
      new.stripe_customer_id := null;
    else
      new.stripe_customer_id := old.stripe_customer_id;
    end if;
  end if;
  return new;
end;
$$;
revoke all on function public.client_profiles_stripe_customer_guard() from public, anon, authenticated, service_role;
drop trigger if exists client_profiles_stripe_customer_guard on public.client_profiles;
create trigger client_profiles_stripe_customer_guard before insert or update on public.client_profiles
  for each row execute function public.client_profiles_stripe_customer_guard();

-- ---------------------------------------------------------------- 2. where a money row came from
alter table public.invoices add column if not exists source text not null default 'portal';
alter table public.payments add column if not exists source text not null default 'portal';
alter table public.credit_notes add column if not exists source text not null default 'portal';
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'invoices_source_ok') then
    alter table public.invoices add constraint invoices_source_ok check (source in ('portal', 'stripe_history'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'payments_source_ok') then
    alter table public.payments add constraint payments_source_ok check (source in ('portal', 'stripe_history'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'credit_notes_source_ok') then
    alter table public.credit_notes add constraint credit_notes_source_ok check (source in ('portal', 'stripe_history'));
  end if;
end
$$;
comment on column public.invoices.source is
  'Where the invoice came from (097): ''portal'', or ''stripe_history'' when scripts/import-stripe-history.mjs brought it in from Stripe.';
comment on column public.payments.source is
  'Where the payment came from (097): ''portal'', or ''stripe_history'' when scripts/import-stripe-history.mjs brought it in from Stripe.';
comment on column public.credit_notes.source is
  'Where the refund or credit came from (097): ''portal'', or ''stripe_history'' when scripts/import-stripe-history.mjs brought it in from Stripe.';

select public.record_migration(97, '097_stripe_history');

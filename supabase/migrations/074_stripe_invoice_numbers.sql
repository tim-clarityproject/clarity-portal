-- =============================================================================
-- 074: one invoice number, Stripe's own (Tim, 1 Dec 2026, 16:12 to 16:16; invoice-numbers.md).
--
-- Stripe is the only numbering source. Stripe numbers an invoice when it is finalised (Tim's account counts up at
-- account level: FZ9CD6XV-0102 is the latest; Tim is changing the prefix to CLARITY so the next reads CLARITY-0103). The
-- portal keeps that number exactly as Stripe gave it, from Stripe's answer or its webhook, and shows it everywhere.
--
--   1. invoices.stripe_number: Stripe's number for the invoice, as Stripe wrote it ("CLARITY-0103"), set once and never
--      changed, one invoice to a number.
--   2. The portal's own counter (064's invoice_take_number, 061's next_invoice_number via the same counter) is retired:
--      both now refuse, so nothing can hand out a CLARITY number Stripe didn't give. invoices.number (the integer the
--      counter gave) is kept for the invoices numbered before this, and can't be set on any invoice from now on.
--   3. my_invoices() (061), made again with the number as shown: Stripe's, else the older CLARITY- number.
--
-- Additive and safe to run twice. Needs 064 (stops without it).
-- Tests: supabase/074_stripe_invoice_numbers_test.sql and supabase/074_stripe_invoice_numbers_breakit_test.sql.
-- =============================================================================

do $$
begin
  if to_regprocedure('public.invoice_take_number(uuid)') is null or to_regclass('public.invoice_number_counter') is null then
    raise exception '074 needs 064 first.';
  end if;
end
$$;

-- ---------------------------------------------------------------- 1. Stripe's number
alter table public.invoices add column if not exists stripe_number text;
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'invoices_stripe_number_ok') then
    -- Stripe's numbers are a prefix of capitals and figures, a dash and figures (or a test seed's own: never lower case,
    -- spaces or markup).
    alter table public.invoices add constraint invoices_stripe_number_ok
      check (stripe_number is null or (char_length(stripe_number) between 3 and 60 and stripe_number ~ '^[A-Z0-9][A-Z0-9-]*-[0-9]+$'));
  end if;
end
$$;
create unique index if not exists invoices_stripe_number_once on public.invoices (stripe_number) where stripe_number is not null;
comment on column public.invoices.stripe_number is
  'The invoice''s number as Stripe gave it when finalised ("CLARITY-0103"), kept from Stripe''s answer or its webhook (074). Set once, never changed; shown everywhere.';

-- Set once, never changed; and no new integer numbers (the retired counter's).
create or replace function public.invoices_numbers_074()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    if new.number is not null then
      raise exception 'Invoice numbers come from Stripe now.' using errcode = '23514';
    end if;
    return new;
  end if;
  if new.number is distinct from old.number then
    raise exception 'Invoice numbers come from Stripe now.' using errcode = '23514';
  end if;
  if old.stripe_number is not null and new.stripe_number is distinct from old.stripe_number then
    raise exception 'An invoice keeps the number Stripe gave it.' using errcode = '23514';
  end if;
  return new;
end;
$$;
revoke all on function public.invoices_numbers_074() from public, anon, authenticated, service_role;
drop trigger if exists invoices_numbers_074 on public.invoices;
create trigger invoices_numbers_074 before insert or update on public.invoices
  for each row execute function public.invoices_numbers_074();

-- ---------------------------------------------------------------- 2. the portal's own counter, retired
create or replace function public.invoice_take_number(p_invoice uuid)
returns integer
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  raise exception 'Invoice numbers come from Stripe now.' using errcode = 'CC409';
end;
$$;
revoke all on function public.invoice_take_number(uuid) from public, anon, authenticated;
grant execute on function public.invoice_take_number(uuid) to service_role;

create or replace function public.next_invoice_number()
returns integer
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  raise exception 'Invoice numbers come from Stripe now.' using errcode = 'CC409';
end;
$$;
revoke all on function public.next_invoice_number() from public, anon, authenticated;
grant execute on function public.next_invoice_number() to service_role;
comment on table public.invoice_number_counter is
  'Retired by 074: invoice numbers come from Stripe. Kept as it was, read by nothing.';

-- ---------------------------------------------------------------- 3. the client's own invoices, with the number as shown
create or replace function public.my_invoices()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
begin
  if v_user is null then
    raise exception 'Sign in to carry on.' using errcode = '42501';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', i.id, 'number', coalesce(i.stripe_number, 'CLARITY-' || i.number), 'status', i.status, 'currency', i.currency, 'total_minor', i.total_minor,
      'paid_minor', i.paid_minor, 'due_on', i.due_on, 'issued_on', i.issued_on, 'paid_at', i.paid_at, 'hosted_url', i.hosted_url,
      'lines', i.lines, 'kind', i.kind
    ) order by coalesce(i.sent_at, i.created_at) desc, i.number desc nulls last)
    from public.invoices i
    join public.client_profiles p on p.id = i.profile_id
    where p.user_id = v_user and i.settles_to = 'client' and i.status in ('sent', 'paid')
      and (i.stripe_number is not null or i.number is not null)
  ), '[]'::jsonb);
end;
$$;
revoke all on function public.my_invoices() from public, anon;
grant execute on function public.my_invoices() to authenticated;

select public.record_migration(74, '074_stripe_invoice_numbers');

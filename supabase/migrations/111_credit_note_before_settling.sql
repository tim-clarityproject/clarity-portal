-- =============================================================================
-- 111: a credit note on an invoice not yet settled lowers what's owed (cycle 4, B25; NEXT.md 8 Dec 00:35 answer 2;
-- Stripe Invoicing's own pre-payment credit note). Before it, the only ways to take money off a sent invoice were Void
-- (which changes the number and leaves the client two invoices) or a refund once it was settled.
--
--   1. credit_notes.kind takes 'lowered': a credit note made while the invoice is still owed. It lowers what's owed on
--      the invoice, as Stripe's credit note on an open invoice lowers its amount due; no money goes back. A refund
--      ('refund') and a credit kept ('credit') stay as they were, and never mix with it.
--   2. invoices.lowered_minor: the sum of the invoice's 'lowered' credit notes, kept by a trigger (never written by a
--      page), so every place that reads an invoice reads what's owed as total_minor - paid_minor - lowered_minor.
--   3. credit_notes_within_paid (061) reads both kinds apart, with the invoice locked: refunds and credits never more
--      than was settled; credit notes that lower it only on a sent invoice that isn't voided, never more than is still
--      owed on it.
--   4. my_invoices() (074's) also gives the client 'lowered_minor', so My Account › Invoices shows the new amount.
-- Nothing changes who reads what. Safe to run twice. Needs 061 and 074.
-- Tests: supabase/111_credit_note_before_settling_test.sql.
-- =============================================================================

do $$
begin
  if to_regclass('public.credit_notes') is null
     or not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'invoices' and column_name = 'stripe_number') then
    raise exception '111 needs 061 and 074 first.';
  end if;
end
$$;

-- ---------------------------------------------------------------- 1. the new kind
alter table public.credit_notes drop constraint if exists credit_notes_kind_check;
alter table public.credit_notes add constraint credit_notes_kind_check check (kind in ('refund', 'credit', 'lowered'));
comment on column public.credit_notes.kind is
  'refund: money given back; credit: kept against later work (or a refund made from the bank); lowered: taken off an invoice still owed, as Stripe''s pre-payment credit note (111).';

-- ---------------------------------------------------------------- 2. what's been taken off, on the invoice
alter table public.invoices add column if not exists lowered_minor bigint not null default 0;
do $c$
begin
  if not exists (select 1 from pg_constraint where conname = 'invoices_lowered_minor_111') then
    alter table public.invoices add constraint invoices_lowered_minor_111 check (lowered_minor >= 0);
  end if;
end
$c$;
comment on column public.invoices.lowered_minor is
  'What credit notes made before it was settled took off the invoice (111), kept by credit_notes_lowered_111; owed is total_minor - paid_minor - lowered_minor.';

-- ---------------------------------------------------------------- 3. the two kinds checked apart
create or replace function public.credit_notes_within_paid()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_paid bigint;
  v_total bigint;
  v_status text;
  v_voided timestamptz;
  v_before bigint;
begin
  select i.paid_minor, i.total_minor, i.status, i.voided_at into v_paid, v_total, v_status, v_voided
    from public.invoices i where i.id = new.invoice_id for update;
  if new.kind = 'lowered' then
    if v_status is distinct from 'sent' or v_voided is not null then
      raise exception 'Only an invoice still owed can be lowered.' using errcode = '23514';
    end if;
    select coalesce(sum(c.amount_minor), 0) into v_before from public.credit_notes c
      where c.invoice_id = new.invoice_id and c.id <> new.id and c.kind = 'lowered';
    if v_before + new.amount_minor > coalesce(v_total, 0) - coalesce(v_paid, 0) then
      raise exception 'That’s more than is still owed on this invoice.' using errcode = '23514';
    end if;
    return new;
  end if;
  select coalesce(sum(c.amount_minor), 0) into v_before from public.credit_notes c
    where c.invoice_id = new.invoice_id and c.id <> new.id and c.kind <> 'lowered';
  if v_before + new.amount_minor > coalesce(v_paid, 0) then
    raise exception 'That’s more than was settled on this invoice.' using errcode = '23514';
  end if;
  return new;
end;
$$;
drop trigger if exists credit_notes_within_paid on public.credit_notes;
create trigger credit_notes_within_paid before insert or update of amount_minor, invoice_id, kind on public.credit_notes
  for each row execute function public.credit_notes_within_paid();

-- The invoice's lowered_minor, from its 'lowered' credit notes, whichever way one is added, changed or removed.
create or replace function public.credit_notes_lowered_111()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ids uuid[];
begin
  v_ids := array_remove(array[
    case when tg_op <> 'INSERT' then old.invoice_id end,
    case when tg_op <> 'DELETE' then new.invoice_id end], null);
  update public.invoices i set lowered_minor = coalesce((select sum(c.amount_minor) from public.credit_notes c where c.invoice_id = i.id and c.kind = 'lowered'), 0)
    where i.id = any (v_ids)
      and i.lowered_minor is distinct from coalesce((select sum(c.amount_minor) from public.credit_notes c where c.invoice_id = i.id and c.kind = 'lowered'), 0);
  return null;
end;
$$;
revoke all on function public.credit_notes_lowered_111() from public, anon, authenticated;
drop trigger if exists credit_notes_lowered_111 on public.credit_notes;
create trigger credit_notes_lowered_111 after insert or update or delete on public.credit_notes
  for each row execute function public.credit_notes_lowered_111();

-- Any lowered credit notes already there (none before 111; a rerun changes nothing).
update public.invoices i set lowered_minor = s.sum
  from (select invoice_id, sum(amount_minor) as sum from public.credit_notes where kind = 'lowered' group by invoice_id) s
  where s.invoice_id = i.id and i.lowered_minor is distinct from s.sum;

-- ---------------------------------------------------------------- 4. the client's own invoices, with what was taken off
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
      'paid_minor', i.paid_minor, 'lowered_minor', i.lowered_minor, 'due_on', i.due_on, 'issued_on', i.issued_on, 'paid_at', i.paid_at, 'hosted_url', i.hosted_url,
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

select public.record_migration(111, '111_credit_note_before_settling');

-- =============================================================================
-- 128: a refund's id and its credit note's id kept apart (cycle 6, h2; NEXT.md 8 Dec 04:25 answer 5).
--
--   credit_notes.stripe_id held the refund's id, then was overwritten by Stripe's credit note's id when both were made
--   (a bank transfer refunded, then recorded by a credit note), so the refund's own id was lost. Each now has its own
--   field: stripe_refund_id (re_…) and stripe_credit_note_id (cn_…). stripe_id stays as it was, for the webhook's and
--   the Stripe history import's matching. Cancel within 14 days fills both too, through the same refund code.
--   Rows from before keep stripe_id; a cn_ there is copied to stripe_credit_note_id and a re_ to stripe_refund_id.
--
--   A part refund on an invoice still open (04:25 answer 5) puts what went back on what's owed again ("They'll owe
--   AED 600 again"): invoices.owed_back_minor counts it, so what's owed is total less settled less lowered plus owed
--   back (money.js's owedMinor), and 111's check lets a credit note lower it by that much more ("Also take it off
--   what's owed", which makes Stripe's credit note too).
-- Only the server writes credit notes and invoices (061). Safe to run twice. Needs 061 and 111.
-- Tests: supabase/128_refund_and_credit_note_ids_test.sql.
-- =============================================================================

do $$
begin
  if to_regclass('public.credit_notes') is null or to_regprocedure('public.credit_notes_lowered_111()') is null then
    raise exception '128 needs 061 and 111 first.';
  end if;
end
$$;

alter table public.credit_notes add column if not exists stripe_refund_id text;
alter table public.credit_notes add column if not exists stripe_credit_note_id text;
comment on column public.credit_notes.stripe_refund_id is 'The Stripe refund''s own id (re_…) when money went back through Stripe (128).';
comment on column public.credit_notes.stripe_credit_note_id is 'Stripe''s own credit note''s id (cn_…) when Stripe keeps one with the invoice (128).';

do $c$
begin
  if not exists (select 1 from pg_constraint where conname = 'credit_notes_stripe_ids_128') then
    alter table public.credit_notes add constraint credit_notes_stripe_ids_128 check (
      (stripe_refund_id is null or char_length(stripe_refund_id) between 1 and 200)
      and (stripe_credit_note_id is null or char_length(stripe_credit_note_id) between 1 and 200));
  end if;
end
$c$;
create index if not exists credit_notes_refund_id_idx on public.credit_notes (stripe_refund_id) where stripe_refund_id is not null;

update public.credit_notes set stripe_credit_note_id = stripe_id where stripe_credit_note_id is null and stripe_id like 'cn\_%';
update public.credit_notes set stripe_refund_id = stripe_id where stripe_refund_id is null and stripe_id like 're\_%';

-- ---------------------------------------------------------------- what went back on an open invoice is owed again
alter table public.invoices add column if not exists owed_back_minor bigint not null default 0;
comment on column public.invoices.owed_back_minor is
  'What a refund on this invoice while it was still open put back on what''s owed (128): owed = total - paid - lowered + owed_back.';
do $c$
begin
  if not exists (select 1 from pg_constraint where conname = 'invoices_owed_back_128') then
    alter table public.invoices add constraint invoices_owed_back_128 check (owed_back_minor >= 0 and owed_back_minor <= 100000000);
  end if;
end
$c$;

-- 111's check, with what's owed again counted: a lowering never takes off more than total - paid + owed back.
create or replace function public.credit_notes_within_paid()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_paid bigint;
  v_total bigint;
  v_back bigint;
  v_status text;
  v_voided timestamptz;
  v_before bigint;
begin
  select i.paid_minor, i.total_minor, coalesce(i.owed_back_minor, 0), i.status, i.voided_at into v_paid, v_total, v_back, v_status, v_voided
    from public.invoices i where i.id = new.invoice_id for update;
  if new.kind = 'lowered' then
    if v_status is distinct from 'sent' or v_voided is not null then
      raise exception 'Only an invoice still owed can be lowered.' using errcode = '23514';
    end if;
    select coalesce(sum(c.amount_minor), 0) into v_before from public.credit_notes c
      where c.invoice_id = new.invoice_id and c.id <> new.id and c.kind = 'lowered';
    if v_before + new.amount_minor > coalesce(v_total, 0) - coalesce(v_paid, 0) + v_back then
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

select public.record_migration(128, '128_refund_and_credit_note_ids');

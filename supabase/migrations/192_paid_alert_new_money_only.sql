-- =============================================================================
-- 192_paid_alert_new_money_only.sql
-- Cycle 33, alerts (B430; NEXT.md 10 Dec 06:22 answer 2 and 09:22 answer 2, "S32-4 is B408").
--
-- 099's paid alert ("Sam Carter settled invoice CLARITY-0123", on Today's What's happened and the bell) is for money
-- that has just come in. Its trigger fired on every invoice INSERTED as paid, so the Stripe history import
-- (scripts/import-stripe-history.mjs, 097), which adds a client's earlier paid invoices, would have raised one alert per
-- old invoice. 192 makes `_invoice_paid_note_099` again exactly as 099 left it, except that it says nothing for:
--   1. a row the history import added (`source = 'stripe_history'`), inserted or updated, and
--   2. an invoice inserted already paid whose paid date is more than a day before it is written (old money, however
--      it arrives). An invoice that becomes paid by an update (Stripe's webhook, Mark as settled) is told as before,
--      whatever its paid date, and so is one inserted paid with no paid date or a paid date within the day.
-- No other 099 alert reads these rows: refunds and credit notes raise none (no trigger on payments or credit_notes
-- notifies; the server's coach_event_note is never called for them).
-- Clear-up: any paid alert already tied to a history-imported invoice is deleted (on live there is none: the import
-- has not run there). No table changes; safe to run twice.
-- =============================================================================

create or replace function public._invoice_paid_note_099()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_who text;
  v_number text;
  v_paid timestamptz;
begin
  if new.status = 'paid' and (tg_op = 'INSERT' or old.status is distinct from 'paid') then
    -- 192: history the import brought in is never news.
    if coalesce(to_jsonb(new) ->> 'source', 'portal') = 'stripe_history' then
      return new;
    end if;
    -- 192: an invoice written already paid, its money in more than a day before, is old money.
    if tg_op = 'INSERT' then
      v_paid := new.paid_at;
      if v_paid is not null and v_paid < now() - interval '1 day' then
        return new;
      end if;
    end if;
    v_who := coalesce(nullif(btrim(coalesce((select p.name from public.client_profiles p where p.id = new.profile_id), '')), ''),
                      nullif(btrim(coalesce(new.payer_name, '')), ''), 'A client');
    v_number := coalesce(nullif(btrim(coalesce(to_jsonb(new) ->> 'stripe_number', '')), ''),
                         case when new.number is not null then 'CLARITY-' || lpad(new.number::text, 4, '0') end);
    perform public._coach_notify(new.coach_id, 'payment',
      left(v_who || ' settled ' || coalesce('invoice ' || v_number, 'an invoice'), 160), null, 'invoice', new.id);
  end if;
  return new;
end;
$$;
revoke all on function public._invoice_paid_note_099() from public, anon, authenticated;
drop trigger if exists invoice_paid_note_099 on public.invoices;
create trigger invoice_paid_note_099 after insert or update of status on public.invoices
  for each row execute function public._invoice_paid_note_099();

-- Clear-up: only paid alerts tied to history-imported invoices (none on live).
delete from public.coach_notifications n
 where n.kind = 'payment' and n.item_kind = 'invoice'
   and exists (select 1 from public.invoices i where i.id = n.item_id and i.source = 'stripe_history');

select public.record_migration(192, '192_paid_alert_new_money_only');

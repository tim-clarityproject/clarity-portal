-- DRAFT PART FOR MIGRATION 198 (cycle 36, helper "leads"). Not a migration on its own: the lead folds this into 198,
-- whose last line records 198. Safe to run twice.
--
-- B485 (S35-1, B340 reopened; NEXT.md 10 Dec 17:22 answer 1): a booking into a lead that has no email fills the
-- lead's email from the booking, as Calendly and HubSpot fill the contact from the booking form. A lead that already
-- has an email keeps it (the coach's own typing wins), and only the booking's own lead is touched. 184's booking_make
-- books a single-use link made from a lead's page into that lead by its id; this fills what the booking brought.
-- A trigger, not a new booking_make, so 184's function (and anything after it) stays as it is.
create or replace function public.coach_bookings_fill_lead_email()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.lead_id is not null and nullif(btrim(coalesce(new.email, '')), '') is not null then
    update public.coach_leads l
       set email = lower(btrim(new.email))
     where l.id = new.lead_id
       and l.coach_id = new.coach_id
       and nullif(btrim(coalesce(l.email, '')), '') is null;
  end if;
  return new;
end;
$$;
revoke all on function public.coach_bookings_fill_lead_email() from public, anon, authenticated;
drop trigger if exists coach_bookings_fill_lead_email on public.coach_bookings;
create trigger coach_bookings_fill_lead_email after insert on public.coach_bookings
  for each row execute function public.coach_bookings_fill_lead_email();
comment on function public.coach_bookings_fill_lead_email() is
  'B485 (198): a booking into a lead with no email fills the lead''s email from the booking; a lead''s own email is kept.';

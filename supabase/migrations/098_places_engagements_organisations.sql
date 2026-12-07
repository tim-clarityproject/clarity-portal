-- =============================================================================
-- 098: the place picked for a time zone, an engagement's own fields, and organisations that fund clients
-- (follow-up 16, Tim, 7 Dec 2026).
--
--   1. The time zone search (item 1) saves the IANA zone as before and, beside it, the place picked
--      ("Dubuque, Iowa, US"), only for showing back: client_profiles.time_zone_place and coach_settings.time_zone_place.
--      A place is words only; the zone alone decides every time (time-zones.md rule 2).
--   2. An engagement shows only its kind's fields (item 2): Per session keeps a usual price for a session
--      (price_minor in its currency's minor units, currency one of 065's).
--   3. Organisations that fund clients (item 3, the company-plus-people pattern):
--        - the organisation record: billing contact and email, address, time zone (and its place), notes;
--        - an engagement funded by an organisation names it (organisation_id) and, where there is one, the
--          organisation's own agreement it sits under (funding_agreement_id: a sponsor agreement of that organisation).
--          "Funded by" is that pick; engagements.funded_by keeps the organisation's name for everything that reads it.
--      A guard keeps the pair honest: the organisation must be one the caller can read, and the agreement a sponsor
--      agreement of that same organisation the caller can read (both read under the caller's own rules).
-- Nothing changes who reads what: engagements stay the coach's own (the owner reads admin facts), organisations keep
-- 026 and 049's rules (only the owner adds or changes one).
-- Safe to run twice. Needs 049, 061 and 065.
-- Tests: supabase/098_places_engagements_organisations_test.sql.
-- =============================================================================

do $$
begin
  if to_regclass('public.engagements') is null or to_regclass('public.agreements') is null
     or to_regprocedure('public.currency_ok(text)') is null or to_regprocedure('public.zone_name_ok(text)') is null then
    raise exception '098 needs 049, 061 and 065 first.';
  end if;
end
$$;

-- ---------------------------------------------------------------- 1. the place picked for a zone
alter table public.client_profiles add column if not exists time_zone_place text;
alter table public.coach_settings add column if not exists time_zone_place text;

-- ---------------------------------------------------------------- 2 and 3. engagements
alter table public.engagements add column if not exists price_minor integer;
alter table public.engagements add column if not exists currency text;
alter table public.engagements add column if not exists organisation_id uuid references public.organisations (id) on delete set null;
alter table public.engagements add column if not exists funding_agreement_id uuid references public.agreements (id) on delete set null;
create index if not exists engagements_organisation_idx on public.engagements (organisation_id);
create index if not exists engagements_funding_agreement_idx on public.engagements (funding_agreement_id);

-- ---------------------------------------------------------------- 3. the organisation record
alter table public.organisations add column if not exists billing_contact text;
alter table public.organisations add column if not exists billing_email text;
alter table public.organisations add column if not exists address text;
alter table public.organisations add column if not exists time_zone text;
alter table public.organisations add column if not exists time_zone_place text;
alter table public.organisations add column if not exists notes text;

do $c$
begin
  if not exists (select 1 from pg_constraint where conname = 'client_profiles_zone_place_098') then
    alter table public.client_profiles add constraint client_profiles_zone_place_098 check (time_zone_place is null or char_length(time_zone_place) between 1 and 120);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'coach_settings_zone_place_098') then
    alter table public.coach_settings add constraint coach_settings_zone_place_098 check (time_zone_place is null or char_length(time_zone_place) between 1 and 120);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'engagements_price_098') then
    alter table public.engagements add constraint engagements_price_098 check (price_minor is null or price_minor between 0 and 100000000);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'engagements_currency_098') then
    alter table public.engagements add constraint engagements_currency_098 check (currency is null or public.currency_ok(currency));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'engagements_agreement_needs_org_098') then
    alter table public.engagements add constraint engagements_agreement_needs_org_098 check (funding_agreement_id is null or organisation_id is not null);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'organisations_billing_contact_098') then
    alter table public.organisations add constraint organisations_billing_contact_098 check (billing_contact is null or char_length(billing_contact) between 1 and 120);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'organisations_billing_email_098') then
    alter table public.organisations add constraint organisations_billing_email_098 check (billing_email is null or public.one_email_ok(billing_email));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'organisations_address_098') then
    alter table public.organisations add constraint organisations_address_098 check (address is null or char_length(address) <= 500);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'organisations_zone_098') then
    alter table public.organisations add constraint organisations_zone_098 check (public.zone_name_ok(time_zone));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'organisations_zone_place_098') then
    alter table public.organisations add constraint organisations_zone_place_098 check (time_zone_place is null or char_length(time_zone_place) between 1 and 120);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'organisations_notes_098') then
    alter table public.organisations add constraint organisations_notes_098 check (notes is null or char_length(notes) <= 4000);
  end if;
end
$c$;

comment on column public.engagements.organisation_id is 'The organisation funding this engagement (098): "Funded by" picked, not typed. funded_by keeps its name.';
comment on column public.engagements.funding_agreement_id is 'The organisation''s own (sponsor) agreement this engagement sits under (098), when there is one.';
comment on column public.engagements.price_minor is 'Per session: the usual price of a session, in minor units of currency (098).';
comment on column public.organisations.billing_email is 'Where the organisation''s invoices go when its billing profile names no invoices email (098).';

-- The pair stays honest, read under the caller's own rules (a security invoker trigger): the organisation is one they
-- can read, and the agreement a sponsor agreement of that same organisation they can read.
create or replace function public.engagements_funding_guard_098()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.organisation_id is not null
     and (tg_op = 'INSERT' or new.organisation_id is distinct from old.organisation_id)
     and not exists (select 1 from public.organisations o where o.id = new.organisation_id) then
    raise exception 'That organisation isn''t one you can choose.' using errcode = '42501';
  end if;
  if new.funding_agreement_id is not null
     and (tg_op = 'INSERT' or new.funding_agreement_id is distinct from old.funding_agreement_id or new.organisation_id is distinct from old.organisation_id)
     and not exists (select 1 from public.agreements a where a.id = new.funding_agreement_id and a.kind = 'sponsor' and a.organisation_id = new.organisation_id) then
    raise exception 'That agreement isn''t one of this organisation''s.' using errcode = '23514';
  end if;
  return new;
end
$$;
drop trigger if exists engagements_funding_guard_098 on public.engagements;
create trigger engagements_funding_guard_098 before insert or update on public.engagements
  for each row execute function public.engagements_funding_guard_098();

select public.record_migration(98, '098_places_engagements_organisations');

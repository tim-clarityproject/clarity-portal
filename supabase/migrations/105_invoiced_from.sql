-- =============================================================================
-- 105: "Invoiced from" on an engagement, and the one-time offer of earlier sessions (cycle 4, B12; NEXT.md 7 Dec
-- 21:25 item 1). Before it, switching on per-session, monthly or organisation invoicing drafted every held session
-- since the engagement began (Samir: 9 drafts back to February), and an imported Stripe invoice never counted as
-- billing (Harbour Rowing: 3 months drafted though it had paid £9,000).
--
--   1. engagements.invoiced_from: the first day the portal drafts invoices for (a session held before it is never
--      drafted by itself). Set to today when invoicing is switched on (the page sets the coach's own day; the trigger
--      below fills it when a write leaves it empty), shown on the engagement and changed with the date picker.
--   2. engagements.earlier_invoiced: the held sessions from before invoiced_from that the coach ticked in the one-time
--      offer, to be drafted after all. Null until the offer is answered (it shows once); an empty list is "none".
-- What an imported Stripe invoice covers is worked out on the page (engagementInvoice.js, stripeCovered): no column.
-- Existing engagements with invoicing chosen get today as their invoiced_from, so nothing already held is drafted
-- by itself; their offer shows once.
-- Nothing changes who reads what: engagements stay the coach's own.
-- Safe to run twice. Needs 049 and 101.
-- Tests: supabase/105_invoiced_from_test.sql.
-- =============================================================================

do $$
begin
  if to_regclass('public.engagements') is null
     or not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'engagements' and column_name = 'invoicing') then
    raise exception '105 needs 049 and 101 first.';
  end if;
end
$$;

alter table public.engagements add column if not exists invoiced_from date;
alter table public.engagements add column if not exists earlier_invoiced uuid[];

do $c$
begin
  if not exists (select 1 from pg_constraint where conname = 'engagements_earlier_invoiced_105') then
    alter table public.engagements add constraint engagements_earlier_invoiced_105
      check (earlier_invoiced is null or cardinality(earlier_invoiced) <= 500);
  end if;
end
$c$;

comment on column public.engagements.invoiced_from is 'The first day invoices are drafted for (105): set when invoicing is switched on; earlier held sessions only through earlier_invoiced.';
comment on column public.engagements.earlier_invoiced is 'Held sessions from before invoiced_from the coach chose to invoice in the one-time offer (105); null until answered.';

-- Invoicing chosen and no day yet: today (whichever path wrote it: the page, the set-up, a script).
create or replace function public.engagements_invoiced_from_105() returns trigger language plpgsql as $f$
begin
  if new.invoicing is not null and new.invoiced_from is null then
    new.invoiced_from := current_date;
  end if;
  return new;
end
$f$;

drop trigger if exists engagements_invoiced_from_105 on public.engagements;
create trigger engagements_invoiced_from_105 before insert or update of invoicing, invoiced_from on public.engagements
  for each row execute function public.engagements_invoiced_from_105();

update public.engagements set invoiced_from = current_date where invoicing is not null and invoiced_from is null;

select public.record_migration(105, '105_invoiced_from');

-- =============================================================================
-- 159: a one-off cost keeps the currency it was paid in (cycle 24, B210; NEXT.md 9 Dec 07:22: "a currency beside each
-- one-off cost's amount (£ · Edit, as M30), converted at the day's rate for the totals, with B148's date rule").
--
-- A coach abroad pays US$45 for a Zoom add-on; until now it was kept as £45. Float, Xero and Expensify take a currency
-- per expense and convert it. finance_outgoings.amount_minor stays the pounds every total reads (the cash forecast,
-- Going out, the tax pot, Close the gap, the year's export), worked out at the day's rate when it is saved; what was paid
-- is kept beside it:
--   paid_minor        what was paid, in its own currency's minor units (null: paid in pounds, amount_minor itself)
--   paid_currency     its currency, one of currency_ok()'s 15 (065)
--   fx_units_per_gbp  the rate used: units of paid_currency to £1 (065's fx_reference_rates), or the one typed
--   fx_day            the day of that rate (B148: up to 3 days old reads as today's; older, the page names its day)
-- All four are set together or not at all. The rules on finance_outgoings are unchanged (062: the owner's alone).
-- Safe to run twice. Needs 062 and 065.
-- Tests: supabase/159_outgoing_currency_test.sql.
-- =============================================================================

do $$
begin
  if to_regclass('public.finance_outgoings') is null then raise exception '159 needs 062 first.'; end if;
  if to_regprocedure('public.currency_ok(text)') is null then raise exception '159 needs 065 first.'; end if;
end
$$;

alter table public.finance_outgoings add column if not exists paid_minor bigint;
alter table public.finance_outgoings add column if not exists paid_currency text;
alter table public.finance_outgoings add column if not exists fx_units_per_gbp numeric;
alter table public.finance_outgoings add column if not exists fx_day date;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'finance_outgoings_paid_check' and conrelid = 'public.finance_outgoings'::regclass) then
    alter table public.finance_outgoings add constraint finance_outgoings_paid_check check (
      (paid_minor is null and paid_currency is null and fx_units_per_gbp is null and fx_day is null)
      or (paid_minor between 1 and 100000000000 and public.currency_ok(paid_currency) and paid_currency <> 'GBP'
          and fx_units_per_gbp > 0 and fx_units_per_gbp < 100000 and fx_day is not null));
  end if;
end
$$;

comment on column public.finance_outgoings.paid_minor is
  'What was paid, in paid_currency''s minor units (159); null when it was paid in pounds. amount_minor is always the pounds every total reads.';
comment on column public.finance_outgoings.paid_currency is 'The currency it was paid in (159), one of currency_ok()''s, never GBP.';
comment on column public.finance_outgoings.fx_units_per_gbp is 'The rate amount_minor was worked out at (159): units of paid_currency to £1.';
comment on column public.finance_outgoings.fx_day is 'The day of that rate (159; B148: older than 3 days, the page names its day).';

select public.record_migration(159, '159_outgoing_currency');

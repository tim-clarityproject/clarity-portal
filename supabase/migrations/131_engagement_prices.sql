-- =============================================================================
-- 131: what an engagement's price is for, and a deposit of any amount (cycle 6, h5; Claude, 8 Dec 08:35 answer 2,
-- "Package prices: yes, Need" and "Deposits: keep 20, 25, 30 and 50%, plus Other with a picked amount").
--
--   1. engagements.price_per: what engagements.price_minor is the price of.
--        null / 'session'  a coaching session (every engagement before 131 reads so: nothing changes for them);
--        'package'         the whole of a fixed period, settled up front, in instalments or as a deposit then the rest;
--        'month'           a month of ongoing coaching, invoiced each month in advance or in arrears (no package total).
--      Written by the coach's own engagement form (src/lib/coach/engagementForm.js's priceUnit), so the price is never
--      read in the wrong unit; a pro bono engagement has none.
--   2. engagements.deposit_minor: a deposit picked as an amount ("Other"), in the engagement's currency's minor units,
--      in place of deposit_percent (20, 25, 30 or 50). The rest is the price less it.
-- Nothing changes who reads what: engagements stay the coach's own (049's rules).
-- Safe to run twice. Needs 049, 101 and 114.
-- Tests: supabase/131_engagement_prices_test.sql.
-- =============================================================================

do $$
begin
  if to_regclass('public.engagements') is null
     or not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'engagements' and column_name = 'deposit_percent') then
    raise exception '131 needs 049, 101 and 114 first.';
  end if;
end
$$;

alter table public.engagements add column if not exists price_per text;
alter table public.engagements add column if not exists deposit_minor bigint;

do $c$
begin
  if not exists (select 1 from pg_constraint where conname = 'engagements_price_per_131') then
    alter table public.engagements add constraint engagements_price_per_131
      check (price_per is null or price_per in ('session', 'package', 'month'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'engagements_deposit_minor_131') then
    alter table public.engagements add constraint engagements_deposit_minor_131
      check (deposit_minor is null or (deposit_minor > 0 and deposit_minor <= 100000000 and deposit_percent is null));
  end if;
end
$c$;

comment on column public.engagements.price_per is 'What price_minor is the price of: null or session, package (a fixed period''s whole), month (ongoing). 131.';
comment on column public.engagements.deposit_minor is 'A deposit picked as an amount, in place of deposit_percent. 131.';

select public.record_migration(131, '131_engagement_prices');

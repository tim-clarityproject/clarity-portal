-- =============================================================================
-- 152: the engagement kinds Tim sells (cycle 23; NEXT.md 8 Dec 14:22 §4, 19:24 §3, 9 Dec 02:22 item 4: hours credit,
-- package plus extras, pro bono agreements, workshops as engagements and retainers are all ways Tim sells: Need).
--
--   1. engagements.kind also takes
--        'retainer'  a monthly retainer: sessions a month (sessions_a_month), their length and place, a monthly fee
--                    (price_per 'month'), renewing in terms as the agreement builder's retainer does;
--        'hours'     a block of hours: the hours bought (time_credit_minutes), drawn down by the sessions held and the
--                    time logged, at an hourly rate (price_per 'hour') or the block's own price (price_per 'package');
--        'workshop'  a team workshop: its day (starts_on), length (default_minutes), place and price (price_per 'package').
--   2. engagements.pro_bono: who pays is nobody. Any kind can be pro bono; it then has no price and isn't invoiced, and
--      still has an agreement to sign (with no money in it). Older rows with kind 'pro_bono' read as pro bono too.
--   3. engagements.extra_price_minor: package plus extras. A set number of sessions (or a fixed period) whose client
--      may book extra sessions as they go, each at this price in the engagement's currency, invoiced after it's held.
--   4. engagements.price_per also takes 'hour' (a block of hours' hourly rate).
-- Nothing changes who reads what: engagements stay the coach's own (049's rules).
-- Safe to run twice. Needs 049, 114 and 131.
-- Tests: supabase/152_engagement_kinds_test.sql.
-- =============================================================================

do $$
begin
  if to_regclass('public.engagements') is null
     or not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'engagements' and column_name = 'price_per')
     or not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'engagements' and column_name = 'sessions_a_month') then
    raise exception '152 needs 049, 114 and 131 first.';
  end if;
end
$$;

alter table public.engagements add column if not exists pro_bono boolean not null default false;
alter table public.engagements add column if not exists extra_price_minor bigint;

do $c$
declare
  k text;
begin
  -- 049's unnamed check on kind: dropped by what it says, then written again with the new kinds.
  for k in
    select conname from pg_constraint
     where conrelid = 'public.engagements'::regclass and contype = 'c'
       and pg_get_constraintdef(oid) ilike '%kind%pay_as_you_go%' and conname <> 'engagements_kind_152'
  loop
    execute format('alter table public.engagements drop constraint %I', k);
  end loop;
  if not exists (select 1 from pg_constraint where conname = 'engagements_kind_152') then
    alter table public.engagements add constraint engagements_kind_152
      check (kind in ('sessions', 'fixed_period', 'ongoing', 'pay_as_you_go', 'pro_bono', 'retainer', 'hours', 'workshop'));
  end if;
  if exists (select 1 from pg_constraint where conname = 'engagements_price_per_131') then
    alter table public.engagements drop constraint engagements_price_per_131;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'engagements_price_per_152') then
    alter table public.engagements add constraint engagements_price_per_152
      check (price_per is null or price_per in ('session', 'package', 'month', 'hour'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'engagements_extra_price_152') then
    alter table public.engagements add constraint engagements_extra_price_152
      check (extra_price_minor is null or (extra_price_minor > 0 and extra_price_minor <= 100000000));
  end if;
end
$c$;

-- An older pro bono engagement (kind 'pro_bono') is pro bono by who pays too, so everything reads one column.
update public.engagements set pro_bono = true where kind = 'pro_bono' and not pro_bono;

comment on column public.engagements.pro_bono is 'Who pays is nobody: no price, never invoiced, still an agreement to sign. Older kind ''pro_bono'' rows too. 152.';
comment on column public.engagements.extra_price_minor is 'Package plus extras: the price of each extra session beyond the package, invoiced after it''s held. 152.';
comment on column public.engagements.price_per is 'What price_minor is the price of: null or session, package (a fixed period''s, a block''s or a workshop''s whole), month (ongoing, a retainer), hour (a block of hours). 131, 152.';

select public.record_migration(152, '152_engagement_kinds');

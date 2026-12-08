-- =============================================================================
-- 114: the rest of the ways an engagement is invoiced (cycle 5, F17.3; follow-up 17, item 3: "invoicing to match how
-- Tim bills"; the Stripe Invoicing pattern: every invoice drafted from what the engagement says, reviewed, then sent).
--
--   1. engagements.invoicing also takes:
--        'monthly_advance'  each month in advance: at the start of each month, that month's sessions at the price of a
--                           session (engagements.sessions_a_month, picked 1 to 12);
--        'instalments'      a package in instalments: the whole package (sessions_total at the price of a session)
--                           in engagements.instalments equal parts (2 to 24), one a month from the start, the first
--                           carrying any odd penny;
--        'deposit'          a deposit, then the rest: engagements.deposit_percent (1 to 99) of the package now, the
--                           rest drafted for engagements.rest_due_on (or the start, when none is given).
--      'monthly' stays the month's held sessions (in arrears), as before.
--   2. engagements.split_percent: an engagement funded by an organisation and the client together; the organisation's
--      share (1 to 99) of every invoice, the client's the rest. Each draft becomes two, one to each payer (the
--      organisation's billing contact through orgBillTo, the client's own email). Needs organisation_id.
--   3. invoices.engagement_part: which part of the engagement an invoice bills, when it bills no session ('package',
--      'deposit', 'rest', 'instalment:2', 'month:2027-01'), so each is drafted once (written by the server's one-off
--      invoice only, api/_routes/coach-billing.js). An older package invoice has none and still counts as the package.
--   4. invoice_sources.share: for a split engagement, which payer's invoice claimed the session ('organisation' or
--      'client'), so each held session is on one live invoice for each payer. 065's "one live invoice for each session"
--      index becomes one for each session and share (a session with no share, the usual, still only once).
-- Nothing changes who reads what: engagements stay the coach's own, invoices and invoice_sources keep 061's and 065's rules.
-- Safe to run twice. Needs 049, 061, 065, 098 and 101.
-- Tests: supabase/114_engagement_invoicing_ways_test.sql.
-- =============================================================================

do $$
begin
  if to_regclass('public.engagements') is null or to_regclass('public.invoice_sources') is null
     or not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'engagements' and column_name = 'invoicing') then
    raise exception '114 needs 049, 065 and 101 first.';
  end if;
end
$$;

alter table public.engagements add column if not exists sessions_a_month smallint;
alter table public.engagements add column if not exists instalments smallint;
alter table public.engagements add column if not exists deposit_percent smallint;
alter table public.engagements add column if not exists rest_due_on date;
alter table public.engagements add column if not exists split_percent smallint;
alter table public.invoices add column if not exists engagement_part text;
alter table public.invoice_sources add column if not exists share text;

do $c$
begin
  alter table public.engagements drop constraint if exists engagements_invoicing_100;
  if not exists (select 1 from pg_constraint where conname = 'engagements_invoicing_114') then
    alter table public.engagements add constraint engagements_invoicing_114
      check (invoicing is null or invoicing in ('up_front', 'monthly', 'monthly_advance', 'per_session', 'organisation', 'instalments', 'deposit'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'engagements_ways_114') then
    alter table public.engagements add constraint engagements_ways_114 check (
      (sessions_a_month is null or sessions_a_month between 1 and 12)
      and (instalments is null or instalments between 2 and 24)
      and (deposit_percent is null or deposit_percent between 1 and 99)
      and (split_percent is null or (split_percent between 1 and 99 and organisation_id is not null)));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'invoices_engagement_part_114') then
    alter table public.invoices add constraint invoices_engagement_part_114
      check (engagement_part is null or engagement_part ~ '^(package|deposit|rest|instalment:[0-9]{1,2}|month:[0-9]{4}-[0-9]{2})$');
  end if;
  if not exists (select 1 from pg_constraint where conname = 'invoice_sources_share_114') then
    alter table public.invoice_sources add constraint invoice_sources_share_114 check (share is null or share in ('organisation', 'client'));
  end if;
end
$c$;

-- One live invoice for each session, and for a split engagement one for each payer: a session already on an invoice
-- with no share is on no other; one claimed for a share is on no other of that share, nor on one with no share.
drop index if exists public.invoice_sources_session_once;
create unique index if not exists invoice_sources_session_share_once on public.invoice_sources (session_id, coalesce(share, ''))
  where session_id is not null and released_at is null;
create or replace function public.invoice_sources_share_114() returns trigger language plpgsql as $f$
begin
  if new.session_id is not null and new.released_at is null and exists (
    select 1 from public.invoice_sources s
    where s.session_id = new.session_id and s.released_at is null and s.id is distinct from new.id
      and (s.share is null or new.share is null)) then
    raise exception 'That session is on another invoice already.' using errcode = '23505';
  end if;
  return new;
end
$f$;
drop trigger if exists invoice_sources_share_114 on public.invoice_sources;
create trigger invoice_sources_share_114 before insert or update of session_id, share, released_at on public.invoice_sources
  for each row execute function public.invoice_sources_share_114();

create index if not exists invoices_engagement_part_idx on public.invoices (engagement_id, engagement_part) where engagement_id is not null;

comment on column public.engagements.invoicing is 'How the client is invoiced (101, 114): up_front, instalments, deposit, monthly (held sessions, in arrears), monthly_advance, per_session or organisation; null until chosen.';
comment on column public.engagements.sessions_a_month is 'Each month in advance (114): the sessions a month invoiced at the start of each month.';
comment on column public.engagements.instalments is 'A package in instalments (114): how many equal parts, one a month from the start.';
comment on column public.engagements.deposit_percent is 'A deposit, then the rest (114): the deposit''s share of the package, in percent.';
comment on column public.engagements.rest_due_on is 'A deposit, then the rest (114): the day the rest is drafted for (the start when null).';
comment on column public.engagements.split_percent is 'Funded by the organisation and the client together (114): the organisation''s share of every invoice, in percent.';
comment on column public.invoices.engagement_part is 'The part of the engagement a sessionless invoice bills (114), written by the server only.';
comment on column public.invoice_sources.share is 'For a split engagement, the payer whose invoice claimed the session (114).';

select public.record_migration(114, '114_engagement_invoicing_ways');

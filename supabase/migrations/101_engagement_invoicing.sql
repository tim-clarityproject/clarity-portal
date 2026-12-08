-- =============================================================================
-- 101: how an engagement is invoiced, and the invoice drawn from it (follow-up 17, items 2 and 3; Tim, 7 Dec 2026).
--
--   1. engagements.invoicing: how the client is invoiced, picked once (Add a client's set-up, or Edit engagement):
--        'up_front'      a package up front: one invoice for every session of the engagement, at its price a session;
--        'monthly'       monthly: the month's held sessions on one invoice;
--        'per_session'   per session: an invoice for each session once it's held;
--        'organisation'  billed to the organisation: the month's held sessions on one invoice to the funding
--                        organisation's billing contact.
--      Null: not chosen yet (nothing is drafted). engagements.price_minor and currency (098) are the price of a session
--      for every way, so no amount is typed twice.
--   2. invoices.engagement_id: the engagement an invoice was drafted from (written only by the server's one-off
--      invoice, api/_routes/coach-billing.js, after checking the engagement is the caller's), so a package invoiced up
--      front is never offered again. Held sessions keep 065's invoice_sources (each session once on a live invoice).
-- Nothing changes who reads what: engagements stay the coach's own, invoices keep 061's rules.
-- Safe to run twice. Needs 049, 061, 065 and 098.
-- Tests: supabase/101_engagement_invoicing_test.sql.
-- =============================================================================

do $$
begin
  if to_regclass('public.engagements') is null or to_regclass('public.invoices') is null or to_regclass('public.invoice_sources') is null then
    raise exception '101 needs 049, 061 and 065 first.';
  end if;
end
$$;

alter table public.engagements add column if not exists invoicing text;
alter table public.invoices add column if not exists engagement_id uuid references public.engagements (id) on delete set null;
create index if not exists invoices_engagement_idx on public.invoices (engagement_id) where engagement_id is not null;

do $c$
begin
  -- 114 widens this check as engagements_invoicing_114; a rerun of 101 after it leaves 114's alone.
  if not exists (select 1 from pg_constraint where conname = 'engagements_invoicing_100')
     and not exists (select 1 from pg_constraint where conname = 'engagements_invoicing_114') then
    alter table public.engagements add constraint engagements_invoicing_100
      check (invoicing is null or invoicing in ('up_front', 'monthly', 'per_session', 'organisation'));
  end if;
end
$c$;

comment on column public.engagements.invoicing is 'How the client is invoiced (101): up_front, monthly, per_session or organisation; null until chosen.';
comment on column public.invoices.engagement_id is 'The engagement this invoice was drafted from (101), written by the server only.';

select public.record_migration(101, '101_engagement_invoicing');

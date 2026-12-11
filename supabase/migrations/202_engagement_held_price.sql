-- =============================================================================
-- 202: the price a client's sessions were held at before they signed (cycle 38, money; REPORT cycle 37 For Claude 1b;
-- agreements rule 44's note).
--
-- When a client signs a package agreement, 200's step (api/_signedEngagement.js) updates their engagement to what was
-- signed, its price included. Sessions held before the agreement's start that weren't on an invoice yet are still the
-- engagement's to invoice, at the price they were held at (as Stripe bills a pending item at its own price, whatever
-- the subscription costs next). This column keeps that price and how it was invoiced, written once by the same step
-- just before it updates the engagement, so those sessions are drafted at it (engagementDrafts' held-before drafts):
--   engagements.held_before  the engagement's price and invoicing before it followed a signed agreement (an object:
--                            price_minor, price_per, invoicing, kind, currency, default_minutes, length_prices,
--                            sessions_total, sessions_a_month, extra_price_minor, instalments, deposit_percent,
--                            deposit_minor, rest_due_on, starts_on, ends_on); null: it never followed one
-- Additive. Before it runs, sessions held before a followed package's start aren't drafted (as in cycle 37); the
-- signing itself is unchanged. Safe to run twice. Needs 200.
-- Test: supabase/202_engagement_held_price_test.sql (ends 202 CHECKS PASSED).
-- =============================================================================

do $$
begin
  if not exists (select 1 from public.migration_log where name = '200_engagement_follows_signed') then
    raise exception '202 needs 200 first.';
  end if;
end
$$;

alter table public.engagements add column if not exists held_before jsonb;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'engagements_held_before_202') then
    alter table public.engagements add constraint engagements_held_before_202
      check (held_before is null or jsonb_typeof(held_before) = 'object');
  end if;
end
$$;

comment on column public.engagements.held_before is 'The engagement''s price and invoicing before it followed a signed agreement (202): sessions held before the agreement''s start are drafted at it. Null: it never followed one.';

select public.record_migration(202, '202_engagement_held_price');

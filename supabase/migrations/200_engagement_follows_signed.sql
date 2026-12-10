-- =============================================================================
-- 200: the engagement follows the agreement signed (cycle 37, money; B492; NEXT.md 10 Dec 18:22 answer 5; agreements
-- rule 44).
--
-- What's signed is what's billed (Stripe bills the price on the subscription; DocuSign's envelope is the record): when a
-- client signs a package agreement, the server (api/_signedEngagement.js, from both signing routes and the local
-- stand-in) updates their engagement to what was signed: its kind, the package's count, its price and how it's
-- invoiced. These two columns say which signed version it follows and when that was signed, so the client's page says
-- "Updated from the agreement signed Thu 10 Dec." and the engagement never drafts the package the agreement bills.
--   engagements.follows_version_id  the signed agreement version the engagement follows (null: none)
--   engagements.follows_signed_at   when the client signed it
-- Additive. Before it runs the engagement is still updated; it just can't say so, and its package is guarded only while
-- the agreement is signed (agreementBills), as before. Safe to run twice. Needs 061 and 131.
-- Test: supabase/200_engagement_follows_signed_test.sql (ends 200 CHECKS PASSED).
-- =============================================================================

do $$
begin
  if not exists (select 1 from public.migration_log where name = '131_engagement_prices') then
    raise exception '200 needs 131 first.';
  end if;
end
$$;

alter table public.engagements add column if not exists follows_version_id uuid references public.agreement_versions (id) on delete set null;
alter table public.engagements add column if not exists follows_signed_at timestamptz;
create index if not exists engagements_follows_version_idx on public.engagements (follows_version_id) where follows_version_id is not null;

-- Both or neither: a version followed always says when it was signed.
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'engagements_follows_200') then
    alter table public.engagements add constraint engagements_follows_200
      check ((follows_version_id is null) = (follows_signed_at is null) or follows_version_id is null);
  end if;
end
$$;

comment on column public.engagements.follows_version_id is 'The signed agreement version this engagement was updated from (200, B492): what''s signed is what''s billed. Null: none.';
comment on column public.engagements.follows_signed_at is 'When the client signed the version this engagement follows (200, B492), for "Updated from the agreement signed …".';

select public.record_migration(200, '200_engagement_follows_signed');

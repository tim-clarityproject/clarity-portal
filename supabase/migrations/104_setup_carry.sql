-- =============================================================================
-- 104: the set-up carries through (cycle 3, C-setup; Claude's ruling of 7 Dec, 20:35, on F16.3, F17.2 and F17.3).
--
--   1. agreements.engagement_id: the engagement an agreement was made from. New agreement on a client's page is
--      made from their engagement (its kind, length, currency, who pays and the client's time zone), so the engagement
--      and the agreement are one piece of coaching, never two records to keep in step. Null for an agreement made
--      before 104, an organisation's own agreement, or a client with no engagement yet.
--   2. client_profiles.cc_email: one more address copied on the emails to the client (an assistant's; Gmail's Cc):
--      session notices and invoices. Never a sign-in address, never shown to the client as theirs.
-- Who reads and writes what is unchanged: both columns live on rows the coach already owns (049, 061).
-- Safe to run twice. Needs 049, 061 and 098.
-- Tests: supabase/104_setup_carry_test.sql.
-- =============================================================================

do $$
begin
  if to_regclass('public.engagements') is null or to_regclass('public.agreements') is null or to_regclass('public.client_profiles') is null then
    raise exception '104 needs 049 and 061 first.';
  end if;
end
$$;

alter table public.agreements add column if not exists engagement_id uuid references public.engagements (id) on delete set null;
create index if not exists agreements_engagement_idx on public.agreements (engagement_id) where engagement_id is not null;

alter table public.client_profiles add column if not exists cc_email text;

do $c$
begin
  if not exists (select 1 from pg_constraint where conname = 'client_profiles_cc_email_104') then
    alter table public.client_profiles add constraint client_profiles_cc_email_104
      check (cc_email is null or (char_length(cc_email) <= 320 and cc_email ~ '^[^\s@<>",;]+@[^\s@<>",;]+\.[^\s@<>",;]+$'));
  end if;
end
$c$;

comment on column public.agreements.engagement_id is 'The engagement this agreement was made from (104): the same piece of coaching.';
comment on column public.client_profiles.cc_email is 'One more address copied on emails to the client, such as an assistant''s (104).';

select public.record_migration(104, '104_setup_carry');

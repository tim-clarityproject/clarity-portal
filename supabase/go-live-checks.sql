-- =============================================================================
-- go-live-checks.sql (go-live rehearsal, 3 Dec)
--
-- WHAT IT DOES
--   Reads only: it changes nothing, so it is safe on live at any time. One row per thing the go-live run sheet's
--   steps 14 to 31 promise once the migrations have run (the cron jobs, 082's trigger, 085's table, and so on),
--   with what it should be, what it is, and a verdict: "ok", or "LOOK" when they differ.
--   Run it after the migrations (part2 of scripts/go-live-migrate.sh). Before them it stops with "relation ... does
--   not exist", which is expected and changes nothing.
--
-- HOW TO RUN
--   Terminal: bash scripts/go-live-migrate.sh checks
--   or Supabase, the project, SQL Editor, New query: paste this whole file and press Run.
-- =============================================================================
with
q (n, what, wanted, query) as (values
  (1, 'migration_log lists 025 to 092 (no 067) as ran', '67',
   'select count(*)::text as v from public.migration_log where number between 25 and 92 and status = ''ran'''),
  (2, 'the owner coach (step 14a)', '1',
   'select count(*)::text as v from public.coaches where role = ''owner'' and active'),
  (3, 'cron job clarity-reminders (058)', '*/15 * * * *',
   'select coalesce(max(schedule), ''missing'') as v from cron.job where jobname = ''clarity-reminders'''),
  (4, 'cron job clarity-billing-nightly (061)', '15 3 * * *',
   'select coalesce(max(schedule), ''missing'') as v from cron.job where jobname = ''clarity-billing-nightly'''),
  (5, 'cron job clarity-cleanups (081)', '40 3 * * *',
   'select coalesce(max(schedule), ''missing'') as v from cron.job where jobname = ''clarity-cleanups'''),
  (6, 'cron job clarity-data-exports (083)', '40 3 * * *',
   'select coalesce(max(schedule), ''missing'') as v from cron.job where jobname = ''clarity-data-exports'''),
  (7, 'cron job clarity-partner-agreements (092)', '50 3 * * *',
   'select coalesce(max(schedule), ''missing'') as v from cron.job where jobname = ''clarity-partner-agreements'''),
  (8, '082''s trigger account_deleting_082', '1',
   'select count(*)::text as v from pg_trigger where tgname = ''account_deleting_082'''),
  (9, '084''s two functions', '2',
   'select count(*)::text as v from pg_proc where proname in (''old_plans_preview'', ''old_plans_convert'') and pronamespace = ''public''::regnamespace'),
  (10, '085: portal_customers and my_portal_level', 'true',
   'select (to_regclass(''public.portal_customers'') is not null and exists (select 1 from pg_proc where proname = ''my_portal_level''))::text as v'),
  (11, '086: agreement_versions.health_consent and no_recording', '2',
   'select count(*)::text as v from information_schema.columns where table_schema = ''public'' and table_name = ''agreement_versions'' and column_name in (''health_consent'', ''no_recording'')'),
  (12, '088: complaint_sends', 'true',
   'select (to_regclass(''public.complaint_sends'') is not null)::text as v'),
  (13, '089: agreement_versions_signed_user_id_fkey gone', '0',
   'select count(*)::text as v from pg_constraint where conname = ''agreement_versions_signed_user_id_fkey'''),
  (14, '090: portal_existing_accounts and keep_everything_for_accounts_before', 'true',
   'select (to_regclass(''public.portal_existing_accounts'') is not null and exists (select 1 from pg_proc where proname = ''keep_everything_for_accounts_before''))::text as v'),
  (15, '091: partner links kept private', '0',
   'select count(*)::text as v from public.alignment_sessions where partner_owned and not shared_with_coach'),
  (16, '092: partner agreement version 1', '1',
   'select count(*)::text as v from public.partner_agreement_versions where version = 1')
),
found as (
  select q.n, q.what, q.wanted,
         case
           when q.query like '%cron.job%' and to_regclass('cron.job') is null then 'pg_cron is off'
           else coalesce((xpath('/table/row/v/text()', query_to_xml(q.query, false, false, '')))[1]::text, 'nothing')
         end as found
    from q
)
select n as "#", what as "check", wanted, found, case when found = wanted then 'ok' else 'LOOK' end as verdict
  from found
 order by n;

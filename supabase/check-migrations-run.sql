-- =============================================================================
-- check-migrations-run.sql (Friday pack 2, part 4; 2 Dec)
--
-- WHAT IT DOES
--   Reads only: it changes nothing and makes nothing, so it is safe on any database, the live one included.
--   One list, one row per migration:
--     * every migration recorded in public.migration_log (025 on), with how it was recorded;
--     * for 021, 033 and 058 to 082, a check of something that migration makes (a table, a column, a function, a
--       scheduled job, a row), so a migration that ran without being recorded, or was recorded but is missing, shows.
--
-- HOW TO RUN
--   Supabase, the project, SQL Editor, New query: paste this whole file and press Run. Read the "verdict" column:
--     ran                    recorded and its part is there
--     ran (recorded)         recorded; nothing extra to check for it
--     ran, NOT RECORDED      its part is there but migration_log doesn't list it (run the migration's last line)
--     MISSING                not recorded and its part isn't there: it hasn't run
--     RECORDED BUT MISSING   recorded, but its part isn't there: tell Claude
--     not recorded           listed in migration_log as not run, with nothing extra to check
--     listed, not checked    one of the early migrations 025 listed without knowing; nothing extra to check
--     ran (021 never records itself)  021 is a one-off fix with no record line; its result is there
-- =============================================================================
with checks (number, name, what, query) as (values
  (21, '021_restore_terms_accepted_from_signup', 'nobody whose sign-up accepted the terms is left unaccepted',
   'select (count(*) = 0)::int as n from public.profiles p join auth.users u on u.id = p.id where p.terms_accepted is distinct from true and (u.raw_user_meta_data ->> ''terms_accepted'') = ''true'''),
  (33, '033_pulse_wellbeing_seat_standard', 'table org_wellbeing_switches',
   'select (to_regclass(''public.org_wellbeing_switches'') is not null)::int as n'),
  (58, '058_reminder_schedule', 'function run_reminder_jobs, and the job clarity-reminders where pg_cron is on',
   'select (exists (select 1 from pg_proc where proname = ''run_reminder_jobs'' and pronamespace = ''public''::regnamespace))::int as n'),
  (59, '059_run8_additions', 'table coach_google_calendars',
   'select (to_regclass(''public.coach_google_calendars'') is not null)::int as n'),
  (60, '060_coach_first_screen', 'function coach_first_screen',
   'select (exists (select 1 from pg_proc where proname = ''coach_first_screen'' and pronamespace = ''public''::regnamespace))::int as n'),
  (61, '061_agreements_and_invoices', 'tables agreements, invoices, signatures',
   'select (to_regclass(''public.agreements'') is not null and to_regclass(''public.invoices'') is not null and to_regclass(''public.signatures'') is not null)::int as n'),
  (62, '062_finances', 'table finance_settings, column payments.profile_id',
   'select (to_regclass(''public.finance_settings'') is not null and exists (select 1 from information_schema.columns where table_schema = ''public'' and table_name = ''payments'' and column_name = ''profile_id''))::int as n'),
  (63, '063_coach_first_screen_lean', 'function coach_first_screen_lean',
   'select (exists (select 1 from pg_proc where proname = ''coach_first_screen_lean'' and pronamespace = ''public''::regnamespace))::int as n'),
  (64, '064_followup_5', 'tables portal_invite_links, agreement_signed_pdfs',
   'select (to_regclass(''public.portal_invite_links'') is not null and to_regclass(''public.agreement_signed_pdfs'') is not null)::int as n'),
  (65, '065_agreements_engine', 'table agreement_clause_standards, column agreements.agreement_kind',
   'select (to_regclass(''public.agreement_clause_standards'') is not null and exists (select 1 from information_schema.columns where table_schema = ''public'' and table_name = ''agreements'' and column_name = ''agreement_kind''))::int as n'),
  (66, '066_discovery_call', 'function coach_call_types_start',
   'select (exists (select 1 from pg_proc where proname = ''coach_call_types_start'' and pronamespace = ''public''::regnamespace))::int as n'),
  (68, '068_business_details', 'column finance_settings.company_name',
   'select (exists (select 1 from information_schema.columns where table_schema = ''public'' and table_name = ''finance_settings'' and column_name = ''company_name''))::int as n'),
  (69, '069_debrief_scaling', 'column weekly_debriefs.week_rating',
   'select (exists (select 1 from information_schema.columns where table_schema = ''public'' and table_name = ''weekly_debriefs'' and column_name = ''week_rating''))::int as n'),
  (70, '070_peak_next_chance', 'column peak_reviews.next_chance',
   'select (exists (select 1 from information_schema.columns where table_schema = ''public'' and table_name = ''peak_reviews'' and column_name = ''next_chance''))::int as n'),
  (71, '071_life_balance_answers', 'tool_answers takes ''life_balance''',
   'select (exists (select 1 from pg_constraint where conrelid = to_regclass(''public.tool_answers'') and contype = ''c'' and pg_get_constraintdef(oid) like ''%life_balance%''))::int as n'),
  (72, '072_agreement_client_view_dates', 'function _agreement_client_view',
   'select (exists (select 1 from pg_proc where proname = ''_agreement_client_view'' and pronamespace = ''public''::regnamespace))::int as n'),
  (73, '073_one_click_links', 'table one_click_links',
   'select (to_regclass(''public.one_click_links'') is not null)::int as n'),
  (74, '074_stripe_invoice_numbers', 'column invoices.stripe_number',
   'select (exists (select 1 from information_schema.columns where table_schema = ''public'' and table_name = ''invoices'' and column_name = ''stripe_number''))::int as n'),
  (75, '075_health_check_partners', 'column alignment_sessions.partner_owned',
   'select (exists (select 1 from information_schema.columns where table_schema = ''public'' and table_name = ''alignment_sessions'' and column_name = ''partner_owned''))::int as n'),
  (76, '076_partner_off_links', 'function _alignment_partner_off',
   'select (exists (select 1 from pg_proc where proname = ''_alignment_partner_off'' and pronamespace = ''public''::regnamespace))::int as n'),
  (77, '077_search_meaning', 'table search_vectors',
   'select (to_regclass(''public.search_vectors'') is not null)::int as n'),
  (78, '078_guest_links_any_tool', 'column guest_links.profile_id, function guest_link_make',
   'select (exists (select 1 from information_schema.columns where table_schema = ''public'' and table_name = ''guest_links'' and column_name = ''profile_id'') and exists (select 1 from pg_proc where proname = ''guest_link_make'' and pronamespace = ''public''::regnamespace))::int as n'),
  (79, '079_prepare_conversation_guest', 'Prepare for a difficult conversation switched on as a guest tool',
   'select (to_regclass(''public.guest_tools'') is not null and exists (select 1 from public.guest_tools where tool = ''prepare-conversation'' and active))::int as n'),
  (80, '080_fathom_summaries', 'table fathom_recordings, column coach_sessions.summary_ready_at',
   'select (to_regclass(''public.fathom_recordings'') is not null and exists (select 1 from information_schema.columns where table_schema = ''public'' and table_name = ''coach_sessions'' and column_name = ''summary_ready_at''))::int as n'),
  (81, '081_two_year_cleanups', 'column alignment_sessions.last_visit_at, function run_cleanups',
   'select (exists (select 1 from information_schema.columns where table_schema = ''public'' and table_name = ''alignment_sessions'' and column_name = ''last_visit_at'') and exists (select 1 from pg_proc where proname = ''run_cleanups'' and pronamespace = ''public''::regnamespace))::int as n'),
  (82, '082_account_deletion', 'table storage_purge_queue, column client_profiles.account_deleted_at',
   'select (to_regclass(''public.storage_purge_queue'') is not null and exists (select 1 from information_schema.columns where table_schema = ''public'' and table_name = ''client_profiles'' and column_name = ''account_deleted_at''))::int as n'),
  (83, '083_data_exports', 'table data_exports',
   'select (to_regclass(''public.data_exports'') is not null)::int as n'),
  (84, '084_old_plans_to_versions', 'functions old_plans_preview and old_plans_convert',
   'select (exists (select 1 from pg_proc where proname = ''old_plans_preview'' and pronamespace = ''public''::regnamespace) and exists (select 1 from pg_proc where proname = ''old_plans_convert'' and pronamespace = ''public''::regnamespace))::int as n'),
  (85, '085_paid_plans', 'table portal_customers, function my_portal_level',
   'select (to_regclass(''public.portal_customers'') is not null and exists (select 1 from pg_proc where proname = ''my_portal_level'' and pronamespace = ''public''::regnamespace))::int as n'),
  (86, '086_signing_choices', 'column agreement_versions.health_consent, link_sign''s two choices',
   'select (exists (select 1 from information_schema.columns where table_schema = ''public'' and table_name = ''agreement_versions'' and column_name = ''health_consent'') and to_regprocedure(''public.link_sign(text,text,text,text,text,boolean,text,boolean,boolean)'') is not null)::int as n'),
  (87, '087_tax_year_and_leads', 'table money_records_kept, function leads_purge_old',
   'select (to_regclass(''public.money_records_kept'') is not null and exists (select 1 from pg_proc where proname = ''leads_purge_old'' and pronamespace = ''public''::regnamespace))::int as n'),
  (88, '088_complaint_sends', 'table complaint_sends',
   'select (to_regclass(''public.complaint_sends'') is not null)::int as n'),
  (89, '089_breakit_fixes', 'agreement_versions.signed_user_id has no foreign key',
   'select (not exists (select 1 from pg_constraint where conrelid = ''public.agreement_versions''::regclass and contype = ''f'' and pg_get_constraintdef(oid) like ''%(signed_user_id)%''))::int as n'),
  (90, '090_existing_accounts_keep_everything', 'table portal_existing_accounts, function keep_everything_for_accounts_before',
   'select (to_regclass(''public.portal_existing_accounts'') is not null and exists (select 1 from pg_proc where proname = ''keep_everything_for_accounts_before'' and pronamespace = ''public''::regnamespace))::int as n'),
  (91, '091_partner_answers_always', 'trigger alignment_partner_shared_091 on alignment_sessions',
   'select (exists (select 1 from pg_trigger where tgname = ''alignment_partner_shared_091'' and tgrelid = ''public.alignment_sessions''::regclass))::int as n'),
  (92, '092_partner_agreement', 'tables partner_details, partner_agreement_versions (version 1), partner_agreement_signatures; partner_code_ok asks for the signature',
   'select (to_regclass(''public.partner_agreement_signatures'') is not null and exists (select 1 from public.partner_agreement_versions where version = 1) and exists (select 1 from pg_proc where proname = ''_partner_session_ok'' and pronamespace = ''public''::regnamespace))::int as n')
),
-- A query only runs when the tables it reads are there (query_to_xml runs it from its text), so a missing table is
-- "not there", never an error. (79 reads guest_tools, 89 agreement_versions, 92 partner_agreement_versions, 021
-- profiles and auth.users.)
found as (
  select c.number, c.name, c.what,
    case when c.number = 79 and to_regclass('public.guest_tools') is null then false
         when c.number = 71 and to_regclass('public.tool_answers') is null then false
         -- 089 and 092 read tables made by 065 and 092: before those, "not there" (the go-live rehearsal, 3 Dec: on
         -- live as it is today this file stopped with "relation public.agreement_versions does not exist").
         when c.number = 89 and to_regclass('public.agreement_versions') is null then false
         when c.number = 92 and to_regclass('public.partner_agreement_versions') is null then false
         else (xpath('/table/row/n/text()', query_to_xml(c.query, false, false, '')))[1]::text = '1'
    end as there
  from checks c
),
recorded as (
  select number, name, status, run_at
  from json_to_recordset(
    case when to_regclass('public.migration_log') is null then '[]'::json
         else (xpath('/table/row/j/text()', query_to_xml('select coalesce(json_agg(json_build_object(''number'', number, ''name'', name, ''status'', status, ''run_at'', run_at)), ''[]'') as j from public.migration_log', false, false, '')))[1]::text::json
    end) as m(number integer, name text, status text, run_at timestamptz)
),
-- The scheduled jobs, where pg_cron is on.
jobs as (
  select (xpath('/table/row/names/text()',
           query_to_xml(case when to_regclass('cron.job') is null then 'select null::text as names'
                             else 'select string_agg(jobname, '', '' order by jobname) as names from cron.job where jobname like ''clarity-%''' end,
                        false, false, '')))[1]::text as names
)
select
  lpad(coalesce(r.number, f.number)::text, 3, '0') as migration,
  coalesce(f.name, r.name) as name,
  coalesce(r.status, 'not in the log') as recorded,
  to_char(r.run_at, 'YYYY-MM-DD HH24:MI') as recorded_at,
  coalesce(f.what, '') as checked,
  case when f.there is null then '' when f.there then 'yes' else 'no' end as found,
  case
    when f.number = 21 and f.there then 'ran (021 never records itself)'
    when f.there is null and r.status = 'ran' then 'ran (recorded)'
    when f.there is null and r.status = 'not checked' then 'listed, not checked (from before 025)'
    when f.there is null then 'not recorded'
    when f.there and r.status = 'ran' then 'ran'
    when f.there then 'ran, NOT RECORDED'
    when r.status = 'ran' then 'RECORDED BUT MISSING'
    else 'MISSING'
  end as verdict
from recorded r
full join found f on f.number = r.number
union all
select 'job', 'pg_cron jobs', '', '', 'clarity-reminders (058), clarity-billing-nightly (061), clarity-cleanups (081)',
       coalesce((select names from jobs), 'none'),
       case when to_regclass('cron.job') is null then 'pg_cron is off' else 'see found' end
order by 1;

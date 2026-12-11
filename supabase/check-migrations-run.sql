-- =============================================================================
-- check-migrations-run.sql (Friday pack 2, part 4; 2 Dec)
--
-- WHAT IT DOES
--   Reads only: it changes nothing and makes nothing, so it is safe on any database, the live one included.
--   One list, one row per migration:
--     * every migration recorded in public.migration_log (025 on), with how it was recorded;
--     * for 021, 033 and 058 to 092, a check of something that migration makes (a table, a column, a function, a
--       scheduled job, a row), so a migration that ran without being recorded, or was recorded but is missing, shows;
--     * from 093 on (cycle 32; NEXT.md 10 Dec 00:22, "On MERGE-READY.md" 1), every migration in the repo, each with the
--       first thing it makes where it makes something new (scripts/make-migration-checks.mjs writes these rows), so
--       one that hasn't run shows as MISSING even when migration_log doesn't list it at all.
--
-- HOW TO RUN
--   Supabase, the project, SQL Editor, New query: paste this whole file and press Run. Read the "verdict" column:
--     ran                    recorded and its part is there
--     ran (recorded)         recorded; nothing extra to check for it
--     ran, NOT RECORDED      its part is there but migration_log doesn't list it (run the migration's last line)
--     MISSING                not recorded and its part isn't there: it hasn't run
--     MISSING (not in the log)  093 on, with nothing extra to check: migration_log doesn't list it, so it hasn't run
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
  -- BEGIN 093 onwards: made by scripts/make-migration-checks.mjs (node scripts/make-migration-checks.mjs --write)
  ,(94, '094_coach_health_checks_and_contact_email', 'function coach_hc_create',
   'select (exists (select 1 from pg_proc where proname = ''coach_hc_create'' and pronamespace = ''public''::regnamespace))::int as n')
  ,(95, '095_session_notices', 'table coach_session_notices',
   'select (to_regclass(''public.coach_session_notices'') is not null)::int as n')
  ,(96, '096_split_working_hours', 'nothing extra to check (it makes earlier things again)',
   null)
  ,(97, '097_stripe_history', 'column client_profiles.stripe_customer_id',
   'select (exists (select 1 from information_schema.columns where table_schema = ''public'' and table_name = ''client_profiles'' and column_name = ''stripe_customer_id''))::int as n')
  ,(98, '098_places_engagements_organisations', 'column client_profiles.time_zone_place',
   'select (exists (select 1 from information_schema.columns where table_schema = ''public'' and table_name = ''client_profiles'' and column_name = ''time_zone_place''))::int as n')
  ,(99, '099_cutoff_open_week_and_portal_alerts', 'function _cal_cutoff_hours',
   'select (exists (select 1 from pg_proc where proname = ''_cal_cutoff_hours'' and pronamespace = ''public''::regnamespace))::int as n')
  ,(100, '100_app_errors', 'table app_errors',
   'select (to_regclass(''public.app_errors'') is not null)::int as n')
  ,(101, '101_engagement_invoicing', 'column engagements.invoicing',
   'select (exists (select 1 from information_schema.columns where table_schema = ''public'' and table_name = ''engagements'' and column_name = ''invoicing''))::int as n')
  ,(102, '102_coach_todos_todoist', 'column coach_todos.priority',
   'select (exists (select 1 from information_schema.columns where table_schema = ''public'' and table_name = ''coach_todos'' and column_name = ''priority''))::int as n')
  ,(103, '103_per_session_booking', 'function my_booking_state',
   'select (exists (select 1 from pg_proc where proname = ''my_booking_state'' and pronamespace = ''public''::regnamespace))::int as n')
  ,(104, '104_setup_carry', 'column client_profiles.cc_email',
   'select (exists (select 1 from information_schema.columns where table_schema = ''public'' and table_name = ''client_profiles'' and column_name = ''cc_email''))::int as n')
  ,(105, '105_invoiced_from', 'column engagements.invoiced_from',
   'select (exists (select 1 from information_schema.columns where table_schema = ''public'' and table_name = ''engagements'' and column_name = ''invoiced_from''))::int as n')
  ,(106, '106_workshop_and_poll_notices', 'table coach_invite_notices',
   'select (to_regclass(''public.coach_invite_notices'') is not null)::int as n')
  ,(107, '107_todo_day_and_time', 'column todos.planned_on',
   'select (exists (select 1 from information_schema.columns where table_schema = ''public'' and table_name = ''todos'' and column_name = ''planned_on''))::int as n')
  ,(111, '111_credit_note_before_settling', 'column invoices.lowered_minor',
   'select (exists (select 1 from information_schema.columns where table_schema = ''public'' and table_name = ''invoices'' and column_name = ''lowered_minor''))::int as n')
  ,(112, '112_draft_invoice_note', 'column invoices.note',
   'select (exists (select 1 from information_schema.columns where table_schema = ''public'' and table_name = ''invoices'' and column_name = ''note''))::int as n')
  ,(114, '114_engagement_invoicing_ways', 'column engagements.sessions_a_month',
   'select (exists (select 1 from information_schema.columns where table_schema = ''public'' and table_name = ''engagements'' and column_name = ''sessions_a_month''))::int as n')
  ,(116, '116_send_a_tool_to_people', 'column guest_links.network_person_id',
   'select (exists (select 1 from information_schema.columns where table_schema = ''public'' and table_name = ''guest_links'' and column_name = ''network_person_id''))::int as n')
  ,(118, '118_engagement_lengths_and_place', 'column engagements.session_lengths',
   'select (exists (select 1 from information_schema.columns where table_schema = ''public'' and table_name = ''engagements'' and column_name = ''session_lengths''))::int as n')
  ,(123, '123_invite_emailed', 'column client_profiles.invite_emailed_at',
   'select (exists (select 1 from information_schema.columns where table_schema = ''public'' and table_name = ''client_profiles'' and column_name = ''invite_emailed_at''))::int as n')
  ,(125, '125_link_notices_and_top_ups', 'nothing extra to check (it makes earlier things again)',
   null)
  ,(126, '126_org_asks_link', 'function _org_name_key',
   'select (exists (select 1 from pg_proc where proname = ''_org_name_key'' and pronamespace = ''public''::regnamespace))::int as n')
  ,(127, '127_settle_on_the_server', 'column invoices.settle_pending',
   'select (exists (select 1 from information_schema.columns where table_schema = ''public'' and table_name = ''invoices'' and column_name = ''settle_pending''))::int as n')
  ,(128, '128_refund_and_credit_note_ids', 'column credit_notes.stripe_refund_id',
   'select (exists (select 1 from information_schema.columns where table_schema = ''public'' and table_name = ''credit_notes'' and column_name = ''stripe_refund_id''))::int as n')
  ,(130, '130_who_calls', 'column engagements.who_calls',
   'select (exists (select 1 from information_schema.columns where table_schema = ''public'' and table_name = ''engagements'' and column_name = ''who_calls''))::int as n')
  ,(131, '131_engagement_prices', 'column engagements.price_per',
   'select (exists (select 1 from information_schema.columns where table_schema = ''public'' and table_name = ''engagements'' and column_name = ''price_per''))::int as n')
  ,(132, '132_health_check_link_emailed', 'column alignment_sessions.link_emailed_at',
   'select (exists (select 1 from information_schema.columns where table_schema = ''public'' and table_name = ''alignment_sessions'' and column_name = ''link_emailed_at''))::int as n')
  ,(133, '133_objective_progress_from_start', 'nothing extra to check (it makes earlier things again)',
   null)
  ,(134, '134_todos_without_strategy', 'nothing extra to check (it makes earlier things again)',
   null)
  ,(135, '135_workshop_paste_confirm', 'column workshop_attendees.confirm',
   'select (exists (select 1 from information_schema.columns where table_schema = ''public'' and table_name = ''workshop_attendees'' and column_name = ''confirm''))::int as n')
  ,(136, '136_lead_quote', 'column coach_leads.quote_profile_id',
   'select (exists (select 1 from information_schema.columns where table_schema = ''public'' and table_name = ''coach_leads'' and column_name = ''quote_profile_id''))::int as n')
  ,(137, '137_app_day', 'function app_day_rollover_hour',
   'select (exists (select 1 from pg_proc where proname = ''app_day_rollover_hour'' and pronamespace = ''public''::regnamespace))::int as n')
  ,(138, '138_lead_person_and_call_booked', 'column coach_leads.first_name',
   'select (exists (select 1 from information_schema.columns where table_schema = ''public'' and table_name = ''coach_leads'' and column_name = ''first_name''))::int as n')
  ,(140, '140_booking_price', 'function _engagement_session_price',
   'select (exists (select 1 from pg_proc where proname = ''_engagement_session_price'' and pronamespace = ''public''::regnamespace))::int as n')
  ,(142, '142_my_coach_email', 'function my_coach_email',
   'select (exists (select 1 from pg_proc where proname = ''my_coach_email'' and pronamespace = ''public''::regnamespace))::int as n')
  ,(146, '146_outgoings_business_or_me', 'column finance_outgoings.paid_by',
   'select (exists (select 1 from information_schema.columns where table_schema = ''public'' and table_name = ''finance_outgoings'' and column_name = ''paid_by''))::int as n')
  ,(147, '147_fathom_choose_client', 'table fathom_match_rules',
   'select (to_regclass(''public.fathom_match_rules'') is not null)::int as n')
  ,(148, '148_opening_round_and_lead_signs', 'function coach_opening',
   'select (exists (select 1 from pg_proc where proname = ''coach_opening'' and pronamespace = ''public''::regnamespace))::int as n')
  ,(149, '149_session_length_prices_and_rates', 'column engagements.length_prices',
   'select (exists (select 1 from information_schema.columns where table_schema = ''public'' and table_name = ''engagements'' and column_name = ''length_prices''))::int as n')
  ,(150, '150_guest_coach_contact', 'function _guest_claim_steps',
   'select (exists (select 1 from pg_proc where proname = ''_guest_claim_steps'' and pronamespace = ''public''::regnamespace))::int as n')
  ,(151, '151_recovery_codes_one_pending_set', 'table coach_recovery_pending',
   'select (to_regclass(''public.coach_recovery_pending'') is not null)::int as n')
  ,(152, '152_engagement_kinds', 'column engagements.pro_bono',
   'select (exists (select 1 from information_schema.columns where table_schema = ''public'' and table_name = ''engagements'' and column_name = ''pro_bono''))::int as n')
  ,(154, '154_guest_first_name_poll_zone', 'nothing extra to check (it makes earlier things again)',
   null)
  ,(155, '155_admin_clients_agreement_waits', 'nothing extra to check (it makes earlier things again)',
   null)
  ,(156, '156_coach_ended_links', 'nothing extra to check (it makes earlier things again)',
   null)
  ,(158, '158_date_hours_and_offered_times', 'column coach_booking_links.offered',
   'select (exists (select 1 from information_schema.columns where table_schema = ''public'' and table_name = ''coach_booking_links'' and column_name = ''offered''))::int as n')
  ,(159, '159_outgoing_currency', 'column finance_outgoings.paid_minor',
   'select (exists (select 1 from information_schema.columns where table_schema = ''public'' and table_name = ''finance_outgoings'' and column_name = ''paid_minor''))::int as n')
  ,(162, '162_invite_preview', 'function invite_preview',
   'select (exists (select 1 from pg_proc where proname = ''invite_preview'' and pronamespace = ''public''::regnamespace))::int as n')
  ,(163, '163_app_day_own_zone', 'function person_zone',
   'select (exists (select 1 from pg_proc where proname = ''person_zone'' and pronamespace = ''public''::regnamespace))::int as n')
  ,(164, '164_fathom_extra_emails', 'column client_profiles.fathom_emails',
   'select (exists (select 1 from information_schema.columns where table_schema = ''public'' and table_name = ''client_profiles'' and column_name = ''fathom_emails''))::int as n')
  ,(165, '165_coach_email_and_poll_zone', 'function poll_zone',
   'select (exists (select 1 from pg_proc where proname = ''poll_zone'' and pronamespace = ''public''::regnamespace))::int as n')
  ,(166, '166_guest_steps_on_their_day', 'function _guest_claim_day_ok',
   'select (exists (select 1 from pg_proc where proname = ''_guest_claim_day_ok'' and pronamespace = ''public''::regnamespace))::int as n')
  ,(167, '167_workshop_busy', 'nothing extra to check (it makes earlier things again)',
   null)
  ,(168, '168_fathom_remember_only_when_asked', 'function _fathom_forget_coach_own',
   'select (exists (select 1 from pg_proc where proname = ''_fathom_forget_coach_own'' and pronamespace = ''public''::regnamespace))::int as n')
  ,(169, '169_health_check_link_30_days', 'function _alignment_link_over',
   'select (exists (select 1 from pg_proc where proname = ''_alignment_link_over'' and pronamespace = ''public''::regnamespace))::int as n')
  ,(170, '170_organisation_currency_from_billing', 'function _org_billing_currency',
   'select (exists (select 1 from pg_proc where proname = ''_org_billing_currency'' and pronamespace = ''public''::regnamespace))::int as n')
  ,(171, '171_travel_zone', 'column client_profiles.travel_zone',
   'select (exists (select 1 from information_schema.columns where table_schema = ''public'' and table_name = ''client_profiles'' and column_name = ''travel_zone''))::int as n')
  ,(172, '172_withdrawn_agreement_link', 'function link_withdrawn',
   'select (exists (select 1 from pg_proc where proname = ''link_withdrawn'' and pronamespace = ''public''::regnamespace))::int as n')
  ,(173, '173_workshop_place_cancel', 'column workshop_attendees.coach_cancelled_at',
   'select (exists (select 1 from information_schema.columns where table_schema = ''public'' and table_name = ''workshop_attendees'' and column_name = ''coach_cancelled_at''))::int as n')
  ,(174, '174_reminder_send_log', 'column invoice_reminders.sends',
   'select (exists (select 1 from information_schema.columns where table_schema = ''public'' and table_name = ''invoice_reminders'' and column_name = ''sends''))::int as n')
  ,(175, '175_straight_in_tool_links', 'table coach_tool_links',
   'select (to_regclass(''public.coach_tool_links'') is not null)::int as n')
  ,(176, '176_engagement_left_agreement', 'column engagements.left_agreement_id',
   'select (exists (select 1 from information_schema.columns where table_schema = ''public'' and table_name = ''engagements'' and column_name = ''left_agreement_id''))::int as n')
  ,(179, '179_health_check_link_send_again', 'function hc_link_send_again',
   'select (exists (select 1 from pg_proc where proname = ''hc_link_send_again'' and pronamespace = ''public''::regnamespace))::int as n')
  ,(180, '180_agreement_signer_link_kept', 'column sponsor_sign_links.token',
   'select (exists (select 1 from information_schema.columns where table_schema = ''public'' and table_name = ''sponsor_sign_links'' and column_name = ''token''))::int as n')
  ,(181, '181_fathom_forget_on_email_change', 'function fathom_forget_on_sign_in_email',
   'select (exists (select 1 from pg_proc where proname = ''fathom_forget_on_sign_in_email'' and pronamespace = ''public''::regnamespace))::int as n')
  ,(182, '182_org_invoices_six_years', 'table org_invoices_kept',
   'select (to_regclass(''public.org_invoices_kept'') is not null)::int as n')
  ,(183, '183_guest_prepare_when_time', 'nothing extra to check (it makes earlier things again)',
   null)
  ,(184, '184_lead_link_by_id', 'column coach_booking_links.lead_id',
   'select (exists (select 1 from information_schema.columns where table_schema = ''public'' and table_name = ''coach_booking_links'' and column_name = ''lead_id''))::int as n')
  ,(185, '185_booking_hours_zone', 'function _cal_hours_zone',
   'select (exists (select 1 from pg_proc where proname = ''_cal_hours_zone'' and pronamespace = ''public''::regnamespace))::int as n')
  ,(186, '186_straight_in_health_check', 'column coach_tool_links.client_id',
   'select (exists (select 1 from information_schema.columns where table_schema = ''public'' and table_name = ''coach_tool_links'' and column_name = ''client_id''))::int as n')
  ,(187, '187_claim_files_commits', 'nothing extra to check (it makes earlier things again)',
   null)
  ,(188, '188_client_zone_fallback', '_link_row falls back to _cal_hours_zone',
   'select coalesce(pg_get_functiondef(to_regprocedure(''public._link_row(text)'')) like ''%_cal_hours_zone%'', false)::int as n')
  ,(189, '189_client_currency', 'column client_profiles.currency',
   'select (exists (select 1 from information_schema.columns where table_schema = ''public'' and table_name = ''client_profiles'' and column_name = ''currency''))::int as n')
  ,(191, '191_claim_files_health_check_step', 'nothing extra to check (it makes earlier things again)',
   null)
  ,(192, '192_paid_alert_new_money_only', 'the paid alert skips stripe_history rows',
   'select coalesce(pg_get_functiondef(to_regprocedure(''public._invoice_paid_note_099()'')) like ''%stripe_history%'', false)::int as n')
  ,(193, '193_calls_a_day', 'function _cal_day_cap',
   'select (exists (select 1 from pg_proc where proname = ''_cal_day_cap'' and pronamespace = ''public''::regnamespace))::int as n')
  ,(194, '194_undo_takes_back_cancel_notice', 'function coach_withdraw_call_notices',
   'select (exists (select 1 from pg_proc where proname = ''coach_withdraw_call_notices'' and pronamespace = ''public''::regnamespace))::int as n')
  ,(195, '195_no_client_booking_in_a_pause', 'function _client_pause_on',
   'select (exists (select 1 from pg_proc where proname = ''_client_pause_on'' and pronamespace = ''public''::regnamespace))::int as n')
  ,(196, '196_funded_workshop_day', 'function _funded_oneoff',
   'select (exists (select 1 from pg_proc where proname = ''_funded_oneoff'' and pronamespace = ''public''::regnamespace))::int as n')
  ,(197, '197_week_of_todos_and_return_account', 'column todos.planned_week_of',
   'select (exists (select 1 from information_schema.columns where table_schema = ''public'' and table_name = ''todos'' and column_name = ''planned_week_of''))::int as n')
  ,(198, '198_no_client_move_into_a_pause', 'function link_pause',
   'select (exists (select 1 from pg_proc where proname = ''link_pause'' and pronamespace = ''public''::regnamespace))::int as n')
  ,(199, '199_move_shows_own_time', 'function my_move_times',
   'select (exists (select 1 from pg_proc where proname = ''my_move_times'' and pronamespace = ''public''::regnamespace))::int as n')
  ,(200, '200_engagement_follows_signed', 'column engagements.follows_version_id',
   'select (exists (select 1 from information_schema.columns where table_schema = ''public'' and table_name = ''engagements'' and column_name = ''follows_version_id''))::int as n')
  ,(201, '201_link_coach_email_and_health_check_find', 'table alignment_find_misses',
   'select (to_regclass(''public.alignment_find_misses'') is not null)::int as n')
  ,(202, '202_engagement_held_price', 'column engagements.held_before',
   'select (exists (select 1 from information_schema.columns where table_schema = ''public'' and table_name = ''engagements'' and column_name = ''held_before''))::int as n')
  ,(203, '203_lead_back_after_cancelled_call', 'function _lead_day_words',
   'select (exists (select 1 from pg_proc where proname = ''_lead_day_words'' and pronamespace = ''public''::regnamespace))::int as n')
  ,(204, '204_move_to_own_time_unchanged', 'nothing extra to check (it makes earlier things again)',
   null)
  -- END 093 onwards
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
    -- 093 onwards (cycle 32): every migration has a row, so one not in migration_log at all shows.
    when f.there is null and r.number is null and f.number >= 93 then 'MISSING (not in the log)'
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

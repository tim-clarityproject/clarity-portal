// What the rules test checks: who may do what to which table. This is the
// file to change when a table, a role or a rule is added (see README.md).
//
// Every check acts as one person (a viewer) on one row belonging to one
// person (an owner), and compares what the database allowed with `access`.

import { OWN, NOBODY, SIGNED_IN, ANYONE } from './access.mjs';
import {
  INVENTED_PEOPLE, PHASE1_RELATIONSHIPS, SETUP as PHASE1_SETUP, PHASE1_TABLES, PHASE1_LOCKED_TABLES,
  PHASE1_FUNCTIONS, SCENARIOS as PHASE1_SCENARIOS,
} from './phase1.mjs';
import { GUEST_PEOPLE, GUEST_SETUP, GUEST_TABLES, GUEST_LOCKED_TABLES, GUEST_FUNCTIONS, GUEST_SCENARIOS } from './guests.mjs';
import { ALIGNMENT_SETUP, ALIGNMENT_FUNCTIONS, ALIGNMENT_SCENARIOS } from './alignment.mjs';

export { OWN, NOBODY, SIGNED_IN, ANYONE };

// ---------------------------------------------------------------- people
// `email` is a test account on clarity-portal-test (scripts/README-test-
// database.md, step 3). `role` is the database role the app uses for them.
// Phase 1's people (sponsor, leaders, organisation admin, someone without a
// coach, someone who has left) are invented inside the rolled-back
// transaction: see phase1.mjs.
export const PEOPLE = [
  { key: 'owner_coach', label: 'Owner coach (Alex)', email: 'coach-owner@example.com', role: 'authenticated' },
  { key: 'second_coach', label: 'Second coach (Priya)', email: 'coach-two@example.com', role: 'authenticated' },
  { key: 'client', label: 'Client (Sam)', email: 'client@example.com', role: 'authenticated' },
  { key: 'org_client', label: 'Organisation client (Jordan)', email: 'org-client@example.com', role: 'authenticated' },
  ...INVENTED_PEOPLE,
  ...GUEST_PEOPLE,
  { key: 'signed_out', label: 'Signed out', email: null, role: 'anon' },
];

// Who is linked to whom (Alex coaches Sam, Priya coaches Jordan, and the
// organisation's links). phase1.mjs SETUP makes them in the database.
export const RELATIONSHIPS = PHASE1_RELATIONSHIPS;

// SQL run once, as the admin role, after the people are made.
export const SETUP = [...PHASE1_SETUP, ...GUEST_SETUP, ...ALIGNMENT_SETUP];

// ---------------------------------------------------------------- access
// The answers to "may viewer do this to owner's row?" live in access.mjs.

// ---------------------------------------------------------------- tables
// table:   the table in public.
// owner:   SQL for the row's owner (row alias t), used to count the rows a
//          viewer sees that are not theirs.
// key:     the column that names one row (default id).
// make:    SQL that adds a row for `owner` with key `id` and a number `n`
//          (all SQL expressions); rowOf(table) is the owner's row in an
//          earlier table. Used once per person to set up, and again for
//          the "add" checks. makeForCheck, if given, is used for those.
// change:  a harmless SET clause for the "change" checks.
// handTo:  a SET clause that would give the row to `other` (their id, as
//          SQL; rowOf(table) is their row in another table), checked for
//          every other person: it must always be refused.
// links:   tables whose rows this table's rows point at (through rowOf in
//          make). Adding your own row that points at someone else's row
//          must be refused.
// access:  read, add, change and remove, each one of the answers above.
//          A missing one means OWN.
// note:    why an access differs from OWN.
// If `make` needs another table's row (a strategy needs a mission), list
// that table first: rows are made in this order.

const userRow = (cols) => ({ owner: 't.user_id', handTo: ({ other }) => `user_id = ${other}`, ...cols });

export const TABLES = [
  {
    table: 'profiles',
    owner: 't.id',
    keyIsOwner: true, // every account already has one, made at sign-up
    madeAtSignUp: true,
    make: ({ owner }) => `insert into public.profiles (id) values (${owner})`,
    change: 'first_name = t.first_name',
    handTo: ({ other }) => `id = ${other}`,
  },
  userRow({
    table: 'decisions',
    make: ({ owner, id }) => `insert into public.decisions (id, user_id, tool_type, title) values (${id}, ${owner}, 'grow', 'Rules test')`,
    change: 'title = t.title',
  }),
  userRow({
    table: 'journal_entries',
    make: ({ owner, id }) => `insert into public.journal_entries (id, user_id, entry_date, review_type, content) values (${id}, ${owner}, date '2099-01-01', 'after-action', 'Rules test')`,
    change: 'content = t.content',
  }),
  userRow({
    table: 'daily_journals',
    make: ({ owner, id, n }) => `insert into public.daily_journals (id, user_id, journal_date) values (${id}, ${owner}, date '2099-01-01' + ${n})`,
    change: 'body_text = t.body_text',
  }),
  userRow({
    table: 'missions',
    make: ({ owner, id }) => `insert into public.missions (id, user_id, title) values (${id}, ${owner}, 'Rules test mission')`,
    change: 'title = t.title',
  }),
  {
    table: 'strategies',
    owner: '(select m.user_id from public.missions m where m.id = t.mission_id)',
    make: ({ id, rowOf }) => `insert into public.strategies (id, mission_id, name) values (${id}, ${rowOf('missions')}, 'Rules test')`,
    change: 'name = t.name',
    handTo: ({ rowOf }) => `mission_id = ${rowOf('missions')}`,
  },
  {
    table: 'tactics',
    owner: '(select m.user_id from public.strategies s join public.missions m on m.id = s.mission_id where s.id = t.strategy_id)',
    make: ({ id, rowOf }) => `insert into public.tactics (id, strategy_id, action, type) values (${id}, ${rowOf('strategies')}, 'Rules test', 'tickable')`,
    change: 'action = t.action',
    handTo: ({ rowOf }) => `strategy_id = ${rowOf('strategies')}`,
  },
  userRow({
    table: 'mission_versions',
    make: ({ owner, id, n, rowOf }) => `insert into public.mission_versions (id, mission_id, user_id, major, change_type, snapshot, change_note) values (${id}, ${rowOf('missions')}, ${owner}, 900 + ${n}, 'start', '{}', 'Rules test')`,
    change: 'change_note = t.change_note',
    links: ['missions'],
    access: { change: NOBODY, remove: NOBODY },
    note: 'Plan history can never be changed or removed.',
  }),
  userRow({
    table: 'mission_progress_reviews',
    make: ({ owner, id, rowOf }) => `insert into public.mission_progress_reviews (id, mission_id, user_id) values (${id}, ${rowOf('missions')}, ${owner})`,
    change: 'review_data = t.review_data',
    links: ['missions'],
  }),
  userRow({
    table: 'breathing_sessions',
    make: ({ owner, id }) => `insert into public.breathing_sessions (id, user_id, breathing_mode) values (${id}, ${owner}, 'box')`,
    change: 'duration = t.duration',
  }),
  userRow({
    table: 'wheel_of_life_areas',
    make: ({ owner, id, n }) => `insert into public.wheel_of_life_areas (id, user_id, area_key, kind, label) values (${id}, ${owner}, 'own_rules_test_' || ${n}, 'own', 'Rules test')`,
    change: 'sort_order = t.sort_order',
    access: { remove: NOBODY },
    note: 'An area is switched off, never removed (020).',
  }),
  userRow({
    table: 'wheel_of_life_checkins',
    make: ({ owner, id }) => `insert into public.wheel_of_life_checkins (id, user_id, checkin_date, scores, areas) values (${id}, ${owner}, date '2099-01-01', '{"career": 5}', '[{"key": "career", "label": "Career"}]')`,
    change: 'focus_note = t.focus_note',
    access: { change: NOBODY },
    note: 'A check-in is never edited, only removed and done again (020).',
  }),
  {
    table: 'wheel_of_life_settings',
    owner: 't.user_id',
    key: 'user_id',
    keyIsOwner: true, // one row per person
    make: ({ owner }) => `insert into public.wheel_of_life_settings (user_id) values (${owner}) on conflict (user_id) do nothing`,
    makeForCheck: ({ owner }) => `insert into public.wheel_of_life_settings (user_id) values (${owner})`,
    change: 'chart_style = t.chart_style',
    handTo: ({ other }) => `user_id = ${other}`,
    access: { remove: NOBODY },
    note: 'Settings are changed, never removed (020).',
  },
  userRow({
    table: 'reflections',
    make: ({ owner, id, rowOf }) => `insert into public.reflections (id, user_id, title, linked_decision_id) values (${id}, ${owner}, 'Rules test', ${rowOf('decisions')})`,
    change: 'title = t.title',
    links: ['decisions'],
  }),
  userRow({
    table: 'strategic_alignments',
    make: ({ owner, id }) => `insert into public.strategic_alignments (id, user_id, title) values (${id}, ${owner}, 'Rules test')`,
    change: 'title = t.title',
  }),
  userRow({
    table: 'plans',
    make: ({ owner, id }) => `insert into public.plans (id, user_id, name) values (${id}, ${owner}, 'Rules test')`,
    change: 'name = t.name',
  }),
  ...PHASE1_TABLES,
  // 039's day_plan_habits and wind_down_nights are in PHASE1_TABLES, next
  // to 038's tables (they need Phase 1's people and sprint habits).
  ...GUEST_TABLES,
];

// Tables nobody reaches directly: rows belong to no one person, and every
// read, add, change and remove must be refused for everyone. (The Health
// Check is reached only through its checked functions; see FUNCTIONS.)
export const LOCKED_TABLES = [
  {
    table: 'guest_sessions',
    make: ({ n }) => `insert into public.guest_sessions (session_id) values ('rules-test-' || ${n})`,
    change: 'form_data = t.form_data',
  },
  {
    table: 'alignment_sessions',
    make: ({ id }) => `insert into public.alignment_sessions (id, token, access_code_hash, client_label, respondent_email) values (${id}, 'rules-test-' || ${id}, 'x', 'Rules test', 'rules-test@example.invalid')`,
    change: 'client_label = t.client_label',
  },
  {
    table: 'migration_log', // from 025; skipped where 025 hasn't run
    ifExists: true,
    make: ({ n }) => `insert into public.migration_log (name) values ('rules-test-' || ${n})`,
    change: 'note = t.note',
  },
  {
    table: 'fx_reference_rates', // 065: the daily reference rates, the server's alone (read through coach_fx_rates)
    ifExists: true,
    make: ({ n }) => `insert into public.fx_reference_rates (day, currency, units_per_gbp, source) values (date '2000-01-01' + ${n}, 'EUR', 1.19, 'ECB')`,
    change: 'units_per_gbp = t.units_per_gbp',
  },
  // 100: errors recorded for the owner, written only by app_error_report and read only by app_errors_summary.
  {
    table: 'app_errors',
    ifExists: true,
    make: ({ n }) => `insert into public.app_errors (kind, page, role, message, browser, fingerprint) values ('error', '/rules-test', 'client', 'Rules test ' || ${n}, 'Unknown', md5('rules-test-' || ${n}))`,
    change: 'count = t.count',
  },
  {
    table: 'app_error_limits',
    ifExists: true,
    key: 'session',
    make: ({ n }) => `insert into public.app_error_limits (session) values ('rules-test-' || ${n})`,
    change: 'n = t.n',
  },
  // 092: the Health Check partner agreement, reached only through its checked functions (the partner's own, the owner's
  // with the 6-digit code, and the server's): its versions, a partner's details and the signatures.
  {
    table: 'partner_agreement_versions',
    ifExists: true,
    make: ({ n }) => `insert into public.partner_agreement_versions (version, body) values (100000 + ${n}, repeat('x', 100) || '{{party_name}}')`,
    change: 'signed_for = t.signed_for',
  },
  {
    table: 'partner_agreement_signatures',
    ifExists: true,
    make: ({ id }) => `insert into public.partner_agreement_signatures (id, coach_id, version, party_name, registered_address, signer_name, signer_role, signed_name, signed_text, text_sha256, published_at, signed_for) values (${id}, ${id}, 1, 'Rules test', 'Rules test', 'Rules test', 'Rules test', 'Rules test', 'Rules test', repeat('0', 64), now(), 'Rules test')`,
    change: 'emailed_at = t.emailed_at',
  },
  {
    table: 'partner_details',
    ifExists: true,
    make: () => `insert into public.partner_details (coach_id, party_name, registered_address, signer_name, signer_role) select c.id, 'Rules test', 'Rules test', 'Rules test', 'Rules test' from public.coaches c where c.role = 'partner' limit 1 on conflict (coach_id) do nothing`,
    change: 'party_name = t.party_name',
  },
  ...PHASE1_LOCKED_TABLES,
  ...GUEST_LOCKED_TABLES,
];

// ---------------------------------------------------------------- functions
// Functions the app (or anyone with the public key) could call directly.
// `call` is a harmless call; inside the test everything is undone anyway.
export const FUNCTIONS = [
  // 102: a coach's own to-do reminders, told once in the portal. Anyone signed in may ask; it tells only a coach with the
  // 6-digit code their own (an empty answer for everyone else); the five-minute run is pg_cron's alone.
  { sig: 'coach_todo_reminders()', ifExists: true, call: 'select * from public.coach_todo_reminders()', access: SIGNED_IN,
    note: 'The caller\'s own to-do reminders that are due, each told once as a notification: a coach with the code only gets any (102).' },
  { sig: 'coach_todo_reminders_run()', ifExists: true, call: 'select public.coach_todo_reminders_run()', access: NOBODY,
    note: 'Tells every coach\'s due reminders: pg_cron only (102).' },
  // 100: errors recorded for the owner. Anyone may report one (the database works out the role and scrubs the words);
  // only the owner with the 6-digit code reads them, which no test account has here; the clean-up is the nightly job's.
  { sig: 'app_error_report(text,boolean,jsonb)', ifExists: true, call: "select public.app_error_report('rules-test-tab-1', false, '[{\"kind\":\"error\",\"page\":\"/rules-test\",\"message\":\"Rules test\"}]'::jsonb)", access: ANYONE,
    note: 'Keeps a scrubbed error report with the caller\'s role, never who; limited per tab and in all (100).' },
  { sig: 'app_errors_summary(integer)', ifExists: true, call: 'select public.app_errors_summary(7)', access: NOBODY,
    note: 'Errors by page and the newest: the owner only, with the 6-digit code (100).' },
  { sig: 'app_errors_purge()', ifExists: true, call: 'select public.app_errors_purge()', access: NOBODY,
    note: 'Deletes errors over 90 days old: the nightly job only (100).' },
  // 092: the partner agreement. No test account is a partner or the owner with the 6-digit code, so every call is refused.
  { sig: 'partner_agreement_mine()', ifExists: true, call: 'select public.partner_agreement_mine()', access: NOBODY,
    note: 'A Health Check partner\'s own agreement to read and sign: a partner signed in with the code only (092).' },
  { sig: 'partner_agreement_sign(integer,text,text,boolean)', ifExists: true, call: "select public.partner_agreement_sign(1, repeat('0', 64), 'Rules Test', true)", access: NOBODY,
    note: 'A partner signs their own agreement: a partner signed in with the code only (092).' },
  { sig: 'partner_agreement_record(integer,uuid)', ifExists: true, call: 'select public.partner_agreement_record(1, null)', access: NOBODY,
    note: 'A signed agreement in full: the partner\'s own, or the owner\'s with the code (092).' },
  { sig: 'partner_agreements_for_owner()', ifExists: true, call: 'select public.partner_agreements_for_owner()', access: NOBODY,
    note: 'Every partner\'s agreement state: the owner only, with the code (092).' },
  { sig: 'partner_details_save(uuid,text,text,text,text,text)', ifExists: true, call: "select public.partner_details_save(gen_random_uuid(), 'x', null, 'x', 'x', 'x')", access: NOBODY,
    note: 'A partner\'s details for the agreement: the owner only, with the code (092).' },
  { sig: 'partner_agreement_pdf_source(uuid)', ifExists: true, call: 'select public.partner_agreement_pdf_source(gen_random_uuid())', access: NOBODY,
    note: 'What the signed PDF and its emails are made from: the server only (092).' },
  { sig: 'partner_agreement_pdf_keep(uuid,text,text)', ifExists: true, call: "select public.partner_agreement_pdf_keep(gen_random_uuid(), 'x', 'a.pdf')", access: NOBODY,
    note: 'Keeps a signed agreement\'s PDF once: the server only (092).' },
  { sig: 'partner_agreement_emailed(uuid,boolean)', ifExists: true, call: 'select public.partner_agreement_emailed(gen_random_uuid(), true)', access: NOBODY,
    note: 'Claims the signed agreement\'s emails once: the server only (092).' },
  { sig: 'partner_agreement_publish(integer,text)', ifExists: true, call: "select public.partner_agreement_publish(999, 'x')", access: NOBODY,
    note: 'Publishes a new version: the SQL editor only (092).' },
  { sig: 'partner_agreements_cleanup()', ifExists: true, call: 'select public.partner_agreements_cleanup()', access: NOBODY,
    note: 'Deletes records 6 years after an agreement ends: the nightly job only (092).' },
  // 065 (Phase 6b run 3): a quote's and a sponsor's link pages are open to anyone with a link; taking a quote number,
  // accepting a quote, a sponsor's signing and the Fathom mark are the server's alone; a block of hours is a client's own.
  { sig: 'quote_open(text)', ifExists: true, call: "select public.quote_open(repeat('a', 64))", access: ANYONE,
    note: 'A quote\'s private link: its own words and figures only, the first open recorded (065).' },
  { sig: 'sponsor_link_open(text)', ifExists: true, call: "select public.sponsor_link_open(repeat('b', 64))", access: ANYONE,
    note: 'A sponsor\'s signing link: the sponsor agreement only (065).' },
  { sig: 'quote_take_number(uuid)', ifExists: true, call: 'select public.quote_take_number(gen_random_uuid())', access: NOBODY,
    note: 'Gives a quote its Q- number at Send: the server only (065).' },
  { sig: 'quote_accept(text,text[],text,jsonb,bigint)', ifExists: true, call: "select public.quote_accept(repeat('a', 64), '{}', null, '[]', 0)", access: NOBODY,
    note: 'Turns a quote into the agreement: the server only, which writes the wording (065).' },
  { sig: 'sponsor_sign(text,text,text,text,text,text,text)', ifExists: true, call: "select public.sponsor_sign(repeat('b', 64), 'Rules Test', null, null, null, 'Rules Test', 'x')", access: NOBODY,
    note: 'A sponsor signs by their link: through the server only (065).' },
  { sig: 'session_mark_from_fathom(uuid)', ifExists: true, call: 'select public.session_mark_from_fathom(gen_random_uuid())', access: NOBODY,
    note: 'A Fathom summary marks a session as happened: the server only (065; wired in 6c).' },
  { sig: 'agreements_waiting_approval()', ifExists: true, call: 'select public.agreements_waiting_approval()', access: NOBODY,
    note: 'The associates\' agreements waiting for approval: the owner only, with her 6-digit code, which no test account has here (065).' },
  { sig: 'my_hours()', ifExists: true, call: 'select public.my_hours()', access: SIGNED_IN,
    note: 'A client\'s own blocks of hours; nothing for anyone signed out (065).' },
  { sig: 'alignment_list()', call: 'select count(*) from public.alignment_list()', access: NOBODY,
    note: 'Lists every Health Check: Tim only, in the SQL editor (018).' },
  { sig: 'create_alignment_session(text,text)', call: "select public.create_alignment_session('Rules test', 'rules-test@example.invalid')", access: NOBODY,
    note: 'Makes a Health Check link: Tim only (018).' },
  { sig: 'create_alignment_session(text,text,text)', ifExists: true, call: "select public.create_alignment_session('Rules test', 'rules-test@example.invalid', null)", access: NOBODY,
    note: 'Makes a Health Check link with the coach\'s name: Tim only (034).' },
  { sig: '_alignment_coach_name(text)', ifExists: true, call: 'select public._alignment_coach_name(null)', access: NOBODY,
    note: 'Inside part of making a Health Check link (034).' },
  { sig: '_alignment_first_name(uuid)', ifExists: true, call: 'select public._alignment_first_name(null)', access: NOBODY,
    note: 'Inside part of making a Health Check link (034).' },
  { sig: 'alignment_disable(text)', call: "select public.alignment_disable('no-such-link')", access: NOBODY,
    note: 'Turns a Health Check link off: Tim only (018).' },
  { sig: '_alignment_auth(text,text,text)', call: "select public._alignment_auth('no-such-link', 'nobody@example.invalid', 'AAAAAA')", access: NOBODY,
    note: 'Inside part of the Health Check checks (018).' },
  { sig: '_alignment_validate(jsonb)', call: "select public._alignment_validate('{}')", access: NOBODY,
    note: 'Inside part of the Health Check checks (018).' },
  { sig: 'alignment_open(text,text,text)', call: "select public.alignment_open('no-such-link', 'nobody@example.invalid', 'AAAAAA')", access: ANYONE,
    note: 'The outside Health Check page: link, email and code are checked inside.' },
  { sig: 'alignment_save(text,text,text,jsonb,jsonb,integer,boolean)', call: "select public.alignment_save('no-such-link', 'nobody@example.invalid', 'AAAAAA', '{}', null, 0, false)", access: ANYONE,
    note: 'The outside Health Check page: link, email and code are checked inside.' },
  { sig: 'alignment_email_check(text,text,text,text)', call: "select public.alignment_email_check('no-such-link', 'nobody@example.invalid', 'AAAAAA', 'link')", access: ANYONE,
    note: 'The Health Check email sender: link, email and code are checked inside.' },
  { sig: 'alignment_email_failed(text,text,text,text)', call: "select public.alignment_email_failed('no-such-link', 'nobody@example.invalid', 'AAAAAA', 'link')", access: ANYONE,
    note: 'The Health Check email sender: link, email and code are checked inside.' },
  // 044 and 045 (follow-up 1): the guest's choice is theirs alone (link, email
  // and current code checked inside; the first Only you replaces the code),
  // and only the email server reads the new code.
  { sig: 'alignment_set_sharing(text,text,text,boolean)', ifExists: true, call: "select public.alignment_set_sharing('no-such-link', 'nobody@example.invalid', 'AAAAAA', false)", access: ANYONE,
    note: 'The guest’s choice on the outside Health Check: link, email and code are checked inside (044, 045).' },
  { sig: 'alignment_new_code_to_send(text,text,text)', ifExists: true, call: "select public.alignment_new_code_to_send('no-such-link', 'nobody@example.invalid', 'AAAAAA')", access: NOBODY,
    note: 'The guest’s new access code, for the email server only (045).' },
  { sig: 'wheel_of_life_checkin_valid(jsonb,jsonb,jsonb)', call: "select public.wheel_of_life_checkin_valid('{}', '{}', '[]')", access: SIGNED_IN,
    note: 'Signed-in people only (020).' },
  { sig: 'wheel_of_life_touch()', call: 'select public.wheel_of_life_touch()', access: NOBODY,
    note: 'Runs only as a trigger (020).' },
  { sig: 'record_migration(integer,text)', ifExists: true, call: "select public.record_migration(0, 'rules-test')", access: NOBODY,
    note: 'Tim only, in the SQL editor (025).' },
  // 038 (Tim, 30 Oct): a coach's read of a shared weekly debrief, without
  // stress. Anyone signed in may call it; it returns rows only to the
  // person's current coach, for a week they shared (scenarios below).
  { sig: 'coach_shared_debrief(uuid,uuid,integer)', ifExists: true, access: SIGNED_IN,
    call: 'select count(*) from public.coach_shared_debrief(gen_random_uuid(), gen_random_uuid(), 1)',
    note: 'Rows only for the person\'s current coach, for a shared week, and never stress (038).' },
  // 039 (Phase 4 step 7)
  { sig: 'day_plan_habits_own()', ifExists: true, call: 'select public.day_plan_habits_own()', access: NOBODY,
    note: 'Runs only as a trigger (039).' },
  { sig: 'text_items_within(text[],integer)', ifExists: true, call: "select public.text_items_within(array['x'], 300)", access: SIGNED_IN,
    note: 'Pure: the 300-character check the tables use (039).' },
  ...PHASE1_FUNCTIONS,
  ...GUEST_FUNCTIONS,
  ...ALIGNMENT_FUNCTIONS,
];

// ---------------------------------------------------------------- the weekly stress answer (038)
// Tim, 30 Oct: the debrief's stress answer is read by the person alone,
// whatever they share. Sam (the client) shares their debrief row (the
// table checks' own row for them) with stress "very_much"; Alex coaches
// Sam. The coach parts are skipped where 038 hasn't run (there, the old
// rule still lets the coach read the whole shared row).
const DEBRIEF_038 = 'public.coach_shared_debrief(uuid,uuid,integer)';
const SHARE_DEBRIEF = (shared) => `with x as (update public.weekly_debriefs set shared_with_coach = ${shared}, stress = 'very_much', went_well = 'Rules test went well'
    where id = (select id from public.weekly_debriefs where user_id = {client} order by created_at, id limit 1) returning sprint_id, sprint_week)
  select set_config('rules.deb', sprint_id || ',' || sprint_week, true) from x`;
const SHARED_DEBRIEF = (what) => `select ${what} from public.coach_shared_debrief({client}, split_part(current_setting('rules.deb'), ',', 1)::uuid, split_part(current_setting('rules.deb'), ',', 2)::integer) x`;
const STRESS_SCENARIOS = [
  { name: 'A shared debrief: the coach reads the written answers through coach_shared_debrief', needs: DEBRIEF_038,
    steps: [{ as: 'client', sql: SHARE_DEBRIEF(true) }, { as: 'owner_coach', sql: SHARED_DEBRIEF('string_agg(went_well, \',\')') }], expect: 'Rules test went well' },
  { name: '... never the stress answer', needs: DEBRIEF_038,
    steps: [{ as: 'client', sql: SHARE_DEBRIEF(true) }, { as: 'owner_coach', sql: SHARED_DEBRIEF('(row_to_json(x)::text like \'%very_much%\' or row_to_json(x)::text like \'%stress%\')::text') }], expect: 'false' },
  { name: '... and none of the table, stress included', needs: DEBRIEF_038,
    steps: [{ as: 'client', sql: SHARE_DEBRIEF(true) }, { as: 'owner_coach', sql: 'select count(*)::text from public.weekly_debriefs where user_id = {client}' }], expect: '0' },
  { name: '... and can\'t change it', needs: DEBRIEF_038,
    steps: [{ as: 'client', sql: SHARE_DEBRIEF(true) }, { as: 'owner_coach', sql: "with x as (update public.weekly_debriefs set stress = 'not_at_all' where user_id = {client} returning 1) select count(*)::text from x" }], expect: '0' },
  { name: 'Not shared: the coach gets nothing', needs: DEBRIEF_038,
    steps: [{ as: 'client', sql: SHARE_DEBRIEF(false) }, { as: 'owner_coach', sql: SHARED_DEBRIEF('count(*)::text') }], expect: '0' },
  { name: 'Shared: another coach gets nothing', needs: DEBRIEF_038,
    steps: [{ as: 'client', sql: SHARE_DEBRIEF(true) }, { as: 'second_coach', sql: `${SHARED_DEBRIEF('count(*)')} union all select count(*) from public.weekly_debriefs where user_id = {client} order by 1 desc limit 1` }], expect: '0' },
  { name: 'Shared: signed out gets no checked read', needs: DEBRIEF_038,
    steps: [{ as: 'client', sql: SHARE_DEBRIEF(true) }, { as: 'signed_out', sql: SHARED_DEBRIEF('count(*)::text') }], expect: 'error 42501' },
  { name: 'Shared: the person still reads and changes their own stress',
    steps: [{ as: 'client', sql: SHARE_DEBRIEF(true) }, { as: 'client', sql: "with x as (update public.weekly_debriefs set stress = 'a_little' where user_id = {client} and stress = 'very_much' returning stress) select string_agg(stress, ',') from x" }], expect: 'a_little' },
];

// Checks that take several steps as different people (phase1.mjs).
export const SCENARIOS = [...PHASE1_SCENARIOS, ...GUEST_SCENARIOS, ...ALIGNMENT_SCENARIOS, ...STRESS_SCENARIOS];

// ---------------------------------------------------------------- known gaps
// Real gaps in today's rules, found by this test and not fixed yet. Each
// one is still reported every run. A check that matches a gap doesn't fail
// the test; a gap that is no longer found does, so this list stays true.
export const KNOWN_GAPS = [
  {
    id: 'profiles-add-for-others',
    match: (c) => c.table === 'profiles' && c.action === 'add' && c.viewer.key !== c.owner.key,
    text: 'Anyone, even signed out, may add a profile row for another account: the rule "Allow profile creation on signup" lets any new profile through (with check (true)). Only the one-profile-per-account key stops it, so an account whose profile row was deleted could be given one by someone else.',
  },
  {
    id: 'link-to-others-rows',
    match: (c) => c.action === 'link',
    text: 'A person may point their own plan versions and POP reviews at someone else\'s mission, and their own reflections at someone else\'s decision. They still can\'t see or change the other person\'s rows, but if that person deletes the mission, these rows go with it.',
  },
  {
    id: 'test-function-grants',
    match: (c) => c.action === 'call' && c.allowed && !c.expected,
    text: 'On the test project, these functions can be called by anyone with the public key (signed out included), although 018 and 020 closed them: alignment_list (lists every Health Check, with respondents\' emails), create_alignment_session, alignment_disable, _alignment_auth, _alignment_validate, wheel_of_life_touch and wheel_of_life_checkin_valid. This is most likely the test copy only: the copy script makes functions with Supabase\'s default grants, and doesn\'t take away the ones live never had. Migration 036 closes the Health Check ones again (alignment_list and the rest); the wheel of life ones stay open until a later migration. Check live in its SQL editor (read only): select has_function_privilege(\'anon\', \'public.alignment_list()\', \'execute\');',
  },
];

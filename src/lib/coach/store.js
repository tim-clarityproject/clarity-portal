import { useEffect, useSyncExternalStore } from 'react';
import { isRowId } from './address.js';
import { supabase } from '../supabase';
import { newId, saveOrQueue, waitingToSend } from '../syncQueue';
import { coachRowsWaiting, READ_ONLY_TABLES } from './copyWaiting';
import { tableReady } from '../performance/tableReady';
import { deviceKey, readJson, removeKey, writeJson } from '../deviceStore';
import { deviceCopyAvailable, onCopiesCleared, readCopy, writeTables } from './deviceCopy';
import { todayIn } from '../time/index.js';
import { openingRole, PROBE_TABLES, SCREEN_NOT_YET_KEY, screenKindOf, screenRead, screenWindow, takeCoachOpening, takeFinanceOpening } from './earlyScreen';
import { FINANCE_SCREEN_TABLES, MONEY_SCREEN_TABLES } from './screenPlan';
import { stillAt } from './movedElsewhere.js';

// Where the coach portal's data is kept (migration 049; Phase 6a run 1).
//
// Device first, as peakMoments/store.js and toolAnswers.js describe. Every
// change is kept on the device at once, so the page shows it, offline too.
// Until Tim has run 049 that is all, with no error shown. Once the tables
// are there a change is sent through the offline queue ("Saved", or "Will
// sync" while it waits), whatever waits on the device from before is moved
// across once, parents before their parts, and a load brings the device's
// copy up to date with the tables.
//
// The device copy:
//   - clarity-coach-local:<coach's account> while anything on it has not
//     reached the database (before 049, or a save that waits). A Sign out
//     sends what waits first, and asks before leaving anything unsent
//     (signOutCopies.js), then clears it (tidy follow-up 3, scale check 5).
//   - clarity-cache:<coach's account>:coach once the database holds
//     everything: a Sign out clears it like every other page's last data.
// It carries the account's id, so nobody else signing in here is shown it.
//
//   { rows: { [table]: { [key]: row } }, marks: { [table]: { [key]: { sent, gone, refused } } } }
// A row is exactly its database columns. `sent`: the table has it. `gone`:
// deleted here, its delete still to be sent. `refused`: the database
// refused it; it stays here, unsent, until it is changed.

// Each table and the columns that name one row. Parents come before their
// parts, the order the move across sends them in.
export const TABLES = {
  organisations: ['id'],
  coach_settings: ['coach_id'],
  coach_profiles: ['coach_id'],
  coach_away: ['id'], // from 026; kept with the rest so away dates work offline too
  client_profiles: ['id'],
  client_about: ['profile_id', 'coach_id'],
  client_notes: ['id'],
  client_files: ['id'],
  client_view_requests: ['id'],
  coach_tags: ['id'],
  coach_tag_links: ['tag_id', 'item_kind', 'item_id'],
  coach_fields: ['id'],
  coach_field_values: ['field_id', 'item_id'],
  coach_views: ['id'],
  organisation_contacts: ['id'],
  organisation_documents: ['id'],
  coach_groups: ['id'],
  coach_group_members: ['id'],
  engagements: ['id'],
  engagement_packs: ['id'],
  engagement_projects: ['id'],
  time_entries: ['id'],
  workshops: ['id'],
  workshop_attendees: ['id'],
  workshop_materials: ['id'],
  workshop_survey_answers: ['id'],
  coach_cover: ['id'],
  data_requests: ['id'],
  coach_notifications: ['id'],
  activity_log: ['id'],
  // The coaching day (migration 050; Phase 6a run 2).
  coach_todo_lists: ['id'],
  coach_todo_headings: ['id'],
  coach_todos: ['id'],
  coach_days: ['coach_id', 'day'],
  coach_weeks: ['coach_id', 'week_start'],
  coach_sessions: ['id'],
  coach_session_people: ['session_id', 'profile_id'],
  coach_session_actions: ['id'],
  coach_session_notes: ['session_id'],
  workshop_sends: ['id'],
  // The calendar and booking (migration 051; Phase 6a run 3).
  coach_call_types: ['id'],
  coach_polls: ['id'],
  coach_poll_people: ['id'],
  coach_poll_options: ['id'],
  coach_poll_votes: ['option_id', 'person_id'],
  coach_booking_links: ['id'],
  coach_lead_stages: ['id'], // 052: here so a stage is sent before the leads in it
  coach_leads: ['id'],
  coach_cal_items: ['id'],
  coach_cal_guests: ['id'],
  coach_open_blocks: ['id'],
  coach_bookings: ['id'],
  coach_cal_reminder_sends: ['id'],
  // Leads, the CRM and Network's own columns (migration 052; Phase 6a run 4). Network's PEOPLE are never here:
  // they are read a page at a time (networkData.js).
  coach_lead_events: ['id'],
  coach_automations: ['id'],
  coach_automation_runs: ['id'],
  coach_boards: ['id'],
  coach_board_stages: ['id'],
  coach_board_items: ['id'],
  coach_emails: ['id'],
  coach_email_links: ['email_id', 'person_kind', 'person_id'],
  coach_email_waiting: ['id'],
  coach_email_addresses: ['id'],
  client_check_ins: ['id'],
  organisation_deals: ['id'],
  organisation_growth: ['id'],
  network_columns: ['id'],
  // Google calendars read for busy times (migration 059; Phase 6a run 8): each calendar on the coach's Google account with
  // its switch, and the busy times read from the ones switched on. The coach's alone; the owner never reads them.
  coach_google_calendars: ['id'],
  coach_busy_times: ['id'],
  // Agreements, invoices and payments (migration 061; Phase 6b run 1). A coach's own agreements and versions, and the
  // invoices, payments, credit notes and reminders the server writes (the owner reads every coach's: Who needs attention).
  agreements: ['id'],
  agreement_versions: ['id'],
  agreement_change_requests: ['id'],
  invoices: ['id'],
  payments: ['id'],
  credit_notes: ['id'],
  expenses: ['id'],
  invoice_reminders: ['id'],
  invoice_reminder_pauses: ['id'],
  // Finances (migration 062; Phase 6b run 2): the owner's alone, with the 6-digit code. The settings are one row a
  // coach (keyed by coach_id) and each month's target one row a month, so two tabs or devices always write the same
  // row. An associate never loads these, except their own monthly statements (associate_statements).
  finance_settings: ['coach_id'],
  finance_targets: ['coach_id', 'month'],
  finance_sectors: ['id'],
  finance_outgoing_groups: ['id'],
  finance_outgoings: ['id'],
  bank_balance_checks: ['id'],
  company_deadlines: ['id'],
  pricing_packages: ['id'],
  pricing_changes: ['id'],
  discounts: ['id'],
  proposals: ['id'],
  supplier_pack_items: ['id'],
  purchase_orders: ['id'],
  // One statement an associate and month (062's unique key), so two devices marking the same month paid write the
  // same row (break-it tester, 6b run 2).
  associate_statements: ['associate_id', 'month'],
  // Agreements, quotes and invoicing, the engine (migration 065; Phase 6b run 3). The coach's own extras, quotes,
  // organisations' billing profiles and evidence, talking points and Needs you; the owner's standard wording (insert
  // only); and what the server writes for the coach to read (first opens, signing and first-payment reminders,
  // cancellations within 14 days, invoice sources). Talking points, Needs you, extras and billing profiles are one row
  // a coach and key (065's unique keys), so two tabs or devices always write the same row.
  agreement_clause_standards: ['id'],
  agreement_extras: ['coach_id', 'key'],
  agreement_quotes: ['id'],
  agreement_link_opens: ['id'],
  agreement_reminders: ['id'],
  agreement_cancellations: ['id'],
  org_billing_profiles: ['coach_id', 'organisation_id'],
  invoice_evidence: ['id'],
  invoice_sources: ['id'],
  talking_points: ['coach_id', 'moment'],
  needs_you_done: ['coach_id', 'item_key'],
  // Kept on the device only, never read or sent as a table (057): what the database said of the sessions it didn't
  // send on a first load (sessionsOlder below). One row, key 'older'.
  coach_sessions_older: ['key'],
};
// The device's own tables: never read from the database as a table, never sent.
const DEVICE_ONLY = new Set(['coach_sessions_older']);
// The tables of migration 050. Until Tim has run it they are kept on the
// device only, exactly as every coach table was before 049: no error, and
// what waits is moved across once the tables are there.
const DAY_TABLES = new Set(['coach_todo_lists', 'coach_todo_headings', 'coach_todos', 'coach_days', 'coach_weeks', 'coach_sessions',
  'coach_session_people', 'coach_session_actions', 'coach_session_notes', 'workshop_sends']);
// Columns only migration 050 adds to an older table: left out of a save until it is there.
const DAY_COLUMNS = { coach_settings: ['hidden_help'], engagements: ['sessions_held_base'] };
// The tables of migration 051 (the calendar and booking). Until Tim has run
// it they are kept on the device only, in the same way.
const CAL_TABLES = new Set(['coach_call_types', 'coach_polls', 'coach_poll_people', 'coach_poll_options', 'coach_poll_votes',
  'coach_booking_links', 'coach_leads', 'coach_cal_items', 'coach_cal_guests', 'coach_open_blocks', 'coach_bookings',
  'coach_cal_reminder_sends']);
// The tables of migration 052 (Leads, the CRM and Network). Until Tim has
// run it they are kept on the device only, in the same way. coach_leads
// itself is 051's; 052 adds columns to it (CRM_COLUMNS).
const CRM_TABLES = new Set(['coach_lead_stages', 'coach_lead_events', 'coach_automations', 'coach_automation_runs', 'coach_boards',
  'coach_board_stages', 'coach_board_items', 'coach_emails', 'coach_email_links', 'coach_email_waiting', 'coach_email_addresses',
  'client_check_ins', 'organisation_deals', 'organisation_growth', 'network_columns']);
// The tables of migration 059 (Google calendars for busy times; run 8). Until Tim has run it they are kept on the
// device only, in the same way.
const BUSY_TABLES = new Set(['coach_google_calendars', 'coach_busy_times']);
// The tables of migration 061 (agreements, invoices and payments; Phase 6b run 1). Until Tim has run it they are left
// out of every read, and kept on the device only, in the same way. Invoices, payments, credit notes, reminders and
// (for now) change requests are only ever read: the server writes them (copyWaiting.js READ_ONLY_TABLES).
const BILLING_TABLES = new Set(['agreements', 'agreement_versions', 'agreement_change_requests', 'invoices', 'payments', 'credit_notes',
  'expenses', 'invoice_reminders', 'invoice_reminder_pauses']);
// The tables of migration 062 (Finances; Phase 6b run 2). Until Tim has run it they are left out of every read and
// kept on the device only, in the same way. The owner's alone: an associate's loads leave every one of them out but
// their own statements (FINANCE_ASSOCIATE), which the database answers with their own rows only.
export const FINANCE_TABLES = new Set(['finance_settings', 'finance_targets', 'finance_sectors', 'finance_outgoing_groups', 'finance_outgoings',
  'bank_balance_checks', 'company_deadlines', 'pricing_packages', 'pricing_changes', 'discounts', 'proposals', 'supplier_pack_items',
  'purchase_orders', 'associate_statements']);
const FINANCE_ASSOCIATE = new Set(['associate_statements']);
// The tables of migration 065 (agreements, quotes and invoicing; Phase 6b run 3). Until Tim has run it they are left out
// of every read and kept on the device only, in the same way. 065 needs 061 and 062, so it is looked for once 061 is
// there (coach065Ready).
export const AGREEMENT_TABLES = new Set(['agreement_clause_standards', 'agreement_extras', 'agreement_quotes', 'agreement_link_opens',
  'agreement_reminders', 'agreement_cancellations', 'org_billing_profiles', 'invoice_evidence', 'invoice_sources', 'talking_points', 'needs_you_done']);
// Columns only migration 065 adds to an older table: left out of a save until it is there (the row stays marked unsent,
// so the device's copy stays in front and the whole row goes once 065 is there), as 052's CRM_COLUMNS.
export const COLUMNS_065 = {
  agreements: ['agreement_kind', 'package_id', 'approval', 'approval_note', 'approved_by', 'approved_at', 'paused_from', 'paused_to', 'ending_on',
    'ending_by', 'team_parent_id'],
  agreement_versions: ['overrides', 'send_as', 'personal_note', 'expires_on', 'start_now', 'start_now_at', 'settle_choice', 'sponsor_signed_at',
    'sponsor_name', 'sponsor_role', 'sponsor_email', 'sponsor_po'],
  pricing_packages: ['agreement_kind', 'defaults', 'personal_note'],
  coach_sessions: ['outcome_source', 'outcome_at'],
};
// Columns only migration 098 adds (follow-up 16: the place picked for a zone, an engagement's price for a session and
// the organisation funding it, the organisation's own record): left out of a save until 098 is there, the row then
// only part sent and kept in front on the device, as 065's columns are (coach098Ready).
export const COLUMNS_098 = {
  client_profiles: ['time_zone_place'],
  coach_settings: ['time_zone_place'],
  engagements: ['price_minor', 'currency', 'organisation_id', 'funding_agreement_id'],
  organisations: ['billing_contact', 'billing_email', 'address', 'time_zone', 'time_zone_place', 'notes'],
};
// Columns only migration 101 adds (follow-up 17: how an engagement is invoiced): held on the device until 101 is
// there, as 098's are (coach101Ready).
export const COLUMNS_101 = { engagements: ['invoicing'] };
// Columns only migration 102 adds (follow-up 18: four priorities and a reminder's time before): held on the device until
// 102 is there, as 101's are (coach102Ready). Until then Important (priority 1) still goes, as it always has.
export const COLUMNS_102 = { coach_todos: ['priority', 'remind_before'] };
// Columns only migration 104 adds (cycle 3, the set-up carried through: the engagement an agreement was made from, and
// one more address copied on a client's emails): held on the device until 104 is there, as 102's are (coach104Ready).
export const COLUMNS_104 = { agreements: ['engagement_id'], client_profiles: ['cc_email'] };
// Columns only migration 105 adds (cycle 4, B12: "Invoiced from" and the one-time offer's answer): held on the device
// until 105 is there, as 102's are (coach105Ready).
export const COLUMNS_105 = { engagements: ['invoiced_from', 'earlier_invoiced'] };
// Columns only migration 114 adds (cycle 5, F17.3: the rest of the ways an engagement is invoiced, and a split): held on
// the device until 114 is there, as 105's are (coach114Ready). A way 114 adds is held with them (WAYS_114): before 114
// the database's check would refuse it, so the engagement goes without it until then.
export const COLUMNS_114 = { engagements: ['sessions_a_month', 'instalments', 'deposit_percent', 'rest_due_on', 'split_percent'] };
const WAYS_114 = ['instalments', 'deposit', 'monthly_advance'];
const way114 = (table, c, row) => table === 'engagements' && c === 'invoicing' && WAYS_114.includes(row?.invoicing);
// Columns only migration 118 adds (item 61: the lengths a client may book and where the sessions are): held on the
// device until 118 is there, as 105's are (coach118Ready). Until then only 30, 60 and 90 minutes are offered.
export const COLUMNS_118 = { engagements: ['session_lengths', 'place_kind', 'place'] };
// Columns only migration 131 adds (cycle 6, h5: what the price is the price of, a package or a month, and a deposit as
// an amount): held on the device until 131 is there, as 118's are (coach131Ready).
export const COLUMNS_131 = { engagements: ['price_per', 'deposit_minor'] };
// Migration 130's "Who calls?" (cycle 6): kept on the device until 130 is there (coach130Ready), as 118's are.
export const COLUMNS_130 = { engagements: ['who_calls'], coach_cal_items: ['who_calls'] };
// Column only migration 136 adds (B44: a lead's quote carried on a client record while the lead stays a lead): held on
// the device until 136 is there (coach136Ready). Until then a lead becomes a client before a quote, as before.
export const COLUMNS_136 = { coach_leads: ['quote_profile_id'] };
// Column only migration 149 adds (cycle 8, money: a price set for another length of session): held on the device until
// 149 is there (coach149Ready). Until then every other length is pro rata, as it is with none set.
export const COLUMNS_149 = { engagements: ['length_prices'] };
// A 065 column holding its default (or nothing) is no change at all, so a row holding only that is sent whole as before.
const DEFAULT_065 = { agreement_kind: 'sessions', approval: 'not_needed', send_as: 'agreement' };
const isDefault065 = (c, v) => v == null || DEFAULT_065[c] === v || (c === 'overrides' && typeof v === 'object' && !Object.keys(v).length)
  || (c === 'defaults' && typeof v === 'object' && !Object.keys(v).length);
/** Whether this account is the owner, from the role this device last read (role.js keeps it) or the app's opening read. */
function ownerHere(userId) {
  return roleHere(userId) === 'owner';
}
/** The coach's role as this device knows it (kept, or the opening's answer), or null while it isn't known. */
function roleHere(userId) {
  const kept = readJson(deviceKey('cache', userId, 'coach-role'));
  if (kept && 'coach' in kept) return kept.coach?.role || null;
  const early = openingRole(userId);
  return early ? early.role || null : null;
}
// Columns only migration 052 adds to an older table: left out of a save until it is there. A row that holds one is
// then only PART sent: it stays marked unsent, so the device's copy stays in front and the whole row goes once 052 is there.
const CRM_COLUMNS = {
  coach_leads: ['stage_id', 'organisation', 'organisation_id', 'job_title', 'phone', 'value', 'currency', 'next_step', 'next_step_on',
    'next_step_time', 'referred_by', 'referred_by_person', 'network_person_id', 'last_contact_on', 'want_outcome', 'want_pain',
    'who_decides', 'who_funds', 'decide_when', 'won_at', 'won_profile_id', 'cold_at', 'cold_reason', 'cold_check_on', 'merged_into'],
  coach_todos: ['network_person_id', 'automation_id', 'board_item_id', 'from_email_ref'],
  coach_settings: ['crm'],
};
// Rows of one table that point at another row of the same table: the row
// pointed at is sent first (a series before the times that stand in for
// it, a call before its travel time, a lead before one merged into it).
const PARENT_COLUMNS = { coach_cal_items: ['series_id', 'travel_for'], coach_leads: ['merged_into'] };
// Read from the database but never written by a plain save (the database
// adds these rows itself, or a checked function does).
const READ_ONLY = READ_ONLY_TABLES; // copyWaiting.js, so Sign out can count what waits without this module
// Tables a coach may add to but never change: a save is sent as "add it
// unless it is there" (a plain upsert would need the right to change rows).
// 065's standard wording is insert only: a new standard is a new version, never a change to one (agreements link to it).
const ADD_ONLY = new Set(['client_files', 'client_view_requests', 'coach_automation_runs', 'coach_email_links', 'agreement_clause_standards']);
// Rows 059 makes room for in a table that is already there (run 8's 3, the keep-in-touch automation): 052 refuses
// the trigger 'catch_up_due', so until 059 is there the automation and its runs ("catchup:..." keys) stay on the
// device only, quietly, unsent, and go across once it is (moveAcross). Its to-dos are plain to-dos and go at once.
const HELD_UNTIL_059 = {
  coach_automations: (row) => row?.trigger === 'catch_up_due',
  coach_automation_runs: (row) => String(row?.event_key || '').startsWith('catchup:'),
};
const heldUntil059 = async (table, row) => Boolean(HELD_UNTIL_059[table]?.(row)) && (await coach059Ready()) !== true;
// Tables a coach may only mark: the one column a save may change.
const MARK_ONLY = { coach_notifications: ['read_at'] };
// Columns the database fills in; never sent with a save.
const DB_ONLY = ['created_at', 'updated_at'];
// The codes that mean the database will never take this row as it is.
const NEVER = new Set(['42501', '23503', '23001', '23514', '23505', '22023', '22P02', 'PGRST204']);
const NOT_YET_KEY = 'clarity-coach-not-yet';
const DAY_NOT_YET_KEY = 'clarity-coach-day-not-yet';
const CAL_NOT_YET_KEY = 'clarity-coach-cal-not-yet';
const CRM_NOT_YET_KEY = 'clarity-coach-crm-not-yet';
const NOT_YET_059_KEY = 'clarity-coach-059-not-yet';
const NOT_YET_061_KEY = 'clarity-coach-061-not-yet';
const NOT_YET_062_KEY = 'clarity-coach-062-not-yet';
export const NOT_YET_065_KEY = 'clarity-coach-065-not-yet';
const NOT_YET_MS = 60 * 60 * 1000;
const LOCAL = 'coach-local';

const localKey = (userId) => deviceKey(LOCAL, userId);
const cacheKey = (userId) => deviceKey('cache', userId, 'coach');
const EMPTY = Object.freeze({ rows: {}, marks: {} });

export const keyOf = (table, row) => (TABLES[table] || ['id']).map((c) => row?.[c]).join('|');

// What a page needs of a coaching-day row before it can draw it (the break-it tester, 20 Nov): a row without it is
// left out, as one whose key doesn't match is; a part of the wrong kind is put right. A good row is handed back as it is.
const isText = (v) => typeof v === 'string';
const isInstant = (v) => isText(v) && !Number.isNaN(new Date(v).getTime());
const isObject = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);
const SHAPES = {
  coach_todos: (r) => {
    if (!isText(r.title)) return null;
    if (Array.isArray(r.checklist ?? []) && (r.notes == null || isText(r.notes))) return r;
    return { ...r, checklist: Array.isArray(r.checklist) ? r.checklist : [], notes: isText(r.notes) ? r.notes : null };
  },
  coach_todo_lists: (r) => (isText(r.name) ? r : null),
  coach_todo_headings: (r) => (isText(r.name) ? r : null),
  coach_session_actions: (r) => (isText(r.title) ? r : null),
  coach_sessions: (r) => (isText(r.starts_at) && !Number.isNaN(new Date(r.starts_at).getTime()) ? (r.recap == null || isText(r.recap) ? r : { ...r, recap: null }) : null),
  // The calendar (051): a row a page can't place in time, or name, is left out.
  coach_cal_items: (r) => {
    if (!isText(r.title) || !isInstant(r.starts_at) || !isInstant(r.ends_at) || !isText(r.time_zone)) return null;
    if (Array.isArray(r.reminders ?? []) && Array.isArray(r.attachments ?? []) && (r.repeat_rule == null || isObject(r.repeat_rule))) return r;
    return { ...r, reminders: Array.isArray(r.reminders) ? r.reminders : [], attachments: Array.isArray(r.attachments) ? r.attachments : [], repeat_rule: isObject(r.repeat_rule) ? r.repeat_rule : null };
  },
  coach_open_blocks: (r) => (isInstant(r.starts_at) && isInstant(r.ends_at) && isText(r.time_zone) ? r : null),
  coach_poll_options: (r) => (isInstant(r.starts_at) && isInstant(r.ends_at) ? r : null),
  coach_bookings: (r) => (isText(r.name) && isInstant(r.starts_at) && isInstant(r.ends_at) ? (isObject(r.answers ?? {}) ? r : { ...r, answers: {} }) : null),
  coach_call_types: (r) => (isText(r.name) && isText(r.key) ? (Array.isArray(r.questions ?? []) ? r : { ...r, questions: [] }) : null),
  coach_polls: (r) => (isText(r.title) ? r : null),
  coach_poll_people: (r) => (isText(r.name) ? r : null),
  coach_booking_links: (r) => (isText(r.purpose) ? r : null),
  coach_leads: (r) => (isText(r.name) ? (isObject(r.answers ?? {}) ? r : { ...r, answers: {} }) : null),
  // Leads, the CRM and Network's columns (052): a row a page can't name or place is left out.
  coach_lead_stages: (r) => (isText(r.name) ? r : null),
  coach_lead_events: (r) => (isText(r.lead_id) && isText(r.kind) ? (isObject(r.data ?? {}) ? r : { ...r, data: {} }) : null),
  coach_automations: (r) => (isText(r.trigger) && isText(r.action) ? r : null),
  coach_automation_runs: (r) => (isText(r.automation_id) && isText(r.event_key) ? r : null),
  coach_boards: (r) => (isText(r.name) ? (Array.isArray(r.columns ?? []) ? r : { ...r, columns: [] }) : null),
  coach_board_stages: (r) => (isText(r.name) && isText(r.board_id) ? r : null),
  coach_board_items: (r) => (isText(r.title) && isText(r.board_id) ? (isObject(r.field_values ?? {}) ? r : { ...r, field_values: {} }) : null),
  coach_emails: (r) => (Array.isArray(r.to_people ?? []) && Array.isArray(r.cc_people ?? []) ? r : { ...r, to_people: Array.isArray(r.to_people) ? r.to_people : [], cc_people: Array.isArray(r.cc_people) ? r.cc_people : [] }),
  coach_email_waiting: (r) => (isText(r.email) ? r : null),
  client_check_ins: (r) => (isText(r.profile_id) && isText(r.due_on) ? r : null),
  organisation_deals: (r) => (isText(r.name) && isText(r.organisation_id) ? r : null),
  organisation_growth: (r) => (isText(r.title) && isText(r.organisation_id) ? r : null),
  network_columns: (r) => (isText(r.name) ? (Array.isArray(r.options ?? []) ? r : { ...r, options: [] }) : null),
  coach_sessions_older: (r) => (r.whole === true ? r : (isObject(r.held) && Number.isFinite(r.nudges) ? r : null)),
};

/** What the device keeps, read so that nothing kept by another version stops a page. */
export function tidyState(raw) {
  const out = { rows: {}, marks: {} };
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  for (const table of Object.keys(TABLES)) {
    const rows = raw.rows?.[table];
    if (!rows || typeof rows !== 'object' || Array.isArray(rows)) continue;
    for (const [k, kept] of Object.entries(rows)) {
      if (k === '__proto__' || !kept || typeof kept !== 'object' || Array.isArray(kept) || keyOf(table, kept) !== k) continue;
      const row = SHAPES[table] ? SHAPES[table](kept) : kept;
      if (!row) continue;
      (out.rows[table] ||= {})[k] = row;
      const m = raw.marks?.[table]?.[k];
      if (m && typeof m === 'object') (out.marks[table] ||= {})[k] = { sent: m.sent === true, gone: m.gone === true, refused: m.refused === true, ...(m.part === true ? { part: true } : {}) };
    }
  }
  return out;
}

// ---------------------------------------------------------------- the device copy, shared by every part of a page

const listeners = new Set();
const cache = new Map();
let readyNow = null; // what the last look at the database said
let generation = 0; // a test's reset: answers that arrive after it are dropped

// A large copy (scale check, 22 Nov). At 1,000 clients a coach's copy is 5 to 15 MB, over localStorage's limit, and
// writing it whole on every save took longer than a tap may. Once it holds more than BIG_ROWS rows (or localStorage
// refuses it) it is kept in IndexedDB instead, a table at a time and only the tables that changed (deviceCopy.js),
// while whatever hasn't reached the database stays in localStorage under clarity-coach-local:, marked `partial`, where
// a Sign out leaves it. Small copies (and every test of the run 1 to 6 suites) are kept exactly as before.
const BIG_ROWS = 2000;
const big = new Set(); // the accounts whose copy is in IndexedDB this visit
const hydrating = new Map(); // account -> the read of its IndexedDB copy
const hydrated = new Set(); // the accounts whose IndexedDB copy has been read (or skipped) this visit
const firstDone = new Set(); // the accounts whose first load this visit has answered (or couldn't be made)
const persisted = new Map(); // account -> { rows: { [table]: object }, marks: { [table]: object } } as last written there
const copyTimers = new Map();

const countOf = new WeakMap();
const tableCount = (rows) => {
  if (!rows) return 0;
  let n = countOf.get(rows);
  if (n == null) { n = Object.keys(rows).length; countOf.set(rows, n); }
  return n;
};
const totalRows = (state) => Object.values(state.rows).reduce((n, rows) => n + tableCount(rows), 0);

// What of one table hasn't reached the database ({ rows, marks } or null), worked out once per version of the table.
const unsentMemo = new WeakMap();
function unsentPart(table, rows, marks) {
  if (!rows) return null;
  const hit = unsentMemo.get(rows);
  if (hit && hit.marks === marks) return hit.part;
  let part = null;
  if (!READ_ONLY.has(table)) {
    for (const k of Object.keys(rows)) {
      const m = marks?.[k];
      if (!m?.sent || m.gone) {
        part ||= { rows: {}, marks: {} };
        part.rows[k] = rows[k];
        if (m) part.marks[k] = m;
      }
    }
  }
  unsentMemo.set(rows, { marks, part });
  return part;
}
function unsentState(state) {
  let out = null;
  for (const table of Object.keys(state.rows)) {
    const part = unsentPart(table, state.rows[table], state.marks[table]);
    if (!part) continue;
    out ||= { rows: {}, marks: {} };
    out.rows[table] = part.rows;
    out.marks[table] = part.marks;
  }
  return out;
}

/** `part`'s rows over `base`'s, table by table (a partial copy from localStorage over the whole one). */
function overlay(base, part) {
  if (!part || !Object.keys(part.rows).length) return base;
  const out = { rows: { ...base.rows }, marks: { ...base.marks } };
  for (const table of Object.keys(part.rows)) {
    out.rows[table] = { ...(base.rows[table] || {}), ...part.rows[table] };
    out.marks[table] = { ...(base.marks[table] || {}), ...(part.marks[table] || {}) };
  }
  return out;
}

const parseRaw = (raw) => { try { return raw ? JSON.parse(raw) : null; } catch { return null; } };

function read(userId) {
  if (!userId) return EMPTY;
  if (!cache.has(userId)) {
    cache.set(userId, tidyState(readJson(localKey(userId)) || readJson(cacheKey(userId))));
    if (deviceCopyAvailable()) copyChannel(); // another tab's changes to a large copy are heard from the start
    hydrate(userId);
  }
  return cache.get(userId);
}

/** Reads the IndexedDB copy once a visit: what it holds shows at once, under anything newer here. */
function hydrate(userId) {
  if (!userId) return Promise.resolve();
  if (hydrating.has(userId)) return hydrating.get(userId);
  const gen = generation;
  const done = () => {
    if (gen !== generation || hydrated.has(userId)) return;
    hydrated.add(userId);
    listeners.forEach((fn) => fn());
  };
  const run = (async () => {
    if (!deviceCopyAvailable()) return;
    // A copy that can't be read within a moment is skipped: the database's own load never waits on it.
    const copy = await Promise.race([readCopy(userId), new Promise((r) => { setTimeout(() => r(null), 2000); })]);
    if (!copy || gen !== generation) return;
    const kept = tidyState({ rows: Object.fromEntries(Object.entries(copy).map(([t, v]) => [t, v?.rows])), marks: Object.fromEntries(Object.entries(copy).map(([t, v]) => [t, v?.marks])) });
    big.add(userId);
    persisted.set(userId, { rows: { ...kept.rows }, marks: { ...kept.marks } });
    // What this tab already holds (localStorage's copy, or a save made since it opened) is newer: it wins, row by row.
    const now = cache.get(userId);
    const next = now && totalRows(now) ? overlay(kept, now) : kept;
    cache.set(userId, next);
    hydrated.add(userId);
    listeners.forEach((fn) => fn());
  })().catch(() => {}).finally(done);
  hydrating.set(userId, run);
  return run;
}

/**
 * Whether the device's copy has had its chance to show: read from IndexedDB (or none there, or too slow to wait
 * for). Until then the portal shows its blank page, never its empty states for a moment before the copy (UI
 * tester, scale check: a warm Today drew "No calls today" and a capacity of 0 for 0.3 s, then jumped).
 */
function copyShown(userId) {
  if (!userId || !deviceCopyAvailable()) return true;
  read(userId);
  return hydrated.has(userId);
}
export function useCoachCopyShown(userId) {
  return useSyncExternalStore(subscribe, () => copyShown(userId), () => true);
}

/**
 * Whether there is anything to show yet: rows on the device, or the first load has answered. A first visit on a
 * device has neither for a second or two (3 s on a slowed phone at Tim's scale): the portal then shows the turning
 * crosshair, never "You have no clients here yet." until the rows arrive (UI tester, scale check).
 */
function somethingToShow(userId) {
  if (!userId || partial.has(userId)) return true;
  // A copy left by a first screen alone (closed before the rest came) isn't whole, even after a load that couldn't be
  // made: the crosshair until this visit's own first screen or whole load (its waiting rows alone once showed as the
  // day, "No calls today" and 0 hours: the functionality tester).
  if (copyMarkOf(userId) === 'screen') return false;
  if (firstDone.has(userId)) return true;
  return totalRows(read(userId)) > 0;
}
/**
 * Whether this visit's first load has answered (or couldn't be made). Until it has, a page shown from the device's copy
 * says nothing is there only once it knows: Leads' empty line and a client's notes count wait for it (scale check
 * point 3; tidy follow-up 3).
 */
export function useCoachFirstLoaded(userId) {
  return useSyncExternalStore(subscribe, () => !userId || firstDone.has(userId), () => true);
}

export function useCoachSomethingToShow(userId) {
  return useSyncExternalStore(subscribe, () => somethingToShow(userId), () => true);
}

const anyUnsent = (state) => Object.keys(state.rows).some((table) => unsentPart(table, state.rows[table], state.marks[table]) !== null);

let channel = null;
function copyChannel() {
  if (channel !== null) return channel;
  try {
    channel = typeof globalThis.BroadcastChannel === 'function' ? new globalThis.BroadcastChannel('clarity-coach-copy') : false;
    // Another tab's change, for a large copy (the storage event only carries what waits to be sent).
    if (channel) {
      // Only the rows that tab changed, row by row: a whole table in place of this tab's let a load finishing in the
      // other tab take away a to-do just added here (break-it tester, scale check step 4).
      channel.onmessage = (e) => {
        const { userId, changes } = e.data || {};
        if (!userId || !changes || typeof changes !== 'object' || !cache.has(userId)) return;
        const now = cache.get(userId);
        const next = { rows: { ...now.rows }, marks: { ...now.marks } };
        for (const [t, v] of Object.entries(changes)) {
          if (!TABLES[t] || !v || typeof v !== 'object') continue;
          const rows = { ...(next.rows[t] || {}) };
          const marks = { ...(next.marks[t] || {}) };
          for (const [k, row] of Object.entries(v.rows || {})) {
            if (k === '__proto__') continue;
            if (row) { rows[k] = row; if (v.marks?.[k]) marks[k] = v.marks[k]; } else { delete rows[k]; delete marks[k]; }
          }
          // Only this table is tidied (every other table stays as it was, so it isn't written again here).
          const one = tidyState({ rows: { [t]: rows }, marks: { [t]: marks } });
          next.rows[t] = one.rows[t] || {};
          next.marks[t] = one.marks[t] || {};
        }
        const tidy = next;
        touchDifferences(userId, now, tidy);
        cache.set(userId, tidy);
        listeners.forEach((fn) => fn());
      };
    }
  } catch {
    channel = false;
  }
  return channel;
}

/** The tables that differ from what IndexedDB last took. */
function changedTables(userId, state) {
  const was = persisted.get(userId) || { rows: {}, marks: {} };
  const out = {};
  for (const t of new Set([...Object.keys(state.rows), ...Object.keys(was.rows)])) {
    if (state.rows[t] === was.rows[t] && state.marks[t] === was.marks[t]) continue;
    out[t] = state.rows[t] ? { rows: state.rows[t], marks: state.marks[t] || {} } : null;
  }
  return out;
}

function flushCopy(userId, token) {
  // Only the write still asked for: a Sign out since has let it go (onCopiesCleared, below).
  if (copyTimers.get(userId) !== token) return;
  copyTimers.delete(userId);
  const state = cache.get(userId);
  if (!state || !big.has(userId)) return;
  const tables = changedTables(userId, state);
  if (!Object.keys(tables).length) return;
  const was = persisted.get(userId) || { rows: {}, marks: {} };
  persisted.set(userId, { rows: { ...state.rows }, marks: { ...state.marks } });
  writeTables(userId, tables);
  try { copyChannel()?.postMessage({ userId, changes: changedRows(was, tables) }); } catch { /* another tab reads it next time */ }
}

/** Of each changed table, only the rows (and marks) that differ from what was last written: { [table]: { rows: { key: row | null }, marks } }. */
function changedRows(was, tables) {
  const out = {};
  for (const [t, now] of Object.entries(tables)) {
    const beforeRows = was.rows[t] || {};
    const beforeMarks = was.marks[t] || {};
    const rows = {};
    const marks = {};
    const nowRows = now?.rows || {};
    const nowMarks = now?.marks || {};
    for (const k of Object.keys(nowRows)) {
      if (nowRows[k] !== beforeRows[k] || nowMarks[k] !== beforeMarks[k]) { rows[k] = nowRows[k]; if (nowMarks[k]) marks[k] = nowMarks[k]; }
    }
    for (const k of Object.keys(beforeRows)) if (!Object.prototype.hasOwnProperty.call(nowRows, k)) rows[k] = null;
    if (Object.keys(rows).length) out[t] = { rows, marks };
  }
  return out;
}

// The copy is written after the page has drawn (a save never waits for it), and at once when the page is hidden.
function scheduleCopy(userId) {
  if (copyTimers.has(userId)) return;
  const later = typeof window !== 'undefined' && typeof window.requestIdleCallback === 'function'
    ? (fn) => window.requestIdleCallback(fn, { timeout: 1000 }) : (fn) => setTimeout(fn, 200);
  const token = {};
  copyTimers.set(userId, token);
  later(() => flushCopy(userId, token));
}
if (typeof window !== 'undefined' && typeof document !== 'undefined') {
  const flushAll = () => { for (const [userId, token] of [...copyTimers]) flushCopy(userId, token); };
  window.addEventListener('pagehide', flushAll);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flushAll(); });
}

function write(userId, next) {
  cache.set(userId, next);
  if (partial.has(userId)) {
    // Only a first screen (see "the first screen" below): never kept as the device's copy, only what waits to be sent.
    const part = unsentState(next);
    let ok = true;
    if (part) ok = writeJson(localKey(userId), { ...part, partial: true });
    listeners.forEach((fn) => fn());
    return ok;
  }
  // While something here hasn't reached the database it is kept where a
  // Sign out leaves it; once everything has, it is only the last data shown.
  const asCache = readyNow === true && !anyUnsent(next);
  let ok;
  if (!big.has(userId) && !(deviceCopyAvailable() && totalRows(next) > BIG_ROWS)) {
    ok = writeJson(asCache ? cacheKey(userId) : localKey(userId), next);
    if (ok) removeKey(asCache ? localKey(userId) : cacheKey(userId));
    else if (deviceCopyAvailable()) big.add(userId); // too big for localStorage: IndexedDB takes it
  }
  if (big.has(userId) || (ok === undefined && deviceCopyAvailable())) {
    big.add(userId);
    const part = asCache ? null : unsentState(next);
    if (part) {
      const raw = JSON.stringify({ ...part, partial: true });
      try {
        window.localStorage.setItem(localKey(userId), raw); rawSeen.set(userId, raw); ok = true;
      } catch {
        // Too much waiting to fit in localStorage (5,000 leads imported before 052; break-it tester, tidy follow-up
        // 3): the older waiting part kept there would be laid over IndexedDB's newer copy at the next visit, row by
        // row, and bring back older words. In its place goes only how many rows wait (`overflow`), so a Sign out
        // still counts them (copyWaiting.js), and IndexedDB, which holds the whole copy with its marks, is written at
        // once rather than when the page is idle.
        ok = false;
        const marker = JSON.stringify({ rows: {}, marks: {}, partial: true, overflow: coachRowsWaiting(part) });
        try { window.localStorage.setItem(localKey(userId), marker); rawSeen.set(userId, marker); } catch { removeKey(localKey(userId)); }
      }
    } else {
      removeKey(localKey(userId));
      ok = true;
    }
    removeKey(cacheKey(userId));
    scheduleCopy(userId);
    if (ok === false) flushCopy(userId, copyTimers.get(userId));
  }
  listeners.forEach((fn) => fn());
  return ok;
}

function subscribe(fn) {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}

// Another tab's change (the storage event) shows here too.
if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => {
    if (!e.key) return;
    const local = `clarity-${LOCAL}:`;
    const userId = e.key.startsWith(local) ? e.key.slice(local.length) : (/^clarity-cache:(.+):coach$/.exec(e.key) || [])[1];
    if (!userId || !e.newValue) return;
    // What the key holds now, not the event's own value: the event arrives after this tab may have written the key
    // itself, and a newer copy here must never be put back by another tab's older one (a to-do ticked in one tab and
    // deleted in the other came back in the deleting tab; fixer D, 22 Nov, as before the scale check).
    let now = null;
    try { now = window.localStorage.getItem(e.key); } catch { now = e.newValue; }
    if (now == null) return;
    const raw = parseRaw(now);
    // A large copy's waiting rows: laid over this tab's copy, never in place of it.
    const before = cache.get(userId);
    const { state: after, kept } = keepSent(before, raw?.partial ? overlay(read(userId), tidyState(raw)) : tidyState(raw));
    touchDifferences(userId, before, after);
    // What this tab had already sent is written back as sent, so it never waits on the device for good.
    if (kept) write(userId, after); else cache.set(userId, after);
    listeners.forEach((fn) => fn());
  });
}

/** The coach's data on this device, kept in step with every part of the page and every tab. */
export function useCoachStore(userId) {
  return useSyncExternalStore(subscribe, () => read(userId), () => EMPTY);
}

/** A table's rows, deleted ones left out. */
export function rowsOf(state, table) {
  const rows = state.rows[table];
  if (!rows) return [];
  const marks = state.marks[table] || {};
  return Object.entries(rows).filter(([k]) => !marks[k]?.gone).map(([, row]) => row);
}

const NO_TABLE = Object.freeze({});
const tableMemo = new WeakMap();
/**
 * Something worked out from one table's rows (`make(rowsOf(state, table))`), kept until that table changes: the frame
 * hands every page the same lists until their own table changes, so a page's own memos don't start again on every save
 * elsewhere. `name` tells apart the different things worked out from one table. Never change what it hands back.
 */
export function fromTable(state, table, name, make) {
  const rows = state.rows[table] || NO_TABLE;
  const marks = state.marks[table] || NO_TABLE;
  let m = tableMemo.get(rows);
  if (!m || m.marks !== marks) { m = { marks, out: new Map() }; tableMemo.set(rows, m); }
  const key = `${table}\u0000${name}`;
  if (!m.out.has(key)) m.out.set(key, make(rowsOf(state, table)));
  return m.out.get(key);
}

export const rowOf = (state, table, key) => {
  const row = state.rows[table]?.[key];
  return row && !state.marks[table]?.[key]?.gone ? row : null;
};

const rawSeen = new Map();
/**
 * The coach's data on this device as it stands this moment, read from the
 * device itself (never during a page's render): for a check made just
 * before a save, so a change made in another tab is seen even if this tab
 * hasn't heard of it yet. When the device holds something newer, this
 * tab's copy and its pages follow.
 */
export function coachState(userId) {
  if (!userId) return EMPTY;
  let raw = null;
  let key = localKey(userId);
  try {
    raw = window.localStorage.getItem(key);
    if (raw == null && !big.has(userId)) { key = cacheKey(userId); raw = window.localStorage.getItem(key); }
  } catch {
    return read(userId);
  }
  if (raw == null || (cache.has(userId) && rawSeen.get(userId) === raw)) return read(userId);
  rawSeen.set(userId, raw);
  const parsed = parseRaw(raw);
  if (parsed?.partial) {
    // A large copy: only what waits to be sent is in localStorage. Another tab's waiting rows go over this tab's copy.
    const before = read(userId);
    const part = tidyState(parsed);
    const differs = Object.keys(part.rows).some((t) => Object.keys(part.rows[t]).some((k) => JSON.stringify(part.rows[t][k]) !== JSON.stringify(before.rows[t]?.[k])
      || JSON.stringify(part.marks[t]?.[k]) !== JSON.stringify(before.marks[t]?.[k])));
    if (!differs) return before;
    const fresh = overlay(before, part);
    touchDifferences(userId, before, fresh);
    cache.set(userId, fresh);
    listeners.forEach((fn) => fn());
    return fresh;
  }
  const before = cache.get(userId);
  const { state: fresh, kept } = keepSent(before, tidyState(parsed));
  if (before && JSON.stringify(before) === JSON.stringify(fresh)) return before;
  touchDifferences(userId, before, fresh);
  if (kept) write(userId, fresh); else cache.set(userId, fresh);
  listeners.forEach((fn) => fn());
  return fresh;
}

/**
 * Another tab's whole copy over this tab's: a row it still marks as waiting that this tab has already sent, exactly as
 * it is there, keeps this tab's "sent". Two tabs saving at the same moment each wrote their copy, and the later one
 * carried the other's row as still waiting after it had reached the database, so it waited on the device for good
 * (the calendar's break-it tester, two tabs dragging open times at once). Returns the copy and whether it changed.
 */
function keepSent(before, after) {
  if (!before) return { state: after, kept: false };
  let kept = false;
  const marks = { ...after.marks };
  for (const t of Object.keys(after.rows)) {
    const was = before.marks[t];
    const wasRows = before.rows[t];
    if (!was || !wasRows) continue;
    let one = null;
    for (const [k, row] of Object.entries(after.rows[t])) {
      const m = after.marks[t]?.[k];
      if (m?.sent || m?.refused || m?.gone) continue;
      const b = was[k];
      if (!b?.sent || b.gone || !wasRows[k] || JSON.stringify(wasRows[k]) !== JSON.stringify(row)) continue;
      one ||= { ...(after.marks[t] || {}) };
      one[k] = b;
    }
    if (one) { marks[t] = one; kept = true; }
  }
  return kept ? { state: { rows: after.rows, marks }, kept } : { state: after, kept };
}

/** Is anything here still waiting to reach the database? */
export const coachWaiting = (userId) => anyUnsent(read(userId));

// ---------------------------------------------------------------- rows changed while a read was on its way

// A load takes 1 to 4 seconds at Tim's scale (the first tier on a phone, the later tier, a week of the calendar), and
// its rows are the database's as they were when it was ASKED. A row added, changed or deleted here (or heard from
// another tab) after that is newer than what the read brings: the merge leaves it as it is, so a to-do added while
// the page loads never vanishes, a deleted one never comes back and an edited note never goes back to its old words
// (break-it tester, scale check step 4). The next load brings the database's copy as before.
let touchSeq = 0;
const touched = new Map(); // account -> { last, rows: Map("table\u0000key" -> seq) }
const TOUCH_MAX = 5000;
function touch(userId, table, k) {
  if (!userId) return;
  let t = touched.get(userId);
  if (!t) { t = { last: 0, rows: new Map() }; touched.set(userId, t); }
  touchSeq += 1;
  const id = `${table}\u0000${k}`;
  t.rows.delete(id);
  t.rows.set(id, touchSeq);
  t.last = touchSeq;
  if (t.rows.size > TOUCH_MAX) t.rows.delete(t.rows.keys().next().value);
}
/** Where a read begins: rows touched after this are kept as they are when it is merged. */
const readBegins = () => touchSeq;
/** (table, key) => whether that row was touched here after `since`; null when nothing was. */
function touchedSince(userId, since) {
  const t = touched.get(userId);
  if (!t || t.last <= since) return null;
  return (table, k) => (t.rows.get(`${table}\u0000${k}`) || 0) > since;
}
/** Another tab's copy has replaced this tab's: the rows that differ count as touched here. */
function touchDifferences(userId, before, after) {
  if (!before) return;
  for (const table of new Set([...Object.keys(before.rows), ...Object.keys(after.rows)])) {
    const a = before.rows[table] || {};
    const b = after.rows[table] || {};
    if (a === b && before.marks[table] === after.marks[table]) continue;
    for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
      if (!sameRow(a[k], b[k]) || !sameMark(before.marks[table]?.[k], after.marks[table]?.[k])) touch(userId, table, k);
    }
  }
}

function setRow(state, table, row, mark) {
  const k = keyOf(table, row);
  return {
    rows: { ...state.rows, [table]: { ...(state.rows[table] || {}), [k]: row } },
    marks: { ...state.marks, [table]: { ...(state.marks[table] || {}), [k]: { sent: false, gone: false, refused: false, ...mark } } },
  };
}

function dropRow(state, table, k) {
  const rows = { ...(state.rows[table] || {}) };
  const marks = { ...(state.marks[table] || {}) };
  delete rows[k];
  delete marks[k];
  return { rows: { ...state.rows, [table]: rows }, marks: { ...state.marks, [table]: marks } };
}

function mark(userId, table, k, change) {
  const state = read(userId);
  if (!state.rows[table]?.[k]) return;
  touch(userId, table, k);
  write(userId, { rows: state.rows, marks: { ...state.marks, [table]: { ...(state.marks[table] || {}), [k]: { ...(state.marks[table]?.[k] || {}), ...change } } } });
}

/** Puts the database's copy of a row on the device, marked sent, while the device still holds `sentRow` (the version that went). */
function settle(userId, table, sentRow, dbRow) {
  const state = read(userId);
  const k = keyOf(table, sentRow);
  const here = state.rows[table]?.[k];
  if (here && here.updated_at !== sentRow.updated_at) return; // changed here again since: that change is still to go
  touch(userId, table, k);
  write(userId, setRow(state, table, dbRow, { sent: true }));
}

// ---------------------------------------------------------------- whether 049 is there

function notYet(key = NOT_YET_KEY) {
  try {
    const at = Number(window.localStorage.getItem(key));
    return Number.isFinite(at) && at > 0 && Date.now() - at < NOT_YET_MS && Date.now() >= at;
  } catch {
    return false;
  }
}

function noteNotYet(missing, key = NOT_YET_KEY) {
  try {
    if (missing) window.localStorage.setItem(key, String(Date.now()));
    else window.localStorage.removeItem(key);
  } catch {
    // Storage blocked: it is asked again next time.
  }
}

let asking = null;

// The "is this migration there yet?" looks (049, 050, 051, 052, 059, and 061 since Phase 6b run 1) are asked side by side, once a visit, not one
// after another (coach first screen run: five round trips in a row held a first visit up by about 0.35 s on a slowed
// phone). Each level still decides only once the level before it is there, exactly as before.
const probes = new Map();
function probe(table) {
  if (!probes.has(table)) {
    probes.set(table, tableReady(table).catch(() => null).then((there) => {
      // An answer that couldn't be told (offline) is asked again next time.
      if (there === null) probes.delete(table);
      return there;
    }));
  }
  return probes.get(table);
}
/**
 * Starts every look that the device doesn't already know the answer to, all at once. B53 (cycle 6): 062's and 065's
 * looks go out with the rest whenever the coach's role is known (kept, or the opening's answer), never one after
 * another behind 061's: on a brand-new device they had made Clients wait two more rounds (4 in all, 5 s at 1.2 s a
 * request; tests/coach/clients-first-paint.mjs).
 */
export function startProbes(userId = null) {
  const keys = [NOT_YET_KEY, DAY_NOT_YET_KEY, CAL_NOT_YET_KEY, CRM_NOT_YET_KEY, NOT_YET_059_KEY, NOT_YET_061_KEY];
  const known = [readyNow, dayReadyNow, calReadyNow, crmReadyNow, ready059Now, ready061Now];
  PROBE_TABLES.forEach((t, i) => { if (known[i] !== true && !notYet(keys[i])) probe(t); });
  // 062 (Finances) is looked for beside them: finance_settings by the owner's portal, associate_statements by an
  // associate's (coach062Ready asks the same, and probe() hands it this answer).
  const role = userId ? roleHere(userId) : null;
  const owner = ownerAsked || role === 'owner';
  if (ready062Now !== true && !notYet(NOT_YET_062_KEY) && (owner || role)) probe(owner ? 'finance_settings' : 'associate_statements');
  // 065 (agreements, quotes and invoicing) beside them too, for every coach (coach065Ready), unless 061 is known not there.
  if (ready065Now !== true && !notYet(NOT_YET_065_KEY) && ready061Now !== false && !notYet(NOT_YET_061_KEY)) probe('agreement_extras');
}

/**
 * Whether 049's tables are there: true, false (not yet), or null when it
 * can't be told (offline). "Not yet" is remembered for an hour, so the
 * browser's console shows one 404 an hour, not one a page.
 */
export async function coachReady() {
  if (readyNow === true) return true;
  if (notYet()) { readyNow = false; return false; }
  if (!asking) {
    asking = (async () => {
      try {
        const there = await probe('client_profiles');
        if (there === false) noteNotYet(true);
        if (there === true) noteNotYet(false);
        if (there !== null) readyNow = there;
        return there;
      } catch {
        return null;
      }
    })().finally(() => { asking = null; });
  }
  return asking;
}

/** What the last look said, without asking again: true, false or null (not asked yet). */
export const coachReadyNow = () => readyNow;

let dayReadyNow = null;
let askingDay = null;

/**
 * Whether migration 050's tables (the coaching day) are there: true, false
 * (not yet) or null (can't be told). Asked only once 049 is there, and
 * "not yet" is remembered for an hour, as above.
 */
export async function coachDayReady() {
  if (dayReadyNow === true) return true;
  if ((await coachReady()) !== true) return coachReadyNow() === false ? false : null;
  if (notYet(DAY_NOT_YET_KEY)) { dayReadyNow = false; return false; }
  if (!askingDay) {
    askingDay = (async () => {
      try {
        const there = await probe('coach_todos');
        if (there === false) noteNotYet(true, DAY_NOT_YET_KEY);
        if (there === true) noteNotYet(false, DAY_NOT_YET_KEY);
        if (there !== null) dayReadyNow = there;
        return there;
      } catch {
        return null;
      }
    })().finally(() => { askingDay = null; });
  }
  return askingDay;
}
export const coachDayReadyNow = () => dayReadyNow;

let calReadyNow = null;
let askingCal = null;

/**
 * Whether migration 051's tables (the calendar and booking) are there:
 * true, false (not yet) or null (can't be told). Asked only once 050 is
 * there (051 needs it), and "not yet" is remembered for an hour, as above.
 */
export async function coachCalReady() {
  if (calReadyNow === true) return true;
  if ((await coachDayReady()) !== true) return coachDayReadyNow() === false ? false : null;
  if (notYet(CAL_NOT_YET_KEY)) { calReadyNow = false; return false; }
  if (!askingCal) {
    askingCal = (async () => {
      try {
        const there = await probe('coach_cal_items');
        if (there === false) noteNotYet(true, CAL_NOT_YET_KEY);
        if (there === true) noteNotYet(false, CAL_NOT_YET_KEY);
        if (there !== null) calReadyNow = there;
        return there;
      } catch {
        return null;
      }
    })().finally(() => { askingCal = null; });
  }
  return askingCal;
}
export const coachCalReadyNow = () => calReadyNow;

let crmReadyNow = null;
let askingCrm = null;

/**
 * Whether migration 052's tables (Leads, the CRM and Network) are there:
 * true, false (not yet) or null (can't be told). Asked only once 051 is
 * there (052 needs it), and "not yet" is remembered for an hour, as above.
 */
export async function coachCrmReady() {
  if (crmReadyNow === true) return true;
  if ((await coachCalReady()) !== true) return coachCalReadyNow() === false ? false : null;
  if (notYet(CRM_NOT_YET_KEY)) { crmReadyNow = false; return false; }
  if (!askingCrm) {
    askingCrm = (async () => {
      try {
        const there = await probe('coach_lead_stages');
        if (there === false) noteNotYet(true, CRM_NOT_YET_KEY);
        if (there === true) noteNotYet(false, CRM_NOT_YET_KEY);
        if (there !== null) crmReadyNow = there;
        return there;
      } catch {
        return null;
      }
    })().finally(() => { askingCrm = null; });
  }
  return askingCrm;
}
export const coachCrmReadyNow = () => crmReadyNow;

let ready059Now = null;
let asking059 = null;

/**
 * Whether migration 059 is there (run 8: Google calendars for busy times,
 * and the keep-in-touch automation): true, false (not yet) or null (can't be
 * told). Asked only once 052 is there (059 follows 058), and "not yet" is
 * remembered for an hour, as above. It looks for coach_google_calendars.
 */
export async function coach059Ready() {
  if (ready059Now === true) return true;
  if ((await coachCrmReady()) !== true) return coachCrmReadyNow() === false ? false : null;
  if (notYet(NOT_YET_059_KEY)) { ready059Now = false; return false; }
  if (!asking059) {
    asking059 = (async () => {
      try {
        const there = await probe('coach_google_calendars');
        if (there === false) noteNotYet(true, NOT_YET_059_KEY);
        if (there === true) noteNotYet(false, NOT_YET_059_KEY);
        if (there !== null) ready059Now = there;
        return there;
      } catch {
        return null;
      }
    })().finally(() => { asking059 = null; });
  }
  return asking059;
}
export const coach059ReadyNow = () => ready059Now;

let ready061Now = null;
let asking061 = null;

/**
 * Whether migration 061 is there (Phase 6b run 1: agreements, invoices and
 * payments): true, false (not yet) or null (can't be told). Asked only once
 * 059 is there (061 needs 049 to 060), and "not yet" is remembered for an
 * hour, as above. It looks for agreements.
 */
export async function coach061Ready() {
  if (ready061Now === true) return true;
  if ((await coach059Ready()) !== true) return coach059ReadyNow() === false ? false : null;
  if (notYet(NOT_YET_061_KEY)) { ready061Now = false; return false; }
  if (!asking061) {
    asking061 = (async () => {
      try {
        const there = await probe('agreements');
        if (there === false) noteNotYet(true, NOT_YET_061_KEY);
        if (there === true) noteNotYet(false, NOT_YET_061_KEY);
        if (there !== null) ready061Now = there;
        return there;
      } catch {
        return null;
      }
    })().finally(() => { asking061 = null; });
  }
  return asking061;
}
export const coach061ReadyNow = () => ready061Now;

let ready062Now = null;
let asking062 = null;
let ownerAsked = false;

/**
 * Whether migration 062 is there (Phase 6b run 2: Finances): true, false (not yet) or null (can't be told). Asked
 * only once 061 is there (062 needs 049 to 061), and "not yet" is remembered for an hour, as above. The owner's
 * portal looks for finance_settings; an associate's for associate_statements, so it never asks for the owner's tables.
 */
export async function coach062Ready(owner = ownerAsked) {
  if (ready062Now === true) return true;
  if ((await coach061Ready()) !== true) return coach061ReadyNow() === false ? false : null;
  if (notYet(NOT_YET_062_KEY)) { ready062Now = false; return false; }
  if (!asking062) {
    asking062 = (async () => {
      try {
        // The owner looks for finance_settings; an associate for their own statements, never the owner's tables.
        const there = await probe(owner ? 'finance_settings' : 'associate_statements');
        if (there === false) noteNotYet(true, NOT_YET_062_KEY);
        if (there === true) noteNotYet(false, NOT_YET_062_KEY);
        if (there !== null) ready062Now = there;
        return there;
      } catch {
        return null;
      }
    })().finally(() => { asking062 = null; });
  }
  return asking062;
}
export const coach062ReadyNow = () => ready062Now;

let ready065Now = null;
let asking065 = null;

/**
 * Whether migration 065 is there (Phase 6b run 3: agreements, quotes and invoicing): true, false (not yet) or null
 * (can't be told). Asked only once 061 is there (065 needs 061 to 064), and "not yet" is remembered for an hour, as
 * above. It looks for agreement_extras, which every coach reads (their own).
 */
export async function coach065Ready() {
  if (ready065Now === true) return true;
  if ((await coach061Ready()) !== true) return coach061ReadyNow() === false ? false : null;
  if (notYet(NOT_YET_065_KEY)) { ready065Now = false; return false; }
  if (!asking065) {
    asking065 = (async () => {
      try {
        const there = await probe('agreement_extras');
        if (there === false) noteNotYet(true, NOT_YET_065_KEY);
        if (there === true) noteNotYet(false, NOT_YET_065_KEY);
        if (there !== null) ready065Now = there;
        return there;
      } catch {
        return null;
      }
    })().finally(() => { asking065 = null; });
  }
  return asking065;
}
export const coach065ReadyNow = () => ready065Now;

let ready098Now = null;
let asking098 = null;
const NOT_YET_098_KEY = 'clarity-coach-098-not-yet';

/**
 * Whether migration 098 is there (follow-up 16): true, false (not yet) or null (can't be told). It adds only columns,
 * so it asks for one of them (engagements.funding_agreement_id); "not yet" is remembered for an hour, as above. Until
 * then COLUMNS_098 stay on the device (forDb, heldBack).
 */
export async function coach098Ready() {
  if (ready098Now === true) return true;
  if ((await coachReady()) !== true) return null;
  if (notYet(NOT_YET_098_KEY)) { ready098Now = false; return false; }
  if (!asking098) {
    asking098 = (async () => {
      try {
        const { error } = await supabase.from('engagements').select('funding_agreement_id').limit(1);
        let there = null;
        if (!error) there = true;
        else if (error.code === '42703' || /column .* does not exist|could not find .* column/i.test(error.message || '')) there = false;
        if (there === false) noteNotYet(true, NOT_YET_098_KEY);
        if (there === true) noteNotYet(false, NOT_YET_098_KEY);
        if (there !== null) ready098Now = there;
        return there;
      } catch {
        return null;
      }
    })().finally(() => { asking098 = null; });
  }
  return asking098;
}
export const coach098ReadyNow = () => ready098Now;

let ready101Now = null;
let asking101 = null;
const NOT_YET_101_KEY = 'clarity-coach-101-not-yet';
/** Whether migration 101 is there (follow-up 17): asked as 098 is, by one of its columns (engagements.invoicing). */
export async function coach101Ready() {
  if (ready101Now === true) return true;
  if ((await coachReady()) !== true) return null;
  if (notYet(NOT_YET_101_KEY)) { ready101Now = false; return false; }
  if (!asking101) {
    asking101 = (async () => {
      try {
        const { error } = await supabase.from('engagements').select('invoicing').limit(1);
        let there = null;
        if (!error) there = true;
        else if (error.code === '42703' || /column .* does not exist|could not find .* column/i.test(error.message || '')) there = false;
        if (there === false) noteNotYet(true, NOT_YET_101_KEY);
        if (there === true) noteNotYet(false, NOT_YET_101_KEY);
        if (there !== null) ready101Now = there;
        return there;
      } catch {
        return null;
      }
    })().finally(() => { asking101 = null; });
  }
  return asking101;
}

let ready102Now = null;
let asking102 = null;
const NOT_YET_102_KEY = 'clarity-coach-102-not-yet';
/** Whether migration 102 is there (follow-up 18): asked as 098 is, by one of its columns (coach_todos.priority). */
export async function coach102Ready() {
  if (ready102Now === true) return true;
  if ((await coachReady()) !== true) return null;
  if (notYet(NOT_YET_102_KEY)) { ready102Now = false; return false; }
  if (!asking102) {
    asking102 = (async () => {
      try {
        const { error } = await supabase.from('coach_todos').select('priority').limit(1);
        let there = null;
        if (!error) there = true;
        else if (error.code === '42703' || /column .* does not exist|could not find .* column/i.test(error.message || '')) there = false;
        if (there === false) noteNotYet(true, NOT_YET_102_KEY);
        if (there === true) noteNotYet(false, NOT_YET_102_KEY);
        if (there !== null) ready102Now = there;
        return there;
      } catch {
        return null;
      }
    })().finally(() => { asking102 = null; });
  }
  return asking102;
}
export const coach102ReadyNow = () => ready102Now;

let ready104Now = null;
let asking104 = null;
const NOT_YET_104_KEY = 'clarity-coach-104-not-yet';
/** Whether migration 104 is there (cycle 3): asked as 102 is, by one of its columns (client_profiles.cc_email). */
export async function coach104Ready() {
  if (ready104Now === true) return true;
  if ((await coachReady()) !== true) return null;
  if (notYet(NOT_YET_104_KEY)) { ready104Now = false; return false; }
  if (!asking104) {
    asking104 = (async () => {
      try {
        const { error } = await supabase.from('client_profiles').select('cc_email').limit(1);
        let there = null;
        if (!error) there = true;
        else if (error.code === '42703' || /column .* does not exist|could not find .* column/i.test(error.message || '')) there = false;
        if (there === false) noteNotYet(true, NOT_YET_104_KEY);
        if (there === true) noteNotYet(false, NOT_YET_104_KEY);
        if (there !== null) ready104Now = there;
        return there;
      } catch {
        return null;
      }
    })().finally(() => { asking104 = null; });
  }
  return asking104;
}
export const coach104ReadyNow = () => ready104Now;
let ready105Now = null;
let asking105 = null;
const NOT_YET_105_KEY = 'clarity-coach-105-not-yet';
/** Whether migration 105 is there (cycle 4, B12): asked as 098 is, by one of its columns (engagements.invoiced_from). */
export async function coach105Ready() {
  if (ready105Now === true) return true;
  if ((await coachReady()) !== true) return null;
  if (notYet(NOT_YET_105_KEY)) { ready105Now = false; return false; }
  if (!asking105) {
    asking105 = (async () => {
      try {
        const { error } = await supabase.from('engagements').select('invoiced_from').limit(1);
        let there = null;
        if (!error) there = true;
        else if (error.code === '42703' || /column .* does not exist|could not find .* column/i.test(error.message || '')) there = false;
        if (there === false) noteNotYet(true, NOT_YET_105_KEY);
        if (there === true) noteNotYet(false, NOT_YET_105_KEY);
        if (there !== null) ready105Now = there;
        return there;
      } catch {
        return null;
      }
    })().finally(() => { asking105 = null; });
  }
  return asking105;
}
export const coach105ReadyNow = () => ready105Now;
let ready118Now = null;
let asking118 = null;
const NOT_YET_118_KEY = 'clarity-coach-118-not-yet';
/** Whether migration 118 is there (item 61): asked as 105 is, by one of its columns (engagements.session_lengths). */
export async function coach118Ready() {
  if (ready118Now === true) return true;
  if ((await coachReady()) !== true) return null;
  if (notYet(NOT_YET_118_KEY)) { ready118Now = false; return false; }
  if (!asking118) {
    asking118 = (async () => {
      try {
        const { error } = await supabase.from('engagements').select('session_lengths').limit(1);
        let there = null;
        if (!error) there = true;
        else if (error.code === '42703' || /column .* does not exist|could not find .* column/i.test(error.message || '')) there = false;
        if (there === false) noteNotYet(true, NOT_YET_118_KEY);
        if (there === true) noteNotYet(false, NOT_YET_118_KEY);
        if (there !== null) ready118Now = there;
        return there;
      } catch {
        return null;
      }
    })().finally(() => { asking118 = null; });
  }
  return asking118;
}
export const coach118ReadyNow = () => ready118Now;
let ready131Now = null;
let asking131 = null;
const NOT_YET_131_KEY = 'clarity-coach-131-not-yet';
/** Whether migration 131 is there (cycle 6, h5): asked as 118 is, by one of its columns (engagements.price_per). */
export async function coach131Ready() {
  if (ready131Now === true) return true;
  if ((await coachReady()) !== true) return null;
  if (notYet(NOT_YET_131_KEY)) { ready131Now = false; return false; }
  if (!asking131) {
    asking131 = (async () => {
      try {
        const { error } = await supabase.from('engagements').select('price_per').limit(1);
        let there = null;
        if (!error) there = true;
        else if (error.code === '42703' || /column .* does not exist|could not find .* column/i.test(error.message || '')) there = false;
        if (there === false) noteNotYet(true, NOT_YET_131_KEY);
        if (there === true) noteNotYet(false, NOT_YET_131_KEY);
        if (there !== null) ready131Now = there;
        return there;
      } catch {
        return null;
      }
    })().finally(() => { asking131 = null; });
  }
  return asking131;
}
export const coach131ReadyNow = () => ready131Now;
let ready130Now = null;
let asking130 = null;
const NOT_YET_130_KEY = 'clarity-coach-130-not-yet';
/** Whether migration 130 is there (cycle 6, Who calls?): asked as 118 is, by its column engagements.who_calls. */
export async function coach130Ready() {
  if (ready130Now === true) return true;
  if ((await coachReady()) !== true) return null;
  if (notYet(NOT_YET_130_KEY)) { ready130Now = false; return false; }
  if (!asking130) {
    asking130 = (async () => {
      try {
        const { error } = await supabase.from('engagements').select('who_calls').limit(1);
        let there = null;
        if (!error) there = true;
        else if (error.code === '42703' || /column .* does not exist|could not find .* column/i.test(error.message || '')) there = false;
        if (there === false) noteNotYet(true, NOT_YET_130_KEY);
        if (there === true) noteNotYet(false, NOT_YET_130_KEY);
        if (there !== null) ready130Now = there;
        return there;
      } catch {
        return null;
      }
    })().finally(() => { asking130 = null; });
  }
  return asking130;
}
export const coach130ReadyNow = () => ready130Now;
let ready136Now = null;
let asking136 = null;
const NOT_YET_136_KEY = 'clarity-coach-136-not-yet';
/** Whether migration 136 is there (B44): asked as 118 is, by its column (coach_leads.quote_profile_id). */
export async function coach136Ready() {
  if (ready136Now === true) return true;
  if ((await coachReady()) !== true) return null;
  if (notYet(NOT_YET_136_KEY)) { ready136Now = false; return false; }
  if (!asking136) {
    asking136 = (async () => {
      try {
        const { error } = await supabase.from('coach_leads').select('quote_profile_id').limit(1);
        let there = null;
        if (!error) there = true;
        else if (error.code === '42703' || /column .* does not exist|could not find .* column/i.test(error.message || '')) there = false;
        if (there === false) noteNotYet(true, NOT_YET_136_KEY);
        if (there === true) noteNotYet(false, NOT_YET_136_KEY);
        if (there !== null) ready136Now = there;
        return there;
      } catch {
        return null;
      }
    })().finally(() => { asking136 = null; });
  }
  return asking136;
}
export const coach136ReadyNow = () => ready136Now;
let ready149Now = null;
let asking149 = null;
const NOT_YET_149_KEY = 'clarity-coach-149-not-yet';
/** Whether migration 149 is there (a price for another length): asked as 136 is, by its column (engagements.length_prices). */
export async function coach149Ready() {
  if (ready149Now === true) return true;
  if ((await coachReady()) !== true) return null;
  if (notYet(NOT_YET_149_KEY)) { ready149Now = false; return false; }
  if (!asking149) {
    asking149 = (async () => {
      try {
        const { error } = await supabase.from('engagements').select('length_prices').limit(1);
        let there = null;
        if (!error) there = true;
        else if (error.code === '42703' || /column .* does not exist|could not find .* column/i.test(error.message || '')) there = false;
        if (there === false) noteNotYet(true, NOT_YET_149_KEY);
        if (there === true) noteNotYet(false, NOT_YET_149_KEY);
        if (there !== null) ready149Now = there;
        return there;
      } catch {
        return null;
      }
    })().finally(() => { asking149 = null; });
  }
  return asking149;
}
export const coach149ReadyNow = () => ready149Now;

let ready114Now = null;
let asking114 = null;
const NOT_YET_114_KEY = 'clarity-coach-114-not-yet';
/** Whether migration 114 is there (cycle 5, F17.3): asked as 105 is, by one of its columns (engagements.split_percent). */
export async function coach114Ready() {
  if (ready114Now === true) return true;
  if ((await coachReady()) !== true) return null;
  if (notYet(NOT_YET_114_KEY)) { ready114Now = false; return false; }
  if (!asking114) {
    asking114 = (async () => {
      try {
        const { error } = await supabase.from('engagements').select('split_percent').limit(1);
        let there = null;
        if (!error) there = true;
        else if (error.code === '42703' || /column .* does not exist|could not find .* column/i.test(error.message || '')) there = false;
        if (there === false) noteNotYet(true, NOT_YET_114_KEY);
        if (there === true) noteNotYet(false, NOT_YET_114_KEY);
        if (there !== null) ready114Now = there;
        return there;
      } catch {
        return null;
      }
    })().finally(() => { asking114 = null; });
  }
  return asking114;
}
export const coach114ReadyNow = () => ready114Now;

/** Is this table's home in the database yet? */
async function tableThere(table) {
  if ((await coachReady()) !== true) return false;
  if (AGREEMENT_TABLES.has(table)) return (await coach065Ready()) === true;
  if (FINANCE_TABLES.has(table)) return (await coach062Ready()) === true;
  if (BILLING_TABLES.has(table)) return (await coach061Ready()) === true;
  if (BUSY_TABLES.has(table)) return (await coach059Ready()) === true;
  if (CRM_TABLES.has(table)) return (await coachCrmReady()) === true;
  if (CAL_TABLES.has(table)) return (await coachCalReady()) === true;
  return DAY_TABLES.has(table) ? (await coachDayReady()) === true : true;
}

// ---------------------------------------------------------------- saving

// Columns only the database's own functions set. 049's client_profiles_guard refuses a plain save that carries
// user_id even unchanged, because an upsert is checked as an insert before it becomes an update: every save of a
// client whose account is linked was refused (scale check, step 4). The account is linked only by accepting the
// invite, so a save never sends it.
// Columns only the database writes (080: Fathom's draft marks, and Did it happen?'s answer through its own function),
// never sent back from a device's copy, which may be older.
const SET_BY_DB = {
  client_profiles: ['user_id', 'account_deleted_at', 'invite_emailed_at', 'fathom_emails'], // 164's extra emails are client_fathom_email_add's alone; 082's mark is the database's alone (its guard refuses any other writer); 123's the server's alone (B54)
  coach_sessions: ['summary_ready_at', 'summary_source'],
  coach_todos: ['reminded_at'], // 102: when a reminder was told, the reminder run's alone
  coach_session_actions: ['happened', 'happened_at', 'happened_by', 'from_fathom'],
};
const forDb = (table, row) => Object.fromEntries(Object.entries(row).filter(([c]) => !DB_ONLY.includes(c)
  && !SET_BY_DB[table]?.includes(c)
  && !(dayReadyNow !== true && DAY_COLUMNS[table]?.includes(c))
  && !(crmReadyNow !== true && CRM_COLUMNS[table]?.includes(c))
  && !(ready065Now !== true && COLUMNS_065[table]?.includes(c))
  && !(ready098Now !== true && COLUMNS_098[table]?.includes(c))
  && !(ready101Now !== true && COLUMNS_101[table]?.includes(c))
  && !(ready102Now !== true && COLUMNS_102[table]?.includes(c))
  && !(ready104Now !== true && COLUMNS_104[table]?.includes(c))
  && !(ready105Now !== true && COLUMNS_105[table]?.includes(c))
  && !(ready114Now !== true && (COLUMNS_114[table]?.includes(c) || way114(table, c, row)))
  && !(ready118Now !== true && COLUMNS_118[table]?.includes(c))
  && !(ready131Now !== true && COLUMNS_131[table]?.includes(c))
  && !(ready130Now !== true && COLUMNS_130[table]?.includes(c))
  && !(ready136Now !== true && COLUMNS_136[table]?.includes(c))
  && !(ready149Now !== true && COLUMNS_149[table]?.includes(c))));
export const rowForDb = forDb;
/** Does this row hold something of 052's that the database can't take yet? */
const heldBack = (table, row) => (crmReadyNow !== true && Boolean(CRM_COLUMNS[table]?.some((c) => row[c] != null && !(c === 'currency' && row[c] === 'GBP')
  && !(c === 'crm' && Object.keys(row[c] || {}).length === 0))))
  || (ready065Now !== true && Boolean(COLUMNS_065[table]?.some((c) => !isDefault065(c, row[c]))))
  || (ready098Now !== true && Boolean(COLUMNS_098[table]?.some((c) => row[c] != null && row[c] !== '')))
  || (ready101Now !== true && Boolean(COLUMNS_101[table]?.some((c) => row[c] != null && row[c] !== '')))
  || (ready102Now !== true && Boolean(COLUMNS_102[table]?.some((c) => row[c] != null && row[c] !== '' && !(c === 'priority' && (row[c] === 4 || (row[c] === 1 && row.important))))))
  || (ready104Now !== true && Boolean(COLUMNS_104[table]?.some((c) => row[c] != null && row[c] !== '')))
  || (ready105Now !== true && Boolean(COLUMNS_105[table]?.some((c) => row[c] != null && row[c] !== '')))
  || (ready114Now !== true && (Boolean(COLUMNS_114[table]?.some((c) => row[c] != null && row[c] !== '')) || way114(table, 'invoicing', row)))
  || (ready118Now !== true && Boolean(COLUMNS_118[table]?.some((c) => row[c] != null && row[c] !== '')))
  || (ready131Now !== true && Boolean(COLUMNS_131[table]?.some((c) => row[c] != null && row[c] !== '')))
  || (ready130Now !== true && Boolean(COLUMNS_130[table]?.some((c) => row[c] != null && row[c] !== '')))
  || (ready136Now !== true && Boolean(COLUMNS_136[table]?.some((c) => row[c] != null && row[c] !== '')))
  || (ready149Now !== true && Boolean(COLUMNS_149[table]?.some((c) => row[c] != null && row[c] !== '')));

// Rows whose own save is on its way: moveAcross leaves them alone, so a load straight after a new row never sends it a
// second time while the first is in flight (a second upsert takes another agreement number; FX4, P4).
const inFlight = new Set();

async function send(userId, table, row, { basedOn = null, fresh = false } = {}) {
  const k = keyOf(table, row);
  if (await heldUntil059(table, row)) return 'device'; // kept here, unsent, until 059 is there
  if (COLUMNS_098[table] && ready098Now !== true && COLUMNS_098[table].some((c) => row[c] != null)) await coach098Ready(); // 098's columns go once it is known to be there
  if (COLUMNS_101[table] && ready101Now !== true && COLUMNS_101[table].some((c) => row[c] != null)) await coach101Ready();
  if (COLUMNS_102[table] && ready102Now !== true && COLUMNS_102[table].some((c) => row[c] != null)) await coach102Ready();
  if (COLUMNS_104[table] && ready104Now !== true && COLUMNS_104[table].some((c) => row[c] != null)) await coach104Ready();
  if (COLUMNS_105[table] && ready105Now !== true && COLUMNS_105[table].some((c) => row[c] != null)) await coach105Ready();
  if (COLUMNS_114[table] && ready114Now !== true && (COLUMNS_114[table].some((c) => row[c] != null) || way114(table, 'invoicing', row))) await coach114Ready();
  if (COLUMNS_118[table] && ready118Now !== true && COLUMNS_118[table].some((c) => row[c] != null)) await coach118Ready();
  if (COLUMNS_131[table] && ready131Now !== true && COLUMNS_131[table].some((c) => row[c] != null)) await coach131Ready();
  if (COLUMNS_130[table] && ready130Now !== true && COLUMNS_130[table].some((c) => row[c] != null)) await coach130Ready();
  if (COLUMNS_136[table] && ready136Now !== true && COLUMNS_136[table].some((c) => row[c] != null)) await coach136Ready();
  if (COLUMNS_149[table] && ready149Now !== true && COLUMNS_149[table].some((c) => row[c] != null)) await coach149Ready();
  const flightKey = `${userId}|${table}|${k}`;
  inFlight.add(flightKey);
  try {
    // basedOn: "only if the database's row is still at this version" (syncQueue's performBased); fresh: only if there
    // is no row yet, so a stale tab never writes over one another device made (saveChange below).
    const op = MARK_ONLY[table]
      ? { table, kind: 'update', values: Object.fromEntries(MARK_ONLY[table].map((c) => [c, row[c] ?? null])), match: Object.fromEntries(TABLES[table].map((c) => [c, row[c]])) }
      : { table, kind: 'upsert', values: forDb(table, row), onConflict: TABLES[table].join(','), ...(ADD_ONLY.has(table) || fresh ? { ignoreDuplicates: true } : {}),
        ...(basedOn && !MARK_ONLY[table] ? { basedOn } : {}) };
    const part = heldBack(table, row);
    const answer = await saveOrQueue(userId, op);
    if (answer.status === 'saved' && fresh && !ADD_ONLY.has(table) && Array.isArray(answer.data) && !answer.data.some((r) => r && keyOf(table, r) === k)) {
      // Nothing written: another tab or device made this row first. The device shows the database's, and the page says so.
      const there = await rowThere(table, row);
      if (there) settle(userId, table, row, there);
      return 'superseded';
    }
    if (answer.status === 'saved') {
      mark(userId, table, k, part ? { sent: false, refused: false, part: true } : { sent: true, refused: false, part: false });
      // The database's own copy (its updated_at, and anything its guards kept: a sent recap, a merge, Won or Cold)
      // replaces the device's, unless the row has changed here again since this save left.
      const there = Array.isArray(answer.data) ? answer.data.find((r) => r && keyOf(table, r) === k) : null;
      if (there && !part) settle(userId, table, row, { ...row, ...there });
    }
    // Refused because the row changed in another tab or device since this one read it (a guarded row, syncQueue's
    // basedOn): the device goes back to the database's copy, and the page says so.
    if (answer.status === 'superseded' && answer.row) settle(userId, table, row, answer.row);
    return answer.status === 'saved' && part ? 'device' : answer.status;
  } catch (error) {
    if (NEVER.has(error?.code)) mark(userId, table, k, { refused: true });
    throw error;
  } finally {
    inFlight.delete(flightKey);
  }
}

/**
 * Keeps a row (new or changed) on the device at once, then sends it when
 * the tables are there. Resolves 'saved', 'queued' (it will sync) or
 * 'device' (kept on the device: 049 hasn't run yet). Rejects only when the
 * database answered with a real refusal; the row then stays on the device.
 */
export async function saveRow(userId, table, row, sendAs = {}) {
  if (!userId || !TABLES[table]) throw new Error(`Not a coach table: ${table}`);
  const stamped = { ...row, updated_at: new Date().toISOString() };
  if (!stamped.created_at) stamped.created_at = stamped.updated_at;
  touch(userId, table, keyOf(table, stamped));
  write(userId, setRow(read(userId), table, stamped));
  if (READ_ONLY.has(table)) return 'device';
  if (!(await tableThere(table))) return 'device';
  return send(userId, table, stamped, sendAs);
}

/** The database's own copy of a row, by its key; null when it can't be read. */
async function rowThere(table, row) {
  try {
    let q = supabase.from(table).select('*');
    for (const c of TABLES[table]) q = q.eq(c, row[c]);
    const { data, error } = await q.limit(1);
    return error ? null : data?.[0] || null;
  } catch {
    return null;
  }
}

/** The row as this device holds it now (another tab's saves included), by its key; null when there is none. */
export function rowNow(userId, table, keyRow) {
  return read(userId).rows[table]?.[keyOf(table, keyRow)] || null;
}

/** Whether the device's copy of this row is the database's own (sent, not changed here since): its updated_at is the database's. */
export function rowSent(userId, table, keyRow) {
  return read(userId).marks[table]?.[keyOf(table, keyRow)]?.sent === true;
}

/**
 * Saves only the columns a panel changed (`change`), put onto the row as this device holds it NOW, never the panel's
 * older copy, so another tab's edit to other columns is kept (break-it tester, 6b run 2: Finances' settings and
 * targets). `basedOn` is the row's updated_at as the panel opened it (null: there was no row; undefined: no check).
 * When the row has moved on since, nothing is written and it resolves 'superseded' (the device shows the newest row;
 * the page says SUPERSEDED_MESSAGE): here, when this device already holds the newer row, or in the database ("only if
 * unchanged" since the version this device holds; "only if there is none" for a new row), when another device made it.
 * Resolves 'saved', 'queued', 'device' or 'superseded'.
 */
export async function saveChange(userId, table, keyRow, change, { basedOn } = {}) {
  if (!userId || !TABLES[table]) throw new Error(`Not a coach table: ${table}`);
  const state = read(userId);
  const k = keyOf(table, keyRow);
  const now = state.rows[table]?.[k] || null;
  if (basedOn !== undefined && (now?.updated_at ?? null) !== (basedOn ?? null)) return 'superseded';
  const next = { ...(now || { id: newId() }), ...keyRow, ...change };
  // The database's version is known only once the row has reached it (its updated_at is then the database's own).
  const sent = Boolean(now) && state.marks[table]?.[k]?.sent === true;
  return saveRow(userId, table, next, { basedOn: sent ? now.updated_at : null, fresh: !now });
}

/**
 * Several saveChange steps ({ table, key, change, basedOn }) as one save: when any row has moved on here since its
 * panel opened, none is written ('superseded'); otherwise each goes in turn, stopping at the first the database
 * refuses as moved on. Resolves the weakest answer, as saveRows does.
 */
export async function saveChanges(userId, steps) {
  const state = read(userId);
  const stale = (steps || []).some(({ table, key, basedOn }) => basedOn !== undefined
    && ((state.rows[table]?.[keyOf(table, key)]?.updated_at ?? null) !== (basedOn ?? null)));
  if (stale) return 'superseded';
  let worst = 'saved';
  for (const { table, key, change, basedOn } of steps || []) {
    const status = await saveChange(userId, table, key, change, { basedOn });
    if (status === 'superseded') return 'superseded';
    if (status !== 'saved') worst = status;
  }
  return worst;
}

/** Several rows at once, parents first; resolves the weakest of their answers. */
export async function saveRows(userId, pairs) {
  let state = read(userId);
  const now = new Date().toISOString();
  const stamped = pairs.map(([table, row]) => [table, { ...row, updated_at: now, created_at: row.created_at || now }]);
  for (const [table, row] of stamped) { touch(userId, table, keyOf(table, row)); state = setRow(state, table, row); }
  write(userId, state);
  if ((await coachReady()) !== true) return 'device';
  let worst = 'saved';
  let superseded = false;
  for (const [table, row] of stamped) {
    if (READ_ONLY.has(table)) continue;
    if (!(await tableThere(table))) { worst = 'device'; continue; }
    const status = await send(userId, table, row);
    if (status === 'superseded') superseded = true;
    else if (status !== 'saved') worst = status;
  }
  return superseded ? 'superseded' : worst;
}

/**
 * Rows a background round worked out from what this device held (the Google Calendar and Zoom sync, calSync.jsx), one
 * at a time. Each whole row goes "only if the database's row is still the version this device holds" whenever the
 * device's copy is the database's own (sent), so a tab that read a call before another tab, device or the server moved
 * it never writes the old time back (B21, cycle 3: a second tab's Zoom round put a moved call back at its old time, the
 * session following it, and the client was never told). A row that has moved on is refused quietly: the device takes
 * the database's copy and the next round works from that. A row this device changed and hasn't sent yet goes as
 * saveRows sends it. Resolves 'saved', 'queued', 'device' or 'superseded' (the worst of them).
 * @param {string} userId   @param {[string, object][]} pairs
 */
export async function saveRowsBased(userId, pairs) {
  let worst = 'saved';
  let superseded = false;
  for (const [table, row] of pairs) {
    const now = rowNow(userId, table, row);
    const basedOn = now && rowSent(userId, table, row) && now.updated_at ? now.updated_at : null;
    const status = await saveRow(userId, table, row, basedOn ? { basedOn } : {});
    if (status === 'superseded') superseded = true;
    else if (status !== 'saved') worst = status;
  }
  return superseded ? 'superseded' : worst;
}

/**
 * FM18 (cycle 31): rows saved "only if the call is still where this tab saw it". `based` lists the moved or edited
 * rows ({ table, id, starts_at, ends_at }) with the times the panel or the drag opened them with. When another tab on
 * this device (its copy, read fresh from the device) or another tab or device (the database's row, read now) has moved
 * the call since, nothing is written and it resolves 'moved': the stale tab never wins, so the client gets one notice
 * (095 writes one per move). Otherwise each based row goes "only if the database's row is still the version just read"
 * (syncQueue's basedOn), closing the gap between the read and the write, then the rest as saveRows sends them.
 * Offline (the read can't be made) it saves as saveRows does. Resolves 'moved', 'saved', 'queued', 'device' or 'superseded'.
 */
export async function saveRowsIfUnmoved(userId, pairs, based = []) {
  if (!based.length) return saveRows(userId, pairs);
  const here = coachState(userId);
  if (based.some((b) => { const row = here.rows[b.table]?.[keyOf(b.table, b)]; return row && !stillAt(row, b); })) return 'moved';
  const versions = new Map();
  if ((await coachReady()) === true) {
    for (const b of based) {
      if (!(await tableThere(b.table))) continue;
      let there;
      try {
        const { data, error } = await supabase.from(b.table).select('*').eq('id', b.id).limit(1);
        if (error) continue;
        there = data?.[0] || null;
      } catch { continue; }
      if (!there) continue;
      if (!stillAt(there, b)) { settle(userId, b.table, read(userId).rows[b.table]?.[keyOf(b.table, b)] || { id: b.id }, there); return 'moved'; }
      if (there.updated_at) versions.set(`${b.table}|${b.id}`, there.updated_at);
    }
  }
  let worst = 'saved';
  const rest = [];
  for (const pair of pairs) {
    const [table, row] = pair;
    const basedOn = versions.get(`${table}|${row.id}`);
    if (!basedOn) { rest.push(pair); continue; }
    const status = await saveRow(userId, table, row, { basedOn });
    if (status === 'superseded') return 'moved';
    if (status !== 'saved') worst = status;
  }
  if (rest.length) {
    const status = await saveRows(userId, rest);
    if (status !== 'saved') worst = status;
  }
  return worst;
}

/**
 * Deletes a row here at once and in the database when the tables are
 * there. Returns the row it removed (for Undo: save it again), or null.
 */
export async function removeRow(userId, table, key) {
  const state = read(userId);
  const row = state.rows[table]?.[key];
  if (!row) return null;
  const wasSent = state.marks[table]?.[key]?.sent === true;
  touch(userId, table, key);
  if (!wasSent) {
    write(userId, dropRow(state, table, key));
    // It may be on its way in the queue: its delete follows it there.
    if (!(await tableThere(table))) return row;
  } else {
    mark(userId, table, key, { gone: true });
  }
  if (!(await tableThere(table))) return row;
  try {
    const match = Object.fromEntries(TABLES[table].map((c) => [c, row[c]]));
    const answer = await saveOrQueue(userId, { table, kind: 'delete', match });
    if (answer.status === 'saved' && read(userId).marks[table]?.[key]?.gone) { touch(userId, table, key); write(userId, dropRow(read(userId), table, key)); }
  } catch (error) {
    if (!NEVER.has(error?.code)) throw error;
    // Refused: it is still in the database, so it shows again.
    mark(userId, table, key, { gone: false });
    throw error;
  }
  return row;
}

/** Takes rows off the device only (what a checked function has already deleted in the database). */
export function forgetRows(userId, pairs) {
  let state = read(userId);
  for (const [table, key] of pairs) if (state.rows[table]?.[key]) { touch(userId, table, key); state = dropRow(state, table, key); }
  write(userId, state);
}

/**
 * B443 (cycle 33; 194): once an Undo has put a cancelled call back, the cancellation still waiting to go (095's notice,
 * due 15 seconds after the cancel) is taken back, with the call's own "booked" notice the Undo just made, so nobody is
 * told anything, as Google Calendar's Undo. Resolves how many it took back, or null when it can't be asked (offline, or
 * before Tim runs 194: 095's notices then still tell the cancel and the call put back together as nothing, noticeJobs).
 */
export async function withdrawCallNotices(itemId) {
  if (!itemId || (await coachReady()) !== true) return null;
  try {
    const { data, error } = await supabase.rpc('coach_withdraw_call_notices', { p_item: itemId });
    return error ? null : Number(data) || 0;
  } catch { return null; }
}

/** Puts rows on the device as the database has them (what a checked function has just written). */
export function noteRows(userId, pairs) {
  let state = read(userId);
  for (const [table, row] of pairs) { touch(userId, table, keyOf(table, row)); state = setRow(state, table, row, { sent: true }); }
  write(userId, state);
}

// ---------------------------------------------------------------- loading

const loading = new Map();

// What is read first and what follows (scale check, 22 Nov). A coach's whole copy at Tim's scale is 32,000 rows and
// 15 MB, and the calendar alone passed the old cap of 5,000 rows and quietly lost the rest. Now:
//   - FIRST, before the page shows the database's data: every table in full but the ones below, the calendar from
//     6 weeks back to 4 months ahead (with every repeating series and the stand-ins of its times), and the to-dos still
//     open or done in the last 60 days. Sessions and their people: with migration 057, those from the calendar's
//     window on and the few older ones the first screens show, plus the database's count of the rest
//     (coach_sessions_start, below); without it, whole, as before.
//   - LATER, once the page has drawn, quietly and once a visit: the older to-dos, every session's notes,
//     the activity log and the lead events, and (with 057) the older sessions and every session's people.
//   - The calendar's other weeks are read as the coach moves to them (ensureCalRange), never all at once.
// A read that fills its 5,000 rows goes on a page of 1,000 at a time until the table has no more, so nothing is ever
// cut off unseen.
const PAGE = 1000;
const FIRST_READ = 5000;
const DAY_MS = 24 * 60 * 60 * 1000;
const CAL_BACK_DAYS = 42;
const CAL_AHEAD_DAYS = 120;
const TODO_DONE_DAYS = 60;
// client_notes come with the first load (scale check point 3; tidy follow-up 3): a client's page never says "0 notes" while they are on their way.
const LATER_TABLES = new Set(['coach_session_notes', 'activity_log', 'coach_lead_events']);
const SESSION_TABLES = new Set(['coach_sessions', 'coach_session_people']);
const iso = (ms) => new Date(ms).toISOString();
const dayOf = (ms) => iso(ms).slice(0, 10);
const instant = (v) => { const t = typeof v === 'string' ? Date.parse(v) : NaN; return Number.isNaN(t) ? null : t; };

/** The calendar between two instants: single items that overlap them, every series, and the stand-ins of their times. */
export function calWindow(fromMs, toMs) {
  const fromDay = dayOf(fromMs - DAY_MS);
  const toDay = dayOf(toMs + DAY_MS);
  return {
    narrow: (q) => q.or(`repeat_rule.not.is.null,and(starts_at.lt."${iso(toMs)}",ends_at.gt."${iso(fromMs)}"),and(occurrence_on.gte.${fromDay},occurrence_on.lte.${toDay})`),
    inScope: (r) => {
      if (r.repeat_rule != null) return true;
      const a = instant(r.starts_at);
      const b = instant(r.ends_at);
      if (a !== null && b !== null && a < toMs && b > fromMs) return true;
      return typeof r.occurrence_on === 'string' && r.occurrence_on >= fromDay && r.occurrence_on <= toDay;
    },
  };
}

function plans(names, nowMs, tier, { split = null } = {}) {
  const cut = nowMs - TODO_DONE_DAYS * DAY_MS;
  const out = [];
  for (const table of names) {
    if (split != null && SESSION_TABLES.has(table)) {
      // 057: the first tier's come from coach_sessions_start; the rest follow here (the older sessions, and every
      // session's people, read whole: they are small, and whole they leave nothing to work out).
      if (tier === 'later') {
        out.push(table === 'coach_sessions'
          ? { table, narrow: (q) => q.lt('starts_at', iso(split)), inScope: (r) => { const t = instant(r.starts_at); return t !== null && t < split; } }
          : { table, narrow: null, inScope: null });
      }
    } else if (table === 'coach_cal_items') {
      if (tier === 'first') out.push({ table, ...calWindow(nowMs - CAL_BACK_DAYS * DAY_MS, nowMs + CAL_AHEAD_DAYS * DAY_MS) });
    } else if (table === 'coach_todos') {
      out.push(tier === 'first'
        ? { table, narrow: (q) => q.or(`done_at.is.null,done_at.gte."${iso(cut)}"`), inScope: (r) => r.done_at == null || !(instant(r.done_at) < cut) }
        : { table, narrow: (q) => q.lt('done_at', iso(cut)), inScope: (r) => r.done_at != null && instant(r.done_at) !== null && instant(r.done_at) < cut });
    } else if (LATER_TABLES.has(table) === (tier === 'later')) {
      out.push({ table, narrow: null, inScope: null });
    }
  }
  return out;
}

/**
 * Every row of one read. First as before (one read, up to 5,000 rows, in the database's own order, so the pages see
 * their rows in the order they always have); a table that fills it is then read again a page of 1,000 at a time in the
 * order of its key until it has no more, so nothing is ever cut off unseen (the owner's calendar once was).
 */
async function fetchTable(table, narrow) {
  let q = supabase.from(table).select('*');
  if (narrow) q = narrow(q);
  const first = await q.limit(FIRST_READ);
  if (first.error) throw first.error;
  if ((first.data || []).length < FIRST_READ) return first.data || [];
  const out = [];
  const seen = new Set();
  const key = TABLES[table] || ['id'];
  if (key.length === 1) {
    // Page after page from the last key read (never by place in the list): a row deleted by another device while the
    // pages are read moved every later row back by one, and the row at each page's edge was skipped until the next
    // load (break-it tester, scale check step 4).
    for (let last = null; ;) {
      let p = supabase.from(table).select('*');
      if (narrow) p = narrow(p);
      if (last != null) p = p.gt(key[0], last);
      const { data, error } = await p.order(key[0], { ascending: true }).limit(PAGE);
      if (error) throw error;
      const rows = data || [];
      for (const r of rows) {
        const k = keyOf(table, r);
        if (!seen.has(k)) { seen.add(k); out.push(r); }
      }
      if (rows.length < PAGE || rows[rows.length - 1]?.[key[0]] == null) return out;
      last = rows[rows.length - 1][key[0]];
    }
  }
  for (let from = 0; ; from += PAGE) {
    let p = supabase.from(table).select('*');
    if (narrow) p = narrow(p);
    for (const c of TABLES[table]) p = p.order(c, { ascending: true });
    const { data, error } = await p.range(from, from + PAGE - 1);
    if (error) throw error;
    const rows = data || [];
    let fresh = 0;
    for (const r of rows) {
      const k = keyOf(table, r);
      if (seen.has(k)) continue;
      seen.add(k);
      out.push(r);
      fresh += 1;
    }
    if (rows.length < PAGE || fresh === 0) return out;
  }
}

async function fetchPlans(list) {
  const out = new Map();
  // A few at a time: gentle on the database, quick enough for the page.
  for (let i = 0; i < list.length; i += 6) {
    const batch = list.slice(i, i + 6);
    const answers = await Promise.all(batch.map((p) => fetchTable(p.table, p.narrow)));
    answers.forEach((rows, j) => out.set(batch[j].table, { rows, inScope: batch[j].inScope }));
  }
  return out;
}

const sameMark = (a, b) => a === b || (Boolean(a) && Boolean(b) && a.sent === b.sent && a.gone === b.gone && a.refused === b.refused && a.part === b.part);
// Field by field (a stamp like updated_at isn't enough: not every table's is moved by the database on a change).
function sameRow(a, b) {
  if (a === b) return true;
  if (!a || !b) return false;
  const keys = Object.keys(a);
  if (keys.length !== Object.keys(b).length) return false;
  for (const k of keys) {
    const x = a[k];
    const y = b[k];
    if (x === y) continue;
    if (x && y && typeof x === 'object' && typeof y === 'object' && JSON.stringify(x) === JSON.stringify(y)) continue;
    return false;
  }
  return true;
}

/**
 * One table brought up to date, in one pass (it once copied the whole table for every row: 10 seconds for the owner).
 * The database's rows replace what the device holds as sent; what waits here unsent stays in front; a row deleted here
 * stays deleted while its delete waits. `inScope` says which of the device's rows this read covered: the others (older
 * weeks of the calendar, say) are kept as they are. Rows and the table that haven't changed are handed back as they
 * were, so the pages that show them don't work them out again.
 */
export function mergeTable(table, beforeRows = {}, beforeMarks = {}, dbRows = [], inScope = null, keepHere = null) {
  const rows = {};
  const marks = {};
  for (const row of dbRows) {
    const k = keyOf(table, row);
    if (keepHere && keepHere(k)) continue; // changed here after the read was asked: the device's copy (or its absence) stands
    rows[k] = row;
    marks[k] = { sent: true, gone: false, refused: false };
  }
  for (const k of Object.keys(beforeRows)) {
    const row = beforeRows[k];
    const m = beforeMarks[k] || {};
    if (keepHere && keepHere(k)) {
      rows[k] = row;
      if (beforeMarks[k]) marks[k] = beforeMarks[k];
      continue;
    }
    const inDb = Object.prototype.hasOwnProperty.call(rows, k);
    if (inScope && !inDb && !inScope(row)) {
      // Not covered by this read: kept as it was.
      rows[k] = row;
      if (beforeMarks[k]) marks[k] = beforeMarks[k];
      continue;
    }
    if (m.gone) {
      // Deleted here: stays deleted while its delete waits; once the
      // table no longer has it, it is forgotten.
      if (inDb) { rows[k] = row; marks[k] = { sent: true, gone: true, refused: false }; }
      continue;
    }
    if (m.sent) continue; // the database's copy (or its absence) is the truth
    if (READ_ONLY.has(table)) continue;
    // Unsent: the device's copy stays in front until it has been sent.
    rows[k] = row;
    marks[k] = { sent: false, gone: false, refused: m.refused === true, ...(m.part === true ? { part: true } : {}) };
  }
  // Unchanged rows (and an unchanged table) are handed back as they were.
  const keys = Object.keys(rows);
  let same = keys.length === Object.keys(beforeRows).length;
  for (const k of keys) {
    const old = beforeRows[k];
    if (old !== undefined && rows[k] !== old && sameRow(old, rows[k])) rows[k] = old;
    if (same && (rows[k] !== old || !sameMark(marks[k], beforeMarks[k]))) same = false;
  }
  if (same && Object.keys(beforeMarks).length === Object.keys(marks).length) return { rows: beforeRows, marks: beforeMarks };
  return { rows, marks };
}

/**
 * The device's copy brought up to date with what was read: { [table]: { rows, inScope } }. `keep(table, key)`: rows
 * changed here after the read was asked, left as they are. Pure, for the tests too.
 */
export function mergeLoaded(before, read, keep = null) {
  const next = { rows: { ...before.rows }, marks: { ...before.marks } };
  for (const [table, { rows, inScope }] of read) {
    const merged = mergeTable(table, before.rows[table], before.marks[table], rows, inScope, keep ? (k) => keep(table, k) : null);
    if (!Object.keys(merged.rows).length && !before.rows[table]) continue;
    next.rows[table] = merged.rows;
    next.marks[table] = merged.marks;
  }
  return next;
}

// ---------------------------------------------------------------- sessions on a first load (migration 057)

// A coach's sessions held are counted on the device from their sessions (day.js's withSessions), so every session
// was read before the first screen: 4,425 sessions and as many people for the owner, the biggest part of a first
// visit. With 057 the database sends those from the calendar's window on, every one of a client whose page is open,
// and the few older ones the first screens show (each client's oldest to write up, oldest recap not sent, latest
// held), and COUNTS the rest: for each engagement the sessions it didn't send that count, and the recaps not sent
// among them. The device keeps those counts in its own table, coach_sessions_older, one row:
//   { key: 'older', whole: false, since, held: { [engagement]: n }, nudges: n, profiles: [ids] }  while the older
//     sessions aren't here: a count is then the base, plus `held`, plus what is here (withSessions' `older`);
//   { key: 'older', whole: true }  once every session is here (the later tier, or a read of them whole): the counts
//     are worked out from the sessions alone, exactly as before.
// So an engagement saved meanwhile carries the full count, never a partial one (050 would move its base).
const START_NOT_YET_KEY = 'clarity-coach-start-not-yet';
const OLDER = 'coach_sessions_older';
const WHOLE_ROW = Object.freeze({ key: 'older', whole: true });
let startReadyNow = null; // true: 057 answered; false: not there (remembered an hour); null: not asked yet
const laterSplit = new Map(); // account -> where this visit's first load split the sessions (ms), when it did
const wantProfiles = new Map(); // account -> Set of clients whose page wants all their sessions this visit

const olderRowOf = (state) => state?.rows?.[OLDER]?.older || null;

/** What the database said of the sessions that aren't on the device yet ({ held, nudges }), or null when they all are. */
const olderMemo = new WeakMap();
export function sessionsOlder(state) {
  const row = olderRowOf(state);
  if (!row || row.whole === true) return null;
  let out = olderMemo.get(row);
  if (!out) {
    out = Object.freeze({ held: row.held || {}, nudges: Number(row.nudges) || 0 });
    olderMemo.set(row, out);
  }
  return out;
}

function withOlderRow(state, row) {
  const here = olderRowOf(state);
  if (here && sameRow(here, row)) return state;
  return {
    rows: { ...state.rows, [OLDER]: { older: row } },
    marks: { ...state.marks, [OLDER]: { older: { sent: true, gone: false, refused: false } } },
  };
}

async function fetchSessionsStart(split, profiles) {
  const { data, error } = await supabase.rpc('coach_sessions_start', { p_since: iso(split), p_profiles: profiles });
  if (error) {
    // Not there yet (before Tim runs 057): read whole, as before, and don't ask again for an hour.
    if (error.code === 'PGRST202' || error.code === '42883' || error.status === 404) {
      noteNotYet(true, START_NOT_YET_KEY);
      startReadyNow = false;
      return null;
    }
    throw error;
  }
  // Anything but the answer 057 gives (a stand-in that doesn't run it): read whole, as before.
  if (!isObject(data) || !Array.isArray(data.sessions) || !Array.isArray(data.people) || !isObject(data.held)) return null;
  startReadyNow = true;
  return data;
}

const splitWanted = (dayThere) => (dayThere && startReadyNow !== false && !notYet(START_NOT_YET_KEY));

/**
 * coach_sessions_start's answer as reads of the two tables. While the older sessions aren't here it is the whole of
 * what the device should hold (the rest is counted): it replaces every session and person sent, keeping only what
 * waits here unsent. Once they are, it covers the window and the sessions it sent; older ones stay as they are.
 */
export function startReads(before, start, split) {
  const sent = new Set(start.sessions.map((r) => r.id));
  if (olderRowOf(before)?.whole !== true) {
    return [['coach_sessions', { rows: start.sessions, inScope: null }], ['coach_session_people', { rows: start.people, inScope: null }]];
  }
  const recent = (r) => { const t = instant(r.starts_at); return t === null || t >= split; };
  const covered = new Set(sent);
  for (const r of Object.values(before.rows.coach_sessions || {})) if (recent(r)) covered.add(r.id);
  return [
    ['coach_sessions', { rows: start.sessions, inScope: (r) => sent.has(r.id) || recent(r) }],
    ['coach_session_people', { rows: start.people, inScope: (r) => covered.has(r.session_id) }],
  ];
}

/** The device's copy with coach_sessions_start's answer merged in, and its counts kept (pure, for the tests too). */
export function mergeStart(before, start, split, profiles = [], keep = null) {
  const next = mergeLoaded(before, new Map(startReads(before, start, split)), keep);
  if (olderRowOf(before)?.whole === true) return next;
  const held = {};
  for (const [k, v] of Object.entries(start.held || {})) if (Number.isFinite(Number(v))) held[k] = Number(v);
  return withOlderRow(next, { key: 'older', whole: false, since: iso(split), held, nudges: Number(start.nudges) || 0, profiles: [...profiles].sort() });
}

/**
 * A client's page: every one of that client's sessions, at once. Nothing to do once every session is here; otherwise
 * coach_sessions_start is asked again with the client named (every load this visit names them too).
 */
export async function ensureClientSessions(userId, profileId) {
  // Only a real id is ever named in the loads: an address with anything else (a copied full stop, a made-up id) would
  // make every later load this visit fail (break-it tester, tidy follow-up 4).
  if (!userId || !profileId || !isRowId(profileId)) return false;
  if (!wantProfiles.has(userId)) wantProfiles.set(userId, new Set());
  const want = wantProfiles.get(userId);
  want.add(profileId);
  if (loading.has(userId)) await loading.get(userId).catch(() => null);
  const row = olderRowOf(read(userId));
  if (!row || row.whole === true || !laterSplit.has(userId)) return true;
  if ((row.profiles || []).includes(profileId)) return true; // the last load brought them (a page opened on this client)
  const split = laterSplit.get(userId);
  const profiles = [...want];
  const gen = generation;
  const since = readBegins();
  try {
    const start = await fetchSessionsStart(split, profiles);
    if (!start || gen !== generation) return false;
    await hydrate(userId);
    // Every session came in meanwhile (the later tier): nothing to add.
    if (olderRowOf(read(userId))?.whole === true) return true;
    write(userId, mergeStart(read(userId), start, split, profiles, touchedSince(userId, since)));
    return true;
  } catch {
    return false;
  }
}

const calLoaded = new Map(); // account -> [[fromMs, toMs]] of the calendar read this visit
const calAsking = new Map();
const laterDone = new Set(); // accounts whose LATER tables have been read this visit

function tablesThere(dayThere, calThere, crmThere, there059 = false, there061 = false, there062 = false, owner = false, there065 = false) {
  return Object.keys(TABLES).filter((t) => !DEVICE_ONLY.has(t) && (dayThere || !DAY_TABLES.has(t)) && (calThere || !CAL_TABLES.has(t)) && (crmThere || !CRM_TABLES.has(t))
    && (there059 || !BUSY_TABLES.has(t)) && (there061 || !BILLING_TABLES.has(t)) && (there065 || !AGREEMENT_TABLES.has(t))
    && (!FINANCE_TABLES.has(t) || (there062 && (owner || FINANCE_ASSOCIATE.has(t)))));
}

const whenIdle = (fn) => {
  if (typeof window !== 'undefined' && typeof window.requestIdleCallback === 'function') window.requestIdleCallback(fn, { timeout: 1500 });
  else setTimeout(fn, 50);
};

/** The LATER tables, once a visit, after the page has drawn. Resolves when they are in (tests wait for it). */
export function loadCoachLater(userId) {
  if (!userId || laterDone.has(userId)) return Promise.resolve(false);
  laterDone.add(userId);
  const gen = generation;
  return new Promise((resolve) => {
    whenIdle(async () => {
      try {
        const names = tablesThere(dayReadyNow === true, calReadyNow === true, crmReadyNow === true, ready059Now === true, ready061Now === true, ready062Now === true, ownerHere(userId), ready065Now === true);
        const since = readBegins();
        const split = laterSplit.get(userId) ?? null;
        // The older sessions last: what pages show from the later tier (a client's notes) isn't kept waiting behind them.
        const later = plans(names, Date.now(), 'later', { split });
        const db = await fetchPlans([...later.filter((x) => !SESSION_TABLES.has(x.table)), ...later.filter((x) => SESSION_TABLES.has(x.table))]);
        if (gen !== generation) { resolve(false); return; }
        await hydrate(userId);
        let next = mergeLoaded(read(userId), db, touchedSince(userId, since));
        // Every session is here now: the counts are worked out from them alone again.
        if (split != null && db.has('coach_sessions') && db.has('coach_session_people')) next = withOlderRow(next, WHOLE_ROW);
        write(userId, next);
        resolve(true);
      } catch {
        laterDone.delete(userId); // tried again on the next load
        resolve(false);
      }
    });
  });
}

/**
 * The calendar's items between two days (the weeks a page shows), read once a visit with a few weeks either side, so
 * moving through the calendar asks the database only now and then. Resolves true when they are in.
 */
export function ensureCalRange(userId, fromDay, toDay) {
  if (!userId || calReadyNow !== true || !fromDay || !toDay) return Promise.resolve(false);
  const want = [Date.parse(`${fromDay}T00:00:00Z`) - 2 * DAY_MS, Date.parse(`${toDay}T00:00:00Z`) + 3 * DAY_MS];
  if (Number.isNaN(want[0]) || Number.isNaN(want[1])) return Promise.resolve(false);
  const have = calLoaded.get(userId) || [];
  if (have.some(([a, b]) => a <= want[0] && b >= want[1])) return Promise.resolve(true);
  const span = [want[0] - 28 * DAY_MS, want[1] + 28 * DAY_MS];
  const key = `${userId}|${span[0]}|${span[1]}`;
  if (calAsking.has(key)) return calAsking.get(key);
  const gen = generation;
  const w = calWindow(span[0], span[1]);
  const since = readBegins();
  const run = fetchTable('coach_cal_items', w.narrow).then(async (rows) => {
    if (gen !== generation) return false;
    await hydrate(userId);
    write(userId, mergeLoaded(read(userId), new Map([['coach_cal_items', { rows, inScope: w.inScope }]]), touchedSince(userId, since)));
    calLoaded.set(userId, [...(calLoaded.get(userId) || []), span]);
    return true;
  }).catch(() => false).finally(() => { calAsking.delete(key); });
  calAsking.set(key, run);
  return run;
}

/** Calendar items whose title, notes or place hold what was typed, from the database (search: never the whole calendar). */
export async function findCalItems(typed, { max = 30 } = {}) {
  const words = String(typed || '').replace(/[%*,()"\\:.]/g, ' ').trim().replace(/\s+/g, ' ');
  if (words.length < 2 || calReadyNow !== true) return [];
  const like = `"*${words}*"`;
  const { data, error } = await supabase.from('coach_cal_items').select('*')
    .or(`title.ilike.${like},notes.ilike.${like},location.ilike.${like}`).order('starts_at', { ascending: false }).limit(max);
  if (error) throw error;
  return (data || []).map((r) => (SHAPES.coach_cal_items ? SHAPES.coach_cal_items(r) : r)).filter(Boolean);
}

// ---------------------------------------------------------------- the first screen (coach first screen run; migration 060)

// On a device with nothing of the coach's on it yet, Today, Clients, a client's page and the calendar read their own
// first screen first, in one answer (060's coach_first_screen: only the coach's own rows that page draws first), draw
// it, and only then read everything else exactly as before. Until everything else is in, the account is `partial`:
// each page shows what came with its first screen and the quiet loading crosshair in every other spot, never a 0 or
// "You have no …" (usePartial below). A partial copy is never kept on the device as if it were whole: only what waits
// to be sent is, and the device remembers that its copy isn't whole yet ('screen'), so the next visit reads the first
// screen again. Return visits (a whole copy here) show the device's copy at once, as before, and never come this way.
let screenReadyNow = null; // true: 060 answered; false: not there (remembered an hour); null: not asked yet
const partial = new Map(); // account -> the page kind whose first screen alone it holds this visit
const copyMark = new Map(); // account -> 'whole' | 'screen' | null, read once a visit
const copyMarkKey = (userId) => deviceKey('cache', userId, 'coach-copy');
function copyMarkOf(userId) {
  if (!copyMark.has(userId)) {
    let v = null;
    try { v = window.localStorage.getItem(copyMarkKey(userId)); } catch { v = null; }
    copyMark.set(userId, v === 'whole' || v === 'screen' ? v : null);
  }
  return copyMark.get(userId);
}
function setCopyMark(userId, v) {
  copyMark.set(userId, v);
  try { window.localStorage.setItem(copyMarkKey(userId), v); } catch { /* asked again next visit */ }
}

export { screenKindOf, screenWindow };

/** coach_first_screen's answer as reads of its tables, with its sessions; null when 060 isn't there (or answered oddly). */
function screenAnswer({ data, error }) {
  if (error) {
    // Not there yet (before Tim runs 060): the page loads as before, and isn't asked again for an hour.
    if (error.code === 'PGRST202' || error.code === '42883' || error.status === 404) {
      noteNotYet(true, SCREEN_NOT_YET_KEY);
      screenReadyNow = false;
      return null;
    }
    throw error;
  }
  let start = data?.start;
  if (!isObject(data) || !isObject(data.tables) || !isObject(start) || !Array.isArray(start.sessions) || !Array.isArray(start.people) || !isObject(start.held)) return null;
  screenReadyNow = true;
  // 063's lean answer: each session's coach_id, said once, is put back, and each session's person takes the profile and
  // engagement it shares with its session (left out when the same). A sent recap and a person's created_at aren't here:
  // nothing on a first screen reads them, and the load that follows reads every session whole (loadCoach: `lean`).
  let lean = false;
  if (start.lean === true) {
    if (typeof start.coach_id !== 'string') return null;
    lean = true;
    const sessions = start.sessions.filter(isObject).map((r) => ({ ...r, coach_id: start.coach_id }));
    const byId = new Map(sessions.map((r) => [r.id, r]));
    const people = start.people.filter(isObject).map((p) => {
      const s = byId.get(p.session_id) || {};
      return { ...p, profile_id: 'profile_id' in p ? p.profile_id : (s.profile_id ?? null), engagement_id: 'engagement_id' in p ? p.engagement_id : (s.engagement_id ?? null) };
    });
    start = { ...start, sessions, people };
  }
  const associates = Array.isArray(data.associates) ? data.associates.filter((r) => isObject(r) && r.id) : null;
  const tables = new Map();
  for (const [table, rows] of Object.entries(data.tables)) {
    // Only the tables the store keeps; never anything removed by this read (it adds what it brings, nothing more).
    if (!TABLES[table] || DEVICE_ONLY.has(table) || !Array.isArray(rows)) continue;
    tables.set(table, { rows: rows.filter(isObject), inScope: NOTHING_COVERED });
  }
  return { tables, start, associates, lean };
}

/**
 * The page's first screen: the one sent as the app opened (earlyScreen.js) when it was for this account, page and
 * clients, otherwise asked now. Resolves { tables, start, split } or null.
 */
async function fetchScreen(userId, kind, { nowMs, split, profiles }) {
  const early = takeCoachOpening(userId, kind);
  if (early && early.profiles.join() === profiles.join()) {
    // An opening that went wrong (a 503, or a sign-in still waiting for its code) is asked again below, once; one that
    // says 060 isn't there is not (the break-it tester).
    const got = await Promise.resolve(early.answer).then(screenAnswer).catch(() => undefined);
    if (got) return { ...got, split: early.split, from: early.from, to: early.to };
    if (got === null) return null;
  }
  const [from, to] = screenWindow(kind, nowMs, window.location?.search);
  const got = screenAnswer(await screenRead({ kind, from, to, todayKey: todayIn(), split, profiles }));
  return got ? { ...got, split, from, to } : null;
}
const NOTHING_COVERED = () => false;
// The owner's calendar's first screen also brings associates' sessions (058): kept here for associateSessions.js.
const screenAssociates = new Map();
/** The associates' sessions a calendar's first screen brought, once: { rows, from, to } or null. */
export function takeScreenAssociates(userId) {
  const got = screenAssociates.get(userId) || null;
  screenAssociates.delete(userId);
  return got;
}

/**
 * Finances' first screen (the owner's, once 062 is there): its tables as the app's opening read them
 * (earlyScreen.js), otherwise read now, side by side. A table that couldn't be read, or filled a whole read, is read
 * again in full (fetchTable). Resolves a Map of reads, as screenAnswer's tables; throws when a read can't be made.
 */
async function fetchFinanceScreen(userId) {
  const early = takeFinanceOpening(userId, 'tables');
  const answers = early ? await Promise.resolve(early).catch(() => null) : null;
  const got = new Map();
  const again = [];
  for (const table of FINANCE_SCREEN_TABLES) {
    const a = Array.isArray(answers) ? answers.find(([t]) => t === table)?.[1] : null;
    if (a && !a.error && Array.isArray(a.data) && a.data.length < FIRST_READ) got.set(table, a.data);
    else again.push(table);
  }
  const rows = await Promise.all(again.map((t) => fetchTable(t)));
  again.forEach((t, i) => got.set(t, rows[i]));
  const tables = new Map();
  for (const [table, list] of got) tables.set(table, { rows: (list || []).filter(isObject), inScope: NOTHING_COVERED });
  return tables;
}

/**
 * The money pages' own tables (the builder, Needs you and a block of hours' log; walk item 14): each of `names` read
 * whole, side by side, as the load after it reads them. Resolves a Map of reads, as screenAnswer's tables.
 */
async function fetchMoneyScreen(names) {
  const rows = await Promise.all(names.map((t) => fetchTable(t)));
  const tables = new Map();
  names.forEach((t, i) => tables.set(t, { rows: (rows[i] || []).filter(isObject), inScope: NOTHING_COVERED }));
  return tables;
}

/** Whether a first screen is wanted here: 060 not known to be missing (062 for Finances), and no whole copy on the device. */
async function screenWanted(userId, kind) {
  if (!kind) return false;
  if (kind !== 'finances' && (screenReadyNow === false || notYet(SCREEN_NOT_YET_KEY))) return false;
  const mark = copyMarkOf(userId);
  if (mark === 'whole') return false;
  if (mark === 'screen') return true;
  // Nothing said either way (a device from before this run): the IndexedDB copy, if any, is looked at first.
  await hydrate(userId);
  return totalRows(read(userId)) === 0;
}

/** Waits for the page to draw what was just written (a frame, then a turn), at most a quarter of a second. */
const afterPaint = () => new Promise((resolve) => {
  let done = false;
  const go = () => { if (!done) { done = true; resolve(); } };
  try { window.requestAnimationFrame(() => setTimeout(go, 0)); } catch { /* no frames: the timer below */ }
  setTimeout(go, 250);
});

/**
 * While this visit holds only a page's first screen (the rest is on its way): that page's kind ('today', 'clients',
 * 'client', 'calendar'); null once everything is here, and on every return visit. See the section above.
 */
export function coachPartialNow(userId) { return (userId && partial.get(userId)) || null; }

/**
 * B180 (sweep slice 3): while this visit holds only one page's first screen, going to another page that has a first
 * screen of its own (Today to Clients) reads that page's first screen too, at once, rather than waiting behind
 * "Loading Clarity Coach" for the whole practice (about 30 tables, 5 s on a slow line). The copy stays partial (never
 * kept as whole); `coachScreenHas` says which pages' first screens are here.
 */
const screensHere = new Map(); // account -> Set of page kinds whose first screens this partial visit holds
const screenSplit = new Map(); // account -> { split, profiles } the first screen was read with
const screenAsking = new Map(); // account|kind -> the read on its way
export function coachScreenHas(userId, kind) {
  if (!userId || !kind) return false;
  return partial.get(userId) === kind || Boolean(screensHere.get(userId)?.has(kind));
}
export function useCoachScreenHas(userId, kind) {
  return useSyncExternalStore(subscribe, () => coachScreenHas(userId, kind), () => false);
}
export function loadCoachScreen(userId, kind) {
  const was = screenSplit.get(userId);
  if (!userId || !['today', 'clients', 'calendar'].includes(kind) || !partial.has(userId) || !was || coachScreenHas(userId, kind)) return Promise.resolve(null);
  const key = `${userId}|${kind}`;
  if (screenAsking.has(key)) return screenAsking.get(key);
  const gen = generation;
  const run = (async () => {
    const since = readBegins();
    const got = await fetchScreen(userId, kind, { nowMs: Date.now(), split: was.split, profiles: was.profiles }).catch(() => null);
    // The whole load may have finished meanwhile: then the copy is whole and this read is let go.
    if (!got?.tables || gen !== generation || !partial.has(userId)) return null;
    const keep = touchedSince(userId, since);
    write(userId, mergeStart(mergeLoaded(read(userId), got.tables, keep), got.start, was.split, was.profiles, keep));
    if (!screensHere.has(userId)) screenSplit.has(userId) && screensHere.set(userId, new Set([partial.get(userId)]));
    screensHere.get(userId)?.add(kind);
    listeners.forEach((fn) => fn());
    return true;
  })().finally(() => screenAsking.delete(key));
  screenAsking.set(key, run);
  return run;
}
export function useCoachPartial(userId) {
  return useSyncExternalStore(subscribe, () => coachPartialNow(userId), () => null);
}

/**
 * Brings the device's copy up to date. Before 049: nothing to do. With it:
 * the tables' rows replace everything the device has marked as sent, what
 * the device still holds unsent is kept and sent, parents first.
 * Resolves true (loaded), false (049 not there yet) or null (offline), once
 * the FIRST reads are in; the LATER ones follow quietly (loadCoachLater).
 */
const loadAgain = new Map();
export function loadCoach(userId, { again = false } = {}) {
  if (!userId) return Promise.resolve(null);
  // A load asked for while one is on its way shares it. `again` (after the server has written: a send, a merge): one
  // more load follows it, so what changed since that load began is read too. Never more than one waits.
  if (loading.has(userId) && !again) return loading.get(userId);
  if (loading.has(userId)) {
    if (!loadAgain.has(userId)) {
      const gen = generation;
      loadAgain.set(userId, loading.get(userId).catch(() => null).then(() => { loadAgain.delete(userId); return gen === generation ? loadCoach(userId) : null; }));
    }
    return loadAgain.get(userId);
  }
  const gen = generation;
  const run = (async () => {
    startProbes(userId);
    const there = await coachReady();
    // Before 049 the device's copy is all there is, so it is whole: a page asking for something not in it says so,
    // never "Loading" for ever (the sessions suite, 2 Dec). An unanswered check (null) changes nothing.
    if (there === false) { setCopyMark(userId, 'whole'); return there; }
    if (there !== true) return there;
    const dayThere = (await coachDayReady()) === true;
    const calThere = dayThere && (await coachCalReady()) === true;
    const crmThere = calThere && (await coachCrmReady()) === true;
    const there059 = crmThere && (await coach059Ready()) === true;
    // 061's agreements and invoices are small: they come with the first load (060's first screen doesn't carry them, so
    // a page drawn from a first screen alone shows its crosshair where they go until this load is in: rule 49).
    const there061 = there059 && (await coach061Ready()) === true;
    // 062's Finances are small too, and come with the first load: every table for the owner, and for an associate only
    // their own monthly statements (FINANCE_ASSOCIATE). Asked only once 061 is there.
    const owner = ownerHere(userId);
    if (owner) ownerAsked = true;
    const there062 = there061 && (await coach062Ready(owner)) === true;
    // 065's agreement tables are small too, and come with the first load once it is there (needs 061 and 062).
    const there065 = there061 && (await coach065Ready()) === true;
    const nowMs = Date.now();
    // 057: the sessions are split at the calendar's window (see coach_sessions_start above).
    let split = splitWanted(dayThere) ? nowMs - CAL_BACK_DAYS * DAY_MS : null;
    // A client's page opened first (a reload, a link): their sessions come with the first load, not in a second one.
    const opening = typeof window !== 'undefined' ? /^\/coach\/clients\/([0-9a-f-]{36})(?:[/?#]|$)/i.exec(window.location?.pathname || '') : null;
    if (opening) {
      if (!wantProfiles.has(userId)) wantProfiles.set(userId, new Set());
      wantProfiles.get(userId).add(opening[1].toLowerCase());
    }
    const profiles = [...(wantProfiles.get(userId) || [])];
    // The page's own first screen first (060), on a device with no whole copy: drawn before anything else is read.
    let screenStart = null;
    const kind = typeof window !== 'undefined' ? screenKindOf(window.location?.pathname) : null;
    if (kind === 'finances' && there062 && owner && await screenWanted(userId, kind)) {
      // The owner's Finances (Overview, Money, Cash flow): its own small tables first, drawn before anything else is read.
      const sinceScreen = readBegins();
      const tables = await fetchFinanceScreen(userId).catch(() => null);
      if (tables && gen === generation) {
        await hydrate(userId);
        partial.set(userId, kind);
        setCopyMark(userId, 'screen');
        write(userId, mergeLoaded(read(userId), tables, touchedSince(userId, sinceScreen)));
        await afterPaint();
        if (gen !== generation) return null;
      }
    } else if (kind !== 'finances' && split != null && there059 && (kind !== 'money' || there065) && await screenWanted(userId, kind)) {
      const sinceScreen = readBegins();
      // The money pages (walk item 14): Today's first screen with the agreement tables beside it, each the coach's own read.
      const money = kind === 'money' ? MONEY_SCREEN_TABLES.filter((t) => tablesThere(dayThere, calThere, crmThere, there059, there061, there062, owner, there065).includes(t)) : null;
      const [got, moneyTables] = await Promise.all([
        fetchScreen(userId, money ? 'today' : kind, { nowMs, split, profiles }).catch(() => null),
        money ? fetchMoneyScreen(money).catch(() => null) : null,
      ]);
      if (got && money) {
        if (!moneyTables) got.tables = null;
        else for (const [t, v] of moneyTables) got.tables.set(t, v);
      }
      if (got?.tables && gen === generation) {
        // The opening's answer was asked a moment earlier: its split is the one every later read follows.
        split = got.split;
        const keepScreen = touchedSince(userId, sinceScreen);
        await hydrate(userId);
        const next = mergeStart(mergeLoaded(read(userId), got.tables, keepScreen), got.start, split, profiles, keepScreen);
        if (got.associates) screenAssociates.set(userId, { rows: got.associates, from: got.from, to: got.to });
        partial.set(userId, kind);
        screensHere.set(userId, new Set([kind]));
        screenSplit.set(userId, { split, profiles });
        setCopyMark(userId, 'screen');
        write(userId, next);
        // A lean first screen's sessions are only what the first screens use: the load below reads them whole (057).
        screenStart = got.lean ? null : got.start;
        await afterPaint();
        if (gen !== generation) return null;
      }
    }
    const first = plans(tablesThere(dayThere, calThere, crmThere, there059, there061, there062, owner, there065), nowMs, 'first', { split });
    const since = readBegins();
    let db;
    let start = null;
    try {
      // The device's own copy is read meanwhile, so what the database doesn't send now (the older weeks) is kept.
      [db, start] = await Promise.all([fetchPlans(first), split != null ? (screenStart || fetchSessionsStart(split, profiles)) : null, hydrate(userId)]);
      if (split != null && !start) {
        // 057 isn't there (or didn't answer as it does): every session and person, whole, as before.
        split = null;
        for (const [t, v] of await fetchPlans(plans(['coach_sessions', 'coach_session_people'], nowMs, 'first'))) db.set(t, v);
      }
    } catch {
      return null;
    }
    if (gen !== generation) return null;
    const waiting = waitingToSend(userId) > 0;
    const keep = touchedSince(userId, since);
    let next = mergeLoaded(read(userId), db, keep);
    if (start) {
      next = mergeStart(next, start, split, profiles, keep);
      laterSplit.set(userId, split);
    } else if (dayThere) {
      // Every session was read whole.
      next = withOlderRow(next, WHOLE_ROW);
      laterSplit.delete(userId);
    }
    // Everything the first load reads is here: the copy is whole, and is kept on the device as before.
    partial.delete(userId);
    screensHere.delete(userId);
    screenSplit.delete(userId);
    setCopyMark(userId, 'whole');
    write(userId, next);
    if (calThere) calLoaded.set(userId, [...(calLoaded.get(userId) || []), [nowMs - CAL_BACK_DAYS * DAY_MS, nowMs + CAL_AHEAD_DAYS * DAY_MS]]);
    if (!waiting) await moveAcross(userId);
    loadCoachLater(userId);
    refreshShares(userId);
    return true;
  })().finally(() => {
    loading.delete(userId);
    if (gen === generation && !firstDone.has(userId)) { firstDone.add(userId); listeners.forEach((fn) => fn()); }
  });
  loading.set(userId, run);
  // While this device holds only a first screen (or a copy left by one), a load that couldn't be made is tried again,
  // a little later each time: the page waits on its crosshairs meanwhile, never on a half copy (functionality tester).
  run.then((done) => {
    // Whether the device's copy can be trusted to say something isn't there (useCoachLoadState).
    const failedNow = gen === generation && done == null;
    if (lastLoadFailed.get(userId) !== failedNow) { lastLoadFailed.set(userId, failedNow); listeners.forEach((fn) => fn()); }
    if (gen !== generation || done === true || done === false) { if (done === true) retries.delete(userId); return; }
    if (!partial.has(userId) && copyMarkOf(userId) !== 'screen') return;
    const n = (retries.get(userId) || 0) + 1;
    retries.set(userId, n);
    if (n <= 8) setTimeout(() => { if (gen === generation) loadCoach(userId); }, Math.min(30000, 1500 * 2 ** (n - 1)));
  }, () => {});
  return run;
}
// What clients share, kept on the device by their pages (ClientPage's coach-client-shares): read again at each sync,
// so a Mission a client stopped sharing is removed and never shows offline after (follow-up 5, item 15). Quiet: a
// list that can't be read leaves the copy as it was.
function refreshShares(userId) {
  const key = deviceKey('cache', userId, 'coach-client-shares');
  const kept = readJson(key);
  if (!kept || typeof kept !== 'object' || !Object.keys(kept).length) return;
  import('./clientShare.js').then(({ refreshKeptShares }) => refreshKeptShares((name, args) => supabase.rpc(name, args), kept)).then((fresh) => {
    if (!fresh) return;
    // Pages written meanwhile keep what they learnt: only entries this pass read are replaced or removed.
    const now = readJson(key) || {};
    const next = { ...now };
    for (const id of Object.keys(kept)) { if (Object.hasOwn(fresh, id)) next[id] = fresh[id]; else if (JSON.stringify(now[id] ?? null) === JSON.stringify(kept[id] ?? null)) delete next[id]; }
    writeJson(key, next);
  }).catch(() => {});
}
const retries = new Map(); // account -> loads tried again while only a first screen is here
const lastLoadFailed = new Map(); // account -> true when the latest load couldn't be made (offline, no answer)

/**
 * Whether a page may say something "isn't here any more" (follow-up 5, item 14): 'whole' once the device holds a whole
 * copy; 'failed' while it holds less (a first screen, or nothing) and the latest load couldn't be made, so the page
 * shows the calm error with Try again; 'loading' otherwise, so the page waits on its crosshair.
 */
export function coachLoadStateNow(userId) {
  if (!userId) return 'loading';
  if (copyMarkOf(userId) === 'whole' && !partial.has(userId)) return 'whole';
  return lastLoadFailed.get(userId) ? 'failed' : 'loading';
}
export function useCoachLoadState(userId) {
  return useSyncExternalStore(subscribe, () => coachLoadStateNow(userId), () => 'loading');
}

const movers = new Set();
/**
 * Registers something to move across before the store's own rows are sent
 * (networkData.js: Network's people, which leads and to-dos point at).
 */
export function beforeMoveAcross(fn) {
  movers.add(fn);
  return () => { movers.delete(fn); };
}

// What waited on the device from before 049 (or from a save that never
// landed) is sent once, parents before their parts. A refused row stays.
async function moveAcross(userId) {
  // What these rows may point at but the store doesn't hold (Network's people) goes first.
  for (const fn of movers) {
    try { await fn(userId); } catch { /* it tries again on the next load */ }
  }
  for (const table of Object.keys(TABLES)) {
    if (READ_ONLY.has(table)) continue;
    if (!(await tableThere(table))) continue;
    const state = read(userId);
    // A row that points at another row of its own table goes after it.
    const points = (row) => (PARENT_COLUMNS[table] || []).some((c) => row[c] != null);
    const waitingRows = Object.entries(state.rows[table] || {});
    if (PARENT_COLUMNS[table]) waitingRows.sort((a, b) => Number(points(a[1])) - Number(points(b[1])));
    for (const [k, row] of waitingRows) {
      const m = state.marks[table]?.[k] || {};
      if (m.sent || m.refused) continue;
      if (m.gone) continue;
      if (inFlight.has(`${userId}|${table}|${k}`)) continue; // its own save is on its way
      // Part sent, and 052 still isn't there: nothing new to send.
      if (m.part && crmReadyNow !== true) continue;
      try {
        await send(userId, table, row);
      } catch {
        // Kept on the device, marked refused or still unsent.
      }
    }
  }
}

/** Loads the coach's data when a page opens, and again when the tab is shown. */
export function useCoachLoad(userId) {
  useEffect(() => {
    if (!userId) return undefined;
    loadCoach(userId);
    const again = () => { if (document.visibilityState === 'visible') loadCoach(userId); };
    document.addEventListener('visibilitychange', again);
    window.addEventListener('online', again);
    return () => {
      document.removeEventListener('visibilitychange', again);
      window.removeEventListener('online', again);
    };
  }, [userId]);
}

export { newId };

// A Sign out (or one in another tab) has cleared the device's copies: everything this tab holds in memory goes too,
// with the copy writes waiting for an idle moment and the loads still on their way (their answers are dropped), so
// nothing puts the signed-out coach's copy back on the device. What waited to be sent was sent first, or the coach chose
// "Sign out anyway" (signOutCopies.js).
function letGo() {
  generation += 1;
  partial.clear();
  copyMark.clear();
  probes.clear();
  retries.clear();
  copyTimers.clear();
  loading.clear();
  loadAgain.clear();
  calAsking.clear();
  cache.clear();
  rawSeen.clear();
  big.clear();
  hydrating.clear();
  hydrated.clear();
  firstDone.clear();
  persisted.clear();
  calLoaded.clear();
  laterDone.clear();
  touched.clear();
  laterSplit.clear();
  wantProfiles.clear();
}
onCopiesCleared(letGo);

// For tests: forget what this module remembers.
export function resetCoachStoreForTests() {
  generation += 1;
  partial.clear();
  copyMark.clear();
  probes.clear();
  retries.clear();
  copyTimers.clear();
  loading.clear();
  loadAgain.clear();
  calAsking.clear();
  cache.clear();
  rawSeen.clear();
  big.clear();
  hydrating.clear();
  hydrated.clear();
  firstDone.clear();
  persisted.clear();
  calLoaded.clear();
  laterDone.clear();
  touched.clear();
  laterSplit.clear();
  wantProfiles.clear();
  startReadyNow = null;
  screenReadyNow = null;
  readyNow = null;
  dayReadyNow = null;
  calReadyNow = null;
  ready059Now = null;
  ready061Now = null;
  ready062Now = null;
  ready065Now = null;
  ready098Now = null;
  ownerAsked = false;
  crmReadyNow = null;
}

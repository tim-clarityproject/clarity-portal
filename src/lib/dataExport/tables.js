// "Download my data" (the Friday pack 2, part 3): what goes into the ZIP, in plain words, and how each table's rows
// become a readable CSV. Pure code, tested in tests/performance/data-export.test.mjs.
//
// Every table is read with the person's own sign-in AND filtered to their own rows (`user_id`), so a coach's export of
// their own data never picks up a client's rows their coach rules let them read. Columns that hold a secret (a link's
// token or code, a hash) are never written out.

/**
 * The person's own tables, by folder and file name. `key` is the column that names them ('user_id' unless said);
 * `order` the table's own key, for a table with no `id` column (B57, cycle 5: each is read once in a steady order, never
 * asked by an `id` it doesn't have and refused first; `tests/performance/data-export-reads.test.mjs` checks the list
 * against the migrations).
 */
export const MY_TABLES = Object.freeze([
  // Writing and tool answers
  { folder: 'Writing', file: 'Journal', table: 'daily_journals' },
  { folder: 'Writing', file: 'Reviews and after-action reviews', table: 'journal_entries' },
  { folder: 'Writing', file: 'Reflections', table: 'reflections' },
  { folder: 'Writing', file: 'Plans and tools', table: 'decisions' },
  { folder: 'Writing', file: 'Tool answers', table: 'tool_answers' },
  { folder: 'Writing', file: 'Sleep wind down thoughts', table: 'wind_down_nights' },
  { folder: 'Writing', file: 'Your own questions', table: 'own_questions' },
  { folder: 'Writing', file: 'Answers to your own questions', table: 'own_question_answers' },
  { folder: 'Writing', file: 'Questions your coach suggested', table: 'own_question_suggestions' },
  { folder: 'Writing', file: 'Session preparation', table: 'session_prep', order: ['user_id'] },
  // Plans
  { folder: 'Plans', file: 'Individual Performance Plan', table: 'performance_plans' },
  { folder: 'Plans', file: 'Plan versions', table: 'plan_versions' },
  { folder: 'Plans', file: 'Outcome Objectives', table: 'outcome_objectives' },
  { folder: 'Plans', file: 'Objective figures', table: 'objective_figures' },
  { folder: 'Plans', file: 'Strategies', table: 'plan_strategies' },
  { folder: 'Plans', file: 'Strategies and objectives', table: 'strategy_objectives', order: ['strategy_id', 'objective_id'] },
  { folder: 'Plans', file: 'Habits', table: 'habits' },
  { folder: 'Plans', file: 'Sprints', table: 'sprints' },
  { folder: 'Plans', file: 'Sprint habits', table: 'sprint_habits' },
  { folder: 'Plans', file: 'Sprint habit settings', table: 'sprint_habit_settings' },
  { folder: 'Plans', file: 'To-dos', table: 'todos' },
  { folder: 'Plans', file: 'To-do moves', table: 'todo_moves' },
  { folder: 'Plans', file: 'Wins', table: 'wins' },
  { folder: 'Plans', file: 'Wins and Strategies', table: 'win_strategies', order: ['win_id', 'strategy_id'] },
  { folder: 'Plans', file: 'Confidence bank', table: 'performance_evidence' },
  { folder: 'Plans', file: 'Work tagged to Strategies', table: 'tool_work_strategies' },
  { folder: 'Plans', file: 'Mission', table: 'missions' },
  { folder: 'Plans', file: 'Mission versions', table: 'mission_versions' },
  { folder: 'Plans', file: 'Mission reviews', table: 'mission_progress_reviews' },
  { folder: 'Plans', file: 'Peak moments', table: 'peak_moments' },
  { folder: 'Plans', file: 'Travel plans', table: 'travel_plans' },
  { folder: 'Plans', file: 'Travel flights', table: 'travel_flights' },
  { folder: 'Plans', file: 'Travel time away', table: 'travel_away', order: ['plan_id'] },
  { folder: 'Plans', file: 'Travel plan moments', table: 'travel_plan_moments', order: ['plan_id', 'moment_id'] },
  { folder: 'Plans', file: 'Travel plan ticks', table: 'travel_ticks', order: ['plan_id', 'day', 'step'] },
  { folder: 'Plans', file: 'Recovery', table: 'recovery_periods' },
  { folder: 'Plans', file: 'Recovery answers', table: 'recovery_recharge_answers' },
  { folder: 'Plans', file: 'Working patterns', table: 'working_patterns' },
  // Reviews and the days
  { folder: 'Reviews', file: 'Daily plans', table: 'day_plans' },
  { folder: 'Reviews', file: 'Daily plan to-dos', table: 'day_plan_todos', order: ['day_plan_id', 'todo_id'] },
  { folder: 'Reviews', file: 'Daily plan Strategies', table: 'day_plan_strategies', order: ['day_plan_id', 'strategy_id'] },
  { folder: 'Reviews', file: 'Daily plan habits', table: 'day_plan_habits' },
  { folder: 'Reviews', file: 'Daily reviews', table: 'day_reviews' },
  { folder: 'Reviews', file: 'Daily review Strategies', table: 'day_review_strategies', order: ['day_review_id', 'strategy_id'] },
  { folder: 'Reviews', file: 'Habit logs', table: 'habit_logs' },
  { folder: 'Reviews', file: 'Weekly debriefs', table: 'weekly_debriefs' },
  { folder: 'Reviews', file: 'Week scores', table: 'week_scores' },
  { folder: 'Reviews', file: 'Sprint reviews', table: 'sprint_reviews' },
  { folder: 'Reviews', file: 'Sprint summaries', table: 'sprint_summaries' },
  { folder: 'Reviews', file: 'Peak moment reviews', table: 'peak_reviews' },
  { folder: 'Reviews', file: 'Breathing sessions', table: 'breathing_sessions' },
  { folder: 'Reviews', file: 'Calm under pressure', table: 'emotional_control_checks' },
  { folder: 'Reviews', file: 'Goal checks', table: 'goal_checks' },
  // Check-ins
  { folder: 'Check-ins', file: 'Monthly reviews', table: 'checkins' },
  { folder: 'Check-ins', file: 'Life balance check-ins', table: 'wheel_of_life_checkins' },
  { folder: 'Check-ins', file: 'Life balance areas', table: 'wheel_of_life_areas' },
  { folder: 'Check-ins', file: 'Life balance settings', table: 'wheel_of_life_settings', order: ['user_id'] },
  { folder: 'Check-ins', file: 'Patterns', table: 'pattern_cards' },
  { folder: 'Check-ins', file: 'Pattern questions', table: 'pattern_questions' },
  // You
  { folder: 'You', file: 'Settings', table: 'person_settings', order: ['user_id'] },
  { folder: 'You', file: 'What your coach sees', table: 'sharing_switches', order: ['part'] },
  { folder: 'You', file: 'What your coach sees, history', table: 'sharing_switch_history' },
  { folder: 'You', file: 'Plan', table: 'portal_subscriptions' },
  { folder: 'You', file: 'Signatures', table: 'signatures' },
]);

/** Columns never written out: a link's or code's secret, or a hash of one. */
const SECRET = /(^|_)(token|token_hash|code|code_hash|access_code|link_code|link_token|secret|hash|password|otp|key_hash)$/i;
export const isSecretColumn = (name) => SECRET.test(String(name || ''));

/** A row with its secret columns left out. */
export function openRow(row) {
  const out = {};
  for (const [k, v] of Object.entries(row && typeof row === 'object' ? row : {})) if (!isSecretColumn(k)) out[k] = v;
  return out;
}

// A spreadsheet reads a cell starting with = or @ (or + or - before anything but a number) as a formula: those cells
// start with a ' so they read as words. A phone number's + is left alone.
const cell = (v) => {
  if (v == null) return '';
  let s = typeof v === 'object' ? JSON.stringify(v) : String(v);
  if (/^[=@\t\r]/.test(s) || /^[+-](?![\d\s().]*$)/.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

// The readable view (the UI tester, Friday pack 2 part 3): the CSVs are for people. "All data.json" keeps every column
// as it is kept, for another service to read.
//   - no ids: a row's own id and every *_id (the JSON keeps them);
//   - money in pounds (or the row's currency), "total_minor" 145666 as "Total" 1456.66;
//   - a time as "2026-11-19 09:00" on the person's own clock (`clock`, handed in), a day as it is;
//   - a heading in words: "way_of_being_rating" as "Way of being rating".
const ID = /(^|_)id$|^(owner|stripe_[a-z_]+)$/;
// A column that only ever holds ids ("created_by", "recap_sent_by", "merged_into") is left out too.
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TIME = /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}(:?\d{2})?)?$/;
export const heading = (col) => {
  const words = String(col).replace(/_minor$/, '').replace(/_/g, ' ').trim();
  return words.charAt(0).toUpperCase() + words.slice(1);
};
const pounds = (minor) => (Number.isFinite(Number(minor)) ? (Number(minor) / 100).toFixed(2) : '');

/**
 * Rows as a CSV that opens in Excel, Numbers and Google Sheets: a heading of every column any row has, in words, one
 * row a line, a nested value as JSON in its cell, a byte-order mark first so accented letters read right in Excel.
 * @param {object[]} rows
 * @param {{ clock?: (value: string) => string, raw?: boolean }} [o]  `clock` turns a stored time into the person's own;
 *   `raw` keeps every column as it is (the tests)
 */
export function toCsv(rows, { clock = null, raw = false } = {}) {
  const list = (Array.isArray(rows) ? rows : []).map(openRow);
  const cols = [];
  for (const r of list) for (const k of Object.keys(r)) if (!cols.includes(k) && (raw || !ID.test(k))) cols.push(k);
  if (!raw) {
    for (const c of [...cols]) {
      const vals = list.map((r) => r[c]).filter((v) => v != null && v !== '');
      if (vals.length && vals.every((v) => typeof v === 'string' && UUID.test(v))) cols.splice(cols.indexOf(c), 1);
    }
  }
  if (!cols.length) return '';
  const value = (c, v) => {
    if (raw) return v;
    if (/_minor$/.test(c)) return pounds(v);
    if (clock && typeof v === 'string' && TIME.test(v)) return clock(v);
    return v;
  };
  const lines = [cols.map((c) => cell(raw ? c : heading(c))).join(','), ...list.map((r) => cols.map((c) => cell(value(c, r[c]))).join(','))];
  return `﻿${lines.join('\r\n')}\r\n`;
}

/** A file name from words: no slashes or characters systems refuse. */
// Control characters, the characters file systems refuse, and the marks that turn text right to left (so a name can
// never show "gnp.exe" as "exe.png") become spaces; cut on whole characters, never through an emoji.
const BIDI = new Set(['\u200e', '\u200f', '\u202a', '\u202b', '\u202c', '\u202d', '\u202e', '\u2066', '\u2067', '\u2068', '\u2069']);
export const fileWord = (s, fallback = 'file') => Array.from(Array.from(String(s || ''), (ch) => (ch.charCodeAt(0) < 32 || BIDI.has(ch) || '\\/:*?"<>|'.includes(ch) ? ' ' : ch))
  .join('').replace(/\s+/g, ' ').trim()).slice(0, 80).join('').trim() || fallback;

/** The ZIP's name: "Sam Evans, The Clarity Portal data, 2026-12-02.zip". */
export const zipName = (who, day) => (fileWord(who, '') ? `${fileWord(who)}, The Clarity Portal data, ${day}.zip` : `The Clarity Portal data, ${day}.zip`);

/** The note at the top of the ZIP, in plain words. */
export function readme({ who, day, coach = false, skipped = [], funded = false, zone = '', dayWords = '', coaching = null }) {
  const lines = [
    coach ? `The Clarity Portal: what we hold about ${who}, made on ${dayWords || day}.` : `The Clarity Portal: your data, made on ${dayWords || day}.`,
    '',
    'Each .csv file opens in Excel, Numbers or Google Sheets. "All data.json" holds the same in one file, for another service to read.',
    zone ? `Times are on your own clock (${zone}). "All data.json" keeps them as they are stored, in UTC.` : 'Times are as they are stored, in UTC.',
  ];
  // What Coaching holds, as the ZIP holds it (the functionality tester): nothing said when there's no Coaching folder.
  if (coaching?.length) lines.push(`${coach ? 'Coaching holds the' : 'Coaching holds your'} ${listWords(coaching)}.`);
  if (funded) lines.push(coach ? 'An organisation pays for this coaching, so no money files are included.' : 'An organisation pays for your coaching, so no money files are included.');
  if (skipped.length) lines.push('', 'These couldn’t be read just now, so they aren’t included. Try again to add them:', ...skipped.map((s) => `- ${s}`));
  return `${lines.join('\n')}\n`;
}

const STATUS_WORDS = { draft: 'Draft', sent: 'Waiting to be settled', open: 'Waiting to be settled', paid: 'Settled', void: 'Cancelled', uncollectible: 'Not collected' };

/**
 * An invoice as a person reads it: its number as the portal shows it, its days, its state in the portal's words
 * ("Settled"), the amount in pounds (or its currency), what it was for and Stripe's page to settle it. No ids.
 * @param {object} i  an invoice row (my_invoices' or the coach's own)
 * @param {{ number: (i: object) => string, line: (text: string) => string }} words
 */
export function readableInvoice(i, { number, line }) {
  const lines = (Array.isArray(i?.lines) ? i.lines : []).map((l) => line(l?.description || l?.text || '')).filter(Boolean);
  return {
    invoice: number(i),
    issued_on: i?.issued_on || '',
    due_on: i?.due_on || '',
    status: STATUS_WORDS[i?.status] || i?.status || '',
    total_minor: i?.total_minor,
    settled_minor: i?.paid_minor,
    currency: i?.currency || '',
    // Turned to the person's own clock once, by toCsv (the functionality tester: it was turned twice).
    settled_at: i?.paid_at || '',
    for: lines.join('; '),
    settle_page: i?.hosted_url || '',
  };
}

/** "a, b and c". */
export const listWords = (items) => (items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`);

/** An invoice's number as the person's own list gives it (my_invoices formats it: "CLARITY-1202"), else as stored. */
export const invoiceNumberOf = (shown) => (i) => (typeof i?.number === 'string' && i.number.trim() ? i.number.trim() : shown(i));

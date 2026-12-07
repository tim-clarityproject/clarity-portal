import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { supabase } from './supabase';
import { isNetworkError, isOnline, subscribeOnline } from './connection';
import { deviceKey, readJson, removeKey, writeJson } from './deviceStore';
import { reportAppError } from './appErrors/report.js';

// Saves and ticks made offline (Tim, 26 Oct): they are kept on the device
// and sent, in the order they were made, as soon as the connection is
// back. The page shows "Will sync" while one waits, then "Saved". Nothing
// typed is ever lost.
//
// A save is one write to one table:
//   { table, kind: 'upsert' | 'update' | 'delete', values, match, onConflict,
//     ignoreDuplicates }
// Every new row carries an id made on the device (newId()), so sending it
// twice can never make two rows. ignoreDuplicates is for rows that are
// never changed once written (plan history): a second send of the same
// row does nothing, and the table needs no right to change rows.
//
// Each change carries the version it was based on (Tim, 29 Oct): the
// updated_at of the row as this window last read or saved it (the version
// book below, filled by the pages' loads through noteVersions). A change
// is sent as "only if the row is still at that version", so an older save
// from a second window, or one resent after a refresh, never replaces a
// newer one. When the row has moved on, the save is refused as superseded:
// never silently (the page shows "This was changed in another window.
// Showing the latest." and reloads; useSuperseded), unless the row already
// holds exactly what was being saved, which counts as saved. A save that
// lands moves the version on for the later saves to the same row that
// wait on the device, so a run of offline changes still goes through.

const listeners = new Set();
const supersededListeners = new Set();
const landedListeners = new Set();
let flushPromise = null;
let currentUser = null;
// Bumped by stopSyncQueue (Sign out), so a send already under way never
// writes anything back to the device after it has been cleared.
let epoch = 0;

function key(userId) {
  return deviceKey('queue', userId);
}

function read(userId) {
  return (userId && readJson(key(userId))) || [];
}

function write(userId, items) {
  const ok = writeJson(key(userId), items);
  notify();
  return ok;
}

/** Thrown when the device can't keep a save (storage full or blocked). */
export class NoRoomError extends Error {
  constructor() {
    super('This device has no room to keep the save.');
    this.name = 'NoRoomError';
  }
}

// Worth trying again later: no connection, or the sign-in needs
// refreshing first (an expired session sends the anonymous key, which the
// database refuses). Anything else is the server really saying no.
function retryable(error) {
  return isNetworkError(error) || notAnswering(error) || needsSignIn(error);
}

// Refused only for want of a fresh sign-in (an expired session sends the
// anonymous key): a refreshed sign-in tries again at once.
function needsSignIn(error) {
  if (error?.status === 401 || error?.code === 'PGRST301') return true;
  return /jwt|token is expired|invalid claim/i.test(`${error?.message || ''}`);
}

// The database not answering, as opposed to refusing (Tim, 5 Nov): the
// gateway's "unavailable" or "timed out" (502, 503, 504, and the 52x of a
// server that can't be reached), PostgREST unable to reach or wait for
// the database (PGRST000 to PGRST003), or a statement cut off by its time
// limit. Kept and tried again later, with the back-off below, never set
// aside as refused.
export function notAnswering(error) {
  const status = Number(error?.status);
  if (status === 502 || status === 503 || status === 504 || (status >= 520 && status <= 599)) return true;
  return /^PGRST00[0-3]$/.test(`${error?.code || ''}`) || `${error?.code || ''}` === '57014';
}

// The answer's HTTP status goes with its error, so notAnswering can see it.
function withStatus(error, status) {
  if (error && typeof error === 'object' && error.status == null && status) {
    try {
      error.status = status;
    } catch {
      // A frozen error: judged by its code and words alone.
    }
  }
  return error;
}

// ---------------------------------------------------------------- back-off
// When the database doesn't answer (Tim, 5 Nov, 22:28), an open tab must
// never flood it: each retry waits longer than the last (about 2, 4, 8, 16
// seconds and so on, up to about 5 minutes), with a little randomness so
// many tabs never retry together. While a retry waits, new saves join the
// queue on the device ("Will sync") instead of being sent. Nothing is
// retried while the tab is hidden; showing the tab again, or the browser
// saying the connection is back, tries once at once (and, if that fails
// too, the waits carry on from where they were). A send that gets through
// starts the waits again from 2 seconds.
export const BACKOFF_FIRST_MS = 2000;
export const BACKOFF_MAX_MS = 5 * 60 * 1000;
let backoffTries = 0;
let backoffUntil = 0;
let backoffTimer = null;
// The last failure wanted a fresh sign-in, not a database that answers.
let waitingForSignIn = false;

/** The wait before retry number `tries` (0 first): doubling, capped, with ±20% randomness. */
export function backoffDelay(tries, random = Math.random) {
  const base = Math.min(BACKOFF_FIRST_MS * 2 ** Math.max(0, tries), BACKOFF_MAX_MS);
  return Math.round(base * (0.8 + 0.4 * random()));
}

function tabHidden() {
  return typeof document !== 'undefined' && document.visibilityState === 'hidden';
}

function backingOff() {
  return backoffTries > 0 && (Date.now() < backoffUntil || tabHidden());
}

function clearBackoff() {
  waitingForSignIn = false;
  backoffTries = 0;
  backoffUntil = 0;
  if (backoffTimer && typeof window !== 'undefined') window.clearTimeout(backoffTimer);
  backoffTimer = null;
}

function retryLater(userId, error) {
  if (typeof window === 'undefined') return;
  waitingForSignIn = needsSignIn(error);
  const wait = backoffDelay(backoffTries);
  backoffTries += 1;
  backoffUntil = Date.now() + wait;
  if (backoffTimer) window.clearTimeout(backoffTimer);
  backoffTimer = window.setTimeout(() => {
    backoffTimer = null;
    // Hidden: nothing now; showing the tab again tries once.
    if (tabHidden()) return;
    if (userId === currentUser && waitingToSend(userId)) flush(userId, { now: true });
  }, wait);
}

/** For tests and the design gallery: where the back-off stands. */
export function backoffState() {
  return { tries: backoffTries, waitMs: Math.max(0, backoffUntil - Date.now()), hidden: tabHidden() };
}

// A save sent straight away is noted on the device until the server
// answers, so a refresh or a closed tab mid-save never loses it: whatever
// is still noted when the app starts again is sent with the queue (every
// save can be sent twice safely, see the top). (Break-it tester: a to-do
// added just before a refresh was lost.)
function sendingKey(userId) {
  return deviceKey('sending', userId);
}

function noteSending(userId, item) {
  writeJson(sendingKey(userId), [...(readJson(sendingKey(userId)) || []).filter((x) => x.qid !== item.qid), item]);
}

function doneSending(userId, item) {
  const left = (readJson(sendingKey(userId)) || []).filter((x) => x.qid !== item.qid);
  if (left.length) writeJson(sendingKey(userId), left);
  else removeKey(sendingKey(userId));
}

function keep(userId, item) {
  if (!write(userId, [...read(userId), item])) throw new NoRoomError();
}

function notify() {
  listeners.forEach((fn) => fn());
}

/** A new row's id, made on the device. */
export function newId() {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID();
  // Older browsers: a version 4 UUID from Math.random.
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = Math.floor(Math.random() * 16);
    return (c === 'x' ? r : ((r & 0x3) | 0x8)).toString(16);
  });
}

// ---- the version book ---------------------------------------------------------
// Which row a save is for: its id, or the natural key a table's rows are
// found by (one log per habit and day, one answer per Recovery and day).
const ROW_KEYS = {
  habit_logs: ['sprint_habit_id', 'local_date'],
  recovery_recharge_answers: ['recovery_id', 'local_date'],
  day_plans: ['user_id', 'local_date'],
  day_reviews: ['user_id', 'local_date'],
  weekly_debriefs: ['sprint_id', 'sprint_week'],
  person_settings: ['user_id'],
  sprint_reviews: ['sprint_id'],
  day_plan_habits: ['user_id', 'local_date'],
  wind_down_nights: ['user_id', 'night'],
  checkins: ['user_id', 'month'],
  // The coach store's Finances rows found by their own key, for a save sent "only if unchanged" (store.js saveChange).
  finance_settings: ['coach_id'],
  finance_targets: ['coach_id', 'month'],
};
// Only the tables whose updated_at the database keeps itself (the p1_touch
// trigger, server time). Older tables (decisions, journal_entries) write
// their own, so they are never guarded and save exactly as before.
export const VERSIONED_TABLES = ['outcome_objectives', 'performance_plans', 'plan_strategies', 'habits', 'sprints', 'todos', 'wins', 'habit_logs', 'recovery_periods', 'recovery_recharge_answers', 'day_plans', 'day_reviews', 'weekly_debriefs', 'person_settings', 'sprint_reviews', 'day_plan_habits', 'wind_down_nights', 'checkins'];
const versioned = new Set(VERSIONED_TABLES);
const versions = new Map();
// Queued saves refused as superseded: never read as "Saved" (useQueuedSave).
const supersededQids = new Set();

// Rows of an older table a page has asked to guard (guardRows): the inside
// Health Check's versions in `decisions` (follow-up 1, step 3). Only those
// rows are guarded, so every other tool's saves to `decisions` go exactly as
// before (their own two-tab rules).
const guarded = new Set();

/**
 * Guards these rows of a table the queue doesn't version on its own (keyed
 * by id): a save the page bases on a version (`basedOn`, the row's
 * updated_at as the page opened it or last saved it) is sent as "only if the
 * row is still at that version", refused as superseded otherwise (the page
 * says so: useSuperseded), and this window's own later saves follow on.
 */
export function guardRows(table, rows) {
  for (const row of rows || []) if (row?.id != null) guarded.add(`${table}|${row.id}`);
  return rows;
}

/** Stops guarding these rows (a page that guarded them has closed): later saves go as before. */
export function unguardRows(table, rows) {
  for (const row of rows || []) if (row?.id != null) guarded.delete(`${table}|${row.id}`);
}

function rowKey(table, fields) {
  if (!versioned.has(table)) {
    const k = fields?.id != null ? `${table}|${fields.id}` : null;
    return k && guarded.has(k) ? k : null;
  }
  const cols = ROW_KEYS[table] || ['id'];
  if (!fields || cols.some((c) => fields[c] == null)) return null;
  return `${table}|${cols.map((c) => fields[c]).join('|')}`;
}

function opKey(op) {
  return rowKey(op.table, { ...(op.values || {}), ...(op.match || {}) });
}

/**
 * A page's load tells the book which version of each row it now shows
 * (rows read with updated_at). Later changes to those rows are based on it.
 */
export function noteVersions(table, rows) {
  for (const row of rows || []) {
    const k = rowKey(table, row);
    if (k && row.updated_at) noteVersion(k, row.updated_at);
  }
  return rows;
}

// The book only ever moves forward. A load that read a row just before
// this window's own save landed answers after it, with the older version
// (quick ticks, 30 Oct): taking that would base the next change on the
// older version, and it would be refused as if another window had made
// the newer one. Another window's change is always later, so it is still
// taken.
//
// A version this window's own save made (rebase) is always taken, even
// while a quiet read is under way: the page shows that save. Skipping it
// left the book on the version before, so a change kept on the device as
// the page was refreshed went out based on it and, the new page knowing
// nothing of the old one's saves, was refused as another window's.
function noteVersion(k, at, { mine = false } = {}) {
  const had = versions.get(k);
  if (had && quietReads > 0 && !mine) return;
  if (had && Date.parse(had) > Date.parse(at)) return;
  versions.set(k, at);
}

// A read made only to keep the device's copies ready (warmDevice.js) is
// not something this window shows: it may note a row the window hasn't
// seen yet, but never moves on the version of one it shows, or a change
// made from the older page would go over another window's newer one.
let quietReads = 0;
export async function readQuietly(fn) {
  quietReads += 1;
  try {
    return await fn();
  } finally {
    quietReads -= 1;
  }
}

// The versions this window's own saves made, per row: a row found at one
// of these has moved on only because of this window, never another one.
const own = new Map();
function noteOwn(k, at) {
  if (!own.has(k)) own.set(k, new Set());
  own.get(k).add(at);
}
const isOwn = (k, at) => Boolean(k && at && own.get(k)?.has(at));

/** Thrown inside the queue when a save's row has moved on since it was read. */
export class SupersededError extends Error {
  constructor(table, row, id = null) {
    super('This was changed in another window.');
    this.name = 'SupersededError';
    this.code = 'SUPERSEDED';
    this.table = table;
    this.row = row;
    // The row's id, also when it has been taken away (row null): deleted in another tab.
    this.id = row?.id ?? id ?? null;
  }
}

/** Tell a page (useSuperseded) when one of its saves was refused as superseded. */
export function onSuperseded(fn) {
  supersededListeners.add(fn);
  return () => supersededListeners.delete(fn);
}

function announceSuperseded(error) {
  let heard = false;
  supersededListeners.forEach((fn) => { if (fn(error) === true) heard = true; });
  return heard;
}

// A queued save refused as superseded while no page that asked to hear of it
// later (`tellLater`) was open to say so (the tab that made it closed, and the
// queue was sent by the next page before the Health Check had opened; the
// break-it tester, 30 Nov): kept on the device until such a page opens
// (useSuperseded's `replay`), so it never vanishes without a word. A week at most.
const TOLD_LATER_MS = 7 * 24 * 60 * 60 * 1000;
const laterKey = (userId) => deviceKey('cache', userId, 'superseded');
function keepToTellLater(userId, error) {
  if (!userId) return;
  const now = Date.now();
  const kept = (readJson(laterKey(userId)) || []).filter((x) => x && now - x.at < TOLD_LATER_MS);
  kept.push({ at: now, table: error.table, row: error.row || null, id: error.id || null });
  writeJson(laterKey(userId), kept.slice(-20));
}
function takeToldLater(userId, tables) {
  if (!userId) return [];
  const kept = readJson(laterKey(userId));
  if (!Array.isArray(kept) || !kept.length) return [];
  const now = Date.now();
  const mine = kept.filter((x) => x && now - x.at < TOLD_LATER_MS && tables.includes(x.table));
  const left = kept.filter((x) => x && now - x.at < TOLD_LATER_MS && !tables.includes(x.table));
  if (left.length) writeJson(laterKey(userId), left);
  else removeKey(laterKey(userId));
  return mine.map((x) => Object.assign(new SupersededError(x.table, x.row, x.id), { later: true }));
}

/**
 * Tell a page when one of its own saves has landed, whichever way it went
 * (sent at once, or by the queue later, from this tab or another): `fn({
 * table, id, at, basedOn, mine })`, `mine` when the save was made in this tab.
 * A page that bases its saves on a version (the inside Health Check) moves its
 * base on, so its next save never carries the version from before (the
 * break-it tester, 30 Nov: a second offline edit was refused and lost).
 */
export function onSaveLanded(fn) {
  landedListeners.add(fn);
  return () => landedListeners.delete(fn);
}

// The same value as the server holds (numbers and times compare by
// value: 1.5 and "1.5", "…Z" and "…+00:00").
function same(a, b) {
  if (a === b || (a == null && b == null)) return true;
  if (a == null || b == null) return false;
  if (typeof a === 'object' || typeof b === 'object') return JSON.stringify(a) === JSON.stringify(b);
  if (`${a}` === `${b}`) return true;
  if (Number.isFinite(Number(a)) && Number.isFinite(Number(b)) && `${a}`.trim() !== '' && `${b}`.trim() !== '') return Number(a) === Number(b);
  const ta = Date.parse(a);
  const tb = Date.parse(b);
  return !Number.isNaN(ta) && !Number.isNaN(tb) && /\d{4}-\d{2}-\d{2}T/.test(`${a}`) && ta === tb;
}

// A save landed: the book and every later save to the same row that waits
// on the device (or was cut off mid-send) move on to the new version.
// The tab a save was made in (kept in the tab, so a reload is the same tab).
// The queue is on the device and any tab may send it: a save another tab
// made is never counted as this tab's own, and only the same tab's later
// saves follow on from it (the break-it tester, 16 Nov: one tab sending
// another's waiting save then wrote its own change over it). Saves kept
// before this (no tab) follow on as before.
let tabId = null;
function thisTab() {
  if (tabId) return tabId;
  try {
    tabId = globalThis.sessionStorage?.getItem('clarity-queue-tab') || null;
    if (!tabId) {
      tabId = newId();
      globalThis.sessionStorage?.setItem('clarity-queue-tab', tabId);
    }
  } catch {
    tabId = tabId || newId();
  }
  return tabId;
}
const sameTab = (a, b) => !a.tab || !b.tab || a.tab === b.tab;

function rebase(userId, op, data) {
  const k = opKey(op);
  if (!k) return;
  if (op.kind === 'delete') {
    versions.delete(k);
    return;
  }
  const at = data?.[0]?.updated_at;
  if (!at) return;
  const mineHere = !op.tab || op.tab === thisTab();
  const landed = { table: op.table, id: (op.values || {}).id ?? (op.match || {}).id ?? null, at, basedOn: op.basedOn || null, mine: mineHere };
  landedListeners.forEach((fn) => { try { fn(landed); } catch { /* a page's listener never stops the queue */ } });
  if (mineHere) noteOwn(k, at);
  noteVersion(k, at, { mine: mineHere });
  if (!userId) return;
  const follows = (x) => x.basedOn && !x.newestWins && x.qid !== op.qid && opKey(x) === k && sameTab(x, op);
  const move = (items) => items.map((x) => (follows(x) ? { ...x, basedOn: at } : x));
  const queued = read(userId);
  if (queued.some(follows)) write(userId, move(queued));
  const cut = readJson(sendingKey(userId)) || [];
  if (cut.some(follows)) writeJson(sendingKey(userId), move(cut));
}

// The version a new change is based on, when the book knows the row.
// newestWins: the person's own Finish (Tim, 17 Nov: newest choice wins).
// With the same item open in two tabs, Finish in either tab finishes it with
// that tab's answers, even when the other tab saved since, so it is never
// sent "only if unchanged" and never refused. A stale tab's later save is
// still checked, so it is refused and shows the finished item.
function withVersion(op) {
  if (op.newestWins) {
    const { basedOn, ...rest } = op;
    return rest;
  }
  if (op.basedOn || op.kind === 'delete' || op.ignoreDuplicates) return op;
  const k = opKey(op);
  const at = k && versions.get(k);
  return at ? { ...op, basedOn: at } : op;
}

// "Only if the row is still at the version it was based on": an update
// matched by its row and its updated_at. Nothing matched: the row has
// moved on (superseded), unless it already holds what was being saved.
// A match on null is "is null" (a to-do not deleted: deleted_at null), never "= null", which matches nothing.
const matchOn = (query, k, v) => (v === null ? query.is(k, null) : query.eq(k, v));

async function performBased(op, retried = false) {
  const cols = ROW_KEYS[op.table] || ['id'];
  const fields = { ...(op.values || {}), ...(op.match || {}) };
  const match = op.kind === 'update' ? { ...(op.match || {}) } : Object.fromEntries(cols.map((c) => [c, fields[c]]));
  let query = supabase.from(op.table).update(op.values);
  Object.entries(match).forEach(([k, v]) => { query = matchOn(query, k, v); });
  const { data, error, status } = await query.eq('updated_at', op.basedOn).select();
  if (error) throw withStatus(error, status);
  if (data?.length) return data;
  let now = supabase.from(op.table).select('*');
  Object.entries(match).forEach(([k, v]) => { now = matchOn(now, k, v); });
  const { data: rows, error: readError, status: readStatus } = await now.limit(1);
  if (readError) throw withStatus(readError, readStatus);
  const row = rows?.[0];
  if (!row) {
    if (op.kind === 'update' && op.quietIfGone) return [];
    if (op.kind === 'update') throw Object.assign(new Error('Nothing was found to update.'), { code: 'NOT_FOUND' });
    throw new SupersededError(op.table, null, fields.id); // taken away in another window since
  }
  if (Object.entries(op.values || {}).every(([k, v]) => same(v, row[k]))) return [row];
  // Moved on only by this window's own earlier save (its answer reached
  // the book after this change was based): this change is the newer one,
  // so it goes on top of it. Never refused as another window's.
  if (!retried && isOwn(opKey(op), row.updated_at)) return performBased({ ...op, basedOn: row.updated_at }, true);
  throw new SupersededError(op.table, row);
}

// A Finish sent newest wins carries the time it was pressed (finished_at).
// The newest choice wins, not the last to arrive: a Finish kept offline and
// sent later never writes over the row finished after it on another device
// (the break-it tester, 17 Nov).
async function laterFinishThere(op) {
  const at = Date.parse(op.values?.finished_at || '');
  const cols = ROW_KEYS[op.table];
  if (!op.newestWins || !cols || Number.isNaN(at)) return null;
  let now = supabase.from(op.table).select('*');
  for (const c of cols) now = now.eq(c, op.values[c]);
  const { data, error, status } = await now.limit(1);
  if (error) throw withStatus(error, status);
  const row = data?.[0];
  const there = Date.parse(row?.finished_at || '');
  return row && row.status === 'finished' && !Number.isNaN(there) && there > at ? row : null;
}

async function perform(op) {
  const later = await laterFinishThere(op);
  if (later) return [later];
  if (op.basedOn && (op.kind === 'update' || op.kind === 'upsert')) return performBased(op);
  let query = supabase.from(op.table);
  if (op.kind === 'upsert') {
    const options = {};
    if (op.onConflict) options.onConflict = op.onConflict;
    if (op.ignoreDuplicates) options.ignoreDuplicates = true;
    query = query.upsert(op.values, Object.keys(options).length ? options : undefined);
  } else if (op.kind === 'update') {
    query = query.update(op.values);
    Object.entries(op.match || {}).forEach(([k, v]) => { query = matchOn(query, k, v); });
  } else if (op.kind === 'delete') {
    query = query.delete();
    Object.entries(op.match || {}).forEach(([k, v]) => { query = query.eq(k, v); });
  } else {
    throw new Error(`Unknown save kind: ${op.kind}`);
  }
  const { data, error, status } = await query.select();
  if (error) throw withStatus(error, status);
  // An edit to a row that may have gone since (a tool's commit to-do deleted on another device): nothing to edit,
  // answered with no rows, never refused (op.quietIfGone; the break-it tester, Stage E, F3).
  if (op.kind === 'update' && (!data || data.length === 0) && op.quietIfGone) return [];
  if (op.kind === 'update' && (!data || data.length === 0)) {
    throw Object.assign(new Error('Nothing was found to update.'), { code: 'NOT_FOUND' });
  }
  return data;
}

// Saves sent straight away go one at a time, in the order they were
// made, so two quick changes to the same row (a tick, untick, tick) can
// never arrive the other way round and leave the last one undone
// (break-it tester). One that hangs holds the next back for at most
// WAIT_MS, so a stuck connection never stops every later save.
const WAIT_MS = 10000;
let sending = Promise.resolve();
// How many saves this window has made: a page's quiet refresh that sees
// this move while it loads knows its answer may be older than the screen.
let changes = 0;

/** A count that moves on with every save made (for useCachedLoad). */
export function changesMade() {
  return changes;
}

/**
 * Resolves once every save made so far has had its answer (or waits on
 * the device), and the queue's send under way is done. A quiet refresh
 * reads after this, so it reads what this window has already saved.
 */
export async function whenSent() {
  for (let i = 0; i < 20; i += 1) {
    const tail = sending;
    const flushing = flushPromise;
    await Promise.all([tail, flushing].map((p) => (p ? p.catch(() => null) : null)));
    if (tail === sending && flushing === flushPromise) return;
  }
}

/** True while the waiting saves are being sent (a reload would cut that short). */
export function sendingNow() {
  return Boolean(flushPromise);
}

/** Saves still waiting on the device to be sent (not the refused ones). */
export function waitingToSend(userId = currentUser) {
  return read(userId).some((x) => !x.failed);
}

/** Whether a save to one row (by its id) still waits on this device (a tool's commit to-do made offline). */
export function waitingFor(userId, table, id) {
  if (!userId || !id) return false;
  return read(userId).some((x) => !x.failed && x.table === table && (x.values?.id === id || x.match?.id === id));
}

/** Tell a listener whenever the queue changes. */
export function subscribeQueue(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/**
 * Sends a save now, or keeps it on the device when there's no connection.
 * Resolves { status: 'saved', data } or { status: 'queued', qid }. Rejects
 * when the server answered with a real error, or with NoRoomError when the
 * device can't keep it (so it is never shown as kept when it isn't).
 */
export function saveOrQueue(userId, op) {
  changes += 1;
  let timer;
  const before = Promise.race([sending, new Promise((r) => { timer = setTimeout(r, WAIT_MS); })]);
  const turn = before.then(() => {
    clearTimeout(timer);
    return sendOrKeep(userId, op);
  });
  sending = turn.catch(() => null);
  return turn;
}

async function sendOrKeep(userId, op) {
  // Based on the version this window shows now (after any earlier save to
  // the same row in this window has landed: saves go one at a time).
  const item = { ...withVersion(op), qid: newId(), at: Date.now(), tab: thisTab() };
  // Anything still waiting goes first, so saves never arrive out of order
  // (refused ones are set aside and don't hold the rest up).
  if (!isOnline() || backingOff() || read(userId).some((x) => !x.failed)) {
    keep(userId, item);
    if (isOnline()) flush(userId);
    return { status: 'queued', qid: item.qid };
  }
  noteSending(userId, item);
  try {
    const data = await perform(item);
    rebase(userId, item, data);
    return { status: 'saved', data };
  } catch (error) {
    if (error instanceof SupersededError) {
      announceSuperseded(error);
      return { status: 'superseded', row: error.row };
    }
    if (retryable(error)) {
      keep(userId, item);
      if (!backoffTimer) retryLater(userId, error);
      return { status: 'queued', qid: item.qid };
    }
    if (!explainsItsOwnRefusal(item, error)) reportRefusedSave(item, error);
    throw error;
  } finally {
    doneSending(userId, item);
  }
}

/**
 * Keeps a save on the device straight away, to be sent with the rest of
 * the queue (now if online, else on the next start or reconnect). For a
 * page being closed or refreshed with a save still waiting for its delay:
 * there's no time left to send it, but the device can keep it.
 */
export function keepForLater(userId, op) {
  if (!userId) return;
  changes += 1;
  try {
    keep(userId, { ...withVersion(op), qid: newId(), at: Date.now(), tab: thisTab() });
  } catch {
    // No room on the device: nothing more can be done as the page closes.
    return;
  }
  // Worth a try (a page kept for Back sends it now); if the page is going,
  // it stays kept and is sent next time.
  if (isOnline()) flush(userId);
}

/**
 * Sends everything waiting, oldest first. A save the server refuses (not
 * a lost connection) is kept aside under failed, so it is never retried
 * for ever and never silently dropped.
 */
export function flush(userId = currentUser, { now = false } = {}) {
  if (!userId || !isOnline()) return Promise.resolve();
  // Waiting out a back-off (or hidden while one waits): nothing is sent,
  // unless this is the one try for the tab shown or the connection back.
  if (!now && backingOff()) return Promise.resolve();
  // One send at a time; a second call waits for the one under way.
  if (flushPromise) return flushPromise;
  const mine = epoch;
  flushPromise = (async () => {
    for (;;) {
      if (mine !== epoch) break;
      const item = read(userId).find((x) => !x.failed);
      if (!item) break;
      // A session that expired while offline is refreshed first; until it
      // is, nothing is sent (it would be refused as anonymous). A refresh
      // that can't get through never signs anyone out and never drops the
      // queue (AuthContext.jsx): it is tried again a little later.
      try {
        const { data } = await supabase.auth.getSession();
        if (!data?.session) {
          sessionLater(userId);
          break;
        }
      } catch {
        sessionLater(userId);
        break;
      }
      sessionTries = 0;
      try {
        const data = await perform(item);
        if (mine !== epoch) break;
        clearBackoff();
        write(userId, read(userId).filter((x) => x.qid !== item.qid));
        rebase(userId, item, data);
      } catch (error) {
        if (mine !== epoch) break;
        // Superseded: a newer version is on the server. Not kept (it would
        // replace the newer one), never silent: the page says so and
        // shows the latest.
        if (error instanceof SupersededError) {
          supersededQids.add(item.qid);
          write(userId, read(userId).filter((x) => x.qid !== item.qid));
          if (!announceSuperseded(error) && item.tellLater) keepToTellLater(userId, error);
          continue;
        }
        if (retryable(error)) {
          retryLater(userId, error);
          break;
        }
        const quiet = explainsItsOwnRefusal(item, error);
        if (!quiet) reportRefusedSave(item, error);
        write(userId, read(userId).map((x) => (x.qid === item.qid ? { ...x, failed: true, ...(quiet ? { quiet: true } : {}) } : x)));
      }
    }
  })().finally(() => {
    flushPromise = null;
    notify();
  });
  return flushPromise;
}

// After a long flight the first refresh may still be refused for want of
// a connection, and the sign-in library then waits a minute before it
// tries the same refresh again. So the queue tries again on its own, a
// little later each time (10, 20, 40, then every 60 seconds), while there
// is a connection and something to send. A refreshed sign-in sends at
// once anyway (retrySyncQueue).
let sessionTimer = null;
let sessionTries = 0;
function sessionLater(userId) {
  if (sessionTimer || typeof window === 'undefined') return;
  const wait = Math.min(10000 * 2 ** sessionTries, 60000);
  sessionTries += 1;
  sessionTimer = window.setTimeout(() => {
    sessionTimer = null;
    // Hidden: showing the tab again tries once.
    if (userId === currentUser && isOnline() && !tabHidden() && waitingToSend(userId)) flush(userId);
  }, wait);
}

// Refusals a page explains in its own words, so the general "One change
// didn't save" notice stays away (tidy follow-up 3, run 7's 5): a person's
// own question refused because the tool already has its two (23505, a
// third sent offline from another tab or device) shows as its own stray
// row in My Account, and saving again can't help. Set aside as failed like
// any refusal, so nothing is retried, but counted as `quiet`.
const EXPLAINED_REFUSALS = { own_questions: new Set(['23505']) };
export function explainsItsOwnRefusal(item, error) {
  return !!EXPLAINED_REFUSALS[item?.table]?.has(`${error?.code || ''}`);
}

// A save the server refused, that won't be tried again, is an error worth knowing about (full sweep item 3; 100's
// app_errors): the table, the kind of save and the database's code and words, never the values saved.
function reportRefusedSave(item, error) {
  const code = typeof error?.code === 'string' && error.code ? ` (${error.code})` : '';
  const words = typeof error?.message === 'string' ? `: ${error.message}` : '';
  reportAppError({ kind: 'save', message: `A save was refused, ${item?.kind || 'save'} ${item?.table || 'unknown'}${code}${words}` });
}

/** Who is signed in: their waiting saves are sent on every reconnect. */
export function startSyncQueue(userId) {
  currentUser = userId;
  if (!userId) return;
  // Saves cut off by a refresh or a closed tab go first.
  const cut = readJson(sendingKey(userId)) || [];
  if (cut.length) {
    const queued = read(userId);
    write(userId, [...cut.filter((x) => !queued.some((q) => q.qid === x.qid)), ...queued]);
    removeKey(sendingKey(userId));
  }
  flush(userId);
}

/** Sign out: nothing more is sent, and nothing is written back. */
export function stopSyncQueue() {
  epoch += 1;
  currentUser = null;
  if (sessionTimer) window.clearTimeout(sessionTimer);
  sessionTimer = null;
  sessionTries = 0;
  clearBackoff();
}

/**
 * Once the person has been told a save was refused, it is set aside for
 * good: its typing is still in the page's draft, so it comes back when the
 * page is opened again, and it isn't announced on every start.
 */
export function dismissFailed(userId = currentUser) {
  if (!userId) return;
  const items = read(userId);
  if (items.some((x) => x.failed)) write(userId, items.filter((x) => !x.failed));
}

/**
 * Forget saves still waiting for one row (a plan discarded before its
 * save was sent), so it can't come back once the connection returns.
 * Returns how many were dropped.
 */
export function dropQueued(userId, table, id) {
  if (!userId) return 0;
  const items = read(userId);
  const keepItems = items.filter((x) => !(x.table === table && (x.values?.id === id || x.match?.id === id)));
  if (keepItems.length !== items.length) write(userId, keepItems);
  return items.length - keepItems.length;
}

/** After a refreshed sign-in, try again whatever waited for it. */
// Only a wait for the sign-in is cut short: the sign-in library also
// says SIGNED_IN whenever a tab is shown again, and a database that isn't
// answering keeps its back-off (the tab shown again has its own one try).
export function retrySyncQueue() {
  if (currentUser) flush(currentUser, { now: waitingForSignIn });
}

// The connection noticed again (any answer at all): sent, unless a
// back-off is waiting, so a database that answers slowly, and so keeps
// marking the connection lost and found, is never retried faster.
subscribeOnline((on) => {
  if (on && currentUser) flush(currentUser);
});

// The one try at once: the browser saying the connection is back, or the
// tab shown again.
if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
  window.addEventListener('online', () => {
    if (currentUser && waitingToSend(currentUser)) flush(currentUser, { now: true });
  });
}
if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
  document.addEventListener('visibilitychange', () => {
    if (!tabHidden() && currentUser && waitingToSend(currentUser)) flush(currentUser, { now: true });
  });
}

/**
 * How many saves are waiting, how many the server refused (`failed`), and
 * how many of those a page explains itself (`quiet`, not in `failed`).
 */
export function queueState(userId = currentUser) {
  const items = read(userId);
  return {
    waiting: items.filter((x) => !x.failed).length,
    failed: items.filter((x) => x.failed && !x.quiet).length,
    quiet: items.filter((x) => x.failed && x.quiet).length,
  };
}

let snapshot = { waiting: 0, failed: 0, quiet: 0 };
function getSnapshot() {
  const next = queueState();
  if (next.waiting !== snapshot.waiting || next.failed !== snapshot.failed || next.quiet !== snapshot.quiet) snapshot = next;
  return snapshot;
}

function subscribe(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/**
 * For a page: call onLatest(error) when one of its saves (to one of
 * `tables`) was refused because the row had moved on in another window.
 * The page shows the friendly message and reloads the newest version.
 */
export function useSuperseded(tables, onLatest, { replay = false } = {}) {
  const ref = useRef(onLatest);
  useEffect(() => { ref.current = onLatest; });
  const list = tables.join(',');
  useEffect(() => {
    const off = onSuperseded((error) => {
      if (!list.split(',').includes(error.table)) return false;
      // The page's own answer: false when the refusal isn't one of its own rows.
      return ref.current?.(error) !== false;
    });
    // A refusal kept for a page like this one (`tellLater`) is said now.
    if (replay) takeToldLater(currentUser, list.split(',')).forEach((error) => ref.current?.(error));
    return off;
  }, [list, replay]);
}

/** For a component: { waiting, failed } for the signed-in person. */
export function useQueueState() {
  return useSyncExternalStore(subscribe, getSnapshot, () => snapshot);
}

/**
 * For a page that saved while offline: 'offline' ("Will sync") while its
 * own save waits on the device, 'saved' once the server has it, and
 * 'failed' if the server refused it; 'idle' before anything was kept.
 * Feed it to SaveStatus. markQueued takes the qid saveOrQueue returned.
 */
export function useQueuedSave() {
  useQueueState(); // re-render whenever the queue changes
  const [qid, setQid] = useState(null);
  // Once refused, always refused: a refused save set aside later
  // (dismissFailed) must never then read as saved.
  const refused = useRef(new Set());
  let state = 'idle';
  if (qid) {
    const item = read(currentUser).find((x) => x.qid === qid);
    if (item?.failed) refused.current.add(qid);
    if (refused.current.has(qid)) state = 'failed';
    else if (supersededQids.has(qid)) state = 'idle'; // the page shows the latest instead
    else state = item ? 'offline' : 'saved';
  }
  return [state, (id) => setQid(id)];
}

import { supabase } from '../supabase';
import { deviceKey, readJson, writeJson } from '../deviceStore';
import { columnsKnown, markColumns } from '../performance/columnReady';

// Where the Life balance review keeps the Draft 6 answers the wheel's own row
// has no column for (the best area, "What makes it … not …?", what gives and
// drains energy, the first step and its day): one tool_answers row per
// review, tool 'life_balance', once Tim has run migration 071. The wheel's
// own row (wheel_of_life_checkins: the scores, the area chosen and "What
// would lift it?") is saved exactly as before.
//
// Device first: each review's answers are kept on the device at once
// (clarity-life-balance-local:<person>, keyed by the check-in's id), then sent.
// Until 071 has run the database refuses the tool (its check), so they stay
// here, quietly, and are sent on a later visit once it takes them. Sign out
// clears the copy (clearAppStorage.js PERSONAL_KINDS) after counting what
// still waits (signOutCopies.js).

export const LIFE_BALANCE_KIND = 'life-balance-local';
const TABLE = 'tool_answers';
const TITLE = 'Life balance review';

const keyOf = (userId) => deviceKey(LIFE_BALANCE_KIND, userId);

function readAll(userId) {
  const v = userId ? readJson(keyOf(userId)) : null;
  return v && typeof v === 'object' && !Array.isArray(v) ? v : {};
}

/** The reviews' answers kept on this device: { [checkinId]: { id, answers, sent } }. */
export function lifeBalanceKept(userId) {
  const out = {};
  for (const [checkinId, r] of Object.entries(readAll(userId))) {
    if (checkinId === '__proto__' || !r || typeof r !== 'object' || typeof r.id !== 'string') continue;
    out[checkinId] = { id: r.id, answers: r.answers && typeof r.answers === 'object' ? r.answers : {}, sent: r.sent === true };
  }
  return out;
}

/** How many of them haven't reached the account yet (for Sign out). */
export function lifeBalanceWaiting(userId) {
  return Object.values(lifeBalanceKept(userId)).filter((r) => !r.sent).length;
}

// Before 071 the database refuses the tool, and a check can't be read without trying it. So until a save has been
// taken once (then 071 is known for good, columnReady.js), a send is tried at most once a day on this device, and only
// from the Life balance review itself: no other page ever makes the request (Stage E follow-up).
const NOT_YET_KEY = 'clarity-life-balance-not-yet';
const DAY_MS = 24 * 60 * 60 * 1000;
function triedToday() {
  try {
    const at = Number(window.localStorage.getItem(NOT_YET_KEY) || 0);
    // A try kept with a time still to come (the clock was set ahead, then put right) counts as no try: it would
    // otherwise hold every send back until that time and a day more (the Stage E break-it tester, Q3).
    const age = Date.now() - at;
    return Number.isFinite(age) && age >= 0 && age < DAY_MS;
  } catch {
    return false;
  }
}
function noteNotYet() {
  try {
    window.localStorage.setItem(NOT_YET_KEY, String(Date.now()));
  } catch {
    // Storage blocked: tried again next time.
  }
}
const mayTry = () => columnsKnown('071') || !triedToday();

const newId = () => (globalThis.crypto?.randomUUID ? globalThis.crypto.randomUUID() : `${Date.now()}-${Math.random()}`.replace(/\D/g, ''));

async function send(userId, checkinId, record) {
  const { error } = await supabase.from(TABLE).upsert({
    id: record.id,
    user_id: userId,
    tool: 'life_balance',
    title: TITLE,
    status: 'completed',
    answers: { ...record.answers, checkinId },
    finished_at: new Date().toISOString(),
  }, { onConflict: 'id' });
  if (error) {
    if (`${error.code || ''}` === '23514') noteNotYet(); // before 071: the tool is refused; tried again tomorrow
    return false; // offline or refused: kept here, tried again later
  }
  markColumns('071');
  const all = readAll(userId);
  if (all[checkinId]?.id === record.id) writeJson(keyOf(userId), { ...all, [checkinId]: { ...all[checkinId], sent: true } });
  return true;
}

/**
 * Keep one review's answers (lifeBalanceAnswers' shape) with its check-in's id, then send them. Resolves 'saved'
 * once the table has them, else 'device' (before 071, or offline). Never throws.
 */
export async function saveLifeBalanceAnswers(userId, checkinId, answers) {
  if (!userId || !checkinId) return 'device';
  const all = readAll(userId);
  const record = { id: all[checkinId]?.id || newId(), answers, sent: false };
  writeJson(keyOf(userId), { ...all, [checkinId]: record });
  if (!mayTry()) return 'device';
  try {
    return (await send(userId, checkinId, record)) ? 'saved' : 'device';
  } catch {
    return 'device';
  }
}

/**
 * Send whatever still waits on this device (a later visit, once 071 is there). Quiet; resolves how many went.
 * `signingOut`: Sign out is a deliberate act, so it tries once more even inside the day's limit (one request: the first
 * refusal stops it), and "Wait" can then help once 071 has run (the functionality tester, Stage E, P2).
 */
export async function moveLifeBalanceAnswers(userId, { signingOut = false } = {}) {
  let moved = 0;
  if (!signingOut && !mayTry()) return 0;
  for (const [checkinId, r] of Object.entries(lifeBalanceKept(userId))) {
    if (r.sent) continue;
    try {
      if (await send(userId, checkinId, r)) moved += 1;
      else break; // not yet, or offline: the rest wait too
    } catch {
      break;
    }
  }
  return moved;
}

/**
 * A check-in deleted: its answers go too, from this device and from the table, found there by the person and the
 * check-in's id (answers.checkinId), so a device that never held them leaves none behind (the Stage E break-it tester,
 * P2). Before 071 the table has none to find. Resolves what went, for Undo: this device's copy, else the table's.
 */
export async function dropLifeBalanceAnswers(userId, checkinId) {
  if (!userId || !checkinId) return null;
  const all = readAll(userId);
  const had = all[checkinId] || null;
  if (had) {
    const { [checkinId]: _gone, ...rest } = all;
    writeJson(keyOf(userId), rest);
  }
  let fromTable = null;
  try {
    const { data, error } = await supabase.from(TABLE).delete()
      .eq('user_id', userId).eq('tool', 'life_balance').eq('answers->>checkinId', checkinId)
      .select('*');
    const row = !error && Array.isArray(data) ? data[0] : null;
    if (row && row.answers && typeof row.answers === 'object') {
      const { checkinId: _id, ...answers } = row.answers;
      fromTable = { id: row.id, answers, sent: false };
    }
  } catch {
    // Offline: the row stays until it can go; nothing shows it without its check-in.
  }
  return had || fromTable;
}

/**
 * Undo after a delete (Tim's answer, Stage E Q2): the answers come back on this device with their own id and are sent
 * again (071's tool_answers row, the same id), or wait on the device before 071 as they did. Never throws.
 */
export async function restoreLifeBalanceAnswers(userId, checkinId, record) {
  if (!userId || !checkinId || !record || typeof record !== 'object' || !record.answers) return 'none';
  const back = { id: record.id || newId(), answers: record.answers, sent: false };
  writeJson(keyOf(userId), { ...readAll(userId), [checkinId]: back });
  if (!mayTry()) return 'device';
  try {
    return (await send(userId, checkinId, back)) ? 'saved' : 'device';
  } catch {
    return 'device';
  }
}

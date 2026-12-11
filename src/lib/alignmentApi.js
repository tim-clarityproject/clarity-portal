// Strategic Alignment Health Check: data layer (no UI).
//
// Talks to the alignment_open / alignment_save functions in Supabase. The
// respondent has no login, so every call carries the link token, their email
// and the 6-character access code. The access code is held in memory only and
// is never written to localStorage.

import { supabase } from './supabase';

/** Wait times between retries: 1s, 2s, 5s, then every 10s. */
const RETRY_DELAYS_MS = [1000, 2000, 5000, 10000];
/** How long typing must pause before a save is sent. */
const TYPING_DEBOUNCE_MS = 1000;

const GENERIC_ERROR = 'Those details don’t match. Check the email and access code you were sent.';
const NETWORK_ERROR = 'We couldn’t reach the server. Check your connection and try again.';
export const SAVE_REFUSED = 'Your latest answers weren’t saved. Open your Health Check again to carry on. If it keeps happening, let your coach know.';

/**
 * @typedef {Object} AlignmentData
 * @property {string} [objective]
 * @property {{id: string, text: string, level?: 1|2|3}[]} [csfs]
 *   level: how much the CSF matters to the objective, 3 Critical, 2 Very
 *   important, 1 Important; none saved reads as 2 (csfLevel and withCsfLevel
 *   in src/lib/alignmentScore.js, methods M20.1, version 1.4).
 * @property {{id: string, text: string, started?: string, startedOn?: string, due?: string, dueOn?: string}[]} [projects]
 *   Project dates are optional (src/lib/projectDates.js).
 * @property {Object<string, Object<string, {contrib?: Object<string, number>, progress?: number, resource?: number}>>} [ratings]
 *   Keyed rater -> project id -> ratings. Rater key is "owner" for now.
 * @property {30|40|50|60|70|80} [importantLine] The line for "important": a project is
 *   important when its strategic importance is above it. None saved reads as 50
 *   (importantLine and withImportantLine in src/lib/alignmentScore.js). Kept at
 *   the top of the answers, never inside ratings, whose every key is a rater.
 */

/**
 * @typedef {Object} AlignmentSession
 * @property {'invited'|'in_progress'|'complete'} status
 * @property {Object|null} currentStep  Screen name and project index, e.g. {screen: 'rate', project: 2}
 * @property {AlignmentData} data
 * @property {number} version
 * @property {string} updatedAt
 * @property {string|null} completedAt When the session was first completed (server clock).
 */

/**
 * @typedef {'idle'|'saving'|'saved'|'error'} SaveStatus
 */

const backupKey = (token) => `alignment-backup:${token}`;

/**
 * Reads the browser backup copy for a session, or null. Never contains the access code.
 * @param {string} token
 * @returns {{data: AlignmentData, currentStep: Object|null, version: number, savedAt: string, unsaved: boolean}|null}
 */
export function readBackup(token) {
  try {
    const raw = localStorage.getItem(backupKey(token));
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function writeBackup(token, backup) {
  try {
    localStorage.setItem(backupKey(token), JSON.stringify(backup));
  } catch {
    // Storage may be blocked or full; the server copy is the one that matters.
  }
}

/**
 * Removes the browser backup copy for a session.
 * @param {string} token
 */
export function clearBackup(token) {
  try {
    localStorage.removeItem(backupKey(token));
  } catch {
    // ignore
  }
}

function toSession(row) {
  return {
    status: row.status,
    currentStep: row.current_step ?? null,
    data: row.data ?? {},
    version: row.version,
    updatedAt: row.updated_at,
    completedAt: row.completed_at ?? null,
    // The organisation name, from alignment_open once migration 022 has run;
    // null before that, and the page and PDF then leave it out.
    organisation: typeof row.client_label === 'string' && row.client_label.trim() ? row.client_label.trim() : null,
    // The first name of the coach who sent the link, from alignment_open once
    // migration 034 has run; null before that, and the page says "your coach".
    coachName: typeof row.coach_name === 'string' && row.coach_name.trim() ? row.coach_name.trim() : null,
    // The guest's choice of who sees the answers, once migration 044 has
    // run; null before that (the page then keeps it on the device).
    sharedWithCoach: typeof row.shared_with_coach === 'boolean' ? row.shared_with_coach : null,
  };
}

/**
 * Saves the guest's choice of who sees the answers (migration 044,
 * alignment_set_sharing), checked with the link, email and access code.
 * @returns {Promise<{ok: true, shared: boolean, notified: boolean, newCode: boolean} | {ok: false, missing?: boolean, error?: string}>}
 *   missing: the function isn't there yet (044 not run).
 */
export async function setSharing(token, email, code, shared) {
  try {
    const { data, error } = await supabase.rpc('alignment_set_sharing', {
      p_token: token,
      p_email: email,
      p_code: code,
      p_shared: Boolean(shared),
    });
    if (error) return { ok: false, missing: error.code === 'PGRST202' || error.code === '42883' || error.status === 404 };
    // ended (076): a switched-off partner's link nobody had started; `name` is the partner's first name.
    if (!data || !data.ok) return { ok: false, error: data?.error || 'invalid', ...(data?.error === 'ended' ? { name: data.name || null } : {}) };
    // newCode (045): Only you has just replaced the access code, which is on
    // its way to the guest's email; the old code no longer opens anything.
    return { ok: true, shared: data.shared_with_coach === true, notified: data.notified === true, newCode: data.new_code === true };
  } catch {
    return { ok: false };
  }
}

/**
 * Checks the link token, email and access code, and loads the session.
 * One generic message is returned whatever part was wrong.
 *
 * @param {string} token  From the link.
 * @param {string} email
 * @param {string} code   6-character access code (kept in memory only).
 * @returns {Promise<{ok: true, session: AlignmentSession} | {ok: false, error: 'invalid'|'locked'|'network'|'new_code'|'ended', message: string, name?: string|null}>}
 *   new_code (045): the code that was just replaced; the new one is on its way to the guest's email.
 *   ended (076): a switched-off partner's link nobody had started; `name` is the partner's first name.
 */
/**
 * The first name of the coach or partner who sent this link (075's alignment_sender), for the welcome's "Adie sent you
 * this.", or null: no one recorded, a switched-off link, before 075, or no connection. Never anything else about it.
 */
export async function linkSender(token) {
  try {
    const { data, error } = await supabase.rpc('alignment_sender', { p_token: token });
    return !error && typeof data === 'string' && data.trim() ? data.trim().slice(0, 60) : null;
  } catch {
    return null;
  }
}

/**
 * Whether this link has ended because the partner who sent it is switched off and nobody has started it yet (076), and
 * that partner's first name for "Ask Adie for a new one.". `{ ended: false }` for anything else, before 076 has run,
 * or with no connection: the email and code screen then says what it always has.
 * @returns {Promise<{ended: boolean, name: string|null}>}
 */
export async function linkEnded(token) {
  try {
    const { data, error } = await supabase.rpc('alignment_link_ended', { p_token: token });
    if (error || !data || data.ended !== true) return { ended: false, name: null };
    return { ended: true, name: typeof data.name === 'string' && data.name.trim() ? data.name.trim().slice(0, 60) : null };
  } catch {
    return { ended: false, name: null };
  }
}

/**
 * K60 (201's alignment_find): the link of the Health Check that this email and access code open, for someone at the
 * bare /health-check who has lost their link. The same one message whatever part was wrong, and the same lockout as the
 * link's own (5 misses lock that email's Health Checks for 15 minutes).
 * @returns {Promise<{ok: true, token: string} | {ok: false, error: 'invalid'|'locked'|'network', message: string}>}
 */
export async function findHealthCheck(email, code) {
  try {
    const { data, error } = await supabase.rpc('alignment_find', { p_email: email, p_code: code });
    if (error || !data) return { ok: false, error: 'network', message: NETWORK_ERROR };
    if (data.ok && typeof data.token === 'string' && data.token) return { ok: true, token: data.token };
    return { ok: false, error: data.error === 'locked' ? 'locked' : 'invalid', message: data.message || GENERIC_ERROR };
  } catch {
    return { ok: false, error: 'network', message: NETWORK_ERROR };
  }
}

export async function openSession(token, email, code) {
  try {
    const { data, error } = await supabase.rpc('alignment_open', {
      p_token: token,
      p_email: email,
      p_code: code,
    });
    if (error || !data) {
      return { ok: false, error: 'network', message: NETWORK_ERROR };
    }
    if (!data.ok) {
      return { ok: false, error: data.error || 'invalid', message: data.message || GENERIC_ERROR, ...(data.error === 'ended' ? { name: data.name || null } : {}) };
    }
    return { ok: true, session: toSession(data) };
  } catch {
    return { ok: false, error: 'network', message: NETWORK_ERROR };
  }
}

/**
 * Creates the save queue for one open session. Saves are sent one at a time,
 * in order, always with the latest data and the latest known version.
 *
 * Events (subscribe with `on`):
 *  - 'status'   (status: SaveStatus, detail: {message?: string, retryable?: boolean, error?: string})
 *  - 'conflict' ({data, currentStep, version, updatedAt, status}) the server had a newer
 *               copy; it has been taken and nothing was overwritten.
 *
 * @param {Object} options
 * @param {string} options.token
 * @param {string} options.email
 * @param {string} options.code     Held in memory only.
 * @param {AlignmentSession} options.session  The session returned by openSession.
 * @returns {{
 *   queueSave: (changes: {data?: AlignmentData, currentStep?: Object|null, complete?: boolean}, opts?: {immediate?: boolean}) => void,
 *   on: (event: 'status'|'conflict', fn: Function) => () => void,
 *   getStatus: () => SaveStatus,
 *   getVersion: () => number,
 *   flush: () => void,
 *   destroy: () => void,
 * }}
 */
export function createSaveQueue({ token, email, code, session }) {
  let version = session.version;
  let latest = { data: session.data, currentStep: session.currentStep };
  let wantComplete = false;
  let dirty = false;
  let inFlight = false;
  let status = 'idle';
  let attempt = 0;
  let debounceTimer = null;
  let retryTimer = null;
  let destroyed = false;
  let halted = false; // stopped on an error that retrying cannot fix
  const listeners = { status: new Set(), conflict: new Set() };

  const emit = (event, ...args) => {
    listeners[event].forEach((fn) => {
      try {
        fn(...args);
      } catch {
        // a faulty listener must not break saving
      }
    });
  };

  const setStatus = (next, detail = {}) => {
    status = next;
    emit('status', next, detail);
  };

  const persistBackup = (unsaved) => {
    writeBackup(token, {
      data: latest.data,
      currentStep: latest.currentStep,
      version,
      savedAt: new Date().toISOString(),
      unsaved,
    });
  };

  const clearTimers = () => {
    clearTimeout(debounceTimer);
    clearTimeout(retryTimer);
    debounceTimer = null;
    retryTimer = null;
  };

  async function send() {
    if (destroyed || inFlight || !dirty || halted) return;
    inFlight = true;
    clearTimeout(retryTimer);
    retryTimer = null;
    setStatus('saving');

    // Snapshot exactly what this request carries, so edits made while it is in
    // flight are not marked as saved when it returns.
    const sent = { data: latest.data, currentStep: latest.currentStep, complete: wantComplete };

    let result;
    try {
      const { data, error } = await supabase.rpc('alignment_save', {
        p_token: token,
        p_email: email,
        p_code: code,
        p_data: sent.data,
        p_current_step: sent.currentStep ?? null,
        p_expected_version: version,
        p_complete: sent.complete,
      });
      result = error || !data ? { ok: false, error: 'network' } : data;
    } catch {
      result = { ok: false, error: 'network' };
    }

    inFlight = false;
    if (destroyed) return;

    if (result.ok) {
      version = result.version;
      attempt = 0;
      const changedSince = latest.data !== sent.data || latest.currentStep !== sent.currentStep
        || (wantComplete && !sent.complete);
      if (changedSince) {
        persistBackup(true);
        send();
      } else {
        dirty = false;
        persistBackup(false);
        setStatus('saved');
      }
      return;
    }

    if (result.conflict) {
      // Take the server copy. Do not overwrite it.
      version = result.version;
      latest = { data: result.data ?? {}, currentStep: result.current_step ?? null };
      dirty = false;
      wantComplete = false;
      attempt = 0;
      persistBackup(false);
      setStatus('saved');
      emit('conflict', {
        data: latest.data,
        currentStep: latest.currentStep,
        version,
        updatedAt: result.updated_at,
        status: result.status,
      });
      return;
    }

    if (result.error === 'network') {
      const delay = RETRY_DELAYS_MS[Math.min(attempt, RETRY_DELAYS_MS.length - 1)];
      attempt += 1;
      setStatus('error', { message: 'Not saved yet, retrying', retryable: true });
      retryTimer = setTimeout(send, delay);
      return;
    }

    // invalid / locked / invalid_data: retrying will not help. The database's
    // own wording for refused answers is technical, so it is never shown.
    halted = true;
    const message = result.error === 'invalid_data' ? SAVE_REFUSED : (result.message || GENERIC_ERROR);
    // error: 'new_code' (045) is the code that was just replaced: the page asks for the new one.
    // error: 'ended' (076): a switched-off partner's link whose first answer never saved: the page shows the run-out page.
    setStatus('error', { message, retryable: false, error: result.error, ...(result.error === 'ended' ? { name: result.name || null } : {}) });
  }

  const handleOnline = () => {
    if (dirty && !inFlight && !halted) {
      attempt = 0;
      send();
    }
  };
  if (typeof window !== 'undefined') {
    window.addEventListener('online', handleOnline);
  }

  return {
    /**
     * Records the latest answers and schedules a save.
     * @param {{data?: AlignmentData, currentStep?: Object|null, complete?: boolean}} changes
     *   `data` is the FULL answers object (the screens keep one shared copy).
     *   Always pass a new object, not a mutated one, so edits made during a save are noticed.
     * @param {{immediate?: boolean}} [opts] immediate: true for rating taps and Continue;
     *   false/omitted for typing, which waits about 1 second after the last keystroke.
     */
    queueSave(changes, { immediate = false } = {}) {
      if (destroyed) return;
      if (changes.data !== undefined) latest = { ...latest, data: changes.data };
      if (changes.currentStep !== undefined) latest = { ...latest, currentStep: changes.currentStep };
      if (changes.complete) wantComplete = true;
      dirty = true;
      halted = false;
      persistBackup(true);

      clearTimeout(debounceTimer);
      if (immediate) {
        debounceTimer = null;
        if (!inFlight) {
          clearTimeout(retryTimer);
          retryTimer = null;
          send();
        }
        // If a save is in flight, the follow-up send happens when it returns.
      } else {
        debounceTimer = setTimeout(send, TYPING_DEBOUNCE_MS);
      }
    },

    /**
     * Subscribes to 'status' or 'conflict'. Returns an unsubscribe function.
     * @param {'status'|'conflict'} event
     * @param {Function} fn
     */
    on(event, fn) {
      listeners[event].add(fn);
      return () => listeners[event].delete(fn);
    },

    /** @returns {SaveStatus} */
    getStatus: () => status,

    /** @returns {number} The last version the server confirmed. */
    getVersion: () => version,

    /** Sends any waiting changes now (for example when leaving the page). */
    flush() {
      clearTimeout(debounceTimer);
      debounceTimer = null;
      send();
    },

    /** Stops timers and listeners. Call when the page unmounts. */
    destroy() {
      destroyed = true;
      clearTimers();
      if (typeof window !== 'undefined') {
        window.removeEventListener('online', handleOnline);
      }
      listeners.status.clear();
      listeners.conflict.clear();
    },
  };
}

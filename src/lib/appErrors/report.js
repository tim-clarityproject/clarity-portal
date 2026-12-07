import { browserOf, cleanReport } from './scrub.js';

// The browser's side of app_errors (full sweep item 3; migration 100). Anything can call reportAppError: the crash
// screen, the window's own error events, the offline queue's refused saves, a request the server answered with an
// error. It never throws, never waits and never slows the page:
//
//   - nothing is kept while the device is offline (being offline isn't an error, and what fails then is the network);
//   - every report is scrubbed first (scrub.js): the page's address with no ids, the message with nothing a person
//     typed, the browser as its family and system;
//   - the same report made again before it goes is one report with a count; at most QUEUE_MAX different ones wait;
//   - a tab sends at most TAB_MAX reports in TAB_WINDOW_MS (the database also limits each tab and everyone together);
//   - they go together, BATCH_DELAY_MS after the first, in one request, quietly;
//   - if sending is refused (the database said no, or 100 hasn't run), this page sends nothing more until it is
//     opened again, so the recording itself can never loop or flood. A lost connection keeps them for the next try.
//
// Sign out drops anything still waiting (forgetPendingErrors, from clearAppStorage.js), so nothing made while one
// person was signed in goes as another. Checked by tests/performance/app-errors.test.mjs.

export const QUEUE_MAX = 10;
export const BATCH_DELAY_MS = 2000;
export const TAB_MAX = 30;
export const TAB_WINDOW_MS = 10 * 60 * 1000;

const fresh = () => ({
  queue: [], // { kind, page, message, browser, count }
  sentTimes: [],
  stopped: false,
  timer: null,
  sending: false,
});
let state = fresh();
let deps = {
  send: null, // async (reports) => { ok: true } | { ok: false, retry: boolean }
  online: () => (typeof navigator === 'undefined' ? true : navigator.onLine !== false),
  page: () => (typeof window === 'undefined' || !window.location ? '/' : window.location.pathname),
  browser: () => (typeof navigator === 'undefined' ? '' : navigator.userAgent),
  now: () => Date.now(),
  later: (fn, ms) => setTimeout(fn, ms),
  cancel: (t) => clearTimeout(t),
};

/** Sets how reports are sent and what the page is (capture.js in the app; fakes in the tests). */
export function configureReporter(given = {}) {
  deps = { ...deps, ...given };
}

/** For the tests: everything back as a page just opened. */
export function resetReporter() {
  if (state.timer) deps.cancel(state.timer);
  state = fresh();
  browserCache = null;
}

/** What is waiting to go (the tests read it). */
export function pendingReports() {
  return state.queue.map((r) => ({ ...r }));
}

/** Whether this page has stopped sending (after a refusal). */
export function reporterStopped() {
  return state.stopped;
}

const sameReport = (a, b) => a.kind === b.kind && a.page === b.page && a.message === b.message;

/**
 * Keeps one error to send: { kind, message } (and `page` when it isn't the page open now). Returns true when it was
 * kept, false when it was left out (offline, stopped, nothing to say, or too many already).
 */
export function reportAppError({ kind = 'error', message, page } = {}) {
  try {
    if (state.stopped) return false;
    if (!deps.online()) return false;
    const r = cleanReport({ kind, message, page: page ?? deps.page(), browser: browserWords() });
    if (!r) return false;
    const same = state.queue.find((q) => sameReport(q, r));
    if (same) {
      same.count += 1;
      return true;
    }
    if (state.queue.length >= QUEUE_MAX) return false;
    state.queue.push({ ...r, count: 1 });
    if (!state.timer) state.timer = deps.later(() => { state.timer = null; flushAppErrors(); }, BATCH_DELAY_MS);
    return true;
  } catch {
    return false;
  }
}

// The browser's words are worked out once per page.
let browserCache = null;
function browserWords() {
  if (browserCache == null) browserCache = browserOf(deps.browser());
  return browserCache;
}

/** Sends what is waiting, now. Never throws. */
export async function flushAppErrors() {
  if (state.timer) { deps.cancel(state.timer); state.timer = null; }
  if (state.stopped || state.sending || !state.queue.length || typeof deps.send !== 'function') return;
  if (!deps.online()) return; // kept for the next try once the connection is back
  const now = deps.now();
  state.sentTimes = state.sentTimes.filter((t) => now - t < TAB_WINDOW_MS);
  const room = TAB_MAX - state.sentTimes.length;
  if (room <= 0) { state.queue = []; return; }
  const batch = state.queue.splice(0, Math.min(room, QUEUE_MAX));
  state.sending = true;
  try {
    const answer = await deps.send(batch);
    if (answer?.ok) {
      for (let i = 0; i < batch.length; i += 1) state.sentTimes.push(now);
    } else if (answer?.retry) {
      // A lost connection: they wait for the next try (merged with anything newer, within the cap).
      state.queue = [...batch, ...state.queue].slice(0, QUEUE_MAX);
    } else {
      stopReporting();
    }
  } catch {
    stopReporting();
  } finally {
    state.sending = false;
  }
}

function stopReporting() {
  state.stopped = true;
  state.queue = [];
  if (state.timer) { deps.cancel(state.timer); state.timer = null; }
}

/** Sign out: anything still waiting is dropped (it was made while someone else was signed in). */
export function forgetPendingErrors() {
  state.queue = [];
  if (state.timer) { deps.cancel(state.timer); state.timer = null; }
}

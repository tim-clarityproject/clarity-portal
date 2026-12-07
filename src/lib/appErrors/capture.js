import { supabase } from '../supabase';
import { isNetworkError, isOnline, subscribeOnline } from '../connection';
import { configureReporter, flushAppErrors, reportAppError } from './report.js';
import { errorWords, topFrame } from './scrub.js';
import { REPORT_FUNCTION, isReportable, mayReport, requestTarget, requestWords } from './requests.js';

// Starts recording the browser's errors in app_errors (full sweep item 3; migration 100), once per page:
//   - the window's own error and unhandledrejection events (a fault in the code, a promise nobody caught);
//   - failed requests to /api and the database (requests.js says which answers count);
//   - page crashes and refused saves are reported where they happen (ErrorBoundary.jsx, syncQueue.js).
// Reports go through report.js (scrubbed, batched, limited, never while offline, stopping at the first refusal) to the
// database's app_error_report, which works out the person's role itself (client, coach, owner, partner, guest or
// visitor) and keeps no id of theirs. Nothing here waits on the page or changes what any request answers.

const SESSION_KEY = 'clarity-error-session';
let started = false;

// One id for this tab (sessionStorage, so a reload keeps it), for the database's limit per tab. A random string:
// it names no one and is never shown.
function tabSession() {
  try {
    const kept = window.sessionStorage.getItem(SESSION_KEY);
    if (kept && /^[A-Za-z0-9_-]{16,40}$/.test(kept)) return kept;
    const made = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('');
    window.sessionStorage.setItem(SESSION_KEY, made);
    return made;
  } catch {
    return 'no-storage-' + Math.random().toString(36).slice(2, 14).padEnd(12, '0');
  }
}

// Guests and visitors aren't signed in: the database can't tell a guest's link from the sign-in page, so the browser
// says which it is (taken only from someone not signed in).
const GUEST_PATHS = /^\/(guest|l|quote|sign|poll|workshop|health-check|download)(\/|$)/;

async function send(reports) {
  try {
    const { error } = await supabase.rpc(REPORT_FUNCTION, {
      p_session: tabSession(),
      p_guest: GUEST_PATHS.test(window.location.pathname),
      p_reports: reports,
    });
    if (!error) return { ok: true };
    return { ok: false, retry: isNetworkError(error) };
  } catch (error) {
    return { ok: false, retry: isNetworkError(error) };
  }
}

const ignoredWindowError = (message) => /^Script error\.?$/i.test(message)
  || /ResizeObserver loop/i.test(message);

function watchFetch(supabaseUrl) {
  const original = window.fetch;
  if (typeof original !== 'function' || original.__clarityErrors) return;
  const watched = async function fetchWatched(input, init) { // always as window's own fetch (another `this` is refused by the browser)
    const response = await original.call(window, input, init);
    try {
      if (response && !response.ok && isOnline()) {
        const url = typeof input === 'string' ? input : input?.url || String(input);
        const target = requestTarget(url, { supabaseUrl, origin: window.location.origin });
        const method = init?.method || (typeof input === 'object' && input?.method) || 'GET';
        if (mayReport({ ...target, status: response.status })) {
          // Read from a copy, after the caller has its answer: nothing waits on this.
          readCode(response.clone()).then(({ code, message }) => {
            if (isReportable({ ...target, status: response.status, code })) {
              reportAppError({ kind: 'request', message: requestWords({ method, ...target, status: response.status, code, message }) });
            }
          }).catch(() => {});
        }
      }
    } catch { /* never in the way of the answer */ }
    return response;
  };
  watched.__clarityErrors = true;
  window.fetch = watched;
}

async function readCode(copy) {
  try {
    const text = (await copy.text()).slice(0, 4000);
    const body = JSON.parse(text);
    return { code: typeof body?.code === 'string' ? body.code : '', message: typeof body?.message === 'string' ? body.message : '' };
  } catch {
    return { code: '', message: '' };
  }
}

/** Starts the capture once. Called from App.jsx and the outside Health Check's own page. */
export function startErrorCapture() {
  if (started || typeof window === 'undefined') return;
  started = true;
  configureReporter({ send, online: isOnline });
  window.addEventListener('error', (event) => {
    if (!event) return;
    const err = event.error;
    const message = err ? errorWords(err) : String(event.message || '');
    if (!message || ignoredWindowError(message)) return;
    const frame = topFrame(err?.stack) || topFrame(event.filename ? `${event.filename}:${event.lineno}:${event.colno}` : '');
    reportAppError({ kind: 'error', message: frame ? `${message} (${frame})` : message });
  });
  window.addEventListener('unhandledrejection', (event) => {
    const reason = event?.reason;
    if (!reason) return;
    // Being offline, a request cut off and a caller's own abort aren't errors.
    if (reason?.name === 'AbortError' || isNetworkError(reason)) return;
    const frame = topFrame(reason?.stack);
    const message = errorWords(reason);
    if (!message) return;
    reportAppError({ kind: 'promise', message: frame ? `${message} (${frame})` : message });
  });
  watchFetch(import.meta.env.VITE_SUPABASE_URL || '');
  // What waited while the connection was lost goes when it's back; what waits when the tab is hidden goes then.
  subscribeOnline((on) => { if (on) flushAppErrors(); });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flushAppErrors(); });
}

/** A page crash, from an error boundary: the error, where in the code, and which part of the page it was in. */
export function reportCrash(error, componentStack) {
  const frame = topFrame(error?.stack);
  const part = /(?:at|in) ([A-Z][\w$]*)/.exec(String(componentStack || ''))?.[1] || '';
  const where = [frame, part && `in ${part}`].filter(Boolean).join(', ');
  reportAppError({ kind: 'crash', message: `${errorWords(error) || 'The page stopped'}${where ? ` (${where})` : ''}` });
}

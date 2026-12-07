// Which answers to the app's own requests are errors worth recording (full sweep item 3; migration 100), and how one
// reads in app_errors. Only requests to the portal's own /api and to the database are looked at; everything else
// (fonts, Stripe, Google) is left alone. Checked by tests/performance/app-errors.test.mjs.
//
// Recorded:
//   - any answer of 500 or more, from /api or the database (a server that broke, or a database that didn't answer);
//   - the database refusing a read or a save as a bad request (400) or not allowed (403), unless the refusal is one
//     the app expects and handles: a function, table or column not there yet (before its migration runs).
// Never recorded:
//   - 401 (a sign-in that ran out, or signing out), 404, 406, 409 and the rest: answers the pages expect and handle;
//   - sign-in's own answers below 500 (a wrong password is a 400);
//   - /api's answers below 500 (its handlers say no on purpose: a link that ran out, a form not filled in);
//   - a request that never got an answer (offline, or a lost connection: not an error, the queue tries again);
//   - the error report itself (it never reports on itself, so it can never loop).

export const REPORT_FUNCTION = 'app_error_report';

/** Refusals the app expects before a migration has run: a function, table or column not there yet. */
export const EXPECTED_CODES = Object.freeze(['PGRST202', 'PGRST204', 'PGRST205', '42883', '42P01', '42703', 'PGRST301']);

/** Where a request went: 'api', 'rest', 'auth', 'other-db' or '' (not ours). `path` is its address with no query. */
export function requestTarget(url, { supabaseUrl = '', origin = '' } = {}) {
  let u;
  try { u = new URL(String(url), origin || 'http://localhost'); } catch { return { kind: '', path: '' }; }
  const path = u.pathname;
  const base = String(supabaseUrl || '').replace(/\/+$/, '');
  if (base && `${u.origin}`.toLowerCase() === (() => { try { return new URL(base).origin.toLowerCase(); } catch { return ''; } })()) {
    if (path.startsWith('/rest/v1/')) return { kind: 'rest', path: path.slice('/rest/v1/'.length) };
    if (path.startsWith('/auth/v1/')) return { kind: 'auth', path: `auth ${path.slice('/auth/v1/'.length)}` };
    return { kind: 'other-db', path: path.replace(/^\/(functions|storage)\/v1\//, '$1 ') };
  }
  if ((!origin || u.origin === new URL(origin).origin) && path.startsWith('/api/')) return { kind: 'api', path };
  return { kind: '', path: '' };
}

/** Whether an answer is an error worth recording. `code` is the database's own code from the answer, when read. */
export function isReportable({ kind, path, status, code = '' }) {
  if (!kind) return false;
  if (kind === 'rest' && /(^|\/)rpc\/app_error_report$/.test(path)) return false;
  const s = Number(status) || 0;
  if (s >= 500) return true;
  if (kind !== 'rest') return false;
  if (s !== 400 && s !== 403) return false;
  return !EXPECTED_CODES.includes(String(code || ''));
}

/** Whether the answer's words are worth reading for its code (only then is the body cloned and read). */
export const mayReport = ({ kind, path, status }) => {
  if (!kind) return false;
  if (kind === 'rest' && /(^|\/)rpc\/app_error_report$/.test(path)) return false;
  const s = Number(status) || 0;
  return s >= 500 || (kind === 'rest' && (s === 400 || s === 403));
};

/** The report's words: "POST rest todos answered 400 (23514): new row … violates check constraint …". */
export function requestWords({ method = 'GET', kind, path, status, code = '', message = '' }) {
  const where = kind === 'rest' ? `rest ${path.replace(/^rpc\//, 'rpc ')}` : path;
  const head = `${String(method || 'GET').toUpperCase()} ${where} answered ${status}${code ? ` (${code})` : ''}`;
  return message ? `${head}: ${message}` : head;
}

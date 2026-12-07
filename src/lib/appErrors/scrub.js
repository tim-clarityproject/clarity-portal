// What an error report may hold (full sweep item 3, Tim, 7 Dec 2026: "i am concerned there are dozens of errors sitting
// in the website that we dont know about yet"). Every report the browser or a server route sends to app_errors (100)
// passes through here first, so it holds no personal content: the page's address with no ids, tokens, query or hash;
// the message with no email address, id, token, key, number, link query or quoted words a person may have typed; the
// browser as its family, version and system only, never the full user agent. Lengths are capped. The database scrubs
// again (100's _app_error_scrub), so a report sent round the browser is held to the same rules.
//
// Used by src/lib/appErrors/report.js (the browser) and api/_appErrors.js (the server routes); checked by
// tests/performance/app-errors.test.mjs.

export const KINDS = Object.freeze(['crash', 'error', 'promise', 'save', 'request', 'server']);
export const MESSAGE_MAX = 300;
export const PAGE_MAX = 120;
export const BROWSER_MAX = 40;

const UUID = /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi;
const EMAIL = /[^\s@"'<>()[\]{},;:]+@[^\s@"'<>()[\]{},;:]+\.[a-z]{2,}/gi;
const JWT = /\beyJ[\w-]+\.[\w-]+\.[\w-]+/g;
const KEY = /\b(sb_(publishable|secret)_|sk_(live|test)_|pk_(live|test)_|rk_(live|test)_|whsec_)[\w-]+/gi;
const BEARER = /\b(Bearer|Basic)\s+[\w.~+/=-]+/gi;
// A run of letters and digits long enough to be a token, a hash or a code (a word has no digits in its middle).
const TOKENISH = /\b(?=[\w-]*\d)(?=[\w-]*[a-z])[\w-]{20,}\b/gi;
const PHONE = /\+?\d[\d\s().-]{7,}\d/g;
const LONG_NUMBER = /\b\d{6,}\b/g;
// A link's query or fragment (?code=…, #access_token=…), wherever it appears in the words.
const QUERY = /([/\w.-])[?#][^\s"')]+/g;
// key (value)=(…) in Postgres's own details, and = 'value' pairs.
const KEY_VALUE = /=\s*\(([^)]*)\)/g;
// Quoted words: kept only when they read as a code name (a column, a constraint, a property), never as typed words.
const QUOTED = /(["'`“‘])([^"'`”’]{0,200})(["'`”’])/g;
const CODE_NAME = /^[A-Za-z_$][\w$.-]{0,62}$/;

const oneLine = (s) => String(s ?? '').replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s{2,}/g, ' ').trim();
const cap = (s, n) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

/** The message, with nothing that could be a person's content, at most MESSAGE_MAX characters. */
export function scrubMessage(message) {
  let s = oneLine(message);
  if (!s) return '';
  // Long inputs are cut before the patterns run, so a huge message can't slow the page.
  s = s.slice(0, 2000);
  s = s.replace(JWT, '[token]').replace(KEY, '[key]').replace(BEARER, '$1 [token]');
  s = s.replace(EMAIL, '[email]');
  s = s.replace(QUERY, '$1');
  s = s.replace(UUID, '[id]');
  s = s.replace(KEY_VALUE, '=(…)');
  s = s.replace(QUOTED, (all, open, inner, close) => (CODE_NAME.test(inner) || inner === '' ? all : `${open}…${close}`));
  s = s.replace(TOKENISH, '[token]');
  // A phone number has at least 9 digits; "answered 403 (42501)" and a date are left alone.
  s = s.replace(PHONE, (m) => (/\d{4}-\d{2}-\d{2}/.test(m) || m.replace(/\D/g, '').length < 9 ? m : '[number]'));
  s = s.replace(LONG_NUMBER, '[number]');
  return cap(oneLine(s), MESSAGE_MAX);
}

// A path's part kept as written: a plain word or two joined by hyphens, a date, or a short number (a step).
const PLAIN_PART = /^(?:[a-z][a-z-]{0,39}|\d{4}-\d{2}(?:-\d{2})?|\d{1,3})$/i;

/**
 * The page's address with nothing that names a thing or a person: no origin, query or hash, and every part that
 * isn't a plain word (an id, a token, a name) as ":id". "/l/3f9…" is "/l/:id"; "/coach/clients/<uuid>" is
 * "/coach/clients/:id".
 */
export function scrubPage(pathname) {
  let p = oneLine(pathname);
  if (!p) return '/';
  try {
    if (/^[a-z][a-z0-9+.-]*:\/\//i.test(p)) p = new URL(p).pathname;
  } catch { p = '/'; }
  p = p.split(/[?#]/)[0];
  const parts = p.split('/').filter(Boolean).map((part) => {
    let d = part;
    try { d = decodeURIComponent(part); } catch { /* kept as it came */ }
    return PLAIN_PART.test(d) ? d.toLowerCase() : ':id';
  });
  return cap(`/${parts.join('/')}`, PAGE_MAX);
}

/** The browser as "Chrome 131, macOS": its family, major version and system, never the full user agent. */
export function browserOf(ua) {
  const s = String(ua ?? '');
  if (!s) return 'Unknown';
  const system = /iPhone|iPad|iPod/.test(s) ? 'iOS'
    : /Android/.test(s) ? 'Android'
      : /Mac OS X|Macintosh/.test(s) ? 'macOS'
        : /Windows/.test(s) ? 'Windows'
          : /CrOS/.test(s) ? 'ChromeOS'
            : /Linux/.test(s) ? 'Linux' : 'Other';
  const pick = (re) => { const m = re.exec(s); return m ? m[1] : ''; };
  let family = 'Other';
  let version = '';
  if ((version = pick(/Edg(?:e|A|iOS)?\/(\d+)/))) family = 'Edge';
  else if ((version = pick(/(?:OPR|Opera)\/(\d+)/))) family = 'Opera';
  else if ((version = pick(/SamsungBrowser\/(\d+)/))) family = 'Samsung Internet';
  else if ((version = pick(/(?:Firefox|FxiOS)\/(\d+)/))) family = 'Firefox';
  else if ((version = pick(/(?:Chrome|CriOS)\/(\d+)/))) family = /HeadlessChrome/.test(s) ? 'Headless Chrome' : 'Chrome';
  else if (/Safari\//.test(s) && (version = pick(/Version\/(\d+)/))) family = 'Safari';
  else if (/node|undici/i.test(s)) family = 'Server';
  return cap(oneLine(`${family}${version ? ` ${version}` : ''}, ${system}`), BROWSER_MAX);
}

/** One report, ready to send: { kind, page, message, browser }, or null when there is nothing worth sending. */
export function cleanReport({ kind, page, message, browser } = {}) {
  const k = KINDS.includes(kind) ? kind : 'error';
  const m = scrubMessage(message);
  if (!m) return null;
  return { kind: k, page: scrubPage(page), message: m, browser: cap(oneLine(browser || 'Unknown'), BROWSER_MAX) };
}

/** The words for an error of any shape: "TypeError: x is undefined", a refusal's code and words. */
export function errorWords(error) {
  if (error == null) return '';
  if (typeof error === 'string') return error;
  const name = typeof error.name === 'string' && error.name !== 'Error' ? `${error.name}: ` : '';
  const code = typeof error.code === 'string' && error.code ? ` (${error.code})` : '';
  const msg = typeof error.message === 'string' ? error.message : (() => { try { return JSON.stringify(error).slice(0, 300); } catch { return String(error); } })();
  return `${name}${msg}${code}`;
}

/** The first line of a stack that names a file of the app's own, as "Home-abc123.js:1:2345" (no address). */
export function topFrame(stack) {
  const lines = String(stack ?? '').split('\n');
  for (const line of lines) {
    const m = /([\w.-]+\.(?:m?js|jsx|ts|tsx)(?:\?[^:\s)]*)?):(\d+):(\d+)/.exec(line);
    // The build's hash is left off ("Home-B3k9xYz2.js" is "Home.js"), so one fault reads the same after a release.
    if (m) return `${m[1].split('?')[0].replace(/-[\w-]{8}(?=\.m?js$)/, '')}:${m[2]}:${m[3]}`;
  }
  return '';
}

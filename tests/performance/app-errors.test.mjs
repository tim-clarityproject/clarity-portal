// Errors recorded for the owner (full sweep item 3, Tim, 7 Dec 2026; migration 100). What a report may hold (no
// personal content), the browser's queue (dedupe, limits, never offline, never a loop, dropped at Sign out), which
// answers count as failed requests, the server routes' recording, and the owner's Needs you row.
// The database's side is supabase/100_app_errors_test.sql; the whole job in a browser is tests/app-errors/browser.mjs.
// Run with npm run test:performance.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { browserOf, cleanReport, scrubMessage, scrubPage, topFrame, MESSAGE_MAX } from '../../src/lib/appErrors/scrub.js';
import {
  configureReporter, flushAppErrors, forgetPendingErrors, pendingReports, reportAppError, reporterStopped, resetReporter,
  QUEUE_MAX, TAB_MAX, BATCH_DELAY_MS,
} from '../../src/lib/appErrors/report.js';
import { isReportable, mayReport, requestTarget, requestWords } from '../../src/lib/appErrors/requests.js';
import { errorsItem, errorMeta, timesWords } from '../../src/lib/appErrors/needsYou.js';
import { recordServerError, watchRoute } from '../../api/_appErrors.js';
import { route } from '../../api/_router.js';

const REPO = new URL('../../', import.meta.url).pathname;

// ---------------------------------------------------------------- scrubbing
test('a message keeps no email address, id, token, key, link query, long number or typed words', () => {
  const raw = 'Failed for sam.client@example.com: 5eed0600-0000-4000-8000-000000000001 at https://portal.example/l/x?code=abc123SECRET#access_token=zzz '
    + 'jwt eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.c2lnbmF0dXJl key sb_secret_AbC123xyz sk_live_51Hxyz Bearer abc.def.ghi '
    + 'phone +44 7700 900123 card 4242424242424242 invalid input syntax for type uuid: "I feel stuck at work" column "title"';
  const out = scrubMessage(raw);
  for (const bad of ['sam.client', 'example.com', '5eed0600', 'abc123SECRET', 'access_token', 'eyJhbGci', 'sb_secret_AbC', 'sk_live_51', 'abc.def.ghi', '7700 900123', '4242424242', 'I feel stuck']) {
    assert.equal(out.includes(bad), false, `${bad} in ${out}`);
  }
  assert.match(out, /\[email\]/);
  assert.match(out, /\[id\]/);
  assert.match(out, /\[token\]/);
  assert.match(out, /\[key\]/);
  assert.match(out, /column "title"/, 'a code name in quotes is kept');
  assert.match(out, /type uuid: "…"/, 'typed words in quotes are not');
});

test('a message is one line, capped, and empty stays empty', () => {
  assert.equal(scrubMessage('a\nb\tc'), 'a b c');
  assert.equal(scrubMessage('x '.repeat(5000)).length <= MESSAGE_MAX, true);
  assert.equal(scrubMessage('POST rest rpc foo answered 403 (42501): no'), 'POST rest rpc foo answered 403 (42501): no', 'a status and a code are kept');
  assert.equal(scrubMessage('on 2026-12-07 at 10:00'), 'on 2026-12-07 at 10:00');
  assert.equal(scrubMessage(''), '');
  assert.equal(scrubMessage(null), '');
  assert.equal(cleanReport({ kind: 'error', message: '   ' }), null);
});

test('a page reads with no ids, tokens, query or hash', () => {
  assert.equal(scrubPage('/coach/clients/5eed0600-0000-4000-8000-000000000001?tab=notes#x'), '/coach/clients/:id');
  assert.equal(scrubPage('/l/Zx81kPq0wLm3nB7vC2dE5fG/sign'), '/l/:id/sign');
  assert.equal(scrubPage('/daily-plan/2026-12-07'), '/daily-plan/2026-12-07');
  assert.equal(scrubPage('/coach/clients/Sam%20Smith'), '/coach/clients/:id', 'a name in the address is never kept');
  assert.equal(scrubPage('https://portal.example/welcome?x=1'), '/welcome');
  assert.equal(scrubPage(''), '/');
});

test('the browser is its family, version and system, never the user agent', () => {
  assert.equal(browserOf('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'), 'Chrome 131, macOS');
  assert.equal(browserOf('Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1'), 'Safari 18, iOS');
  assert.equal(browserOf('Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:133.0) Gecko/20100101 Firefox/133.0'), 'Firefox 133, Windows');
  assert.equal(browserOf('Mozilla/5.0 (Windows NT 10.0) AppleWebKit/537.36 Chrome/131.0 Safari/537.36 Edg/131.0'), 'Edge 131, Windows');
  assert.equal(browserOf(''), 'Unknown');
});

test('where in the code, without the build hash or the address', () => {
  assert.equal(topFrame('TypeError: x\n    at Home (https://portal.example/assets/Home-B3k9xYz2.js:1:2345)'), 'Home.js:1:2345');
  assert.equal(topFrame('no frames here'), '');
});

// ---------------------------------------------------------------- the browser's queue
function fakeClock() {
  let t = 1_000_000;
  const timers = [];
  return {
    now: () => t,
    later: (fn, ms) => { const id = { fn, at: t + ms }; timers.push(id); return id; },
    cancel: (id) => { const i = timers.indexOf(id); if (i >= 0) timers.splice(i, 1); },
    tick(ms) { t += ms; for (const x of [...timers]) if (x.at <= t) { timers.splice(timers.indexOf(x), 1); x.fn(); } },
    pending: () => timers.length,
  };
}
function setUp({ online = true, answer = { ok: true } } = {}) {
  resetReporter();
  const sent = [];
  const clock = fakeClock();
  const state = { online, answer };
  configureReporter({
    send: async (batch) => { sent.push(batch.map((r) => ({ ...r }))); return typeof state.answer === 'function' ? state.answer() : state.answer; },
    online: () => state.online,
    page: () => '/welcome',
    browser: () => 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Chrome/131.0.0.0 Safari/537.36',
    now: clock.now, later: clock.later, cancel: clock.cancel,
  });
  return { sent, clock, state };
}

test('the same error made again before it goes is one report with a count', async () => {
  const { sent, clock } = setUp();
  for (let i = 0; i < 5; i += 1) reportAppError({ kind: 'crash', message: 'TypeError: x is undefined' });
  reportAppError({ kind: 'crash', message: 'TypeError: y is undefined' });
  assert.deepEqual(pendingReports().map((r) => r.count), [5, 1]);
  assert.equal(sent.length, 0, 'nothing goes at once');
  clock.tick(BATCH_DELAY_MS);
  await new Promise((r) => setImmediate(r));
  assert.equal(sent.length, 1, 'they go together, in one request');
  assert.deepEqual(sent[0].map((r) => [r.kind, r.page, r.count, r.browser]), [['crash', '/welcome', 5, 'Chrome 131, macOS'], ['crash', '/welcome', 1, 'Chrome 131, macOS']]);
});

test('nothing is kept while the device is offline (being offline isn’t an error)', async () => {
  const { sent } = setUp({ online: false });
  assert.equal(reportAppError({ kind: 'request', message: 'GET rest todos answered 503' }), false);
  assert.equal(pendingReports().length, 0);
  await flushAppErrors();
  assert.equal(sent.length, 0);
});

test('a lost connection while sending keeps them for the next try; a refusal stops this page for good', async () => {
  const { sent, state } = setUp({ answer: { ok: false, retry: true } });
  reportAppError({ kind: 'error', message: 'one' });
  await flushAppErrors();
  assert.equal(pendingReports().length, 1, 'kept');
  state.answer = { ok: false, retry: false };
  await flushAppErrors();
  assert.equal(reporterStopped(), true);
  assert.equal(reportAppError({ kind: 'error', message: 'two' }), false, 'nothing more is kept');
  await flushAppErrors();
  assert.equal(sent.length, 2, 'never tried again: no loop');
});

test('a send that throws stops reporting too, and reporting never throws', async () => {
  const { sent } = setUp({ answer: () => { throw new Error('boom'); } });
  reportAppError({ kind: 'error', message: 'one' });
  await flushAppErrors();
  assert.equal(reporterStopped(), true);
  assert.equal(sent.length, 1);
  assert.doesNotThrow(() => reportAppError({ kind: 'error', message: { toString() { throw new Error('bad'); } } }));
});

test('a tab sends at most TAB_MAX in 10 minutes, and at most QUEUE_MAX different ones wait', async () => {
  const { sent, clock } = setUp();
  for (let i = 0; i < QUEUE_MAX + 5; i += 1) reportAppError({ kind: 'error', message: `fault ${i}` });
  assert.equal(pendingReports().length, QUEUE_MAX);
  let total = 0;
  for (let round = 0; round < 6; round += 1) {
    for (let i = 0; i < QUEUE_MAX; i += 1) reportAppError({ kind: 'error', message: `round ${round} fault ${i}` });
    await flushAppErrors();
  }
  total = sent.reduce((n, b) => n + b.length, 0);
  assert.equal(total, TAB_MAX);
  clock.tick(10 * 60 * 1000 + 1);
  reportAppError({ kind: 'error', message: 'after ten minutes' });
  await flushAppErrors();
  assert.equal(sent.reduce((n, b) => n + b.length, 0), TAB_MAX + 1, 'a new 10 minutes goes again');
});

test('Sign out drops what is waiting, so it never goes as someone else', async () => {
  const { sent } = setUp();
  reportAppError({ kind: 'save', message: 'A save was refused, upsert todos (23514)' });
  forgetPendingErrors();
  assert.equal(pendingReports().length, 0);
  await flushAppErrors();
  assert.equal(sent.length, 0);
});

test('clearAppStorage (Sign out) drops the waiting reports', async () => {
  setUp();
  const store = () => { const m = new Map(); return { get length() { return m.size; }, key: (i) => [...m.keys()][i] ?? null, getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };
  globalThis.window = globalThis.window || {};
  globalThis.window.localStorage = store();
  globalThis.window.sessionStorage = store();
  globalThis.window.sessionStorage.setItem('clarity-error-session', 'abcdefabcdefabcdefabcdefabcdefab');
  const { clearAppStorage } = await import('../../src/lib/clearAppStorage.js');
  reportAppError({ kind: 'error', message: 'made before Sign out' });
  clearAppStorage();
  assert.equal(pendingReports().length, 0);
});

test('the queue’s refused saves and the crash screen report, and the capture starts in both entries', () => {
  const queue = readFileSync(`${REPO}src/lib/syncQueue.js`, 'utf8');
  assert.equal((queue.match(/reportRefusedSave\(item, error\);/g) || []).length, 2, 'both places a save is refused for good');
  assert.match(readFileSync(`${REPO}src/components/ErrorBoundary.jsx`, 'utf8'), /reportCrash\(error/);
  assert.match(readFileSync(`${REPO}src/health-check/PageError.jsx`, 'utf8'), /reportCrash\(error/);
  assert.match(readFileSync(`${REPO}src/main.jsx`, 'utf8'), /startErrorCapture\(\)/);
  assert.match(readFileSync(`${REPO}src/health-check/main.jsx`, 'utf8'), /startErrorCapture\(\)/);
  assert.match(readFileSync(`${REPO}src/lib/syncQueue.js`, 'utf8'), /if \(!quiet\) reportRefusedSave/, 'a refusal a page explains itself isn’t an error');
});

// ---------------------------------------------------------------- which requests count
const DB = 'https://abc.supabase.co';
test('failed requests: 500s, and the database refusing as a bad request, are errors', () => {
  const t = requestTarget(`${DB}/rest/v1/todos?select=*`, { supabaseUrl: DB, origin: 'https://portal.example' });
  assert.deepEqual(t, { kind: 'rest', path: 'todos' });
  assert.equal(isReportable({ ...t, status: 500 }), true);
  assert.equal(isReportable({ ...t, status: 400, code: '23514' }), true);
  assert.equal(isReportable({ ...t, status: 403, code: '42501' }), true);
  const api = requestTarget('/api/coach-send', { supabaseUrl: DB, origin: 'https://portal.example' });
  assert.deepEqual(api, { kind: 'api', path: '/api/coach-send' });
  assert.equal(isReportable({ ...api, status: 502 }), true);
  assert.equal(requestWords({ method: 'post', ...t, status: 400, code: '23514', message: 'violates check constraint "todos_title_check"' }),
    'POST rest todos answered 400 (23514): violates check constraint "todos_title_check"');
});

test('expected answers are never errors: signing out, a wrong password, before a migration, a link that ran out, other sites', () => {
  const rest = requestTarget(`${DB}/rest/v1/rpc/foo`, { supabaseUrl: DB, origin: 'https://portal.example' });
  assert.equal(isReportable({ ...rest, status: 401 }), false, '401: a sign-in that ran out');
  assert.equal(isReportable({ ...rest, status: 404, code: 'PGRST202' }), false, 'a function not there yet');
  assert.equal(isReportable({ ...rest, status: 400, code: '42703' }), false, 'a column not there yet');
  assert.equal(isReportable({ ...rest, status: 406 }), false);
  assert.equal(isReportable({ ...rest, status: 409, code: '23505' }), false);
  const auth = requestTarget(`${DB}/auth/v1/token?grant_type=password`, { supabaseUrl: DB, origin: 'https://portal.example' });
  assert.equal(isReportable({ ...auth, status: 400 }), false, 'a wrong password');
  assert.equal(isReportable({ ...auth, status: 500 }), true);
  const api = requestTarget('/api/one-click', { supabaseUrl: DB, origin: 'https://portal.example' });
  assert.equal(isReportable({ ...api, status: 410 }), false, '/api says no on purpose');
  assert.equal(requestTarget('https://api.stripe.com/v1/x', { supabaseUrl: DB, origin: 'https://portal.example' }).kind, '');
  const self = requestTarget(`${DB}/rest/v1/rpc/app_error_report`, { supabaseUrl: DB, origin: 'https://portal.example' });
  assert.equal(mayReport({ ...self, status: 500 }), false, 'the report never reports on itself');
  assert.equal(isReportable({ ...self, status: 500 }), false);
});

// ---------------------------------------------------------------- the server routes
test('a server route that throws, or answers 500, is recorded with its address; the reply is unchanged', async () => {
  const got = [];
  const send = async (reports) => { got.push(...reports); return { ok: true }; };
  const res = () => { const r = { statusCode: 200, status(c) { this.statusCode = c; return this; }, setHeader() { return this; }, json(b) { this.body = b; return this; } }; return r; };
  const throws = watchRoute('coach-send', async () => { throw new Error('Cannot read properties of undefined (reading \'email\') for sam@example.com'); }, { send });
  await assert.rejects(throws({ query: {} }, res(), {}), /Cannot read/);
  const fails = watchRoute('plan', async (req, r) => { r.status(500).json({ ok: false }); }, { send });
  const r2 = res();
  await fails({ query: {} }, r2, {});
  assert.equal(r2.statusCode, 500);
  const fine = watchRoute('plan', async (req, r) => { r.status(400).json({ ok: false }); }, { send });
  await fine({ query: {} }, res(), {});
  assert.deepEqual(got.map((x) => [x.kind, x.page, x.browser]), [['server', '/api/coach-send', 'Server'], ['server', '/api/plan', 'Server']]);
  assert.equal(got[0].message.includes('sam@example.com'), false);
  assert.equal(got[1].message, 'The route answered 500');
});

test('recording never throws and gives up quickly; off under the test runner without a stand-in send', async () => {
  assert.equal(await recordServerError({}, { route: 'x', message: 'y' }), false);
  assert.equal(await recordServerError({}, { route: 'x', message: 'y' }, { send: async () => { throw new Error('down'); } }), false);
});

test('the routers still answer as before (404 for an unknown address)', async () => {
  const handler = route({ ok: async (req, res) => res.status(200).json({ ok: true }) });
  const res = { statusCode: 0, status(c) { this.statusCode = c; return this; }, setHeader() { return this; }, json(b) { this.body = b; return this; } };
  await handler({ query: { __route: 'nope' } }, res);
  assert.equal(res.statusCode, 404);
  const res2 = { ...res, statusCode: 0 };
  await handler({ query: { __route: 'ok' } }, res2);
  assert.equal(res2.statusCode, 200);
});

// ---------------------------------------------------------------- the owner's Needs you row
test('the Errors row: counts for the last 7 days and the busiest page, hidden when there are none', () => {
  assert.equal(errorsItem(null, '2026-12-07'), null);
  assert.equal(errorsItem({ total: 0, pages: [], newest: [] }, '2026-12-07'), null);
  const item = errorsItem({ days: 7, total: 12, newest_at: '2026-12-07T09:30:00+00:00', pages: [{ page: '/coach/clients/:id', count: 9 }, { page: '/welcome', count: 3 }], newest: [] }, '2026-12-07');
  assert.equal(item.title, 'Errors');
  assert.equal(item.line, '12 errors in the last 7 days, most on /coach/clients/:id');
  assert.equal(item.key, 'errors:2026-12-07T09:30:00+00:00', 'Done hides it until a newer error comes');
  assert.equal(errorsItem({ days: 7, total: 1, newest_at: '2026-12-07T09:30:00Z', pages: [{ page: '/welcome', count: 1 }] }, '2026-12-07').line, '1 error in the last 7 days, all on /welcome');
  assert.equal(errorMeta({ kind: 'crash', role: 'client', browser: 'Chrome 131, macOS' }), 'Page crash for a client, Chrome 131, macOS');
  assert.equal(errorMeta({ kind: 'server', role: 'server', browser: 'Server' }), 'Server route');
  assert.equal(timesWords(1), '');
  assert.equal(timesWords(4), '4 times');
});

test('the Errors row is calm: no coral in its words or styles', () => {
  const panels = readFileSync(`${REPO}src/pages/coach/needsYou/panels.jsx`, 'utf8');
  const body = panels.slice(panels.indexOf('function ErrorsBody'), panels.indexOf('const BODIES'));
  assert.ok(body.length > 100);
  assert.doesNotMatch(body, /coral|error-text|--error/);
});

// Cycle 38, helper "links": K60 (a bare /health-check opens the outside Health Check's email and code screen), B523
// (migration 201: the one-click link pages fall back to the coach's sign-in email) and B515 (a visitor's and a link's
// emails say "You get this because you booked a Discovery call.", always with the article).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  withArticle, bookingConfirmedEmail, callTomorrowEmail, callInOneHourEmail, sessionNoticeEmail, sessionsCancelledEmail,
} from '../../src/lib/email/emails.js';

const src = (f) => readFileSync(new URL(`../../${f}`, import.meta.url), 'utf8');

// ---------------------------------------------------------------- B515
const AT = new Date('2026-12-15T10:00:00Z');
const NOW = new Date('2026-12-11T10:00:00Z');
const footerOf = (doc) => doc.footer.lines[0];
// Every call kind a booking page, a poll or a link can carry: the two named calls, a coaching session, a coach's own
// call name, one that starts with a vowel, and none at all.
const KINDS = [
  ['Discovery call', 'a Discovery call'],
  ['Connection Call', 'a Connection call'], // an older saved name reads in sentence case (callNames.js)
  ['Chemistry Call', 'a Discovery call'],
  ['coaching session', 'a coaching session'],
  ['Coaching session', 'a coaching session'],
  ['Strategy call', 'a Strategy call'],
  ['Introductory call', 'an Introductory call'],
  ['Onboarding call', 'an Onboarding call'],
  ['One-to-one call', 'a One-to-one call'],
  ['', 'a call'],
  [null, 'a call'],
];

for (const [callName, said] of KINDS) {
  const line = `You get this because you booked ${said}.`;
  test(`B515: "${callName ?? '(none)'}" reads "${line}" in every visitor email`, () => {
    const docs = [
      bookingConfirmedEmail({ callName, coach: 'Alex', at: AT, zone: 'Europe/London', mineLink: 'https://example.com/l/x' }),
      bookingConfirmedEmail({ callName, coach: 'Alex', at: AT, zone: 'Europe/London', mineLink: 'https://example.com/l/x', moved: true }),
      callTomorrowEmail({ callName, coach: 'Alex', at: AT, zone: 'Europe/London', now: NOW }),
      callInOneHourEmail({ callName, coach: 'Alex', at: AT, zone: 'Europe/London' }),
      ...['booked', 'moved', 'cancelled'].map((kind) => sessionNoticeEmail({ kind, brand: 'project', what: callName || '', coach: 'Alex', at: AT, was: AT, zone: 'Europe/London' })),
      sessionsCancelledEmail({ brand: 'project', what: callName || '', coach: 'Alex', ats: [AT], zone: 'Europe/London' }),
    ];
    for (const d of docs) assert.equal(footerOf(d), line);
  });
}

test('B515: never "booked Discovery call", "booked coaching session" or "a a"', () => {
  for (const [callName] of KINDS) {
    const f = footerOf(bookingConfirmedEmail({ callName, coach: 'Alex', at: AT, zone: 'Europe/London', mineLink: 'x' }));
    assert.doesNotMatch(f, /booked (?!a |an )/);
    assert.doesNotMatch(f, /\ba an?\b|\ban a\b/);
  }
  assert.equal(withArticle('Exploration call'), 'an Exploration call');
  assert.equal(withArticle('Usual check-in'), 'a Usual check-in');
});

test('B515: a client\'s own portal notice keeps its own footer (never "you booked")', () => {
  const d = sessionNoticeEmail({ kind: 'booked', brand: 'portal', coach: 'Alex', at: AT, zone: 'Europe/London' });
  assert.doesNotMatch(footerOf(d), /you booked/);
});

// ---------------------------------------------------------------- K60
test('K60: vercel.json sends a bare /health-check and /health-check/ to health-check.html, before the portal', () => {
  const v = JSON.parse(src('vercel.json'));
  const rules = v.rewrites;
  const toPortal = rules.findIndex((r) => r.destination === '/index.html' || r.source === '/((?!api/|assets/).*)');
  // Vercel's sources are path-to-regexp: try each rule in order against the path, as Vercel does.
  const asRegex = (source) => new RegExp(`^${source.replace(/\(\.\*\)/g, '(.*)').replace(/:(\w+)\*/g, '(.*)').replace(/:(\w+)/g, '([^/]+)')}$`);
  const first = (path) => rules.findIndex((r) => asRegex(r.source).test(path));
  for (const path of ['/health-check', '/health-check/', '/health-check/abc123']) {
    const i = first(path);
    assert.ok(i >= 0, `${path} matches a rewrite`);
    assert.equal(rules[i].destination, '/health-check.html', `${path} goes to the Health Check's own page`);
    assert.ok(toPortal < 0 || i < toPortal, `${path} is routed before the portal's catch-all`);
  }
});

test('K60: the local build server and the service worker treat the bare path as Vercel does', () => {
  const serve = src('tests/phase4/serve-build.mjs');
  assert.match(serve, /isHealthCheckPath|path === '\/health-check'/);
  const worker = src('src/serviceWorker/worker.js');
  assert.match(worker, /\^\\\/health-check\(\\\/\|\\\.html\$\|\$\)/); // network only, bare path included
});

test('K60: the Health Check page routes a bare address to the email and code screen, and finds the link by email and code', () => {
  const main = src('src/health-check/main.jsx');
  assert.match(main, /path="\/health-check"/);
  const api = src('src/lib/alignmentApi.js');
  assert.match(api, /alignment_find/);
  const mig = src('supabase/migrations/201_link_coach_email_and_health_check_find.sql');
  assert.match(mig, /create or replace function public\.alignment_find\(/);
  assert.match(mig, /locked_until = now\(\) \+ interval '15 minutes'/); // the same lockout as every other call
});

// ---------------------------------------------------------------- B523
test('B523: 201 makes _link_row fall back to the coach\'s sign-in email, as my_coach_email (165)', () => {
  const mig = src('supabase/migrations/201_link_coach_email_and_health_check_find.sql');
  assert.match(mig, /create or replace function public\._link_row\(p_token text\)/);
  assert.match(mig, /coalesce\(nullif\(btrim\(c\.email\), ''\), nullif\(btrim\(u\.email::text\), ''\)\)/);
  assert.match(mig, /left join auth\.users u on u\.id = c\.user_id/);
  assert.match(mig, /select public\.record_migration\(201, '201_link_coach_email_and_health_check_find'\);\s*$/);
  assert.match(src('supabase/MIGRATION_LOG.md'), /\| 201 \| `201_link_coach_email_and_health_check_find` \|.*\| ☐ \| ☐ \|/);
  assert.match(src('docs/rules/go-live.md'), /201/);
});

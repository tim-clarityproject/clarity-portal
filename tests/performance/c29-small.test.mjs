// Cycle 29, small: FP1 and FP2 (a Health Check partner sends a link again and downloads the PDF; 179), B244's leftover
// (Works until on the coach's own Tools sent rows), and the approved words B327 to B330 (NEXT.md 9 Dec 18:22).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { clientLine, COACH_TODAY, PARTNER, partnerToLine } from '../../src/content/pageLines/coach.js';
import { WEEKLY_REVIEW, doneFigures } from '../../src/lib/coach/weeklyReview.js';
import { AGAIN_REFUSED, sendPartnerLink } from '../../api/_routes/partner-health-check.js';

const read = (p) => fs.readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');

test('B327: a client\'s line keeps their organisation with their role', () => {
  assert.equal(clientLine({ first: 'Zara', role: 'Managing partner', organisation: 'Orchard Lane Ventures' }), 'Zara is Managing partner at Orchard Lane Ventures.');
  assert.equal(clientLine({ first: 'Zara', role: 'Managing partner', organisation: 'Orchard Lane Ventures', city: 'Bristol' }), 'Zara is Managing partner at Orchard Lane Ventures, based in Bristol.');
  assert.equal(clientLine({ first: 'Zara', organisation: 'Orchard Lane Ventures' }), 'Zara is at Orchard Lane Ventures.');
  assert.equal(clientLine({ first: 'Nadia', role: 'Chief people officer', city: 'Manchester' }), 'Nadia is Chief people officer, based in Manchester.');
  // The page passes the organisation, or a won lead's own when the client has none on record (FC13).
  assert.match(read('src/pages/coach/ClientPage.jsx'), /organisation: org\?\.name \|\| rowsOf\(state, 'coach_leads'\)\.find\(\(l\) => l\.won_profile_id === profile\.id\)\?\.organisation/);
});

test('B328, B329 and B330: the approved words', () => {
  const settings = read('src/pages/coach/Settings.jsx');
  assert.match(settings, /Your notifications list keeps everything, whatever you choose here\./);
  assert.doesNotMatch(settings, /The bell in the header/);
  assert.equal(WEEKLY_REVIEW.nothingDone, 'Nothing done or sent this week.');
  assert.deepEqual(doneFigures(0, 0), { list: [], empty: 'Nothing done or sent this week.' });
  assert.equal(COACH_TODAY.weekHoursNone, 'Nothing booked this week yet.');
  assert.match(read('src/pages/coach/todayParts.jsx'), /value=\{cap\.calls > 0 \? .* : COACH_TODAY\.weekHoursNone\}/);
});

test('FP2: the partner\'s list says who each Health Check went to, and a finished one downloads its PDF', () => {
  assert.equal(partnerToLine('zoe.tane@example.com'), 'To zoe.tane@example.com.');
  assert.equal(partnerToLine(''), '');
  const app = read('src/pages/coach/PartnerApp.jsx');
  assert.match(app, /sub=\{\[partnerToLine\(l\.email\), partnerStatusLine\(l\)\]/);
  assert.match(app, /<PdfPanel open=\{pdf\}/);
  assert.match(app, /healthCheckPdf\(\{ draft, completedAt: d\.completed_at \|\| null, organisation: d\.client_label \|\| null, theirs: true \}\)/);
  assert.equal(PARTNER.download, 'Download the PDF');
});

test('FP1: a link nobody has started is sent again, the same link with a new code; the server emails it only where it may', async () => {
  const calls = [];
  const client = { rpc: async (name, args) => { calls.push([name, args]); return name === 'hc_link_send_again' ? { data: { ok: true, token: 'tok123', access_code: 'K7MPQ2', link_path: '/health-check/tok123', email: 'zoe@example.com', label: 'Ōtautahi Rowing', coach_name: 'Rowan' }, error: null } : { data: null, error: null }; } };
  const jwt = `x.${Buffer.from(JSON.stringify({ aal: 'aal2' })).toString('base64url')}.y`;
  const out = await sendPartnerLink({ env: {}, origin: 'https://portal.example', token: jwt, body: { again: 'tok123' }, client });
  assert.equal(out.status, 200);
  assert.deepEqual(out.body, { ok: true, link: 'https://portal.example/health-check/tok123', code: 'K7MPQ2', emailed: false, email: 'zoe@example.com', label: 'Ōtautahi Rowing' });
  assert.deepEqual(calls[0], ['hc_link_send_again', { p_token: 'tok123' }]);
  assert.ok(!calls.some(([n]) => n === 'partner_hc_create'), 'no second link is made');
  const started = await sendPartnerLink({ env: {}, origin: 'https://portal.example', token: jwt, body: { again: 'tok123' }, client: { rpc: async () => ({ data: { ok: false, error: 'started' }, error: null }) } });
  assert.equal(started.status, 409);
  assert.equal(started.body.message, AGAIN_REFUSED.started);
});

test('FP1: the server\'s refusals are the page\'s own words', () => {
  const words = read('src/lib/coach/guestLinkWords.js');
  for (const w of Object.values(AGAIN_REFUSED)) assert.ok(words.includes(w), w);
});

test('FP1 and B244: the partner\'s Send it again, and the coach\'s Tools sent rows say Works until with Send a new link', () => {
  const app = read('src/pages/coach/PartnerApp.jsx');
  assert.match(app, /PARTNER\.sendAgain/);
  assert.match(app, /sendHealthCheckAgain\(token\)/);
  assert.match(app, /PARTNER\.sendNew/, 'B244\'s Send a new link stays, to change the address');
  const tools = read('src/pages/coach/SendTool.jsx');
  assert.match(tools, /<HealthCheckSentRow key=/);
  assert.match(tools, /\[`For \$\{h\.label\}\.`, healthCheckState\(h\), until\]/);
  assert.match(tools, /sendHealthCheckAgain\(h\.token, \{ asCoach: true \}\)/);
  const m = read('supabase/migrations/179_health_check_link_send_again.sql');
  assert.match(m, /create or replace function public\.hc_link_send_again\(p_token text\)/);
  assert.match(m, /where token = coalesce\(p_token, ''\) and coach_user_id = v_me/);
  assert.match(m, /select public\.record_migration\(179, '179_health_check_link_send_again'\);\s*$/);
  assert.match(read('supabase/MIGRATION_LOG.md'), /\| 179 \|/);
  assert.match(read('docs/rules/go-live.md'), /179_health_check_link_send_again/);
});

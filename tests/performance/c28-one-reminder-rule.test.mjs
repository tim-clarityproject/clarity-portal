// Cycle 28, helper "agree" (NEXT.md 9 Dec 17:22, items 1 and 2).
// B302: one reminder rule for every reminder a coach can send now (src/lib/reminders/again.js): invoices (B282) and
//       agreements alike. A press resends the current stage, never using up a later one before its day; within 24 hours
//       of the last it asks "You sent Leila a reminder yesterday at 21:10. Send another?"; the server checks too; a
//       double press or two tabs send one email. (Before: an agreement's second press sent the 7-day reminder 12 s later.)
// B303: a withdrawn agreement offers no Copy link, and its link page says who withdrew it (172's link_withdrawn).
// Browser: tests/agree/c28-agree.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fakeDb } from './_fakeDb.mjs';
import { agreementsApi, askedFor } from '../../api/_routes/coach-agreements.js';
import { chaseChoice } from '../../src/lib/billing/money.js';
import { pressChoice, sentWithinADay, RECENT_WORDS, stageOwedOf } from '../../src/lib/reminders/again.js';
import { resendQuestion } from '../../src/lib/coach/financeData.js';
import { signPressChoice } from '../../src/lib/coach/money.js';
import { LINK } from '../../src/lib/oneClick/words.js';
import { setShownZone } from '../../src/lib/time/index.js';

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');

test('B302: one rule, the same choice for an invoice and an agreement', () => {
  // Nothing sent yet: the first stage goes at any time.
  assert.deepEqual(chaseChoice([], 0), { draft: 3 });
  assert.deepEqual(signPressChoice([], 'v', 0), { draft: 3, kind: 'sign_3' });
  // One sent, the next stage's day not reached: the same one goes again (never the harsher one).
  const inv = [{ id: 'r3', stage: 3, sent_at: '2026-12-09T10:00:00Z', sending_at: null }];
  const ag = [{ id: 's3', version_id: 'v', kind: 'sign_3', sent_at: '2026-12-09T10:00:00Z', sending_at: null }];
  assert.deepEqual(chaseChoice(inv, 4), { resendId: 'r3' });
  assert.deepEqual(signPressChoice(ag, 'v', 4), { resendId: 's3', kind: 'sign_3' });
  // The next stage's own day: it goes.
  assert.deepEqual(chaseChoice(inv, 7), { draft: 7 });
  assert.deepEqual(signPressChoice(ag, 'v', 7), { draft: 7, kind: 'sign_7' });
  // A drafted one waiting goes first; one being sent answers none (Send again, after a check).
  assert.deepEqual(signPressChoice([{ id: 'd7', version_id: 'v', kind: 'sign_7', sent_at: null, sending_at: null }, ...ag], 'v', 8), { reminderId: 'd7', kind: 'sign_7' });
  assert.deepEqual(pressChoice({ current: [{ id: 'x', stage: 3, sent_at: null, sending_at: 'y' }], first: 3 }), { none: true });
  // Another version's and the first payment's rows never count.
  assert.deepEqual(signPressChoice([{ ...ag[0], version_id: 'old' }, { id: 'fp', version_id: 'v', kind: 'first_payment', sent_at: 'z' }], 'v', 1), { draft: 3, kind: 'sign_3' });
  assert.equal(stageOwedOf([3, 7], 8, [3]), 7);
  assert.equal(stageOwedOf([3, 7], 8, [7]), null);
});

test('B302: the 24-hour question is one sentence, shared by invoices and agreements', () => {
  setShownZone('Europe/London');
  assert.match(read('src/pages/coach/agreements/agreementPanels.jsx'), /import \{ resendQuestion \} from '..\/..\/..\/lib\/coach\/financeData'/, 'agreements read the same words as Finances');
  assert.equal(resendQuestion('Leila', '2026-12-08T21:10:00Z', '2026-12-09'), 'You sent Leila a reminder yesterday at 21:10. Send another?');
  assert.equal(resendQuestion('Chloe', '2026-12-09T15:28:00Z', '2026-12-09'), 'You sent Chloe a reminder at 15:28. Send another?');
  const now = Date.parse('2026-12-09T15:00:00Z');
  assert.equal(sentWithinADay([{ sent_at: '2026-12-08T21:10:00Z' }], now), '2026-12-08T21:10:00Z');
  assert.equal(sentWithinADay([{ sent_at: '2026-12-08T14:59:00Z' }], now), null);
});

// An agreement out to sign for Leila Haddad (an invented client of c01 Rowan's practice), sent Mon 7 Dec.
const COACH = { id: 'c0000000-0000-4000-8000-0000000000c1', user_id: 'u1', display_first_name: 'Rowan', email: 'rowan@example.com' };
const AG = { id: 'a0000000-0000-4000-8000-0000000000a1', coach_id: COACH.id, profile_id: 'b0000000-0000-4000-8000-0000000000b1', kind: 'coaching', status: 'sent', current_version: 1 };
const V = { id: 'd0000000-0000-4000-8000-0000000000d1', coach_id: COACH.id, agreement_id: AG.id, version: 1, status: 'sent', client_signed_at: null, sent_at: '2026-12-07T10:00:00Z', terms: { kind: 'sessions' } };
const ENV = { VERCEL_ENV: 'production', RESEND_API_KEY: 'standin', COACH_EMAIL_FROM: 'The Clarity Portal <noreply@example.invalid>' };

function practice(at) {
  const db = fakeDb({ agreements: [{ ...AG }], agreement_versions: [{ ...V }], agreement_reminders: [], coaches: [COACH], coach_settings: [{ coach_id: COACH.id, time_zone: 'Europe/London' }],
    client_profiles: [{ id: AG.profile_id, coach_id: COACH.id, name: 'Leila Haddad', email: 'leila.haddad@example.com', time_zone: 'Europe/London' }] });
  const clock = { value: new Date(at) };
  const sent = [];
  const send = async (_env, m) => { sent.push(m.to); return 'sent'; };
  const api = agreementsApi({ db, server: db, coach: COACH, env: ENV, now: () => clock.value, send });
  const press = (body = {}) => api.sendReminder(askedFor({ kind: 'send_sign_reminder', versionId: V.id, reminder: 'sign_3', press: true, ...body }));
  return { db, clock, sent, press, api };
}

test('B302: pressed twice, an agreement sends one reminder and keeps the 7-day one for its day', async () => {
  const p = practice('2026-12-09T21:10:00Z'); // 2 days after sending
  const first = await p.press();
  assert.ok(first.sentAt);
  assert.deepEqual(p.db.tables.agreement_reminders.map((r) => r.kind), ['sign_3']);
  // 12 seconds later, a second press: the question, nothing sent (before: the 7-day reminder went).
  p.clock.value = new Date('2026-12-09T21:10:12Z');
  await assert.rejects(p.press(), (e) => e.calm && e.status === 409 && e.message === RECENT_WORDS && e.recent === '2026-12-09T21:10:00.000Z');
  assert.equal(p.sent.length, 1);
  // Send another: the same 3-day reminder again, its sent time now; still no 7-day row.
  const again = await p.press({ confirmed: true });
  assert.equal(again.resent, 'sign_3');
  assert.equal(p.sent.length, 2);
  assert.deepEqual(p.db.tables.agreement_reminders.map((r) => [r.kind, r.sent_at, r.sending_at]), [['sign_3', '2026-12-09T21:10:12.000Z', null]]);
  // The next day the question still asks ("yesterday at 21:10" on the page); on the 7th day the 7-day one goes.
  p.clock.value = new Date('2026-12-14T09:00:00Z');
  await p.press();
  assert.deepEqual(p.db.tables.agreement_reminders.map((r) => r.kind).sort(), ['sign_3', 'sign_7']);
  assert.equal(p.sent.length, 3);
});

test('B302: a double press or a second tab while one is sending sends one email', async () => {
  const p = practice('2026-12-09T21:10:00Z');
  let release;
  const slow = new Promise((r) => { release = r; });
  const api = agreementsApi({ db: p.db, server: p.db, coach: COACH, env: ENV, now: () => p.clock.value, send: async (_e, m) => { await slow; p.sent.push(m.to); return 'sent'; } });
  const ask = () => api.sendReminder(askedFor({ kind: 'send_sign_reminder', versionId: V.id, reminder: 'sign_3', press: true }));
  const one = ask();
  await new Promise((r) => setTimeout(r, 5));
  const two = await ask();
  assert.equal(two.already, true);
  release();
  await one;
  assert.equal(p.sent.length, 1);
});

test('B302: askedFor keeps press and Send another; the route passes the question back', () => {
  const b = askedFor({ kind: 'send_sign_reminder', versionId: V.id, reminder: 'sign_3', press: true, confirmed: true });
  assert.equal(b.press, true);
  assert.equal(b.confirmed, true);
  assert.equal(askedFor({ kind: 'send_sign_reminder', versionId: V.id, reminder: 'sign_3', confirmed: true }).confirmed, undefined, 'Send another only with a press');
  assert.match(read('api/_routes/coach-agreements.js'), /e\.recent \? \{ recent: e\.recent \}/);
  assert.match(read('api/_routes/coach-billing.js'), /message: RECENT_WORDS/);
  // The agreement's Send a reminder now asks the server by the rule (press), with Send another and Not now.
  const panels = read('src/pages/coach/agreements/agreementPanels.jsx');
  assert.match(panels, /press: true/);
  assert.match(panels, /finish: 'Send another'/);
  assert.match(panels, />Not now</);
});

test('B303: a withdrawn agreement has no Copy link, and its link says who withdrew it', () => {
  assert.equal(LINK.withdrawnLine('Alex'), 'Alex withdrew this agreement, so it can’t be signed. Ask Alex if you have any questions.');
  assert.match(read('src/pages/coach/agreements/AgreementPage.jsx'), /a\.kind === 'coaching' && a\.status !== 'cancelled' && v &&/);
  assert.match(read('src/pages/coach/LinksToSend.jsx'), /a\.status !== 'cancelled'/);
  const page = read('src/pages/oneClick/OneClickPage.jsx');
  assert.match(page, /withdrawnByLink\(token\)/);
  assert.match(page, /LINK\.withdrawnLine\(link\.coach_first\)/);
  const sql = read('supabase/migrations/172_withdrawn_agreement_link.sql');
  assert.match(sql, /a\.status = 'cancelled'/);
  assert.match(sql, /v\.client_signed_at is null/);
  assert.match(sql, /select public\.record_migration\(172, '172_withdrawn_agreement_link'\);/);
});

// Cycle 35, helper "agree" (NEXT.md 10 Dec 12:22; BUILD-LIST B473, B474, B482 m and r). Invented names only.
//   B473  A workshop funded by an organisation keeps its day and place for the person coached (196's _funded_oneoff in
//         _agreement_client_view and quote_open; forClient the same), never its money.
//   B474  A workshop is asked "Where is the workshop?"; every other kind keeps "Where are the sessions?".
//   B482 m  End today's check names the client twice, never "them"; Sign and send with no price says "Add the price of a
//           session first." beside the price box.
//   B482 r  A package picked after a per-session start: the package's own price, "Package of 6 sessions, £900, all up
//           front" on the fee row, "Invoicing changes from after each session" under it, up front said once.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const root = new URL('../../', import.meta.url);
const read = (p) => readFileSync(new URL(p, root), 'utf8');
const { forClient, FUNDED_KEYS, FUNDED_PARTS } = await import('../../src/lib/agreements/terms.js');
const { mainPoints } = await import('../../src/lib/agreements/clauses.js');
const { placeQuestion } = await import('../../src/lib/coach/engagementForm.js');
const { endTodayCheck } = await import('../../src/lib/coach/closeEnd.js');
const { SESSION_PRICE_FIRST, SESSION_PRICE_MISSING, checkLines, feeLine, invoicingChangeLine, questionKeys, answer } = await import('../../src/lib/agreements/questions.js');
const { carriedForPackage, carryInto, withCarriedShape } = await import('../../src/lib/agreements/fromEngagement.js');

// Marisol Vance's team day, in person on Fri 22 Jan 2027, funded by Lakeshore Rowing Club: US$2,600, a 50% deposit.
const WORKSHOP = {
  kind: 'oneoff', work: 'Team day for the rowing squad', currency: 'USD', fundedBy: 'Lakeshore Rowing Club', clientName: 'Marisol Vance', coachName: 'Rowan Pryce',
  oneoff: { on: '2027-01-22', place: 'inperson', settle: 'after', totalMinor: 260000, depositMinor: 130000, restOn: '2027-01-22', instalments: null },
};

test('B473: a funded workshop keeps its day and place, never its money (forClient, as 196 cuts it)', () => {
  const cut = forClient(WORKSHOP);
  assert.deepEqual(cut.oneoff, { on: '2027-01-22', place: 'inperson' });
  assert.equal(cut.work, 'Team day for the rowing squad');
  assert.ok(!('currency' in cut) && !('totalMinor' in cut));
  assert.ok(!/2600|1300|260000|130000/.test(JSON.stringify(cut)), JSON.stringify(cut));
  assert.deepEqual(FUNDED_PARTS.oneoff, ['on', 'place', 'where']); // B491 (198): its typed place too
  assert.ok(!FUNDED_KEYS.includes('oneoff'), 'oneoff is never kept whole');
  // Self-funded: every key, as before.
  const own = { ...WORKSHOP, fundedBy: null };
  assert.equal(forClient(own), own);
});

test('B473: the person coached reads When and Where, and Funded by, with no figure', () => {
  const rows = mainPoints({ ...forClient(WORKSHOP), fundedBy: 'Lakeshore Rowing Club' }, { seesMoney: false });
  const by = Object.fromEntries(rows.map((r) => [r.label, r.value]));
  assert.equal(by.When, 'Fri 22 Jan 2027');
  assert.equal(by.Where, 'In person');
  assert.equal(by['Funded by'], 'Lakeshore Rowing Club');
  assert.ok(!rows.some((r) => /US\$|deposit/.test(String(r.value))), JSON.stringify(rows));
});

test('B473: 196 adds _funded_oneoff to 086’s client view and 065’s quote_open, word for word otherwise, and records itself', () => {
  const sql = read('supabase/migrations/196_funded_workshop_day.sql');
  const keep = sql.slice(sql.indexOf('create or replace function public._funded_oneoff'));
  assert.match(keep, /jsonb_build_object\('on', p_terms -> 'oneoff' -> 'on', 'place', p_terms -> 'oneoff' -> 'place'\)/);
  assert.equal((sql.match(/\|\| public\._funded_oneoff\((v|q)\.terms\) end,/g) || []).length, 2);
  // Otherwise word for word: take the one added line (and its comment) away and 086's and 065's functions come back.
  const strip = (s) => s.replace(/\n\s*-- 196 \(B473\)[^\n]*\n\s*\|\| public\._funded_oneoff\([vq]\.terms\) end,/, ' end,');
  const fn = (text, start, end) => { const a = text.indexOf(start); return text.slice(a, text.indexOf(end, a) + end.length); };
  const view = 'create or replace function public._agreement_client_view(p_version uuid)';
  const viewEnd = 'revoke all on function public._agreement_client_view(uuid) from public, anon, authenticated, service_role;';
  assert.equal(strip(fn(sql, view, viewEnd)), fn(read('supabase/migrations/086_signing_choices.sql'), view, viewEnd));
  const quote = 'create or replace function public.quote_open(p_token text)';
  const quoteEnd = 'grant execute on function public.quote_open(text) to anon, authenticated, service_role;';
  assert.equal(strip(fn(sql, quote, quoteEnd)), fn(read('supabase/migrations/065_agreements_engine.sql'), quote, quoteEnd));
  assert.match(sql, /select public\.record_migration\(196, '196_funded_workshop_day'\);\s*$/);
  assert.match(read('supabase/196_funded_workshop_day_test.sql'), /196 CHECKS PASSED/);
  assert.match(read('supabase/MIGRATION_LOG.md'), /\| 196 \| `196_funded_workshop_day` \|/);
  assert.match(read('docs/rules/go-live.md'), /196_funded_workshop_day\.sql/);
});

test('B474: a workshop asks "Where is the workshop?", every other kind "Where are the sessions?"', () => {
  assert.equal(placeQuestion('workshop'), 'Where is the workshop?');
  for (const k of ['sessions', 'fixed_period', 'ongoing', 'pay_as_you_go', 'retainer']) assert.equal(placeQuestion(k), 'Where are the sessions?');
  const parts = read('src/pages/coach/engagementParts.jsx');
  assert.match(parts, /<InlineChoice label=\{placeQuestion\(draft\.kind\)\}/);
  assert.doesNotMatch(parts, /label="Where are the sessions\?"/);
});

test('B482 m: End today’s check uses the name, never a pronoun', () => {
  const facts = { booked: [{ id: 'x' }], endsAgreementOn: () => true };
  assert.deepEqual(endTodayCheck({ first: 'Dana', picked: 'today', facts }), { title: 'End Dana’s coaching today?', line: 'This ends Dana’s coaching today and lets Dana know.' });
  assert.equal(endTodayCheck({ first: 'Rhys', picked: 'today', facts }).line, 'This ends Rhys’ coaching today and lets Rhys know.');
  assert.doesNotMatch(endTodayCheck({ first: 'Dana', picked: 'today', facts }).line, /\bthem\b/);
});

test('B482 m: Sign and send with no price stays live and opens the price box with "Add the price of a session first."', () => {
  assert.equal(SESSION_PRICE_FIRST, 'Add the price of a session first.');
  assert.equal(SESSION_PRICE_MISSING, 'Add the price of a session.');
  const b = read('src/pages/coach/agreements/Builder.jsx');
  assert.match(b, /setPriceAsked\(true\)/);
  assert.match(b, /\{l\.missing && priceAsked && <MistakeLine>\{SESSION_PRICE_FIRST\}<\/MistakeLine>\}/);
  assert.match(b, /onNext=\{last \? \(busy \? \(\) => \{\} : sendIt\) : next\}/, 'never disabled for a missing price');
});

// Dana Whitlock in London books when she likes (£150 a session, invoiced after each); the coach picks a 6-session package at £900.
const ENGAGEMENT = { id: 'e1', kind: 'pay_as_you_go', default_minutes: 60, price_minor: 15000, currency: 'GBP', invoicing: 'per_session', starts_on: '2027-01-04', status: 'active' };
const PROFILE = { id: 'p1', name: 'Dana Whitlock', time_zone: 'Europe/London' };
const START = { kind: 'retainer', currency: 'GBP', coaching: 'Leadership Sounding Board', startsOn: '2027-01-04', retainer: { feeMinor: 150000, invoice: 'monthly', sessions: 'Up to 2 a month, 60 minutes each' } };
const SIX = { kind: 'sessions', currency: 'GBP', coaching: 'Six sessions', startsOn: '2027-01-04', blocks: [{ n: 6, minutes: 60 }], rhythm: 'Every 2 weeks', months: 3, settle: 'full', totalMinor: 90000, offerUpfront: false };
const picked = () => withCarriedShape({ ...SIX, carried: carriedForPackage(carryInto(START, { engagement: ENGAGEMENT, profile: PROFILE, today: '2026-12-10' }).carried) });

test('B482 r: the package’s price wins over the session price carried from a per-session start', () => {
  const t = picked();
  assert.equal(t.totalMinor, 90000, 'never 6 × £150 = £900 by chance: here the package says £900 and the session £150');
  const dear = withCarriedShape({ ...SIX, totalMinor: 120000, carried: carriedForPackage(carryInto(START, { engagement: ENGAGEMENT, profile: PROFILE, today: '2026-12-10' }).carried) });
  assert.equal(dear.totalMinor, 120000, 'a £1,200 package stays £1,200, never 6 × £150');
  assert.equal(dear.carried.price, undefined);
  assert.equal(dear.carried.settleWas, 'delivered');
});

test('B482 r: the fee row names the package and its way; the change line says what it changes from; up front once', () => {
  const t = picked();
  const lines = checkLines(t, { first: 'Dana', keys: questionKeys(t) });
  const fee = lines.find((l) => l.key === 'fee').text;
  assert.equal(fee, 'Package of 6 sessions, £900, all up front');
  assert.equal(lines.find((l) => l.key === 'invoicing').text, 'Invoicing changes from after each session');
  assert.equal(lines.map((l) => l.text).join(' ').match(/up front/g).length, 1);
  // Monthly instalments: the row says the month's share and the way, the change line the same.
  const monthly = answer(t, 'settle', 'equal');
  assert.match(feeLine(monthly, 'Dana'), /^Package of 6 sessions, £900, £300\/month, invoiced monthly/);
  assert.equal(invoicingChangeLine(monthly), 'Invoicing changes from after each session');
  // Back to after each session: no change line.
  assert.equal(invoicingChangeLine(answer(t, 'settle', 'delivered')), null);
  // An organisation funding it: invoiced up front, once.
  assert.equal(feeLine({ ...t, fundedBy: 'Harbour Rowing' }, 'Dana'), 'Package of 6 sessions, £900, invoiced up front');
});

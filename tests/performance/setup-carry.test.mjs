// The set-up carried through (cycle 3, C-setup; Claude's ruling of 7 Dec, 20:35, on F16.3, F17.2 and F17.3): New
// agreement is made from the client's engagement and record, so the client's place, the currency and who pays are
// never asked again, the fee is asked in the client's (or the payer's) currency from the start, and the agreement is
// linked to the engagement (104). The organisation that funds can be another than the client's employer. Tim's own
// situations, invented names: a client in Dubai paying in UAE dirhams, funded by a club that isn't their employer.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as q from '../../src/lib/agreements/questions.js';
import { answeredByRecords, carriedCurrency, carryInto, engagementFor, feeInTheirs } from '../../src/lib/agreements/fromEngagement.js';
import { blankTerms } from '../../src/lib/agreements/terms.js';
import { afterRhythm } from '../../src/lib/agreements/endDate.js';
import * as fe from '../../src/lib/agreements/fromEngagement.js';

const profile = { id: 'p1', name: 'Rashid Alvane', time_zone: 'Asia/Dubai', time_zone_place: 'Dubai, United Arab Emirates', organisation_id: 'emp' };
const club = { id: 'club', name: 'Marrowbridge Rowing Club', billing_email: 'accounts@marrowbridge.example.com' };
const eng = { id: 'e1', profile_id: 'p1', kind: 'sessions', status: 'active', currency: 'AED', organisation_id: 'club', default_minutes: 90, every_weeks: 2, price_minor: 90000, created_at: '2026-12-07T10:00:00Z' };
const start = () => ({ ...q.asQuestionnaire({ ...blankTerms('sessions'), startsOn: '2027-01-04', clientFirst: 'Rashid' }) });

test('the newest running engagement is the one an agreement is made from (pro bono too since 152; never ended)', () => {
  const list = [eng, { ...eng, id: 'old', created_at: '2026-01-01' }, { ...eng, id: 'pb', kind: 'pro_bono', created_at: '2027-01-01' }, { ...eng, id: 'end', status: 'ended', created_at: '2027-02-01' }];
  assert.equal(engagementFor(list, 'p1').id, 'pb');
  assert.equal(engagementFor(list.filter((e) => e.id !== 'pb'), 'p1').id, 'e1');
  assert.equal(engagementFor(list, 'other'), null);
});

test('the currency: the engagement first, then the payer\'s billing profile, else pounds', () => {
  assert.deepEqual(carriedCurrency({ engagement: eng }), { currency: 'AED', known: true });
  assert.deepEqual(carriedCurrency({ engagement: { ...eng, currency: null }, billingRow: { currency: 'EUR' } }), { currency: 'EUR', known: true });
  assert.deepEqual(carriedCurrency({}), { currency: 'GBP', known: false });
  assert.deepEqual(carriedCurrency({ engagement: { ...eng, currency: 'XYZ' } }), { currency: 'GBP', known: false });
});

test('the client in Dubai, funded by a club that isn\'t their employer: zone, payer and currency carried', () => {
  const t = carryInto(start(), { engagement: eng, profile, funder: club, rate: 4.66 });
  assert.equal(t.clientZone, 'Asia/Dubai');
  assert.equal(t.basedIn, 'Dubai, United Arab Emirates');
  assert.equal(t.funder, 'org');
  assert.equal(t.organisationId, 'club');
  assert.equal(t.orgName, 'Marrowbridge Rowing Club');
  assert.equal(t.invoicesEmail, 'accounts@marrowbridge.example.com');
  assert.equal(t.currency, 'AED');
  assert.equal(t.localMode, 'own');
  assert.equal(t.carried.engagementId, 'e1');
  assert.equal(t.blocks.at(-1).minutes, 90);
  assert.equal(afterRhythm(t.rhythm), 'Every 2 weeks');
  assert.ok(feeInTheirs(t));
});

test('what the records say is never asked again: no place, currency, client\'s figure, payer or organisation question', () => {
  const t = carryInto(start(), { engagement: eng, profile, funder: club, rate: 4.66 });
  const keys = q.questionKeys(t);
  for (const k of ['tz', 'cur', 'local', 'payer', 'org', 'fee']) assert.ok(!keys.includes(k), `${k} is still asked: ${keys.join(', ')}`);
  assert.ok(keys.includes('sponsor') && keys.includes('check'));
  assert.deepEqual(answeredByRecords(t), { tz: true, cur: true, local: true, payer: true, org: true, fee: true, settle: false });
  // With no engagement, only the place is carried, from the client's record.
  const bare = carryInto(start(), { profile });
  const k2 = q.questionKeys(bare);
  assert.ok(!k2.includes('tz') && k2.includes('cur') && k2.includes('payer'));
  // With nothing at all, every question is asked as before.
  const none = q.questionKeys(start());
  for (const k of ['tz', 'cur', 'payer']) assert.ok(none.includes(k));
});

test('with no price on the engagement, the fee is asked in UAE dirhams from the start, and what is typed is what they see', () => {
  const t = carryInto(start(), { engagement: { ...eng, price_minor: null, invoicing: null }, profile, funder: club, rate: 4.66 });
  assert.ok(q.questionKeys(t).includes('fee'));
  const words = q.questionWords('fee', t, { first: 'Rashid' });
  assert.equal(words.question, 'What’s your fee each month, in UAE dirhams?');
  assert.ok(!/pounds/.test(`${words.question} ${words.hint}`));
  const after = q.answer(t, 'fee', 350000, { rate: 4.66 });
  assert.equal(q.mainPrice(after), 350000);
  assert.equal(after.currency, 'AED');
  assert.equal(after.localMode, 'own');
  assert.ok(after.gbpMinor > 70000 && after.gbpMinor < 80000, `£ side ${after.gbpMinor}`);
  assert.equal(q.stepProblem('fee', after, { rate: 4.66 }), null);
  assert.equal(q.stepProblem('fee', q.answer(t, 'fee', 0, { rate: 4.66 }), { rate: 4.66 }), 'Type your fee each month to carry on.');
  const rows = q.feeRows(after);
  assert.ok(/AED/.test(rows.total) && /AED/.test(rows.note), JSON.stringify(rows));
});

test('a client paying for themselves in pounds: the payer and currency carried, the fee in pounds as before', () => {
  const t = carryInto(start(), { engagement: { ...eng, organisation_id: null, currency: 'GBP', price_minor: null, invoicing: null }, profile: { ...profile, time_zone: 'Europe/London', time_zone_place: 'London, UK' } });
  assert.equal(t.funder, 'self');
  const keys = q.questionKeys(t);
  assert.ok(!keys.includes('payer') && !keys.includes('cur') && !keys.includes('local') && keys.includes('fee'));
  assert.ok(!feeInTheirs(t));
  assert.match(q.questionWords('fee', t, { first: 'Rashid' }).question, /in pounds\?$/);
});

test('104 links the agreement to its engagement and keeps an address copied on the client\'s emails', () => {
  const sql = readFileSync(new URL('../../supabase/migrations/104_setup_carry.sql', import.meta.url), 'utf8');
  assert.match(sql, /agreements add column if not exists engagement_id uuid references public\.engagements \(id\) on delete set null/);
  assert.match(sql, /client_profiles add column if not exists cc_email text/);
  assert.match(sql, /select public\.record_migration\(104, '104_setup_carry'\);\s*$/);
  const log = readFileSync(new URL('../../supabase/MIGRATION_LOG.md', import.meta.url), 'utf8');
  assert.match(log, /\| 104 \| `104_setup_carry` \|/);
  const start2 = readFileSync(new URL('../../src/pages/coach/agreements/AgreementStart.jsx', import.meta.url), 'utf8');
  assert.match(start2, /engagement_id: engagement\.id/);
});

test('the server copies the assistant on session notices and invoices, never on an organisation\'s invoice', async () => {
  const { sendAs } = await import('../../api/_routes/coach-agreements.js');
  const bodies = [];
  const fetcher = async (_u, o) => { bodies.push(JSON.parse(o.body)); return { ok: true, status: 200 }; };
  const env = { VERCEL_ENV: 'production', RESEND_API_KEY: 'k', COACH_EMAIL_FROM: 'The Clarity Portal <noreply@example.invalid>' };
  const doc = { brand: 'portal', subject: 'Hello', blocks: [{ type: 'text', text: 'Hi' }], footer: { lines: ['Why'] } };
  assert.equal(await sendAs(env, { to: 'rashid@example.com', cc: 'assistant.rashid@example.com', doc, fromName: 'Alex Morgan' }, { fetcher }), 'sent');
  assert.deepEqual(bodies[0].cc, ['assistant.rashid@example.com']);
  await sendAs(env, { to: 'rashid@example.com', cc: 'RASHID@example.com', doc, fromName: 'Alex Morgan' }, { fetcher });
  assert.equal(bodies[1].cc, undefined);
  await sendAs(env, { to: 'rashid@example.com', doc, fromName: 'Alex Morgan' }, { fetcher });
  assert.equal(bodies[2].cc, undefined);
  const notices = readFileSync(new URL('../../api/_sessionNotices.js', import.meta.url), 'utf8');
  assert.match(notices, /cc: client\.cc_email/);
  const billing = readFileSync(new URL('../../api/_routes/coach-billing.js', import.meta.url), 'utf8');
  assert.match(billing, /const cc = !toOrg && p\?\.cc_email/);
});

test('a draft in the client\'s currency keeps today\'s rate, and stays in pounds until the rate is read (061\'s check)', async () => {
  const { draftMoney } = await import('../../src/lib/agreements/fromEngagement.js');
  const now = new Date('2026-12-07T12:00:00Z');
  const aud = { ...start(), currency: 'AUD' };
  const withRate = draftMoney(aud, 1.93, now);
  assert.deepEqual(withRate.columns, { currency: 'AUD', fx_rate: 1.93, fx_at: '2026-12-07T12:00:00.000Z' });
  assert.equal(withRate.terms.fxRate, 1.93);
  // Never a currency without its rate: the database refuses that row (agreement_versions_check).
  const noRate = draftMoney(aud, null, now);
  assert.deepEqual(noRate.columns, { currency: 'GBP', fx_rate: null, fx_at: null });
  assert.equal(noRate.terms.currency, 'AUD');
  assert.deepEqual(draftMoney({ ...aud, currency: 'GBP' }, 1, now).columns, { currency: 'GBP', fx_rate: null, fx_at: null });
});

// ---------------------------------------------------------------- cycle 4 (NEXT.md 8 Dec 00:35, answer 1; B29, B30, B31)
// Invented names: Wren Halloway in Dubuque, Iowa, funded by Dubuque Rowing Club; Harriet Penrose in London, paying herself.

const dubuque = { id: 'w1', name: 'Wren Halloway', time_zone: 'America/Chicago', time_zone_place: 'Dubuque, Iowa, US' };
const rowing = { id: 'drc', name: 'Dubuque Rowing Club', time_zone: 'America/Chicago', time_zone_place: 'Dubuque, Iowa, US' };
const london = { id: 'h1', name: 'Harriet Penrose', time_zone: 'Europe/London', time_zone_place: 'London, England, UK' };
const sprint = () => q.asQuestionnaire({ ...blankTerms('sessions'), startsOn: '2027-01-04', clientFirst: 'Wren', rhythm: 'Weekly for 6 weeks, then every 2 weeks' });
const retainer = () => q.asQuestionnaire({ ...blankTerms('retainer'), startsOn: '2027-01-04', clientFirst: 'Harriet' });

test('B30: the currency starts at the payer\'s own, read from where they are (a club in Iowa, US dollars)', () => {
  assert.equal(fe.payerCurrency({ funder: rowing, profile: london }), 'USD');
  assert.equal(fe.payerCurrency({ funder: { name: 'A club with no place yet' }, profile: dubuque }), 'USD', 'an organisation that says nothing takes the client\'s');
  assert.equal(fe.payerCurrency({ funder: rowing, billingRow: { currency: 'EUR' }, profile: dubuque }), 'EUR', 'its billing profile wins');
  assert.equal(fe.payerCurrency({ profile: london }), 'GBP');
  assert.equal(fe.payerCurrency({ profile: { time_zone_place: 'Dubai, United Arab Emirates' } }), 'AED');
  assert.equal(fe.payerCurrency({ profile: { time_zone: 'Europe/Berlin' } }), 'EUR');
  assert.equal(fe.payerCurrency({ profile: { time_zone: 'Australia/Perth' } }), 'AUD');
  assert.equal(fe.payerCurrency({ profile: { country: 'CA' } }), 'CAD');
  assert.equal(fe.payerCurrency({ profile: { time_zone: 'Asia/Kolkata' } }), null, 'outside the 15: nothing to guess from');
  assert.equal(fe.placeCountry('Leeds, England, UK'), 'GB');
  assert.equal(fe.placeCountry('Dubuque, Iowa, US'), 'US');
});

test('B30: with no price on the engagement, the agreement is in the payer\'s currency and asks the fee once, in it', () => {
  const e = { id: 'e9', profile_id: 'w1', kind: 'sessions', sessions_total: 10, status: 'active', organisation_id: 'drc', default_minutes: 60, every_weeks: 2, price_minor: null, currency: null, invoicing: null };
  const t = fe.carryInto(sprint(), { engagement: e, profile: dubuque, funder: rowing, rate: 1.27 });
  assert.equal(t.currency, 'USD');
  const keys = q.questionKeys(t);
  assert.ok(keys.includes('fee') && !keys.includes('cur') && !keys.includes('local'), keys.join(', '));
  assert.equal(q.questionWords('fee', t, { first: 'Wren' }).question, 'What’s your fee each month, in US dollars?');
  assert.deepEqual(fe.openingQuestion(t, keys), { q: 'fee', fromCheck: true, ask: ['fee'] });
});

test('the price is never asked again: a set number of sessions is the engagement\'s price for each of them', () => {
  const e = { id: 'e1', profile_id: 'w1', kind: 'sessions', sessions_total: 10, status: 'active', organisation_id: 'drc', currency: 'USD', price_minor: 32000, default_minutes: 60, every_weeks: 2, invoicing: 'organisation', starts_on: '2027-01-04' };
  const t = fe.carryInto(sprint(), { engagement: e, profile: dubuque, funder: rowing, rate: 1.27, today: '2026-12-08' });
  assert.equal(q.questionKeys(t).includes('fee'), false);
  assert.equal(t.blocks.reduce((n, b) => n + b.n, 0), 10, 'the engagement\'s own count');
  assert.equal(t.rhythm, 'Every 2 weeks', 'how often the engagement says, no momentum phase it didn\'t ask for');
  assert.equal(t.months, 5, 'the months 10 sessions every 2 weeks span (4 Jan to 14 May), so its month\'s share times its months is its price');
  assert.equal(t.monthlyMinor, 64000);
  assert.equal(t.termTotal.minor, 320000, 'US$320 × 10, the whole package');
  assert.equal(t.settle, 'equal', 'billed to the organisation: invoiced monthly');
  assert.match(q.feeLine(t, 'Wren'), /US\$3,200 in all/);
  // The term changed at the check's Change: the price follows the count, never asked.
  const longer = q.answer(t, 'term', 12, { rate: 1.27 });
  assert.equal(longer.termTotal.minor, 320000);
  assert.deepEqual(fe.openingQuestion(t, q.questionKeys(t)), { q: 'check', fromCheck: false, ask: [] });
  // The start the engagement says, unless it has passed.
  assert.equal(t.startsOn, '2027-01-04');
  assert.equal(fe.carryInto(sprint(), { engagement: { ...e, starts_on: '2026-11-02' }, profile: dubuque, funder: rowing, today: '2026-12-08' }).startsOn, '2027-01-04');
});

test('the price in its own unit: per session for a client invoiced per session, per month for a retainer', () => {
  const e = { id: 'e2', profile_id: 'h1', kind: 'ongoing', status: 'active', organisation_id: null, currency: 'GBP', price_minor: 15000, every_weeks: 1, invoicing: 'monthly' };
  // Ongoing says how often but not how long: the agreement asks the sessions a month (and only that), then the check.
  const asked = fe.carryInto(retainer(), { engagement: e, profile: london });
  assert.deepEqual(fe.openingQuestion(asked, q.questionKeys(asked)), { q: 'rsess', fromCheck: true, ask: ['rsess'] });
  const t = q.answer(asked, 'rsess', 'Up to 4 a month, 45 minutes each');
  assert.equal(t.retainer.feeMinor, 60000, '£150 a session, 4 a month');
  assert.match(q.feeLine(t, 'Harriet'), /^£600\/month, invoiced monthly/);
  // Per session (SU): booked when they like, with its length, nothing asked: the check. The fee is one session's price.
  const both = fe.carryInto(retainer(), { engagement: { ...e, kind: 'pay_as_you_go', default_minutes: 45 }, profile: london });
  assert.equal(both.retainer.sessions, 'Booked when you like, 45 minutes each');
  assert.equal(both.retainer.feeMinor, 15000);
  assert.deepEqual(fe.openingQuestion(both, q.questionKeys(both)).q, 'check');
  const per = fe.carryInto(retainer(), { engagement: { ...e, kind: 'pay_as_you_go', invoicing: 'per_session', every_weeks: null, default_minutes: 45 }, profile: london });
  assert.match(q.feeLine(per, 'Harriet'), /^£150\/session, invoiced after each session/);
  const up = fe.carryInto(sprint(), { engagement: { ...e, kind: 'sessions', sessions_total: 6, every_weeks: 2, invoicing: 'up_front' }, profile: london });
  assert.equal(up.settle, 'full');
  assert.equal(up.offerUpfront, false, 'the package at its own price, no up-front discount added to it');
  assert.match(q.feeLine(up, 'Harriet'), /^All up front, £900/);
  assert.equal(fe.agreementKindFor({ kind: 'ongoing' }), 'retainer');
  assert.equal(fe.agreementKindFor({ kind: 'fixed_period' }), 'sessions');
  // 152: an older pro bono row is ongoing coaching nobody pays for, with its agreement.
  assert.equal(fe.agreementKindFor({ kind: 'pro_bono' }), 'retainer');
});

test('the check shows the record with its Edit, and the fee and who pays edit the record, not a question', () => {
  const e = { id: 'e1', profile_id: 'w1', kind: 'ongoing', status: 'active', organisation_id: 'drc', currency: 'USD', price_minor: 32000, every_weeks: 2, invoicing: 'organisation' };
  const t = fe.carryInto(retainer(), { engagement: e, profile: dubuque, funder: rowing });
  assert.deepEqual(q.recordLines(t, 'Wren'), { name: 'Based in Dubuque, Iowa, US', sub: 'Dubuque Rowing Club settles in US dollars.' });
  const lines = q.checkLines(t, { first: 'Wren', keys: q.questionKeys(t) });
  assert.equal(lines.find((l) => l.key === 'fee').edit, 'record');
  const self = fe.carryInto(retainer(), { engagement: { ...e, organisation_id: null, currency: 'GBP' }, profile: london });
  assert.equal(q.recordLines(self, 'Harriet').sub, 'Harriet settles in pounds.');
  assert.equal(q.checkLines(self, { first: 'Harriet', keys: q.questionKeys(self) }).find((l) => l.key === 'who').edit, 'record');
  // Nothing made from the records: no record line, every question as before.
  assert.equal(q.recordLines(retainer(), 'Harriet'), null);
});

test('an edit on the record carries afresh: a price taken away is asked again, the zone moves with it', () => {
  const e = { id: 'e2', profile_id: 'h1', kind: 'ongoing', status: 'active', organisation_id: null, currency: 'GBP', price_minor: 15000, every_weeks: 1, invoicing: 'monthly' };
  const t = fe.carryInto(retainer(), { engagement: e, profile: london });
  const moved = fe.carryInto(t, { engagement: e, profile: { ...london, time_zone: 'Europe/Paris', time_zone_place: 'Paris, FR' }, keepStart: true });
  assert.equal(moved.clientZone, 'Europe/Paris');
  assert.equal(moved.currency, 'GBP', 'the engagement\'s currency stays');
  const unpriced = fe.carryInto(t, { engagement: { ...e, price_minor: null, invoicing: null }, profile: london });
  assert.ok(q.questionKeys(unpriced).includes('fee'));
});

test('the set-up offers Make their agreement and starts an organisation\'s client on Billed to the organisation (B29, B31)', () => {
  const panels = readFileSync(new URL('../../src/pages/coach/ClientPanels.jsx', import.meta.url), 'utf8');
  assert.match(panels, /variant="primary" data-action="make-agreement"/);
  assert.match(panels, /'Make their agreement'/); // cycle 8: or the wait's words while Funded by waits (c8-agreement-waits-ongoing)
  assert.match(panels, /variant="outline" data-action="done"/);
  assert.match(panels, /\/coach\/agreements\/new\?for=client:\$\{saved\.id\}&engagement=\$\{made\.row\.id\}/);
  const parts = readFileSync(new URL('../../src/pages/coach/engagementParts.jsx', import.meta.url), 'utf8');
  // 152: the organisation's own way where the kind has it, else the kind's first (orgStartWay).
  assert.match(parts, /v === 'org' && !draft\.invoicing && fundable\(draft\.kind\) && orgStartWay\(draft\.kind\) \? \{ invoicing: orgStartWay\(draft\.kind\), invoicingFromOrg: true \}/);
  assert.match(parts, /time_zone: profile\.time_zone, time_zone_place: profile\.time_zone_place/);
  const start2 = readFileSync(new URL('../../src/pages/coach/agreements/AgreementStart.jsx', import.meta.url), 'utf8');
  assert.match(start2, /openingQuestion\(t, questionKeys/);
});

test('the £ side of a price carried in another currency is today\'s rate, never the package\'s pounds (run-through find)', () => {
  const e = { id: 'e1', profile_id: 'w1', kind: 'sessions', sessions_total: 8, status: 'active', organisation_id: 'drc', currency: 'USD', price_minor: 30000, default_minutes: 60, every_weeks: 2, invoicing: 'organisation' };
  const noRate = fe.carryInto(sprint(), { engagement: e, profile: dubuque, funder: rowing });
  assert.equal(noRate.gbpMinor, 0, 'no rate yet: no "your £" figure at all');
  assert.doesNotMatch(q.feeLine(noRate, 'Wren'), /your £/);
  const withRate = fe.carryInto(sprint(), { engagement: e, profile: dubuque, funder: rowing, rate: 1.25 });
  assert.equal(withRate.gbpMinor, Math.round((withRate.monthlyMinor / 100 / 1.25) * 100));
  assert.match(withRate.coaching || 'Leadership Sprint, 3 months', /months?$/);
});

test('a package named for its months says the months it runs once made from the engagement', () => {
  const e = { id: 'e1', profile_id: 'h1', kind: 'sessions', sessions_total: 6, status: 'active', organisation_id: null, currency: 'GBP', price_minor: 40000, default_minutes: 90, every_weeks: 4, invoicing: 'up_front' };
  const t = fe.carryInto({ ...sprint(), coaching: 'Leadership Sprint, 3 months' }, { engagement: e, profile: london });
  assert.equal(t.coaching, `Leadership Sprint, ${t.months} months`);
  assert.match(q.feeLine(t, 'Harriet'), /^All up front, £2,400$/);
});

test('a package priced as a total keeps the engagement\'s months through the questionnaire\'s shape (run-through find)', () => {
  const pkg = { ...blankTerms('sessions'), blocks: [{ n: 1, minutes: 90 }, { n: 6, minutes: 60 }], rhythm: 'Every 2 weeks', priceMode: 'total', totalMinor: 584000, months: 3, coaching: 'Leadership Sprint, 3 months', startsOn: '2026-12-14' };
  const e = { id: 'e1', kind: 'sessions', sessions_total: 8, status: 'active', organisation_id: 'drc', currency: 'USD', price_minor: 30000, default_minutes: 60, every_weeks: 2, invoicing: 'organisation', starts_on: '2026-12-08' };
  const t = q.asQuestionnaire(fe.carryInto(pkg, { engagement: e, profile: dubuque, funder: rowing, rate: 1.27, today: '2026-12-08' }));
  assert.equal(t.months, 4, '8 sessions every 2 weeks from 8 Dec run to March: 4 months');
  assert.equal(t.coaching, 'Leadership Sprint, 4 months');
  assert.equal(t.monthlyMinor * t.months, 240000, 'US$600 a month for 4 months is US$2,400, 8 sessions at US$300');
  assert.match(q.feeLine(t, 'Wren'), /^US\$600\/month, invoiced monthly, US\$2,400 in all/);
});

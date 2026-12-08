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

const profile = { id: 'p1', name: 'Rashid Alvane', time_zone: 'Asia/Dubai', time_zone_place: 'Dubai, United Arab Emirates', organisation_id: 'emp' };
const club = { id: 'club', name: 'Marrowbridge Rowing Club', billing_email: 'accounts@marrowbridge.example.com' };
const eng = { id: 'e1', profile_id: 'p1', kind: 'sessions', status: 'active', currency: 'AED', organisation_id: 'club', default_minutes: 90, every_weeks: 2, price_minor: 90000, created_at: '2026-12-07T10:00:00Z' };
const start = () => ({ ...q.asQuestionnaire({ ...blankTerms('sessions'), startsOn: '2027-01-04', clientFirst: 'Rashid' }) });

test('the newest running engagement is the one an agreement is made from (never pro bono or ended)', () => {
  const list = [eng, { ...eng, id: 'old', created_at: '2026-01-01' }, { ...eng, id: 'pb', kind: 'pro_bono', created_at: '2027-01-01' }, { ...eng, id: 'end', status: 'ended', created_at: '2027-02-01' }];
  assert.equal(engagementFor(list, 'p1').id, 'e1');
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
  for (const k of ['tz', 'cur', 'local', 'payer', 'org']) assert.ok(!keys.includes(k), `${k} is still asked: ${keys.join(', ')}`);
  assert.ok(keys.includes('fee') && keys.includes('sponsor') && keys.includes('check'));
  assert.deepEqual(answeredByRecords(t), { tz: true, cur: true, local: true, payer: true, org: true });
  // With no engagement, only the place is carried, from the client's record.
  const bare = carryInto(start(), { profile });
  const k2 = q.questionKeys(bare);
  assert.ok(!k2.includes('tz') && k2.includes('cur') && k2.includes('payer'));
  // With nothing at all, every question is asked as before.
  const none = q.questionKeys(start());
  for (const k of ['tz', 'cur', 'payer']) assert.ok(none.includes(k));
});

test('the fee is asked in UAE dirhams from the start, and what is typed is what they see', () => {
  const t = carryInto(start(), { engagement: eng, profile, funder: club, rate: 4.66 });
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
  const t = carryInto(start(), { engagement: { ...eng, organisation_id: null, currency: 'GBP' }, profile: { ...profile, time_zone: 'Europe/London', time_zone_place: 'London, UK' } });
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

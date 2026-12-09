// Cycle 8, money (NEXT.md 8 Dec 19:24 §4 h4): a session of another length is pro rata to the usual length by default
// ("£262.50 for 90 minutes" from £175 for 60), a price set on the engagement for that length wins (149's
// length_prices); and M30's currency, repeated with the price in words. Invented names and figures only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { sessionPriceFor, sessionMinutes, engagementDrafts, bookingPriceLine } from '../../src/lib/coach/engagementInvoice.js';
import { draftOf, engagementRow, lengthPriceRows, lengthPricesOf, priceSummary } from '../../src/lib/coach/engagementForm.js';

const eng = { id: 'e-ruairi', profile_id: 'p-ruairi', kind: 'pay_as_you_go', status: 'active', invoicing: 'per_session', price_minor: 17500, currency: 'GBP', default_minutes: 60, session_lengths: [60, 90] };
const held = (id, start, minutes) => ({ id, profile_id: 'p-ruairi', engagement_id: 'e-ruairi', outcome: 'held', kind: 'coaching', starts_at: start, ends_at: new Date(Date.parse(start) + minutes * 60000).toISOString() });

test('a 90-minute session is pro rata: £262.50 from £175 an hour', () => {
  assert.equal(sessionPriceFor(eng, 90), 26250);
  assert.equal(sessionPriceFor(eng, 60), 17500);
  assert.equal(sessionPriceFor(eng, 45), 13125);
  assert.equal(sessionPriceFor(eng, null), 17500);
  assert.equal(sessionMinutes(held('s', '2026-12-08T10:00:00Z', 90)), 90);
});

test('a price set on the engagement for that length wins', () => {
  assert.equal(sessionPriceFor({ ...eng, length_prices: { 90: 25000 } }, 90), 25000);
  assert.equal(sessionPriceFor({ ...eng, length_prices: { 90: 25000 } }, 120), 35000);
});

test('a package or monthly price is never pro rata', () => {
  assert.equal(sessionPriceFor({ ...eng, price_per: 'month' }, 90), 17500);
  assert.equal(sessionPriceFor({ ...eng, price_per: 'package' }, 90), 17500);
});

test('the drafted invoice charges a 90-minute session pro rata, and says its length', () => {
  const drafts = engagementDrafts({ engagement: eng, sessions: [held('s90', '2026-12-08T10:00:00Z', 90), held('s60', '2026-12-01T10:00:00Z', 60)], today: '2026-12-09', zone: 'Europe/London' });
  const long = drafts.find((d) => d.sessionIds[0] === 's90');
  const usual = drafts.find((d) => d.sessionIds[0] === 's60');
  assert.equal(long.totalMinor, 26250);
  assert.match(long.lines[0].description, /\(90 minutes\)$/);
  assert.equal(usual.totalMinor, 17500);
  assert.doesNotMatch(usual.lines[0].description, /minutes/);
  // Monthly in arrears: each line its own price, the total their sum.
  const monthly = engagementDrafts({ engagement: { ...eng, invoicing: 'monthly' }, sessions: [held('a', '2026-11-03T10:00:00Z', 90), held('b', '2026-11-10T10:00:00Z', 60)], today: '2026-12-09', zone: 'Europe/London' });
  assert.equal(monthly[0].totalMinor, 26250 + 17500);
  assert.deepEqual(monthly[0].lines.map((l) => l.unitMinor), [26250, 17500]);
});

test('the booking shows the same sum the invoice drafts', () => {
  assert.equal(bookingPriceLine({ minor: 17500, currency: 'GBP', minutes: 60 }, 90), '£262.50 for 90 minutes, invoiced after the session.');
  assert.equal(bookingPriceLine({ minor: 17500, currency: 'GBP', minutes: 60, lengths: { 90: 25000 } }, 90), '£250 for 90 minutes, invoiced after the session.');
  assert.equal(bookingPriceLine({ minor: 17500, currency: 'GBP', minutes: 60 }, 60), '£175 for 60 minutes, invoiced after the session.');
});

test('the form lists the other lengths pro rata, and keeps only a price set by hand', () => {
  const d = { ...draftOf(eng, { today: '2026-12-09' }), also: [90] };
  assert.deepEqual(lengthPriceRows(d), [{ minutes: 90, minor: 26250, set: false }]);
  assert.equal(lengthPricesOf(d), null);
  assert.equal('length_prices' in engagementRow(d, eng, { coachId: 'c', profileId: 'p-ruairi', today: '2026-12-09' }), false);
  const set = { ...d, lengthPrices: { 90: 25000 } };
  assert.deepEqual(lengthPriceRows(set), [{ minutes: 90, minor: 25000, set: true }]);
  assert.deepEqual(engagementRow(set, eng, { coachId: 'c', profileId: 'p-ruairi', today: '2026-12-09' }).length_prices, { 90: 25000 });
  // A length no longer offered drops its price; one set before and now cleared is sent as null.
  const before = { ...eng, length_prices: { 90: 25000 } };
  assert.equal(engagementRow({ ...set, also: [] }, before, { coachId: 'c', profileId: 'p-ruairi', today: '2026-12-09' }).length_prices, null);
  assert.deepEqual(draftOf(before, {}).lengthPrices, { 90: 25000 });
});

test('M30: the price repeated with its currency in words', () => {
  assert.equal(priceSummary({ kind: 'pay_as_you_go', invoicing: 'per_session', price: 17500, currency: 'USD' }), 'US$175 a session, in US dollars.');
  assert.equal(priceSummary({ kind: 'ongoing', invoicing: 'monthly', pricePer: 'month', price: 180000, currency: 'AED' }) !== null, true);
  assert.equal(priceSummary({ kind: 'pay_as_you_go', invoicing: 'per_session', price: null, currency: 'USD' }), null);
});

test('B149: the earlier sessions sit beside the payer’s settled invoices from the same months', async () => {
  const { earlierOffer, paidSameMonths, paidSameMonthsWords } = await import('../../src/lib/coach/engagementInvoice.js');
  const e = { id: 'e-samir', profile_id: 'p-samir', kind: 'ongoing', status: 'active', invoicing: 'per_session', price_minor: 45000, currency: 'GBP', default_minutes: 60, invoiced_from: '2026-12-08', starts_on: '2026-02-01' };
  const sessions = ['2026-02-10', '2026-03-10', '2026-11-10'].map((d, n) => ({ id: `s${n}`, profile_id: 'p-samir', engagement_id: 'e-samir', outcome: 'held', kind: 'coaching', starts_at: `${d}T10:00:00Z`, ends_at: `${d}T11:00:00Z` }));
  const invoices = [
    { id: 'i1', profile_id: 'p-samir', status: 'paid', paid_minor: 45000, total_minor: 45000, currency: 'GBP', issued_on: '2026-02-12', stripe_number: 'PRACTICE-0080' },
    { id: 'i2', profile_id: 'p-samir', status: 'paid', paid_minor: 45000, total_minor: 45000, currency: 'GBP', issued_on: '2026-03-12', stripe_number: 'PRACTICE-0081' },
    { id: 'i3', profile_id: 'p-samir', status: 'sent', paid_minor: 0, total_minor: 45000, currency: 'GBP', issued_on: '2026-04-12', stripe_number: 'PRACTICE-0082' },
    { id: 'i4', profile_id: 'p-other', status: 'paid', paid_minor: 45000, total_minor: 45000, currency: 'GBP', issued_on: '2026-03-12' },
    { id: 'i5', profile_id: 'p-samir', status: 'paid', paid_minor: 45000, total_minor: 45000, currency: 'GBP', issued_on: '2025-12-12' },
  ];
  const offer = earlierOffer({ engagement: e, sessions, invoices, zone: 'Europe/London', payer: 'Samir' });
  assert.equal(offer.sessions.length, 3);
  const paid = paidSameMonths({ engagement: e, offer, invoices });
  assert.deepEqual(paid.invoices.map((i) => i.number), ['PRACTICE-0081', 'PRACTICE-0080']);
  assert.equal(paidSameMonthsWords(paid, 'Samir', '2026-12-09'), 'Samir has settled 2 invoices since February, £900 in all.');
  assert.equal(paidSameMonths({ engagement: e, offer, invoices: [] }), null);
});

test('B155: an engagement a running organisation agreement covers links to it, and is never billed per session on top', async () => {
  const { coveringAgreement, coveredByLine, alreadyCoveredLine } = await import('../../src/lib/coach/engagementForm.js');
  const { engagementDrafts } = await import('../../src/lib/coach/engagementInvoice.js');
  const ag = { id: 'ag-22', reference: 'CLARITY-AG-0022', kind: 'team', organisation_id: 'o-harbour', status: 'signed', current_version: 1, created_at: '2026-10-01T09:00:00Z' };
  const versions = [{ agreement_id: 'ag-22', version: 1, status: 'signed', terms: { team: { people: [{ profileId: 'p-elena' }, { profileId: 'p-ana' }] } } }];
  assert.equal(coveringAgreement({ profileId: 'p-elena', orgId: 'o-harbour', agreements: [ag], versions }).reference, 'CLARITY-AG-0022');
  assert.equal(coveringAgreement({ profileId: 'p-other', orgId: 'o-harbour', agreements: [ag], versions }), null);
  assert.equal(coveringAgreement({ profileId: 'p-elena', orgId: 'o-harbour', agreements: [{ ...ag, status: 'sent' }], versions }), null);
  assert.equal(coveredByLine(ag), 'Covered by CLARITY-AG-0022.');
  assert.equal(alreadyCoveredLine('Harbour Rowing', 'Elena'), 'Harbour Rowing’s agreement already covers Elena’s sessions.');
  // Linked (the form's default), nothing is drafted per session.
  const e = { id: 'e-elena', profile_id: 'p-elena', kind: 'pay_as_you_go', status: 'active', invoicing: 'organisation', organisation_id: 'o-harbour', funding_agreement_id: 'ag-22', price_minor: 15000, currency: 'GBP', default_minutes: 60 };
  const s = [{ id: 's1', profile_id: 'p-elena', engagement_id: 'e-elena', outcome: 'held', kind: 'coaching', starts_at: '2026-12-08T10:00:00Z', ends_at: '2026-12-08T11:00:00Z' }];
  assert.deepEqual(engagementDrafts({ engagement: e, sessions: s, agreements: [ag], today: '2026-12-09' }), []);
});

test('B155: the saved row links the covering agreement, unless the coach chose to invoice anyway', async () => {
  const { engagementRow, draftOf } = await import('../../src/lib/coach/engagementForm.js');
  const base = { ...draftOf(null, { id: 'e1', today: '2026-12-09' }), kind: 'pay_as_you_go', minutes: 60, starts: '2026-12-09', funder: 'org', orgId: 'o-harbour', covering: { id: 'ag-22', reference: 'CLARITY-AG-0022' }, agreementId: 'ag-22' };
  const org = { id: 'o-harbour', name: 'Harbour Rowing' };
  assert.equal(engagementRow({ ...base, invoicing: null }, null, { coachId: 'c', profileId: 'p-elena', org, today: '2026-12-09' }).funding_agreement_id, 'ag-22');
  const anyway = engagementRow({ ...base, invoicing: 'per_session', price: 15000 }, null, { coachId: 'c', profileId: 'p-elena', org, today: '2026-12-09' });
  assert.equal(anyway.invoicing, 'per_session');
  assert.equal(anyway.funding_agreement_id, null);
});

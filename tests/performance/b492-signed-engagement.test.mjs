// Cycle 37, helper "money" (NEXT.md 10 Dec 18:22 answer 5; BUILD-LIST B492): what's signed is what's billed. Signing a
// package agreement updates the engagement to what was signed (kind, count, price, invoicing), drafts made from the
// engagement before the signing that the agreement now bills are redrafted, sent invoices are never touched, and the
// engagement says "Updated from the agreement signed Thu 10 Dec.". Invented people only: Dana Whitlock (per session at
// £150, then the Leadership Sprint, 7 sessions for £5,840), Ulric Underhill (a package of 7 at £150 up front, kept as a
// draft, then the same package signed). Browser: tests/c37/money.mjs (part S).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as se from '../../src/lib/agreements/signedEngagement.js';
import * as inv from '../../src/lib/coach/engagementInvoice.js';
import * as form from '../../src/lib/coach/engagementForm.js';
import { agreementTotal } from '../../src/lib/agreements/settling.js';

const SPRINT = { kind: 'sessions', coaching: 'Leadership Sprint, 3 months', blocks: [{ n: 1, minutes: 90 }, { n: 6, minutes: 60 }], rhythm: 'Every 2 weeks',
  place: 'either', priceMode: 'total', totalMinor: 584000, settle: 'equal', months: 3, fullTerm: true, offerUpfront: true, currency: 'GBP', funder: 'self',
  fundedBy: null, startsOn: '2026-12-14', endsOn: '2027-03-13', discounts: [], extrasOffered: [], extrasChosen: [] };
const DANA = { id: 'e-dana', profile_id: 'p-dana', coach_id: 'c1', kind: 'pay_as_you_go', name: 'Per session', price_minor: 15000, price_per: null, currency: 'GBP',
  invoicing: 'per_session', default_minutes: 60, starts_on: '2026-11-02', status: 'active', created_at: '2026-11-02T09:00:00Z' };

test('B492: Dana signs the Leadership Sprint in its 3 monthly payments: the engagement is the package at £5,840', () => {
  const made = se.engagementFromSigned({ terms: SPRINT, choice: 'plan', signedDay: '2026-12-10', engagement: DANA });
  assert.ok(made);
  assert.equal(made.row.kind, 'sessions');
  assert.equal(made.row.sessions_total, 7);
  assert.equal(made.row.price_minor, 584000);
  assert.equal(made.row.price_per, 'package');
  assert.equal(made.row.invoicing, 'instalments');
  assert.equal(made.row.instalments, 3);
  assert.equal(made.row.currency, 'GBP');
  assert.equal(made.row.starts_on, '2026-12-14');
  assert.equal(made.row.ends_on, '2027-03-13');
  assert.equal(made.row.default_minutes, 60, 'the usual length is the one most sessions are');
  assert.equal(made.row.every_weeks, 2);
  assert.equal(made.row.name, 'Leadership Sprint, 3 months');
});

test('B492: in full up front with 5% off, the engagement holds what was signed, £5,548, up front', () => {
  const made = se.engagementFromSigned({ terms: SPRINT, choice: 'upfront', signedDay: '2026-12-10', engagement: DANA });
  assert.equal(made.row.invoicing, 'up_front');
  assert.equal(made.row.price_minor, agreementTotal(SPRINT, 'upfront'));
  assert.equal(made.row.price_minor, 554800);
  assert.equal(made.row.instalments, null);
});

test('B492: the start is never before the signing day; per session and a team are not followed', () => {
  const made = se.engagementFromSigned({ terms: { ...SPRINT, startsOn: '2026-12-01' }, choice: 'plan', signedDay: '2026-12-10', engagement: DANA });
  assert.equal(made.row.starts_on, '2026-12-10');
  assert.equal(se.engagementFromSigned({ terms: { kind: 'retainer', retainer: { perSession: true, feeMinor: 15000 } }, signedDay: '2026-12-10' }), null);
  assert.equal(se.engagementFromSigned({ terms: { kind: 'team', team: { totalMinor: 900000 } }, signedDay: '2026-12-10' }), null);
  assert.equal(se.followsPackage(SPRINT), true);
});

test('B492: as delivered, the engagement is invoiced per session at the package\'s share of a session', () => {
  const made = se.engagementFromSigned({ terms: { ...SPRINT, settle: 'delivered', offerUpfront: false }, choice: 'plan', signedDay: '2026-12-10', engagement: DANA });
  assert.equal(made.row.invoicing, 'per_session');
  assert.equal(made.row.price_per, null);
  assert.equal(made.row.price_minor, Math.floor(584000 / 7));
});

test('B492: the engagement\'s line, "Updated from the agreement signed Thu 10 Dec.", on the coach\'s clock', () => {
  const e = { ...DANA, follows_version_id: 'v1', follows_signed_at: '2026-12-10T15:20:00Z' };
  assert.equal(se.followsLine(e, { zone: 'Europe/London', today: '2026-12-10' }), 'Updated from the agreement signed Thu 10 Dec.');
  // Joaquín in Chicago: 00:30 London on Fri 11 Dec is still Thu 10 Dec there.
  assert.equal(se.followsLine({ ...e, follows_signed_at: '2026-12-11 00:30:00' }, { zone: 'America/Chicago', today: '2026-12-10' }), 'Updated from the agreement signed Thu 10 Dec.');
  assert.equal(se.followsLine(DANA), null);
});

test('B492: drafts made before the signing that the agreement bills are redrafted; sent ones and earlier sessions stay', () => {
  const invoices = [
    { id: 'pkg', status: 'draft', engagement_id: 'e-u', agreement_id: null, created_at: '2026-12-08T10:00:00Z' }, // the package up front, sessionless
    { id: 'early', status: 'draft', engagement_id: 'e-u', agreement_id: null, created_at: '2026-12-08T10:00:00Z' }, // a session held before the start
    { id: 'inside', status: 'draft', engagement_id: 'e-u', agreement_id: null, created_at: '2026-12-08T10:00:00Z' }, // a session on the start day
    { id: 'sent', status: 'sent', engagement_id: 'e-u', agreement_id: null, created_at: '2026-12-08T10:00:00Z' },
    { id: 'later', status: 'draft', engagement_id: 'e-u', agreement_id: null, created_at: '2026-12-10T18:00:00Z' }, // made after the signing
    { id: 'agr', status: 'draft', engagement_id: 'e-u', agreement_id: 'a1', created_at: '2026-12-08T10:00:00Z' },
    { id: 'other', status: 'draft', engagement_id: 'e-x', agreement_id: null, created_at: '2026-12-08T10:00:00Z' },
  ];
  const sources = [{ invoice_id: 'early', session_id: 's1' }, { invoice_id: 'inside', session_id: 's2' }, { invoice_id: 'sent', session_id: 's3' }];
  const sessions = [{ id: 's1', starts_at: '2026-12-03T10:00:00Z' }, { id: 's2', starts_at: '2026-12-14T10:00:00Z' }, { id: 's3', starts_at: '2026-12-15T10:00:00Z' }];
  const ids = se.draftsToRedraft({ invoices, sources, sessions, engagementId: 'e-u', signedAt: '2026-12-10T15:20:00Z', startsOn: '2026-12-14' });
  assert.deepEqual(ids.sort(), ['inside', 'pkg']);
});

test('B492: an engagement following a signed package never drafts the package itself, even after the agreement ends', () => {
  const e = { id: 'e-u', profile_id: 'p-u', kind: 'sessions', sessions_total: 7, price_minor: 584000, price_per: 'package', currency: 'GBP',
    invoicing: 'instalments', instalments: 3, starts_on: '2026-12-14', ends_on: '2027-03-13', status: 'active' };
  const before = inv.engagementDrafts({ engagement: e, today: '2026-12-14' });
  assert.equal(before.length, 1, 'without the follow, the first instalment is drafted');
  assert.equal(before[0].totalMinor, inv.equalParts(584000, 3)[0]);
  const followed = inv.engagementDrafts({ engagement: { ...e, follows_version_id: 'v1' }, today: '2026-12-14', agreements: [{ profile_id: 'p-u', status: 'ended' }] });
  assert.deepEqual(followed, []);
  // A package-priced set of sessions drafts as the package itself, "7 coaching sessions", one line at its price.
  const up = inv.engagementDrafts({ engagement: { ...e, invoicing: 'up_front', instalments: null }, today: '2026-12-14' });
  assert.equal(up.length, 1);
  assert.equal(up[0].totalMinor, 584000);
  assert.match(up[0].lines[0].description, /7 coaching sessions/);
});

test('B492: the engagement form reads a followed package as its package price, and an edit of what was signed lets go', () => {
  assert.equal(inv.priceUnit('sessions', 'up_front', 'package'), 'package');
  assert.equal(inv.priceUnit('sessions', 'up_front'), 'session');
  assert.equal(inv.priceUnit('sessions', 'per_session', 'package'), 'session');
  const row = { id: 'e-u', coach_id: 'c1', profile_id: 'p-u', kind: 'sessions', name: 'Leadership Sprint, 3 months', sessions_total: 7, default_minutes: 60,
    price_minor: 584000, price_per: 'package', currency: 'GBP', invoicing: 'instalments', instalments: 3, starts_on: '2026-12-14', ends_on: '2027-03-13', status: 'active',
    follows_version_id: 'v1', follows_signed_at: '2026-12-10T15:20:00Z' };
  const d = form.draftOf(row, { today: '2026-12-10' });
  assert.equal(d.pricePer, 'package');
  assert.match(form.priceSummary(d), /^£5,840 for the package, in /);
  const same = form.engagementRow(d, row, { coachId: 'c1', profileId: 'p-u', today: '2026-12-10' });
  assert.equal(same.follows_version_id, 'v1', 'saved as it is, it still follows');
  assert.equal(same.price_per, 'package');
  const edited = form.engagementRow({ ...d, price: 600000 }, row, { coachId: 'c1', profileId: 'p-u', today: '2026-12-10' });
  assert.equal(edited.follows_version_id, null);
  assert.equal(edited.follows_signed_at, null);
});

test('B492: both signing routes and the stand-in run the one server step', () => {
  for (const f of ['api/_routes/agreement-sign.js', 'api/_routes/one-click.js', 'tests/scale/stack.mjs']) {
    assert.match(readFileSync(new URL(`../../${f}`, import.meta.url), 'utf8'), /followSigned/, f);
  }
  const mig = readFileSync(new URL('../../supabase/migrations/200_engagement_follows_signed.sql', import.meta.url), 'utf8');
  assert.match(mig, /follows_version_id/);
  assert.match(mig, /record_migration\(200, '200_engagement_follows_signed'\)/);
});

test('B492: a package picked after a per-session start is shaped at its own price, never 7 × the carried £150', async () => {
  const { carriedForPackage } = await import('../../src/lib/agreements/fromEngagement.js');
  const { asQuestionnaire } = await import('../../src/lib/agreements/questions.js');
  const { base } = await import('../../src/lib/agreements/pricing.js');
  const carried = { perSession: true, settle: 'delivered', price: { minor: 15000, currency: 'GBP', per: 'session' }, engagementId: 'e-dana' };
  const fresh = { ...SPRINT, totalMinor: 584000, priceMode: 'total' };
  assert.equal(base(asQuestionnaire({ ...fresh, carried })), 105000, 'carried as it was, the session price reprices the package');
  assert.equal(base(asQuestionnaire({ ...fresh, carried: carriedForPackage(carried) })), 584000);
  const builder = readFileSync(new URL('../../src/pages/coach/agreements/Builder.jsx', import.meta.url), 'utf8');
  const pick = builder.slice(builder.indexOf('const choosePackage'), builder.indexOf('const sendIt'));
  assert.ok(pick.indexOf('merged.carried = carriedForPackage(merged.carried)') > 0 && pick.indexOf('merged.carried = carriedForPackage') < pick.indexOf('asQuestionnaire('), 'stripped before it is shaped');
});

test('B511: a workshop whose place names the client\'s town says the town once', async () => {
  const { checkLines } = await import('../../src/lib/agreements/questions.js');
  const { blankTerms } = await import('../../src/lib/agreements/terms.js');
  const t = { ...blankTerms('oneoff'), basedIn: 'Leeds, England, UK', clientZone: 'Europe/London', oneoff: { on: '2027-01-25', place: 'inperson', where: 'The Calls Hotel, Leeds', totalMinor: 90000, settle: 'before' } };
  const when = (x) => checkLines(x, { today: '2026-12-10' }).find((l) => l.key === 'when').text;
  assert.equal(when(t), 'On Mon 25 Jan 2027, in person at The Calls Hotel, Leeds');
  assert.equal(when({ ...t, oneoff: { ...t.oneoff, where: 'Harewood House' } }), 'On Mon 25 Jan 2027, in person at Harewood House, Leeds time');
  assert.equal(when({ ...t, oneoff: { ...t.oneoff, place: 'zoom', where: null } }), 'On Mon 25 Jan 2027, on Zoom, Leeds time');
  // Only the whole town: "Leedsway Hall" isn't Leeds.
  assert.equal(when({ ...t, oneoff: { ...t.oneoff, where: 'Leedsway Hall, York' } }), 'On Mon 25 Jan 2027, in person at Leedsway Hall, York, Leeds time');
});

test('B510: an organisation invoice goes to the billing email on the record when the profile has none; the rows draw the chevron', () => {
  const billing = readFileSync(new URL('../../api/_routes/coach-billing.js', import.meta.url), 'utf8');
  const org = billing.slice(billing.indexOf('async _orgInvoice(asked)'), billing.indexOf('async _orgInvoice(asked)') + 2000);
  assert.match(org, /select\('id, name, billing_email'\)/);
  assert.match(org, /saved\.invoices_email \|\| ''\)\.trim\(\) \|\| String\(org\.billing_email/);
  const page = readFileSync(new URL('../../src/pages/coach/orgBilling/NewInvoice.jsx', import.meta.url), 'utf8');
  for (const name of ['Addressed to', 'Sent to']) {
    const row = page.slice(page.indexOf(`<Row name="${name}"`), page.indexOf(`<Row name="${name}"`) + 420);
    assert.match(row, /value=\{<Chevron direction="right" \/>\}/, name);
  }
});

test('B415: Finances › Invoices\' Search and Filter are 44px at every width', () => {
  const css = readFileSync(new URL('../../src/pages/coach/finances.css', import.meta.url), 'utf8');
  assert.match(css, /\.fin-search \.ds-search \.ds-search-input:not\(#_\):not\(#_\) \{ min-height: var\(--btn-h-phone\) !important; height: var\(--btn-h-phone\); \}/);
  assert.match(css, /\.fin-search \.ds-filter > \.ds-btn--outline:not\(#_\):not\(#_\) \{ min-height: var\(--btn-h-phone\) !important; \}/);
  assert.doesNotMatch(css, /\.fin-search \.ds-search \.ds-search-input:not\(#_\):not\(#_\) \{ min-height: var\(--btn-h\) /);
});

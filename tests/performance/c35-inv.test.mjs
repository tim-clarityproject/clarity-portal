// Cycle 35, helper "inv" (NEXT.md 10 Dec 12:22 e, f, g, h, s and 15:22 point 2).
//   B461  a workshop in instalments: the first at the first payment (signing), then one a month from it, never from a
//         month after the workshop's day; the engagement's drafts and the agreement (check, Read, PDF: Main points and
//         its schedule) name the same days.
//   B462  split funding: the organisation is charged only its share, "(60% of £150)", on its own invoice (the page and
//         the server share pricedLines), the session claimed for that share only, so the client's own share is still
//         drafted; a split's extra sessions are drafted to each payer too; the server refuses a split's whole to one payer.
//   B468  a settled invoice: no Due row, "Settled" says the day as a date and the way ("Thu 10 Dec · Bank transfer"),
//         never "Today"; the page line drops "when it's due"; a void's line says nothing is owed.
//   B482 g  the settle check's line: "This marks the £300 still owed as settled."
//   B482 s  Finances' one-off cost in a currency with no rate: "Type today's rate", as the agreement builder (B375).
// Invented people only: Ulric Underhill (a Leeds workshop client), Ffion Hale (funded 60% by Aberdyfi Rowing Club).
// Browser: tests/c35/inv.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as form from '../../src/lib/coach/engagementForm.js';
import * as inv from '../../src/lib/coach/engagementInvoice.js';
import * as fe from '../../src/lib/agreements/fromEngagement.js';
import * as q from '../../src/lib/agreements/questions.js';
import { blankTerms } from '../../src/lib/agreements/terms.js';
import { mainPoints } from '../../src/lib/agreements/clauses.js';
import { oneoffSettleWords, schedule } from '../../src/lib/agreements/settling.js';
import { pricedLines, shareWords } from '../../src/lib/agreements/orgInvoice.js';
import { orgInvoiceRows, sentRows, wayName } from '../../src/lib/agreements/duringAgreement.js';
import { MONEY_LINES } from '../../src/content/pageLines/coach.js';
import { NO_RATE, paidInPounds, paidLine, typedRateOf } from '../../src/lib/finance/paidIn.js';

const TODAY = '2026-12-10';
const ZONE = 'Europe/London';
const leeds = { id: 'p1', name: 'Ulric Underhill', time_zone: ZONE, time_zone_place: 'Leeds, England, UK' };
const draft = (patch) => ({ ...form.draftOf(null, { id: 'e1', today: TODAY }), minutes: 180, ...patch });
const row = (d) => ({ ...form.engagementRow(d, null, { coachId: 'c1', profileId: 'p1', today: TODAY }), status: 'active', id: 'e1' });
const terms = (kind) => q.asQuestionnaire({ ...blankTerms(kind), startsOn: TODAY, clientFirst: 'Ulric', currency: 'GBP' });
// A workshop three months out, £4,500 in 3 instalments.
const workshop = () => row(draft({ kind: 'workshop', starts: '2027-03-10', placeKind: 'in_person', place: 'Leeds', price: 450000, currency: 'GBP', invoicing: 'instalments', instalments: 3 }));
const sentOn = (part, day) => ({ id: `i-${part}`, engagement_id: 'e1', engagement_part: part, status: 'sent', issued_on: day, created_at: `${day} 09:00:00` });

// ---------------------------------------------------------------- B461
test('B461: a workshop three months out in 3 instalments drafts on signing day, +1 month and +2 months', () => {
  const r = workshop();
  const draftsOn = (today, invoices) => inv.engagementDrafts({ engagement: r, today, zone: ZONE, invoices });
  const one = draftsOn(TODAY, []);
  assert.deepEqual(one.map((d) => [d.part, d.day, d.totalMinor, d.later]), [['instalment:1', TODAY, 150000, false]]);
  const two = draftsOn(TODAY, [sentOn('instalment:1', TODAY)]);
  assert.deepEqual(two.map((d) => [d.part, d.day, d.later]), [['instalment:2', '2027-01-10', true]], 'a month after the first payment, never 10 Apr');
  const three = draftsOn('2027-01-10', [sentOn('instalment:1', TODAY), sentOn('instalment:2', '2027-01-10')]);
  assert.deepEqual(three.map((d) => [d.part, d.day]), [['instalment:3', '2027-02-10']]);
  // A first drafted but not sent yet counts by the day it was drafted.
  const drafted = draftsOn('2026-12-12', [{ id: 'i1', engagement_id: 'e1', engagement_part: 'instalment:1', status: 'draft', created_at: '2026-12-10 18:00:00' }]);
  assert.equal(drafted[0].day, '2027-01-10');
  // A package that started in the past keeps its own start (the first payment can't be before it began).
  const past = { ...r, kind: 'sessions', starts_on: '2026-10-01' };
  assert.equal(inv.engagementDrafts({ engagement: past, today: TODAY, zone: ZONE, invoices: [sentOn('instalment:1', '2026-10-05')] })[0].day, '2026-11-01');
  assert.equal(inv.invoicingLine('instalments', 'package', 'workshop'), 'The workshop’s price in equal parts, the first drafted now and one a month after it, each drafted for you to send.');
});

test('B461: the agreement lists the same days: the check and the unsigned Read "starting at signing", once signed the days themselves', () => {
  const t = fe.carryInto(terms('oneoff'), { engagement: workshop(), profile: leeds, today: TODAY });
  assert.equal(t.oneoff.instalments, 3);
  assert.equal(oneoffSettleWords(t), '£4,500, in 3 monthly instalments of £1,500, starting at signing');
  assert.deepEqual(schedule(t, { signedDay: TODAY }).map((x) => x.day), [TODAY, '2027-01-10', '2027-02-10']);
  const signed = mainPoints(t, { seesMoney: true, signedDay: TODAY }).find((r) => r.label === 'Your investment').value;
  assert.equal(signed, '£4,500, in 3 monthly instalments of £1,500, on Thu 10 Dec 2026, Sun 10 Jan 2027 and Wed 10 Feb 2027');
  // The engagement's own drafts, sent in turn, fall on exactly those days.
  const r = workshop();
  const days = [];
  const sent = [];
  for (let k = 1; k <= 3; k += 1) {
    const d = inv.engagementDrafts({ engagement: r, today: days.at(-1) || TODAY, zone: ZONE, invoices: sent })[0];
    days.push(d.day);
    sent.push(sentOn(d.part, d.day));
  }
  assert.deepEqual(days, schedule(t, { signedDay: TODAY }).map((x) => x.day));
  // The PDF and the client's Read pass the signing day (source).
  assert.match(readFileSync('src/lib/pdf/docs/agreement.js', 'utf8'), /signedDay: v\.signedAt \? date : null/);
  for (const f of ['src/pages/coaching/SignAgreement.jsx', 'src/pages/oneClick/OneClickPage.jsx']) assert.match(readFileSync(f, 'utf8'), /signedDay: signedDayOf\(version\)/, f);
});

// ---------------------------------------------------------------- B462
const club = { id: 'o1', name: 'Aberdyfi Rowing Club' };
const ffion = (patch = {}) => ({ id: 'e2', coach_id: 'c1', profile_id: 'p2', organisation_id: club.id, split_percent: 60, kind: 'ongoing', invoicing: 'per_session', price_minor: 15000, price_per: 'session', currency: 'GBP', status: 'active', default_minutes: 60, ...patch });
const held = (id, day) => ({ id, profile_id: 'p2', engagement_id: 'e2', outcome: 'held', starts_at: `${day}T10:00:00Z`, ends_at: `${day}T11:00:00Z`, minutes: 60, kind: 'coaching' });

test('B462: the organisation’s own invoice charges its 60% share, "(60% of £150)", never the whole £150', () => {
  const rows = [{ key: 's:x1', kind: 'session', sessionId: 'x1', profileId: 'p2', day: '2026-12-08', minutes: 60 }, { key: 's:x2', kind: 'session', sessionId: 'x2', profileId: 'p2', day: '2026-12-09', minutes: 60 }];
  const p = pricedLines({ orgName: club.name, rows, engagements: [ffion()], organisationId: club.id, profileCurrency: 'GBP' });
  assert.equal(p.total, 18000, '2 × £90');
  assert.equal(p.lines.length, 1);
  assert.equal(p.lines[0].unitMinor, 9000);
  assert.match(p.lines[0].description, / \(60% of £150\)$/);
  assert.equal(p.lines[0].detail, '£90 a session (60% of £150)');
  assert.deepEqual(p.orgShare.map((r) => r.key), ['s:x1', 's:x2'], 'claimed for the organisation’s share only');
  assert.equal(shareWords(club.name, p.shares['s:x1']), 'Aberdyfi Rowing Club pays 60%: £90 of £150.', 'said under the row on New invoice');
  assert.match(readFileSync('src/pages/coach/orgBilling/NewInvoice.jsx', 'utf8'), /data-share=\{r\.key\}>\{shareWords\(org\.name, priced\.shares\[r\.key\]\)\}/);
  // A typed price for a split client is shared too; a client the club funds in full is charged the whole.
  const whole = pricedLines({ orgName: club.name, rows, engagements: [ffion({ split_percent: null })], organisationId: club.id });
  assert.equal(whole.total, 30000);
  assert.deepEqual(whole.orgShare, []);
});

test('B462: every engagement draft path shares a split: per session, monthly, the package, and extras', () => {
  const sessions = [held('x1', '2026-12-08')];
  const per = inv.engagementDrafts({ engagement: ffion(), sessions, today: TODAY, zone: ZONE, orgName: club.name, clientName: 'Ffion Hale' });
  assert.deepEqual(per.map((d) => [d.payer, d.totalMinor]), [['organisation', 9000], ['client', 6000]]);
  assert.match(per[0].lines[0].description, /\(60% of £150\)$/);
  const monthly = inv.engagementDrafts({ engagement: ffion({ invoicing: 'monthly' }), sessions, today: TODAY, zone: ZONE, orgName: club.name });
  assert.deepEqual(monthly.map((d) => [d.payer, d.totalMinor]), [['organisation', 9000], ['client', 6000]]);
  const pkg = inv.engagementDrafts({ engagement: ffion({ kind: 'sessions', invoicing: 'up_front', sessions_total: 6, price_per: 'session' }), today: TODAY, zone: ZONE, orgName: club.name });
  assert.deepEqual(pkg.map((d) => [d.payer, d.totalMinor]), [['organisation', 54000], ['client', 36000]]);
  // Extras beyond a 1-session package at £200: each payer its share.
  const extra = ffion({ kind: 'sessions', invoicing: 'up_front', sessions_total: 1, extra_price_minor: 20000 });
  const two = [held('x1', '2026-12-01'), held('x2', '2026-12-08')];
  const ex = inv.engagementDrafts({ engagement: extra, sessions: two, today: TODAY, zone: ZONE, orgName: club.name, invoices: [{ id: 'p', engagement_id: 'e2', engagement_part: 'package', status: 'sent', settles_to: 'organisation' }, { id: 'p2', engagement_id: 'e2', engagement_part: 'package', status: 'sent', settles_to: 'client' }] })
    .filter((d) => d.extra);
  assert.deepEqual(ex.map((d) => [d.payer, d.totalMinor]), [['organisation', 12000], ['client', 8000]]);
  assert.match(ex[0].lines[0].description, /\(60% of £200\)$/);
  // Once the club's share of the extra is invoiced, only Ffion's own share is left.
  const left = inv.engagementDrafts({ engagement: extra, sessions: two, today: TODAY, zone: ZONE, sources: [{ session_id: 'x2', share: 'organisation' }],
    invoices: [{ id: 'p', engagement_id: 'e2', engagement_part: 'package', status: 'sent', settles_to: 'organisation' }, { id: 'p2', engagement_id: 'e2', engagement_part: 'package', status: 'sent', settles_to: 'client' }] }).filter((d) => d.extra);
  assert.deepEqual(left.map((d) => d.payer), ['client']);
});

test('B462: a session on the client’s own share stays the organisation’s to invoice; the server refuses a split’s whole', () => {
  const clients = [{ id: 'p2', name: 'Ffion Hale', organisation_id: club.id }];
  const sessions = [held('x1', '2026-12-08')];
  const now = Date.parse('2026-12-10T12:00:00Z');
  assert.equal(orgInvoiceRows({ organisationId: club.id, clients, sessions, engagements: [ffion()], sources: [{ session_id: 'x1', share: 'client' }], now }).length, 1);
  assert.equal(orgInvoiceRows({ organisationId: club.id, clients, sessions, engagements: [ffion()], sources: [{ session_id: 'x1', share: 'organisation' }], now }).length, 0);
  assert.equal(orgInvoiceRows({ organisationId: club.id, clients, sessions, engagements: [ffion()], sources: [{ session_id: 'x1' }], now }).length, 0);
  const server = readFileSync('api/_routes/coach-billing.js', 'utf8');
  assert.match(server, /if \(!asked\.share && splitPercentOf\(e\)\) throw calm\(409/);
  assert.match(server, /o\.orgShare\?\.has\(r\.key\) \? \{ share: 'organisation' \}/);
});

// ---------------------------------------------------------------- B468, B482 g
const chloe = { id: 'inv36', stripe_number: 'PRACTICE-0036', profile_id: 'p3', status: 'paid', currency: 'GBP', total_minor: 174666, paid_minor: 174666, issued_on: '2026-11-07', due_on: '2026-11-21', payer_email: 'chloe@example.com', settles_to: 'client', paid_at: '2026-12-10 11:00:00' };

test('B468: PRACTICE-0036 settled has no Due row; Settled reads "Thu 10 Dec · Bank transfer", a date even today', () => {
  const rows = sentRows({ invoice: chloe, clientName: 'Chloe Martin', today: TODAY, method: 'bank_transfer' });
  assert.equal(rows.find((r) => r.label === 'Due'), undefined);
  assert.equal(rows.find((r) => r.label === 'Settled').value, 'Thu 10 Dec · Bank transfer');
  assert.equal(sentRows({ invoice: chloe, today: '2026-12-11', payments: [{ invoice_id: 'inv36', paid_at: '2026-12-10 11:00:00', method: 'card' }] }).find((r) => r.label === 'Settled').value, 'Thu 10 Dec · Card');
  // Still owed: the Due row stays.
  const owed = sentRows({ invoice: { ...chloe, status: 'sent', paid_minor: 0, paid_at: null }, today: TODAY });
  assert.match(owed.find((r) => r.label === 'Due').value, /^Sat 21 Nov/);
  assert.equal(wayName('by bank transfer'), 'Bank transfer');
  assert.equal(wayName('in cash'), 'Cash');
});

test('B468: the page line drops "when it’s due" once settled; a void says nothing is owed', () => {
  assert.equal(MONEY_LINES.invoiceSettled, 'Here’s where it went and when it was settled.');
  assert.equal(MONEY_LINES.invoiceVoided, 'Here’s where it went and that nothing is owed.');
  const page = readFileSync('src/pages/coach/orgBilling/InvoiceSent.jsx', 'utf8');
  assert.match(page, /voided \? MONEY_LINES\.invoiceVoided : settled \? MONEY_LINES\.invoiceSettled : MONEY_LINES\.invoiceSent/);
  // B482 g: the settle check's line says what pressing does, never as if done.
  assert.match(page, /`This marks the \$\{moneyText\(owedMinor\(inv\), currency\)\} still owed as settled\.`/);
  assert.match(page, /title=\{`Mark \$\{number \|\| 'this invoice'\} as settled`\}/);
});

// ---------------------------------------------------------------- B482 s
test('B482 s: a one-off cost in a currency with no rate offers "Type today’s rate"; a typed rate converts it', () => {
  const none = paidInPounds(4500, 'SGD', { rates: {} }, { today: TODAY });
  assert.equal(none.noRate, true);
  assert.equal(none.problem, NO_RATE);
  assert.doesNotMatch(NO_RATE, /pounds for now/);
  const typed = paidInPounds(4500, 'SGD', { rates: {} }, { today: TODAY, typed: 1.72 });
  assert.equal(typed.poundsMinor, 2616);
  assert.equal(typed.day, TODAY);
  assert.equal(paidLine(4500, 'SGD', typed, { today: TODAY }), 'S$45 is £26.16 at the rate you typed.');
  assert.equal(typedRateOf('S$1.72'), 1.72);
  assert.equal(typedRateOf('nope'), null);
  const panel = readFileSync('src/pages/coach/financeParts.jsx', 'utf8');
  assert.match(panel, /data-action="type-rate"/);
  assert.match(panel, /Type today’s rate<\/button>/);
  assert.match(panel, /How many \$\{/);
});

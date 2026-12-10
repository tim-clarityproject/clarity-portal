// Cycle 31 (money; NEXT.md 9 Dec 23:22). Invented names only.
//   B377  a client-billed one-off for an organisation's client (Nina Price, who rows for Harbour Rowing) names Nina in
//         the Finances row, the panel and the Attached file name, and its Pause reminders is keyed by Nina, so pausing
//         it pauses no other invoice (the browser, the Needs you panel and the server's nightly round alike)
//   B375  with no rate for the client's currency, a fee or hourly rate typed in it has no pound figure: no "(your £…)",
//         and the limit check never takes C$ as £; with a rate, the pound figure is today's
//   B371  New invoice, Record an outgoing, Add client and Book a call bring a refusal into view (refusalInView.js)
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { billedToOrganisation, invoicePayerName, reminderPauseFor, reminderPauseKey } from '../../src/lib/billing/invoicePayer.js';
import { invoiceWho } from '../../src/lib/coach/financeData.js';
import { remindersPaused, sentRows } from '../../src/lib/agreements/duringAgreement.js';
import * as q from '../../src/lib/agreements/questions.js';
import { carryInto, feeInTheirs, withCarriedShape } from '../../src/lib/agreements/fromEngagement.js';
import { blankTerms } from '../../src/lib/agreements/terms.js';

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');
const HARBOUR = 'org-harbour';
const NINA = 'p-nina';
const IVO = 'p-ivo';
const ninaOwn = { id: 'i1', profile_id: NINA, organisation_id: HARBOUR, settles_to: 'client', payer_name: 'Nina Price', status: 'sent', stripe_number: 'CLARITY-14741', issued_on: '2026-12-09', due_on: '2027-01-08', total_minor: 90000, currency: 'GBP' };
const harbourForNina = { ...ninaOwn, id: 'i2', settles_to: 'organisation', payer_name: 'Harbour Rowing Club Ltd', stripe_number: 'CLARITY-14742' };
const harbourForIvo = { ...ninaOwn, id: 'i3', profile_id: IVO, settles_to: 'organisation', payer_name: 'Harbour Rowing Club Ltd', stripe_number: 'CLARITY-14743' };
const olderOrgOnly = { id: 'i4', profile_id: null, organisation_id: HARBOUR, settles_to: 'client', payer_name: '' };
const names = { org: { [HARBOUR]: 'Harbour Rowing' }, person: { [NINA]: 'Nina Price', [IVO]: 'Ivo Mensah' } };

test('B377: who an invoice is billed to', () => {
  assert.equal(billedToOrganisation(ninaOwn), false);
  assert.equal(billedToOrganisation(harbourForNina), true);
  assert.equal(billedToOrganisation(olderOrgOnly), true, 'an older row with no client is the organisation\'s');
  assert.equal(invoicePayerName(ninaOwn, { orgName: 'Harbour Rowing', clientName: 'Nina Price' }), 'Nina Price');
  assert.equal(invoicePayerName(harbourForNina, { orgName: 'Harbour Rowing', clientName: 'Nina Price' }), 'Harbour Rowing');
  assert.equal(invoicePayerName({ ...ninaOwn }, { orgName: 'Harbour Rowing' }), 'Nina Price', 'the name on it when the record isn\'t loaded');
});

test('B377: the Finances row and panel (invoiceWho) name Nina for her own invoice, Harbour Rowing for theirs', () => {
  assert.equal(invoiceWho(ninaOwn, names), 'Nina Price');
  assert.equal(invoiceWho(harbourForNina, names), 'Harbour Rowing');
  assert.equal(invoiceWho({ ...ninaOwn, organisation_id: null }, names), 'Nina Price');
  assert.equal(invoiceWho(olderOrgOnly, names), 'Harbour Rowing');
  assert.equal(invoiceWho(null, names), '');
});

test('B377: the invoice page\'s Attached file is named for its payer, as the PDF names itself', () => {
  const file = (inv) => sentRows({ invoice: inv, profile: null, orgName: 'Harbour Rowing', clientName: 'Nina Price', today: '2026-12-09' }).find((r) => r.label === 'Attached').value;
  assert.match(file(ninaOwn), /Nina Price/);
  assert.doesNotMatch(file(ninaOwn), /Harbour/);
  assert.match(file(harbourForNina), /Harbour Rowing/);
  // The client's record not loaded: the name on the invoice, never the organisation's.
  const bare = sentRows({ invoice: ninaOwn, profile: null, orgName: 'Harbour Rowing', today: '2026-12-09' }).find((r) => r.label === 'Attached').value;
  assert.match(bare, /Nina Price/);
});

test('B377: a client-billed invoice\'s pause is keyed by the client, and pausing it pauses no other invoice', () => {
  assert.deepEqual(reminderPauseKey(ninaOwn), { profile_id: NINA, organisation_id: null });
  assert.deepEqual(reminderPauseKey(harbourForNina), { profile_id: null, organisation_id: HARBOUR });
  const ninaPause = { id: 'x1', coach_id: 'c', ...reminderPauseKey(ninaOwn) };
  const harbourPause = { id: 'x2', coach_id: 'c', ...reminderPauseKey(harbourForIvo) };
  assert.equal(reminderPauseFor(ninaOwn, [ninaPause])?.id, 'x1');
  assert.equal(reminderPauseFor(harbourForNina, [ninaPause]), null, 'Nina\'s own pause never holds Harbour\'s invoice for her');
  assert.equal(reminderPauseFor(harbourForIvo, [ninaPause]), null, 'nor any other Harbour invoice');
  assert.equal(reminderPauseFor(ninaOwn, [harbourPause]), null, 'Harbour\'s pause never holds Nina\'s own invoice');
  assert.equal(reminderPauseFor(harbourForNina, [harbourPause])?.id, 'x2');
  assert.equal(remindersPaused(ninaOwn, [harbourPause]), false);
  assert.equal(remindersPaused(harbourForIvo, [harbourPause]), true);
  assert.equal(remindersPaused({ ...ninaOwn, profile_id: null, organisation_id: null }, [{ profile_id: null, organisation_id: null }]), false);
});

test('B377: the panel says "Pause reminders for Nina", and every pause is read and written through invoicePayer.js', () => {
  const parts = read('src/pages/coach/financeParts.jsx');
  assert.match(parts, /const pause = reminderPauseFor\(inv, reminderPauses\)/);
  assert.match(parts, /\.\.\.reminderPauseKey\(inv\)/);
  assert.match(parts, /label=\{`Pause reminders for \$\{firstWord\}`\}/);
  assert.equal(String(invoiceWho(ninaOwn, names)).split(/\s+/)[0], 'Nina');
  const needs = read('src/pages/coach/needsYou/panels.jsx');
  assert.match(needs, /reminderPauseFor\(inv, p\.reminderPauses\)/);
  assert.match(needs, /\.\.\.reminderPauseKey\(inv\)/);
  const server = read('api/_routes/coach-billing.js');
  assert.match(server, /const paused = Boolean\(reminderPauseFor\(inv, pauses\)\)/, 'the nightly round reads the same key');
  assert.doesNotMatch(server, /p\.organisation_id && p\.organisation_id === inv\.organisation_id/);
});

// ---------------------------------------------------------------- B375
const profile = { id: 'p1', name: 'Margaux Tremblay', time_zone: 'America/Toronto' };
const cadEng = { id: 'e1', profile_id: 'p1', kind: 'sessions', status: 'active', currency: 'CAD', default_minutes: 60, created_at: '2026-12-07T10:00:00Z' };
const monthly = () => carryInto(q.asQuestionnaire({ ...blankTerms('sessions'), startsOn: '2027-01-04', clientFirst: 'Margaux' }), { engagement: cadEng, profile, rate: null });
const perSession = () => withCarriedShape({ kind: 'retainer', currency: 'CAD', coaching: 'Leadership Sounding Board', retainer: { feeMinor: null, invoice: 'monthly', sessions: 'Up to 2 a month' }, carried: { perSession: true, minutes: 60, currency: 'CAD' } });
const hourly = () => ({ ...q.asQuestionnaire(blankTerms('hours')), currency: 'CAD', carried: { currency: 'CAD' } });

test('B375: a fee typed in C$ with no CAD rate has no pound figure and no "(your £…)"', () => {
  for (const [name, make] of [['monthly', monthly], ['per session', perSession]]) {
    const t = make();
    assert.ok(feeInTheirs(t), `${name}: the fee is asked in their currency`);
    const a = q.answer(t, 'fee', 26500, { rate: null });
    assert.equal(a.gbpMinor, null, `${name}: no pound figure without a rate`);
    const line = q.feeLine(a);
    assert.match(line, /C\$265/, line);
    assert.doesNotMatch(line, /your £/, `${name}: ${line}`);
    assert.equal(q.stepProblem('fee', a, { rate: null }), null, `${name}: the fee is still accepted`);
  }
});

test('B375: with a CAD rate the pound figure is today\'s, and the check says it', () => {
  const a = q.answer(monthly(), 'fee', 26500, { rate: 1.85 });
  assert.equal(a.gbpMinor, 14324);
  assert.match(q.feeLine(a), /\(your £143\.24\/month\)/);
  const s = q.answer(perSession(), 'fee', 26500, { rate: 1.85 });
  assert.equal(s.gbpMinor, 14324);
  assert.doesNotMatch(q.feeLine(s), /your £265/);
});

test('B375: an hourly rate typed in C$ with no rate has no pound rate; with one, today\'s', () => {
  const none = q.answer(hourly(), 'rate', 26500, { rate: null });
  assert.equal(none.gbpRateMinor, null);
  assert.equal(none.hours.rateMinor, 26500);
  assert.equal(q.stepProblem('rate', none, { rate: null }), null);
  const block = q.answer(none, 'fee', 500000, { rate: null });
  assert.equal(block.gbpMinor, null);
  assert.doesNotMatch(q.feeLine(block), /your £/);
  const some = q.answer(hourly(), 'rate', 26500, { rate: 1.85 });
  assert.equal(some.gbpRateMinor, 14324);
});

test('B375: the limit check never takes the C$ figure as pounds', () => {
  // C$ 9,000,000 a month for 6 months: too big in its own currency, refused either way.
  const big = q.answer(monthly(), 'fee', 900000000, { rate: null });
  assert.equal(q.totalFits(big), false);
  // A fee that fits in C$ with no rate is not refused because of a pound figure nobody knows.
  const ok = q.answer(monthly(), 'fee', 26500, { rate: null });
  assert.equal(q.totalFits(ok), true);
  // The Builder fills the pound figure once today's rate is read (never before).
  const builder = read('src/pages/coach/agreements/Builder.jsx');
  assert.match(builder, /hoursRateWaits/);
});

// ---------------------------------------------------------------- B371
test('B371: every J1 to J10 sheet named brings its refusal into view through the one helper', () => {
  const helper = read('src/pages/coach/refusalInView.js');
  assert.match(helper, /scrollIntoView\?\.\(\{ block: 'center'/);
  assert.match(helper, /focus\?\.\(\{ preventScroll: true \}\)/);
  for (const [file, min] of [['src/pages/coach/financeParts.jsx', 3], ['src/pages/coach/ClientPanels.jsx', 3], ['src/pages/coach/BookCall.jsx', 2], ['src/pages/coach/orgBilling/NewInvoice.jsx', 1]]) {
    const n = (read(file).match(/useRefusalInView\(problem\)/g) || []).length;
    assert.ok(n >= min, `${file}: ${n} sheets`);
  }
  // Record an outgoing: each refusal under its own box (never one line at the foot for a box at the top).
  const parts = read('src/pages/coach/financeParts.jsx');
  for (const at of ['name', 'amount', 'group', 'ends']) assert.match(parts, new RegExp(`at: '${at}'`));
});

// ---------------------------------------------------------------- B389
test('B389: the server emails a credit note to the invoice\'s own payer (by its id), and the scenario driver matches only that invoice\'s email', async () => {
  const { tellRecipient } = await import('../../src/lib/billing/refundTell.js');
  // Two scenarios' organisations share a name; the email goes to the invoice's own payer_email whatever the name says.
  const inv = { id: 'a', settles_to: 'organisation', organisation_id: 'o59', profile_id: 'p59', payer_name: 'Mallowdale Hospital Trust', payer_email: 'accounts.s59@example.com' };
  assert.equal(tellRecipient({ invoice: inv, client: { email: 'client@example.com' } }).to, 'accounts.s59@example.com');
  assert.doesNotMatch(read('api/_routes/coach-billing.js'), /from\('organisations'\)[^;]*\.eq\('name'/, 'no organisation is looked up by name');
  const { creditMailIsFor } = await import('../scenarios/drivers/next/invoice.mjs');
  const mine = { to: 'accounts.s59@example.com', subject: 'Your refund for invoice CLARITY-1011', files: ['Credit note CLARITY-1011-CN-01, Mallowdale Hospital Trust, 9 Dec 2026.pdf'] };
  const other = { to: 'accounts.s17@example.com', subject: 'Your refund for invoice CLARITY-10111', files: ['Credit note CLARITY-10111-CN-01, Mallowdale Hospital Trust, 9 Dec 2026.pdf'] };
  assert.equal(creditMailIsFor(other, { noteNumber: 'CLARITY-1011-CN-01', invoiceNumber: 'CLARITY-1011' }), false, 'another invoice whose number starts the same');
  assert.equal(creditMailIsFor(other, { invoiceNumber: 'CLARITY-1011' }), false);
  assert.equal(creditMailIsFor(mine, { noteNumber: 'CLARITY-1011-CN-01', invoiceNumber: 'CLARITY-1011' }), true);
  assert.equal(creditMailIsFor(mine, {}), false, 'with no number at all, never any email');
  const unnumbered = { subject: 'Your refund', files: ['Credit note CLARITY-CN-0041, Wren Inchcape, 9 Dec 2026.pdf'] };
  assert.equal(creditMailIsFor(unnumbered, { noteNumber: 'CLARITY-CN-0041' }), true);
  assert.equal(creditMailIsFor(unnumbered, { noteNumber: 'CLARITY-CN-0043' }), false);
});

// Cycle 33 (r2money): B410 as a panel, B428 widened to the payments export, B444 and B445 (NEXT.md 10 Dec 10:22 answers
// 2, 4, 6 and 7). The browser check is tests/coach/c33-r2money.mjs (run-suites' c33-r2money, 1280 and 390).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { clientRows, incomeLines, payerRecord } from '../../src/lib/finance/income.js';
import { yearExport } from '../../src/lib/finance/exportYear.js';
import { summaryItems } from '../../src/lib/coach/day.js';
import { needsYouItems } from '../../src/lib/agreements/duringAgreement.js';
import { buyerOfferWords } from '../../src/lib/coach/orgFacts.js';

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');

// ---------------------------------------------------------------- B410
test('B410: Mark as settled opens its check as the shared SlidePanel over the invoice, with Not now and the one button in its foot', () => {
  const page = read('src/pages/coach/orgBilling/InvoiceSent.jsx');
  assert.match(page, /data-action="mark-settled" aria-haspopup="dialog" onClick=\{openSettle\}/);
  assert.match(page, /<SlidePanel open=\{Boolean\(settling\)\} onClose=\{closeSettle\} className="cc-settle-panel"/);
  assert.match(page, /footer=\{<div className="cc-panel-foot"><TextLink onClick=\{closeSettle\}>Not now<\/TextLink><Button variant="primary" data-action="settle-yes" onClick=\{markSettled\}>Mark as settled<\/Button><\/div>\}/);
  // Never the inline reveal again: no check inside What you can do, no aria-expanded on the opener.
  assert.doesNotMatch(page, /aria-controls=\{settleCheckId\}/);
  assert.doesNotMatch(page, /\{settling \? \(\s*<div className="cc-money-check"/);
  // Settle keeps its Undo.
  assert.match(page, /onUndo: async \(\) => \{\s*const undone = await ask\('billing', 'settle_undo'/);
  // The coach's panels rise from the bottom on a phone (follow-up 17, item 5).
  assert.match(read('src/pages/coach/CoachApp.jsx'), /panels rise from the bottom as sheets/);
});

// ---------------------------------------------------------------- B428 widened
const invoices = [
  { id: 'i9', profile_id: 'p-freya', organisation_id: 'o-calder', settles_to: 'client', payer_name: 'Freya Lund', stripe_number: 'PRACTICE-0009', lines: [{ description: 'Season Ready Sprint, instalment 2 of 3' }] },
  { id: 'i50', profile_id: 'p-freya', organisation_id: 'o-calder', settles_to: 'organisation', payer_name: 'Calder Wolfe Racing', stripe_number: 'PRACTICE-0050', lines: [{ description: 'Coaching for Calder Wolfe Racing' }] },
];
const payments = [
  // As the stand-in can keep it: the payment row carries the organisation too.
  { id: 'pay9', invoice_id: 'i9', amount_minor: 41300, currency: 'GBP', landed_gbp_minor: 41300, paid_at: '2026-11-20 10:12:00', profile_id: 'p-freya', organisation_id: 'o-calder' },
  { id: 'pay50', invoice_id: 'i50', amount_minor: 90000, currency: 'GBP', landed_gbp_minor: 90000, paid_at: '2026-11-22 10:12:00' },
  { id: 'bank', amount_minor: 5000, currency: 'GBP', paid_at: '2026-11-23 10:12:00', added_by_coach: true, payer_name: 'Hollis Reed' },
];
const people = { 'p-freya': { name: 'Freya Lund', country: 'Norway' } };
const organisations = { 'o-calder': { name: 'Calder Wolfe Racing', country: 'United Kingdom' } };

test('B428: one payer rule (settles_to, then payer_name) for Money › By client and the payments export alike', () => {
  const lines = incomeLines({ payments, invoices });
  const rows = clientRows(lines, ['2026-11']);
  assert.equal(rows.find((r) => r.key === 'person:p-freya')?.pounds, 41300, 'By client: PRACTICE-0009 under Freya Lund');
  assert.equal(rows.find((r) => r.key === 'org:o-calder')?.pounds, 90000);
  const exp = yearExport({ yearLabel: 2026, startMonth: 4, today: '2026-12-10', lines, invoices, people, organisations });
  const row = (n) => exp.rows.find((r) => r[5] === n);
  assert.deepEqual(row('PRACTICE-0009').slice(2, 4), ['Freya Lund', 'Norway'], 'the export: Who and Where they live are Freya’s');
  assert.deepEqual(row('PRACTICE-0050').slice(2, 4), ['Calder Wolfe Racing', 'United Kingdom']);
  assert.equal(exp.rows.find((r) => r[2] === 'Hollis Reed')?.[3], '', 'a bank payment keeps the name typed');
  // The export reads the rule itself, so lines not yet put through incomeLines still name the payer.
  const raw = [{ kind: 'payment', day: '2026-11-20', month: '2026-11', invoice_id: 'i9', profile_id: 'p-freya', organisation_id: 'o-calder', amount_minor: 100, pounds: 100, currency: 'GBP' }];
  assert.equal(yearExport({ yearLabel: 2026, startMonth: 4, today: '2026-12-10', lines: raw, invoices, people, organisations }).rows[0][2], 'Freya Lund');
  // And the record itself: an organisation's record only for an invoice billed to it; the name on it when no record is known.
  assert.equal(payerRecord({ invoice_id: 'i9' }, invoices[0], { people: {}, organisations }).name, 'Freya Lund');
  assert.equal(payerRecord({}, invoices[1], { people, organisations }).name, 'Calder Wolfe Racing');
  const src = read('src/lib/finance/exportYear.js');
  assert.match(src, /const who = \(l\) => payerRecord\(l, inv\.get\(l\.invoice_id\), \{ people, organisations \}\);/);
  assert.doesNotMatch(src, /l\.organisation_id && organisations\[l\.organisation_id\]/);
});

// ---------------------------------------------------------------- B444
test('B444: an unwritten summary is "Write Dana’s summary", "From Tue 8 Dec", opening the write-up; a written one hasn’t been sent yet', () => {
  const now = new Date('2026-12-10T11:00:00Z');
  const clients = [{ id: 'p1', name: 'Dana Whitlock' }, { id: 'p2', name: 'Wren Hollis' }];
  const sessions = [
    { id: 's1', profile_id: 'p1', outcome: 'held', starts_at: '2026-12-08T10:00:00Z', minutes: 60, recap: '' },
    { id: 's2', profile_id: 'p2', outcome: 'held', starts_at: '2026-12-08T14:00:00Z', minutes: 60, recap: 'We talked about the board meeting.' },
  ];
  const [dana, wren] = summaryItems({ sessions, clients, now, todayKey: '2026-12-10' });
  assert.equal(dana.title, 'Write Dana’s summary');
  assert.equal(dana.line, 'From Tue 8 Dec');
  assert.equal(dana.data.write, true);
  assert.equal(dana.data.to, '/coach/sessions/s1');
  assert.equal(wren.title, 'Wren’s summary from Tue 8 Dec');
  assert.equal(wren.line, 'It hasn’t been sent yet.');
  assert.ok(!wren.data.write);
  // The row opens the write-up: Needs you hands the session page { write: true }, which lands on the summary box.
  assert.match(read('src/pages/coach/needsYou/NeedsYou.jsx'), /navigate\(i\.data\.to, i\.data\.write \? \{ state: \{ write: true \} \} : undefined\)/);
  assert.match(read('src/pages/coach/SessionPage.jsx'), /<TextBox ref=\{summaryBox\} label=\{`Summary for \$\{whom\}`\}/);
});

test('B444: the agreement change row’s second line is the clause’s name with no number', () => {
  const src = read('src/lib/agreements/duringAgreement.js');
  assert.match(src, /const title = clause \? clause\.title : r\.clause_key;/);
  assert.doesNotMatch(src, /`\$\{clause\.number\}\. \$\{clause\.title\}`/);
  const items = needsYouItems({ coachId: 'c1', today: '2026-12-10', now: Date.parse('2026-12-10T11:00:00Z'), zone: 'Europe/London',
    agreements: [{ id: 'a1', coach_id: 'c1', profile_id: 'p3', status: 'cancelled' }],
    versions: [{ id: 'v1', agreement_id: 'a1', clauses: [{ key: 'investment', number: 3, title: 'Your investment' }] }],
    changeRequests: [{ id: 'r1', coach_id: 'c1', version_id: 'v1', clause_key: 'investment', created_at: '2026-12-09 09:00:00' }],
    clients: [{ id: 'p3', name: 'Leila Haddad' }] });
  const change = items.find((i) => i.kind === 'change');
  assert.equal(change?.line, 'Your investment');
});

// ---------------------------------------------------------------- B445
test('B445: the organisation page offers "Make Owen Pryce the billing contact"', () => {
  assert.equal(buyerOfferWords('Owen Pryce'), 'Make Owen Pryce the billing contact');
  assert.doesNotMatch(read('src/lib/coach/orgFacts.js'), /as the buyer/);
});

// Cycle 32 (money): B392, a coach abroad marks an invoice settled today after London midnight (time-zones.md rule 12:
// the coach portal runs on the coach's own clock). Invented names only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dayIn } from '../../src/lib/time/index.js';
import { earliestSettleDay, settleDayProblem, settleFloorDay } from '../../src/lib/billing/settleByHand.js';

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');

// 01:30 in London on Thu 10 Dec is 19:30 on Wed 9 Dec in Chicago. The invoice went out at 01:00 London, so Stripe's and
// the payer's issue day is the 10th, while the coach's today is still the 9th.
const NOW = new Date('2026-12-10T01:30:00Z');
const SENT = '2026-12-10 01:00:00';
const CHICAGO = 'America/Chicago';

test('B392: a Chicago coach at 01:30 London can mark it settled today, on their own clock', () => {
  const today = dayIn(CHICAGO, NOW);
  assert.equal(today, '2026-12-09');
  const issuedOn = dayIn('Europe/London', NOW);
  assert.equal(issuedOn, '2026-12-10');
  assert.equal(settleDayProblem(today, { today, issuedOn, sentAt: SENT, zone: CHICAGO }), null);
  assert.equal(earliestSettleDay(issuedOn, today, { sentAt: SENT, zone: CHICAGO }), '2026-12-09');
  // The day before it went out on the coach's clock is still refused.
  assert.equal(settleDayProblem('2026-12-08', { today, issuedOn, sentAt: SENT, zone: CHICAGO }), 'Pick a day from when the invoice was sent.');
  // Tomorrow on the coach's clock is refused as before.
  assert.equal(settleDayProblem('2026-12-10', { today, issuedOn, sentAt: SENT, zone: CHICAGO }), 'Pick today or a day before it.');
});

test('B392: with no sent moment, the coach\'s today still counts as the floor at most', () => {
  assert.equal(settleFloorDay({ issuedOn: '2026-12-10', today: '2026-12-09' }), '2026-12-09');
  assert.equal(settleDayProblem('2026-12-09', { today: '2026-12-09', issuedOn: '2026-12-10' }), null);
});

test('B392: a London coach keeps the issue day as the floor', () => {
  const today = '2026-12-10';
  assert.equal(settleFloorDay({ issuedOn: '2026-12-08', sentAt: '2026-12-08 10:00:00', zone: 'Europe/London', today }), '2026-12-08');
  assert.equal(settleDayProblem('2026-12-07', { today, issuedOn: '2026-12-08', sentAt: '2026-12-08 10:00:00', zone: 'Europe/London' }), 'Pick a day from when the invoice was sent.');
  assert.equal(settleDayProblem('2026-12-08', { today, issuedOn: '2026-12-08', sentAt: '2026-12-08 10:00:00', zone: 'Europe/London' }), null);
});

test('B392: a Tokyo coach can still pick the London issue day', () => {
  // Sent 23:00 London on the 9th is 08:00 on the 10th in Tokyo; the earlier of the two is the floor.
  assert.equal(settleFloorDay({ issuedOn: '2026-12-09', sentAt: '2026-12-09T23:00:00Z', zone: 'Asia/Tokyo', today: '2026-12-10' }), '2026-12-09');
});

test('B392: the server and the page both give the sent moment and the coach\'s zone', () => {
  assert.match(read('api/_routes/coach-billing.js'), /settleDayProblem\(paidOn, \{ today: coachToday, issuedOn: inv\.issued_on \|\| null, sentAt: inv\.sent_at \|\| null, zone: coachZone \}\)/);
  const page = read('src/pages/coach/orgBilling/InvoiceSent.jsx');
  assert.match(page, /settleDayProblem\(day, \{ today, issuedOn: inv\.issued_on \|\| null, sentAt: inv\.sent_at \|\| null, zone \}\)/);
  assert.match(page, /earliestSettleDay\(inv\.issued_on, today, \{ sentAt: inv\.sent_at \|\| null, zone \}\)/);
});

// C31-SUITES (cycle2-bugs, cycle5-money-needs): Edit on a draft sent a null for the empty line kept ready at the foot
// (invoicing 0035), so the server refused every edit. The ready line is never sent, and a null is refused calmly.
test('Edit on a one-off draft sends only the lines typed, never the ready line', async () => {
  const { draftForm, editLinesFor, typedInvoiceLines, withReadyLine } = await import('../../src/lib/coach/financeData.js');
  const { cleanEditLines } = await import('../../src/lib/billing/invoiceLines.js');
  const inv = { id: 'i1', kind: 'one_off', status: 'draft', currency: 'GBP', total_minor: 60000, terms_days: 30,
    lines: [{ description: 'Team workshop', quantity: 1, unit_amount: 60000, amount: 60000, what_for: 'Team workshop' }] };
  let k = 1;
  const f = withReadyLine({ ...draftForm(inv), currencyPicked: true }, () => `l${++k}`, 20);
  assert.equal(f.lines.length, 2, 'one empty line ready at the foot');
  const typed = typedInvoiceLines(f.lines, f.currency);
  const lines = editLinesFor(f.lines, typed, { lockedBy: f.lockedBy });
  assert.equal(lines.length, 1);
  assert.ok(lines.every(Boolean));
  const kept = cleanEditLines(lines, 'Team workshop and workbooks', inv.lines);
  assert.equal(kept[0].what_for, 'Team workshop and workbooks');
  assert.equal(kept[0].amount, 60000);
  assert.equal(cleanEditLines([lines[0], null], 'x', inv.lines), null);
});

test('Edit on an engagement draft keeps the agreed line and adds the typed one, the ready line left out', async () => {
  const { draftForm, editLinesFor, typedInvoiceLines, withReadyLine } = await import('../../src/lib/coach/financeData.js');
  const { cleanEditLines } = await import('../../src/lib/billing/invoiceLines.js');
  const inv = { id: 'i2', kind: 'one_off', engagement_id: 'e1', status: 'draft', currency: 'GBP', total_minor: 30000, terms_days: 14,
    lines: [{ description: 'Coaching session', quantity: 2, unit_amount: 15000, amount: 30000, what_for: 'December coaching' }] };
  let k = 1;
  const next = () => `l${++k}`;
  let f = withReadyLine({ ...draftForm(inv), currencyPicked: true }, next, 20);
  f = withReadyLine({ ...f, lines: f.lines.map((l, i) => (i === 1 ? { ...l, description: 'Room hire', price: '40' } : l)) }, next, 20);
  assert.equal(f.lines.length, 3, 'a new ready line after the typed one');
  const typed = typedInvoiceLines(f.lines, f.currency);
  assert.equal(typed.problem, null);
  const lines = editLinesFor(f.lines, typed, { lockedBy: f.lockedBy });
  assert.equal(lines.length, 2);
  const kept = cleanEditLines(lines, 'December coaching, two sessions', inv.lines, { locked: true });
  assert.ok(kept, 'the server keeps it');
  assert.equal(kept.reduce((s, l) => s + l.amount, 0), 34000);
});

// C31-SUITES (cycle5-money B72): a part paid invoice opened from Finances › Invoices (the reminder panel since B216)
// keeps B71 and B72's facts: the whole amount, Amount paid and Amount due, as Stripe's Amount paid and Amount remaining.
test('the reminder panel of a part paid invoice says the amount, what was paid and what is due', () => {
  const src = read('src/pages/coach/financeParts.jsx');
  const at = src.indexOf('// A sent invoice (overdue or not, B144)');
  assert.ok(at > 0);
  const panel = src.slice(at);
  assert.match(panel, /Number\(inv\.paid_minor\) > 0 \|\| Number\(inv\.lowered_minor\) > 0 \?/);
  assert.match(panel, /<FigRow title="Amount paid" value=\{moneyWords\(Number\(inv\.paid_minor\)/);
  assert.match(panel, /<FigRow title="Amount due" value=\{moneyWords\(owedMinor\(inv\)/);
});

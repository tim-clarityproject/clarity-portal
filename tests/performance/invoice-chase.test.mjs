// B144 (NEXT.md 8 Dec 15:22 §3.7): every sent invoice gets Send a reminder, as Stripe's invoice page has; Send it again
// only where it works; a reminder before the due day says "is due on". Browser: tests/coach/c8-money.mjs part B144.
import test from 'node:test';
import assert from 'node:assert/strict';
import { chaseActions } from '../../src/lib/billing/invoiceChase.js';
import { chaseChoice } from '../../src/lib/billing/money.js';
import { invoiceReminderEmail } from '../../src/lib/email/billingEmails.js';
import { askedFor } from '../../api/_routes/coach-billing.js';

const ID = '7d4f9a2e-3b1c-4e8a-9f6d-2a5b8c7e1f03';
const sent = { id: ID, status: 'sent', kind: 'instalment', hosted_url: 'https://invoice.stripe.com/i/acct_x/test_y', payer_email: 'chloe.martin@example.com' };

test('Send a reminder on every sent invoice with Stripe’s page; Send it again only for a kept organisation PDF', () => {
  assert.deepEqual(chaseActions(sent), { remind: true, sendAgain: false });
  assert.deepEqual(chaseActions({ ...sent, kind: 'one_off' }), { remind: true, sendAgain: false });
  assert.deepEqual(chaseActions({ ...sent, kind: 'org_hours', pdf_path: 'u/finances/invoices/x.pdf' }), { remind: true, sendAgain: true });
  assert.deepEqual(chaseActions({ ...sent, kind: 'org_hours' }), { remind: true, sendAgain: false });
  // Settled, voided, imported from Stripe, waiting on a Mark as settled, no page or no address: nothing to chase.
  assert.deepEqual(chaseActions(sent, { settled: true }), { remind: false, sendAgain: false });
  assert.deepEqual(chaseActions(sent, { voided: true }), { remind: false, sendAgain: false });
  assert.deepEqual(chaseActions(sent, { imported: true }), { remind: false, sendAgain: false });
  assert.deepEqual(chaseActions(sent, { waiting: true }), { remind: false, sendAgain: false });
  assert.equal(chaseActions({ ...sent, hosted_url: null }).remind, false);
  assert.equal(chaseActions({ ...sent, payer_email: '' }).remind, false);
  assert.equal(chaseActions({ ...sent, status: 'draft' }).remind, false);
});

test('a reminder pressed before one is due sends the first one; after that, the newest one sent again (B282, never a harsher one)', () => {
  assert.deepEqual(chaseChoice([], 0), { draft: 3 });
  assert.deepEqual(chaseChoice([{ id: 'a', stage: 3, sent_at: '2026-12-09T15:28:00Z' }], 4), { resendId: 'a' });
  assert.deepEqual(chaseChoice([{ id: 'a', stage: 3, sent_at: '2026-12-09T15:28:00Z' }], 7), { draft: 7 });
});

test('the server takes anyTime only with an invoice', () => {
  assert.deepEqual(askedFor({ kind: 'send_reminder', invoiceId: ID, anyTime: true }), { kind: 'send_reminder', id: ID, owedBy: true, anyTime: true });
  assert.deepEqual(askedFor({ kind: 'send_reminder', invoiceId: ID }), { kind: 'send_reminder', id: ID, owedBy: true });
  assert.equal(askedFor({ kind: 'send_reminder', reminderId: ID, anyTime: true }).anyTime, undefined);
});

test('before its due day the first reminder says "is due on", with Stripe’s link', () => {
  const base = { stage: 3, firstName: 'Chloe', number: 'PRACTICE-0036', amountWords: '£1,746.66', dueDayWords: 'Tue 22 Dec', coachFirst: 'Alex', settleLink: sent.hosted_url };
  const early = invoiceReminderEmail({ ...base, daysOverdue: 0, beforeDue: true });
  assert.equal(early.subject, 'A reminder about invoice PRACTICE-0036, due on Tue 22 Dec');
  const words = early.blocks.map((b) => b?.text || b?.label || '').join(' | ');
  assert.match(words, /Invoice PRACTICE-0036 for £1,746\.66 is due on Tue 22 Dec\./);
  assert.doesNotMatch(words, /was due|overdue/);
  assert.equal(early.blocks.find((b) => b?.type === 'button').href, sent.hosted_url);
  // After the due day the approved words stay.
  const late = invoiceReminderEmail({ ...base, daysOverdue: 4 });
  assert.equal(late.subject, 'Invoice PRACTICE-0036 was due on Tue 22 Dec');
});

// Sweep slice 4 (cycle 23, D-3): the stand-in's billing answers Send a reminder now as the route does, passing anyTime on,
// so the reminder before the due day can be walked on the stand-in (it answered "No reminder is due" before).
test('the stand-in answers Send a reminder now with the route’s own code (answerSendReminder)', async () => {
  const { readFile } = await import('node:fs/promises');
  const route = await readFile(new URL('../../api/_routes/coach-billing.js', import.meta.url), 'utf8');
  const standIn = await readFile(new URL('../coach/billing-standin.mjs', import.meta.url), 'utf8');
  assert.match(route, /draftOwedReminder\(asked\.id, \{ anyTime: asked\.anyTime === true \}\)/);
  assert.match(route, /await answerSendReminder\(b, asked,/);
  assert.match(standIn, /await answerSendReminder\(b, asked,/);
});

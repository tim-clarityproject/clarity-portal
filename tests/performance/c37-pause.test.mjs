// Cycle 37, helper "pause": B490's remainder (the paused card's "Email Alex", the Pause check's who-can-book line),
// B501 (paused reminders promise nothing) and B503 (Book a call and Edit the call say a client's pause).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { reminderLines } from '../../src/lib/coach/financeData.js';
import { pausedEmailWords, pausedMailto } from '../../src/lib/coaching/pausedBooking.js';
import { pauseBookingSay } from '../../src/content/pageLines/coach.js';
import { bookPausedLine, clientPauseOf } from '../../src/lib/coach/clientPause.js';

const src = (f) => readFileSync(new URL(`../../${f}`, import.meta.url), 'utf8');

// ---- B501
const invoice = { id: 'm1', status: 'sent', due_on: '2027-01-09' };
const TODAY = '2026-12-10';

test('B501: off, a sent invoice with none sent promises its first reminder', () => {
  const r = reminderLines({ invoice, reminders: [], today: TODAY });
  assert.deepEqual(r.lines, ['None sent yet. The first goes on Tue 12 Jan 2027.']);
  assert.equal(r.count, '0 of 3');
});

test('B501: paused with none sent, the line is "Reminders are paused." alone, with no count', () => {
  const r = reminderLines({ invoice, reminders: [], today: TODAY, paused: true });
  assert.deepEqual(r.lines, ['Reminders are paused.']);
  assert.equal(r.count, null, 'no bare "0 of 3"');
  assert.equal(r.paused, true);
  assert.doesNotMatch(r.lines.join(' '), /goes on|ready to send|None sent/);
});

test('B501: paused after some have gone, they stay said and counted, and nothing more is promised', () => {
  const overdue = { id: 'm2', status: 'sent', due_on: '2026-11-20' };
  const reminders = [
    { id: 'a', invoice_id: 'm2', stage: 3, sent_at: '2026-11-23T09:00:00' },
    { id: 'b', invoice_id: 'm2', stage: 7, sent_at: null },
  ];
  const on = reminderLines({ invoice: overdue, reminders, today: TODAY });
  assert.match(on.lines[0], /ready to send/);
  const r = reminderLines({ invoice: overdue, reminders, today: TODAY, paused: true });
  assert.deepEqual(r.lines, ['Sent Mon 23 Nov. Reminders are paused.']);
  assert.equal(r.count, '1 of 3');
  assert.equal(r.waiting?.id, 'b', 'Send a reminder now still sends the drafted one by hand');
});

test('B501: the panel and the invoice page pass the pause through', () => {
  assert.match(src('src/pages/coach/financeParts.jsx'), /reminderLines\(\{[^}]*paused: Boolean\(pause\)/);
  const page = src('src/pages/coach/orgBilling/InvoiceSent.jsx');
  assert.match(page, /reminderPauseFor\(inv, p\.reminderPauses/);
  assert.match(page, /'Reminders are paused\.'/);
});

// ---- B490's remainder
test('B490: the paused card offers "Email Alex", a message to the coach', () => {
  assert.equal(pausedEmailWords('Alex Morgan'), 'Email Alex');
  assert.equal(pausedEmailWords(''), 'Email your coach');
  const open = pausedMailto('alex@example.com', { coach: 'Alex Morgan', today: TODAY });
  assert.match(open, /^mailto:alex@example\.com\?subject=My%20coaching&body=/);
  assert.match(decodeURIComponent(open), /Hi Alex, I’d like a session while my coaching is paused\. Could we find a time\?/);
  const until = decodeURIComponent(pausedMailto('alex@example.com', { to: '2027-01-15', coach: 'Alex', today: TODAY }));
  assert.match(until, /before Fri 15 Jan 2027, while my coaching is paused/);
  assert.equal(pausedMailto('not an address', { coach: 'Alex' }), null);
  const card = src('src/pages/coaching/CoachingSessions.jsx');
  assert.match(card, /pausedEmailWords\(coachName\)/);
  assert.equal((card.match(/\(!mode \|\| pausedCard\) &&/g) || []).length, 2, 'the sessions keep Move and Cancel beside the paused card');
  const link = src('src/pages/oneClick/OneClickPage.jsx');
  assert.equal((link.match(/pausedEmailWords\(coachFirst\)/g) || []).length, 2, 'the booking link and an open-ended move');
});

test('B490: the Pause check says who can still book', () => {
  assert.equal(pauseBookingSay('Chloe'), 'Chloe can’t book sessions during the pause; you still can.');
  assert.match(src('src/pages/coach/agreements/agreementPanels.jsx'), /a\.profile_id && first \? pauseBookingSay\(first\)/);
});

// ---- B503
const ava = 'c-ava';
const agreement = (o) => ({ id: 'a1', profile_id: ava, kind: 'coaching', status: 'signed', paused_from: null, paused_to: null, ...o });

test('B503: an open-ended pause reads "paused from", naming the client again (no pronoun)', () => {
  const pause = clientPauseOf({ agreements: [agreement({ paused_from: '2026-10-05' })], clientId: ava, today: TODAY });
  assert.deepEqual(pause, { from: '2026-10-05', to: null });
  assert.equal(bookPausedLine({ name: 'Ava Lindqvist', pause, today: TODAY }), 'Ava’s coaching is paused from Mon 5 Oct. You can still book Ava.');
});

test('B503: a running pause with an end reads "paused until", the year outside this one', () => {
  const pause = clientPauseOf({ agreements: [agreement({ paused_from: '2026-12-01', paused_to: '2027-01-15' })], clientId: ava, today: TODAY });
  assert.equal(bookPausedLine({ name: 'Ava Lindqvist', pause, today: TODAY }), 'Ava’s coaching is paused until Fri 15 Jan 2027. You can still book Ava.');
});

test('B503: a pause still to come names both days; an ended one, another client or an unsigned one, nothing', () => {
  const coming = clientPauseOf({ agreements: [agreement({ paused_from: '2026-12-14', paused_to: '2027-01-15' })], clientId: ava, today: TODAY });
  assert.equal(bookPausedLine({ name: 'Ava', pause: coming, today: TODAY }), 'Ava’s coaching is paused from Mon 14 Dec until Fri 15 Jan 2027. You can still book Ava.');
  assert.equal(clientPauseOf({ agreements: [agreement({ paused_from: '2026-11-01', paused_to: '2026-11-30' })], clientId: ava, today: TODAY }), null);
  assert.equal(clientPauseOf({ agreements: [agreement({ paused_from: '2026-10-05' })], clientId: 'someone-else', today: TODAY }), null);
  assert.equal(clientPauseOf({ agreements: [agreement({ paused_from: '2026-10-05', status: 'sent' })], clientId: ava, today: TODAY }), null);
  assert.equal(bookPausedLine({ name: 'Ava', pause: null, today: TODAY }), null);
  assert.equal(bookPausedLine({ name: 'James', pause: { from: '2026-10-05', to: null }, today: TODAY }), 'James’ coaching is paused from Mon 5 Oct. You can still book James.');
});

test('B503: Book a call and Edit the call both say it', () => {
  assert.match(src('src/pages/coach/BookCall.jsx'), /data-line="client-paused"/);
  assert.match(src('src/pages/coach/calendarPanels.jsx'), /data-line="client-paused"/);
});

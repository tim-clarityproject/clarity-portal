// Cycle 5, round 2 (the sweep's slice 0): B84, B85, B86, B92b, B93, B94, B95 and B106, the rules behind them.
// The browser and stand-in proof is tests/coach/r2-sweep-coach.mjs (tests/suites/run-suites.mjs, 'r2-sweep-coach'), and
// the database's is supabase/125_link_notices_and_top_ups_test.sql.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { LINK_PURPOSES, linkPurposeFor } from '../../src/lib/coach/calendar.js';
import { bookedCallIds, linkCallWords, noticeOwned } from '../../src/lib/coach/sessionNotice.js';
import { invoiceEmail, invoiceForWords } from '../../src/lib/email/linkEmails.js';
import { invoiceReminderEmail } from '../../src/lib/email/billingEmails.js';
import { orgInvoiceEmail } from '../../src/lib/email/agreementEmails.js';
import { renderEmail } from '../../src/lib/email/template.js';
import { hasPaymentDetails } from '../../src/lib/pdf/docs/invoice.js';
import { hoursState } from '../../src/lib/agreements/duringAgreement.js';
import { topUp, waitingLine, waitingNote } from '../../src/lib/agreements/hours.js';
import { hoursView } from '../../src/lib/coaching/clientMoney.js';

const read = (f) => readFileSync(new URL(`../../${f}`, import.meta.url), 'utf8');
const words = (doc) => renderEmail(doc).text.split('\n----\n')[0];

test('B84: a single-use link offers a Discovery call, first, and starts on it for anyone outside; Extra session for a client', () => {
  assert.equal(LINK_PURPOSES[0].label, 'Discovery call');
  assert.equal(LINK_PURPOSES[0].callName, 'Discovery call');
  assert.equal(linkPurposeFor(null).value, 'discovery', 'Settings › Single-use links');
  assert.equal(linkPurposeFor({ forName: 'Amelia Hart', forEmail: 'amelia@example.invalid', purpose: 'discovery' }).value, 'discovery', "a lead's Booking link");
  assert.equal(linkPurposeFor({ forName: 'Someone', profileId: null }).value, 'discovery', 'Book a call › someone else › a link instead');
  assert.equal(linkPurposeFor({ forName: 'Sam Carter', profileId: 'p1' }).value, 'extra', 'a client');
  // The lead's Booking link opens the link panel itself, with the lead's name and email (no retyping, as Calendly).
  const lead = read('src/pages/coach/LeadPage.jsx');
  assert.match(lead, /navigate\('\/coach\/calendar', \{ state: \{ link: \{ forName: (?:lead\.name|bookName), forEmail: lead\.email \|\| '', purpose: 'discovery'(?:, leadId: lead\.id)? \} \} \}\)/); // B340 (cycle 30) adds the lead's id
  assert.match(read('src/pages/coach/BookCall.jsx'), /forEmail: d\.forEmail \|\| null/);
  assert.match(read('src/pages/coach/BookingPublic.jsx'), /if \(p\.data\?\.for_email\) setEmail\(p\.data\.for_email\)/);
});

test('B85: the booked page says the time once (no second, hidden copy of it)', () => {
  const src = read('src/pages/coach/BookingPublic.jsx');
  assert.doesNotMatch(src, /You’re booked for \{bookedWhenWords/);
  assert.match(src, /<div role="status"><PageOpening title=\{BOOKING\.bookedTitle\}/);
});

test('B86: a call booked through a link or a booking page is the server’s, whatever its kind; the coach’s own call is not', () => {
  const bookings = [
    { item_id: 'i1', source: 'link' }, { item_id: 'i2', source: 'page' }, { item_id: 'i3', source: 'client' }, { item_id: null, source: 'link' },
  ];
  const ids = bookedCallIds(bookings);
  assert.deepEqual([...ids].sort(), ['i1', 'i2']);
  assert.equal(noticeOwned({ kind: 'other' }), false, 'a plain other call stays the browser’s');
  const sync = read('src/pages/coach/calSync.jsx');
  assert.match(sync, /booked\.has\(item\.id\)/, 'the Google and Zoom rounds leave a booked call to the server');
  const sql = read('supabase/migrations/125_link_notices_and_top_ups.sql');
  assert.match(sql, /b\.source in \('link', 'page'\)/);
  assert.match(sql, /set_config\('clarity\.booking_item', v_item::text, true\)/);
  assert.match(sql, /lower\(btrim\(l\.purpose\)\) = 'discovery call'/);
  assert.match(sql, /select public\.record_migration\(125, '125_link_notices_and_top_ups'\);\s*$/);
  // The server names it as the link does ("Sponsor call").
  assert.match(read('api/_sessionNotices.js'), /callName: callType\?\.name \|\| linkCallWords\(link\?\.call_name \|\| link\?\.purpose \|\| ''\)/);
  assert.deepEqual(['Sponsor call', 'Call', 'Discovery call', 'Board prep for Q1'].map(linkCallWords), ['sponsor call', 'call', 'Discovery call', 'Board prep for Q1']);
});

test('B94: a top-up invoice’s email is for the hours, never the month', () => {
  const t = { hours: { work: 'Restructure support', blockMinor: 200000, rateMinor: 15000 } };
  const inv = { kind: 'top_up', issued_on: '2026-12-08', lines: topUp(t).lines };
  assert.equal(invoiceForWords(inv), 'another block of 13 hours 20 minutes of coaching');
  assert.equal(invoiceForWords({ kind: 'top_up', issued_on: '2026-12-08', lines: [] }), 'another block of coaching hours');
  assert.equal(invoiceForWords({ kind: 'monthly', issued_on: '2026-12-08' }), 'December’s coaching', 'an agreement’s month is kept');
  const text = words(invoiceEmail({ firstName: 'Rhys', forWords: invoiceForWords(inv), number: 'CLARITY-10762', amountWords: '£2,000', dueDayWords: 'Tue 22 Dec', coachFirst: 'Alex', settleLink: 'https://invoice.stripe.com/i/x' }));
  assert.match(text, /Here’s your invoice for another block of 13 hours 20 minutes of coaching\./);
  assert.doesNotMatch(text, /December/);
});

test('B95: the 3-day reminder’s subject says when it was due, never "is now due"', () => {
  const e = invoiceReminderEmail({ stage: 3, firstName: 'Chloe', number: 'PRACTICE-0036', amountWords: '£600', dueDayWords: 'Fri 4 Dec', coachFirst: 'Alex', settleLink: 'https://invoice.stripe.com/i/x', daysOverdue: 4 });
  assert.equal(e.subject, 'Invoice PRACTICE-0036 was due on Fri 4 Dec');
  assert.doesNotMatch(e.subject, /now due/);
});

test('B92b: an organisation’s invoice email names bank details only when its PDF has them', () => {
  const base = { coachFirst: 'Alex', number: 'CLARITY-10903', amountWords: 'US$150', dueWords: 'Thu 7 Jan 2027', orgName: 'Iowa Rowing Association', fileName: 'x.pdf' };
  const withBank = words(orgInvoiceEmail({ ...base, payment: true }));
  assert.match(withBank, /bank transfer to the details on the invoice/);
  const noBank = renderEmail(orgInvoiceEmail({ ...base, payment: false, settleLink: 'https://invoice.stripe.com/i/acct/inv' }));
  assert.doesNotMatch(noBank.text, /details on the invoice/);
  assert.match(noBank.text, /It can be settled by card or bank transfer on Stripe’s secure page\./);
  assert.match(noBank.html, /href="https:\/\/invoice\.stripe\.com\/i\/acct\/inv"/);
  const nothing = words(orgInvoiceEmail({ ...base, payment: false, settleLink: null }));
  assert.match(nothing, /Reply to this email and I’ll send the details for settling it\./);
  // The PDF's own test: the organisation's transfer account, else the business's from Settings, Business.
  assert.equal(hasPaymentDetails(null, {}), false);
  assert.equal(hasPaymentDetails({ accountNumber: '12345678', sortCode: '04-00-04' }, {}), true);
  assert.equal(hasPaymentDetails(null, { bank_sort_code: '04-00-04', bank_account_number: '12345678' }), true);
  const send = read('api/_routes/coach-billing.js');
  assert.match(send, /payment: pdf\.payment !== false, settleLink: fin\?\.hosted_invoice_url \|\| null/);
});

test('B93: Extend puts the new end on the page at once', () => {
  assert.match(read('src/pages/coach/agreements/agreementPanels.jsx'), /noteRows\(userId, \[\['agreements', \{ \.\.\.a, ends_on: ans\?\.endsOn \|\| to \}\]\]\)/);
});

test('B106: a sent top-up adds its hours only once it’s settled, and is said apart meanwhile', () => {
  const agreement = { id: 'a1', engagement_id: 'e1' };
  const terms = { hours: { blockMinor: 200000, rateMinor: 15000 } };
  const entries = [{ engagement_id: 'e1', started_at: '2026-12-01T09:00:00Z', ended_at: '2026-12-01T20:26:00Z' }];
  const sent = [{ agreement_id: 'a1', kind: 'top_up', status: 'sent', stripe_number: 'CLARITY-10762', created_at: '2026-12-08T10:00:00Z' }];
  const h = hoursState({ agreement, terms, entries, invoices: sent });
  assert.deepEqual([h.block, h.used, h.waiting, h.waitingNumber, h.topUps], [800, 686, 800, 'CLARITY-10762', 0]);
  assert.equal(waitingLine(h.waiting, h.waitingNumber), 'Another 13 hours 20 minutes are added once invoice CLARITY-10762 is settled.');
  assert.equal(waitingLine(60, ''), 'Another 1 hour is added once the top-up invoice is settled.');
  assert.equal(waitingLine(0, 'X'), '');
  // The coach's hours page says what's left once (the figure above says what's used), then the waiting hours.
  assert.equal(waitingNote(h.used, h.block, h.waiting, h.waitingNumber), '1 hour 54 minutes left. Another 13 hours 20 minutes are added once invoice CLARITY-10762 is settled.');
  assert.equal(waitingNote(900, 800, 800, 'CLARITY-10762'), '1 hour 40 minutes over the block. Another 13 hours 20 minutes are added once invoice CLARITY-10762 is settled.');
  const paid = hoursState({ agreement, terms, entries, invoices: [{ ...sent[0], status: 'paid' }] });
  assert.deepEqual([paid.block, paid.waiting, paid.topUps], [1600, 0, 1]);
  const voided = hoursState({ agreement, terms, entries, invoices: [{ ...sent[0], status: 'void' }] });
  assert.deepEqual([voided.block, voided.waiting], [800, 0]);
  // The client's view (125's my_hours): the block without it, the waiting line beside it.
  const v = hoursView({ agreement_id: 'a1', block_minutes: 800, used_minutes: 686, waiting_minutes: 800, waiting_number: 'CLARITY-10762', entries: [] }, '2026-12-08');
  assert.equal(v.line, '11 hours 26 minutes used of 13 hours 20 minutes, 1 hour 54 minutes left.');
  assert.equal(v.waiting, 'Another 13 hours 20 minutes are added once invoice CLARITY-10762 is settled.');
  assert.equal(hoursView({ agreement_id: 'a1', block_minutes: 800, used_minutes: 0, entries: [] }, '2026-12-08').waiting, '');
  assert.match(read('docs/rules/agreements.md'), /\*\*My hours\*\* counts each top-up once its invoice is settled/);
});

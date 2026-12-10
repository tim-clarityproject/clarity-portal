// Cycle 29, helper "agree" (NEXT.md 9 Dec 18:22 item 4).
// B286: the coach cancels one person's place at a workshop (Eventbrite's attendee cancel), with "Email [name] to say
//       their place is cancelled" ticked by default (as Void's "Tell [client]…"); 173 queues one notice for that
//       person only, after the page's Undo; the server tells them through the one email template, live site only.
// The reminder log (174): every reminder send's time is kept, as Stripe's activity log: "Sent 3 times: Wed 9 Dec
//       15:28, …" on the invoice page and the agreement page.
// Browser: tests/agree/c29-agree.mjs. SQL: supabase/173_workshop_place_cancel_test.sql, 174_reminder_send_log_test.sql.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { setShownZone } from '../../src/lib/time/index.js';
import { reminderLog } from '../../src/lib/coach/financeData.js';
import { inviteJobs } from '../../src/lib/coach/inviteNotice.js';
import { workshopNoticeEmail } from '../../src/lib/email/emails.js';
import { CANCEL_PLACE, cancelPlaceRow, cancelPlaceTitle, tellPlaceWords } from '../../src/lib/coach/workshopAttendees.js';

const read = (f) => readFileSync(new URL(`../../${f}`, import.meta.url), 'utf8');

test('B286: the words of Cancel their place, ticked by default', () => {
  assert.equal(CANCEL_PLACE, 'Cancel their place');
  assert.equal(cancelPlaceTitle({ name: 'Kwame Mensah' }), 'Cancel Kwame Mensah’s place?');
  assert.equal(cancelPlaceTitle({ name: 'Lena Fours' }), 'Cancel Lena Fours’ place?');
  assert.equal(cancelPlaceRow({ name: 'Kwame Mensah', status: 'registered' }, { title: 'Season-start leadership morning' }), 'Kwame comes off the list for Season-start leadership morning.');
  assert.equal(cancelPlaceRow({ name: 'Kwame Mensah', status: 'waiting' }, { title: 'Season-start leadership morning' }), 'Kwame comes off the waiting list for Season-start leadership morning.');
  assert.equal(tellPlaceWords({ name: 'Kwame Mensah' }), 'Email Kwame to say their place is cancelled');
  const page = read('src/pages/coach/WorkshopPage.jsx');
  assert.match(page, /const \[tellPlace, setTellPlace\] = useState\(true\)/, 'the tick starts ticked');
  assert.match(page, /setTellPlace\(true\); setCancelling\(person\.id\)/, 'and is ticked again each time it opens');
});

test('B286: a place_cancelled notice tells that one person, never the workshop\'s cancel', () => {
  const jobs = inviteJobs([
    { id: 'n1', coach_id: 'c', workshop_id: 'w', attendee_id: 'a1', what: 'place_cancelled', created_at: '2026-12-09T15:00:00Z' },
    { id: 'n2', coach_id: 'c', workshop_id: 'w', attendee_id: 'a2', what: 'registered', created_at: '2026-12-09T15:00:01Z' },
  ]);
  assert.equal(jobs.length, 1);
  assert.equal(jobs[0].cancelled, null);
  assert.equal(jobs[0].people.get('a1'), 'cancelled');
  assert.equal(jobs[0].people.get('a2'), 'registered');
  const api = read('api/_inviteNotices.js');
  assert.match(api, /if \(what === 'cancelled'\) \{\s*if \(await tellOne\(\{ coach, w, a, kind: 'place_cancelled' \}\)\)/);
});

test('B286: the email says their place is cancelled, the workshop going ahead, with the calendar cancel', () => {
  const doc = workshopNoticeEmail({ kind: 'place_cancelled', title: 'Season-start leadership morning', at: '2027-01-14T09:30:00Z', endsAt: '2027-01-14T12:30:00Z', zone: 'Europe/London', invite: 'attached', cancelLink: 'https://example.com/x' });
  assert.equal(doc.subject, 'Your place at Season-start leadership morning is cancelled');
  const text = JSON.stringify(doc.blocks);
  assert.match(text, /Your place at Season-start leadership morning on Thu 14 Jan 2027 is cancelled\./);
  assert.match(text, /If you think this is a mistake, reply to this email\./);
  assert.match(text, /The cancellation is attached, so it comes out of your calendar\./);
  assert.doesNotMatch(text, /Cancel my place|Add to Google/);
});

test('B286: 173 queues only with the tick, after the Undo, and an Undo says nothing', () => {
  const sql = read('supabase/migrations/173_workshop_place_cancel.sql');
  assert.match(sql, /new\.tell_cancelled is true and new\.coach_cancelled_at is not null/);
  assert.match(sql, /'place_cancelled', w\.id, new\.id, now\(\) \+ interval '15 seconds'/);
  assert.match(sql, /delete from public\.coach_invite_notices n\s+where n\.attendee_id = new\.id and n\.what = 'place_cancelled'/);
  assert.match(sql, /select public\.record_migration\(173, '173_workshop_place_cancel'\);\s*$/);
});

test('the reminder log: every send, oldest first, on the coach\'s own clock', () => {
  setShownZone('Europe/London');
  const rows = [
    { id: 'r1', stage: 3, sent_at: '2026-12-10T09:02:00Z', sends: ['2026-12-09T15:28:00Z', '2026-12-10T09:02:00Z'] },
    { id: 'r2', stage: 7, sent_at: '2026-12-11T10:15:00Z', sends: ['2026-12-11T10:15:00Z'] },
    { id: 'r3', stage: 14, sent_at: null, sends: [] },
  ];
  assert.equal(reminderLog(rows, '2026-12-11'), 'Sent 3 times: Wed 9 Dec 15:28, Thu 10 Dec 09:02, Fri 11 Dec 10:15.');
  assert.equal(reminderLog([rows[1]], '2026-12-11'), 'Sent once: Fri 11 Dec 10:15.');
  // Before 174: no sends, the one sent_at.
  assert.equal(reminderLog([{ id: 'r', sent_at: '2026-12-09T15:28:00Z' }, { id: 's', sent_at: '2026-12-10T09:02:00Z' }], '2026-12-11'), 'Sent twice: Wed 9 Dec 15:28, Thu 10 Dec 09:02.');
  assert.equal(reminderLog([{ id: 'r', sent_at: null }], '2026-12-11'), null);
  // Chicago's coach reads Chicago's clock.
  setShownZone('America/Chicago');
  assert.equal(reminderLog([rows[1]], '2026-12-11'), 'Sent once: Fri 11 Dec 04:15.');
  setShownZone('Europe/London');
});

test('the reminder log shows on the invoice page and the agreement page', () => {
  // B501 (cycle 37): the row's line is remindSub, the log or the payment link, and "Reminders are paused." while paused.
  assert.match(read('src/pages/coach/orgBilling/InvoiceSent.jsx'), /: sentLog \|\| 'With the payment link';/);
  assert.match(read('src/pages/coach/orgBilling/InvoiceSent.jsx'), /name="Send a reminder" sub=\{remindSub\}/);
  assert.match(read('src/pages/coach/agreements/AgreementPage.jsx'), /line: reminderLog\(rowsOf\(p\.state, 'agreement_reminders'\)/);
  const sql = read('supabase/migrations/174_reminder_send_log.sql');
  assert.match(sql, /new\.sends := coalesce\(old\.sends, '\{\}'\)/);
  assert.match(sql, /select public\.record_migration\(174, '174_reminder_send_log'\);\s*$/);
});

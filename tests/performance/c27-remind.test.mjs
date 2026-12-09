// Cycle 27, helper "remind" (NEXT.md 9 Dec 16:22; sweep slice 2, C18): Send a reminder now the Stripe way.
// B281: every reminder states the true days overdue (Chloe, 4 days overdue, was told "now 14 days overdue").
// B282: a press resends the current stage, never a harsher one before its day; within 24 hours of the last one it asks
//       once, "You sent Chloe a reminder at 15:28. Send another?"; a double press sends one.
// B280: the panel's reminder line is whole sentences, "None sent yet. The 3-day reminder is ready to send."
// Browser: tests/coach/c27-remind.mjs (run-suites `c27-remind`).
import test from 'node:test';
import assert from 'node:assert/strict';
import { fakeDb } from './_fakeDb.mjs';
import { answerSendReminder, billing, sendReminder } from '../../api/_routes/coach-billing.js';
import { chaseChoice, lastReminderSent, sentWithinADay, stageMayGo, RESEND_ASK_MS } from '../../src/lib/billing/money.js';
import { reminderLines, resendQuestion } from '../../src/lib/coach/financeData.js';
import { setShownZone } from '../../src/lib/time/index.js';

const COACH = { id: 'c0000000-0000-4000-8000-000000000001', display_first_name: 'Alex' };
// Chloe's invoice: due Sat 5 Dec, so Wed 9 Dec is 4 days overdue on her own (London) clock.
const INV = { id: 'i0000000-0000-4000-8000-000000000036', coach_id: COACH.id, status: 'sent', number: 1036, stripe_number: 'PRACTICE-0036', due_on: '2026-12-05', payer_zone: 'Europe/London',
  payer_email: 'chloe.martin@example.com', payer_name: 'Chloe Martin', hosted_url: 'https://invoice.stripe.com/i/acct_x/test_36', total_minor: 174666, paid_minor: 0, currency: 'GBP', settles_to: 'client' };
const ENV = { RESEND_API_KEY: 'standin', COACH_EMAIL_FROM: 'The Clarity Portal <noreply@example.invalid>' };

function practice(at) {
  const db = fakeDb({ invoices: [{ ...INV }], invoice_reminders: [], invoice_reminder_pauses: [], coaches: [COACH], client_profiles: [] });
  const clock = { value: new Date(at) };
  const sent = [];
  const fetcher = async (_url, init) => { const m = JSON.parse(init.body); sent.push({ subject: m.subject, text: String(m.text || '') }); return { ok: true, status: 200 }; };
  const b = billing({ server: db, stripe: null, coach: COACH, now: () => clock.value });
  const press = (body = {}) => answerSendReminder(b, { kind: 'send_reminder', id: INV.id, owedBy: true, anyTime: true, ...body },
    (r) => sendReminder(ENV, db, COACH, { ...r, at: clock.value }, { fetcher }));
  return { db, clock, sent, press, b };
}

test('B282: pressed again at 4 days overdue it resends the 3-day reminder, never the 7-day or 14-day one', async () => {
  const p = practice('2026-12-09T15:28:00Z');
  const first = await p.press();
  assert.equal(first.body.sent, true);
  assert.deepEqual(p.db.tables.invoice_reminders.map((r) => r.stage), [3]);
  // A minute later, a second press: the question first, nothing sent.
  p.clock.value = new Date('2026-12-09T15:29:00Z');
  const asked = await p.press();
  assert.equal(asked.status, 409);
  assert.equal(asked.body.recent, '2026-12-09T15:28:00.000Z');
  assert.equal(p.sent.length, 1, 'nothing goes before the coach says Send another');
  // Send another: the same 3-day reminder goes again, its sent time now.
  const again = await p.press({ confirmed: true });
  assert.equal(again.body.sent, true);
  assert.equal(again.body.resent, 3);
  assert.equal(p.sent.length, 2);
  assert.deepEqual(p.db.tables.invoice_reminders.map((r) => [r.stage, r.sent_at, r.sending_at]), [[3, '2026-12-09T15:29:00.000Z', null]], 'one reminder, its newest send kept');
  for (const e of p.sent) {
    assert.match(e.subject, /^Invoice PRACTICE-0036 was due on Sat 5 Dec/);
    assert.doesNotMatch(e.text, /7 days|14 days|past its due date|overdue/);
  }
  // A third press, confirmed too, still the 3-day one; no 7-day or 14-day row is ever made before their days.
  p.clock.value = new Date('2026-12-09T15:31:00Z');
  await p.press({ confirmed: true });
  assert.deepEqual(p.db.tables.invoice_reminders.map((r) => r.stage), [3]);
  assert.equal(p.sent.length, 3);
});

test('B282: the next stage goes only on its own day, and states the true days (B281)', async () => {
  const p = practice('2026-12-09T15:28:00Z');
  await p.press();
  // Sat 12 Dec, 7 days overdue: the 7-day reminder is owed today and goes (more than 24 hours after the last).
  p.clock.value = new Date('2026-12-12T10:00:00Z');
  const seven = await p.press();
  assert.equal(seven.body.sent, true);
  assert.deepEqual(p.db.tables.invoice_reminders.map((r) => r.stage).sort((a, b) => a - b), [3, 7]);
  assert.match(p.sent.at(-1).text, /is now 7 days past its due date\./);
  // Tue 15 Dec, 10 days overdue: a press resends the 7-day one, saying 10 days, never the 14-day words.
  p.clock.value = new Date('2026-12-15T10:00:00Z');
  const resend = await p.press();
  assert.equal(resend.body.resent, 7);
  assert.match(p.sent.at(-1).text, /is now 10 days past its due date\./);
  assert.doesNotMatch(p.sent.at(-1).text, /14 days|overdue\./);
  // Sat 19 Dec, 14 days: the 14-day one, on its day.
  p.clock.value = new Date('2026-12-19T10:00:00Z');
  await p.press();
  assert.match(p.sent.at(-1).subject, /is 14 days overdue$/);
});

test('B282: a double press, or two tabs at once, sends one reminder', async () => {
  const p = practice('2026-12-09T15:28:00Z');
  await p.press();
  p.clock.value = new Date('2026-12-10T16:00:00Z'); // over 24 hours on: no question
  const [a, b] = await Promise.all([p.press(), p.press()]);
  assert.equal([a, b].filter((x) => x.body.sent === true).length, 1);
  assert.equal(p.sent.length, 2, 'the first send and one resend');
});

test('B281: a 7-day reminder waiting is never sent at 4 days overdue', async () => {
  const p = practice('2026-12-09T15:28:00Z');
  p.db.tables.invoice_reminders.push({ id: 'r7', invoice_id: INV.id, coach_id: COACH.id, stage: 7, sent_at: null, sending_at: null });
  const r = await answerSendReminder(p.b, { kind: 'send_reminder', id: 'r7' }, () => { throw new Error('never sent'); });
  assert.equal(r.status, 409);
  assert.match(r.body.message, /No reminder is due/);
  assert.equal(p.db.tables.invoice_reminders[0].sending_at, null, 'not claimed');
});

test('chaseChoice, stageMayGo and the 24-hour check', () => {
  assert.deepEqual(chaseChoice([], 0), { draft: 3 });
  assert.deepEqual(chaseChoice([], 9), { draft: 7 }, 'first seen 9 days overdue: the 7-day one, owed today');
  const sent3 = { id: 'a', stage: 3, sent_at: '2026-12-09T15:28:00Z' };
  assert.deepEqual(chaseChoice([sent3], 4), { resendId: 'a' });
  assert.deepEqual(chaseChoice([sent3], 6), { resendId: 'a' });
  assert.deepEqual(chaseChoice([sent3], 7), { draft: 7 });
  assert.deepEqual(chaseChoice([sent3, { id: 'w', stage: 7, sent_at: null }], 8), { reminderId: 'w' });
  assert.deepEqual(chaseChoice([{ id: 'u', stage: 3, sent_at: null, sending_at: '2026-12-09T15:28:00Z' }], 4), { none: true }, 'one that may have gone: Send again only');
  assert.equal(stageMayGo(3, 0), true);
  assert.equal(stageMayGo(7, 4), false);
  assert.equal(stageMayGo(14, 13), false);
  assert.equal(stageMayGo(14, 14), true);
  assert.equal(lastReminderSent([sent3, { id: 'b', stage: 7, sent_at: '2026-12-12T10:00:00Z' }]).id, 'b');
  const at = Date.parse(sent3.sent_at);
  assert.equal(sentWithinADay([sent3], at + 60000), sent3.sent_at);
  assert.equal(sentWithinADay([sent3], at + RESEND_ASK_MS - 1), sent3.sent_at);
  assert.equal(sentWithinADay([sent3], at + RESEND_ASK_MS), null);
  assert.equal(sentWithinADay([], at), null);
});

test('B282: the question names the client and the time on the coach’s own clock', () => {
  setShownZone('Europe/London');
  assert.equal(resendQuestion('Chloe', '2026-12-09T15:28:00Z', '2026-12-09'), 'You sent Chloe a reminder at 15:28. Send another?');
  assert.equal(resendQuestion('Chloe', '2026-12-08T21:10:00Z', '2026-12-09'), 'You sent Chloe a reminder yesterday at 21:10. Send another?');
  setShownZone('America/Chicago');
  assert.equal(resendQuestion('Chloe', '2026-12-09T15:28:00Z', '2026-12-09'), 'You sent Chloe a reminder at 09:28. Send another?');
  setShownZone(null);
});

test('B280: the reminder line is whole sentences in every state, never run together and never "the last one"', () => {
  const inv = { id: INV.id, due_on: '2026-12-05' };
  const line = (reminders, today) => reminderLines({ invoice: inv, reminders: reminders.map((r) => ({ invoice_id: INV.id, ...r })), today }).lines;
  assert.deepEqual(line([], '2026-12-09'), ['None sent yet. The 3-day reminder is ready to send.'], 'the decided words');
  assert.deepEqual(line([], '2026-12-07'), ['None sent yet. The first goes on Tue 8 Dec.']);
  assert.match(line([{ id: 'a', stage: 3, sent_at: '2026-12-09T15:28:00Z' }], '2026-12-09')[0], /^Sent [^.]+\. The next one goes on Sat 12 Dec\.$/);
  assert.deepEqual(line([{ id: 'w', stage: 7, sent_at: null }], '2026-12-12'), ['None sent yet. The 7-day reminder is ready to send.']);
  const all = line([{ id: 'a', stage: 3, sent_at: '2026-12-08T09:00:00Z' }, { id: 'b', stage: 7, sent_at: '2026-12-12T09:00:00Z' }, { id: 'c', stage: 14, sent_at: '2026-12-19T09:00:00Z' }], '2026-12-20');
  assert.equal(all.length, 1);
  assert.match(all[0], /^Sent Tue 8 Dec, Sat 12 Dec and Sat 19 Dec\.$/);
  const states = [[], [{ id: 'a', stage: 3, sent_at: '2026-12-09T15:28:00Z' }], [{ id: 'u', stage: 3, sent_at: null, sending_at: '2026-12-09T15:28:00Z' }]];
  for (const today of ['2026-12-01', '2026-12-07', '2026-12-09', '2026-12-13', '2026-12-25']) {
    for (const s of states) {
      for (const l of line(s, today)) {
        assert.match(l, /\.$/, `ends with a full stop: ${l}`);
        assert.doesNotMatch(l, /[a-z0-9][A-Z]|\.[A-Z]/, `nothing runs together: ${l}`);
        assert.doesNotMatch(l, /last one/, l);
      }
    }
  }
});

// ---------------------------------------------------------------- B291 and B292: the outgoing groups
test('B291: Which group? never offers Your pay, from the standard list or a coach’s own list from before; old rows read as Me', async () => {
  const { offeredGroups, OUTGOING_GROUPS, paidByOf, lastOneOffGroup } = await import('../../src/lib/finance/outgoings.js');
  assert.equal(OUTGOING_GROUPS.includes('Your pay'), false);
  // 062 gave every owner a list with Your pay in it (and without the two new groups).
  const from062 = ['Associates', 'Software', 'Marketing', 'Travel', 'Training and supervision', 'Insurance and professional fees', 'Your pay', 'Tax'];
  for (const own of [[], from062, ['Your pay'], ['Coaching supplies', 'Your pay', 'Other']]) assert.equal(offeredGroups(own).includes('Your pay'), false, own.join());
  assert.equal(paidByOf({ group_name: 'Your pay' }), 'me');
  assert.equal(lastOneOffGroup([{ every: 'once', group_name: 'Your pay', created_at: '2026-12-01' }], offeredGroups(from062)), '', 'an old Your pay cost isn’t offered back');
});

test('B292: Premises and office and Other are offered, Premises before Tax and Other last, each once', async () => {
  const { offeredGroups } = await import('../../src/lib/finance/outgoings.js');
  const from062 = ['Associates', 'Software', 'Marketing', 'Travel', 'Training and supervision', 'Insurance and professional fees', 'Your pay', 'Tax'];
  assert.deepEqual(offeredGroups(from062), ['Associates', 'Software', 'Marketing', 'Travel', 'Training and supervision', 'Insurance and professional fees', 'Premises and office', 'Tax', 'Other']);
  assert.deepEqual(offeredGroups([]), offeredGroups(from062));
  assert.deepEqual(offeredGroups(['Other', 'Premises and office', 'Gym']), ['Premises and office', 'Gym', 'Other']);
  for (const own of [[], from062, ['Other', 'Other']]) {
    const g = offeredGroups(own);
    assert.equal(g.filter((x) => x === 'Other').length, 1);
    assert.equal(g.filter((x) => x === 'Premises and office').length, 1);
    assert.equal(g.at(-1), 'Other');
  }
});

// Cycle 23, the lead's small fixes from sweep slice 4 (sweep-slice4-cycle23.md):
// B190: Send a tool's Email it says why nothing went (the server's words, else the calm fallback);
// B191: a pause still to come reads "Coaching pauses from … until …", one running "Paused from … to …";
// B217: an invoice with no reminder gone yet names the first one, never "the last".
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { notSentLine } from '../../src/lib/coach/notSentLine.js';
import { pauseRowName } from '../../src/lib/coaching/coachingCard.js';
import { reminderLines } from '../../src/lib/coach/financeData.js';
import { REMINDER_DAYS } from '../../src/lib/billing/money.js';

test('B190: the server\'s own words win, else the fallback', () => {
  assert.equal(notSentLine({ sent: false, reason: 'closed', message: 'That link has ended, so make a new one to send.' }, 'F'), 'That link has ended, so make a new one to send.');
  assert.equal(notSentLine({ sent: false, reason: 'setup' }, 'F'), 'F');
  assert.equal(notSentLine({ sent: false, message: '  ' }, 'F'), 'F');
});

test('B190: the else-branch is code, not a comment', () => {
  const src = readFileSync(new URL('../../src/pages/coach/SendTool.jsx', import.meta.url), 'utf8');
  const line = src.split('\n').find((l) => l.includes('if (got.sent) { setEmailedTo'));
  assert.ok(line, 'the Email it line');
  assert.ok(!line.includes('//'), 'no comment on the Email it line');
  assert.match(line, /else setProblem\(\{ at: 'email-it', text: notSentLine\(got/);
});

test('B191: a pause to come, and one running', () => {
  const words = (k) => k;
  assert.equal(pauseRowName({ from: '2026-12-21', to: '2027-01-15' }, '2026-12-09', words), 'Coaching pauses from 2026-12-21 until 2027-01-15');
  assert.equal(pauseRowName({ from: '2026-12-01', to: '2027-01-15' }, '2026-12-09', words), 'Paused from 2026-12-01 to 2027-01-15');
  assert.equal(pauseRowName({ from: '2026-12-09', to: '2027-01-15' }, '2026-12-09', words), 'Paused from 2026-12-09 to 2027-01-15');
});

test('B217: none gone yet and the first to come: "None sent yet. The first goes on …" (NEXT.md 9 Dec 08:22 item 6)', () => {
  const r = reminderLines({ invoice: { id: 'i1', due_on: '2026-12-16' }, reminders: [], today: '2026-12-09' });
  assert.match(r.lines[0], /^None sent yet\. The first goes on [A-Z][a-z]{2} \d{1,2} [A-Z][a-z]{2}\.$/);
  assert.equal(r.lines.length, 1);
  assert.ok(!r.lines.some((l) => /last/i.test(l)));
  assert.ok(REMINDER_DAYS[0] >= 0);
});

// Cycle 27 (guest): B296 a guest's Get unstuck step filed on the day (and time) they picked, and the line that names it
// ("Your next step is on Friday's list."; NEXT.md 9 Dec 16:22 item 7); B297 the grey "Fri 11 Dec, 15:00" line under the
// step on the guest's end page and Life balance's Your review; B298 Life balance's optional Time beside When?.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stepsFiledLine } from '../../src/lib/guest/claimRules.js';
import { stepLines, whenWords } from '../../src/lib/getUnstuck/model.js';
import { lifeBalanceAnswers } from '../../src/lib/lifeBalance/words.js';

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');
const far = (d) => ({ '2026-12-21': 'Mon 21 Dec', '2026-12-16': 'Wed 16 Dec' }[d] || d);

test('B296: the line names the day the step is on (Wed 9 Dec today)', () => {
  const today = '2026-12-09';
  assert.equal(stepsFiledLine({ count: 1, first_day: '2026-12-11' }, today, far), 'Your next step is on Friday’s list.');
  assert.equal(stepsFiledLine({ count: 2, first_day: '2026-12-11' }, today, far), 'Your next steps are on Friday’s list.');
  assert.equal(stepsFiledLine({ count: 1, first_day: '2026-12-10' }, today, far), 'Your next step is on Thursday’s list.');
  assert.equal(stepsFiledLine({ count: 1, first_day: '2026-12-15' }, today, far), 'Your next step is on Tuesday’s list.');
  // Today's list only when it is today (or the server filed a passed day today).
  assert.equal(stepsFiledLine({ count: 1, first_day: today }, today, far), 'Your next step is on today’s list.');
  assert.equal(stepsFiledLine({ count: 1, first_day: '2026-12-08' }, today, far), 'Your next step is on today’s list.');
  // A week or more ahead: a weekday alone would be ambiguous, so the day is written out.
  assert.equal(stepsFiledLine({ count: 1, first_day: '2026-12-16' }, today, far), 'Your next step is on your list for Wed 16 Dec.');
  assert.equal(stepsFiledLine({ count: 1, first_day: '2026-12-21' }, today, far), 'Your next step is on your list for Mon 21 Dec.');
  // Across a clock change (UK, 29 Mar 2026) the weekday is still the calendar's.
  assert.equal(stepsFiledLine({ count: 1, first_day: '2027-03-29' }, '2027-03-27', far), 'Your next step is on Monday’s list.');
  assert.equal(stepsFiledLine(null, today), null);
  assert.equal(stepsFiledLine({ count: 1, first_day: 'Friday' }, today), null);
});

test('B296: 166 files a grow step on its day and time, today when passed, and records itself', () => {
  const sql = read('supabase/migrations/166_guest_steps_on_their_day.sql');
  assert.match(sql, /create or replace function public\._guest_claim_steps\(p_user uuid, p_ids uuid\[\]\)/);
  assert.match(sql, /v_on := coalesce\(v_step ->> 'on', ''\)/);
  assert.match(sql, /v_time := left\(v_step ->> 'time', 5\)::time/);
  assert.match(sql, /values \(p_user, null, v_text, 'get_unstuck', d\.id, v_day, v_time, v_today\)/);
  assert.match(sql, /person_zone\(p_user\)/, 'still the person’s own today (163)');
  assert.match(sql, /revoke all on function public\._guest_claim_steps\(uuid, uuid\[\]\) from public, anon, authenticated/);
  assert.match(sql, /select public\.record_migration\(166, '166_guest_steps_on_their_day'\);\s*$/);
  assert.ok(read('supabase/MIGRATION_LOG.md').includes('`166_guest_steps_on_their_day`'));
  assert.ok(read('docs/rules/go-live.md').includes('166_guest_steps_on_their_day'));
});

test('B297: each next step with its day and time, as one grey line', () => {
  const plan = { acts: [
    { id: 'a', text: ' Ring the captains ', on: '2026-12-11', time: '15:00' },
    { id: 'b', text: 'Draft the rota', on: '2026-12-14', time: '' },
    { id: 'c', text: 'No day yet', on: '', time: '09:00' },
    { id: 'd', text: '   ', on: '2026-12-11', time: '' },
  ] };
  assert.deepEqual(stepLines(plan, { today: '2026-12-09' }), [
    { text: 'Ring the captains', when: 'Fri 11 Dec, 15:00' },
    { text: 'Draft the rota', when: 'Mon 14 Dec' },
    { text: 'No day yet', when: '' },
  ]);
  // The screens pass their clock (12 or 24 hours).
  assert.equal(whenWords({ on: '2026-12-11', time: '15:00' }, { today: '2026-12-09', clock: () => '3:00 pm' }), 'Fri 11 Dec, 3:00 pm');
  const page = read('src/pages/guest/GuestLink.jsx');
  assert.match(page, /stepLines\(item\.plan, \{ clock: clockText \}\)/);
  assert.match(page, /className="ds-guest-when"/);
  const life = read('src/pages/wheelOfLife/WheelCheckIn.jsx');
  assert.match(life, /className="wol-summary-when"/);
});

test('B298: Life balance’s first step takes an optional Time beside When?, kept with its day only', () => {
  const life = read('src/pages/wheelOfLife/WheelCheckIn.jsx');
  // Since cycle 30 (item 7) the day and the optional Time are the one commit-day control.
  assert.match(life, /<CommitDay label=\{WHEN_LABELS\.day\}[^\n]*onTime=\{\(firstTime\) => setExtra\(\{ firstTime \}\)\} timeLabel=\{WHEN_LABELS\.time\}/);
  assert.match(life, /time: firstTime \}\);/);
  assert.deepEqual(lifeBalanceAnswers({ first: 'Book the gym', firstOn: '2026-12-11', firstTime: '07:15' }, 'c1'),
    { version: 1, checkinId: 'c1', first: 'Book the gym', firstOn: '2026-12-11', firstTime: '07:15' });
  assert.deepEqual(lifeBalanceAnswers({ first: 'Book the gym', firstTime: '07:15' }), { version: 1, first: 'Book the gym' });
  assert.deepEqual(lifeBalanceAnswers({ firstOn: '2026-12-11', firstTime: '25:00' }), { version: 1, firstOn: '2026-12-11' });
});

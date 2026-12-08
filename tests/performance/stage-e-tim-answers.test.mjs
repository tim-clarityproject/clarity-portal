// Tim's answers to Stage E (30 Nov): the debrief rating's time (069's week_rating_at, the later answer wins) and a
// way to change a pause (Cancel the pause before it starts, End the pause today once it has), with their break-it
// cases. The database half of the first is supabase/069_debrief_scaling_test.sql and its break-it test.
import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { pathToFileURL } from 'node:url';
import { resolve as resolvePath } from 'node:path';

const stub = pathToFileURL(resolvePath('tests/coach/supabase-stub.mjs')).href;
register(`data:text/javascript,${encodeURIComponent(`export async function resolve(s, c, n) { if (/(^|\\/)supabase(\\.js)?$/.test(s) && String(c.parentURL || '').includes('/src/lib/')) return { url: ${JSON.stringify(stub)}, shortCircuit: true }; return n(s, c); }`)}`);

const { agreementsApi, askedFor, KINDS } = await import('../../api/_routes/coach-agreements.js');
const { NO_PAUSE, endBeforePause, pauseMove, pauseStage, pauseUndo, pauseProblem } = await import('../../src/lib/agreements/endDate.js');
const { ASKS } = await import('../../src/lib/agreements/asks.js').catch(() => ({}));
const { blankTerms } = await import('../../src/lib/agreements/terms.js');
const { pauseChangedEmail } = await import('../../src/lib/email/agreementEmails.js');
const { scalingChoice, scalingFrom, scalingToRow, scalingAnswered } = await import('../../src/lib/performance/debriefScalingWords.js');
const { fakeDb065 } = await import('./_fakeDb065.mjs');

// ---------------------------------------------------------------- the debrief rating: the later answer wins

test('069: the row\'s answer time is the measure, so the later device wins even when it opens second', () => {
  const row = { week_rating: 6, not_lower: 'Earlier device', week_rating_at: '2026-11-28T09:00:00Z', updated_at: '2026-11-30T12:00:00Z' };
  // The row was touched since (updated_at today), but its answer was given on the 28th: a device that answered on
  // the 29th still wins. Before Tim's answer, updated_at was the measure and this answer was dropped.
  assert.equal(scalingChoice({ weekRating: 9, notLower: 'Later device', at: '2026-11-29T09:00:00Z' }, row), 'send');
  assert.equal(scalingChoice({ weekRating: 3, notLower: 'Older still', at: '2026-11-27T09:00:00Z' }, row), 'drop');
  // A row without week_rating_at (read before 069 finished) is still measured by updated_at.
  assert.equal(scalingChoice({ weekRating: 9, notLower: '', at: '2026-11-29T09:00:00Z' }, { week_rating: 6, updated_at: '2026-11-30T12:00:00Z' }), 'drop');
});

test('069: the pair is sent with its time, and only once the page has one', () => {
  assert.deepEqual(scalingToRow({ weekRating: 7, notLower: 'Planned Sunday.', weekRatingAt: '2026-11-30T10:00:00.000Z' }),
    { week_rating: 7, not_lower: 'Planned Sunday.', week_rating_at: '2026-11-30T10:00:00.000Z' });
  // The device copy's `at` serves when there is no page time (Sign out, the first visit after 069).
  assert.equal(scalingToRow({ weekRating: 7, notLower: '', at: '2026-11-29T10:00:00.000Z' }).week_rating_at, '2026-11-29T10:00:00.000Z');
  // A nonsense time is never sent: the database stamps the change now instead.
  assert.equal(scalingToRow({ weekRating: 7, weekRatingAt: 'soon' }).week_rating_at, null);
  // An untouched tab (no answer on the row, none kept) has no time, so its saves never send an empty pair.
  const untouched = scalingFrom({ week_rating: null, not_lower: null, week_rating_at: null }, null);
  assert.equal(untouched.weekRatingAt, null);
  assert.equal(scalingAnswered(untouched), false);
  // A row's answer brings its time; the device's kept answer brings its own.
  assert.equal(scalingFrom({ week_rating: 8, not_lower: null, week_rating_at: '2026-11-28T09:00:00Z' }, null).weekRatingAt, '2026-11-28T09:00:00Z');
  assert.equal(scalingFrom({ week_rating: null }, { weekRating: 5, notLower: '', at: '2026-11-27T09:00:00Z' }).weekRatingAt, '2026-11-27T09:00:00Z');
  assert.equal(scalingAnswered({ weekRatingAt: '2026-11-27T09:00:00Z' }), true);
});

// ---------------------------------------------------------------- a pause: cancel it, or end it today

// A Monday-to-Friday pause of 4 weeks on an agreement ending Fri 26 Mar 2027.
const ORIG = '2027-03-26';
const P = { from: '2026-12-07', to: '2027-01-01' };
const MOVED = pauseMove(ORIG, P.from, P.to).end;

test('pause: where it stands on a day', () => {
  assert.equal(pauseStage(P, '2026-11-30'), 'coming');
  assert.equal(pauseStage(P, '2026-12-07'), 'running');
  assert.equal(pauseStage(P, '2026-12-31'), 'running');
  assert.equal(pauseStage(P, '2027-01-01'), 'last');
  assert.equal(pauseStage(P, '2027-01-04'), 'over');
  assert.equal(pauseStage(null, '2026-11-30'), null);
});

test('Cancel the pause: before it starts, the pause goes and the end goes back exactly', () => {
  assert.equal(MOVED, '2027-04-23');
  const u = pauseUndo({ how: 'cancel', paused: P, today: '2026-11-30', end: MOVED });
  assert.deepEqual([u.ok, u.clear, u.end], [true, true, ORIG]);
  assert.equal(u.line, 'The end date goes back to Fri 26 Mar 2027.');
  // A pause of whole days that aren't whole weeks (Wed to Wed) comes back exactly too (B63: no Friday either way).
  const w = { from: '2026-12-09', to: '2026-12-16' };
  assert.equal(endBeforePause(pauseMove('2027-07-02', w.from, w.to).end, w.from, w.to), '2027-07-02');
  // A signed end that isn't a Friday comes back as it was.
  assert.equal(endBeforePause(pauseMove('2027-07-07', P.from, P.to).end, P.from, P.to, '2027-07-07'), '2027-07-07');
  // Every Friday end over a year, every pause the screens offer from a Monday: back exactly.
  for (let wk = 0; wk < 52; wk += 1) {
    const end = new Date(Date.UTC(2027, 0, 1 + wk * 7)).toISOString().slice(0, 10);
    for (const to of ['2026-12-11', '2026-12-18', '2027-01-08', '2027-02-05']) {
      assert.equal(endBeforePause(pauseMove(end, P.from, to).end, P.from, to), end, `${end} paused to ${to}`);
    }
  }
});

test('End the pause today: today is its last day, coaching starts again tomorrow, the end moves to match', () => {
  const u = pauseUndo({ how: 'today', paused: P, today: '2026-12-16', end: MOVED });
  assert.deepEqual([u.ok, u.clear, u.to], [true, false, '2026-12-16']);
  assert.equal(u.end, pauseMove(ORIG, P.from, '2026-12-16').end, 'as if the pause had been to today all along');
  assert.match(u.line, /^Coaching starts again tomorrow, so the end date moves to Mon 5 Apr 2027\.$/);
  // Ended on a Friday: coaching starts again on Monday.
  const fri = pauseUndo({ how: 'today', paused: P, today: '2026-12-18', end: MOVED });
  assert.match(fri.line, /^Coaching starts again on Mon 21 Dec,/);
  // Ended on its first day: nothing paused is kept (a pause keeps at least one night), the end goes back.
  const first = pauseUndo({ how: 'today', paused: P, today: P.from, end: MOVED });
  assert.deepEqual([first.ok, first.clear, first.end], [true, true, ORIG]);
});

test('break-it: the wrong step for the day, a second press, the last day, after it, an early end', () => {
  // A stale tab: Cancel asked once the pause has started, End today asked before it starts.
  assert.match(pauseUndo({ how: 'cancel', paused: P, today: '2026-12-08', end: MOVED }).line, /has started.*End the pause today instead\./);
  assert.match(pauseUndo({ how: 'today', paused: P, today: '2026-11-30', end: MOVED }).line, /hasn’t started yet\. Cancel the pause instead\./);
  // A second press, another tab: no pause kept any more.
  assert.equal(pauseUndo({ how: 'cancel', paused: null, today: '2026-11-30', end: ORIG }).line, NO_PAUSE);
  // On its last day it ends today already; after it, it has ended.
  assert.match(pauseUndo({ how: 'today', paused: P, today: P.to, end: MOVED }).line, /ends today already/);
  assert.match(pauseUndo({ how: 'today', paused: P, today: '2027-01-05', end: MOVED }).line, /has ended already/);
  // An early end set after the pause: cancelled first, so the end never moves under it.
  assert.match(pauseUndo({ how: 'today', paused: P, today: '2026-12-16', end: MOVED, earlyEnd: '2027-02-26' }).line, /Cancel the early end first/);
  // A nonsense step changes nothing.
  assert.equal(pauseUndo({ how: 'later', paused: P, today: '2026-11-30', end: MOVED }).ok, false);
});

test('a cancelled pause no longer counts as the agreement\'s one pause; a pause ended today still does', () => {
  assert.equal(pauseProblem({ from: '2027-01-11', to: '2027-01-22', today: '2026-11-30', end: ORIG, paused: null }), null);
  assert.match(pauseProblem({ from: '2027-02-01', to: '2027-02-12', today: '2026-12-16', end: ORIG, paused: { from: P.from, to: '2026-12-16' } }), /can be paused once/);
});

// ---------------------------------------------------------------- the server

const U = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const COACH = { id: U(1), role: 'owner', active: true, user_id: U(2) };
function world(agreement = {}, nowIso = '2026-11-30T12:00:00Z') {
  const t = { ...blankTerms('sessions'), coachName: 'Dr. Tim Dutton', startsOn: '2026-11-02', endsOn: ORIG, totalMinor: 1800000, settle: 'equal' };
  const sent = [];
  const db = fakeDb065({
    coaches: [{ id: COACH.id, user_id: COACH.user_id, role: 'owner', display_first_name: 'Tim', email: 'tim@example.invalid', active: true }],
    client_profiles: [{ id: U(12), coach_id: COACH.id, name: 'Sam Reid', email: 'sam@example.invalid', time_zone: 'Europe/London', user_id: U(22) }],
    agreements: [{ id: U(30), coach_id: COACH.id, kind: 'coaching', profile_id: U(12), status: 'signed', current_version: 1, agreement_kind: 'sessions', ...agreement }],
    agreement_versions: [{ id: U(31), agreement_id: U(30), coach_id: COACH.id, version: 1, status: 'signed', terms: t, clauses: [], currency: 'GBP', client_signed_at: '2026-11-01T10:00:00Z' }],
  });
  const api = agreementsApi({ db, server: db, coach: COACH, env: {}, send: async (_env, m) => { sent.push(m?.doc || m); return 'sent'; }, now: () => new Date(nowIso) });
  return { db, api, sent, row: () => db.from('agreements').select('*').eq('id', U(30)).maybeSingle().then((r) => r.data) };
}
const refusal = async (p) => { try { await p; return null; } catch (e) { return e; } };
const said = (e) => String(e?.message || e?.body?.message || '');

test('server: cancel_pause and end_pause are asks of their own, with the agreement and nothing else', () => {
  assert.ok(KINDS.includes('cancel_pause') && KINDS.includes('end_pause'));
  assert.deepEqual(askedFor({ kind: 'cancel_pause', agreementId: U(30), endsOn: '2027-01-01' }), { kind: 'cancel_pause', agreementId: U(30) });
  assert.deepEqual(askedFor({ kind: 'end_pause', agreementId: U(30), to: '2026-12-01' }), { kind: 'end_pause', agreementId: U(30) });
  assert.equal(askedFor({ kind: 'end_pause' }), null);
  if (ASKS) assert.ok(ASKS.agreements?.cancel_pause && ASKS.agreements?.end_pause);
});

test('server: a pause made, then cancelled before it starts: the end goes back, once, and the client hears', async () => {
  const w = world();
  await w.api.pause({ agreementId: U(30), from: P.from, to: P.to });
  assert.equal((await w.row()).ends_on, MOVED);
  const out = await w.api.changePause({ agreementId: U(30) }, 'cancel');
  assert.deepEqual([out.endsOn, out.cleared, out.emailed], [ORIG, true, true]);
  const after = await w.row();
  assert.deepEqual([after.paused_from, after.paused_to, after.ends_on], [null, null, ORIG]);
  assert.match(w.sent.at(-1).subject || JSON.stringify(w.sent.at(-1)), /won’t pause after all/);
  const n = w.sent.length;
  // A second press, another tab: nothing more changes and no second email.
  const again = await refusal(w.api.changePause({ agreementId: U(30) }, 'cancel'));
  assert.equal(said(again), NO_PAUSE);
  assert.equal(w.sent.length, n);
  assert.equal((await w.row()).ends_on, ORIG, 'the end moved once');
  // And it can be paused again, since the cancelled pause never ran.
  await w.api.pause({ agreementId: U(30), from: '2027-01-11', to: '2027-01-22' });
});

test('server: a running pause ended today: today is its last day and the end moves to match, once', async () => {
  const w = world({ paused_from: '2026-11-23', paused_to: '2026-12-18', ends_on: pauseMove(ORIG, '2026-11-23', '2026-12-18').end });
  const out = await w.api.changePause({ agreementId: U(30) }, 'today');
  const want = pauseMove(ORIG, '2026-11-23', '2026-11-30').end;
  assert.deepEqual([out.endsOn, out.pausedTo, out.cleared], [want, '2026-11-30', false]);
  const after = await w.row();
  assert.deepEqual([after.paused_from, after.paused_to, after.ends_on], ['2026-11-23', '2026-11-30', want]);
  assert.match(JSON.stringify(w.sent.at(-1)), /coaching starts again tomorrow/);
  // Pressed again the same day: it ends today already.
  const again = await refusal(w.api.changePause({ agreementId: U(30) }, 'today'));
  assert.match(said(again), /ends today already/);
  assert.equal((await w.row()).ends_on, want, 'the end moved once');
  // A stale tab asking Cancel: refused, nothing changes.
  assert.ok(await refusal(w.api.changePause({ agreementId: U(30) }, 'cancel')));
});

test('server break-it: Cancel once started, End today before it starts, an early end set, no pause at all', async () => {
  const started = world({ paused_from: '2026-11-23', paused_to: '2026-12-18', ends_on: '2027-04-23' });
  assert.match(said(await refusal(started.api.changePause({ agreementId: U(30) }, 'cancel'))), /has started/);
  const coming = world({ paused_from: P.from, paused_to: P.to, ends_on: MOVED });
  assert.match(said(await refusal(coming.api.changePause({ agreementId: U(30) }, 'today'))), /hasn’t started yet/);
  const ending = world({ paused_from: P.from, paused_to: P.to, ends_on: MOVED, ending_on: '2027-04-02', ending_by: 'client' });
  assert.match(said(await refusal(ending.api.changePause({ agreementId: U(30) }, 'cancel'))), /Cancel the early end first/);
  assert.equal((await ending.row()).paused_from, P.from);
  const none = world();
  assert.equal(said(await refusal(none.api.changePause({ agreementId: U(30) }, 'cancel'))), NO_PAUSE);
  for (const w of [started, coming, ending, none]) assert.equal(w.sent.length, 0, 'no email for a refusal');
});

test('the client\'s emails say what changed in one sentence a line', () => {
  const c = pauseChangedEmail({ firstName: 'Sam', coachFirst: 'Tim', how: 'cancel', endWords: 'Fri 26 Mar 2027' });
  assert.equal(c.subject, 'Your coaching won’t pause after all');
  assert.ok(c.blocks.some((b) => b.text === 'Your agreement now runs to Fri 26 Mar 2027.'));
  const t = pauseChangedEmail({ firstName: 'Sam', coachFirst: 'Tim', how: 'today', resumeWords: 'tomorrow', endWords: 'Fri 9 Apr 2027' });
  assert.ok(t.blocks.some((b) => b.text === 'As we agreed, your pause ends today and coaching starts again tomorrow.'));
  assert.throws(() => pauseChangedEmail({ firstName: 'Sam', how: 'today', endWords: 'Fri 9 Apr 2027' }));
});

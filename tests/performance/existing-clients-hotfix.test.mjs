// Hotfix, existing clients (NEXT.md 8 Dec 13:00; Tim's decisions of 3 Dec 10:45 and 7 Dec 12:29). An account made
// before go-live never sees "Your portal is still being prepared.", whatever its coach link or agreement says, and a
// client whose current plan is empty but has earlier versions sees the newest one as their plan, with "Start from my
// last plan". The browser test is tests/hotfix/existing-clients.mjs; the read-only count for live is
// supabase/manual/hotfix_existing_clients_count.sql.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { GO_LIVE_CUT_OFF, isPreparing, madeBeforeGoLive } from '../../src/lib/preparingRule.js';
import { B1_LINES } from '../../src/content/pageLines/client.js';

// A client linked to their coach with nothing sent yet: the facts that used to mean "being prepared".
const linkedNothingSent = { hasCoach: true, hasPlan: false, hasAgreement: false, hasSessions: false };

test('the cut-off is go-live, 7 Dec 2026 at 10:40 UTC, in one named constant', () => {
  assert.equal(GO_LIVE_CUT_OFF, '2026-12-07T10:40:00Z');
  assert.equal(Date.parse(GO_LIVE_CUT_OFF), Date.UTC(2026, 11, 7, 10, 40));
});

test('made before go-live: read from the account\'s creation time, as the session gives it', () => {
  assert.equal(madeBeforeGoLive('2026-09-14T08:12:00.123456Z'), true, 'an account from September');
  assert.equal(madeBeforeGoLive('2026-12-07T10:39:59Z'), true, 'a second before the cut-off');
  assert.equal(madeBeforeGoLive('2026-12-07T10:40:00Z'), false, 'at the cut-off is after');
  assert.equal(madeBeforeGoLive('2026-12-08T09:00:00+00:00'), false, 'made today');
  assert.equal(madeBeforeGoLive('2026-12-07 09:00:00'), true, 'a stored UTC reading with no ending reads as UTC (rule 19)');
  assert.equal(madeBeforeGoLive('2026-12-07T11:00:00+02:00'), true, 'another zone: 09:00 UTC');
  assert.equal(madeBeforeGoLive(new Date('2026-11-01T00:00:00Z')), true, 'a Date');
  for (const unknown of [null, undefined, '', 'not a date']) assert.equal(madeBeforeGoLive(unknown), null, `not known: ${unknown}`);
});

test('an existing account linked to a coach with no agreement is never "being prepared"', () => {
  assert.equal(isPreparing({ ...linkedNothingSent, madeBeforeGoLive: true }), false);
  // Whatever the coach link or agreement says.
  assert.equal(isPreparing({ ...linkedNothingSent, hasAgreement: true, madeBeforeGoLive: true }), false);
  assert.equal(isPreparing({ ...linkedNothingSent, hasAgreement: null, hasSessions: null, madeBeforeGoLive: true }), false);
});

test('a brand-new client, made after go-live, still sees the preparing page, as designed', () => {
  assert.equal(isPreparing({ ...linkedNothingSent, madeBeforeGoLive: false }), true);
  assert.equal(isPreparing({ ...linkedNothingSent, hasAgreement: true, madeBeforeGoLive: false }), false, 'once the coach sends an agreement');
  assert.equal(isPreparing({ ...linkedNothingSent, hasCoach: false, madeBeforeGoLive: false }), false, 'no coach: builds their own plan');
});

test('a creation time that can\'t be read never counts as "being prepared"; left out, the rule reads as before', () => {
  assert.equal(isPreparing({ ...linkedNothingSent, madeBeforeGoLive: null }), false);
  assert.equal(isPreparing(linkedNothingSent), true, 'callers that pass no creation time keep the older rule');
});

test('a paying member from before go-live (B58) keeps the full portal, coach link or not', () => {
  assert.equal(isPreparing({ ...linkedNothingSent, madeBeforeGoLive: true, hasPlan: true }), false);
  assert.equal(isPreparing({ ...linkedNothingSent, madeBeforeGoLive: true }), false);
});

test('next\'s B58 and FM1 keep their decisions beside the cut-off', async () => {
  const rule = await import('../../src/lib/preparingRule.js');
  if (typeof rule.paysOwnPlan !== 'function') return; // main has neither (the hotfix branch)
  // B58: a paying member made after go-live is never "being prepared" either.
  assert.equal(isPreparing({ ...linkedNothingSent, madeBeforeGoLive: false, hasPaidPlan: true }), false);
  assert.equal(rule.paysOwnPlan({ level: 'individual', source: 'self', own: { level: 'individual', gives: true } }), true);
  // 090's 'existing' never reaches a coached client (my_portal_level keeps 'coaching'), which is why the cut-off is read
  // from the account itself: the answer a linked client gets reads as not paying, and the cut-off still lets them in.
  assert.equal(rule.paysOwnPlan({ level: 'executive', source: 'coaching', coached: true, own: null }), false);
  assert.equal(isPreparing({ ...linkedNothingSent, hasPaidPlan: false, hasEngagement: false, madeBeforeGoLive: true }), false);
  assert.equal(isPreparing({ ...linkedNothingSent, hasPaidPlan: false, hasEngagement: false, madeBeforeGoLive: false }), true);
  // FM1: a running engagement is set up.
  assert.equal(isPreparing({ ...linkedNothingSent, hasEngagement: true, madeBeforeGoLive: false }), false);
});

test('the hook reads the creation time from the signed-in user, never from the device\'s cached facts', () => {
  const src = readFileSync(new URL('../../src/lib/clientPreparing.js', import.meta.url), 'utf8');
  assert.match(src, /madeBeforeGoLive\(user\.created_at\)/);
  assert.match(src, /isPreparing\(\{ \.\.\.facts\.data, madeBeforeGoLive: before \}\)/);
  assert.doesNotMatch(src.split('async function readFacts')[1].split('\n}\n')[0], /created_at/, 'not kept in the cached facts');
});

test('converted plan versions: the plan page shows the newest as the plan, read only, with Start from my last plan', async () => {
  const { earlierRows, earlierView, draftFromEarlier, START_FROM_LAST, FROM_LAST_ADDRESS } = await import('../../src/lib/performance/earlierPlan.js');
  const snapshot = {
    mission: 'Lead the rowing programme with a calm head',
    oldPlan: { title: 'My plan', snapshot: { strategies: [
      { name: 'Protect my thinking time', description: 'Mornings first', tactics: [{ action: 'Two mornings a week without meetings', type: 'checkbox' }] },
    ] } },
  };
  const rows = earlierRows([
    { id: 'old', kind: 'major', created_at: '2026-06-02T09:00:00', snapshot: { ...snapshot, mission: 'An older Mission' } },
    { id: 'new', kind: 'minor', created_at: '2026-10-20T09:00:00', snapshot },
  ]);
  assert.equal(rows[0].id, 'new', 'the newest first');
  assert.equal(rows[0].mission, 'Lead the rowing programme with a calm head', 'its Mission, so Home never asks for one');
  const view = earlierView(snapshot);
  assert.equal(view.mission, 'Lead the rowing programme with a calm head');
  assert.equal(view.strategies[0].name, 'Protect my thinking time');
  let n = 0;
  const draft = draftFromEarlier(snapshot, () => `id${n++}`);
  assert.equal(draft.mission, 'Lead the rowing programme with a calm head');
  assert.deepEqual(draft.habits.map((h) => h.name), ['Two mornings a week without meetings']);
  assert.equal(START_FROM_LAST, 'Start from my last plan');
  assert.equal(FROM_LAST_ADDRESS, '/performance-plan/build?from=last');
  assert.equal(B1_LINES.planEarlier, 'Here’s your plan as you last left it.');
  const page = readFileSync(new URL('../../src/pages/performance/PerformancePlan.jsx', import.meta.url), 'utf8');
  assert.match(page, /showingEarlier \? <Button variant="primary" onClick=\{\(\) => navigate\(FROM_LAST_ADDRESS\)\}>\{START_FROM_LAST\}<\/Button>/);
  assert.match(page, /<EarlierVersion view=\{lastView\} \/>/);
});

test('the read-only count for live writes nothing and names people by first name only', () => {
  const sql = readFileSync(new URL('../../supabase/manual/hotfix_existing_clients_count.sql', import.meta.url), 'utf8');
  const code = sql.replace(/--.*$/gm, '');
  assert.doesNotMatch(code, /\b(insert|update|delete|alter|drop|create|grant|revoke|truncate|commit)\b/i, 'read only');
  assert.match(code, /begin\s+(transaction\s+)?read only|set transaction read only/i);
  assert.match(code, /rollback/i);
  assert.match(code, /'2026-12-07 10:40:00\+00'/);
  assert.doesNotMatch(code, /last_name|\bemail\b/i, 'first names only');
});

// An existing client is never asked for a "first" check-in (NEXT.md 8 Dec 19:24 §4): someone who has worked with their
// coach for months has the normal day as Home's main button, and the check-in itself is the monthly one.
test('an existing client is never asked for a first check-in: Home\'s button is the normal day', async () => {
  const { homeSuggestion } = await import('../../src/lib/performance/index.js');
  const { checkinKind, checkinPrompt } = await import('../../src/lib/performance/checkin.js');
  const today = '2026-12-09';
  const month = '2026-12-01';
  // A new coaching client still does the First check-in; an existing one the monthly.
  assert.equal(checkinKind({ hasCoach: true, checkins: [], month }), 'first');
  assert.equal(checkinKind({ hasCoach: true, checkins: [], month, existing: true }), 'monthly');
  assert.equal(checkinPrompt({ hasCoach: true, coachName: 'Alex', checkins: [], today }).first, true);
  const monthly = checkinPrompt({ hasCoach: true, coachName: 'Alex', checkins: [], today, existing: true });
  assert.equal(monthly.first, false);
  assert.ok(!/first/i.test(`${monthly.question} ${monthly.action.label}`), monthly.action.label);
  const base = { today, hour: 9, person: 'new', sprintView: { state: 'none' }, dayPlanned: false, reviewed: false, hasCoach: true };
  const first = checkinPrompt({ hasCoach: true, coachName: 'Alex', checkins: [], today });
  assert.equal(homeSuggestion({ ...base, firstCheckin: first }).action.label, 'Start my first check-in', 'a new coaching client');
  const mine = homeSuggestion({ ...base, existing: true, firstCheckin: null });
  assert.equal(mine.action.label, 'Build my plan', 'an existing client with no plan builds it');
  assert.equal(homeSuggestion({ ...base, existing: true, firstCheckin: null, fromLast: true }).action.label, 'Start from my last plan');
  // With a plan and a sprint, the existing client's morning is the Daily plan, as everyone's.
  const running = { state: 'running', name: 'Performance Sprint', current: 3, lengthWeeks: 8, debrief: null, dates: { start: '2026-11-23', end: '2027-01-17' }, calendar: { weeks: [] }, habits: [] };
  assert.equal(homeSuggestion({ ...base, person: 'sprint', sprintView: running, existing: true, checkin: monthly }).action.label, 'Start my daily plan');
  // Home and the check-in pass the account's age through.
  const home = readFileSync(new URL('../../src/pages/Home.jsx', import.meta.url), 'utf8');
  assert.match(home, /checkinPrompt\(\{[^}]*existing \}\)/);
  assert.match(home, /\n\s+existing,\n/);
  const tool = readFileSync(new URL('../../src/pages/performance/CheckIn.jsx', import.meta.url), 'utf8');
  assert.match(tool, /checkinKind\(\{[^}]*existing \}\)/);
});

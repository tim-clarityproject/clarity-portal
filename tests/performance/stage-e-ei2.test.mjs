// Stage E (30 Nov), helper EI2: the UI tester's coach and sign-in findings 11 to 17. Needs you's line counts only what's
// drafted, the coach's own Main points never speak to the sponsor, an early end says who chose it (client Read, My
// Account's Coaching card), "Signed" once on a signed agreement, the codes page's button after Make new codes, a team's
// new drafts keep the new clause 2, and the Free plan's price is its name. The browser parts are in tests/design and
// tests/signin (backnew).
import test from 'node:test';
import assert from 'node:assert/strict';
import { needsYouLine } from '../../src/content/pageLines/coach.js';
import { DRAFTED, draftedCount, ORDER } from '../../src/lib/agreements/needsYou.js';
import { forCoach, forStorage, mainPoints, teamPoints } from '../../src/lib/agreements/clauses.js';
import { blankTerms } from '../../src/lib/agreements/terms.js';
import { coachingCard, earlyEndLine } from '../../src/lib/coaching/coachingCard.js';
import { signedCopyLine } from '../../src/lib/coaching/agreementRules.js';
import { COACH_AUTH_WORDS } from '../../src/lib/signIn/coachAuth.js';
import { PLANS } from '../../src/lib/levels.js';

test('Needs you: the line never calls more drafted than are (item 13)', () => {
  assert.equal(needsYouLine(5), 'Five things are drafted and waiting for you. Nothing goes until you send it.', 'M28’s own words while every one is drafted');
  assert.equal(needsYouLine(5, 5), needsYouLine(5));
  assert.equal(needsYouLine(7, 2), 'Seven things need you, and two of them are drafted and waiting for you to send.');
  assert.equal(needsYouLine(2, 1), 'Two things need you, and one of them is drafted and waiting for you to send.');
  assert.equal(needsYouLine(2, 0), 'Two things need you, and nothing is sent until you say so.');
  assert.equal(needsYouLine(1, 0), 'One thing needs you, and nothing is sent until you say so.');
  assert.equal(needsYouLine(12, 3), '12 things need you, and three of them are drafted and waiting for you to send.');
  assert.equal(needsYouLine(0, 0), 'Nothing is waiting for you, and drafted reminders and invoices will show here.');
  // The kinds: drafted ones are those whose step is ready to send; the rest need the coach first.
  assert.ok(DRAFTED.every((k) => ORDER.includes(k)));
  for (const k of ['portal', 'po', 'renew', 'change', 'fx']) assert.ok(!DRAFTED.includes(k), `${k} isn't drafted`);
  // The tester's list: hours, an upload, a price review, three renewals and a change asked for.
  const items = ['hours', 'portal', 'price', 'renew', 'renew', 'renew', 'change'].map((kind) => ({ kind }));
  assert.equal(draftedCount(items), 2);
  assert.equal(needsYouLine(items.length, draftedCount(items)), 'Seven things need you, and two of them are drafted and waiting for you to send.');
});

test('the coach’s own Main points never speak to the sponsor: What you’ll hear reads What the sponsor hears (item 12)', () => {
  const t = { ...blankTerms('team'), orgName: 'Harbour Rowing', startsOn: '2027-01-04', endsOn: '2027-07-02', team: { ...blankTerms('team').team, people: [{ name: 'Rhys Evans' }], sessions: '6 of 60 minutes each', totalMinor: 900000 } };
  const sponsor = teamPoints(t).map((r) => r.label);
  assert.ok(sponsor.includes('What you’ll hear'), 'the sponsor’s copy keeps its words');
  const coach = forCoach(teamPoints(t)).map((r) => r.label);
  assert.ok(coach.includes('What the sponsor hears') && !coach.includes('What you’ll hear'));
  assert.ok(!coach.some((l) => /^Your /.test(l)));
});

test('a team’s new draft stores the new clause 2; a stored version is never rebuilt (item 12)', () => {
  const t = { ...blankTerms('team'), orgName: 'Harbour Rowing', coachName: 'Dr. Tim Dutton', team: { ...blankTerms('team').team, people: [{ name: 'Rhys Evans' }, { name: 'Jo Lake' }] } };
  const two = forStorage(t).find((c) => c.key === 'coaching');
  assert.match(two.paragraphs[0].text, /^Each person has /);
  assert.ok(two.paragraphs.every((p) => !/\b(you|your)\b/i.test(p.text)));
});

test('an early end says who chose it, and when (item 16)', () => {
  const base = { endingOn: '2026-12-31', coachFirst: 'Alex', today: '2026-11-30', thisYear: 2026 };
  assert.equal(earlyEndLine({ ...base, endingBy: 'coach' }), 'Alex is ending this agreement early, on Thu 31 Dec.');
  assert.equal(earlyEndLine({ ...base, endingBy: 'client' }), 'You asked to end this agreement early, on Thu 31 Dec.');
  assert.equal(earlyEndLine({ ...base, endingBy: null }), 'This agreement ends early, on Thu 31 Dec.');
  assert.equal(earlyEndLine({ ...base, endingBy: 'coach', today: '2027-01-02', thisYear: 2027 }), 'Alex ended this agreement early, on Thu 31 Dec 2026.');
  assert.equal(earlyEndLine({ ...base, endingBy: 'coach', coachFirst: '' }), 'Your coach is ending this agreement early, on Thu 31 Dec.');
  assert.equal(earlyEndLine({ ...base, endingOn: null }), null);
});

test('My Account’s Coaching card mentions an early end and a pause; before 072 it shows what it can (item 16)', () => {
  const terms = { coaching: 'Leadership Accelerator, 6 months', startsOn: '2026-09-10', endsOn: '2027-03-10', months: 6, coachFirst: 'Alex' };
  const v = (now) => ({ id: 'v1', signedAt: '2026-08-30T18:30:00Z', terms, fundedBy: 'Tessaline Partners', now });
  const ending = coachingCard(v({ ending_on: '2026-12-31', ending_by: 'coach' }), 2026, '2026-11-30');
  assert.deepEqual(ending.rows.find((r) => r.key === 'ending'), { key: 'ending', name: 'Alex is ending this agreement early, on Thu 31 Dec', value: null });
  assert.equal(ending.rows.find((r) => r.key === 'dates').name, 'Thu 10 Sep to Thu 31 Dec');
  const paused = coachingCard(v({ paused_from: '2026-12-07', paused_to: '2027-01-04', ends_on: '2027-04-07' }), 2026, '2026-11-30');
  assert.equal(paused.rows.find((r) => r.key === 'paused').name, 'Coaching pauses from Mon 7 Dec until Mon 4 Jan 2027'); // still to come on 30 Nov: Stage E's words (B191, cycle 23)
  assert.ok(!paused.rows.some((r) => r.key === 'ending'));
  // Before 072 the client's copy has none of these: the card shows the signed dates, quietly.
  const before = coachingCard(v({}), 2026, '2026-11-30');
  assert.ok(!before.rows.some((r) => r.key === 'ending' || r.key === 'paused'));
  assert.equal(before.rows.find((r) => r.key === 'dates').name, 'Thu 10 Sep to Wed 10 Mar 2027');
  // The coach's name from the account when the terms have none.
  const named = coachingCard({ ...v({ ending_on: '2026-12-31', ending_by: 'coach' }), terms: { ...terms, coachFirst: '' } }, 2026, '2026-11-30', 'Alex Morgan');
  assert.match(named.rows.find((r) => r.key === 'ending').name, /^Alex is ending/);
});

test('Main points: an early end is "Early end", never "Ending" beside the clause row "Ending early" (item 16)', () => {
  const t = { ...blankTerms('sessions'), coaching: 'Leadership Accelerator', totalMinor: 1800000, startsOn: '2026-09-10', endsOn: '2027-03-10', settle: 'equal' };
  const rows = mainPoints(t, { endingOn: '2026-12-31' });
  assert.equal(rows.find((r) => r.label === 'Early end')?.value, 'Thu 31 Dec 2026');
  assert.ok(!rows.some((r) => r.label === 'Ending'));
});

test('a signed agreement says "Signed" once: its line says when and who has a copy (item 16)', () => {
  const line = signedCopyLine('2026-08-30T18:30:00Z', 'Alex', '2026-11-30');
  assert.match(line, /^You signed it on Sun 30 Aug at \d\d:30, and Alex has a copy\.$/);
  assert.ok(!/\bSigned\b/.test(line));
  assert.match(signedCopyLine('2025-08-30T18:30:00Z', '', '2026-11-30'), /on Sat 30 Aug 2025 at .*, and your coach has a copy\.$/);
});

test('the codes page after Make new codes has one button, Done (item 15; follow-up 13: no Back beside it)', () => {
  assert.equal(COACH_AUTH_WORDS.codes.buttonSecurity, 'Done');
  assert.equal(COACH_AUTH_WORDS.codes.button, 'Open the coach portal', 'the first set-up keeps M26’s words');
});

// Follow-up 7, part 6 (Tim, 3 Dec): the plan is named Basic, and "Free" is only its price line, once.
test('Basic’s price is "Free", so its card says "Free" once, as its price (item 11; follow-up 7)', () => {
  const free = PLANS.find((p) => p.level === 'free');
  assert.equal(free.name, 'Basic');
  assert.equal(free.price, 'Free');
  assert.ok(PLANS.filter((p) => p.level !== 'free').every((p) => p.price !== p.name));
});

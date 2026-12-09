// Cycle 29, helper "agree" (NEXT.md 9 Dec 17:22 answer 4; 18:22 order).
// B310: the length the coach set (12 months) decides the end date and the number of instalments; the sessions are
// spread inside it. Sessions that can't fill it are said on the check before sending ("18 sessions every 2 weeks end in
// August, 4 months before the 12 months are up. Change the spacing or the length?"). The builder never silently
// recounts a package's sessions (before: 18 recounted to 27; an engagement's 18 ending in August under "12 months").
// The start is never before signing.
// Browser: tests/agree/c29-b310.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { answer, asQuestionnaire, blankFrom, checkLines, startFor, startNotPast, termFit } from '../../src/lib/agreements/questions.js';
import { sessionCount } from '../../src/lib/agreements/endDate.js';
import { equalCount, schedule } from '../../src/lib/agreements/settling.js';

// The seed's Leadership Partnership package (06-polish-practice.sql): 18 sessions every 2 weeks, 12 months, total.
const PARTNERSHIP = {
  kind: 'sessions', blocks: [{ n: 1, minutes: 90 }, { n: 17, minutes: 60 }], rhythm: 'Every 2 weeks', place: 'either',
  priceMode: 'total', totalMinor: 1748000, settle: 'equal', months: 12, fullTerm: true, offerUpfront: true, startsOn: '2026-12-09',
};

test('B310: a package keeps its own 18 sessions over 12 months (never recounted to 27)', () => {
  const t = asQuestionnaire(PARTNERSHIP);
  assert.equal(sessionCount(t.blocks), 18);
  assert.equal(t.months, 12);
});

test('B310: the 12 months decide the end date and the 12 instalments', () => {
  const t = asQuestionnaire(PARTNERSHIP);
  assert.equal(t.endsOn, '2027-12-08');
  assert.equal(equalCount(t), 12);
  const plan = schedule(t, { signedDay: '2026-12-09', choice: 'plan' });
  assert.equal(plan.length, 12);
  assert.equal(plan[0].day, '2026-12-09');
  assert.equal(plan[11].day, '2027-11-09');
});

test('B310: sessions that end early are said on the check, with Edit to the spacing', () => {
  const t = asQuestionnaire(PARTNERSHIP);
  const fit = termFit(t);
  assert.ok(fit && fit.short);
  assert.equal(fit.words, '18 sessions every 2 weeks end in August, 4 months before the 12 months are up. Change the spacing or the length?');
  const line = checkLines(t).find((l) => l.key === 'fit');
  assert.equal(line.text, fit.words);
  assert.equal(line.edit, 'often');
});

test('B310: an engagement\'s 18 sessions under 12 months: the same end and the same question', () => {
  const t = asQuestionnaire({ ...PARTNERSHIP, carried: { sessions: 18 } });
  assert.equal(sessionCount(t.blocks), 18);
  assert.equal(t.endsOn, '2027-12-08');
  assert.match(termFit(t).words, /^18 sessions every 2 weeks end in August, 4 months before the 12 months are up\./);
});

test('B310: changing the length or the spacing keeps the count; the question goes once they fit', () => {
  const t = asQuestionnaire(PARTNERSHIP);
  const six = answer(t, 'term', 6);
  assert.equal(sessionCount(six.blocks), 18);
  assert.equal(six.endsOn, '2027-06-08');
  assert.equal(termFit(six).short, false);
  assert.match(termFit(six).words, /^18 sessions every 2 weeks run to August, 1 month after the 6 months are up\./);
  // Every 3 weeks isn't offered; monthly over 18 months isn't either, so the fitting answer is the coach's: 18 sessions
  // weekly fill about 4 months (3 months is too short, 6 too long).
  const weekly = answer(answer(t, 'often', 'Weekly'), 'term', 6);
  assert.equal(sessionCount(weekly.blocks), 18);
  assert.ok(termFit(weekly).short);
});

test('B310: sessions that fill the length ask nothing', () => {
  const t = asQuestionnaire({ ...PARTNERSHIP, blocks: [{ n: 27, minutes: 60 }] });
  assert.equal(termFit(t), null);
  assert.equal(checkLines(t).some((l) => l.key === 'fit'), false);
});

test('B310: a blank agreement still works its sessions out from the length (shown on the term screen)', () => {
  const t = blankFrom({ startsOn: '2026-12-14' });
  const twelve = answer(t, 'term', 12);
  assert.ok(sessionCount(twelve.blocks) > sessionCount(t.blocks));
  assert.equal(termFit(twelve), null);
});

test('B310: a package\'s own questions work the count out from its term', () => {
  const t = asQuestionnaire({ ...PARTNERSHIP, startsOn: null }, { pkgMode: true });
  assert.equal(t.sessionsKept, undefined);
  assert.ok(sessionCount(t.blocks) > 18);
});

test('B310: the start is never before signing', () => {
  assert.equal(startFor({ startsOn: '2026-12-07', signedOn: '2026-12-09' }), '2026-12-09');
  assert.equal(startFor({ startsOn: '2026-12-07', signedOn: '2026-12-09', firstBooked: '2026-12-15' }), '2026-12-15');
  assert.equal(startFor({ startsOn: '2026-12-07', signedOn: '2026-12-09', firstBooked: '2026-12-08' }), '2026-12-09');
  // A draft whose start has passed starts today, its end following the length.
  const t = startNotPast(asQuestionnaire({ ...PARTNERSHIP, startsOn: '2026-12-07' }), '2026-12-09');
  assert.equal(t.startsOn, '2026-12-09');
  assert.equal(t.endsOn, '2027-12-08');
  assert.equal(sessionCount(t.blocks), 18);
});

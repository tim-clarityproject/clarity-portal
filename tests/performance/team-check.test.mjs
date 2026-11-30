// Team performance check (M10, version 5.6): the tool's rules, with no screen.
//   node --import ./tests/scores/register.mjs --test tests/performance/team-check.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ALIGNMENT, ALIGNMENT_SAID, AUTONOMY, AUTONOMY_SAID, QUESTIONS_TITLE, REQUIRED, TOOL_NAME, TOOL_PATH, TRUST,
  addPerson, areaOf, barColours, chartDots, chartFrame, checkFrom, checkTitle, countLine, dotTip, emptyCheck,
  firstName, firstUnanswered, hasAnswers, headline, isComplete, lastMonth, lastWords, newestFinished, nudge,
  options, past, percentAt, question, ratingSteps, removePerson, requiredMessage, restorePerson, savedAnswers,
  setRating, startQuestions, tableRows, trustRows, word,
} from '../../src/lib/teamCheck/model.js';
import { tidyCheck } from '../../src/lib/teamCheck/model.js';
import { HUBS, TOOLS, areaOf as menuAreaOf } from '../../src/lib/navigation.js';
import { planRows } from '../../src/lib/savedItems.js';

// M10's own invented team: [now, at the last check], 1 to 5.
const PPL = [
  { id: 'p1', name: 'Priya Shah', role: 'Head of Operations', t: [5, 4], a: [4, 3], u: [4, 4] },
  { id: 'p2', name: 'Tom Ellis', role: 'Sales Director', t: [2, 4], a: [4, 4], u: [3, 3] },
  { id: 'p3', name: 'Grace Okafor', role: 'Finance Lead', t: [5, 5], a: [5, 4], u: [2, 2] },
  { id: 'p4', name: 'Daniel Reyes', role: 'Product Lead', t: [4, 4], a: [2, 2], u: [4, 4] },
  { id: 'p5', name: 'Leila Haddad', role: 'People Lead', t: [3, 3], a: [2, 2], u: [2, 1] },
];
const NOW = new Date(2026, 10, 14, 12);
const OCTOBER = new Date(2026, 9, 14, 9).toISOString();
const m10 = () => ({
  people: PPL.map((p) => ({ id: p.id, name: p.name, role: p.role, t: p.t[0], a: p.a[0], u: p.u[0] })),
  shared: false,
  last: { at: OCTOBER, people: Object.fromEntries(PPL.map((p) => [p.id, { t: p.t[1], a: p.a[1], u: p.u[1] }])) },
});
const team = (rows, last = null) => ({
  people: rows.map(([name, t, a, u], i) => ({ id: `q${i + 1}`, name, role: '', t, a, u })),
  shared: false,
  last,
});
const words = (s) => s.trim().split(/\s+/).length;

test('trust is Tim’s five levels, lowest first, each with its line', () => {
  assert.deepEqual(TRUST.map((x) => x.label), ['Silent resistance', 'Open resistance', 'Uncommitted', 'Token cheerleader', 'Committed']);
  assert.equal(TRUST[0].hint, 'They seem to go along with you, but quietly work against your decisions.');
  assert.equal(TRUST[1].hint, 'They push back openly on your decisions.');
  assert.equal(TRUST[2].hint, 'They go along with things without really backing them.');
  assert.equal(TRUST[3].hint, 'They say yes to your face, but do little to back it.');
  assert.equal(TRUST[4].hint, 'They back your decisions and act on them as their own.');
  assert.deepEqual(options('t').map((o) => o.value), [1, 2, 3, 4, 5]);
  assert.equal(options('t')[4].hint, TRUST[4].hint);
});

test('alignment and autonomy are five-word scales, said back as sentences', () => {
  assert.deepEqual(ALIGNMENT, ['Not well at all', 'Slightly well', 'Moderately well', 'Very well', 'Extremely well']);
  assert.deepEqual(AUTONOMY, ['None at all', 'A little', 'A moderate amount', 'A lot', 'A great deal']);
  assert.equal(ALIGNMENT_SAID.length, 5);
  assert.equal(AUTONOMY_SAID.length, 5);
  assert.equal(ALIGNMENT_SAID[0], 'doesn’t yet understand what you’re trying to achieve');
  assert.equal(AUTONOMY_SAID[4], 'has a great deal of autonomy to decide how to deliver');
  assert.equal(past(ALIGNMENT_SAID[0]), 'didn’t yet understand what you’re trying to achieve');
  assert.equal(past(ALIGNMENT_SAID[3]), 'understood what you’re trying to achieve very well');
  assert.equal(past(AUTONOMY_SAID[1]), 'had a little autonomy to decide how to deliver');
  assert.deepEqual(options('a').map((o) => o.label), ALIGNMENT);
  assert.equal(options('a')[0].hint, undefined, 'no second line that only repeats the answer (rule 29ap)');
  assert.equal(word('t', 4), 'Token cheerleader');
  assert.equal(word('a', 4), 'Very well');
  assert.equal(word('u', 4), 'A lot');
  assert.equal(word('u', 9), '');
  for (const kind of ['t', 'a', 'u']) for (const o of options(kind)) assert.ok(!/\d/.test(o.label), 'ratings are words, never numbers');
});

test('the questions name the person in curly quotes, word for word', () => {
  const p = { name: 'Priya Shah' };
  assert.equal(question('people'), 'Who reports to you?');
  assert.equal(nudge('people'), 'Add each person you lead directly.');
  assert.equal(question('t', p), 'How much does Priya Shah trust you as their leader?');
  assert.equal(nudge('t'), 'Choose the one that fits best.');
  assert.equal(question('a', p), 'How well does Priya Shah understand what you’re trying to achieve?');
  assert.equal(nudge('a'), 'Think about why it matters and what they’re accountable for.');
  assert.equal(question('u', p), 'How much autonomy does Priya Shah have to decide how to deliver?');
  assert.equal(nudge('u'), 'Think about the boundaries you’ve agreed.');
  assert.equal(countLine(1, 5), 'Person 1 of 5');
  assert.equal(QUESTIONS_TITLE, 'Questions to start with'); // no colon on a label (Stage D UI tester, polish 3)
});

test('the screens: three questions for each person, in the list’s order, and M10’s % bar', () => {
  const steps = ratingSteps(m10());
  assert.equal(steps.length, 15);
  assert.deepEqual(steps.slice(0, 4).map((s) => s.key), ['t:p1', 'a:p1', 'u:p1', 't:p2']);
  assert.deepEqual([steps[0].n, steps[0].of, steps[14].n], [1, 5, 5]);
  assert.deepEqual([0, 1, 2, 3].map((at) => percentAt(at, 5)), [0, 7, 13, 20]);
  assert.equal(percentAt(15, 5), 100);
  assert.equal(percentAt(3, 0), 0);
});

test('the list: adding, removing, Undo, and never a greyed-out button', () => {
  let c = emptyCheck();
  assert.deepEqual(c, { people: [], shared: false, last: null, commit: { id: null, text: '' } });
  assert.equal(requiredMessage(c), 'Add at least one person to carry on.');
  assert.equal(REQUIRED.name, 'Type their name to carry on.');
  assert.equal(hasAnswers(c), false);
  assert.equal(addPerson(c, { id: 'a', name: '   ', role: 'x' }), c, 'no name, nobody added');
  c = addPerson(c, { id: 'a', name: '  Sam   Carter ', role: ' Head of Marketing ' });
  c = addPerson(c, { id: 'b', name: 'Jo', role: '' });
  assert.deepEqual(c.people.map((p) => [p.name, p.role]), [['Sam Carter', 'Head of Marketing'], ['Jo', '']]);
  assert.equal(requiredMessage(c), null);
  assert.equal(firstUnanswered(c), 't:a');
  c = setRating(c, 'a', 't', 5);
  c = setRating(c, 'a', 'a', 4);
  c = setRating(c, 'a', 'u', 9); // not an answer
  assert.equal(firstUnanswered(c), 'u:a');
  c = setRating(c, 'a', 'u', 4);
  assert.equal(firstUnanswered(c), 't:b');
  assert.equal(isComplete(c), false);
  const sam = c.people[0];
  const without = removePerson(c, 'a');
  assert.deepEqual(without.people.map((p) => p.id), ['b']);
  const back = restorePerson(without, sam, 0);
  assert.deepEqual(back.people.map((p) => p.id), ['a', 'b']);
  assert.equal(back.people[0].t, 5, 'Undo brings the answers back too');
  assert.equal(restorePerson(back, sam, 0), back, 'never twice');
});

test('the three named areas', () => {
  assert.equal(areaOf({ a: 4, u: 4 }), 'hp');
  assert.equal(areaOf({ a: 5, u: 3 }), 'ps');
  assert.equal(areaOf({ a: 3, u: 4 }), 'ch');
  assert.equal(areaOf({ a: 3, u: 3 }), '');
  assert.deepEqual(m10().people.map(areaOf), ['hp', 'ps', 'ps', 'ch', '']);
});

test('the opening sentence is a sentence, never a big figure', () => {
  assert.equal(headline(m10()), '1 of your 5 people is in the high-performance area right now.');
  assert.equal(headline(team([['A B', 5, 4, 4], ['C D', 5, 5, 5], ['E F', 1, 1, 1]])), '2 of your 3 people are in the high-performance area right now.');
  assert.equal(headline(team([['A B', 5, 1, 4], ['C D', 5, 2, 5]])), 'None of your 2 people is in the high-performance area right now.');
  // Never "2 of your 2" (the break-it tester, 17 Nov).
  assert.equal(headline(team([['A B', 5, 4, 4], ['C D', 5, 5, 5]])), 'Both of your people are in the high-performance area right now.');
  assert.equal(headline(team([['A B', 5, 4, 4], ['C D', 5, 5, 5], ['E F', 5, 5, 4]])), 'All 3 of your people are in the high-performance area right now.');
  assert.equal(headline(team([['Sam Carter', 5, 5, 5]])), 'Sam is in the high-performance area right now.');
  assert.equal(headline(team([['Sam Carter', 5, 2, 5]])), 'Sam isn’t in the high-performance area right now.');
  assert.equal(headline(emptyCheck()), '');
  // Someone not yet rated is not counted.
  const part = team([['A B', 5, 4, 4], ['C D', null, null, null]]);
  assert.equal(headline(part), 'A is in the high-performance area right now.');
});

test('“now” and “At your last check, in October”: the real month, never “this month”', () => {
  const c = m10();
  assert.equal(lastMonth(c.last, NOW), 'October');
  assert.equal(lastWords(c.last, NOW), 'At your last check, in October');
  assert.equal(lastWords({ at: new Date(2025, 11, 3).toISOString(), people: {} }, NOW), 'At your last check, in December 2025');
  assert.equal(lastWords(null, NOW), '');
  const priya = dotTip(c, c.people[0], NOW);
  assert.equal(priya.value, 'Priya Shah');
  assert.equal(priya.when, 'Now');
  assert.deepEqual(priya.extra, [
    'Priya understands what you’re trying to achieve very well.',
    'Priya has a lot of autonomy to decide how to deliver.',
    'At your last check, in October, Priya understood what you’re trying to achieve moderately well.',
  ]);
  assert.equal(priya.label, 'Priya Shah. Priya understands what you’re trying to achieve very well and has a lot of autonomy to decide how to deliver.');
  const tom = dotTip(c, c.people[1], NOW);
  assert.equal(tom.extra[2], 'It’s the same as at your last check, in October.');
  const leila = dotTip(c, c.people[4], NOW);
  assert.equal(leila.extra[2], 'At your last check, in October, Leila had no autonomy to decide how to deliver.');
  const both = dotTip({ ...c, last: { at: OCTOBER, people: { p1: { t: 3, a: 1, u: 1 } } } }, c.people[0], NOW);
  assert.equal(both.extra[2], 'At your last check, in October, Priya didn’t yet understand what you’re trying to achieve and had no autonomy to decide how to deliver.');
  // A first check, or someone new: nothing is said about a last check.
  assert.equal(dotTip({ ...c, last: null }, c.people[0], NOW).extra.length, 2);
  assert.equal(dotTip({ ...c, last: { at: OCTOBER, people: {} } }, c.people[0], NOW).extra.length, 2);
  for (const p of c.people) for (const line of dotTip(c, p, NOW).extra) assert.ok(!/this month|last month/i.test(line));
});

// The functionality tester, 14 Nov: five people rated the same ran off a
// phone's drawing (twelve off a laptop's). They now stand in rows.
test('the chart: more people on one spot than a row holds stand in rows, all inside the drawing', () => {
  const names = ['Priya Shah', 'Tom Ellis', 'Grace Okafor', 'Daniel Reyes', 'Leila Haddad', 'Sam Carter', 'Alexandra Wu', 'Jo Li', 'Mohammed Khan', 'Christopher Vale', 'Ana Diaz', 'Bo Chen'];
  for (const phone of [true, false]) {
    const f = chartFrame(phone);
    for (const [u, a] of [[1, 1], [3, 3], [4, 4], [5, 5], [1, 5], [5, 1]]) {
      for (const n of [2, 4, 5, 8, 12]) {
        const dots = chartDots(team(names.slice(0, n).map((name) => [name, 3, a, u])), f);
        for (const d of dots) {
          assert.ok(d.x - f.R >= f.PL, `${n} at ${u},${a}: ${d.person.name} starts inside`);
          assert.ok(d.x + f.R + 6 + f.nameWidth(d.person.name) <= f.W, `${n} at ${u},${a}: ${d.person.name}'s name ends inside`);
          assert.ok(d.y - f.R >= f.PT && d.y + f.R <= f.PT + f.ph, `${n} at ${u},${a}: ${d.person.name} is inside, top and bottom`);
        }
        // Every dot is on its own side of the line between the areas (a name may cross it; a dot never does).
        for (const d of dots) {
          assert.ok(u >= 4 ? d.x - f.R > f.midX : d.x + f.R < f.midX, `${n} at ${u},${a}: ${d.person.name} is on the right side of the line`);
          if (n <= 4) assert.ok(a >= 4 ? d.y + f.R < f.midY : d.y - f.R > f.midY, `${n} at ${u},${a}: ${d.person.name} is on the right side of the line, up and down`);
        }
        // No two dots, and no dot and another's name, share a place.
        for (const d of dots) for (const e of dots) {
          if (d === e || Math.abs(d.y - e.y) > 2 * f.R) continue;
          assert.ok(e.x <= d.x || e.x - f.R >= d.x + f.R + 6 + f.nameWidth(d.person.name) - 0.01, `${n} at ${u},${a}: ${e.person.name} clears ${d.person.name}`);
        }
      }
    }
    // Two with room for both: one row, level with the spot, as M10 draws them.
    const few = chartDots(team(names.slice(0, 2).map((name) => [name, 3, 2, 2])), f);
    assert.ok(few.every((d) => Math.abs(d.y - f.Y(2)) < 0.01));
  }
  // Five on a phone: more than one row.
  const ph = chartFrame(true);
  assert.ok(new Set(chartDots(team(names.slice(0, 5).map((name) => [name, 3, 4, 4])), ph).map((d) => d.y)).size > 1);
});

test('the chart: M10’s own measures, dots side by side on a shared spot, the last check’s ring', () => {
  const f = chartFrame(false);
  assert.deepEqual([f.W, f.H, f.R], [680, 440, 8]);
  const ph = chartFrame(true);
  assert.deepEqual([ph.W, ph.H, ph.R], [340, 340, 7]);
  const dots = chartDots(m10(), f);
  assert.equal(dots.length, 5);
  assert.deepEqual(dots.map((d) => d.good), [true, false, false, false, false], 'only High-performance is filled');
  // Priya moved (alignment 3 to 4): a ring where she was; Tom didn’t: no ring.
  assert.ok(dots[0].ring && Math.abs(dots[0].ring.x - f.X(4)) < 0.01 && Math.abs(dots[0].ring.y - f.Y(3)) < 0.01);
  assert.equal(dots[1].ring, null);
  assert.ok(dots[0].line, 'a line from where she was');
  // Two people on one spot sit side by side, R*2+52 apart.
  const shared = chartDots(team([['A B', 3, 3, 3], ['C D', 3, 3, 3]]), f);
  assert.ok(Math.abs((shared[1].x - shared[0].x) - (f.R * 2 + 52)) < 0.01);
  assert.equal(shared[0].y, shared[1].y);
  // Someone not rated has no dot.
  assert.equal(chartDots(team([['A B', 3, 3, 3], ['C D', 3, null, 3]]), f).length, 1);
  // Nothing is cut off. Alone at the right-hand edge, a name goes to the left of its dot ...
  assert.equal(chartDots(team([['Maximilian X', 3, 5, 5]]), ph)[0].nameLeft, true);
  assert.equal(chartDots(m10(), ph).some((d) => d.nameLeft), false, 'M10’s own names stay at the right of their dots');
  assert.equal(chartDots(m10(), f).some((d) => d.nameLeft), false);
  assert.equal([...chartDots(m10(), ph), ...chartDots(m10(), f)].some((d) => d.nameUp), false, 'M10’s own names stay beside their dots');
  // ... and a row on a shared spot there stays inside the drawing, with room for each name.
  const row = chartDots(team([['Eve Li', 3, 5, 5], ['Maximilian X', 3, 5, 5]]), ph);
  assert.ok(row[1].x + ph.R + 6 + ph.nameWidth('Maximilian X') <= ph.W, 'the last name ends inside the drawing');
  // On a phone the two don't fit side by side on High-performance's side of the line, so one stands above the other.
  assert.ok(row[1].y - row[0].y >= ph.R * 2 && row.every((d) => d.x - ph.R > ph.midX && d.y + ph.R < ph.midY));
  // On a laptop they do: side by side, R*2+52 apart or more, both on their side of the line.
  const wideRow = chartDots(team([['Eve Li', 3, 5, 5], ['Maximilian X', 3, 5, 5]]), f);
  assert.ok(wideRow[1].x - wideRow[0].x >= f.R * 2 + 52 - 0.01 && wideRow[0].y === wideRow[1].y && wideRow[0].x - f.R > f.midX);
  const long = chartDots(team([['Maximilian X', 3, 3, 3], ['Bo Y', 3, 3, 3]]), ph);
  assert.ok(long[1].x - long[0].x >= ph.R * 2 + 6 + ph.nameWidth('Maximilian X') + 6 - 0.01, 'a long name has room before the next dot');
});

test('the colour rules: coral marks the alignment of anyone in Chaotic', () => {
  const c = barColours(m10());
  // Daniel is in Chaotic: his alignment is coral and his autonomy grey.
  assert.deepEqual(c.map((x) => x.alignment), ['good', 'good', 'good', 'low', ''], 'Leila’s equal-lowest alignment stays grey while someone is in Chaotic');
  assert.deepEqual(c.map((x) => x.autonomy), ['good', '', '', '', '']);
  assert.deepEqual(c.map((x) => x.trust), ['good', 'low', 'good', '', '']);
  // Two people in Chaotic: both.
  const two = barColours(team([['A', 3, 2, 5], ['B', 3, 3, 4], ['C', 3, 1, 1]]));
  assert.deepEqual(two.map((x) => x.alignment), ['low', 'low', '']);
  assert.deepEqual(two.map((x) => x.autonomy), ['', '', '']);
});

test('the colour rules: with no one in Chaotic, the lowest alignment, ties included', () => {
  const c = barColours(team([['A', 4, 2, 2], ['B', 4, 2, 3], ['C', 4, 3, 3], ['D', 4, 5, 5]]));
  assert.deepEqual(c.map((x) => x.alignment), ['low', 'low', '', 'good']);
  // Everyone at 4 or 5: nothing is coral.
  const high = barColours(team([['A', 4, 4, 4], ['B', 4, 5, 3]]));
  assert.deepEqual(high.map((x) => x.alignment), ['good', 'good']);
  // One person: their own alignment is the lowest.
  assert.deepEqual(barColours(team([['A', 4, 3, 3]])).map((x) => x.alignment), ['low']);
});

test('the colour rules: autonomy is never coral, and trust keeps its single lowest', () => {
  const every = [];
  for (let a = 1; a <= 5; a += 1) for (let u = 1; u <= 5; u += 1) every.push([`P${a}${u}`, ((a + u) % 5) + 1, a, u]);
  const c = barColours(team(every));
  assert.ok(c.every((x) => x.autonomy !== 'low'));
  assert.equal(c.filter((x) => x.trust === 'low').length, 1, 'one coral trust bar, however many share the lowest');
  // Tied lowest trust: the first on the list.
  const tied = barColours(team([['A', 3, 4, 4], ['B', 2, 4, 4], ['C', 2, 4, 4]]));
  assert.deepEqual(tied.map((x) => x.trust), ['', 'low', '']);
  // Everyone Committed: mint, never coral.
  assert.deepEqual(barColours(team([['A', 5, 4, 4], ['B', 5, 4, 4]])).map((x) => x.trust), ['good', 'good']);
  // A Chaotic person's autonomy is grey even at 5.
  assert.equal(barColours(team([['A', 3, 1, 5]]))[0].autonomy, '');
});

test('the trust list and the table say each answer in words', () => {
  const rows = trustRows(m10());
  assert.deepEqual(rows.map((r) => [r.name, r.word, r.tone]), [
    ['Priya Shah', 'Committed', 'good'], ['Tom Ellis', 'Open resistance', 'low'], ['Grace Okafor', 'Committed', 'good'],
    ['Daniel Reyes', 'Token cheerleader', ''], ['Leila Haddad', 'Uncommitted', ''],
  ]);
  assert.equal(rows[1].label, 'Tom Ellis. Trust: Open resistance.');
  const t = tableRows(m10());
  assert.deepEqual(t[3], { id: 'p4', name: 'Daniel Reyes', role: 'Product Lead', alignment: { value: 2, word: 'Slightly well', tone: 'low' }, autonomy: { value: 4, word: 'A lot', tone: '' } });
  assert.deepEqual(t[0].autonomy, { value: 4, word: 'A lot', tone: 'good' });
});

test('Questions to start with: Chaotic first, then trust, then autonomy, each naming its person', () => {
  const qs = startQuestions(m10());
  assert.deepEqual(qs.map((q) => q.kind), ['chaotic', 'trust', 'autonomy']);
  assert.deepEqual(qs.map((q) => q.text), [
    'What would help Daniel Reyes explain the organisation’s intent in their own words?',
    'What has changed for Tom Ellis, and what would rebuild their trust?',
    'Which decisions can Grace Okafor own, and at which colour?', // Stage D, Draft 11 (Tim's answer 10)
  ]);
  for (const q of qs) assert.ok(words(q.text) <= 15, `${words(q.text)} words: ${q.text}`);
});

test('Questions to start with: about 15 words or fewer whatever the name, and only what applies', () => {
  const long = 'Dr. Maria-José Fernández de la Vega y Castellanos';
  const c = team([[long, 4, 2, 5], ['Anne-Marie van der Berg-Smythe the Third', 1, 5, 2], ['Xi', 5, 5, 1]], {
    at: OCTOBER, people: { q2: { t: 4, a: 5, u: 2 } },
  });
  const qs = startQuestions(c);
  assert.deepEqual(qs.map((q) => q.kind), ['chaotic', 'trust', 'autonomy']);
  for (const q of qs) assert.ok(words(q.text) <= 15, `${words(q.text)} words: ${q.text}`);
  assert.ok(qs[0].text.includes(firstName(long)), 'a very long name is said as its first word');
  assert.ok(qs[2].text.includes('Xi'));
  // No last check: no trust question (nothing has fallen). No one in Chaotic or seeking permission: none at all.
  assert.deepEqual(startQuestions(team([['A B', 1, 3, 3]])), []);
  assert.deepEqual(startQuestions(team([['A B', 1, 5, 5]])), []);
  // The biggest fall in trust is the one asked about; the Chaotic person is never asked about twice.
  const falls = team([['A', 3, 2, 5], ['B', 3, 3, 3], ['C', 1, 3, 3]], { at: OCTOBER, people: { q1: { t: 5, a: 2, u: 5 }, q2: { t: 4, a: 3, u: 3 }, q3: { t: 4, a: 3, u: 3 } } });
  assert.deepEqual(startQuestions(falls).map((q) => [q.kind, q.id]), [['chaotic', 'q1'], ['trust', 'q3']]);
  // Never more than three.
  assert.ok(startQuestions(m10()).length <= 3);
  // A first check with nobody in Chaotic: every Permission seeker is asked about, up to three (Phase 8a follow-up, step 2).
  const seekers2 = team([['Ana', 3, 5, 1], ['Ben', 3, 5, 2], ['Cy', 3, 5, 5]]);
  assert.deepEqual(startQuestions(seekers2).map((q) => [q.kind, q.id]), [['autonomy', 'q1'], ['autonomy', 'q2']]);
  const seekers4 = team([['Ana', 3, 5, 1], ['Ben', 3, 5, 2], ['Cal', 3, 4, 1], ['Dee', 3, 4, 2]]);
  assert.deepEqual(startQuestions(seekers4).map((q) => q.kind), ['autonomy', 'autonomy', 'autonomy']);
});

test('a new check starts from the last one’s people, with nothing answered', () => {
  const done = m10();
  const records = [
    { id: 'old', status: 'completed', answers: savedAnswers(done), shared: true, finishedAt: OCTOBER },
    { id: 'older', status: 'completed', answers: savedAnswers(team([['Z', 1, 1, 1]])), finishedAt: new Date(2026, 8, 1).toISOString() },
    { id: 'draft', status: 'draft', answers: savedAnswers(team([['Y', 1, 1, 1]])), updatedAt: new Date(2026, 10, 1).toISOString() },
    { id: 'gone', status: 'completed', gone: true, answers: savedAnswers(team([['X', 1, 1, 1]])), finishedAt: new Date(2026, 10, 2).toISOString() },
  ];
  const before = newestFinished(records);
  assert.equal(before.at, OCTOBER);
  const next = emptyCheck(before);
  assert.deepEqual(next.people.map((p) => [p.id, p.name, p.t, p.a, p.u]), PPL.map((p) => [p.id, p.name, null, null, null]));
  assert.equal(next.shared, true, 'who can see it carries over');
  assert.deepEqual(next.last.people.p2, { t: 2, a: 4, u: 3 });
  assert.equal(next.last.at, OCTOBER);
  assert.equal(newestFinished(records, 'old').people[0].name, 'Z');
  assert.equal(newestFinished([]), null);
});

test('saving: the answers go round trip, and a damaged row reads as not answered', () => {
  const c = m10();
  const saved = savedAnswers(c);
  assert.equal(saved.version, 1);
  assert.deepEqual(saved.people[1], { id: 'p2', name: 'Tom Ellis', role: 'Sales Director', trust: 2, alignment: 4, autonomy: 3, working: '' });
  assert.equal(saved.commit, null);
  // Stage D, Draft 11: what's working and the commit come back too; an older row reads with neither.
  assert.deepEqual(checkFrom(saved, false), { ...c, people: c.people.map((p) => ({ ...p, w: '' })), commit: { id: null, text: '' } });
  assert.equal(isComplete(c), true);
  assert.deepEqual(checkFrom(null), { people: [], shared: false, last: null, commit: { id: null, text: '' } });
  const odd = checkFrom({ people: [{ id: 'a', name: 'A', trust: 7, alignment: '3', autonomy: 2 }, { name: 'no id' }, null], last: { at: OCTOBER, people: { a: { t: 1 } } } });
  assert.deepEqual(odd.people, [{ id: 'a', name: 'A', role: '', t: null, a: null, u: 2, w: '' }]);
  assert.equal(odd.last, null);
  assert.equal(checkTitle(NOW), 'November team check');
  assert.equal(checkTitle('nonsense').endsWith(' team check'), true);
});

test('the tool has its tile, its one time and its place in the lists', () => {
  assert.equal(TOOLS.team.name, TOOL_NAME);
  assert.equal(TOOLS.team.to, TOOL_PATH);
  assert.match(TOOLS.team.time, /^~\d+ minutes$/);
  assert.ok(HUBS.interpersonal.groups.some((g) => g.tools.includes('team')));
  assert.equal(menuAreaOf(TOOL_PATH), 'interpersonal');
  const rows = planRows({
    toolAnswers: [
      { id: 'r1', tool: 'team_check', title: 'November team check', status: 'completed', answers: savedAnswers(m10()), createdAt: NOW.toISOString(), updatedAt: NOW.toISOString(), finishedAt: NOW.toISOString() },
      { id: 'r2', tool: 'team_check', title: 'November team check', status: 'draft', answers: savedAnswers(m10()), createdAt: NOW.toISOString(), updatedAt: NOW.toISOString() },
    ],
  }, '2026-11-14');
  assert.equal(rows.length, 2);
  assert.deepEqual([rows[0].title, rows[0].typeLabel, rows[0].area, rows[0].isDraft, rows[0].dateLabel], ['November team check', 'Team performance check', 'interpersonal', false, 'Today']);
  assert.equal(rows[0].to.path, TOOL_PATH);
  assert.equal(rows[0].to.state.checkId, 'r1');
  assert.equal(rows[1].isDraft, true);
  assert.equal(rows[1].edit.path, TOOL_PATH, 'a draft carries on from the list');
});

// The break-it tester, 14 Nov: whatever a device kept as a draft, the
// screens get a check they can draw.
test('a check out of whatever a device kept: always the right shape', () => {
  const good = { people: [{ id: 'p1', name: 'Priya Shah', role: 'Head of Operations', t: 4, a: 3, u: null, w: 'Owns the Monday numbers' }], shared: true, last: { at: '2026-10-01T09:00:00.000Z', people: { p1: { t: 4, a: 4, u: 3 } } }, commit: { id: 'p1', text: 'Ask her on Tuesday' } };
  assert.deepEqual(tidyCheck(good), good, 'a good check is left as it is');
  for (const bad of [null, undefined, 5, 'x', [], [good]]) assert.deepEqual(tidyCheck(bad), { people: [], shared: false, last: null, commit: { id: null, text: '' } });
  const t = tidyCheck({
    people: [null, 5, 'x', { id: 1, name: 'A number for an id' }, { name: 'No id' }, { id: 'q', name: '   ' }, { id: 'p', name: 'Pat', role: {}, t: 9, a: -1, u: 3 }, { id: 'p', name: 'Same id', t: 3, a: 3, u: 3 }],
    shared: 'yes',
    last: { at: 'x', people: 'x' },
  });
  assert.deepEqual(t, { people: [{ id: 'p', name: 'Pat', role: '', t: null, a: null, u: 3, w: '' }], shared: false, last: null, commit: { id: null, text: '' } });
  assert.equal(tidyCheck({ people: 'x', last: 5 }).people.length, 0);
  assert.equal(tidyCheck({ people: [], last: { at: '2026-10-01', people: { p: null, q: 5, r: { t: 3, a: 3, u: 3 } } } }).last.people.r.t, 3);
});

test('The team chart: no name comes within 4px of an area’s name, wherever the person stands (Phase 8a follow-up, step 2)', () => {
  const near = (a, b) => {
    const dx = Math.max(0, Math.max(a.left, b.left) - Math.min(a.right, b.right));
    const dy = Math.max(0, Math.max(a.top, b.top) - Math.min(a.bottom, b.bottom));
    return dx && dy ? Math.hypot(dx, dy) : Math.max(dx, dy);
  };
  for (const phone of [true, false]) {
    const f = chartFrame(phone);
    for (const name of ['Jo', 'Priya Shah', 'Maximilian Alexander']) {
      for (let u = 1; u <= 5; u += 1) {
        for (let a = 1; a <= 5; a += 1) {
          const [d] = chartDots(team([[name, 3, a, u]]), f);
          const box = nameBox(d, f);
          for (const l of f.labels) assert.ok(near(box, l) >= 4, `${phone ? 'phone' : 'laptop'}: ${name} at autonomy ${u}, alignment ${a} is ${near(box, l).toFixed(1)}px from an area’s name`);
          assert.ok(box.left >= 0 && box.right <= f.W, `${name} at ${u}, ${a} runs off the drawing`);
        }
      }
    }
  }
  // The case found on a phone: alone at the bottom right (Chaotic), the name no longer runs into "Chaotic".
  const [low] = chartDots(team([['Priya Shah', 3, 1, 5]]), chartFrame(true));
  assert.notEqual(low.name.side, 'right');
});

// Where a dot's first name is drawn, as a box (the same width estimate the chart uses).
function nameBox(d, f) {
  const w = f.nameWidth(d.person.name);
  const left = d.name.anchor === 'end' ? d.name.x - w : d.name.anchor === 'middle' ? d.name.x - w / 2 : d.name.x;
  return { left, right: left + w, top: d.name.y - f.nameSize * 0.75, bottom: d.name.y + f.nameSize * 0.25 };
}

test('The team chart: names never run through another dot or name, nor off the drawing (the break-it tester, 17 Nov)', () => {
  const hit = (a, b) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 0.5 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 0.5;
  const teams = [
    // neighbouring spots, long first names on a row
    [['Christopher A', 3, 3, 2], ['Max B', 3, 3, 3], ['Jordan C', 3, 3, 4], ['Bea D', 3, 3, 5]],
    [['Alexandria A', 3, 5, 1], ['Bartholomew B', 3, 5, 2], ['Constantine C', 3, 5, 3], ['Dominique D', 3, 5, 4], ['Evangeline E', 3, 5, 5]],
    // two long names sharing a spot at the right-hand edge
    [['Wolfgangamadeus Mozart', 3, 4, 5], ['Bartholomew-Johnson Smith', 3, 4, 5]],
    [['Jo A', 3, 2, 5], ['Al B', 3, 2, 5], ['Ann C', 3, 2, 5]],
  ];
  for (const phone of [true, false]) {
    const f = chartFrame(phone);
    for (const rows of teams) {
      const dots = chartDots(team(rows), f);
      const names = dots.map((d) => nameBox(d, f));
      const marks = dots.map((d) => ({ left: d.x - f.R, right: d.x + f.R, top: d.y - f.R, bottom: d.y + f.R }));
      names.forEach((n, i) => {
        assert.ok(n.left >= 0 && n.right <= f.W, `${phone ? 'phone' : 'laptop'}: “${dots[i].person.name}” runs off the drawing`);
        marks.forEach((m, j) => { if (j !== i) assert.ok(!hit(n, m), `${phone ? 'phone' : 'laptop'}: “${dots[i].person.name}” runs through ${dots[j].person.name}’s dot`); });
        names.forEach((o, j) => { if (j < i) assert.ok(!hit(n, o), `${phone ? 'phone' : 'laptop'}: “${dots[i].person.name}” runs into “${dots[j].person.name}”`); });
      });
    }
  }
});

// Stage D question rules (the UI tester's fault 5): a rating question can be skipped; the person stays off the results,
// the check can still finish, and the skip is kept and read back.
test('a skipped rating: off the results, the check still finishes, kept round trip', async () => {
  const m = await import('../../src/lib/teamCheck/model.js');
  let c = m.addPerson(m.addPerson(m.emptyCheck(), { id: 'p1', name: 'Priya Shah' }), { id: 'p2', name: 'Tom Ellis' });
  for (const k of ['t', 'a', 'u']) c = m.setRating(c, 'p1', k, 4);
  c = m.setRating(m.setRating(c, 'p2', 't', 3), 'p2', 'a', 5);
  assert.equal(m.firstUnanswered(c), 'u:p2');
  assert.equal(m.isComplete(c), false);
  c = m.skipRating(c, 'p2', 'u');
  assert.equal(m.firstUnanswered(c), null);
  assert.equal(m.isComplete(c), true);
  assert.deepEqual(m.ratedPeople(c).map((p) => p.id), ['p1']);
  const back = m.checkFrom(m.savedAnswers(c));
  assert.deepEqual(back.people.find((p) => p.id === 'p2').s, ['u']);
  assert.deepEqual(m.tidyCheck(c).people.find((p) => p.id === 'p2').s, ['u']);
  // Answered later, the skip goes.
  const later = m.setRating(c, 'p2', 'u', 2);
  assert.equal(later.people.find((p) => p.id === 'p2').s, undefined);
  assert.deepEqual(m.ratedPeople(later).map((p) => p.id), ['p1', 'p2']);
  // Everything skipped: nobody rated, so not finished.
  let none = m.addPerson(m.emptyCheck(), { id: 'x', name: 'Xi' });
  for (const k of ['t', 'a', 'u']) none = m.skipRating(none, 'x', k);
  assert.equal(m.firstUnanswered(none), null);
  assert.equal(m.isComplete(none), false);
});

// Stage E, decision 7: each part of the results shows who answered its questions and says how many skipped,
// on screen and in the PDF ("1 person skipped this question." or "2 people…"), never leaving someone off without a word.
test('a skipped answer is said: "1 person skipped this question.", per part, on screen and in the PDF', async () => {
  const m = await import('../../src/lib/teamCheck/model.js');
  const { teamCheckPdf } = await import('../../src/lib/pdf/docs/teamCheck.js');
  let c = m.emptyCheck();
  for (const [id, name] of [['p1', 'Priya Shah'], ['p2', 'Tom Ellis'], ['p3', 'Ana Ruiz']]) c = m.addPerson(c, { id, name });
  for (const k of ['t', 'a', 'u']) c = m.setRating(c, 'p1', k, 4);
  c = m.skipRating(m.setRating(m.setRating(c, 'p2', 'a', 5), 'p2', 'u', 5), 'p2', 't');
  c = m.skipRating(m.skipRating(m.setRating(c, 'p3', 't', 2), 'p3', 'a'), 'p3', 'u');
  assert.equal(m.isComplete(c), true);
  assert.deepEqual(m.chartPeople(c).map((p) => p.id), ['p1', 'p2'], 'the chart has whoever answered alignment and autonomy');
  assert.deepEqual(m.trustPeople(c).map((p) => p.id), ['p1', 'p3'], 'Trust has whoever answered it');
  assert.equal(m.skippedLine(c, 'chart'), '1 person skipped this question.');
  assert.equal(m.skippedLine(c, 'trust'), '1 person skipped this question.');
  assert.equal(m.headline(c), 'Both of your people are in the high-performance area right now.');
  assert.deepEqual(m.tableRows(c).map((r) => r.id), ['p1', 'p2']);
  assert.deepEqual(m.trustRows(c).map((r) => [r.id, r.tone]), [['p1', ''], ['p3', 'low']], 'the lowest trust among those who answered it');
  // Two people.
  let d = m.emptyCheck();
  for (const id of ['a', 'b', 'c']) d = m.addPerson(d, { id, name: id.toUpperCase() });
  for (const k of ['t', 'a', 'u']) d = m.setRating(d, 'a', k, 3);
  for (const id of ['b', 'c']) d = m.skipRating(m.setRating(m.setRating(d, id, 'a', 2), id, 'u', 2), id, 't');
  assert.equal(m.skippedLine(d, 'trust'), '2 people skipped this question.');
  assert.equal(m.skippedLine(d, 'chart'), '');
  // Answered later, the line goes.
  assert.equal(m.skippedLine(m.setRating(c, 'p2', 't', 3), 'trust'), '');
  // The PDF says the same under each part.
  const pdf = teamCheckPdf({ check: c, person: 'Sam Carter', createdAt: new Date('2026-11-30T10:00:00Z') });
  const texts = (title) => pdf.sections.find((s) => s.title === title).blocks.filter((b) => b.type === 'text').map((b) => b.text);
  assert.deepEqual(texts('Alignment and autonomy'), ['1 person skipped this question.']);
  assert.deepEqual(texts('Trust'), ['1 person skipped this question.']);
  assert.equal(pdf.sections.find((s) => s.title === 'Trust').blocks[0].rows.length, 2);
});

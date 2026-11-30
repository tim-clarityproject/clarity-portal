// The example report: Tessaline Partners (Draft 8, approved 27 Nov 2026,
// 12:27; ~/Downloads/clarity-phase-6a/health-check-restyle/
// health-check-example-tessaline.md). Runs the real scoring (methods M20.1,
// version 1.4, through src/health-check/words.js) on the example and checks
// every result the brief lists, word for word: each project's percentage and
// state, the order with its attention scores, the headline, the Success Factor
// gap line and the three questions to start with; then that the example's PDF
// says the same. Run with npm run test:healthcheck.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GAP_LINE, headlineLine, headlineSentence, resultsModel, stateWords } from '../../src/health-check/words.js';
import { m20AttentionScore } from '../../src/lib/scores/m20.js';
import { EXAMPLE } from '../../src/health-check/example.js';

const model = () => resultsModel(EXAMPLE.draft, { asOf: EXAMPLE.asOf, theirs: true });

test('the example is Tessaline Partners, as Draft 8 gives it', () => {
  assert.equal(EXAMPLE.org, 'Tessaline Partners');
  assert.equal(`${EXAMPLE.org}, ${EXAMPLE.team}`, 'Tessaline Partners, investment committee');
  assert.equal(EXAMPLE.date, 'Mon 16 Nov');
  assert.equal(EXAMPLE.asOf, '2026-11-16');
  assert.deepEqual(EXAMPLE.intro, [
    'Tessaline Partners is an invented private equity firm in New York, to show what you’ll get.',
    'It manages $4.1bn, and its last fund was $1.6bn.',
    'Its investment committee rated 7 projects against 4 Success Factors.',
  ]);
  assert.equal(EXAMPLE.draft.objective, 'Close Fund IV at $2.5bn by the end of 2028.');
  assert.equal(EXAMPLE.draft.importantLine, 50);
  assert.deepEqual(EXAMPLE.draft.csfs.map((f) => [f.text, f.level]), [
    ['Win the best deals before they reach auction', 3],
    ['Create value in every portfolio company', 2],
    ['Earn the trust of top-tier investors', 2],
    ['Keep our best dealmakers', 1],
  ]);
});

test('every percentage and state, most in need of attention first, with its attention score', () => {
  const { rows, line } = model();
  assert.equal(line, 50);
  assert.deepEqual(rows.map((r) => [r.n, r.text, `${r.pct}%`, stateWords(r), m20AttentionScore(r.importance, r.progress, r.resource).toFixed(1)]), [
    [1, 'Portfolio AI value programme', '68%', 'Needs managing', '34.0'],
    [2, 'Fund IV first close and investor roadshow', '51%', 'Needs attention', '33.7'],
    [3, 'Investor portal with live reporting', '49%', 'Less important', '21.3'],
    [4, 'New sector thesis: longevity and human performance', '54%', 'Too early to tell', '21.2'],
    [5, 'Hudson Yards office move', '24%', 'Less important', '11.8'],
    [6, 'Founder network for proprietary deals', '54%', 'Moving well', '10.2'],
    [7, 'Analyst academy', '24%', 'Less important', '4.4'],
  ]);
  assert.deepEqual(rows.map((r) => r.dates), [
    ['Started Mar 2026', 'Due to finish Jan 2027'],
    ['Started Apr 2026', 'Due to finish Mar 2027'],
    ['Started Jun 2026', 'Due to finish Jun 2027'],
    ['Started Nov 2026', 'Due to finish Sep 2027'],
    ['Started Jul 2026', 'Due to finish Apr 2027'],
    ['Started Jan 2026', 'Due to finish Jun 2027'],
    ['Started Sep 2026', 'Due to finish Aug 2027'],
  ]);
});

test('the headline, in their words, with what needs them on its own line', () => {
  const { headline } = model();
  assert.equal(headlineLine(headline, true), '1 of their 4 important projects is moving well.');
  assert.equal(headline.rest, '1 needs managing, 1 needs attention and 1 is too early to tell.');
});

test('the Success Factor gap line: only Keep our best dealmakers has no project rating it High', () => {
  const { gaps, factors } = model();
  assert.deepEqual(gaps.map((id) => factors.find((f) => f.id === id).text), ['Keep our best dealmakers']);
  assert.equal(GAP_LINE, 'No project strongly supports this yet.');
});

test('the three questions to start with, word for word', () => {
  assert.deepEqual(model().questions.map((q) => `${q.label}: ${q.question} ${q.reason}`), [
    'Timing: Is “Portfolio AI value programme” worth a sprint of extra resource to finish by Jan 2027, or should its timeline change? They rated its progress “Fair”, and it’s due to finish in 2 months.',
    'Progress: What would get “Fund IV first close and investor roadshow” back on track? They rated its progress “Bad”, and it’s above their line for important.',
    'Resource: Is “Hudson Yards office move” worth the resource it takes? They rated its resource requirements “Very high”, and its strategic importance is 24%.',
  ]);
});

test('the example’s PDF says the same: the headline, every project, the gap line and the questions', async () => {
  const { healthCheckPdf } = await import('../../src/lib/pdf/docs/healthCheck.js');
  const { textOf } = await import('../../src/lib/pdf/emoji.js');
  const spec = healthCheckPdf({ organisation: EXAMPLE.org, completedAt: `${EXAMPLE.asOf}T09:00:00`, draft: EXAMPLE.draft, theirs: true });
  const text = textOf(spec);
  const { headline, rows, questions } = model();
  const want = [
    EXAMPLE.org, EXAMPLE.draft.objective, headlineLine(headline, true), headline.rest, GAP_LINE,
    ...rows.map((r) => r.text), ...rows.map((r) => `${r.pct}%`),
    // in the example's voice, as the example page says it (the functionality tester, 30 Nov)
    ...questions.flatMap((q) => [q.question, q.reason]),
    // After the chart, how to read it (PDF rules 20 and 21), not the headline again.
    'Projects higher up matter more to the Success Factors, and those further right are moving better.',
  ];
  for (const w of want) assert.ok(text.includes(w), `the PDF has “${w}”`);
  // The headline is stated once, in At a glance (the lead's call on the UI tester's finding 6, 30 Nov).
  assert.equal(text.filter((t) => t.includes(headlineLine(headline, true))).length, 1, 'the headline is stated once');
  assert.ok(!text.some((t) => t.includes(headlineSentence(headline))), 'the headline isn’t repeated as one sentence after the chart');
  // The example's voice throughout: "1 of their 4", "They rated", "their line", never the reader's own.
  assert.ok(text.some((t) => t.includes('1 of their 4 important projects is moving well.')), 'the headline says “their”');
  assert.ok(text.filter((t) => /^They rated /.test(t)).length === questions.length, 'every reason says “They rated”');
  assert.ok(text.some((t) => t.includes('above their line for important')));
  for (const t of text) assert.ok(!/\b(your|You rated|you rated)\b/.test(t), `nothing in the example’s PDF says “your” or “You rated”: “${t}”`);
});

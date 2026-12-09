// The step frame (NEXT.md 8 Dec 00:00, item 3, and 00:35, answer 6): no "Step 6 of 11" anywhere, the progress line
// only ever moving forward and full on the last step whichever questions show (B18 is moot), Back at the top left
// beside the tool's name (rule 29o), and Next alone on a step that can be left empty. The browser walk is
// tests/tools/step-frame.mjs; the design check's own fixtures are tool-frame in tests/design/design-rules.test.mjs.
//
//   node --import ./tests/scores/register.mjs --test tests/performance/tool-frame.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { percentWidth, progressWidth, progressWords, stepSkip, toolNameForm } from '../../src/components/design/stepFrame.js';
import { toolShortName } from '../../src/lib/navigation.js';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));

test('the line starts with a short filled start and is full on the last step, whatever the count', () => {
  for (const steps of [2, 3, 5, 7, 11, 14, 40]) {
    assert.ok(progressWidth({ step: 1, steps }) > 0, `step 1 of ${steps}`);
    assert.equal(progressWidth({ step: steps, steps }), 100, `last of ${steps}`);
    assert.equal(progressWidth({ step: 2, steps, last: true }), 100, 'a step marked last is full');
    let prev = null;
    for (let step = 1; step <= steps; step += 1) {
      const w = progressWidth({ step, steps, prev });
      if (prev) assert.ok(w > prev.width || w === 100, `step ${step} of ${steps} moves on (${prev.width} to ${w})`);
      prev = { step, width: w };
    }
  }
  assert.equal(progressWidth({ step: 1, steps: 1 }), 100 / 3);
});

// C7-T14 (NEXT.md 8 Dec 17:22 §3.9): the First check-in's line stayed at 8% for its first three screens (27 steps);
// with no floor every screen moves it on, from the first.
test('a long tool’s line moves on every screen from the first (no 8% floor)', () => {
  for (const steps of [23, 27, 29, 40]) {
    let prev = -1;
    for (let i = 0; i < steps; i += 1) {
      const percent = Math.round((i / (steps - 1)) * 100);
      const w = percentWidth({ percent, steps, last: i === steps - 1 });
      assert.ok(w > prev, `screen ${i + 1} of ${steps} moves on (${prev} to ${w})`);
      assert.ok(w > 0, 'something shows from the first screen');
      prev = w;
    }
    let p2 = null;
    for (let step = 1; step <= steps; step += 1) {
      const w = progressWidth({ step, steps, prev: p2 });
      if (p2) assert.ok(w > p2.width, `even steps: ${step} of ${steps} moves on`);
      p2 = { step, width: w };
    }
    assert.ok(progressWidth({ step: 2, steps }) < 8, 'no floor holds the second screen at 8%');
  }
});

test('it only ever moves forward: questions added ahead never pull it back; only Back shows an earlier share', () => {
  // The Daily plan's day grows two questions once a to-do is picked: 4 steps become 6.
  const at3of4 = progressWidth({ step: 3, steps: 4 });
  const sameStepMore = progressWidth({ step: 3, steps: 6, prev: { step: 3, width: at3of4 } });
  assert.equal(sameStepMore, at3of4, 'the same step with more ahead keeps its width');
  const on = progressWidth({ step: 4, steps: 9, prev: { step: 3, width: at3of4 } });
  assert.ok(on >= at3of4, `a move on never shows less (${at3of4} to ${on})`);
  // The Life balance review with "What makes … not …?" left out (cycle 3's B18): the last screen is still full.
  assert.equal(progressWidth({ step: 13, steps: 13, prev: { step: 12, width: 92 } }), 100);
  // Back shows the earlier step's own share.
  const back = progressWidth({ step: 2, steps: 9, prev: { step: 4, width: on } });
  assert.ok(back < on, 'Back shows less');
});

test('screen readers hear how far along, never a step count', () => {
  assert.equal(progressWords(40), '40% done');
  assert.equal(progressWords(33.4), '33% done');
  assert.doesNotMatch(progressWords(50), /step|of/i);
});

test('Skip shows only where Next would be blocked or isn’t there, or does another job; never on a required step', () => {
  assert.deepEqual(stepSkip({ hasNext: true }), { show: false, why: null }, 'a step that can be left empty: Next alone');
  assert.deepEqual(stepSkip({ hasNext: true, blocked: true }), { show: true, why: 'blocked' });
  assert.deepEqual(stepSkip({ hasNext: false }), { show: true, why: 'no-next' }, 'a one-tap answer');
  assert.deepEqual(stepSkip({ hasNext: true, leaves: true }), { show: true, why: 'leave' }, '"Do this later"');
  for (const s of [{ hasNext: false }, { hasNext: true, blocked: true }, { hasNext: true, leaves: true }]) {
    assert.deepEqual(stepSkip({ ...s, allowed: false }), { show: false, why: null }, 'a required step never shows it');
  }
});

// Every file under src: no step counter written into anything people see.
function* files(dir) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) yield* files(p);
    else if (/\.(jsx?|mjs)$/.test(name)) yield p;
  }
}
const withoutComments = (text) => text.replace(/\/\*[\s\S]*?\*\//g, '').split('\n').map((l) => l.replace(/(^|[^:'"`])\/\/.*$/, '$1')).join('\n');

test('no step counter in the source: "Step ${…} of", "Step {…} of", "Question ${…} of" or a written "Step 2 of 3"', () => {
  const found = [];
  const COUNTERS = [/[`'"]\s*(?:Step|Question) \$\{[^}]*\} of/, />\s*(?:Step|Question) \{[^}]*\} of/, /[`'">]\s*(?:Step|Question) \d+ of \d+/];
  // The one exception: a tool opened straight in from a coach's standing link draws a calm "Step 3 of 8" for screen
  // sharing (NEXT.md 9 Dec 17:55, Tim's Need), written once in straightIn.js and drawn only under StraightInContext.
  const ALLOWED = new Set(['src/components/design/straightIn.js']);
  for (const file of files(join(ROOT, 'src'))) {
    if (ALLOWED.has(relative(ROOT, file))) continue;
    const text = withoutComments(readFileSync(file, 'utf8'));
    text.split('\n').forEach((line, n) => {
      if (COUNTERS.some((re) => re.test(line))) found.push(`${relative(ROOT, file)}:${n + 1}: ${line.trim().slice(0, 100)}`);
    });
  }
  // Add client's set-up (ClientPanels.jsx) follows the frame too since B64 (cycle 5): no file is left out.
  assert.deepEqual(found, [], found.join('\n'));
});

test('the frames draw no Back at the foot and no step counter at the top', () => {
  const blocks = readFileSync(join(ROOT, 'src/components/design/Blocks.jsx'), 'utf8');
  const guided = readFileSync(join(ROOT, 'src/components/design/GuidedTool.jsx'), 'utf8');
  const stepFrame = readFileSync(join(ROOT, 'src/pages/performance/StepFrame.jsx'), 'utf8');
  const toolFrame = blocks.slice(blocks.indexOf('export function ToolFrame'), blocks.indexOf('\n}\n', blocks.indexOf('export function ToolFrame')));
  for (const [what, src] of [['ToolFrame', toolFrame], ['GuidedTool', withoutComments(guided)], ['StepFrame', withoutComments(stepFrame)]]) {
    assert.doesNotMatch(src, /ds-tool-back["\s]|ds-guide-back/, `${what} has no Back link at the foot`);
    assert.doesNotMatch(src, /Step \$\{/, `${what} draws no step counter`);
  }
  assert.match(toolFrame, /<ToolTopRow/);
  assert.match(guided, /<ToolTopRow/);
  // The straight-in count only where StraightInContext says so (a step's own words first: the Health Check's
  // "Project 2 of 7", 186).
  assert.match(guided, /straightIn && !last && <span className="ds-guide-count">\{(whereWords \|\| )?stepCountWords\(/);
});

// B75 (cycle 5): the top row's name is the whole name while it fits, else the tool's short name, else wrapped; never cut.
test('a long tool name takes its short name where it would be cut, and wraps where even that won’t fit', () => {
  assert.equal(toolShortName('Weekly performance debrief'), 'Debrief');
  assert.equal(toolShortName('Monthly Hardware and Software review'), 'Monthly review');
  assert.equal(toolShortName('Team performance check'), 'Team check');
  assert.equal(toolShortName('Prepare for a difficult conversation'), 'Difficult conversation');
  assert.equal(toolShortName('Individual Performance Dashboard'), 'Dashboard');
  assert.equal(toolShortName('Daily plan'), null, 'a short name already: nothing shorter');
  assert.equal(toolShortName('Somebody’s own words'), null);
  assert.equal(toolNameForm({ form: 'full', fits: true, hasShort: true }), 'full');
  assert.equal(toolNameForm({ form: 'full', fits: false, hasShort: true }), 'short');
  assert.equal(toolNameForm({ form: 'short', fits: true, hasShort: true }), 'short');
  assert.equal(toolNameForm({ form: 'short', fits: false, hasShort: true }), 'wrap');
  assert.equal(toolNameForm({ form: 'full', fits: false, hasShort: false }), 'wrap');
  const css = readFileSync(join(ROOT, 'src/components/design/blocks.css'), 'utf8');
  const rule = css.slice(css.indexOf('.ui-root .ds-tool-name {'), css.indexOf('}', css.indexOf('.ui-root .ds-tool-name {')));
  assert.doesNotMatch(rule, /text-overflow:\s*ellipsis/, 'the name is never drawn cut with "…"');
});

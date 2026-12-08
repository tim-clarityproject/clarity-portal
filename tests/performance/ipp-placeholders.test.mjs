// No sector words inside the Individual Performance Plan's boxes (Tim, 7 Dec 23:41: "We don't want specific text like
// that in textboxes unique to certain sectors"; NEXT.md 7 Dec 23:45). A box's example is the same for everyone and shows
// the shape of a good answer; role-based examples sit behind "See an example". Tim's "Coaching clients" was
// ObjectiveEditor's own default, the same for every person (never from his role).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PLAN_PLACEHOLDERS, STRATEGY_EXAMPLES } from '../../src/content/planBuilder.js';
import { withRoleWords } from '../../src/lib/roleWords.js';

const read = (f) => readFileSync(new URL(`../../${f}`, import.meta.url), 'utf8');
// Role and sector words that never belong inside a box's example.
const SECTOR = /\b(coach(es|ing)?|clients?|customers?|team|squad|players?|club|season|revenue|sales|patients?|ward|board|owners?|staff|business|company|pupils?|students?|matter|fees|training|pre-season)\b/i;
const FILES = [
  'src/pages/performance/PlanBuilder.jsx',
  'src/pages/performance/PlanPartPanel.jsx',
  'src/pages/performance/PlanListParts.jsx',
  'src/components/design/ObjectiveEditor.jsx',
  'src/components/design/HabitEditor.jsx',
];

test('the plan\'s box examples are neutral, the words the entry gives', () => {
  assert.equal(PLAN_PLACEHOLDERS.mission, 'e.g. The difference you want your work to make');
  assert.equal(PLAN_PLACEHOLDERS.objective, 'e.g. A result you can count, with a target and a date');
  assert.equal(PLAN_PLACEHOLDERS.strategy, 'e.g. A way of working you’ll keep doing');
  for (const [key, words] of Object.entries(PLAN_PLACEHOLDERS)) assert.doesNotMatch(words, SECTOR, key);
});

test('no box in the plan has a sector word in its example, written in place or chosen by role', () => {
  for (const f of FILES) {
    const src = read(f);
    for (const m of src.matchAll(/placeholder\s*=\s*\{?\s*(['`"])([^'`"]*)\1/g)) assert.doesNotMatch(m[2], SECTOR, `${f}: ${m[2]}`);
    assert.doesNotMatch(src, /placeholder=\{[A-Z_]+\[role\]\}/, `${f} picks a box's example by role`);
    assert.doesNotMatch(src, /Coaching clients|Training sessions/, f);
  }
  assert.doesNotMatch(read('src/content/planBuilder.js'), /MISSION_PLACEHOLDER|STRATEGY_IDEAS/);
});

test('the Strategies examples speak in each person\'s own words', () => {
  const head = STRATEGY_EXAMPLES.map((x) => withRoleWords(x, { role: 'head_coach', country: 'AU' }));
  const ceo = STRATEGY_EXAMPLES.map((x) => withRoleWords(x, { role: 'ceo_executive', country: 'GB' }));
  assert.equal(head.length, 3);
  assert.ok(head.some((x) => /squad/.test(x)) && head.some((x) => /board or owners/.test(x)), head.join(' | '));
  assert.ok(ceo.some((x) => /my team/.test(x)) && ceo.some((x) => /my board /.test(x)), ceo.join(' | '));
  for (const x of [...head, ...ceo]) assert.doesNotMatch(x, /\[/);
});

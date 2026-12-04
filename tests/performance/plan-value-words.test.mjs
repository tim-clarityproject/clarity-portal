// Plans are described by the value they give, never by a list of tools (follow-ups 11b and 11c; Tim, 4 Dec: "it needs to
// be 'value provided to the user' language, not referring to the tools"). The value lines live once, in
// src/lib/plans/planWords.js; every page, pop-up and email reads them from there. The Terms (src/content/legal.js)
// keep their factual description of what each plan includes, so they're left out here.
//
//   node --import ./tests/scores/register.mjs --test tests/performance/plan-value-words.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PLAN_VALUE, valueLine } from '../../src/lib/plans/planWords.js';
import { PLANS } from '../../src/lib/levels.js';
import { TOOLS } from '../../src/lib/navigation.js';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const TOOL_NAMES = [...new Set(Object.values(TOOLS).flatMap((t) => [t.name, t.short]).filter(Boolean))];
const names = (text) => TOOL_NAMES.filter((n) => new RegExp(`(^|[^\\p{L}])${n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}])`, 'iu').test(text));

test('Tim’s value lines, word for word, and no tool named in any of them', () => {
  assert.equal(PLAN_VALUE.executive, 'Lead with more clarity and less friction. Run meetings that end in decisions, handle hard conversations well, and keep your team pulling in the same direction. Everything in Pro is included.');
  assert.equal(PLAN_VALUE.individual, 'Perform at your best, week after week. Set your direction, turn it into a plan you actually follow, and see what’s really working. Every tool for your own performance.');
  for (const [level, line] of Object.entries(PLAN_VALUE)) assert.deepEqual(names(line), [], `${level}: ${line}`);
  assert.equal(valueLine('nonsense'), PLAN_VALUE.free);
});

test('Your plan’s cards read the same lines (one place)', () => {
  for (const p of PLANS) assert.equal(p.line, PLAN_VALUE[p.level], p.level);
});

test('no plan description outside the Terms lists tools by name', () => {
  const found = [];
  // A sentence that says what a plan gives, has or includes, inside one string.
  const DESCRIBES = /(Basic|Pro|Executive)( plan)?( also)? (gives you|gives|has|includes|adds|comes with)\b/;
  const walk = (dir) => {
    for (const name of readdirSync(dir)) {
      const path = join(dir, name);
      const rel = relative(ROOT, path);
      if (statSync(path).isDirectory()) { walk(path); continue; }
      if (!/\.(jsx?|mjs)$/.test(name) || rel === 'src/content/legal.js') continue;
      const text = readFileSync(path, 'utf8');
      for (const m of text.matchAll(/(['"`])((?:\\.|(?!\1)[^\\\n])*)\1/g)) {
        const words = m[2];
        if (DESCRIBES.test(words) && names(words).length) found.push(`${rel}: “${words.slice(0, 120)}” names ${names(words).join(', ')}`);
      }
    }
  };
  walk(join(ROOT, 'src'));
  walk(join(ROOT, 'api'));
  assert.deepEqual(found, []);
});

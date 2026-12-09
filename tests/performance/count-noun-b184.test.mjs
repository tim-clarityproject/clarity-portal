// B184 (sweep slice 3): Home's This week line read "6 one-to-ones helds".
// countNoun counts the noun, never a past participle, and every count
// habit name in the 26 client personas reads right in weeklySentence.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { countNoun, weeklySentence } from '../../src/lib/performance/dayReview.js';

test('a name ending in a past participle counts the noun before it', () => {
  assert.equal(countNoun('One-to-ones held', 6), 'one-to-ones held');
  assert.equal(countNoun('One-to-ones held', 1), 'one-to-one held');
  assert.equal(countNoun('Investor update sent', 3), 'investor updates sent');
  assert.equal(countNoun('Production meeting held', 5), 'production meetings held');
  assert.equal(countNoun('Matters reviewed', 2), 'matters reviewed');
});

test('ordinary nouns still count as before', () => {
  assert.equal(countNoun('Mobility session', 4), 'mobility sessions');
  assert.equal(countNoun('Study blocks', 1), 'study block');
  assert.equal(countNoun('Board member meetings', 1), 'board member meeting');
  assert.equal(countNoun('Coffee with someone outside consulting', 3), 'coffee with someone outside consulting');
});

test('Callum’s Home line reads “6 one-to-ones held”', () => {
  const line = weeklySentence([{ name: 'One-to-ones held', measure: 'count', weekFigures: { got: 0, of: 6 } }]);
  assert.match(line, /6 one-to-ones held to do/);
  assert.doesNotMatch(line, /helds/);
});

test('every persona’s count habit reads without a doubled plural or a pluralised participle', () => {
  const dir = new URL('../personas/people/', import.meta.url);
  const names = [];
  for (const f of readdirSync(dir).filter((n) => n.endsWith('.json'))) {
    const p = JSON.parse(readFileSync(new URL(f, dir), 'utf8'));
    const walk = (o) => {
      if (Array.isArray(o)) return o.forEach(walk);
      if (o && typeof o === 'object') {
        if (typeof o.name === 'string' && /^count/.test(o.measure || '')) names.push(o.name);
        Object.values(o).forEach(walk);
      }
    };
    walk(p);
  }
  assert.ok(names.length >= 10, `found ${names.length} count habits`);
  for (const name of names) {
    for (const n of [0, 1, 2, 6]) {
      const words = countNoun(name, n);
      assert.doesNotMatch(words, /(eds|helds|sents|dones|mades|mets|keeps)\b/, `${name} × ${n} → ${words}`);
    }
  }
});

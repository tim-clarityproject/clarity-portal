// The proof that each scenario set is what working rule 11 asks (Tim, 7 Dec): every value appears, every valid pair of
// values appears together at least once, no row breaks a rule, the sizes are met, and the same seed gives the same rows.
//   node --test tests/scenarios/coverage.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { SETS, buildSet, proveSet } from './sets.mjs';
import { coverage, coveringRows } from './lib/pairwise.mjs';
import { BEST, bestSteps } from './benchmarks.mjs';

test('every best-tool count is written out in benchmarks.md, and every Add client part has one', () => {
  const md = readFileSync(new URL('./benchmarks.md', import.meta.url), 'utf8');
  for (const part of Object.keys(BEST)) assert.ok(md.includes(`(\`${part}\`)`), `benchmarks.md has no row for ${part}`);
  const [s] = buildSet('addClient').fast;
  for (const part of ['add', 'setup', 'book', 'move', 'cancel', 'invoice', 'todo']) assert.equal(typeof bestSteps(part, s), 'number', part);
});

const MIN = { addClient: 1000, booking: 200, invoicing: 200, todos: 200, timeZones: 200 };

for (const job of Object.keys(SETS)) {
  test(`${job}: the full set covers every value and every valid pair, and is big enough`, () => {
    const p = proveSet(job);
    assert.ok(p.full.rows >= MIN[job], `${p.full.rows} rows, at least ${MIN[job]} wanted`);
    assert.deepEqual(p.full.values.missing, []);
    assert.deepEqual(p.full.pairs.missing.slice(0, 5), []);
    assert.deepEqual(p.full.invalidRows, []);
  });
  test(`${job}: the fast subset alone covers every value and every valid pair`, () => {
    const p = proveSet(job);
    assert.ok(p.fast.ok, JSON.stringify({ values: p.fast.values.missing.slice(0, 5), pairs: p.fast.pairs.missing.slice(0, 5), invalid: p.fast.invalidRows.slice(0, 5) }));
    assert.ok(p.fast.rows < p.full.rows);
  });
  test(`${job}: the same seed gives the same rows`, () => {
    const a = buildSet(job);
    const b = buildSet(job);
    assert.deepEqual(a.full.map((r) => r.values), b.full.map((r) => r.values));
    assert.deepEqual(a.full.map((r) => r.facts.person?.email), b.full.map((r) => r.facts.person?.email));
  });
}

test('every Add client email is unique and made up (@example.com)', () => {
  const { full } = buildSet('addClient');
  const emails = full.map((r) => r.facts.person.email);
  assert.equal(new Set(emails).size, emails.length);
  assert.ok(emails.every((e) => e.endsWith('@example.com')));
  assert.ok(full.every((r) => !r.facts.person.mobile || /^\+44 7700 900\d{3}$/.test(r.facts.person.mobile)));
});

test('the checker catches a missing pair and a broken rule', () => {
  const dims = { a: ['1', '2'], b: ['x', 'y'] };
  const rows = [{ a: '1', b: 'x' }, { a: '2', b: 'y' }, { a: '1', b: 'y' }];
  const c = coverage(dims, rows);
  assert.equal(c.ok, false);
  assert.deepEqual(c.pairs.missing, ['a=2|b=x']);
  const banned = (r) => r.a === '1' && r.b === 'y';
  assert.deepEqual(coverage(dims, rows, banned).invalidRows, [2]);
  const built = coveringRows(dims, { invalid: banned, seed: 3 });
  assert.equal(coverage(dims, built, banned).ok, true);
});

test('the committed summary matches the sets as built', () => {
  const summary = JSON.parse(readFileSync(new URL('./summary.json', import.meta.url), 'utf8'));
  for (const job of Object.keys(SETS)) {
    const p = proveSet(job);
    assert.equal(summary.sets[job].fast.rows, p.fast.rows, `${job} fast: run node tests/scenarios/generate.mjs`);
    assert.equal(summary.sets[job].full.rows, p.full.rows, `${job} full`);
    assert.equal(summary.sets[job].full.pairs, p.full.pairs.total, `${job} pairs`);
  }
});

// Writes tests/scenarios/summary.json (counts and coverage of every set), and with --out <dir> each set's rows as JSON.
//   node tests/scenarios/generate.mjs [--out <scratch dir>]
import { writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { SETS, buildSet, proveSet, ruleWords } from './sets.mjs';

const args = process.argv.slice(2);
const out = args.includes('--out') ? args[args.indexOf('--out') + 1] : null;
const summary = { note: 'Made by tests/scenarios/generate.mjs. The rows themselves are built on demand from sets.mjs (seeded), so only this summary is kept in git.', sets: {} };
for (const job of Object.keys(SETS)) {
  const { set, fast, full } = buildSet(job);
  const p = proveSet(job);
  summary.sets[job] = {
    title: set.title,
    seed: set.seed,
    dimensions: Object.fromEntries(Object.entries(set.dims).map(([k, v]) => [k, v.length])),
    values: p.full.values.total,
    rules: ruleWords(set),
    fast: { rows: p.fast.rows, pairs: p.fast.pairs.total, pairsCovered: p.fast.pairs.covered, valuesCovered: p.fast.values.covered, ok: p.fast.ok },
    full: { rows: p.full.rows, pairs: p.full.pairs.total, pairsCovered: p.full.pairs.covered, valuesCovered: p.full.values.covered, ok: p.full.ok },
  };
  if (out) {
    mkdirSync(out, { recursive: true });
    writeFileSync(join(out, `${job}.json`), JSON.stringify({ fast: fast.map((r) => r.id), full }, null, 1));
  }
  console.log(`${job.padEnd(10)} fast ${String(p.fast.rows).padStart(4)} (pairs ${p.fast.pairs.covered}/${p.fast.pairs.total})   full ${String(p.full.rows).padStart(4)} (pairs ${p.full.pairs.covered}/${p.full.pairs.total})   ${p.fast.ok && p.full.ok ? 'covered' : 'NOT COVERED'}`);
}
writeFileSync(new URL('./summary.json', import.meta.url), `${JSON.stringify(summary, null, 2)}\n`);

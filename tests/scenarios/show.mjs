// Prints a results file's scenarios readably, one block each (for a driver's author):
//   node tests/scenarios/show.mjs <results.jsonl> [id ...]
import { readFileSync } from 'node:fs';

const [file, ...ids] = process.argv.slice(2);
for (const line of readFileSync(file, 'utf8').split('\n').filter(Boolean)) {
  const r = JSON.parse(line);
  if (ids.length && !ids.includes(r.id)) continue;
  console.log(`\n${r.id} ${r.status} (${Math.round(r.ms / 1000)} s) ${JSON.stringify(r.values)}`);
  for (const [k, p] of Object.entries(r.parts)) console.log(`  ${k}: ${p.steps} steps (best ${p.best}) ${p.ms} ms  sent: ${p.sent.map((x) => x.kind || '').join(' ')}`);
  for (const c of r.causes) console.log(`  - ${c.type} ${c.key}: ${c.detail}`);
  if (r.pageErrors?.length) console.log(`  page errors: ${r.pageErrors.join(' | ')}`);
}

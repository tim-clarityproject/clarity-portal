// The facts PERSONAS-cycle7.md is written from: walk-reviews.mjs's records, one tool at a time (cycle 7, h9). Prints
// no tokens: the records keep none.
//   node tests/personas/summarise-reviews.mjs --tool debrief|checkin|monthly|guest|hc [--screens]
import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const argv = process.argv.slice(2);
const TOOL = argv[argv.indexOf('--tool') + 1];
const dir = join(HERE, 'runs', argv.includes('--c7') ? 'reviews-c7' : 'reviews-c8', TOOL || '');
if (!TOOL || !existsSync(dir)) { console.log('--tool debrief|checkin|monthly|guest|hc (walked first)'); process.exit(2); }
const logs = readdirSync(dir).filter((f) => f.endsWith('.json')).sort().map((f) => JSON.parse(readFileSync(join(dir, f), 'utf8')));
const people = new Set(logs.map((l) => l.person));
console.log(`${TOOL}: ${logs.length} runs, ${people.size} people, sizes ${[...new Set(logs.map((l) => l.width))].join(' and ')}`);
for (const l of logs) {
  const t = l.totals;
  console.log(`- ${l.person} ${l.width} run ${l.run}${l.guestTool ? ` (${l.guestTool})` : ''}: ${t.finished ? 'finished' : 'STUCK'}, ${t.screens} screens, ${t.taps} taps, ${t.typedChars} typed, ~${Math.round(t.humanSeconds / 6) / 10} min, coach named on ${t.coachNamedOn}, in by ${l.wayIn || 'the link'}, lands ${l.end?.url}${t.flags.length ? `; flags: ${t.flags.join(' | ')}` : ''}${l.errors?.length ? `; page errors: ${l.errors.join(' | ')}` : ''}`);
}
if (argv.includes('--screens')) {
  const seen = new Map();
  for (const l of logs) for (const r of l.screens) { const k = r.question || r.eyebrow || r.url; if (!seen.has(k)) seen.set(k, { n: 0, eg: r }); seen.get(k).n += 1; }
  console.log('\nScreens (question, how many runs saw it):');
  for (const [k, v] of seen) console.log(`  ${v.n}x ${k.slice(0, 120)} | foot: ${(v.eg.foot || []).join(' / ')} | ${v.eg.boxes} boxes`);
}

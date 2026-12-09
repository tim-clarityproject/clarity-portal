// The walked medians behind the tools' time labels (C7-T4, NEXT.md 8 Dec 17:22 §3.2: "a label must be true"). Reads
// walk-reviews.mjs's records for each tool (finished runs only), and writes tool-medians.json beside it: each tool's
// median of the walkers' estimated time, in minutes. tests/performance/tool-time-labels.test.mjs fails when a median is
// over the label people see. Rerun after every walk of these tools:
//   node tests/personas/tool-medians.mjs [--from reviews-c8]
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const argv = process.argv.slice(2);
const FROM = argv.includes('--from') ? argv[argv.indexOf('--from') + 1] : 'reviews-c8';
const OUT = join(HERE, 'tool-medians.json');

export const median = (xs) => {
  const s = [...xs].sort((a, b) => a - b);
  if (!s.length) return null;
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

const before = existsSync(OUT) ? JSON.parse(readFileSync(OUT, 'utf8')) : {};
const tools = { ...before };
for (const tool of ['debrief', 'checkin', 'monthly', 'hc']) {
  const dir = join(HERE, 'runs', FROM, tool);
  if (!existsSync(dir)) continue;
  const logs = readdirSync(dir).filter((f) => f.endsWith('.json')).map((f) => JSON.parse(readFileSync(join(dir, f), 'utf8')))
    .filter((l) => l.totals?.finished);
  if (!logs.length) continue;
  const minutes = logs.map((l) => l.totals.humanSeconds / 60);
  tools[tool] = {
    medianMinutes: Math.round(median(minutes) * 10) / 10,
    runs: logs.length,
    people: new Set(logs.map((l) => l.person)).size,
    from: `tests/personas/runs/${FROM}/${tool}`,
  };
}
writeFileSync(OUT, `${JSON.stringify(tools, null, 2)}\n`);
for (const [k, v] of Object.entries(tools)) console.log(`${k}: median ~${v.medianMinutes} min over ${v.runs} runs, ${v.people} people`);

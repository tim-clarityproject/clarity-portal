// Reads the records of walk-sprint.mjs (runs/sprint) or walk-day.mjs (runs/day) and prints the facts the persona
// reports are written from: coverage (people, sizes, runs, screens), each screen's counts (visits, taps, typing,
// estimated seconds, scroll, question lines on a phone, the progress line, trouble signs and how many people hit
// each), the ways in, where each tool lands, and whether what each person typed was saved.
//   node tests/personas/summarise-days.mjs --tool sprint|day [--dir …] [--json out.json]
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const opt = (n, d) => { const i = args.indexOf(`--${n}`); return i >= 0 ? args[i + 1] : d; };
const TOOL = opt('tool', 'sprint');
const DIR = opt('dir', join(HERE, 'runs', TOOL));
const logs = readdirSync(DIR).filter((f) => f.endsWith('.json')).map((f) => JSON.parse(readFileSync(join(DIR, f), 'utf8')));

const keyOf = (q) => String(q || '').replace(/“.*”|".*"/, '“…”').replace(/^How (?!did you sleep|long|do you want).* were you today\?$/, 'How <way> were you today?');
const avg = (a) => (a.length ? Math.round((a.reduce((p, c) => p + c, 0) / a.length) * 10) / 10 : 0);
const max = (a) => (a.length ? Math.max(...a) : 0);

function screensOf(lists) {
  const screens = {};
  for (const { l, list } of lists) {
    for (const s of list) {
      const k = keyOf(s.question) || `(no question) ${s.url}`;
      const x = screens[k] ||= { visits: 0, people: new Set(), taps: [], typed: [], secs: [], scroll: [], qLinesPhone: [], progress: new Set(), flags: {}, did: {} };
      x.visits += 1; x.people.add(l.person); x.taps.push(s.taps); x.typed.push(s.typed); x.secs.push(s.humanSeconds); x.scroll.push(s.screens);
      if (l.size < 600) x.qLinesPhone.push(s.questionLines);
      if (Number.isFinite(s.progress)) x.progress.add(s.progress);
      for (const f of s.flags) (x.flags[f] ||= new Set()).add(l.person);
      for (const d of s.did) { const g = d.replace(/"[^"]*"/g, '"…"').replace(/\d+(\.\d+)?/g, 'n'); (x.did[g] ||= new Set()).add(l.person); }
    }
  }
  return Object.fromEntries(Object.entries(screens).map(([k, x]) => [k, {
    visits: x.visits, people: x.people.size, tapsAvg: avg(x.taps), typedAvg: avg(x.typed), secsAvg: avg(x.secs), secsMax: max(x.secs),
    scrollScreensMax: max(x.scroll), questionLinesPhoneMax: max(x.qLinesPhone), progress: [...x.progress].sort((a, b) => a - b),
    flags: Object.fromEntries(Object.entries(x.flags).map(([f, s]) => [f, s.size])),
    did: Object.fromEntries(Object.entries(x.did).map(([f, s]) => [f, s.size])),
  }]));
}

const out = { tool: TOOL, coverage: {}, runs: logs.length, totals: [] };
for (const l of logs) {
  const c = out.coverage[l.person] ||= { name: l.name, runs: 0, sizes: new Set(), states: new Set(), finished: 0 };
  c.runs += 1; c.sizes.add(l.size); c.states.add(l.state);
}
if (TOOL === 'sprint') {
  out.screens = screensOf(logs.map((l) => ({ l, list: l.screens })));
  out.waysIn = {}; out.landed = {}; out.saved = [];
  for (const l of logs) {
    const c = out.coverage[l.person]; if (l.totals.finished) c.finished += 1;
    const w = l.wayIn.replace(/"[^"]*"/, '"…"'); out.waysIn[w] = (out.waysIn[w] || 0) + 1;
    const end = l.end?.url || 'did not finish'; out.landed[end] = (out.landed[end] || 0) + 1;
    out.totals.push({ person: l.person, size: l.size, run: l.run, state: l.state, screens: l.totals.screens, taps: l.totals.taps, typed: l.totals.typedChars, minutes: Math.round(l.totals.humanSeconds / 6) / 10, flags: l.totals.flags });
    if (l.end?.saved) out.saved.push({ person: l.person, run: l.run, state: l.state, ...l.end.saved });
  }
} else {
  out.plan = screensOf(logs.map((l) => ({ l, list: l.plan })));
  out.review = screensOf(logs.map((l) => ({ l, list: l.review })));
  out.waysIn = {}; out.landed = {}; out.wayQuestions = [];
  for (const l of logs) {
    const c = out.coverage[l.person]; if (l.totals.plan.finished && l.totals.review.finished) c.finished += 1;
    for (const w of [`plan: ${l.wayIntoPlan}`, `review: ${l.wayIntoReview}`]) { const g = w.replace(/"[^"]*"/, '"…"'); out.waysIn[g] = (out.waysIn[g] || 0) + 1; }
    for (const e of [`plan (${l.state}) → ${l.end.plan?.url}`, `review (${l.state}) → ${l.end.review?.url}`]) out.landed[e] = (out.landed[e] || 0) + 1;
    const wq = l.review.find((r) => r.wayQuestion);
    if (wq) out.wayQuestions.push(`${l.person}: ${wq.wayQuestion}`);
    out.totals.push({ person: l.person, size: l.size, run: l.run, state: l.state,
      plan: { screens: l.totals.plan.screens, taps: l.totals.plan.taps, minutes: Math.round(l.totals.plan.humanSeconds / 6) / 10, flags: l.totals.plan.flags },
      review: { screens: l.totals.review.screens, taps: l.totals.review.taps, minutes: Math.round(l.totals.review.humanSeconds / 6) / 10, flags: l.totals.review.flags },
      saved: l.end.saved });
  }
}
for (const c of Object.values(out.coverage)) { c.sizes = [...c.sizes]; c.states = [...c.states]; }
const text = JSON.stringify(out, null, 2);
if (opt('json')) writeFileSync(opt('json'), `${text}\n`);
console.log(text);

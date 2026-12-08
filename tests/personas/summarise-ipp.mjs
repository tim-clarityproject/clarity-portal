// Reads tests/personas/runs/ipp/*.json (walk-ipp.mjs's records) and prints the facts the persona report is written
// from: coverage, each screen's counts (taps, typing, estimated time, scroll, question lines, trouble signs), what the
// ideas offered were, and whether what each person typed is on their plan afterwards.
//   node tests/personas/summarise-ipp.mjs [--dir tests/personas/runs/ipp] [--json out.json]
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadPeople } from './lib/standin.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const opt = (n, d) => { const i = args.indexOf(`--${n}`); return i >= 0 ? args[i + 1] : d; };
const DIR = opt('dir', join(HERE, 'runs', 'ipp'));
const logs = readdirSync(DIR).filter((f) => f.endsWith('.json')).map((f) => JSON.parse(readFileSync(join(DIR, f), 'utf8')));
const people = new Map(loadPeople().map((p) => [p.id, p]));

const keyOf = (q) => {
  if (/Mission\?$/.test(q)) return 'mission';
  if (/results would show/.test(q)) return 'objectives';
  if (/^How will you achieve/.test(q)) return 'strategies';
  if (/each week to deliver/.test(q)) return 'habits';
  if (/Which days/.test(q)) return 'days';
  if (/How long/.test(q)) return 'length';
  if (/When does it start/.test(q)) return 'start';
  if (/performance standard/.test(q)) return 'standard';
  if (/What will you do first/.test(q)) return 'first';
  if (/Your plan/.test(q)) return 'ready';
  return `other: ${q}`;
};

const screens = {};
for (const l of logs) {
  for (const s of l.screens) {
    const k = keyOf(s.question);
    const x = screens[k] ||= { visits: 0, people: new Set(), taps: [], secs: [], scroll: [], qLinesPhone: [], flags: {}, questions: new Set() };
    x.visits += 1; x.people.add(l.person); x.taps.push(s.taps); x.secs.push(s.humanSeconds); x.scroll.push(s.screensAfterFilling || s.screens);
    if (l.size < 600) x.qLinesPhone.push(s.questionLines);
    x.questions.add(s.question.replace(/“.*”/, '“…”'));
    for (const f of s.flags) { const g = f.replace(/\(Step \d+ of \d+\)/, '').replace(/from \d+ to \d+/, 'from n to m').replace(/wraps to \d+ lines/, 'wraps past 2 lines'); (x.flags[g] ||= new Set()).add(l.person); }
  }
}
const avg = (a) => (a.length ? Math.round((a.reduce((p, c) => p + c, 0) / a.length) * 10) / 10 : 0);
const max = (a) => (a.length ? Math.max(...a) : 0);

const out = { coverage: {}, screens: {}, ideas: [], kept: [], drafted: [], resume: [], totals: [] };
for (const l of logs) {
  const c = out.coverage[l.person] ||= { name: l.name, runs: 0, sizes: new Set(), finished: 0 };
  c.runs += 1; c.sizes.add(l.size); if (l.end) c.finished += 1;
  out.totals.push({ person: l.person, size: l.size, run: l.run, screens: l.totals.screens, taps: l.totals.taps, typed: l.totals.typedChars, minutes: Math.round(l.totals.humanSeconds / 6) / 10 });
  for (const s of l.screens) {
    if (s.ideas?.length) out.ideas.push({ person: l.person, role: people.get(l.person)?.describesYou, ideas: s.ideas.filter((i) => !(people.get(l.person)?.ipp.strategies || []).flat().includes(i)) });
    if (s.draftedMission) out.drafted.push({ person: l.person, drafted: s.draftedMission });
  }
  for (const e of l.events) if (/closed|came back/.test(e.at)) out.resume.push({ person: l.person, size: l.size, ...e, home: undefined });
  // Is what they typed on the plan page afterwards?
  const p = people.get(l.person);
  if (l.end?.plan && p) {
    const plan = l.end.plan.text;
    const missing = [
      ...(p.ipp.mission ? [p.ipp.mission] : []),
      ...p.ipp.objectives.map((o) => o.name),
      ...(p.ipp.strategies || []).flat(),
    ].filter((t) => !plan.includes(t.trim()));
    out.kept.push({ person: l.person, size: l.size, run: l.run, missing, habitsOnPlanPage: /habit/i.test(plan) });
  }
  // Cycle 5 (B67, B68): a monthly review on Home after building; the first step on the page they land on and on Home.
  if (l.end?.checks) (out.landing ||= []).push({ person: l.person, size: l.size, run: l.run, ...l.end.checks, firstDay: l.screens.find((s) => s.firstDay)?.firstDay || null });
  for (const s of l.screens) if (s.shortenedMission) (out.shortened ||= []).push({ person: l.person, drafted: s.draftedMission.length, kept: s.shortenedMission });
}
for (const [k, x] of Object.entries(screens)) {
  out.screens[k] = {
    visits: x.visits, people: x.people.size, questions: [...x.questions], tapsAvg: avg(x.taps), tapsMax: max(x.taps), secsAvg: avg(x.secs), secsMax: max(x.secs),
    scrollScreensAvg: avg(x.scroll), scrollScreensMax: max(x.scroll), questionLinesPhoneMax: max(x.qLinesPhone),
    flags: Object.fromEntries(Object.entries(x.flags).map(([f, s]) => [f, s.size])),
  };
}
for (const c of Object.values(out.coverage)) c.sizes = [...c.sizes];
const text = JSON.stringify(out, null, 2);
if (opt('json')) writeFileSync(opt('json'), `${text}\n`);
console.log(text);

// Groups a run's results by cause, never one by one (scenario-testing.md, section 2): the pass rate per job, then each
// cause with how many scenarios it failed, one example, its screenshot and the follow-up meant to fix it.
//   node tests/scenarios/report.mjs <results.jsonl> [more.jsonl ...] [--md <out.md>] [--title "..."]
import { readFileSync, writeFileSync } from 'node:fs';
import { SETS, buildSet } from './sets.mjs';

const args = process.argv.slice(2);
const md = args.includes('--md') ? args[args.indexOf('--md') + 1] : null;
const title = args.includes('--title') ? args[args.indexOf('--title') + 1] : 'Scenario results';
const files = args.filter((a, i) => !a.startsWith('--') && !['--md', '--title'].includes(args[i - 1]));

// The follow-up meant to fix each cause (~/Downloads/clarity-phase-6a/follow-up-14.md to 18.md). null: none of them.
const FIX = [
  [/zone-found-only-by-another-place|zone-missing|client-time-not-shown|zone-not-found-by|place-not-found|place-found-only-by-region|place-found-in-another-zone/, 'Follow-up 16, part 1 (search any place in the world)'],
  [/fields-that-dont-fit-the-kind|no-retainer-kind|monthly-only-as-every-4-weeks|one-usual-length-only|pro-bono-replaces-the-kind|workshop-is-not-an-engagement|kind-not-offered/, 'Follow-up 16, part 2 (only the fields that fit the kind)'],
  [/funded-by-is-free-text|split-funding-typed-as-words|sponsor-is-not-the-employer|organisation-invoices-have-no-address|agreement-not-linked-to-the-engagement|no-split-funding|invoice-to-the-client-not-the-organisation|sponsor-is-not-a-payer/, 'Follow-up 16, part 3 (organisation agreements that fund clients)'],
  [/add:no-second-email|add:no-mobile-field|add:more-steps-than-best-tool|zone-typed-again|setup:more-steps-than-best-tool|per-session-needs-a-term|no-package-plus-extras/, 'Follow-up 17, part 2 (Add a client: a short guided set-up)'],
  [/invoice-not-drafted-from-the-engagement|no-deposit-then-rest|no-monthly-in-arrears|no-split-invoice|no-split-invoices|invoice:more-steps/, 'Follow-up 17, part 3 (invoicing to match how Tim bills)'],
  [/one-line-only|invoice-due-wrong/, 'Follow-up 14, part 2 (one-off invoices: several lines, one due date)'],
  [/client-not-told|no-portal-email-when|no-calendar-invite|invite-at-the-wrong-time|invite-without-a-join-link/, 'Follow-up 15, parts 1 to 3 (booking: the Google invite and the portal’s email)'],
  [/cancel:more-steps/, 'Follow-up 15, part 7 (cancelling is easy to find)'],
  [/only-one-priority-level|a-date-cannot-be-typed|overdue-not-said|no-lead-on-a-to-do|words-left-in-the-title|todo:more-steps/, 'Follow-up 18, part 2 (Todoist’s quick add)'],
  [/own-time-not-shown-in-their-zone|session-panel-not-in-their-time/, 'Follow-up 16, part 1 shows each result’s local time; the panels themselves are in no follow-up'],
];
const fixFor = (key) => FIX.find(([re]) => re.test(key))?.[1] || 'None of follow-ups 14 to 18: for Tim to decide';

// A scenario's latest answer stands: a later file (a rerun of some scenarios) replaces an earlier one's line.
const byId = new Map();
for (const f of files) {
  for (const line of readFileSync(f, 'utf8').split('\n').filter(Boolean)) {
    let r; try { r = JSON.parse(line); } catch { continue; }
    byId.set(r.id, r);
  }
}
const rows = [...byId.values()];
const jobs = Object.keys(SETS).filter((j) => rows.some((r) => r.job === j));
const pct = (n, d) => (d ? `${Math.round((n / d) * 1000) / 10}%` : '–');
const out = [`# ${title}`, ''];
out.push('| Job | Set size (full) | Ran | Pass | Fail | Unverified | Pass rate of those run |', '|---|---|---|---|---|---|---|');
for (const job of jobs) {
  const r = rows.filter((x) => x.job === job);
  const n = (st) => r.filter((x) => x.status === st).length;
  const { full, fast } = buildSet(job);
  out.push(`| ${job} | ${full.length} (fast ${fast.length}) | ${r.length} | ${n('pass')} | ${n('fail')} | ${n('unverified')} | ${pct(n('pass'), r.length)} |`);
}
out.push('', 'A scenario fails on any workaround, anything sent or kept wrong, or more steps than the best tool (benchmarks.md). "Unverified" ran with no failure found but a part couldn’t be driven on the stand-in; it is never counted as a pass.', '');
for (const job of jobs) {
  const r = rows.filter((x) => x.job === job);
  const groups = new Map();
  for (const x of r) {
    for (const c of x.causes) {
      const g = groups.get(c.key) || { key: c.key, type: c.type, ids: new Set(), example: null };
      g.ids.add(x.id);
      if (!g.example || (c.shot && !g.example.shot)) g.example = { id: x.id, values: x.values, detail: c.detail, shot: c.shot || g.example?.shot };
      groups.set(c.key, g);
    }
  }
  out.push(`## ${SETS[job].title}`, '', `${r.length} scenarios ran.`, '');
  out.push('| Cause | Kind | Scenarios | Share | Meant to be fixed by | Example |', '|---|---|---|---|---|---|');
  for (const g of [...groups.values()].sort((a, b) => b.ids.size - a.ids.size)) {
    const ex = g.example;
    out.push(`| \`${g.key}\` | ${g.type} | ${g.ids.size} | ${pct(g.ids.size, r.length)} | ${fixFor(g.key)} | ${ex.id}: ${String(ex.detail).replace(/\|/g, '/').replace(/\n/g, ' ').slice(0, 160)}${ex.shot ? ` ([screenshot](${ex.shot}))` : ''} |`);
  }
  out.push('');
}
const text = out.join('\n');
if (md) writeFileSync(md, `${text}\n`);
console.log(text);

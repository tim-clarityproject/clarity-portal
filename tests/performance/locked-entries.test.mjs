// Moving to a lower plan locks the tools outside it, but nobody loses what they saved (follow-up 7c, Tim, 3 Dec):
// Download my entries on a locked tool's page, and Download my data's ZIP with every locked tool's tables. The four
// ways down (Pro to Basic with and without entries, Executive to Pro, a coaching agreement ending), and each download
// holding only the person's own rows. The pop-up itself: tests/plans/plan-offer.mjs (local stand-in).
//   node --import ./tests/scores/register.mjs --test tests/performance/locked-entries.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import * as lv from '../../src/lib/levels.js';
import { TOOLS } from '../../src/lib/navigation.js';
import { EXECUTIVE_TOOLS, FREE_TOOLS, levelsFor, lockedAt } from '../../src/lib/plans/toolLevels.js';
import { MY_TABLES } from '../../src/lib/dataExport/tables.js';
import { PDF_TOOLS, TOOL_ENTRIES, entriesName, hasEntries, makeEntriesDownload, sourcesOf, toolRows } from '../../src/lib/plans/toolEntries.js';

const ME = 'me-0001';
const OTHER = 'other-0002';

// A stand-in database client: the rows of two people; it applies the filters it's given (as PostgREST would), and
// records them. `leaky` returns every row whatever the filters, to prove the code's own filter holds too.
function fakeClient(rows, { leaky = false } = {}) {
  const asked = [];
  const from = (name) => {
    const q = {
      filters: [], head: false,
      select(_cols, o) { if (o?.head) q.head = true; return q; },
      eq(col, v) { q.filters.push([col, v]); return q; },
      order() { return q; },
      range() { asked.push({ name, filters: q.filters }); return Promise.resolve({ data: pick(), error: null }); },
      then(fn, bad) { asked.push({ name, filters: q.filters, head: q.head }); return Promise.resolve({ count: pick().length, data: q.head ? null : pick(), error: null }).then(fn, bad); },
    };
    const pick = () => (rows[name] || []).filter((r) => leaky || q.filters.every(([c, v]) => r[c] === v));
    return q;
  };
  return { from, asked };
}

const level = (l, source = 'self', extra = {}) => lv.levelFrom({ level: l, source, ...extra });

test('every tool on a paid plan says where its entries are, and each of those tables is in Download my data', () => {
  for (const key of Object.keys(TOOLS)) {
    if (FREE_TOOLS.includes(key)) continue;
    assert.ok(Object.prototype.hasOwnProperty.call(TOOL_ENTRIES, key), `${key} has its entries listed`);
    for (const s of sourcesOf(key)) assert.ok(MY_TABLES.some((t) => t.table === s.table), `${key}: ${s.table} is in Download my data's ZIP`);
  }
  // Download my data reads every table whatever the plan (collectMine reads MY_TABLES with no level), so a locked tool's
  // entries are in the ZIP: decisions holds the Meeting planner, feedback, Prepare, Get unstuck, Pre-mortem, Time audit
  // and the Health Check; tool_answers the Team check and the Life balance review's answers.
  for (const t of ['decisions', 'tool_answers', 'weekly_debriefs', 'journal_entries', 'checkins', 'peak_moments', 'travel_plans', 'performance_plans', 'sprints']) assert.ok(MY_TABLES.some((m) => m.table === t), t);
  assert.deepEqual(PDF_TOOLS, ['meet']);
});

test('Pro to Basic, with saved entries: the plan\'s tools lock, the entries are there to download, Basic\'s stay open', async () => {
  const basic = level('free', 'free');
  assert.equal(lockedAt('/performance-plan', basic, true), 'ipp');
  assert.equal(lockedAt('/get-unstuck', basic, true), 'grow');
  assert.equal(lockedAt('/daily-plan', basic, true), null);
  const db = fakeClient({ decisions: [{ id: 'g1', user_id: ME, tool_type: 'grow', title: 'Mine' }, { id: 'g2', user_id: OTHER, tool_type: 'grow', title: 'Theirs' }] });
  assert.equal(await hasEntries(db, ME, 'grow'), true);
  const file = await makeEntriesDownload({ client: db, userId: ME, toolKey: 'grow', toolName: 'Get unstuck', day: '2026-12-03', zone: 'Europe/London' });
  assert.equal(file.fileName, 'Get unstuck entries, 2026-12-03.zip');
  assert.equal(file.type, 'application/zip');
  const text = new TextDecoder().decode(file.bytes);
  assert.ok(text.includes('Read me.txt') && text.includes('All data.json') && text.includes('Plans and tools.csv'));
  assert.ok(text.includes('Mine') && !text.includes('Theirs'), 'only the person\'s own entry');
  assert.ok(text.includes('your entries from Get unstuck'));
});

test('Pro to Basic, with nothing saved in the tool: no download shows', async () => {
  const db = fakeClient({ decisions: [{ id: 'm', user_id: ME, tool_type: 'plan_meeting' }, { id: 'g', user_id: OTHER, tool_type: 'grow' }] });
  assert.equal(await hasEntries(db, ME, 'grow'), false, 'another tool\'s entry or another person\'s never counts');
  assert.equal(await hasEntries(db, ME, 'dash'), false, 'the Dashboard keeps nothing of its own');
  assert.equal(await hasEntries(db, null, 'grow'), false);
  const broken = { from: () => { const q = { select: () => q, eq: () => q, then: (fn) => Promise.resolve({ count: null, error: { code: '42501', message: 'denied' } }).then(fn) }; return q; } };
  assert.equal(await hasEntries(broken, ME, 'grow'), null, 'a read that fails shows nothing, never a download that can\'t work');
});

test('Executive to Pro: Executive\'s tools lock, Pro\'s stay open; the page offers Executive alone', () => {
  const pro = level('individual');
  for (const key of EXECUTIVE_TOOLS) assert.deepEqual(levelsFor(key), ['executive'], key);
  assert.equal(lockedAt('/strategic-alignment', pro, true), 'hc');
  assert.equal(lockedAt('/plan-meeting', pro, true), 'meet');
  assert.equal(lockedAt('/team-performance-check', pro, true), 'team');
  for (const path of ['/performance-plan', '/performance-sprint', '/dashboard', '/get-unstuck', '/daily-plan']) assert.equal(lockedAt(path, pro, true), null, path);
  assert.equal(lv.onPlans(levelsFor('hc')), 'Executive plan');
  assert.equal(lv.onPlans(levelsFor('ipp')), 'Pro plan');
  assert.equal(lv.startWords('executive'), 'Start Executive');
  assert.equal(lv.bothPrices('executive'), '£49/month or £490/year');
  assert.equal(lv.bothPrices('individual'), '£19/month or £190/year');
});

test('a coaching agreement ends: the level drops to Basic and the tools lock; while it runs, nothing does', () => {
  const coached = level('executive', 'coaching', { coached: true });
  const ended = level('free', 'free', { coached: false });
  for (const path of ['/strategic-alignment', '/performance-plan', '/performance-sprint/debrief']) {
    assert.equal(lockedAt(path, coached, true), null, `${path} while coaching runs`);
    assert.ok(lockedAt(path, ended, true), `${path} after the agreement ends`);
  }
  // A coaching client whose plan is given has nothing to start, so the page has no price and no Start button.
  assert.equal(lv.included(coached), true);
  assert.equal(lv.included(ended), false);
});

test('each download holds only the person\'s own entries, even if the database gave back more', async () => {
  const rows = {
    tool_answers: [{ id: 't1', user_id: ME, tool: 'team_check', title: 'My team' }, { id: 't2', user_id: OTHER, tool: 'team_check', title: 'Their team' }, { id: 't3', user_id: ME, tool: 'emotional_wash', title: 'My wash' }],
  };
  const db = fakeClient(rows, { leaky: true });
  const got = await toolRows(db, ME, 'team');
  assert.deepEqual(got.rows[0].rows.map((r) => r.id), ['t1'], 'the code\'s own filter: mine, and this tool\'s only');
  for (const a of db.asked) assert.deepEqual(a.filters, [['user_id', ME], ['tool', 'team_check']], 'every read asks for the person\'s own rows of this tool');
  const file = await makeEntriesDownload({ client: db, userId: ME, toolKey: 'team', toolName: 'Team performance check', day: '2026-12-03' });
  const text = new TextDecoder().decode(file.bytes);
  assert.ok(text.includes('My team') && !text.includes('Their team') && !text.includes('My wash'));
  await assert.rejects(toolRows(db, null, 'team'));
});

test('the Meeting planner gives its own PDF: one entry is the PDF, several a ZIP of them', async () => {
  const db = fakeClient({ decisions: [{ id: 'a', user_id: ME, tool_type: 'plan_meeting' }, { id: 'b', user_id: OTHER, tool_type: 'plan_meeting' }] });
  const made = [];
  const pdfOf = async (row) => { made.push(row.id); return { bytes: new TextEncoder().encode(`%PDF ${row.id}`), fileName: `Meeting plan ${row.id}.pdf` }; };
  const one = await makeEntriesDownload({ client: db, userId: ME, toolKey: 'meet', toolName: 'Meeting planner', pdfOf, day: '2026-12-03' });
  assert.deepEqual(made, ['a'], 'only the person\'s own plan');
  assert.equal(one.type, 'application/pdf');
  assert.equal(one.fileName, 'Meeting plan a.pdf');
  const two = fakeClient({ decisions: [{ id: 'a', user_id: ME, tool_type: 'plan_meeting' }, { id: 'c', user_id: ME, tool_type: 'plan_meeting' }] });
  const both = await makeEntriesDownload({ client: two, userId: ME, toolKey: 'meet', toolName: 'Meeting planner', pdfOf, day: '2026-12-03' });
  assert.equal(both.type, 'application/zip');
  assert.equal(both.fileName, entriesName('Meeting planner', '2026-12-03'));
});

test('the plan pop-up\'s words (follow-up 11c: value lines, the plan it leads with)', async () => {
  const { planOffer, tagWords } = await import('../../src/lib/plans/offer.js');
  const { PLAN_VALUE } = await import('../../src/lib/plans/planWords.js');
  const meet = planOffer({ toolKey: 'meet' });
  assert.equal(meet.label, 'Executive plan');
  assert.equal(meet.heading, 'Meeting planner is on Executive');
  assert.equal(meet.value, PLAN_VALUE.executive);
  // B275 (cycle 26): the price is the interval picked, Monthly first (tests/performance/b275-plan-interval.test.mjs).
  assert.equal(meet.price, '£49/month');
  assert.equal(meet.start, 'Start Executive');
  assert.equal(meet.also, null);
  // A Pro tool leads with Pro, except for someone we put Executive forward for.
  // A paying Pro member (follow-up 14, item 1): Switch to Executive, with no "Or start Pro".
  const up = planOffer({ toolKey: 'meet', switchUp: true });
  assert.equal(up.start, 'Switch to Executive');
  assert.equal(up.switching, true);
  assert.equal(up.also, null);
  const { canSwitchUp } = await import('../../src/lib/levels.js');
  assert.equal(canSwitchUp({ known: true, level: 'individual', source: 'self', own: { gives: true, level: 'individual', status: 'active' } }), true);
  assert.equal(canSwitchUp({ known: true, level: 'individual', source: 'self', own: { gives: true, level: 'individual', status: 'cancelling' } }), false);
  assert.equal(canSwitchUp({ known: true, level: 'executive', source: 'existing', own: null }), false);
  assert.equal(canSwitchUp({ known: true, level: 'free', source: 'free', own: null }), false);
  // B165: a switch says what Stripe takes today, never the 14 days (agreements rule 32), by the plan's own interval.
  const { switchNote, PLAN_WORDS: words } = await import('../../src/lib/levels.js');
  assert.equal(switchNote('month'), 'You’ll pay the difference for the rest of this month today.');
  assert.equal(switchNote('year'), 'You’ll pay the difference for the rest of your plan’s year today.'); // B219
  assert.equal(switchNote(undefined), 'You’ll pay the difference for the rest of this month today.');
  assert.doesNotMatch(switchNote('month'), /14 days|refund/i);
  assert.match(words.lockedNote, /14 days/);
  const dash = planOffer({ toolKey: 'dash' });
  assert.equal(dash.heading.endsWith(' is on Pro'), true);
  assert.equal(dash.value, PLAN_VALUE.individual);
  assert.equal(dash.price, '£19/month');
  assert.equal(dash.start, 'Start Pro');
  const senior = planOffer({ toolKey: 'dash', recommended: 'executive' });
  assert.equal(senior.heading, dash.heading, 'the heading still says the tool is on Pro');
  assert.equal(senior.value, PLAN_VALUE.executive);
  assert.equal(senior.start, 'Start Executive');
  assert.deepEqual(senior.also, { level: 'individual', words: 'Or start Pro, £19/month' });
  // An Executive tool always leads with Executive; a Basic tool has no offer.
  assert.equal(planOffer({ toolKey: 'meet', recommended: 'individual' }).lead, 'executive');
  assert.equal(planOffer({ toolKey: 'pmd' }), null);
  assert.deepEqual(tagWords('meet'), { tag: 'Executive', label: 'Meeting planner, on the Executive plan, opens a plan offer' });
  assert.equal(lv.PLAN_WORDS.lockedNote, 'Cancel any time. Full refund within 14 days.');
  assert.equal(lv.PLAN_WORDS.canDownload, 'You can still download what you saved with this tool.');
  assert.equal(lv.PLAN_WORDS.download, 'Download my entries');
  assert.equal(lv.PLAN_WORDS.compare, 'Compare plans');
  // 7d part 2: what happened, then what to do; shown calmly, never as a coral mistake.
  assert.equal(lv.planAnswerWords(200, { reason: 'not_ready' }), 'Stripe’s page didn’t open, so nothing was taken. Try again in a few minutes.');
  assert.equal(lv.planAnswerWords(404, null), lv.PLAN_WORDS.notHere);
});

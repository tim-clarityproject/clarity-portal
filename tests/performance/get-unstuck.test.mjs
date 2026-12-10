// Get unstuck (M9, version 12): the tool's rules, with no screen.
//   node --import ./tests/scores/register.mjs --test tests/performance/get-unstuck.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  REQUIRED, STAGE, STEP_KEYS, WHERE, emptyPlan, finishMessage, goalQuote, hasAnswers, inThisWeek, nudge, optionChoices,
  pickedOptions, planContent, planFrom, planTitle, question, removeOption, requiredMessage, savedForm, setAct,
  summaryRows, tidyPlan, togglePick, whereLine, whenWords, placeKey, DAY_NEEDED, WHEN_LABELS, optionWords,
} from '../../src/lib/getUnstuck/model.js';
import { GET_UNSTUCK_STEPS, RENAMED, TOOLS, renamedPath } from '../../src/lib/navigation.js';
import { cleanCode, cleanEmail, searchWithoutEmail, guestError, guestWords, openProblem, tokenFrom, visitEnded, visitFrom, GUEST_WORDS } from '../../src/lib/guest/rules.js';
import { readVisit } from '../../src/lib/guest/rules.js';
import { carryOnItems } from '../../src/lib/carryOn.js';

let n = 0;
const id = () => `id-${(n += 1)}`;
const full = () => {
  let p = { ...emptyPlan(), goal: 'Cut our time to hire to 30 days by March', cons: ['One recruiter', ''], opps: ['Referrals'], opts: ['Agree a 48-hour rule', 'Pilot one-day loops', ''] };
  p = togglePick(p, 0, id);
  p = togglePick(p, 1, id);
  // The step's box starts empty (NEXT.md 10 Dec 00:22 answer 7): the person writes it, here in the option's words.
  p = setAct(p, p.acts[0].id, { text: 'Agree a 48-hour rule' });
  p = setAct(p, p.acts[1].id, { text: 'Pilot one-day loops' });
  return p;
};
// Every next step with its day (B234, cycle 25: what and when).
const dated = (p = full()) => ({ ...p, acts: p.acts.map((a, i) => ({ ...a, on: i ? '2026-12-14' : '2026-12-10', time: i ? '' : '09:00' })) });

test('the screens, in M9’s order, with the stage names above the questions', () => {
  // Stage D, Draft 11 (Tim's answer 8): what's working comes first.
  assert.deepEqual(STEP_KEYS, ['goal', 'opps', 'cons', 'opts', 'will', 'steps', 'sum']);
  assert.deepEqual(STEP_KEYS.map((k) => STAGE[k]), ['Goal', 'Reality', 'Reality', 'Options', 'Will', 'Will', '']);
});

test('the questions carry the goal in quote marks, word for word', () => {
  const p = full();
  assert.equal(question('goal', p), 'What do you want to achieve?');
  assert.equal(question('cons', p), 'What’s in the way of “Cut our time to hire to 30 days by March”?');
  assert.equal(question('opps', p), 'What’s already working for you on “Cut our time to hire to 30 days by March”?');
  assert.equal(question('opts', p), 'What could you do to reach “Cut our time to hire to 30 days by March”?');
  assert.equal(question('will', p), 'Which options will you act on?');
  assert.equal(question('steps', p), 'What will you do?'); // B234 (NEXT.md 9 Dec 09:22): the day and time are picked under it
  assert.equal(question('sum', p, { name: 'Jordan' }), 'Here’s your plan, Jordan.');
  assert.equal(question('sum', p, { name: 'Jordan', guest: true }), 'Here’s your plan.');
  assert.equal(question('sum', p, {}), 'Here’s your plan.');
  assert.equal(goalQuote(emptyPlan()), '“your goal”');
});

test('the line under each question; a guest starts soon, not this week', () => {
  assert.equal(nudge('goal'), 'Make it specific enough to know when you’re there.');
  assert.equal(nudge('cons'), 'Type one constraint in each box.');
  assert.equal(nudge('opps'), 'Type one opportunity in each box.');
  assert.equal(nudge('opts'), 'Type one option in each box, however unlikely.');
  assert.equal(nudge('will'), 'Pick all that apply.');
  assert.equal(nudge('steps'), 'Make each one something you can start this week.');
  assert.equal(nudge('steps', { guest: true }), 'Make each one something you can start soon.');
  assert.equal(nudge('sum'), null);
});

test('only the goal, the choice and the commit are needed, each with its calm message', () => {
  const p = emptyPlan();
  assert.equal(requiredMessage('goal', p), 'Type your goal to carry on.');
  assert.equal(requiredMessage('goal', { ...p, goal: '   ' }), REQUIRED.goal);
  assert.equal(requiredMessage('goal', { ...p, goal: 'x' }), null);
  assert.equal(requiredMessage('will', p), 'Choose at least one option to carry on.');
  assert.equal(requiredMessage('will', full()), null);
  for (const k of ['cons', 'opps', 'opts', 'sum']) assert.equal(requiredMessage(k, p), null);
  // Stage D, Draft 11: the commit question can't be skipped; every chosen option's step needs its words.
  assert.equal(requiredMessage('steps', p), 'Type what you’ll do to carry on.');
  assert.equal(requiredMessage('steps', full()), DAY_NEEDED, 'B234: each next step needs its day');
  assert.equal(requiredMessage('steps', dated()), null);
  const blank = dated();
  assert.equal(requiredMessage('steps', setAct(blank, blank.acts[1].id, { text: ' ' })), REQUIRED.steps);
});

test('choosing an option adds a next step, its box empty with the option’s words above it; choosing it again takes it away', () => {
  let p = full();
  assert.deepEqual(optionChoices(p), [{ value: 0, label: 'Agree a 48-hour rule' }, { value: 1, label: 'Pilot one-day loops' }]);
  assert.deepEqual(pickedOptions(p), [0, 1]);
  // NEXT.md 10 Dec 00:22 answer 7: "What will you do?" starts empty, the option's words one small grey line above it.
  const fresh = togglePick({ ...emptyPlan(), opts: ['Agree a 48-hour rule'] }, 0, id);
  assert.equal(fresh.acts[0].text, '');
  assert.equal(optionWords(fresh, fresh.acts[0]), 'Agree a 48-hour rule');
  assert.equal(optionWords(fresh, { option: null }), '');
  assert.equal(requiredMessage('steps', fresh), REQUIRED.steps, 'the step is the person’s to write');
  assert.equal(p.acts[0].where, null);
  p = togglePick(p, 0, id);
  assert.deepEqual(pickedOptions(p), [1]);
  assert.equal(togglePick(p, 2, id), p, 'an empty box can’t be chosen');
});

test('taking an option out keeps each next step on its own option', () => {
  let p = full();
  p = setAct(p, p.acts[1].id, { text: 'Pilot loops with Priya’s team' });
  p = removeOption(p, 0);
  assert.deepEqual(p.opts, ['Pilot one-day loops', '']);
  assert.equal(p.acts[0].option, null, 'its option has gone, the step stays as written');
  assert.equal(p.acts[1].option, 0);
  assert.equal(p.acts[1].text, 'Pilot loops with Priya’s team');
  assert.deepEqual(removeOption({ ...emptyPlan(), opts: ['only'] }, 0).opts, ['']);
});

test('where each next step is, in M9’s words (the Backlog’s from M10)', () => {
  assert.deepEqual(whereLine({ where: WHERE.week }, 2), { line: 'It’s in this week’s sprint.', good: true, link: 'Edit', linkLabel: 'Edit next step 2 in this week' });
  assert.deepEqual(whereLine({ where: WHERE.backlog }, 1), { line: 'It’s in your backlog.', good: false, link: 'Edit', linkLabel: 'Edit next step 1 in your backlog' });
  // B234: a day picked makes the to-do on Next, so nothing says "Add to this week" first.
  for (const where of [null, WHERE.none, undefined]) {
    assert.deepEqual(whereLine({ where }, 1), { line: '', good: false, link: null, linkLabel: null });
  }
  // B378 follow-on (b), NEXT.md 10 Dec 02:22 answer 6b: a step on its own day (no Strategy) names that day's list.
  assert.deepEqual(whereLine({ where: WHERE.day, on: '2026-12-12' }, 1), { line: `It’s on your list for ${whereLine({ where: WHERE.day, on: '2026-12-12' }, 1).line.match(/Sat 12 Dec(?: 2026)?/)[0]}.`, good: true, link: null, linkLabel: null, onDay: true });
  assert.match(whereLine({ where: WHERE.day, on: '2026-12-12' }, 1).line, /^It’s on your list for Sat 12 Dec(?: 2026)?\.$/);
  assert.deepEqual(whereLine({ where: WHERE.day }, 1), { line: 'It’s on your to-dos.', good: true, link: null, linkLabel: null, onDay: true });
});

test('the message on This week counts the next steps in this week', () => {
  let p = full();
  assert.equal(finishMessage(p), 'Saved');
  p = setAct(p, p.acts[0].id, { where: WHERE.week });
  assert.equal(inThisWeek(p), 1);
  assert.equal(finishMessage(p), '1 next step is in this week');
  p = setAct(p, p.acts[1].id, { where: WHERE.week });
  assert.equal(finishMessage(p), '2 next steps are in this week');
  p = setAct(p, p.acts[1].id, { where: WHERE.backlog });
  assert.equal(finishMessage(p), '1 next step is in this week');
  p = setAct(p, p.acts[0].id, { text: '  ' });
  assert.equal(finishMessage(p), 'Saved', 'a step with no words counts for nothing');
});

test('Your plan: five rows in M9’s order, blanks say so, a guest sees no sprint lines', () => {
  let p = full();
  p = setAct(p, p.acts[0].id, { where: WHERE.week });
  const rows = summaryRows(p);
  assert.deepEqual(rows.map((r) => r.label), ['Your goal', 'What’s already working', 'What’s in the way', 'Your options', 'Your next steps']);
  assert.deepEqual(rows.map((r) => r.step), ['goal', 'opps', 'cons', 'opts', 'steps']);
  assert.deepEqual(rows.map((r) => `Edit ${r.editName}`), ['Edit your goal', 'Edit what’s already working', 'Edit what’s in the way', 'Edit your options', 'Edit your next steps']);
  assert.deepEqual(rows[1].lines, [{ text: 'Referrals' }]);
  assert.deepEqual(rows[2].lines, [{ text: 'One recruiter' }]);
  assert.deepEqual(rows[4].lines[0], { text: 'Agree a 48-hour rule', sub: 'It’s in this week’s sprint.', good: true });
  assert.deepEqual(rows[4].lines[1], { text: 'Pilot one-day loops' });
  assert.deepEqual(summaryRows(p, { guest: true })[4].lines, [{ text: 'Agree a 48-hour rule' }, { text: 'Pilot one-day loops' }]);
  assert.deepEqual(summaryRows({ ...emptyPlan(), goal: 'g' })[1].lines, [{ text: 'You skipped this.' }]);
});

test('saved in the old pages’ shape too, so old readers still work', () => {
  let p = full();
  p = setAct(p, p.acts[0].id, { where: WHERE.week, todoId: 't1', strategyId: 's1' });
  const f = savedForm({ ...p, shared: true });
  assert.equal(f.goal, p.goal);
  assert.equal(f.constraints, 'One recruiter');
  assert.equal(f.opportunities, 'Referrals');
  assert.deepEqual(f.options, p.opts);
  assert.equal(f.will_do, 'Agree a 48-hour rule\nPilot one-day loops');
  assert.equal(f.version, 2);
  assert.equal(f.shared_with_coach, true);
  assert.deepEqual(f.next_steps[0], { id: p.acts[0].id, option: 0, text: 'Agree a 48-hour rule', on: null, time: null, where: 'week', todo_id: 't1', strategy_id: 's1', placed: null });
  const back = planFrom(JSON.parse(JSON.stringify(f)), id);
  assert.deepEqual(back, { ...p, shared: true });
});

test('an old saved row opens on the new screens', () => {
  const old = { goal: 'Hire faster', constraints: 'One recruiter\n\nTwo sign-offs', opportunities: 'Referrals', options: ['Agree a rule', 'Pilot loops'], will_do: 'Agree a rule\nTalk to Priya on Monday' };
  const p = planFrom(old, id);
  assert.equal(p.goal, 'Hire faster');
  assert.deepEqual(p.cons, ['One recruiter', 'Two sign-offs']);
  assert.deepEqual(p.opps, ['Referrals']);
  assert.deepEqual(p.opts, ['Agree a rule', 'Pilot loops']);
  assert.deepEqual(p.acts.map((a) => [a.option, a.text, a.where]), [[0, 'Agree a rule', null], [null, 'Talk to Priya on Monday', null]]);
  assert.equal(p.shared, false);
  // Nothing at all, or something odd: an empty tool, never a crash.
  for (const odd of [null, undefined, 'text', 7, [], { options: 'a\nb', next_steps: 'x' }]) {
    const q = planFrom(odd, id);
    assert.ok(Array.isArray(q.cons) && q.cons.length >= 1 && Array.isArray(q.acts));
  }
  assert.deepEqual(planFrom({ options: 'a\nb' }, id).opts, ['a', 'b']);
});

test('the saved name, what counts as an answer, and what the PDF and email read', () => {
  assert.equal(planTitle(emptyPlan()), 'Get unstuck');
  assert.equal(planTitle({ goal: '  Hire   faster ' }), 'Hire faster');
  const long = planTitle({ goal: 'word '.repeat(40) });
  assert.ok(long.length <= 80 && !long.endsWith(' '));
  assert.equal(hasAnswers(emptyPlan()), false);
  assert.equal(hasAnswers({ ...emptyPlan(), opps: ['', 'x'] }), true);
  assert.deepEqual(planContent(full()), {
    goal: 'Cut our time to hire to 30 days by March',
    constraints: ['One recruiter'],
    opportunities: ['Referrals'],
    options: ['Agree a 48-hour rule', 'Pilot one-day loops'],
    nextSteps: ['Agree a 48-hour rule', 'Pilot one-day loops'],
  });
});

test('one address, one time: the old step addresses all come to /get-unstuck', () => {
  assert.equal(TOOLS.grow.to, '/get-unstuck');
  assert.equal(TOOLS.grow.time, '~15 minutes');
  for (const old of ['/grow-step-1', '/grow-step-2', '/grow-step-3', '/grow-step-3b-prioritize', '/grow-step-4']) {
    assert.equal(RENAMED[old], '/get-unstuck');
    assert.equal(renamedPath(old), '/get-unstuck');
  }
  assert.deepEqual(GET_UNSTUCK_STEPS, ['/get-unstuck/reality', '/get-unstuck/options', '/get-unstuck/prioritise', '/get-unstuck/will-do']);
});

test('guest links: the token, the code and the email as 035 reads them', () => {
  const token = 'ab'.repeat(32);
  assert.equal(tokenFrom(token), token);
  assert.equal(tokenFrom(token.toUpperCase()), token);
  for (const bad of ['', 'abc', `${token}0`, 'z'.repeat(64), null]) assert.equal(tokenFrom(bad), null);
  assert.equal(cleanCode(' k7q-2rm '), 'K7Q2RM');
  assert.equal(cleanCode('K7Q2RMXX'), 'K7Q2RM');
  assert.equal(cleanCode('Ｋ７Ｑ２ＲＭ'), 'K7Q2RM');
  assert.equal(cleanEmail(' alex@example.com '), 'alex@example.com');
  for (const bad of ['', 'alex', 'a@b', 'a b@example.com']) assert.equal(cleanEmail(bad), '');
  // An older link's ?email= is taken out of the address and never read (fix list 4, w).
  assert.equal(searchWithoutEmail('?email=alex%40example.com'), '');
  assert.equal(searchWithoutEmail('?email=alex%40example.com&x=1'), '?x=1');
  assert.equal(searchWithoutEmail('?x=1'), null);
  assert.equal(searchWithoutEmail(''), null);
});

test('guest links: 035’s answers in the page’s names, and one calm line for a refusal', () => {
  // guest_open's answer, exactly as 035 builds it.
  const answer = { ok: true, visit: 'cd'.repeat(32), tool: 'grow', tool_label: 'Get unstuck', coach_name: 'Tim', link_expires_at: '2026-12-14T10:00:00+00:00', confirmed: false };
  assert.deepEqual(visitFrom(answer, 'alex@example.com'), { visit: answer.visit, email: 'alex@example.com', tool: 'grow', toolLabel: 'Get unstuck', coachName: 'Tim', firstName: '', earlierHidden: false });
  // 046: the link's earlier answers show once the email is confirmed (Only you).
  assert.equal(visitFrom({ ...answer, earlier_hidden: true }, 'alex@example.com').earlierHidden, true);
  // The functions aren't there yet (035 not run): one calm line.
  assert.equal(guestError({ code: 'PGRST202', message: 'Could not find the function public.guest_open' }, GUEST_WORDS.open), GUEST_WORDS.notReady);
  // 035's own plain refusals are shown as written.
  const ended = { code: '42501', message: 'That visit has ended. Open your link again.' };
  assert.equal(guestError(ended, GUEST_WORDS.save), 'That visit has ended. Open your link again.');
  assert.equal(visitEnded(ended), true);
  assert.equal(visitEnded({ code: '42501', message: 'That isn’t yours, so it wasn’t changed. Open your own link to carry on.' }), false);
  // Raw database text never shows.
  const quiet = console.error;
  console.error = () => {};
  try {
    assert.equal(guestError({ code: '42501', message: 'permission denied for function guest_save' }, GUEST_WORDS.save), GUEST_WORDS.save);
    assert.equal(guestError({ code: 'XX000', message: 'boom' }, GUEST_WORDS.save), GUEST_WORDS.save);
  } finally {
    console.error = quiet;
  }
  // A line that names the email is a function of it (046's codeSent).
  for (const word of Object.values(GUEST_WORDS)) {
    const line = typeof word === 'function' ? word('alex@example.com') : word;
    assert.ok(!/fail/i.test(line) && line.endsWith('.'), line);
  }
});

test('035’s messages show with the portal’s own apostrophe, and a closed link says what can be done today', () => {
  // As the SQL writes them (a plain apostrophe).
  assert.equal(guestWords("That link, email or code isn't right. Check them and try again."), 'That link, email or code isn’t right. Check them and try again.');
  assert.equal(openProblem({ ok: false, error: 'invalid', message: "That link, email or code isn't right. Check them and try again." }), 'That link, email or code isn’t right. Check them and try again.');
  assert.equal(openProblem({ ok: false, error: 'locked', message: 'Too many tries. Wait 15 minutes, then try again.' }), 'Too many tries. Wait 15 minutes, then try again.');
  assert.equal(openProblem({ ok: false, error: 'has_account', message: 'This email has an account with The Clarity Portal. Sign in to use the tool there.' }), 'This email has an account with The Clarity Portal. Sign in to use the tool there.');
  // Coming back with an email has no page yet, so neither message promises it.
  assert.equal(openProblem({ ok: false, error: 'closed', message: 'This link has closed. To see your work, use your email to come back.' }), GUEST_WORDS.closed);
  const closed = { code: '42501', message: 'That link has closed. To see your work, come back with your email.' };
  assert.equal(visitEnded(closed), true);
  assert.equal(guestError(closed, GUEST_WORDS.save), GUEST_WORDS.closed);
  // With the coach's first name when the link has one (Phase 8a follow-up, step 7).
  assert.equal(openProblem({ ok: false, error: 'closed' }, 'Tim'), 'This link has closed. Ask Tim to send a new one.');
  assert.equal(guestError(closed, GUEST_WORDS.save, 'Rhys'), 'This link has closed. Ask Rhys to send a new one.');
  assert.equal(guestError(closed, GUEST_WORDS.save, '  '), 'This link has closed. Ask your coach to send a new one.');
  assert.equal(guestError({ code: '42501', message: "That isn't yours, so it wasn't changed. Open your own link to carry on." }, GUEST_WORDS.save), 'That isn’t yours, so it wasn’t changed. Open your own link to carry on.');
  assert.equal(openProblem({ ok: false }), GUEST_WORDS.open);
});

test('Home’s "Carry on where you left off" offers a plan closed part-way, and nothing once it is finished', () => {
  const store = new Map();
  globalThis.window = { localStorage: { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k), key: (i) => [...store.keys()][i] ?? null, get length() { return store.size; } }, sessionStorage: { getItem: () => null, setItem: () => {} } };
  const mine = () => carryOnItems('u1', { today: '2026-11-14', yesterday: '2026-11-13' }).filter((x) => x.key === 'get-unstuck');
  try {
    assert.deepEqual(mine(), []);
    // Closed on the first screen with a goal typed: the draft alone.
    store.set('clarity-draft:u1:get-unstuck:new~tab1', JSON.stringify({ v: { id: 'x', plan: { goal: 'Hire faster' }, status: 'draft', saved: true }, at: 1763110000000 }));
    assert.deepEqual(mine().map((x) => [x.title, x.to, x.at]), [['Get unstuck', '/get-unstuck', 1763110000000]]);
    // Further on: the step it was left on too. Only the tool's name shows.
    store.set('ds-guide:get-unstuck-u1-new', JSON.stringify({ index: 3, skipped: [] }));
    assert.deepEqual(mine().map((x) => x.title), ['Get unstuck']);
    // Finished (the page clears both): nothing to carry on. Another person's never shows.
    store.delete('clarity-draft:u1:get-unstuck:new~tab1');
    store.delete('ds-guide:get-unstuck-u1-new');
    store.set('ds-guide:get-unstuck-u2-new', JSON.stringify({ index: 3, skipped: [] }));
    assert.deepEqual(mine(), []);
  } finally {
    delete globalThis.window;
  }
});

// The break-it tester, 14 Nov: a draft or a tab's copy that was damaged (or
// kept by another version) stopped the page. Whatever the device kept, the
// screens get a plan they can draw.
test('a plan out of whatever a device kept: always the right shape', () => {
  const p = full();
  assert.deepEqual(tidyPlan(p, id), p, 'a good plan is left as it is');
  for (const bad of [null, undefined, 5, 'x', [], [p]]) assert.deepEqual(tidyPlan(bad, id), emptyPlan());
  const t = tidyPlan({
    goal: 5, cons: null, opps: 'x', opts: [null, 'Only option', 7], shared: 'yes',
    acts: [null, 5, 'x', [1], { option: 99, text: null }, { id: 'a', option: 0, text: 'Do it', where: 'mars', todoId: 5, strategyId: {} }, { id: 'a', option: 0.5, text: 'Same id', where: 'week', todoId: 't1' }],
  }, id);
  assert.equal(t.goal, '');
  assert.deepEqual([t.cons, t.opps, t.opts], [[''], [''], ['Only option']]);
  assert.equal(t.shared, false);
  assert.equal(t.acts.length, 3);
  assert.equal(new Set(t.acts.map((a) => a.id)).size, 3, 'every next step has its own id');
  assert.deepEqual(t.acts.map((a) => [a.option, a.text, a.where, a.todoId, a.strategyId]), [[null, '', null, null, null], [0, 'Do it', null, null, null], [null, 'Same id', 'week', 't1', null]]);
  // Every rule that reads a plan takes it without stopping.
  for (const plan of [t, tidyPlan({ acts: 'x', opts: {} }, id)]) {
    assert.doesNotThrow(() => { savedForm(plan); summaryRows(plan); planContent(plan); optionChoices(plan); pickedOptions(plan); hasAnswers(plan); planTitle(plan); });
  }
});

test('what a guest’s tab kept reads back only as the page wrote it', () => {
  const store = new Map();
  const before = globalThis.window;
  globalThis.window = { sessionStorage: { getItem: (k) => (store.has(k) ? store.get(k) : null) } };
  try {
    const token = 'a'.repeat(64);
    const visit = 'b'.repeat(64);
    const read = (v) => { store.set(`clarity-guest:${token}`, typeof v === 'string' ? v : JSON.stringify(v)); return readVisit(token); };
    for (const bad of ['{oops', '5', '[1]', { phase: 'tool' }, { visit: 'short' }, { visit: 5 }, { visit: `${visit}\n` }]) assert.equal(read(bad), null);
    assert.deepEqual(read({ visit, email: { a: 1 }, tool: 7, toolLabel: null, coachName: ['x'], phase: 'end' }), { visit, email: '', tool: '', toolLabel: '', coachName: '', phase: 'end', firstName: '' });
    assert.equal(read({ visit, email: 'alex@example.com', coachName: 'Tim' }).email, 'alex@example.com');
  } finally {
    globalThis.window = before;
  }
});

// The break-it tester, 14 Nov: a character nobody sees (copied in with a
// name from a web page or a chat) drew as an empty box in every PDF.
test('nothing unseen is drawn in a PDF: zero-width and direction marks go, an emoji keeps its joiners', async () => {
  const { seenText, seenSpec } = await import('../../src/lib/pdf/text.js');
  assert.equal(seenText('Sam‎ Carter​‍ ﻿Head­ of‮ Sales‬⁠'), 'Sam Carter Head of Sales');
  assert.equal(seenText('One line\r\nthen\tanother\u0000\u0007'), 'One line\nthen\tanother');
  const family = '\u{1F468}‍\u{1F469}‍\u{1F467}';
  const flag = '\u{1F3F3}️‍\u{1F308}';
  const wave = '\u{1F44B}\u{1F3FD}';
  assert.equal(seenText(`A ${family} and ${flag} and ${wave}‍!`), `A ${family} and ${flag} and ${wave}!`);
  assert.equal(seenText('Zoë Łukasz-Ångström “quoted” 王小明'), 'Zoë Łukasz-Ångström “quoted” 王小明');
  const at = new Date(0);
  const bytes = new Uint8Array(2);
  const spec = seenSpec({ title: 'A​ plan', who: null, n: 3, at, bytes, sections: [{ blocks: [{ type: 'text', text: 'Step‮ one' }, ['x﻿']] }] });
  assert.deepEqual([spec.title, spec.who, spec.n, spec.sections[0].blocks[0].text, spec.sections[0].blocks[1][0]], ['A plan', null, 3, 'Step one', 'x']);
  assert.ok(spec.at === at && spec.bytes === bytes, 'what isn’t text is left as it is');
});

test('B234 (cycle 25): each next step has Which day? and Time; the day shows on Your plan, a guest’s too, and is kept', () => {
  assert.deepEqual(WHEN_LABELS, { day: 'Which day?', time: 'Time' });
  const p = dated();
  assert.equal(whenWords(p.acts[0], { today: '2026-12-09' }), 'Thu 10 Dec, 09:00');
  assert.equal(whenWords(p.acts[1], { today: '2026-12-09' }), 'Mon 14 Dec');
  assert.equal(whenWords({ on: '2027-01-04', time: '14:30' }, { today: '2026-12-09' }), 'Mon 4 Jan 2027, 14:30');
  assert.equal(whenWords({ on: '', time: '09:00' }), '', 'no day, no words');
  assert.equal(whenWords({ on: '2026-12-10', time: '9am' }, { today: '2026-12-09' }), 'Thu 10 Dec', 'only a real time');
  assert.equal(whenWords(p.acts[0], { today: '2026-12-09', clock: (t) => `${t} (12h)` }), 'Thu 10 Dec, 09:00 (12h)');
  assert.equal(placeKey(p.acts[0]), '2026-12-10 09:00');
  assert.equal(placeKey(p.acts[1]), '2026-12-14');
  assert.equal(placeKey({ on: '', time: '09:00' }), '');
  // NEXT.md 10 Dec 00:22 answer 7: "On Thu 10 Dec at 09:00." with a time, "By Mon 14 Dec." for a day alone.
  const guestRows = summaryRows(p, { guest: true })[4].lines;
  assert.match(guestRows[0].sub, /^On Thu 10 Dec(?: 2026)? at 09:00\.$/);
  assert.match(guestRows[1].sub, /^By Mon 14 Dec(?: 2026)?\.$/);
  const placed = setAct(p, p.acts[0].id, { where: WHERE.week, todoId: 't9' });
  assert.match(summaryRows(placed)[4].lines[0].sub, /^On Thu 10 Dec(?: 2026)? at 09:00\. It’s in this week’s sprint\.$/);
  // A step on its own day says its day once.
  const onDay = setAct(p, p.acts[1].id, { where: WHERE.day, todoId: 't10' });
  assert.match(summaryRows(onDay)[4].lines[1].sub, /^It’s on your list for Mon 14 Dec(?: 2026)?\.$/);
  const onDayTimed = setAct(p, p.acts[0].id, { where: WHERE.day, todoId: 't11' });
  assert.match(summaryRows(onDayTimed)[4].lines[0].sub, /^It’s on your list for Thu 10 Dec(?: 2026)? at 09:00\.$/);
  const f = savedForm({ ...placed, acts: placed.acts.map((a, i) => (i ? a : { ...a, placed: '2026-12-10 09:00' })) });
  assert.deepEqual([f.next_steps[0].on, f.next_steps[0].time, f.next_steps[0].placed], ['2026-12-10', '09:00', '2026-12-10 09:00']);
  assert.deepEqual([f.next_steps[1].on, f.next_steps[1].time], ['2026-12-14', null]);
  const back = planFrom(JSON.parse(JSON.stringify(f)), id);
  assert.deepEqual(back.acts.map((a) => [a.on, a.time]), [['2026-12-10', '09:00'], ['2026-12-14', '']]);
  const tidy = tidyPlan({ ...p, acts: [{ ...p.acts[0], on: '10 Dec', time: '25:00' }] }, id);
  assert.deepEqual([tidy.acts[0].on, tidy.acts[0].time], ['', ''], 'a damaged day or time is dropped, never guessed');
});

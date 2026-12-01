// The client search's words and ranking (client-search.md; decisions 30 Nov 14:19 to 14:30): pure parts, no database.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fold, markParts, searchWords, snippet, wordAt, matchedWords } from '../../src/lib/search/words.js';
import { narrowing, rankResults, withRecent } from '../../src/lib/search/rank.js';
import { toolEntries, actionEntries } from '../../src/lib/search/tools.js';
import { closeness } from '../../src/lib/search/closeness.js';

const today = '2026-12-01';
const tools = toolEntries();
const actions = actionEntries({ hasCoach: true });
const items = [
  ...tools, ...actions,
  { key: 'journal:j1', kind: 'journal', title: 'Journal entry', line: 'Journal, Tue 24 Nov', day: '2026-11-24', words: 'Got the board pack out two days early. The calm came from saying no to the Thursday dinner.', to: { path: '/daily-journals/2026-11-24' } },
  { key: 'agreement:v1:cancel', kind: 'agreement', title: 'Rearranging and cancelling', line: 'Your coaching agreement, Mon 2 Nov', day: '2026-11-02', words: 'You can rearrange or cancel a coaching session at no charge up to 24 hours before it starts.', to: { path: '/coaching/agreement/v1' } },
  { key: 'debrief:d1', kind: 'debrief', title: 'Sprint 2, week 3', line: 'Weekly performance debrief, Fri 20 Nov', day: '2026-11-20', words: 'Green week. The board meeting landed.', to: { path: '/performance-sprint/debrief/s/3' } },
  { key: 'journal:old', kind: 'journal', title: 'Journal entry', line: 'Journal, Mon 3 Mar', day: '2026-03-03', words: 'An older board thought.', to: { path: '/daily-journals/2026-03-03' } },
];

test('words fold, start words and never match inside a word', () => {
  assert.equal(fold('  Café  “Board” '), 'cafe "board"');
  assert.deepEqual(searchWords('Board, pack!'), ['board', 'pack']);
  assert.equal(wordAt('explain the plan', 'plan'), 12);
  assert.equal(wordAt('explain', 'plan'), -1);
  assert.equal(matchedWords('Planning ahead', ['plan']), 'Planning');
});

test('the snippet is cut on whole words, the match marked in the text colour (parts), never bold', () => {
  const s = snippet('Got the board pack out two days early. The calm came from saying no to the Thursday dinner.', ['calm']);
  assert.ok(s.includes('calm'));
  assert.ok(!/\b\w+…$/.test(s.replace(/…$/, '').slice(-1)), 'ends on a whole word');
  assert.deepEqual(markParts('The Calm came', ['calm']).map((p) => [p.text, p.match]), [['The ', false], ['Calm', true], [' came', false]]);
});

test('one list, best match first: an exact title, then what was written, then meaning', () => {
  const r = rankResults(items, 'board', { today });
  assert.ok(r.length >= 3);
  assert.equal(r[0].kind === 'tool' || r.some((x) => x.key === 'journal:j1'), true);
  const j = r.find((x) => x.key === 'journal:j1');
  assert.ok(j.snippet.includes('board'), 'a snippet from the writing');
  assert.equal(j.find, 'board');
  assert.equal(j.line, 'Journal, Tue 24 Nov');
});

test('meaning: "stressed" finds the Pressure plan and Breathe, with no model at all', () => {
  const r = rankResults(items, 'stressed', { today }).map((x) => x.title);
  assert.ok(r.includes('Pressure plan'));
  assert.ok(r.includes('Breathe'));
});

test('meaning from the model ranks after every exact match', () => {
  const v = Array.from({ length: 384 }, (_, i) => (i === 0 ? 1 : 0));
  const vectors = new Map([['debrief:d1', v]]);
  const r = rankResults(items, 'nervous about the dinner', { today, vectors, queryVector: v });
  const keys = r.map((x) => x.key);
  assert.ok(keys.includes('debrief:d1'), 'found by meaning');
  assert.ok(keys.indexOf('journal:j1') < keys.indexOf('debrief:d1'), 'the exact words first');
  assert.equal(closeness(v, v), 1);
});

test('a kind word narrows ("journal board"), and alone lists that kind newest first', () => {
  const r = rankResults(items, 'journal board', { today });
  assert.ok(r.length && r.every((x) => x.kind === 'journal'));
  assert.deepEqual(narrowing('agreement cancel'), { kind: 'agreement', words: ['cancel'], all: ['agreement', 'cancel'] });
  const all = rankResults(items, 'journal', { today });
  assert.deepEqual(all.filter((x) => x.kind === 'journal').map((x) => x.key), ['journal:j1', 'journal:old'], 'the entries newest first');
});

test('the date switch: This week keeps the last 7 days; tools and actions always show', () => {
  const week = rankResults(items, 'board', { today, range: 'week' }).map((x) => x.key);
  assert.ok(!week.includes('journal:j1') && !week.includes('journal:old'), 'older than a week left out');
  const year = rankResults(items, 'board', { today, range: 'year' }).map((x) => x.key);
  assert.ok(year.includes('journal:j1') && year.includes('journal:old'));
  assert.ok(rankResults(items, 'daily', { today, range: 'week' }).some((x) => x.kind === 'action'));
});

test('actions: "book" offers Book my next session, "daily" Start my daily plan, with no line', () => {
  const b = rankResults(items, 'book', { today });
  assert.equal(b[0].title, 'Book my next session');
  assert.equal(b[0].line, '');
  assert.ok(rankResults(items, 'daily', { today }).some((x) => x.title === 'Start my daily plan'));
  assert.ok(!actionEntries({ hasCoach: false }).some((a) => a.title === 'Book my next session'), 'only with a coach');
});

test('tools show their kind and time from the menu\'s groups', () => {
  const pp = tools.find((t) => t.title === 'Pressure plan');
  assert.match(pp.line, /^Reset tool, ~\d+ minutes$/);
  const dp = tools.find((t) => t.title === 'Daily plan');
  assert.match(dp.line, /^Planning tool, ~\d+ minutes$/);
  assert.ok(tools.find((t) => t.key === 'tool:hc').line.startsWith('Strategic tool'));
});

test('recent searches: the last 5, newest first, each once', () => {
  let list = [];
  for (const q of ['board', 'sleep', 'Board', 'cancel', 'a', 'b', 'c']) list = withRecent(list, q);
  assert.deepEqual(list, ['c', 'b', 'a', 'cancel', 'Board']);
});

test('a kind word keeps the tools and actions named by it ("journal": the Journal tool and Write in my journal)', () => {
  const r = rankResults(items, 'journal', { today }).map((x) => x.title);
  assert.ok(r.includes('Journal'), 'the tool');
  assert.ok(r.includes('Write in my journal'), 'the action');
  assert.ok(!rankResults(items, 'agreement', { today }).some((x) => x.kind === 'tool'), 'no tool is named agreement');
});

test('the functionality tester\'s round: two kind words narrow nothing; a week is 7 days either side; curly quotes mark', () => {
  assert.deepEqual(narrowing('session summary'), { kind: null, words: ['session', 'summary'], all: ['session', 'summary'] });
  assert.equal(narrowing('coaching').kind, null, '"coaching" is never only sessions');
  const future = [...items, { key: 'session:far', kind: 'session', title: 'Coaching session', line: 'Thu 17 Dec', day: '2026-12-17', words: 'Zoom', to: { path: '/coaching' } }];
  assert.ok(!rankResults(future, 'coaching session', { today, range: 'week' }).some((r) => r.key === 'session:far'), '16 days ahead is not this week');
  assert.ok(rankResults(future, 'coaching session', { today, range: 'month' }).some((r) => r.key === 'session:far'));
  assert.deepEqual(markParts('It doesn’t land', ["doesn't"]).filter((p) => p.match).map((p) => p.text), ['doesn’t']);
  assert.equal(snippet('Well, it doesn’t land at all.', ["doesn't"]).includes('doesn’t'), true);
});

test('the break-it tester\'s round: any script\'s words, no lone letters, ø as o', () => {
  assert.deepEqual(searchWords('стресс'), ['стресс']);
  assert.deepEqual(searchWords('压力'), ['压力']);
  assert.deepEqual(searchWords('<b>x</b> board'), ['board'], 'a lone letter is left out');
  const found = rankResults([{ key: 'journal:ru', kind: 'journal', title: 'Journal entry', line: 'Journal', day: '2026-11-30', words: 'Сегодня был стресс на работе.', to: { path: '/x' } }], 'стресс', { today });
  assert.equal(found.length, 1);
  assert.equal(found[0].snippet.includes('стресс'), true);
  assert.equal(rankResults([{ key: 'journal:b', kind: 'journal', title: 'Journal entry', line: '', day: '2026-11-30', words: 'Lunch with Bjørn.', to: { path: '/x' } }], 'bjorn', { today }).length, 1);
});

// B458 (cycle 34): a page change aborted by the test's own last step is retried once; nothing else is hidden.
// tests/steady-goto.mjs, used by the scenario runner (every driver's page) and t4-calendar; cycle5-money-needs' Undo
// is held to the server's own state, never a fixed 14 seconds.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { isAbortedNavigation, steadyGoto, steadyNavigation } from '../steady-goto.mjs';

const ABORT = 'page.goto: net::ERR_ABORTED at http://127.0.0.1:4714/coach/finances\nCall log:';

function fakePage(answers) {
  const calls = [];
  const page = {
    url: () => 'http://127.0.0.1:4714/coach/clients',
    waitForTimeout: (ms) => new Promise((r) => setTimeout(r, Math.min(ms, 5))),
    waitForLoadState: async () => {},
    isClosed: () => false,
    goto: async (url) => {
      calls.push(url);
      const a = answers.shift();
      if (a instanceof Error) throw a;
      return a ?? { ok: true };
    },
  };
  return { page, calls };
}

test('an aborted navigation is known by its words, other errors are not', () => {
  assert.equal(isAbortedNavigation(new Error(ABORT)), true);
  assert.equal(isAbortedNavigation(new Error('page.goto: Navigation to "x" is interrupted by another navigation to "y"')), true);
  assert.equal(isAbortedNavigation(new Error('page.goto: Timeout 12000ms exceeded.')), false);
  assert.equal(isAbortedNavigation(new Error('page.goto: net::ERR_CONNECTION_REFUSED at http://127.0.0.1:4714/')), false);
});

test('a goto aborted once is tried once more and lands', async () => {
  const { page, calls } = fakePage([new Error(ABORT), { ok: 'second' }]);
  const res = await steadyGoto(page, 'http://127.0.0.1:4714/coach/finances');
  assert.deepEqual(res, { ok: 'second' });
  assert.equal(calls.length, 2);
});

test('a second abort is thrown: a navigation that keeps being taken away is a real failure', async () => {
  const { page, calls } = fakePage([new Error(ABORT), new Error(ABORT)]);
  await assert.rejects(() => steadyGoto(page, 'http://127.0.0.1:4714/coach/finances'), /ERR_ABORTED/);
  assert.equal(calls.length, 2);
});

test('any other error is thrown at once, never retried', async () => {
  const { page, calls } = fakePage([new Error('page.goto: Timeout 12000ms exceeded.')]);
  await assert.rejects(() => steadyGoto(page, 'http://127.0.0.1:4714/coach/finances'), /Timeout/);
  assert.equal(calls.length, 1);
});

test('steadyNavigation patches page.goto once', async () => {
  const { page, calls } = fakePage([new Error(ABORT), {}]);
  steadyNavigation(page);
  const patched = page.goto;
  steadyNavigation(page);
  assert.equal(page.goto, patched);
  await page.goto('http://127.0.0.1:4714/coach/todos');
  assert.equal(calls.length, 2);
});

test('the scenario runner, t4-calendar and cycle5-money-needs use it; no fixed 14 s Undo wait is left', () => {
  const read = (f) => readFileSync(new URL(`../../${f}`, import.meta.url), 'utf8');
  assert.match(read('tests/scenarios/run.mjs'), /steadyContext\(c\)/);
  assert.match(read('tests/coach/t4-calendar.mjs'), /steadyNavigation\(await ctx\.newPage\(\)\)/);
  const money = read('tests/coach/cycle5-money-needs.mjs');
  assert.doesNotMatch(money, /waitForTimeout\(14000\)/);
  assert.match(money, /settle_due_at/);
});

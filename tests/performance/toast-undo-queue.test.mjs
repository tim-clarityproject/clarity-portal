// B545 (NEXT.md 11 Dec 01:22, answer 8): a toast with Undo is never lost to a newer one (Gmail never loses Undo send).
// The rules are toastQueue.js's, run here without React; Toast.jsx sends every toast through them. The browser check is
// tests/c39/client.mjs (a delete with Undo, then a second toast at once: Undo still there and works).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { arrive, holdsUndo, nextUp, tidyQueue } from '../../src/components/design/toastQueue.js';

const undoToast = (message = 'Deleted') => ({ kind: 'undo', message, onUndo: () => {} });
const plain = (message = 'Added to this week.') => ({ kind: 'done', message });

test('B545: a plain toast still replaces a plain toast at once', () => {
  assert.deepEqual(arrive({ showing: plain('Saved') }, plain()), { action: 'show', queue: [] });
  assert.deepEqual(arrive({}, plain()), { action: 'show', queue: [] });
});

test('B545: a newer toast waits behind a toast with Undo, so Undo stays', () => {
  const said = arrive({ showing: undoToast() }, plain());
  assert.equal(said.action, 'wait');
  assert.equal(said.queue.length, 1);
  assert.equal(said.queue[0].message, 'Added to this week.');
});

test('B545: a second toast with Undo waits too, and shows after the first in order', () => {
  const first = undoToast('Deleted');
  const second = undoToast('Moved to next week');
  const said = arrive({ showing: first }, second);
  assert.equal(said.action, 'wait');
  const { next, queue } = nextUp(said.queue);
  assert.equal(next.message, 'Moved to next week');
  assert.ok(holdsUndo(next));
  assert.deepEqual(queue, []);
});

test('B545: an error shows at once and the toast with Undo comes back after it with the time it had left', () => {
  const said = arrive({ showing: undoToast(), left: 3200 }, { kind: 'error', message: 'That didn’t save.' });
  assert.equal(said.action, 'show');
  assert.equal(said.queue.length, 1);
  assert.equal(said.queue[0].message, 'Deleted');
  assert.equal(said.queue[0].resumeMs, 3200);
  assert.equal(arrive({ showing: undoToast(), left: 0 }, { kind: 'error' }).queue[0].resumeMs, 1000);
});

test('B545: a toast that replaces the one showing (its Undo covers both) takes its place', () => {
  assert.deepEqual(arrive({ showing: undoToast('Deleted') }, { ...undoToast('2 deleted'), replaces: true }), { action: 'show', queue: [] });
});

test('B545: keepUndo’s plain "Saved" is left out while a toast with Undo shows', () => {
  assert.equal(arrive({ showing: undoToast() }, { ...plain('Saved'), keepUndo: true }).action, 'drop');
  assert.equal(arrive({ showing: plain('Saved') }, { ...plain('Saved'), keepUndo: true }).action, 'show');
});

test('B545: the queue keeps every toast with Undo and only the newest plain one', () => {
  const q = tidyQueue([plain('a'), undoToast('u1'), plain('b'), undoToast('u2'), plain('c')]);
  assert.deepEqual(q.map((t) => t.message), ['u1', 'u2', 'c']);
  assert.deepEqual(nextUp([]), { next: null, queue: [] });
});

test('B545: a toast whose Undo was pressed no longer holds the queue', () => {
  assert.equal(holdsUndo({ ...undoToast(), undone: true }), false);
  assert.equal(holdsUndo({ kind: 'undo', message: 'Saved' }), false);
});

test('B545: Toast.jsx sends every toast through the queue and shows the next when one goes', () => {
  const src = readFileSync(new URL('../../src/components/design/Toast.jsx', import.meta.url), 'utf8');
  assert.match(src, /import \{ arrive, nextUp \} from '\.\/toastQueue';/);
  for (const kind of ['done', 'note', 'undo', 'error']) assert.match(src, new RegExp(`submit\\(\\{ kind: '${kind}'`));
  assert.doesNotMatch(src, /=> open\(\{ kind:/, 'no toast skips the queue');
  assert.match(src, /const \{ next, queue \} = nextUp\(waiting\.current\);/);
  assert.match(src, /timer\.current = setTimeout\(\(\) => finishRef\.current\(\), ms\);/);
  // The Life balance review's joined deletes ("2 deleted") cover the one before, so they replace it.
  const wheel = readFileSync(new URL('../../src/pages/wheelOfLife/WheelResults.jsx', import.meta.url), 'utf8');
  assert.match(wheel, /replaces: items\.length > 1,/);
});

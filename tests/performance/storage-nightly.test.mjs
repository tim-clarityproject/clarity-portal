// 082: the nightly run removes queued files of deleted coaching records from storage, then takes them off the queue.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { storageNightly } from '../../api/_routes/billing-nightly.js';

function fakeServer(rows, { refuse = new Set(), readFails = false } = {}) {
  const queue = rows.map((r) => ({ ...r }));
  const removed = [];
  return {
    queue, removed,
    from(table) {
      assert.equal(table, 'storage_purge_queue');
      return {
        select() { return this; },
        order() { return this; },
        limit(n) { return Promise.resolve(readFails ? { data: null, error: { message: 'no' } } : { data: queue.slice(0, n), error: null }); },
        delete() {
          return { in(_col, ids) { for (const id of ids) { const i = queue.findIndex((q) => q.id === id); if (i >= 0) queue.splice(i, 1); } return Promise.resolve({ error: null }); } };
        },
      };
    },
    storage: {
      from(bucket) {
        return { remove(paths) {
          if (refuse.has(bucket)) return Promise.resolve({ data: null, error: { message: 'refused' } });
          removed.push(...paths.map((p) => `${bucket}:${p}`));
          return Promise.resolve({ data: [], error: null });
        } };
      },
    },
  };
}

test('each queued file is removed from its own bucket, then taken off the queue', async () => {
  const s = fakeServer([
    { id: 1, bucket: 'client-files', path: 'a/1.pdf' }, { id: 2, bucket: 'coach-files', path: 'b/2.pdf' }, { id: 3, bucket: 'client-files', path: 'a/3.pdf' },
  ]);
  const out = await storageNightly({ server: s });
  assert.deepEqual(out, { filesRemoved: 3, problems: 0 });
  assert.deepEqual(s.removed.sort(), ['client-files:a/1.pdf', 'client-files:a/3.pdf', 'coach-files:b/2.pdf']);
  assert.equal(s.queue.length, 0);
});

test('a bucket that refuses keeps its files queued for the next night; the other bucket still goes', async () => {
  const s = fakeServer([{ id: 1, bucket: 'client-files', path: 'a/1.pdf' }, { id: 2, bucket: 'coach-files', path: 'b/2.pdf' }], { refuse: new Set(['coach-files']) });
  const out = await storageNightly({ server: s });
  assert.deepEqual(out, { filesRemoved: 1, problems: 1 });
  assert.deepEqual(s.queue.map((q) => q.id), [2]);
});

test('files go in pieces of at most the chunk size', async () => {
  const rows = Array.from({ length: 250 }, (_, i) => ({ id: i + 1, bucket: 'client-files', path: `p/${i}.pdf` }));
  const s = fakeServer(rows);
  const out = await storageNightly({ server: s, chunk: 100 });
  assert.equal(out.filesRemoved, 250);
  assert.equal(s.queue.length, 0);
});

test('an unreadable queue is one problem and removes nothing', async () => {
  const s = fakeServer([{ id: 1, bucket: 'client-files', path: 'a/1.pdf' }], { readFails: true });
  assert.deepEqual(await storageNightly({ server: s }), { filesRemoved: 0, problems: 1 });
  assert.equal(s.removed.length, 0);
});

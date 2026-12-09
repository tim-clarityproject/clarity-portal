// B131 (NEXT.md 9 Dec 17:22, rule 9): a burst of 97 settled invoices loaded with the portal never toasts as new ("Sam
// Carter settled invoice PRACTICE-0001, and 96 more" sat over Harbour Rowing's page at 1280). Only what was written
// while the coach is looking is news; the rest waits in the bell. And a toast already placed is placed again when the
// page's content arrives under it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { newsSince, NEWS_SLACK_MS } from '../../src/lib/coach/alerts.js';

const opened = Date.parse('2026-12-09T17:00:00Z');
const at = (ms) => new Date(opened + ms).toISOString().replace('T', ' ').replace(/\.\d+Z$/, '');
const paid = (i, ms) => ({ id: `n${i}`, kind: 'payment', item_kind: 'invoice', title: `Sam Carter settled invoice PRACTICE-${String(i).padStart(4, '0')}`, read_at: null, created_at: at(ms) });

test('97 settled invoices from before the portal opened are never news, even arriving after a partial first read', () => {
  const burst = Array.from({ length: 97 }, (_, i) => paid(i + 1, -3 * 24 * 3600e3 + i * 1000));
  // The first read saw nothing (device copy empty), then the 97 arrive: all from before, so no toast.
  assert.deepEqual(newsSince(burst, { seen: new Set(), since: opened }), []);
});

test('one written while the coach is looking is news; one already seen, read or a to-do reminder is not', () => {
  const fresh = paid(200, 5 * 60e3);
  assert.deepEqual(newsSince([fresh], { seen: new Set(), since: opened }).map((n) => n.id), ['n200']);
  assert.deepEqual(newsSince([fresh], { seen: new Set(['n200']), since: opened }), []);
  assert.deepEqual(newsSince([{ ...fresh, read_at: at(6e5) }], { seen: null, since: opened }), []);
  assert.deepEqual(newsSince([{ ...fresh, item_kind: 'todo' }], { since: opened }), []);
});

test('a minute of clock slack counts; an unreadable time never does', () => {
  assert.equal(newsSince([paid(1, -NEWS_SLACK_MS + 1000)], { since: opened }).length, 1);
  assert.equal(newsSince([paid(1, -NEWS_SLACK_MS - 1000)], { since: opened }).length, 0);
  assert.equal(newsSince([{ ...paid(1, 0), created_at: null }], { since: opened }).length, 0);
});

test('the coach frame uses it, and the toast is placed again when the page draws under it', () => {
  const app = readFileSync(new URL('../../src/pages/coach/CoachApp.jsx', import.meta.url), 'utf8');
  assert.match(app, /newsSince\(notifications, \{ seen: seen\.current, since: openedAt\.current \}\)/);
  const toast = readFileSync(new URL('../../src/components/design/Toast.jsx', import.meta.url), 'utf8');
  assert.match(toast, /drawn = setTimeout\(place, 200\)/);
  assert.match(toast, /putBack\.mode === 'room' \|\| putBack\.mode === 'held'/);
});

// Cycle 31, booking (Tim's job J1; NEXT.md 9 Dec 23:22): FM18 (a stale tab never moves a call back), B390 (a client's
// Book, Move and Cancel never sit under the Breathe band) and B381 (the Where? list brought into view; the box keeps
// what's chosen, selected). The browser side is tests/coach/c31-booking.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { basedOf, T } from '../../src/lib/coach/calendar.js';
import { MOVED_ELSEWHERE, MOVED_ELSEWHERE_OTHER, movedElsewhereWords, stillAt } from '../../src/lib/coach/movedElsewhere.js';

const src = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');

test('FM18: the refusal is Google Calendar’s, in Tim’s words', () => {
  // B405 (NEXT.md 10 Dec 02:22, rule 9 point 4): "somewhere else", with Reload on the sheet itself.
  assert.equal(MOVED_ELSEWHERE, 'This session was changed somewhere else.');
  assert.equal(movedElsewhereWords([{ table: T.items, id: 'i', session: true }]), MOVED_ELSEWHERE);
  assert.equal(movedElsewhereWords([{ table: T.items, id: 'i', session: false }]), MOVED_ELSEWHERE_OTHER);
});

test('FM18: a call is "still where this tab saw it" only while its times are the same instants', () => {
  const base = { starts_at: '2026-12-17T15:30:00Z', ends_at: '2026-12-17T16:30:00Z' };
  assert.equal(stillAt({ starts_at: '2026-12-17T15:30:00+00:00', ends_at: '2026-12-17T16:30:00.000Z' }, base), true, 'the same instant written another way');
  assert.equal(stillAt({ starts_at: '2026-12-17T17:00:00Z', ends_at: '2026-12-17T18:00:00Z' }, base), false, 'moved in another tab');
  assert.equal(stillAt({ starts_at: '2026-12-17T15:30:00Z', ends_at: '2026-12-17T17:00:00Z' }, base), false, 'lengthened in another tab');
  assert.equal(stillAt({ starts_at: '2026-12-17T15:30:00Z', ends_at: 'x' }, { starts_at: '2026-12-17T15:30:00Z' }), true, 'a session has no end of its own');
  assert.equal(stillAt(null, base), false);
});

test('FM18: what a save is based on: a call’s item, a session, never a repeat, an all-day item or a to-do', () => {
  const item = { id: 'i1', starts_at: 'a', ends_at: 'b', repeat_rule: null };
  assert.deepEqual(basedOf({ type: 'item', item, session: { id: 's1' } }), [{ table: T.items, id: 'i1', starts_at: 'a', ends_at: 'b', session: true }]);
  assert.deepEqual(basedOf({ type: 'item', item, kind: 'own_time' }), [{ table: T.items, id: 'i1', starts_at: 'a', ends_at: 'b', session: false }]);
  assert.deepEqual(basedOf({ type: 'session', session: { id: 's1', starts_at: 'a' } }), [{ table: T.sessions, id: 's1', starts_at: 'a', session: true }]);
  assert.deepEqual(basedOf({ type: 'item', item: { ...item, repeat_rule: { every: 'week' } } }), []);
  assert.deepEqual(basedOf({ type: 'item', item: { ...item, all_day: true } }), []);
  assert.deepEqual(basedOf({ type: 'todo', todo: {} }), []);
  assert.deepEqual(basedOf(null), []);
});

test('FM18: the panel keeps the times it opened with; every move and edit of a call goes through the check', () => {
  const panels = src('src/pages/coach/calendarPanels.jsx');
  assert.match(panels, /based: basedOf\(entry\),/, 'the draft keeps the opening times');
  assert.match(panels, /based: d\.based \|\| basedOf\(entry\)/, 'the panel’s save is based on them');
  assert.match(src('src/lib/coach/calendar.js'), /return plan\(data, \{ save, words, tell, based: basedOf\(e\) \}\);/, 'a drag is based too');
  const parts = src('src/pages/coach/calendarParts.jsx');
  assert.match(parts, /plan\.based\?\.length \? await saveRowsIfUnmoved\(userId, plan\.save, plan\.based\)/);
  assert.match(parts, /if \(onMoved\) onMoved\(\); else toast\.say\(movedElsewhereWords\(plan\.based\)\)/, 'said on the sheet, or calmly, never with a success tick');
  const store = src('src/lib/coach/store.js');
  assert.match(store, /export async function saveRowsIfUnmoved\(/);
  assert.match(store, /saveRow\(userId, table, row, \{ basedOn \}\)/, 'the write itself is "only if unchanged" since the read');
});

test('B390: the booking step’s foot and Cancel’s question are brought into view above the Breathe band', () => {
  const s = src('src/pages/coaching/CoachingSessions.jsx');
  assert.match(s, /ref=\{actsRef\} className="coaching-acts"/);
  assert.match(s, /ref=\{cancelRef\} className="coaching-book"/);
  assert.match(s, /requestAnimationFrame\(\(\) => showOpened\(el\)\)/);
  const keep = src('src/lib/keepPlace.js');
  assert.match(keep, /querySelector\('\.ds-orb-band'\)/, 'the band’s own top is the foot of the view');
});

test('B381: the Where? list is kept in view as it opens; the box keeps its words, selected', () => {
  const w = src('src/components/design/WhereBox.jsx');
  assert.match(w, /keepShown\(input\.current, list\.current\)/);
  assert.match(w, /e\.target\.select\(\)/);
  assert.doesNotMatch(w, /setQuery\(''\)/, 'tapping never empties the box');
  assert.match(w, /const asked = typed \? query : '';/, 'every place is listed until something is typed');
  assert.match(src('src/lib/keepPlace.js'), /export function keepShown\(trigger, region\)/);
});

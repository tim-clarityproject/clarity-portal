// A to-do added from a calendar slot (cycle 6, h6): the quick add's Event | To-do switch (Google Calendar's Event |
// Task), To-dos' own quick add on the To-do side, and the slot's day, time and length standing until another day or
// time is typed or picked (todoFromSlot). The scenario benchmark from the calendar is Google Calendar's task at a time.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { EVENT_KINDS, QUICK_KINDS, QUICK_SIDES, todoFromSlot } from '../../src/lib/coach/calendar.js';
import { parseQuickAdd, withPicked } from '../../src/lib/coach/day.js';
import { BEST, bestSteps } from '../scenarios/benchmarks.mjs';

const TODAY = '2026-12-08';
const SLOT = { day: '2026-12-10', fromMin: 10 * 60, toMin: 11 * 60 };
const read = (text, picked = {}) => withPicked(parseQuickAdd(text, { todayKey: TODAY, defaultDay: SLOT.day, clients: [{ id: 'c1', name: 'Priya Natarajan' }], leads: [{ id: 'l1', name: 'Jonas Weller' }] }), picked, TODAY);

test('the quick add has two sides, Event and To-do, and "What is it?" lists only the event kinds', () => {
  assert.deepEqual(QUICK_SIDES.map((s) => s.label), ['Event', 'To-do']);
  assert.ok(QUICK_KINDS.some((k) => k.value === 'todo'));
  assert.ok(!EVENT_KINDS.some((k) => k.value === 'todo'));
  assert.equal(EVENT_KINDS.length, QUICK_KINDS.length - 1);
});

test('words with no day or time take the slot: its day, its time and its length', () => {
  const t = todoFromSlot(read('Send the notes'), SLOT);
  assert.equal(t.planned_on, '2026-12-10');
  assert.equal(t.planned_time, '10:00');
  assert.equal(t.minutes, 60);
});

test('a typed time wins over the slot, and keeps a typed length', () => {
  const t = todoFromSlot(read('Send the notes 18:00 30m'), SLOT);
  assert.equal(t.planned_on, '2026-12-10');
  assert.equal(t.planned_time, '18:00');
  assert.equal(t.minutes, 30);
});

test('another typed day keeps no time from the slot (Todoist: typed words win)', () => {
  const t = todoFromSlot(read('Send the notes tomorrow'), SLOT);
  assert.equal(t.planned_on, '2026-12-09');
  assert.equal(t.planned_time, null);
});

test('priority, a client, a lead and a repeat typed on the calendar are kept as on To-dos', () => {
  const a = todoFromSlot(read('Call back p2 every 2 weeks after done #Priya Natarajan'), SLOT);
  assert.equal(a.priority, 2);
  assert.equal(a.profile_id, 'c1');
  assert.deepEqual(a.repeat_rule, { every: 'week', interval: 2, from: 'done' });
  assert.equal(a.planned_time, '10:00');
  const b = todoFromSlot(read('Follow up p1 #Jonas Weller'), SLOT);
  assert.equal(b.lead_id, 'l1');
  assert.equal(b.priority, 1);
});

test('someday stays someday; a picked day other than the slot\'s keeps no time', () => {
  assert.equal(todoFromSlot(read('Read the book someday'), SLOT).planned_on, null);
  const t = todoFromSlot(read('Send the notes', { date: '2026-12-14' }), SLOT);
  assert.equal(t.planned_on, '2026-12-14');
  assert.equal(t.planned_time, null);
});

test('a slot near midnight never runs past the day, and a short slot counts 15 minutes at least', () => {
  const t = todoFromSlot(read('Late one'), { day: SLOT.day, fromMin: 23 * 60 + 55, toMin: 24 * 60 });
  assert.equal(t.planned_time, '23:45');
  assert.equal(t.minutes, 15);
});

test('the to-do scenarios from the calendar are held to Google Calendar\'s task at a time (4); elsewhere Todoist\'s 3', () => {
  assert.equal(BEST.todo.calendar, 4);
  assert.equal(bestSteps('todo', { values: { from: 'calendar' }, facts: {} }), 4);
  assert.equal(bestSteps('todo', { values: { from: 'todos_page' }, facts: {} }), 3);
  assert.equal(bestSteps('todo', { values: { from: 'client_page' }, facts: {} }), 3);
  assert.match(readFileSync(new URL('../scenarios/benchmarks.md', import.meta.url), 'utf8'), /4 from the calendar/);
});

test('the client page\'s To-dos fold carries its add in the head, open or closed, and the calendar quick add its To-do side', () => {
  const page = readFileSync(new URL('../../src/pages/coach/ClientPage.jsx', import.meta.url), 'utf8');
  assert.match(page, /<Fold title="To-dos"[^]*?add=\{<AddLink label="Add a to-do"/);
  const panels = readFileSync(new URL('../../src/pages/coach/calendarPanels.jsx', import.meta.url), 'utf8');
  assert.match(panels, /<CalendarTodoAdd slot=\{slot\}/);
  assert.doesNotMatch(panels, /QUICK_KINDS\.map\(/);
});

test('"#First" is a client only when no other client has that first name; a full name always wins', () => {
  const clients = [{ id: 'a', name: 'Rosalind T. Blackthorn' }, { id: 'b', name: 'Rosalind Okafor' }, { id: 'c', name: 'Corin Vale' }];
  const p = (text) => parseQuickAdd(text, { todayKey: TODAY, clients });
  assert.equal(p('Call back #Corin').profile_id, 'c');
  assert.equal(p('Call back #Rosalind Okafor').profile_id, 'b');
  assert.equal(p('Call back #Rosalind').profile_id, null, 'two Rosalinds: never the first one found');
  // A full name not on the page yet never lands on another client who shares its first name.
  const missing = p('Send the notes #Rosalind T. Dunmore');
  assert.equal(missing.profile_id, null);
  assert.equal(missing.title, 'Send the notes');
});

test('an add with "#" waits for the leads and clients that come after the first screen, then reads the words again', () => {
  const parts = readFileSync(new URL('../../src/pages/coach/todoParts.jsx', import.meta.url), 'utf8');
  assert.match(parts, /if \(!whole && \/\(\^\|\\s\)#\\S\/\.test\(state\.text\)\)/);
  assert.match(parts, /const now = latest\.current;/);
  assert.match(parts, /await now\.actions\.add\(was\.todo, defaults\)/);
});

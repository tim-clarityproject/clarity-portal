// Follow-up 18 (Tim, 7 Dec 2026): the coach's to-dos, the Todoist pattern. The rules behind the browser suite
// (tests/coach/fu18-todos.mjs): the quick add's plain words and chips, four priorities from Important, Today's order,
// Overdue in words, 15 minutes for no estimate, reminders and to-dos as busy for booking.
//
//   node --import ./tests/scores/register.mjs --test tests/performance/fu18-todos.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { pathToFileURL } from 'node:url';
import { resolve as resolvePath } from 'node:path';

// todoActions.js reads the device's store, which loads the database client: the stand-in client of coach-two-tabs.
const stub = pathToFileURL(resolvePath('tests/coach/supabase-stub.mjs')).href;
register(`data:text/javascript,${encodeURIComponent(`export async function resolve(s, c, n) { if (/(^|\\/)supabase(\\.js)?$/.test(s) && String(c.parentURL || '').includes('/src/lib/')) return { url: ${JSON.stringify(stub)}, shortCircuit: true }; return n(s, c); }`)}`);
import {
  dayLoad, dateChoices, isOverdue, nextWeekDay, overdueWords, parseQuickAdd, priorityOf, priorityPatch, quickAddChips, quickAddMarks, reminderClock,
  reminderPatch, reminderWords, suggestMoves, tabDefaultDay, todayTodos, todoFacts, todoMinutes, TODO_DEFAULT_MINUTES, weekendDay, withoutMarks, withPicked,
} from '../../src/lib/coach/day.js';
import { busySpans, DEFAULT_TODO_MINUTES, freeTimes } from '../../src/lib/coach/calendar.js';

const TODAY = '2026-12-07'; // a Monday
const ellie = { id: 'E', name: 'Ellie Dubuque' };
const ctx = { todayKey: TODAY, clients: [ellie, { id: 'P', name: 'Priya Shah' }], leads: [{ id: 'L1', name: 'Harbour Rowing' }], lists: [{ id: 'K', name: 'Kestrel renewal' }] };
const todo = (id, extra = {}) => ({ id, title: id, planned_on: TODAY, planned_time: null, position: 1000, ...extra });

test('the quick add reads Tim’s sentence: "Call Ellie’s club about invoices fri 3pm p1 #Dubuque"', () => {
  const text = "Call Ellie's club about invoices fri 3pm p1 #Dubuque";
  const p = parseQuickAdd(text, ctx);
  assert.deepEqual([p.title, p.planned_on, p.planned_time, p.priority, p.important, p.profile_id], ["Call Ellie's club about invoices", '2026-12-11', '15:00', 1, true, 'E']);
  assert.deepEqual(quickAddMarks(text, p).map((m) => [text.slice(m.from, m.to), m.field]), [['fri', 'date'], ['3pm', 'time'], ['p1', 'priority'], ['#Dubuque', 'client']], 'each recognised run is highlighted where it was typed');
  assert.deepEqual(quickAddChips(p, ctx), ['Fri 11 Dec', 'at 15:00', 'Ellie Dubuque', 'Priority 1']);
});

test('days and times in plain words, as Todoist reads them', () => {
  const day = (t) => parseQuickAdd(`Ring the venue ${t}`, ctx).planned_on;
  const time = (t) => parseQuickAdd(`Ring the venue ${t}`, ctx).planned_time;
  assert.equal(day('tomorrow'), '2026-12-08');
  assert.equal(day('next week'), '2026-12-14', 'next week is its Monday');
  assert.equal(day('this weekend'), '2026-12-12', 'this weekend is its Saturday');
  assert.equal(day('12 Dec'), '2026-12-12');
  assert.equal(day('Jan 4'), '2027-01-04', 'a day this year that has passed means next year’s');
  assert.equal(day('on 3 dec'), '2027-12-03');
  assert.equal(day('fri'), '2026-12-11');
  assert.equal(time('3pm'), '15:00');
  assert.equal(time('at 9:30am'), '09:30');
  assert.equal(time('12am'), '00:00');
  assert.equal(time('12pm'), '12:00');
  assert.equal(time('at 14.45'), '14:45');
  assert.equal(parseQuickAdd('Ring the venue 3pm', ctx).planned_on, TODAY, 'a time alone is today');
  assert.equal(parseQuickAdd('Ring the venue 3pm', { ...ctx, defaultDay: '2026-12-08' }).planned_on, '2026-12-08', 'on Upcoming, tomorrow');
  assert.equal(parseQuickAdd('Ring the venue', { ...ctx, defaultDay: null }).someday, true);
  assert.equal(parseQuickAdd('Plan 13 pm review', ctx).planned_time, null, '13pm is no time');
  assert.equal(parseQuickAdd('Draft the 32 Dec memo', ctx).title, 'Draft the 32 Dec memo', 'a day that doesn’t exist stays in the title');
});

test('priorities p1 to p4, ! is p1, a deadline with due, and a lead by name', () => {
  assert.deepEqual([2, 3, 4].map((n) => parseQuickAdd(`Send it p${n}`, ctx).priority), [2, 3, 4]);
  assert.equal(parseQuickAdd('Send it !', ctx).priority, 1);
  assert.equal(parseQuickAdd('Send it p5', ctx).title, 'Send it p5', 'p5 isn’t a priority');
  assert.equal(parseQuickAdd('Send it', ctx).priority, null, 'none typed: none set');
  const due = parseQuickAdd('Send the renewal due fri', ctx);
  assert.deepEqual([due.title, due.due_on, due.planned_on], ['Send the renewal', '2026-12-11', null]);
  const lead = parseQuickAdd('Follow up #Harbour Rowing tomorrow', ctx);
  assert.deepEqual([lead.lead_id, lead.profile_id, lead.title], ['L1', null, 'Follow up']);
  assert.equal(parseQuickAdd('Prep #Shah', ctx).profile_id, 'P', 'one word of a client’s name no other client shares');
});

test('chips picked by hand win over the typed words, and take them out of the box', () => {
  const text = 'Call Ellie fri 3pm p1';
  const p = parseQuickAdd(text, ctx);
  assert.equal(withoutMarks(text, p, ['date', 'time']), 'Call Ellie p1');
  const t = withPicked(p, { date: '2026-12-08', priority: 2, who: { lead_id: 'L1' }, reminder: '10' }, TODAY);
  assert.deepEqual([t.planned_on, t.planned_time, t.priority, t.important, t.profile_id, t.lead_id, t.remind, t.remind_before], ['2026-12-08', '15:00', 2, false, null, 'L1', true, 10]);
  const noTime = withPicked(parseQuickAdd('Call Ellie', ctx), { reminder: '0' }, TODAY);
  assert.deepEqual([noTime.planned_on, noTime.planned_time, noTime.remind], [TODAY, '09:00', true], 'a reminder with no time comes at 09:00');
  assert.deepEqual(withPicked(p, { date: null }, TODAY).someday, true, 'No date: Someday');
  assert.deepEqual(withPicked(parseQuickAdd('Pay the VAT', ctx), { repeat: 'week2done' }, TODAY).repeat_rule, { every: 'week', interval: 2, from: 'done' });
  assert.deepEqual(dateChoices(TODAY).map((d) => [d.label, d.day]), [['Today', TODAY], ['Tomorrow', '2026-12-08'], ['This weekend', '2026-12-12'], ['Next week', '2026-12-14'], ['No date', null]]);
  assert.deepEqual(['today', 'upcoming', 'someday'].map((tab) => tabDefaultDay(tab, TODAY)), [TODAY, '2026-12-08', null]);
  assert.equal(weekendDay('2026-12-13'), '2026-12-13', 'on a Sunday, this weekend is today');
  assert.equal(nextWeekDay('2026-12-13'), '2026-12-14');
});

test('Important is priority 1, and the two are saved in step', async () => {
  const { rowsForNew } = await import('../../src/lib/coach/todoActions.js');
  assert.equal(priorityOf({ important: true }), 1, 'a to-do from before 102');
  assert.equal(priorityOf({ important: false }), 4);
  assert.equal(priorityOf({ priority: 2, important: false }), 2);
  assert.deepEqual(priorityPatch(1), { priority: 1, important: true });
  assert.deepEqual(priorityPatch(3), { priority: 3, important: false });
  const { todo: made } = rowsForNew(parseQuickAdd("Call Ellie's club fri 3pm p1 #Dubuque", ctx), { coachId: 'C', lists: ctx.lists });
  assert.deepEqual([made.priority, made.important, made.profile_id, made.planned_time], [1, true, 'E', '15:00']);
  const { todo: plain } = rowsForNew(parseQuickAdd('Tidy the drive', ctx), { coachId: 'C' });
  assert.deepEqual([plain.priority, plain.important], [4, false]);
});

test('Today sorts by priority, then time, then the coach’s own order', () => {
  const all = [
    todo('tidy', { priority: 4, planned_time: '08:00' }), todo('ring', { priority: 2, planned_time: '10:00' }),
    todo('sign', { priority: 1 }), todo('prep', { priority: 1, planned_time: '09:00' }), todo('old', { important: true, planned_time: '07:00' }),
  ];
  assert.deepEqual(todayTodos(all, TODAY).work.map((t) => t.id), ['old', 'prep', 'sign', 'ring', 'tidy']);
});

test('an overdue to-do says so in words: its day or its deadline has passed', () => {
  assert.equal(overdueWords(todo('a', { planned_on: '2026-12-06' }), TODAY), 'Overdue since yesterday');
  assert.equal(overdueWords(todo('a', { planned_on: '2026-12-03' }), TODAY), 'Overdue since Thu 3 Dec');
  assert.equal(overdueWords(todo('a', { due_on: '2026-12-04' }), TODAY), 'Overdue since Fri 4 Dec', 'a deadline that has passed');
  assert.equal(overdueWords(todo('a', { planned_on: TODAY, first_planned_on: '2026-12-02' }), TODAY), 'Overdue since Wed 2 Dec', 'moved on to today, it was due before');
  assert.equal(overdueWords(todo('a', { planned_on: '2026-12-06', done_at: 'x' }), TODAY), '', 'done is never overdue');
  assert.equal(isOverdue(todo('a'), TODAY), false);
  assert.deepEqual(todoFacts(todo('a', { planned_on: '2026-12-06', due_on: '2026-12-05', priority: 1, profile_id: 'E' }), { clients: ctx.clients, view: 'today' }, TODAY), ['Overdue since Sat 5 Dec', 'Ellie Dubuque'], 'one Overdue, never a passed "Due" as well');
});

test('a to-do with no estimate counts as 15 minutes (F18.5)', () => {
  assert.equal(TODO_DEFAULT_MINUTES, 15);
  assert.equal(DEFAULT_TODO_MINUTES, 15, 'the calendar draws and places it as 15 minutes too');
  assert.equal(todoMinutes({}), 15);
  assert.equal(todoMinutes({ minutes: 45 }), 45);
  const settings = { working_hours: { mon: { from: '09:00', to: '10:00' } } };
  const todos = [todo('a', { minutes: 30 }), todo('b'), todo('c'), todo('d', { after_work: true })];
  const load = dayLoad({ todos, settings, dayKey: TODAY });
  assert.deepEqual([load.todoMinutes, load.over], [60, 0], '30 + 15 + 15; After work left out');
  assert.equal(dayLoad({ todos: [...todos, todo('e')], settings, dayKey: TODAY }).over, 15);
  assert.deepEqual(suggestMoves([todo('a', { minutes: 30, priority: 1 }), todo('b')], 15), ['b']);
});

test('a reminder: at its time or before it, said on the row', () => {
  const t = todo('r', { planned_time: '15:00:00', remind: true, remind_before: 10 });
  assert.equal(reminderClock(t), '14:50');
  assert.equal(reminderWords(t), 'Reminder 14:50');
  assert.equal(reminderClock({ ...t, planned_time: '00:05', remind_before: 30 }), '23:35');
  assert.equal(reminderWords({ ...t, remind: false }), '');
  assert.deepEqual(reminderPatch(t, 'none', TODAY), { remind: false, remind_before: null });
  assert.deepEqual(reminderPatch(todo('x'), '60', TODAY), { remind: true, remind_before: 60, planned_on: TODAY, planned_time: '09:00', someday: false });
});

test('to-dos with a time count as busy for booking only when chosen', () => {
  const t = { id: 't', title: 'Book the Dubuque venue', planned_on: '2026-12-09', planned_time: '11:00:00', minutes: 60 };
  const span = { from: '2026-12-09T00:00:00Z', to: '2026-12-10T00:00:00Z', coachZone: 'Europe/London' };
  assert.equal(busySpans({ ...span, todos: [t] }).length, 0, 'off: to-dos never block');
  const on = busySpans({ ...span, todos: [t, { ...t, id: 'u', planned_time: null }, { ...t, id: 'v', done_at: 'x' }], todosBusy: true });
  assert.deepEqual(on.map((o) => [o.id, o.start.toISOString(), o.end.toISOString()]), [['todo:t', '2026-12-09T11:00:00.000Z', '2026-12-09T12:00:00.000Z']]);
  const base = { source: 'hours', minutes: 30, from: new Date('2026-12-09T00:00:00Z'), to: new Date('2026-12-10T00:00:00Z'), now: new Date('2026-12-01T09:00:00Z'), coachZone: 'Europe/London', earlyAndLate: true };
  const settings = { working_hours: { wed: { from: '09:00', to: '17:00' } } };
  const offAt = freeTimes({ ...base, settings, todos: [t] }).map((d) => d.toISOString());
  const onAt = freeTimes({ ...base, settings: { ...settings, booking: { todos_busy: true } }, todos: [t] }).map((d) => d.toISOString());
  assert.ok(offAt.includes('2026-12-09T11:00:00.000Z'));
  assert.ok(!onAt.includes('2026-12-09T11:00:00.000Z') && !onAt.includes('2026-12-09T11:30:00.000Z') && onAt.includes('2026-12-09T12:00:00.000Z'));
});

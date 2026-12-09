// Cycle 6, h3 (NEXT.md 8 Dec 08:35 answers 2, 3 and 6; 04:25 answer 10; C5-6): moving sessions on the coach Calendar as
// Google Calendar does. The dragged (or arrow-keyed) tile stands at its new time in its own colours with a dashed
// outline while "Move … to …?" asks, never coral and never snapped back; an arrow key on a told call asks exactly as a
// drag does; the session's time opens the time picker straight away; Book a call's six kinds are answer boxes; × on
// Cancel the session returns to the session's panel; the coach's own country's holidays start on; "Second time zone";
// a tile too narrow for whole words shows the start of its title on one line.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as cal from '../../src/lib/coach/calendar.js';
import { busyOnce, calendarRowsFrom, holidayCalendarCountry } from '../../src/lib/coach/googleBusy.js';
import { instantAt } from '../../src/lib/time/index.js';

const LON = 'Europe/London';
const NY = 'America/New_York';
const NOW = new Date('2026-12-07T12:00:00Z');
const at = (day, time, zone = LON) => instantAt(day, time, zone).toISOString();
const src = (f) => readFileSync(new URL(`../../${f}`, import.meta.url), 'utf8');

// Invented: Ines Okoro, a client in New York, with a session on Tuesday at 10:00 UK time.
const ITEM = {
  id: '41111111-1111-4111-8111-111111111111', coach_id: 'c1', kind: 'client_call', title: 'Ines Okoro', starts_at: at('2026-12-08', '10:00'), ends_at: at('2026-12-08', '11:00'),
  time_zone: NY, all_day: false, repeat_rule: null, series_id: null, travel_for: null, place_kind: 'zoom', profile_id: 'p1', session_id: '42222222-2222-4222-8222-222222222222',
};
const SESSION = { id: ITEM.session_id, starts_at: ITEM.starts_at, minutes: 60, outcome: null, recap_sent_at: null };
const entries = () => cal.calendarEntries({ items: [ITEM], sessions: [SESSION] }, { fromDay: '2026-12-07', toDay: '2026-12-13', coachZone: LON });
const entryOf = () => entries().find((e) => e.type === 'item');

// ---------------------------------------------------------------- 1. the tile while the ask is open

test('withPending: the tile stands at its new time (another day too) while the ask is open, marked pending', () => {
  const e = entryOf();
  const startsAt = new Date(at('2026-12-09', '11:30'));
  const endsAt = new Date(at('2026-12-09', '12:30'));
  const shown = cal.withPending(entries(), { key: e.key, startsAt, endsAt }, LON).find((x) => x.key === e.key);
  assert.equal(shown.pending, true);
  assert.equal(shown.fromDay, '2026-12-09');
  assert.equal(shown.toDay, '2026-12-09');
  assert.equal(shown.minutes, 60);
  assert.equal(shown.startsAt.getTime(), startsAt.getTime());
  assert.equal(shown.colourClass, e.colourClass, 'its own colours, never a ghost colour');
  const lay = cal.layoutDay([shown], '2026-12-09', LON).tiles[0];
  assert.equal(lay.startMin, 11 * 60 + 30, 'drawn at 11:30 on Wednesday');
  assert.equal(cal.layoutDay([shown], '2026-12-08', LON).tiles.length, 0, 'not left where it was (no snapping back)');
  // A resize: the start kept, a shorter end, one line under 45 minutes.
  const short = cal.withPending(entries(), { key: e.key, startsAt: e.startsAt, endsAt: new Date(e.startsAt.getTime() + 30 * 60000) }, LON).find((x) => x.key === e.key);
  assert.equal(short.minutes, 30);
  assert.equal(short.oneLine, true);
  // Nothing pending: the same list back.
  const list = entries();
  assert.equal(cal.withPending(list, null, LON), list);
});

test('the dragged, made, held and pending tiles are never coral: a dashed outline in the text colour', () => {
  const css = src('src/pages/coach/calendar.css');
  for (const cls of ['cc-cal-tile--new', 'cc-cal-tile--pending', 'cc-cal-tile--held', 'cc-cal-tile--lifted']) {
    const rule = css.split('\n').find((l) => l.startsWith(`.ui-root .${cls} {`));
    assert.ok(rule, `${cls} has its rule`);
    assert.doesNotMatch(rule, /coral/, `${cls} has no coral`);
  }
  assert.match(css, /\.cc-cal-tile--pending \{[^}]*dashed var\(--text\)/);
  assert.match(css, /\.cc-cal-tile--new \{[^}]*dashed var\(--text\)/);
  const parts = src('src/pages/coach/calendarParts.jsx');
  assert.match(parts, /withPending\(given, pending \|\| keyPending, coachZone\)/, 'CalGrid draws the pending move (a drag\'s ask, or a run of arrow presses)');
  assert.match(parts, /e\.pending \? ' cc-cal-tile--pending'/);
  const panels = src('src/pages/coach/calendarPanels.jsx');
  assert.match(panels, /pending=\{panels\.pending\}/, 'the Calendar hands the open ask to the grid');
});

// ---------------------------------------------------------------- 2. arrow keys ask as drag does

test('an arrow key takes a call 15 minutes or a day on, and a told call goes through the same ask as a drag', () => {
  const e = entryOf();
  assert.deepEqual(cal.nudgeTo(e, { minutes: 15 }, LON), { day: '2026-12-08', startMin: 10 * 60 + 15 });
  assert.deepEqual(cal.nudgeTo(e, { minutes: -15 }, LON), { day: '2026-12-08', startMin: 9 * 60 + 45 });
  assert.deepEqual(cal.nudgeTo(e, { days: 1 }, LON), { day: '2026-12-09', startMin: 10 * 60 });
  // nudgeEntry is still the same move (for anything that moves at once).
  const ctx = { data: { items: [ITEM], sessions: [SESSION], guests: [] }, coachZone: LON, notices: true, now: NOW, newId: () => 'n1' };
  const moved = cal.nudgeEntry(e, { days: 1 }, ctx).save.find(([t, r]) => t === 'coach_cal_items' && r.id === ITEM.id)[1];
  assert.equal(moved.starts_at, at('2026-12-09', '10:00'));
  assert.equal(cal.moveAsks(e, ctx), true, 'a told call asks');
  // The page: the arrow keys call `move` (the drag's own path, which asks), never a straight save.
  const panels = src('src/pages/coach/calendarPanels.jsx');
  assert.match(panels, /const nudge = \(e, step\) => \(fixedHere\(e\) \? false : move\(e, nudgeTo\(e, step, cal\.coachZone\)\)\);/);
  assert.doesNotMatch(panels, /cal\.run\(nudgeEntry/);
});

test('arrow presses add up and are asked once: after a second\'s rest or Enter (NEXT.md 8 Dec 14:22 §2)', () => {
  const e = entryOf();
  assert.equal(cal.KEY_SETTLE_MS, 1000);
  let run = { entry: e, minutes: 0, days: 0 };
  for (const step of [{ minutes: 15 }, { minutes: 15 }, { minutes: 15 }, { days: 1 }]) run = cal.addKeyStep(run, step);
  assert.deepEqual({ minutes: run.minutes, days: run.days }, { minutes: 45, days: 1 });
  assert.equal(run.entry, e, 'the run keeps the entry as it was before the first press');
  const shown = cal.keyRunPending(run, LON);
  assert.equal(shown.key, e.key);
  assert.equal(shown.startsAt.toISOString(), at('2026-12-09', '10:45'), 'shown 45 minutes later on Wednesday meanwhile');
  assert.equal(shown.endsAt - shown.startsAt, 60 * 60000, 'the same length');
  assert.equal(cal.keyRunPending(cal.addKeyStep(cal.addKeyStep({ entry: e }, { minutes: 15 }), { minutes: -15 }), LON), null, 'back where it was: nothing pending, nothing asked');
  // Over the clocks going back (London, Sun 25 Oct 2026): a day on keeps the wall-clock time.
  const oct = { ...e, startsAt: new Date(at('2026-10-24', '10:00')), endsAt: new Date(at('2026-10-24', '11:00')) };
  assert.equal(cal.keyRunPending({ entry: oct, minutes: 0, days: 1 }, LON).startsAt.toISOString(), at('2026-10-25', '10:00'));
  const parts = src('src/pages/coach/calendarParts.jsx');
  assert.match(parts, /keyTimer\.current = setTimeout\(settleKeys, KEY_SETTLE_MS\)/, 'one ask after the keys rest');
  assert.match(parts, /e\.key === 'Enter' \|\| e\.key === ' '\)\) \{ e\.preventDefault\(\); settleKeys\(\); return; \}/, 'Enter asks at once');
  assert.match(parts, /onNudge\?\.\(run\.entry, \{ minutes: run\.minutes, days: run\.days \}\)/, 'one move for the whole run');
});

// ---------------------------------------------------------------- 3. the time line opens the picker

test('the session panel\'s time is a tap that opens the call with its Starts picker open', () => {
  const brief = src('src/pages/coach/Brief.jsx');
  assert.match(brief, /className="cc-brief-time" aria-label=\{`\$\{when\}\. Edit the time`\} onClick=\{onTime\}/);
  const panels = src('src/pages/coach/calendarPanels.jsx');
  assert.match(panels, /onTime=\{briefItem \? \(\) => \{ setBriefId\(null\); setItem\(\{ \.\.\.briefItem, focus: 'time' \}\); \} : null\}/);
  assert.match(panels, /initialFocusRef=\{focusTime && !confirming \? startsRef : undefined\}/);
  assert.match(panels, /<TimePick label="Starts" inputRef=\{startsRef\}/);
  const pick = src('src/components/design/TimePick.jsx');
  assert.match(pick, /onFocus=\{\(e\) => \{ taken\.current = false; if \(!open\) openList\(\);/, 'focusing the box opens its list');
});

// ---------------------------------------------------------------- 4. Book a call's kinds

test('Book a call\'s six kinds are answer boxes, never a drop-down', () => {
  assert.equal(cal.BOOK_KINDS.length, 6);
  assert.ok(cal.BOOK_KINDS.every((k) => k.label.length <= 18), 'each short enough for an answer box');
  const book = src('src/pages/coach/BookCall.jsx');
  assert.match(book, /<InlineChoice label="What kind of session\?" form="boxes" className="cc-book-kinds" options=\{BOOK_KINDS\}/);
  assert.doesNotMatch(book, /<Dropdown label="What kind of session\?"/);
});

// ---------------------------------------------------------------- 5. × on Cancel the session

test('× on Cancel the session closes only that step, on the calendar\'s panel and the session brief', () => {
  assert.match(src('src/pages/coach/calendarPanels.jsx'), /onClose=\{confirming \? step\.stop : onClose\}/);
  assert.match(src('src/pages/coach/Brief.jsx'), /onClose=\{confirming \? step\.stop : onClose\}/);
});

// ---------------------------------------------------------------- 6. holiday calendars

const listed = [
  { id: 'alex@example.com', summary: 'Alex Morgan', primary: true },
  { id: 'family@group.calendar.google.com', summary: 'Family' },
  { id: 'en.uk#holiday@group.v.calendar.google.com', summary: 'Holidays in United Kingdom' },
  { id: 'en.usa#holiday@group.v.calendar.google.com', summary: 'Holidays in United States' },
  { id: 'en-gb.xx#holiday@group.v.calendar.google.com', summary: 'Holidays in Ireland' },
];

test('holidayCalendarCountry reads the country from Google\'s id, else from its name', () => {
  assert.equal(holidayCalendarCountry('en.uk#holiday@group.v.calendar.google.com'), 'GB');
  assert.equal(holidayCalendarCountry('en.usa#holiday@group.v.calendar.google.com'), 'US');
  assert.equal(holidayCalendarCountry('en.australian#holiday@group.v.calendar.google.com'), 'AU');
  assert.equal(holidayCalendarCountry('en-gb.xx#holiday@group.v.calendar.google.com', 'Holidays in Ireland'), 'IE');
  assert.equal(holidayCalendarCountry('family@group.calendar.google.com', 'Holidays in United Kingdom'), null, 'only a holiday calendar');
});

test('the coach\'s own country\'s holidays start on, every other country and calendar off, a choice kept', () => {
  const uk = calendarRowsFrom(listed, [], 'c1', { homeCountry: 'GB' }).rows;
  const on = (rows) => rows.filter((r) => r.busy_on).map((r) => r.name);
  assert.deepEqual(on(uk), ['Holidays in United Kingdom']);
  assert.deepEqual(on(calendarRowsFrom(listed, [], 'c1', { homeCountry: 'US' }).rows), ['Holidays in United States']);
  assert.deepEqual(on(calendarRowsFrom(listed, [], 'c1', { homeCountry: 'IE' }).rows), ['Holidays in Ireland']);
  assert.deepEqual(on(calendarRowsFrom(listed, [], 'c1', { homeCountry: 'DE' }).rows), [], 'no German calendar listed: nothing on');
  assert.deepEqual(on(calendarRowsFrom(listed, [], 'c1').rows), [], 'no country known: all off, as before');
  // Switched off by the coach: it stays off on the next read.
  const off = uk.map((r) => (r.name === 'Holidays in United Kingdom' ? { ...r, busy_on: false } : r));
  assert.deepEqual(on(calendarRowsFrom(listed, off, 'c1', { homeCountry: 'GB' }).rows), []);
  // The main calendar is never switched.
  assert.equal(uk.find((r) => r.is_main).busy_on, false);
});

test('busyOnce: a UK coach\'s first read switches the UK holidays on and reads their days in the same round', async () => {
  const google = {
    listCalendars: async () => listed,
    listBusy: async ({ calendarId }) => (calendarId.startsWith('en.uk') ? [{ id: 'xmas', summary: 'Christmas Day', start: { date: '2026-12-25' }, end: { date: '2026-12-26' }, transparency: 'transparent' }] : []),
  };
  const out = await busyOnce({ google, calendars: [], busyTimes: [], coachId: 'c1', coachZone: LON, now: NOW });
  assert.deepEqual(out.calendars.filter((c) => c.busy_on).map((c) => c.name), ['Holidays in United Kingdom']);
  assert.deepEqual(out.holidays.map((h) => h.title), ['Christmas Day']);
  const ny = await busyOnce({ google, calendars: [], busyTimes: [], coachId: 'c1', coachZone: NY, now: NOW });
  assert.deepEqual(ny.calendars.filter((c) => c.busy_on).map((c) => c.name), ['Holidays in United States']);
});

// ---------------------------------------------------------------- 7. wording

test('"Second time zone", never "Second time column", where a coach reads or hears it', () => {
  const parts = src('src/pages/coach/calendarParts.jsx');
  assert.doesNotMatch(parts, /title="Second time column"|`Second time column,/);
  assert.match(parts, /aria-label=\{`Second time zone, /);
  assert.equal((parts.match(/title="Second time zone"/g) || []).length, 2, 'the menu and the search panel');
});

// ---------------------------------------------------------------- 8. narrow tiles

test('C5-6: a tile too narrow for whole words shows the start of its title on one line, cut with no "…"', () => {
  const css = src('src/pages/coach/calendar.css');
  const block = css.slice(css.indexOf('@container (max-width: 96px)'));
  assert.ok(block.length > 30, 'the narrow tile rule');
  assert.match(block, /\.cc-cal-title \{ white-space: nowrap; text-overflow: clip; max-height: 1lh; \}/);
  assert.match(block, /\.cc-cal-sub \{ text-overflow: clip; \}/);
});

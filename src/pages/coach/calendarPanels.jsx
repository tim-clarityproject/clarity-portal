import { bookPausedLine, clientPauseOf } from '../../lib/coach/clientPause';
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Button, Chip, ChipRow, DatePicker, Dropdown, FieldLabel, IconButton, InlineChoice, SearchField, SegmentedControl, SlidePanel, Stepper, SwitchRow, TextBox, TextField, TimePick, useIsPhone, useToast, WhereBox,
} from '../../components/design';
import { addDays, dayKeyWords, wallClock, weekdayOf } from '../../lib/time/index.js';
import { loadCoach, newId, rowsOf } from '../../lib/coach/store';
import { leadBackOf, withLeadBack } from '../../lib/coach/leadUndo';
import { movedElsewhereWords, RELOAD } from '../../lib/coach/movedElsewhere.js';
import { blankTodo, lastPosition } from '../../lib/coach/todoActions';
import { clean, cut, firstName } from '../../lib/coach/model';
import {
  allDayItem, entryPerson, ownTimeWords, panelTitle, ASSOCIATES_CALENDAR, holidayLines, associateLines, endFollowsStart, busyLines, CAL_REPEATS, CALENDARS, calendarShown, calQuickAddChips, calRepeatValue, calRepeatWords, deleteEntry, duplicateEntry, editRepeat, guestRows, invited, INVITED_EXAMPLE,
  gridColumnsMax, hoursWindow, INVITED_LABEL, ITEM_KINDS, joinLink, lengthLine, basedOf, moveAsks, moveEntry, moveQuestion, UNCHANGED, NEEDS_TITLE, newItem, nudgeTo, parseCalQuickAdd, pickPeople, placeTodo, QUICK_KINDS, QUICK_SIDES, QUICK_TITLE, EVENT_KINDS,
  quickAddPlan, quickSaveLabel, removeLabel, REPEAT_SCOPES, secondZonePatch, startingSecondZone, viewRange, repeatOk, REPLIES, replyWords, resizeEntry, spanWords, T, timesAt, typedTimes, undoOf,
} from '../../lib/coach/calendar';
import { TextLink, useCoachPortal } from './parts';
import { placesUsedBefore } from '../../lib/coach/whereBox';
import { MovedInGoogle, useCalSync, useConflictLine } from './calSync';
import { GoogleCalendarSwitches } from './googleCalendars';
import { CALENDAR_GROUPS } from '../../lib/coach/googleBusy';
import { CAL_HOOKS, CalGrid, gridPoint, TodosToPlace, useBeside, useCalendar } from './calendarParts';
import { CalendarTodoAdd, TodoPanel, useTodoActions } from './todoParts';
import { CalendarDeepLink, opensWhatHappened, WhatHappened, WhatHappenedPanel } from './calendarWhatHappened';
import { CANCEL_SESSION, CancelSessionFoot, CancelSessionStep, TellChoiceFoot, useCancelStep } from './cancelSession';
import { possessive } from '../../lib/possessive';
import { CANCEL_CALL, MOVE_QUIET, moveTellWords, noticeOwned } from '../../lib/coach/sessionNotice';

// The calendar's panels (Phase 6a run 3; M11): the quick add beside a new
// item, one item in its side panel with More options, My calendars, the
// drafted note for a client whose call moved, and the one place that says
// what a tile opens. Every rule and word is calendar.js's.
//
//   const panels = useCalPanels(cal, { days });
//   <CalGrid … slot={panels.slot} onCreate={panels.create} onOpen={panels.open} onMove={panels.move} onResize={panels.resize} onNudge={panels.nudge} onTick={panels.tick} onUnplace={panels.unplace} />
//   {panels.node}

const BriefPanel = lazy(() => import('./Brief').then((m) => ({ default: m.BriefPanel || m.default })));
const NONE = '__none__';
const FAR_BACK = '2000-01-01';
const REMINDERS = [{ value: NONE, label: 'No reminder' }, { value: '10', label: '10 minutes before' }, { value: '30', label: '30 minutes before' }, { value: '60', label: '1 hour before' }, { value: '1440', label: '1 day before' }];
const ENDS = [{ value: 'never', label: 'It carries on' }, { value: 'until', label: 'On a day' }, { value: 'count', label: 'After a number of times' }];
const EVERY = [{ value: 'day', label: 'Days' }, { value: 'week', label: 'Weeks' }, { value: 'month', label: 'Months' }, { value: 'year', label: 'Years' }];
const WEEKDAYS = [[1, 'Mon'], [2, 'Tue'], [3, 'Wed'], [4, 'Thu'], [5, 'Fri'], [6, 'Sat'], [0, 'Sun']];
const CALL_LABEL = { client_call: ITEM_KINDS.client_call.label, chemistry: ITEM_KINDS.chemistry.label, connection: ITEM_KINDS.connection.label };
const asPlan = (data, { save = [], remove = [], words = 'Saved', tell = null }) => ({ save, remove, undo: undoOf({ save, remove }, data), problem: null, words, tell });

// ---------------------------------------------------------------- the quick add

/**
 * The quick add: a title (read in plain words: "Coffee with Dan Thu
 * 10:00"), what it is, More options and Save. Beside the new item on a
 * laptop; in the side panel from "Add to calendar" and on a phone.
 */
function QuickAddBody({ cal, slot, onDone, onMore, boxRef }) {
  // Event or To-do first, as Google Calendar's quick create (cycle 6, h6): one tap makes it a to-do, with To-dos' own
  // quick add under it (the words read as Todoist reads them, the chips, the slot's day and time standing).
  const [side, setSide] = useState('event');
  const choose = (v) => { setSide(v); setTimeout(() => boxRef.current?.focus({ preventScroll: true }), 0); };
  const sides = <SegmentedControl label="Event or to-do" className="cc-cal-quick-side" options={QUICK_SIDES} value={side} onChange={choose} />;
  if (side === 'todo') return <>{sides}<CalendarTodoAdd slot={slot} onDone={onDone} boxRef={boxRef} /></>;
  return <>{sides}<QuickEventBody cal={cal} slot={slot} onDone={onDone} onMore={onMore} boxRef={boxRef} /></>;
}

function QuickEventBody({ cal, slot, onDone, onMore, boxRef }) {
  const navigate = useNavigate();
  const [title, setTitle] = useState('');
  const [kind, setKind] = useState(null);
  const [problem, setProblem] = useState(null);
  const busy = useRef(false);
  const parsed = useMemo(() => parseCalQuickAdd(title, { todayKey: cal.todayKey, defaultDay: slot.day }), [title, cal.todayKey, slot.day]);
  // Typed times win; otherwise the slot that was dragged or clicked.
  const fromSlot = () => timesAt({ day: parsed.title ? parsed.day : slot.day, startMin: slot.fromMin, minutes: slot.toMin - slot.fromMin, coachZone: cal.coachZone });
  const typed = parsed.title && !parsed.allDay ? typedTimes({ day: parsed.day, from: parsed.from, to: parsed.to, coachZone: cal.coachZone }) : null;
  const times = typed && !typed.problem ? typed : fromSlot(); // a typed time that can't be kept never stops the page: the slot stands
  const guess = parsed.kind === 'connection' ? 'net' : 'own';
  const chosen = kind || guess;
  const when = `${dayKeyWords(wallClock(times.starts_at, cal.coachZone).date)}, ${spanWords(new Date(times.starts_at), new Date(times.ends_at), cal.coachZone)}`;
  const draft = () => ({ title: parsed.title, kind: chosen, itemKind: chosen === 'own' && ['writing', 'admin'].includes(parsed.kind) ? parsed.kind : null, starts_at: times.starts_at, ends_at: times.ends_at, repeat_rule: parsed.repeat_rule });
  const save = async () => {
    if (busy.current) return;
    const d = draft();
    if (!d.title) { setProblem(NEEDS_TITLE); boxRef.current?.focus(); return; }
    // A client call goes on to Book a call, with what was typed.
    if (chosen === 'call') { onDone(); navigate(CAL_HOOKS.book, { state: { title: d.title, starts_at: d.starts_at, ends_at: d.ends_at } }); return; }
    busy.current = true;
    const plan = quickAddPlan(d, { ...cal.ctx, itemKind: d.itemKind, todo: chosen === 'todo' ? { ...blankTodo(cal.coach.id), position: lastPosition(cal.todos) } : null });
    const ok = await cal.run(plan);
    busy.current = false;
    if (ok) onDone();
  };
  return (
    <form className="cc-cal-quick-form" noValidate onSubmit={(e) => { e.preventDefault(); save(); }}>
      <TextBox ref={boxRef} lines="one" ariaLabel="Title" placeholder={QUICK_TITLE} value={title} maxLength={200} onChange={(v) => { setTitle(v); setProblem(null); }} onKeyDown={(e) => { if (e.key === 'Enter') save(); }} autoComplete="off" />
      {problem && <p className="cc-problem" role="alert">{problem}</p>}
      <p className="cc-cal-quick-when" aria-live="polite">{when}{parsed.repeat_rule ? `, ${calQuickAddChips(parsed).slice(-1)[0].toLowerCase()}` : ''}</p>
      <div className="cc-field"><Dropdown label="What is it?" options={EVENT_KINDS.map((k) => ({ value: k.value, label: k.label }))} value={chosen} onChange={setKind} /></div>
      <div className="cc-cal-quick-go">
        <TextLink onClick={() => onMore(draft())}>More options</TextLink>
        <Button variant="primary" type="submit">{quickSaveLabel(chosen)}</Button>
      </div>
    </form>
  );
}

function QuickAdd({ cal, slot, floating, onClose, onMore }) {
  const boxRef = useRef(null);
  const open = Boolean(slot);
  const ref = useBeside('[data-cal-new]', open && floating, [slot?.day, slot?.fromMin, slot?.toMin]);
  useEffect(() => {
    if (!open || !floating) return undefined;
    boxRef.current?.focus({ preventScroll: true });
    const onKey = (e) => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } };
    const onDown = (e) => { if (ref.current && !ref.current.contains(e.target) && !e.target.closest('.ds-portal, .ds-pop, [role=listbox]')) onClose(); };
    document.addEventListener('keydown', onKey);
    const timer = setTimeout(() => document.addEventListener('pointerdown', onDown), 0);
    return () => { clearTimeout(timer); document.removeEventListener('keydown', onKey); document.removeEventListener('pointerdown', onDown); };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, floating, slot?.day, slot?.fromMin]);
  if (floating) {
    if (!open) return null;
    return (
      <div ref={ref} className="cc-cal-quick" role="dialog" aria-label="Add to calendar">
        <QuickAddBody key={`${slot.day}:${slot.fromMin}:${slot.toMin}`} cal={cal} slot={slot} onDone={onClose} onMore={onMore} boxRef={boxRef} />
      </div>
    );
  }
  return (
    <SlidePanel draftKey="cal-add:new" open={open} onClose={onClose} title="Add to calendar" initialFocusRef={boxRef}>
      {open && <QuickAddBody cal={cal} slot={slot} onDone={onClose} onMore={onMore} boxRef={boxRef} />}
    </SlidePanel>
  );
}

// ---------------------------------------------------------------- one item, with More options

const ruleToDraft = (rule) => ({
  repeat: calRepeatValue(rule), every: rule?.every === 'weekday' ? 'day' : rule?.every || 'week', interval: String(rule?.interval || 1), weekdays: rule?.weekdays || [],
  ends: rule?.until ? 'until' : rule?.count ? 'count' : 'never', until: rule?.until || '', count: String(rule?.count || 10),
});
/** The draft's repeat as a rule, or a calm line. */
function draftRule(d) {
  if (d.repeat === 'never') return { rule: null };
  const base = d.repeat === 'custom'
    ? { every: d.every, interval: Number(d.interval), ...(d.every === 'week' && d.weekdays.length ? { weekdays: [...d.weekdays].sort((a, b) => a - b) } : {}), ...(d.every === 'month' ? { by: 'date' } : {}) }
    : { ...CAL_REPEATS.find((r) => r.value === d.repeat).rule };
  if (d.ends === 'until') { if (!d.until) return { problem: 'Choose the last day to carry on.' }; base.until = d.until; }
  if (d.ends === 'count') base.count = Number(d.count);
  if (!repeatOk(base)) return { problem: d.ends === 'count' ? 'Type a number of times from 1 to 730.' : 'Choose a number from 1 to 52.' };
  return { rule: base };
}

function draftOf(entry, fresh, coachZone) {
  if (!entry) {
    const s = wallClock(fresh.starts_at, coachZone);
    const e = wallClock(fresh.ends_at, coachZone);
    const quick = QUICK_KINDS.find((k) => k.value === fresh.kind);
    return {
      title: fresh.title || '', allDay: false, day: s.date, lastDay: s.date, from: s.time, to: e.time, kind: fresh.itemKind || quick?.kind || 'own_time', calendar: 'work', ...ruleToDraft(fresh.repeat_rule || null),
      place: NONE, location: '', notes: '', remind: NONE, by: 'email', busy: 'busy', private: false, paste: '', picked: [], gone: [], scope: 'one',
    };
  }
  const i = entry.item;
  const s = wallClock(entry.startsAt, coachZone);
  const e = wallClock(entry.endsAt, coachZone);
  if (entry.type === 'todo') return { title: entry.title, allDay: false, day: s.date, lastDay: s.date, from: s.time, to: e.time };
  const reminder = Array.isArray(i.reminders) && i.reminders[0] ? i.reminders[0] : null;
  return {
    title: i.title || '', allDay: Boolean(entry.allDay), day: entry.allDay ? entry.fromDay : s.date, lastDay: entry.allDay ? entry.toDay : s.date, from: entry.allDay ? '09:00' : s.time, to: entry.allDay ? '10:00' : e.time,
    kind: i.kind, calendar: i.calendar || 'work', ...ruleToDraft(i.repeat_rule), place: i.place_kind || NONE, location: i.location || '', notes: i.notes || '',
    remind: reminder ? String(reminder.minutes) : NONE, by: reminder?.by || 'email', busy: i.busy === false ? 'free' : 'busy', private: Boolean(i.private), paste: '', picked: [], gone: [], scope: 'one',
    // FM18: the call's times as this panel opened it, whatever the page learns while it stays open.
    based: basedOf(entry),
  };
}

/** What the panel saves: the plan, or a calm line. */
/** B544: whether the call's row would be saved exactly as it is (null and missing alike; lists and rules by value). */
// The times are left to timesChanged, which reads them as instants.
const TIMES_KEYS = new Set(['starts_at', 'ends_at', 'starts_on', 'ends_on']);
const valueOf = (v) => JSON.stringify(Array.isArray(v) && !v.length ? null : v ?? null);
const sameRow = (was, next) => Object.keys(next).every((k) => TIMES_KEYS.has(k) || valueOf(was[k]) === valueOf(next[k]));

function planFromDraft(d, { entry, cal }) {
  const { ctx, coachZone, data, coach } = cal;
  const title = cut(clean(d.title), 200); // as the quick add: unseen characters are no title, and 200 is what the database keeps
  if (!title) return { problem: NEEDS_TITLE };
  let times = null;
  if (!d.allDay) {
    times = typedTimes({ day: d.day, from: d.from, to: d.to, coachZone });
    if (times.problem) return { problem: times.problem };
  } else if (d.lastDay < d.day) return { problem: 'Choose a last day on or after the first to carry on.' };
  if (entry?.type === 'todo') {
    const w = wallClock(times.starts_at, coachZone);
    return { plan: moveEntry(entry, { day: w.date, startMin: w.hour * 60 + w.minute, minutes: times.minutes }, ctx) };
  }
  const repeat = draftRule(d);
  if (repeat.problem) return { problem: repeat.problem };
  // A repeat that stops before it starts would be saved and show nowhere.
  if (repeat.rule?.until && repeat.rule.until < d.day && !(entry?.item?.repeat_rule && d.scope === 'one')) return { problem: 'Choose a last day on or after the first to carry on.' };
  const patch = {
    title, kind: d.kind, calendar: d.calendar, place_kind: d.place === NONE ? null : d.place, location: d.location.trim() || null, notes: d.notes.trim() ? d.notes : null,
    reminders: d.remind === NONE ? [] : [{ minutes: Number(d.remind), by: d.by }], busy: d.busy !== 'free', private: d.private,
  };
  // Nobody is invited twice: someone already on the item, or pasted and picked as well, is left out (the database keeps one
  // row an email on an item, and refusing the second stopped the whole save: the break-it tester, 20 Nov).
  const mail = (p) => String(p.email || '').toLowerCase();
  const have = new Set((entry?.item ? data.guests.filter((g) => g.item_id === entry.item.id && !d.gone.includes(g.id)) : []).map(mail).filter(Boolean));
  const people = [...invited(d.paste).people, ...d.picked].filter((p, n, all) => !mail(p) || (!have.has(mail(p)) && all.findIndex((x) => mail(x) === mail(p)) === n));
  const guestsFor = (itemId) => guestRows(people, { itemId, coachId: coach.id, newId, clients: data.clients }).map((g) => [T.guests, g]);
  const allDay = d.allDay ? allDayItem({ id: 'x', coachId: coach.id, title, firstDay: d.day, lastDay: d.lastDay, zone: coachZone }) : null;
  const when = allDay ? { all_day: true, starts_on: allDay.starts_on, ends_on: allDay.ends_on, starts_at: allDay.starts_at, ends_at: allDay.ends_at } : { all_day: false, starts_on: null, ends_on: null, starts_at: times.starts_at, ends_at: times.ends_at };
  if (!entry) {
    const item = { ...newItem({ id: newId(), coachId: coach.id, title, time_zone: coachZone, ...when }), ...patch, ...when, repeat_rule: repeat.rule };
    return { plan: asPlan(data, { save: [[T.items, item], ...guestsFor(item.id)], words: 'Added' }) };
  }
  const i = entry.item;
  const gone = d.gone.map((id) => [T.guests, id]);
  const timesChanged = d.allDay !== Boolean(entry.allDay) || (d.allDay ? d.day !== entry.fromDay || d.lastDay !== entry.toDay : times.starts_at !== entry.startsAt.toISOString() || times.ends_at !== entry.endsAt.toISOString());
  if (i.repeat_rule) {
    // A repeat: this one, this and following, or all of them. The rule itself only changes for the ones it still covers.
    const part = editRepeat({ series: i, on: entry.on, scope: d.scope, patch: d.scope === 'one' ? patch : { ...patch, repeat_rule: repeat.rule }, times: timesChanged && !d.allDay ? when : null, items: data.items, newId });
    const row = part.save[part.save.length - 1][1];
    return { plan: asPlan(data, { save: [...part.save, ...guestsFor(row.id)], remove: [...part.remove, ...gone] }) };
  }
  // Moving a call takes its session and its travel time with it, and drafts the note (calendar.js's moveEntry).
  const moved = timesChanged && !d.allDay && !entry.allDay ? moveEntry(entry, { times: when }, ctx) : null;
  if (moved?.problem) return { problem: moved.problem };
  const rest = moved ? moved.save.filter(([t, r]) => !(t === T.items && r.id === i.id)) : [];
  // Edit the call always tells (a quiet drag before it, T4, left tell_client false: this move is told again).
  const item = { ...i, ...patch, ...when, repeat_rule: i.series_id ? null : repeat.rule, ...(i.tell_client === false ? { tell_client: true } : {}) };
  // B544 (NEXT.md 11 Dec 01:22 answer 6): Edit the call saved at its own time with nothing else changed is no change, as
  // Google Calendar: the panel closes quietly, with nothing saved, no toast and nobody told.
  if (!timesChanged && !gone.length && !people.length && sameRow(i, item)) return { plan: UNCHANGED };
  // FM18 (cycle 31): every save from this panel carries the call's times as it opened, so a panel left open while another
  // tab moved the call is refused rather than putting the older time back (and telling the client twice).
  return { plan: { ...asPlan(data, { save: [[T.items, item], ...rest, ...guestsFor(i.id)], remove: gone, words: moved?.words || 'Saved', tell: moved?.tell || null }), based: d.based || basedOf(entry) } };
}

/**
 * T4, drag to move: the one step before a dragged call moves, as Cancel the session's (Google Calendar asks whether
 * to send guests the update): "Move Tuesday 8 December, 10:00 with Sam to 11:30?", then two buttons (B484, NEXT.md
 * 10 Dec 18:22 answer 1, Google's Send / Don't send): "Move and tell Sam" (main) and "Move without telling". The
 * panel's × keeps the call where it was.
 */
function MoveAskPanel({ cal, asking, onClose }) {
  const shown = useRef(asking);
  if (asking) shown.current = asking;
  const a = shown.current;
  const head = useRef(null);
  useEffect(() => { if (asking) setTimeout(() => head.current?.focus({ preventScroll: true }), 0); }, [asking]);
  const go = async (tell) => {
    if (!asking) return;
    if (await cal.run(asking.plan(tell))) onClose();
  };
  return (
    <SlidePanel open={Boolean(asking)} onClose={onClose} eyebrow={a?.e?.session || a?.e?.kind === 'client_call' ? 'Coaching session' : (a ? CALL_LABEL[a.e.kind] || null : null)} title={(a && panelTitle(a.e)) || 'Move the call'}
      footer={<TellChoiceFoot tellWords={moveTellWords(a?.e?.title)} quietWords={MOVE_QUIET} onChoose={go} />}>
      {a && (
        <div className="cc-cancel-step cc-move-step">
          <h3 ref={head} tabIndex={-1} className="ds-q cc-cancel-q">
            {moveQuestion({ from: a.e.startsAt, to: a.to, endsAt: a.ends || null, zone: cal.coachZone, name: a.e.title, now: cal.now })}
          </h3>
        </div>
      )}
    </SlidePanel>
  );
}

/**
 * Cancelling a session's call (follow-up 15, item 7): the calendar's own delete, told to the client by the server
 * when Tell is ticked (095), or quietly when it isn't; before 095 the older drafted note, only when Tell is ticked.
 */
function cancelPlan(cal, entry, tell) {
  const plan = deleteEntry(entry, { ...cal.ctx, scope: 'one', tellClient: tell });
  // B576: a lead's call put back by Undo puts the lead's stage and next step back too (leadUndo.js).
  const back = leadBackOf({ item: entry?.item || null, bookings: cal.data?.bookings, leads: rowsOf(cal.state, 'coach_leads') });
  const told = withLeadBack(plan, back);
  return tell ? told : { ...told, tell: null };
}

/**
 * One calendar item in the side panel: Title, Day, Starts and Ends (typed,
 * in 5-minute steps), then More options: repeats, the place, who's
 * invited, notes, a reminder, busy or free, private and what it is. A
 * placed to-do has its times and Remove from calendar. `fresh` is a new
 * item's start (from the quick add's More options).
 */
function ItemPanel({ cal, entry, fresh, days, onClose, focusTime = false }) {
  // Cycle 6 (08:35 answer 3): opened from the session's time line, the Starts picker is open straight away (Google
  // Calendar lets you click the time in the event), so the time is one tap from the session.
  const startsRef = useRef(null);
  const portal = useCoachPortal();
  const coachMobile = String(portal.coach?.mobile || '').trim();
  const open = Boolean(entry || fresh);
  const shown = useRef({ entry, fresh });
  if (open) shown.current = { entry, fresh };
  const e = shown.current.entry;
  const f = shown.current.fresh;
  const key = e ? e.key : f ? `new:${f.starts_at}` : 'none';
  const [d, setD] = useState(null);
  const [more, setMore] = useState(false);
  const [problem, setProblem] = useState(null);
  const [q, setQ] = useState('');
  const busy = useRef(false);
  // While an item is open here nothing changes under it: a change from Google Calendar waits, and says so (calSync.jsx).
  const sync = useCalSync();
  const editingId = open && e?.type === 'item' ? e.item.id : null;
  const setEditing = sync.setEditing;
  useEffect(() => { setEditing(editingId); return () => setEditing(null); }, [editingId, setEditing]);
  const conflict = useConflictLine(editingId);
  // B405 (NEXT.md 10 Dec 02:22, rule 9 point 4): a save refused because the call was changed somewhere else (another
  // tab or device) is said at the sheet's top with Reload, as Google Calendar does, never a success's tick; Save stays
  // off until Reload has put the call's times as they are now into the sheet, in place.
  const [stale, setStale] = useState(false);
  const [reseed, setReseed] = useState(0);
  const staleRef = useRef(null);
  // Follow-up 15, item 7: a call with its coaching session is cancelled with the session panel's own step and words.
  const step = useCancelStep(key);
  useEffect(() => { if (open) { setD(draftOf(e, f, cal.coachZone)); setMore(Boolean(f)); setProblem(null); setQ(''); } /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [key, open]);
  useEffect(() => { if (open) setStale(false); }, [key, open]);
  // Reload: the sheet takes the call as it is now (the entry the page has just read), in place, and Save comes back.
  useEffect(() => { if (reseed && open && e) { setD(draftOf(e, f, cal.coachZone)); setProblem(null); } /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [reseed]);
  useEffect(() => { if (stale) setTimeout(() => staleRef.current?.scrollIntoView?.({ block: 'nearest' }), 0); }, [stale]);
  if (!d || (!e && !f)) return <SlidePanel open={false} onClose={onClose} title="Calendar item" />;
  const set = (patch) => { setD((was) => ({ ...was, ...patch })); setProblem(null); };
  const todo = e?.type === 'todo';
  const i = e?.item || null;
  const own = e && !todo ? draftOf(e, null, cal.coachZone) : null;
  const repeats = Boolean(i?.repeat_rule);
  const guests = i ? cal.calGuests.filter((g) => g.item_id === i.id && !d.gone.includes(g.id)) : [];
  const read = invited(d.paste);
  const found = pickPeople(q, { clients: cal.pickClients || cal.clients, contacts: rowsOf(cal.state, 'organisation_contacts'), coaches: cal.coaches.filter((c) => c.id !== cal.coach.id) })
    .filter((p) => !d.picked.some((x) => x.name === p.name && x.email === p.email) && !guests.some((g) => g.name === p.name));
  const length = d.allDay ? null : typedTimes({ day: d.day, from: d.from, to: d.to, coachZone: cal.coachZone });
  const link = i ? joinLink(i, e.session) : null;
  const save = async () => {
    if (busy.current) return;
    const made = planFromDraft(d, { entry: e, cal });
    if (made.problem) { setProblem(made.problem); return; }
    if (stale) return; // Save is off until the sheet is reloaded (B405)
    busy.current = true;
    const ok = await cal.run(made.plan, { onMoved: () => setStale(true) });
    busy.current = false;
    if (ok) onClose();
  };
  const reload = async () => {
    if (busy.current) return;
    busy.current = true;
    try { await loadCoach(cal.userId, { again: true }); } catch { /* the device's copy, as it stands, is used */ }
    busy.current = false;
    setStale(false);
    setReseed((n) => n + 1);
  };
  const act = async (plan) => { if (busy.current) return; busy.current = true; const ok = await cal.run(plan); busy.current = false; if (ok) onClose(); };
  const isSession = Boolean(e?.session) && e?.type === 'item' && !repeats;
  // B513 (NEXT.md 10 Dec 22:22 answer 3): a Discovery call, a Connection call or a client call the server tells about
  // (noticeOwned) is cancelled with the session's step and B484's two buttons, as Google Calendar's event with guests.
  const isCall = !isSession && e?.type === 'item' && noticeOwned(i) && Boolean(entryPerson(e));
  const cancels = isSession || isCall;
  const pausedClient = (cal.clients || []).find((c) => c.id === (i?.profile_id || e?.session?.profile_id)) || null;
  const pausedLine = pausedClient ? bookPausedLine({ name: pausedClient.name, pause: clientPauseOf({ agreements: portal.agreements, clientId: pausedClient.id, today: cal.todayKey }), today: cal.todayKey }) : null;
  const confirming = cancels && step.open;
  const kinds = Object.entries(ITEM_KINDS).filter(([k]) => (k !== 'hold' && k !== 'client_call') || k === d.kind).map(([value, k]) => ({ value, label: k.label }));
  return (
    <SlidePanel draftKey={`cal-item:${e?.id || 'new'}`}
      open={open}
      // Cycle 6 (04:25 answer 10): while Cancel the session asks, × (and Escape, the scrim, the phone's Back) closes only
      // that step and returns to the call's panel, as Google Calendar's dialogs return to the event.
      onClose={confirming ? step.stop : onClose}
      initialFocusRef={focusTime && !confirming ? startsRef : undefined}
      // A call's panel is named by the person (follow-up 15, item 8): the label says what it is, the name is the title.
      eyebrow={e && CALL_LABEL[e.kind] ? (e.session ? 'Coaching session' : CALL_LABEL[e.kind]) : null}
      title={e ? panelTitle(e) : 'Add to calendar'} // B417: the label says Discovery call, the title the person
      footer={confirming ? <CancelSessionFoot name={entryPerson(e)} onCancel={(tell) => act(cancelPlan(cal, e, tell))} /> : (
        <div className="cc-panel-foot">
          {e ? <TextLink onClick={() => (cancels ? step.start() : act(deleteEntry(e, { ...cal.ctx, scope: d.scope || 'one' })))}>{isSession ? CANCEL_SESSION : isCall ? CANCEL_CALL : removeLabel(e)}</TextLink> : <span />}
          {e && !todo && <TextLink onClick={() => act(duplicateEntry(e, { ...cal.ctx, days }))}>Duplicate</TextLink>}
          <Button variant="primary" className="ds-panel-go" onClick={save} disabled={stale}>Save</Button>
        </div>
      )}
    >
      {confirming && <CancelSessionStep startsAt={e.startsAt} zone={cal.coachZone} name={entryPerson(e)} />}
      {!confirming && <>
      {stale && (
        <div ref={staleRef} className="cc-stale" role="alert">
          <p className="cc-stale-line">{movedElsewhereWords(e?.session ? [{ session: true }] : [])}</p>
          <Button variant="outline" className="cc-stale-reload" onClick={reload}>{RELOAD}</Button>
        </div>
      )}
      {conflict && <p className="cc-note" role="status">{conflict}</p>}
      {i && <MovedInGoogle item={cal.calItems.find((x) => x.id === i.id) || null} />}
      {/* B466: both times name their place ("Jordan’s time: 16:00 UK · your time: 10:00 Chicago."), never a bare 10:00. */}
      {e?.clientWords && <p className="cc-quiet" data-line="both-times">{possessive(firstName(entryPerson(e)))} time: {e.clientWords} · your time: {ownTimeWords(e.startsAt, cal.coachZone)}.</p>}
      {/* B503 (cycle 37; NEXT.md 10 Dec 19:22): a paused client's call says the pause, as Book a call does; nothing refused. */}
      {pausedLine && <p className="cc-quiet" role="status" data-line="client-paused">{pausedLine}</p>}
      {/* Phase 6b run 3: Group D's "What happened?" for an item with a coaching session (M28 s-cal-session). */}
      {e?.session && <WhatHappened cal={cal} entry={e} />}
      {link && <div className="cc-acts"><a className="ds-link" href={link} target="_blank" rel="noreferrer">Join on Zoom</a></div>}
      {!todo && <div className="cc-field"><TextBox lines="one" label="Title" value={d.title} maxLength={200} onChange={(v) => set({ title: v })} /></div>}
      {todo && <p className="cc-quiet">It’s one of your to-dos, so it shows on To-dos too.</p>}
      {more && !todo && <div className="cc-field cc-todo-switch"><SwitchRow label="All day" checked={d.allDay} onChange={(on) => set({ allDay: on })} /></div>}
      <div className="cc-field"><DatePicker label={d.allDay ? 'First day' : 'Day'} value={d.day} min={FAR_BACK} format={(k) => dayKeyWords(k)} onChange={(k) => set({ day: k, lastDay: d.lastDay < k || !d.allDay ? k : d.lastDay })} /></div>
      {d.allDay && <div className="cc-field"><DatePicker label="Last day" value={d.lastDay} min={d.day} format={(k) => dayKeyWords(k)} onChange={(k) => set({ lastDay: k })} /></div>}
      {!d.allDay && (
        <>
          <div className="cc-field cc-two">
            {/* T4, F1: the one time picker (Google Calendar's 15-minute list; a time typed between quarters, in 5-minute
                steps, is kept as typed), the end following the start so the item keeps its length. */}
            {/* B578: the call's own start marked "Current time" while its day is unchanged (Calendly's reschedule). */}
            <TimePick label="Starts" inputRef={startsRef} value={d.from} current={own && own.day === d.day ? own.from : null} onChange={(v) => set({ from: v, to: endFollowsStart(d.from, d.to, v) ?? d.to })} />
            <TimePick label="Ends" value={d.to} onChange={(v) => set({ to: v })} />
          </div>
          {length && !length.problem && <p className="cc-note">{lengthLine(length.minutes)}</p>}
        </>
      )}
      {repeats && (
        <div className="cc-field"><InlineChoice label="Which ones?" form="rows" options={REPEAT_SCOPES} value={d.scope} onChange={(v) => set({ scope: v })} /></div>
      )}
      {problem && <p className="cc-problem" role="alert">{problem}</p>}

      {!todo && !more && <div className="cc-acts"><TextLink aria-expanded="false" onClick={() => setMore(true)}>More options</TextLink></div>}
      {!todo && more && (
        <>
          {!i?.series_id && (
            <div className="cc-field"><Dropdown label="Repeats" options={CAL_REPEATS.map((r) => ({ value: r.value, label: r.label }))} value={d.repeat} onChange={(v) => set({ repeat: v })} /></div>
          )}
          {!i?.series_id && d.repeat === 'custom' && (
            <>
              {/* B477 (cycle 35; rule 2): Every is picked, never typed, as Google Calendar's custom recurrence counts it up and
                  down, on its own line above the unit (B415's side-by-side boxes needed a typed box to line up with). */}
              <div className="cc-field" data-field="every"><div aria-hidden="true"><FieldLabel label="Every" /></div><Stepper label="Every" value={Math.min(52, Math.max(1, Number(d.interval) || 1))} min={1} max={52} onChange={(n) => set({ interval: String(n) })} lessLabel="Repeat less often" moreLabel="Repeat more often" /></div>
              <div className="cc-field"><Dropdown label="Days, weeks, months or years" options={EVERY} value={d.every} onChange={(v) => set({ every: v })} /></div>
              {d.every === 'week' && (
                <div className="cc-field">
                  <span className="cc-field-label">On these days</span>
                  <ChipRow label="On these days" className="cc-chips">
                    {WEEKDAYS.map(([n, w]) => <Chip key={n} pressed={(d.weekdays.length ? d.weekdays : [weekdayOf(d.day) % 7]).includes(n)} onClick={() => { const now = d.weekdays.length ? d.weekdays : [weekdayOf(d.day) % 7]; set({ weekdays: now.includes(n) ? now.filter((x) => x !== n) : [...now, n] }); }}>{w}</Chip>)}
                  </ChipRow>
                </div>
              )}
            </>
          )}
          {!i?.series_id && d.repeat !== 'never' && (
            <>
              <div className="cc-field"><Dropdown label="When does it stop?" options={ENDS} value={d.ends} onChange={(v) => set({ ends: v })} /></div>
              {d.ends === 'until' && <div className="cc-field"><DatePicker label="Last day it repeats" value={d.until} min={d.day} format={(k) => dayKeyWords(k)} onChange={(k) => set({ until: k })} /></div>}
              {/* B477 (NEXT.md 10 Dec 18:22 4b): How many times is a stepper that also takes a typed number, as Google's custom
                  repeat ("Ends after 13 occurrences"): pressed for a few, typed for 52 or 100; never typed only. */}
              {d.ends === 'count' && <div className="cc-field" data-field="count"><div aria-hidden="true"><FieldLabel label="How many times" /></div><Stepper typed label="How many times" value={Math.min(730, Math.max(1, Number(d.count) || 1))} min={1} max={730} onChange={(n) => set({ count: String(n) })} lessLabel="Fewer times" moreLabel="More times" /></div>}
              {(() => { const r = draftRule(d); return r.rule ? <p className="cc-note">{calRepeatWords(r.rule, d.day)}.</p> : null; })()}
            </>
          )}

          {/* The one-box Where? (NEXT.md 9 Dec 18:22; Google Calendar's Location), as Book a call's. */}
          <div className="cc-field">
            <WhereBox label="Where is it?" allowNone value={{ where: d.place === NONE ? null : d.place, location: d.location, whoCalls: d.place === 'phone' && coachMobile && d.location === coachMobile ? 'client' : 'coach' }}
              places={placesUsedBefore({ sessions: cal.data?.sessions, engagements: rowsOf(cal.state, 'engagements'), items: cal.data?.items })} coachMobile={coachMobile}
              onChange={(c) => set({ place: c.where || NONE, location: c.where === 'zoom' ? (d.place === 'zoom' ? d.location : '') : c.location || '' })} />
          </div>

          <div className="cc-field">
            <TextBox label={INVITED_LABEL} placeholder={INVITED_EXAMPLE} value={d.paste} maxLength={4000} onChange={(v) => set({ paste: v })} />
            {d.paste.trim() && <p className="cc-note" aria-live="polite">{read.countWords} to invite.</p>}
            {read.lines.map((l) => <p key={l} className="cc-note">{l}</p>)}
          </div>
          <div className="cc-field">
            <span className="cc-field-label" aria-hidden="true">Add someone already in the portal</span>
            <SearchField label="Add someone already in the portal" placeholder="Type a name" value={q} onChange={setQ} />
            {found.length > 0 && (
              <div className="cc-cal-found" role="list">
                {found.map((p) => <button key={`${p.name}:${p.email}`} type="button" role="listitem" className="cc-cal-found-row" onClick={() => { set({ picked: [...d.picked, p] }); setQ(''); }}><b>{p.name}</b>{p.email && <small>{p.email}</small>}</button>)}
              </div>
            )}
            {q.trim() && found.length === 0 && <p className="cc-note">Nobody matches “{q.trim()}”.</p>}
          </div>
          {(guests.length > 0 || d.picked.length > 0) && (
            <div className="cc-field" role="list" aria-label="Invited">
              {guests.length > 0 && <p className="cc-note">{replyWords(guests)}</p>}
              {guests.map((g) => (
                <div key={g.id} className="cc-cal-guest" role="listitem">
                  <span><b>{g.name || g.email}</b><small>{REPLIES[g.reply] || REPLIES.none}</small></span>
                  <IconButton label={`Remove ${g.name || g.email}`} onClick={() => set({ gone: [...d.gone, g.id] })} />
                </div>
              ))}
              {d.picked.map((p) => (
                <div key={`${p.name}:${p.email}`} className="cc-cal-guest" role="listitem">
                  <span><b>{p.name}</b><small>{p.email || 'No email yet'}</small></span>
                  <IconButton label={`Remove ${p.name}`} onClick={() => set({ picked: d.picked.filter((x) => x !== p) })} />
                </div>
              ))}
            </div>
          )}

          <div className="cc-field"><TextBox label="Notes" value={d.notes} maxLength={4000} onChange={(v) => set({ notes: v })} /></div>
          <div className="cc-field"><Dropdown label="Remind me" options={REMINDERS} value={d.remind} onChange={(v) => set({ remind: v })} /></div>
          {d.remind !== NONE && <div className="cc-field"><InlineChoice label="How" form="pills" options={[{ value: 'email', label: 'By email' }, { value: 'phone', label: 'On my phone' }]} value={d.by} onChange={(v) => set({ by: v })} /></div>}
          <div className="cc-field"><InlineChoice label="Show me as" form="pills" options={[{ value: 'busy', label: 'Busy' }, { value: 'free', label: 'Free' }]} value={d.busy} onChange={(v) => set({ busy: v })} /></div>
          <div className="cc-field cc-todo-switch"><SwitchRow label="Private" note="Other people only ever see it as busy." checked={d.private} onChange={(on) => set({ private: on })} /></div>
          <div className="cc-field"><Dropdown label="What is it?" options={kinds} value={d.kind} onChange={(v) => set({ kind: v })} /></div>
          <div className="cc-field"><Dropdown label="Calendar" options={CALENDARS} value={d.calendar} onChange={(v) => set({ calendar: v })} /></div>
        </>
      )}
      </>}
    </SlidePanel>
  );
}

// ---------------------------------------------------------------- My calendars

/** My calendars: Work, Personal and Family, each with a show switch (kept in Settings' `calendars`). */
export function CalendarsPanel({ cal, open, onClose }) {
  const cals = cal.settings.calendars || {};
  const lines = { work: 'Your coaching and your own time', personal: 'Shown with titles to you', family: 'Shown with titles to you' };
  return (
    <SlidePanel open={open} onClose={onClose} title="My calendars">
      <p className="cc-small-label">{CALENDAR_GROUPS.portal}</p>
      {CALENDARS.map((c) => (
        <div key={c.value} className="cc-field cc-todo-switch">
          <SwitchRow label={c.label} note={lines[c.value]} checked={calendarShown(cal.settings, c.value)} onChange={(on) => cal.saveSettings({ calendars: { ...cals, [c.value]: on } })} />
        </div>
      ))}
      <p className="cc-note">Other people only ever see these as busy.</p>
      {/* Run 8: the account's other Google calendars, each with its switch (nothing here until Google Calendar is connected). */}
      <GoogleCalendarSwitches inPanel />
      {cal.isOwner && (
        <div className="cc-field cc-todo-switch">
          <SwitchRow label={ASSOCIATES_CALENDAR.label} note={ASSOCIATES_CALENDAR.note} checked={calendarShown(cal.settings, ASSOCIATES_CALENDAR.value)} onChange={(on) => cal.saveSettings({ calendars: { ...cals, [ASSOCIATES_CALENDAR.value]: on } })} />
        </div>
      )}
    </SlidePanel>
  );
}

// ---------------------------------------------------------------- the drafted note

/** The note for a client whose call moved or was cancelled: drafted, and sent only from the coach's own email. */
function TellPanel({ cal, open, onClose }) {
  const tell = cal.tell;
  const [body, setBody] = useState('');
  useEffect(() => { if (tell) setBody(tell.body); }, [tell]);
  if (!tell) return <SlidePanel open={false} onClose={onClose} title="A note" />;
  const client = cal.clients.find((c) => c.name === tell.name);
  const href = client?.email ? `mailto:${encodeURIComponent(client.email)}?subject=${encodeURIComponent(tell.subject)}&body=${encodeURIComponent(body)}` : null;
  return (
    <SlidePanel draftKey={`cal-tell:${tell.name}:${tell.subject || ''}`}
      open={open}
      onClose={onClose}
      eyebrow="A note to send"
      title={tell.name}
      footer={<div className="cc-panel-foot cc-panel-foot--end">{href && <a className="ds-btn ds-btn--primary" href={href} onClick={() => { onClose(); cal.clearTell(); }}>Open in my email</a>}</div>}
    >
      <p className="cc-quiet">{tell.subject}</p>
      <div className="cc-field"><TextBox label={`A note to ${firstName(tell.name)}`} value={body} onChange={setBody} /></div>
      <p className="cc-note">{href ? 'Nothing is sent until you send it from your own email.' : `Add an email to ${possessive(firstName(tell.name))} page to send this.`}</p>
    </SlidePanel>
  );
}

// ---------------------------------------------------------------- what everything opens

/**
 * The calendar's panels and what each gesture does, for any page that
 * shows the calendar's parts (the Calendar, To-dos as a calendar).
 * @param {object} cal useCalendar()
 * @param {{ days: string[] }} view the days showing (Duplicate copies onto the next one)
 */
export function useCalPanels(cal, { days }) {
  const navigate = useNavigate();
  const isPhone = useIsPhone();
  const toast = useToast();
  const todoActions = useTodoActions();
  const [slot, setSlot] = useState(null); // { day, fromMin, toMin, floating }
  const [item, setItem] = useState(null); // the entry's key, or a new item's start
  const [fresh, setFresh] = useState(null);
  const [todoId, setTodoId] = useState(null);
  const [briefId, setBriefId] = useState(null);
  const [briefAsked, setBriefAsked] = useState(false);
  const [briefJoin, setBriefJoin] = useState(null);
  const [briefItem, setBriefItem] = useState(null); // the call's own calendar item, for "Edit the call"
  const [telling, setTelling] = useState(false);
  const [theirs, setTheirs] = useState(null); // an associate's session, opened by the owner: what it is, never more
  const [happened, setHappened] = useState(null); // Phase 6b run 3: a coaching session's "What happened?" (Group D)

  const entry = useMemo(() => {
    if (!item) return null;
    const [from, to] = [addDays(item.day, -1), addDays(item.day, 1)];
    const near = cal.entriesFor(from, to).find((e) => e.key === item.key);
    if (near) return near;
    // B405: a call moved far away somewhere else (another tab or device) keeps its open sheet, so Reload works in place.
    return cal.entriesFor(addDays(item.day, -120), addDays(item.day, 120)).find((e) => e.key === item.key) || null;
  }, [item, cal]);
  /** An entry by its key and day, as it stands now. */
  const entryAt = (ref) => cal.entriesFor(addDays(ref.day, -1), addDays(ref.day, 1)).find((x) => x.key === ref.key) || null;
  // Gone while its panel is open (deleted, or moved off that day): the panel closes.
  useEffect(() => { if (item && !entry) setItem(null); }, [item, entry]);

  const create = (s) => {
    const fromMin = s.fromMin;
    const toMin = s.toMin == null ? fromMin + 60 : s.toMin;
    setSlot({ day: s.day, fromMin, toMin, floating: !isPhone && s.floating !== false });
  };
  /** "Add to calendar": the next whole hour today when today is showing, otherwise 09:00 on the first day showing. */
  const add = () => {
    const today = days.includes(cal.todayKey);
    const w = wallClock(cal.now, cal.coachZone);
    const fromMin = today ? Math.min(23, w.hour + 1) * 60 : 9 * 60;
    create({ day: today ? cal.todayKey : days[0], fromMin, toMin: null, floating: false });
  };
  const open = (e) => {
    if (e.type === 'assoc' || e.type === 'busy' || e.type === 'holiday') { setTheirs(e); return; }
    // B287: a workshop opens its own page, where its day and time are edited and everyone registered is told.
    if (e.type === 'workshop') { navigate(`/coach/workshops/${e.workshop.id}`); return; }
    if (e.kind === 'hold') {
      const option = cal.pollOptions.find((o) => o.id === e.item?.poll_option_id);
      if (option) { navigate(CAL_HOOKS.poll(option.poll_id)); return; }
    }
    // A client call opens as run 2's rows do: the brief before it, its own page once it has happened.
    const s = e.session;
    if (s && opensWhatHappened(e, cal.now)) { setHappened(e); return; }
    if (s) {
      const over = s.outcome || e.endsAt <= cal.now;
      const client = cal.clients.find((c) => c.id === s.profile_id);
      if (over || !client) { navigate(`/coach/sessions/${s.id}`); return; }
      setBriefAsked(true); setBriefJoin(joinLink(e.item, s)); setBriefItem(e.type === 'item' ? { key: e.key, day: e.fromDay } : null); setBriefId(s.id);
      return;
    }
    if (e.type === 'open') { navigate(CAL_HOOKS.open); return; }
    setItem({ key: e.key, day: e.fromDay });
  };
  // An associate's session is theirs, and a busy time from Google is changed in Google (run 8): neither moves from here.
  const fixedHere = (e) => e.type === 'assoc' || e.type === 'busy' || e.type === 'holiday' || e.type === 'workshop';
  // T4, drag to move (Google Calendar): a call the server tells its client about asks first, "Move … with Sam to …?"
  // with Tell ticked (as Cancel the session), then goes through moveEntry exactly as Edit the call's move does, so the
  // server's one notice tells the client (095). Anything else moves at once, with Undo.
  const [asking, setAsking] = useState(null); // { e, plan: (tellClient) => plan, to: Date }
  const move = (e, to) => {
    if (fixedHere(e)) return false;
    if (moveAsks(e, cal.ctx)) {
      const draft = moveEntry(e, to, cal.ctx);
      const toAt = draft.save?.find(([t, r]) => t === T.items && r.id === e.item.id)?.[1]?.starts_at;
      const row = draft.save?.find(([t, r]) => t === T.items && r.id === e.item.id)?.[1];
      if (!draft.problem && toAt) { setAsking({ e, to: new Date(toAt), endsAt: new Date(row.ends_at), plan: (tellClient) => moveEntry(e, to, { ...cal.ctx, tellClient }) }); return true; }
    }
    return cal.run(moveEntry(e, to, cal.ctx));
  };
  const resize = (e, to) => {
    if (fixedHere(e)) return false;
    if (moveAsks(e, cal.ctx)) {
      const draft = resizeEntry(e, to, cal.ctx);
      const row = draft.save?.find(([t, r]) => t === T.items && r.id === e.item.id)?.[1];
      if (!draft.problem && row) { setAsking({ e, to: new Date(row.starts_at), ends: new Date(row.ends_at), endsAt: new Date(row.ends_at), plan: (tellClient) => resizeEntry(e, to, { ...cal.ctx, tellClient }) }); return true; }
    }
    return cal.run(resizeEntry(e, to, cal.ctx));
  };
  // Cycle 6 (NEXT.md 8 Dec 08:35, answer 2): an arrow key on a told call asks exactly as a drag does ("Move … to …?",
  // Tell ticked), through `move`; anything else moves at once, with Undo, as before.
  const nudge = (e, step) => (fixedHere(e) ? false : move(e, nudgeTo(e, step, cal.coachZone)));
  /** The tile shown at its new time while the ask is open: { key, startsAt, endsAt }. */
  const pending = asking ? { key: asking.e.key, startsAt: asking.to, endsAt: asking.endsAt } : null;
  const unplace = (e) => cal.run(deleteEntry(e, cal.ctx));
  const tick = (e) => (e.done ? todoActions.untick(e.todo) : todoActions.tick(e.todo));
  const place = (todo, at) => cal.run(placeTodo(todo, at, { data: cal.data }));

  const node = (
    <>
      <QuickAdd
        cal={cal}
        slot={slot}
        floating={Boolean(slot?.floating)}
        onClose={() => setSlot(null)}
        onMore={(draft) => { setSlot(null); if (draft.kind === 'todo' || draft.kind === 'call') { toast.show(draft.kind === 'todo' ? 'A to-do’s other details are on To-dos once it’s saved.' : 'Choose Book the call to carry on.'); return; } setFresh(draft); }}
      />
      <ItemPanel cal={cal} entry={entry} fresh={fresh} days={days} focusTime={item?.focus === 'time'} onClose={() => { setItem(null); setFresh(null); }} />
      <WhatHappenedPanel cal={cal} entry={happened} onClose={() => setHappened(null)} />
      <CalendarDeepLink cal={cal} open={open} />
      <TodoPanel id={todoId} onClose={() => setTodoId(null)} />
      {briefAsked && <Suspense fallback={null}><BriefPanel sessionId={briefId} joinHref={briefJoin} onClose={() => setBriefId(null)}
        aside={briefItem ? <TextLink onClick={() => { setBriefId(null); setItem(briefItem); }}>Edit the call</TextLink> : null}
        onTime={briefItem ? () => { setBriefId(null); setItem({ ...briefItem, focus: 'time' }); } : null}
        cancel={briefItem ? { onConfirm: (tell) => { const e = entryAt(briefItem); return e ? cal.run(cancelPlan(cal, e, tell)) : false; } } : null} /></Suspense>}
      <TellPanel cal={cal} open={telling && Boolean(cal.tell)} onClose={() => setTelling(false)} />
      <MoveAskPanel cal={cal} asking={asking} onClose={() => setAsking(null)} />
      <SlidePanel open={Boolean(theirs)} onClose={() => setTheirs(null)} eyebrow={theirs?.type === 'assoc' ? 'Coaching session' : theirs?.type === 'holiday' ? 'Public holiday' : null} title={theirs?.title || 'A session'}>
        {theirs && (theirs.type === 'holiday' ? holidayLines(theirs) : theirs.type === 'busy' ? busyLines(theirs, cal.coachZone) : associateLines(theirs, cal.coachZone)).map((line) => <p key={line} className="cc-quiet">{line}</p>)}
      </SlidePanel>
    </>
  );
  return { slot, create, add, open, move, resize, nudge, unplace, tick, place, pending, openTodo: (t) => setTodoId(t.id), openTell: () => setTelling(true), node };
}

// ---------------------------------------------------------------- the grid with its to-dos panel

/**
 * The week or the day with everything it does, and the to-dos panel beside
 * it when `todosOpen`: a to-do drags onto a day, and a placed one drags
 * back onto the panel. The Calendar and To-dos as a calendar both use it.
 * @param {{ cal, panels, days, entries, win, otherZone, onOtherZone?, hours?, onHours?, todosOpen?: boolean, narrow?: boolean }} props
 */
export function CalBoard({ cal, panels, days, entries, win, otherZone, onOtherZone, hours = null, onHours, todosOpen = false, narrow = false, maxColumns = Infinity }) {
  const navigate = useNavigate();
  const phone = useIsPhone();
  const panelRef = useRef(null);
  const [incoming, setIncoming] = useState(null);
  const [over, setOver] = useState(false);
  const onTodoDrag = ({ todo, x, y, done, cancelled }) => {
    if (cancelled) { setIncoming(null); return; }
    const at = gridPoint(x, y, win);
    if (done) { setIncoming(null); if (at) panels.place(todo, at); return; }
    setIncoming(at ? { ...at, minutes: Number(todo.minutes) || 30, title: todo.title } : null);
  };
  return (
    <div className={`cc-cal-board${todosOpen ? ' cc-cal-board--todos' : ''}`}>
      {todosOpen && <TodosToPlace cal={cal} panelRef={panelRef} over={over} onOpen={panels.openTodo} onDrag={onTodoDrag} first={phone ? 4 : 8} />}
      <CalGrid
        days={days} entries={entries} cal={cal} win={win} otherZone={otherZone} onOtherZone={onOtherZone} onZoneList={() => navigate('/coach/settings/zones')}
        slot={panels.slot?.floating ? panels.slot : null} hours={hours} onHours={onHours} onCreate={panels.create} onOpen={panels.open} onMove={panels.move} onResize={panels.resize} onNudge={panels.nudge}
        onTick={panels.tick} onUnplace={panels.unplace} dropRef={todosOpen ? panelRef : null} onOverPanel={setOver} incoming={incoming} narrow={narrow || todosOpen} maxColumns={maxColumns} pending={panels.pending}
      />
    </div>
  );
}

/**
 * The second time column: where the next client call outside the coach's own zone is, until the coach chooses one here;
 * from then on the one they chose, remembered in their own settings (on the device at once, then through the offline
 * queue, so every device opens on it: calendar.js's startingSecondZone).
 */
export function useSecondZone(cal) {
  const [picked, setPicked] = useState(null);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const starting = useMemo(() => startingSecondZone({ items: cal.calItems, sessions: cal.sessions, clients: cal.clients, settings: cal.settings, now: cal.now, coachZone: cal.coachZone }), [cal.calItems, cal.sessions, cal.clients, cal.settings, cal.todayKey, cal.coachZone]);
  // M41: a place picked in the zone search comes with its name, shown at the column's head (secondZoneLabel).
  return [picked || starting, (zone, pick = null) => {
    setPicked(zone);
    cal.saveSettings(secondZonePatch(cal.settings, zone, pick), null);
  }];
}

/** To-dos as a calendar (M11's "todocal"): this week with the to-dos to place beside it. */
export function TodosCalendar() {
  const cal = useCalendar();
  const narrow = useIsPhone();
  const weekends = cal.settings.calendars?.weekends === true;
  const range = useMemo(() => viewRange(narrow ? 'day' : 'week', cal.todayKey, { weekends }), [narrow, cal.todayKey, weekends]);
  const entries = useMemo(() => cal.entriesFor(range.fromDay, range.toDay), [cal, range]);
  const win = useMemo(() => hoursWindow(entries, { days: range.days, coachZone: cal.coachZone }), [entries, range, cal.coachZone]);
  const panels = useCalPanels(cal, { days: range.days });
  const [zone, setZone] = useSecondZone(cal);
  return (
    <>
      <CalBoard cal={cal} panels={panels} days={range.days} entries={entries} win={win} otherZone={zone} onOtherZone={setZone} todosOpen narrow={narrow} maxColumns={gridColumnsMax({ view: narrow ? 'day' : 'week', phone: narrow, narrow: true })} />
      {panels.node}
    </>
  );
}

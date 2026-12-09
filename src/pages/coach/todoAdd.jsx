import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { DatePicker, SearchField, TimePick } from '../../components/design';
import { dayWords } from '../../lib/coach/model';
import {
  addListWords, dateChipWords, dateChoices, dueWords, estimateWords, NO_PRIORITY, parseQuickAdd, PRIORITIES, priorityWords, quickAddMarks, reminderClock, REMINDERS,
  REPEATS, repeatValue, repeatWords, withoutMarks, withPicked,
} from '../../lib/coach/day';

// Follow-up 18 (Tim, 7 Dec 2026: "it doesn't actually come up with 'When is it being done by?' and 'How high priority
// is it?'"): the coach's quick add after Todoist's. One line for the words, then a row of small chips under it: Date
// (with a time), Priority (four flags in greys and black), Client (clients and leads, searched), List, Reminder (in the
// portal only) and Repeat. Typing "tomorrow", "fri 3pm", "next week", "p1", "#Dubuque" or "every Monday" fills the
// chips, and the recognised words are highlighted in the box; a chip picked by hand wins and takes the typed words
// for it out. Each chip opens its choices under the row (on a phone the quick add is already a sheet), so nothing is
// typed that could be picked. The words are read by day.js (parseQuickAdd, withPicked); this file only draws them.

const FLAG_PATH = 'M3.5 14.5V2.5M3.5 3h8.5l-2 3.25 2 3.25H3.5';
/** Todoist's flag, in greys and black (no colour; follow-up 18): 1 filled in the text colour, 2 filled grey, 3 a grey outline, 4 an outline. */
export function PriorityFlag({ priority, className = '' }) {
  const p = PRIORITIES.includes(Number(priority)) ? Number(priority) : NO_PRIORITY;
  return (
    <svg className={`cc-flag cc-flag--p${p} ${className}`.trim()} viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" focusable="false">
      <path d={FLAG_PATH} />
    </svg>
  );
}

/** The words of each chip, from what will be added. */
function chipWords(todo, { todayKey, clients, leads, lists }) {
  const who = clients.find((c) => c.id === todo.profile_id) || leads.find((l) => l.id === todo.lead_id);
  const list = lists.find((l) => l.id === todo.list_id);
  const p = todo.priority || (todo.important ? 1 : NO_PRIORITY);
  return {
    date: todo.after_work && todo.planned_on === todayKey ? 'After work, today' : dateChipWords(todo, todayKey),
    priority: p < NO_PRIORITY ? `P${p}` : 'Priority',
    client: who ? who.name : 'Client',
    list: list ? list.name : todo.new_list ? `New list: ${todo.new_list}` : 'List',
    reminder: todo.remind && todo.planned_time ? `Reminder ${reminderClock(todo)}` : 'Reminder',
    repeat: todo.repeat_rule ? repeatWords(todo.repeat_rule, todo.planned_on) : 'Repeat',
    estimate: todo.minutes ? estimateWords(todo.minutes) : 'How long',
  };
}

/**
 * The words box with its highlight: an input over a copy of its words in which the recognised ones are marked
 * (`marks`: [{ from, to, field }]). The copy takes the input's own font, padding and scroll, so the marks sit exactly
 * under the words.
 */
function MarkedBox({ boxRef, value, marks, onChange, onKeyDown, placeholder }) {
  const mirror = useRef(null);
  useLayoutEffect(() => {
    const box = boxRef.current;
    const m = mirror.current;
    if (!box || !m) return undefined;
    const copy = () => {
      const cs = getComputedStyle(box);
      for (const k of ['fontFamily', 'fontSize', 'fontWeight', 'letterSpacing', 'wordSpacing', 'lineHeight', 'paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft',
        'borderTopWidth', 'borderRightWidth', 'borderBottomWidth', 'borderLeftWidth', 'borderRadius', 'textIndent', 'boxSizing']) m.style[k] = cs[k];
      m.scrollLeft = box.scrollLeft;
    };
    copy();
    const sync = () => { m.scrollLeft = box.scrollLeft; };
    box.addEventListener('scroll', sync);
    box.addEventListener('input', sync);
    box.addEventListener('keyup', sync);
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(copy) : null;
    ro?.observe(box);
    return () => { box.removeEventListener('scroll', sync); box.removeEventListener('input', sync); box.removeEventListener('keyup', sync); ro?.disconnect(); };
  }, [boxRef]);
  const parts = [];
  let at = 0;
  for (const mk of marks) {
    if (mk.from > at) parts.push(<span key={`t${at}`}>{value.slice(at, mk.from)}</span>);
    parts.push(<mark key={`m${mk.from}`} className="cc-qa-mark" data-field={mk.field}>{value.slice(mk.from, mk.to)}</mark>);
    at = mk.to;
  }
  if (at < value.length) parts.push(<span key={`t${at}`}>{value.slice(at)}</span>);
  return (
    <div className="cc-qa-field">
      <div ref={mirror} className="cc-qa-mirror" aria-hidden="true">{parts}{'​'}</div>
      <input
        ref={boxRef}
        className="ds-qa-box cc-qa-input"
        value={value}
        maxLength={400}
        placeholder={placeholder}
        aria-label="What needs doing?"
        autoComplete="off"
        enterKeyHint="done"
        data-todo-words
        onChange={onChange}
        onKeyDown={onKeyDown}
      />
    </div>
  );
}

/**
 * The quick add's words and chips. `state`: from useTodoQuickAdd. Shown inside the shared QuickAdd (Todos, Today, a
 * list's page) or the side panel (a client's page).
 */
export function TodoAddFields({ state, ctx, onEnter, onEscape }) {
  const { text, setText, pick, open, setOpen, parsed, todo, problem, setProblem, box } = state;
  const { todayKey, clients, leads, lists } = ctx;
  const marks = useMemo(() => quickAddMarks(text, parsed), [text, parsed]);
  const words = chipWords(todo, ctx);
  const [find, setFind] = useState('');
  const [pickDay, setPickDay] = useState(false);
  useEffect(() => { setFind(''); setPickDay(false); }, [open]);
  // A new "#name" typed that matches no list opens the list's choices, saying "Add list ‘name’" (never silent).
  const typedNewList = parsed.new_list && !todo.list_id ? parsed.new_list : null;
  // Opened by the typing alone, it closes again once the words match a list or a client ("#Du" on the way to "#Dubuque").
  const autoList = useRef(false);
  useEffect(() => {
    if (typedNewList && !open) { autoList.current = true; setOpen('list'); }
    else if (!typedNewList && autoList.current && open === 'list') { autoList.current = false; setOpen(null); }
  }, [typedNewList]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (open !== 'list') autoList.current = false; }, [open]);
  const set = (field, value, typedFields) => {
    // A chip picked by hand wins: the words typed for it come out of the box, and its choices close.
    if (typedFields?.length) setText(withoutMarks(text, parsed, typedFields));
    pick(field, value);
    setOpen(null);
    box.current?.focus({ preventScroll: true });
  };
  const chip = (key, label, on) => (
    <button
      key={key}
      type="button"
      className={`ds-chip cc-qa-chip${on ? ' cc-qa-chip--set' : ''}`}
      aria-expanded={open === key}
      aria-controls={`cc-qa-${key}`}
      data-chip={key}
      onClick={() => setOpen(open === key ? null : key)}
    >
      {key === 'priority' && <PriorityFlag priority={todo.priority || (todo.important ? 1 : NO_PRIORITY)} />}
      <span>{label}</span>
    </button>
  );
  const choice = (key, label, onClick, chosen, extra = null) => (
    <button key={key} type="button" className="ds-answer cc-qa-choice" aria-pressed={Boolean(chosen)} onClick={onClick} data-choice={key}>
      {extra}<span>{label}</span>
    </button>
  );
  const whoList = useMemo(() => {
    const q = find.trim().toLowerCase();
    const all = [
      ...clients.filter((c) => c.status !== 'past').map((c) => ({ id: c.id, name: c.name, kind: 'client' })),
      ...leads.filter((l) => !l.won_at && !l.lost_at && !l.merged_into).map((l) => ({ id: l.id, name: l.name, kind: 'lead' })),
    ].sort((a, b) => a.name.localeCompare(b.name));
    return (q ? all.filter((x) => x.name.toLowerCase().includes(q)) : all).slice(0, 8);
  }, [find, clients, leads]);
  const p = todo.priority || (todo.important ? 1 : NO_PRIORITY);

  return (
    <div className="cc-qa-body">
      <MarkedBox
        boxRef={box}
        value={text}
        marks={marks}
        placeholder="What needs doing?"
        onChange={(e) => { setText(e.target.value); setProblem(null); }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') { e.preventDefault(); onEnter(); }
          if (e.key === 'Escape') { e.preventDefault(); if (open) setOpen(null); else onEscape(); }
        }}
      />
      {problem && <p className="cc-problem" role="alert">{problem}</p>}
      <div className="cc-qa-chips" role="group" aria-label="When, how important, for whom">
        {chip('date', words.date, Boolean(todo.planned_on))}
        {chip('priority', words.priority, p < NO_PRIORITY)}
        {chip('client', words.client, Boolean(todo.profile_id || todo.lead_id))}
        {chip('list', words.list, Boolean(todo.list_id || todo.new_list))}
        {chip('reminder', words.reminder, Boolean(todo.remind))}
        {chip('repeat', words.repeat, Boolean(todo.repeat_rule))}
        {chip('estimate', words.estimate, Boolean(todo.minutes))}
        {/* What else the words set, said as read (a tag, a deadline): changed in the to-do once it is added. */}
        {[...todo.tag_ids.map((id) => ctx.tags.find((t) => t.id === id)?.name).filter(Boolean), ...todo.new_tags.map((n) => `New tag: ${n}`),
          ...(todo.due_on ? [dueWords({ due_on: todo.due_on }, todayKey)] : [])].map((w) => <span key={w} className="cc-qa-extra" data-read>{w}</span>)}
      </div>
      {open === 'date' && (
        <div className="cc-qa-pick" id="cc-qa-date" role="group" aria-label="Date">
          <div className="cc-qa-choices">
            {dateChoices(todayKey).map((d) => choice(d.label, d.label, () => set('date', d.day, ['date']), todo.planned_on === d.day && !(d.day == null && !todo.someday)))}
          </div>
          {pickDay ? (
            <DatePicker label="Another day" value={todo.planned_on || ''} min={todayKey} format={(k) => dayWords(k, todayKey)} onChange={(k) => { setPickDay(false); set('date', k, ['date']); }} />
          ) : <button type="button" className="ds-more ds-more--bare cc-qa-another" onClick={() => setPickDay(true)}>Another day</button>}
          <div className="cc-qa-time">
            {/* The one time picker (doc item 4): the same as the to-do's panel and every other time. */}
            <TimePick label="Time" optional className="cc-qa-time-dd" value={todo.planned_time || ''} onChange={(v) => set('time', v || null, ['time'])} />
          </div>
        </div>
      )}
      {open === 'priority' && (
        <div className="cc-qa-pick" id="cc-qa-priority" role="group" aria-label="Priority">
          <div className="cc-qa-choices">
            {PRIORITIES.map((n) => choice(`p${n}`, priorityWords(n), () => set('priority', n, ['priority']), p === n, <PriorityFlag priority={n} />))}
          </div>
        </div>
      )}
      {open === 'client' && (
        <div className="cc-qa-pick" id="cc-qa-client" role="group" aria-label="Client">
          <SearchField label="Search your clients and leads" placeholder="Search your clients and leads" value={find} onChange={setFind} />
          <div className="cc-qa-choices cc-qa-choices--rows">
            {whoList.map((w) => choice(w.id, w.kind === 'lead' ? `${w.name} (lead)` : w.name, () => set('who', w.kind === 'lead' ? { lead_id: w.id } : { profile_id: w.id }, ['client']), (todo.profile_id || todo.lead_id) === w.id))}
            {whoList.length === 0 && <p className="cc-quiet">No client or lead matches “{find.trim()}”.</p>}
            {(todo.profile_id || todo.lead_id) && choice('none', 'No client', () => set('who', {}, ['client']), false)}
          </div>
        </div>
      )}
      {open === 'list' && (
        <div className="cc-qa-pick" id="cc-qa-list" role="group" aria-label="List">
          <div className="cc-qa-choices cc-qa-choices--rows">
            {/* 14:22 §2 (the 7 Dec 19:22 rule): a typed "#name" with no list of that name is never made silently: it is offered here, first. */}
            {todo.new_list && !todo.list_id && choice('new', addListWords(todo.new_list), () => { setOpen(null); box.current?.focus({ preventScroll: true }); }, true)}
            {lists.map((l) => choice(l.id, l.name, () => set('list_id', l.id, ['list']), todo.list_id === l.id))}
            {lists.length === 0 && !todo.new_list && <p className="cc-quiet">You have no lists yet. Make one with New list on To-dos.</p>}
            {(todo.list_id || todo.new_list) && choice('none', 'No list', () => set('list_id', null, ['list']), false)}
          </div>
        </div>
      )}
      {open === 'reminder' && (
        <div className="cc-qa-pick" id="cc-qa-reminder" role="group" aria-label="Reminder">
          <div className="cc-qa-choices">
            {REMINDERS.map((r) => choice(r.value, r.label, () => set('reminder', r.value), (todo.remind ? String(Number(todo.remind_before) || 0) : 'none') === r.value))}
          </div>
          <p className="cc-qa-note">{todo.planned_time ? 'It shows in your notifications here, never by email.' : 'It shows in your notifications here, never by email. With no time yet, it comes at 09:00.'}</p>
        </div>
      )}
      {open === 'estimate' && (
        <div className="cc-qa-pick" id="cc-qa-estimate" role="group" aria-label="How long">
          <div className="cc-qa-choices">
            {[15, 30, 45, 60, 90, 120, 180].map((m) => choice(String(m), estimateWords(m), () => set('minutes', m, ['estimate']), todo.minutes === m))}
            {choice('none', 'No estimate', () => set('minutes', null, ['estimate']), !todo.minutes)}
          </div>
          <p className="cc-qa-note">With no estimate, it counts as 15 minutes in your day.</p>
        </div>
      )}
      {open === 'repeat' && (
        <div className="cc-qa-pick" id="cc-qa-repeat" role="group" aria-label="Repeat">
          <div className="cc-qa-choices cc-qa-choices--rows">
            {REPEATS.map((r) => choice(r.value, r.value === 'week' && todo.planned_on ? repeatWords(r.rule, todo.planned_on) : r.label, () => set('repeat', r.value, ['repeat']), repeatValue(todo.repeat_rule) === r.value))}
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * The quick add's state: the words, what was picked from the chips, which chip is open, and what will be added.
 * `defaultDay`: Today on the Today tab, tomorrow on Upcoming, none on Someday.
 */
export function useTodoQuickAdd({ ctx, defaultDay, boxRef = null }) {
  const [text, setText] = useState('');
  const [picked, setPicked] = useState({});
  const [open, setOpen] = useState(null);
  const [problem, setProblem] = useState(null);
  const own = useRef(null);
  const box = boxRef || own;
  const parseCtx = useMemo(() => ({ ...ctx, defaultDay }), [ctx, defaultDay]);
  const parsed = useMemo(() => parseQuickAdd(text, parseCtx), [text, parseCtx]);
  const todo = useMemo(() => withPicked(parsed, picked, ctx.todayKey), [parsed, picked, ctx.todayKey]);
  const pick = useCallback((field, value) => setPicked((p) => ({ ...p, [field]: value })), []);
  const unpick = useCallback((field) => setPicked((p) => { const n = { ...p }; delete n[field]; return n; }), []);
  const reset = useCallback(() => { setText(''); setPicked({}); setOpen(null); setProblem(null); }, []);
  const restore = useCallback((was) => { setText((t) => (t ? t : was.text)); setPicked((p) => (Object.keys(p).length ? p : was.picked)); }, []);
  return { text, setText, picked, pick, unpick, open, setOpen, parsed, todo, problem, setProblem, box, reset, restore };
}

import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  QuickAdd as SharedQuickAdd,
  AddButton, Button, Chip, ChipRow, DatePicker, Dropdown, IconButton, SlidePanel, SwitchRow, TextBox, TimePick, useIsPhone, useToast,
  useTabStrip,
} from '../../components/design';
import keepWords from '../../components/design/keepWords';
import { useToastAbove } from '../../components/design/toastAbove';
import { keyOf, removeRow, rowsOf, saveRow, saveRows } from '../../lib/coach/store';
import { addDays, clean, cut, dayWords, minutesWords, suggestedDays } from '../../lib/coach/model';
import {
  addedWords, checklistWords, doneWords, estimateOptions, moveToDay, moveToSomeday, NO_ESTIMATE, NO_PRIORITY, overdueWords,
  plannedWords, positionAt, PRIORITIES, priorityOf, priorityPatch, priorityWords, quickDays, reminderPatch, reminderValue, REMINDERS,
  repeatChoices, repeatValue, timeWords, todoFacts, whenWords,
} from '../../lib/coach/day';
import { deleteTodos, linksToAdd, removePairs, rowsForNew, saveTodos, tickRows, todoLinks } from '../../lib/coach/todoActions';
import { todoEmailLine } from '../../lib/coach/todoEmail';
import { todoFromSlot } from '../../lib/coach/calendar';
import { MenuItem, MenuLabel, PopMenu, TextLink, useCoachPortal } from './parts';
import { PriorityFlag, TodoAddFields, useTodoQuickAdd } from './todoAdd';
import { HelpLink } from './help';
import './todos.css';
import { countFigure, countWords } from '../../lib/coach/numbers';

// The email a forwarded to-do came from opens in Leads' own email panel (loaded only when one is opened).
const EmailPanel = lazy(() => import('./LeadPanels').then((m) => ({ default: m.EmailPanel })));

// The coach's own to-dos, in parts (Phase 6a run 2; M11): the row and its
// list (tick, open, choose several, a small menu, drag and arrow keys to
// reorder), the bar for several chosen, one to-do in its side panel, the
// quick add, and the underlined tabs. To-dos and Today both use them, so
// nothing here keeps a page's own state: a page holds which to-do is open
// and what is chosen, and hands them in.
//
//   const picks = useTodoPicks();
//   const [openId, setOpenId] = useState(null);
//   <TodoList todos={work} view="today" label="To-dos" picks={picks} onOpen={setOpenId} reorder dropPatch={{ after_work: false }} />
//   <TodoBulkBar picks={picks} />
//   <TodoPanel id={openId} onClose={() => setOpenId(null)} />
//   <QuickAddPanel open={adding} onClose={() => setAdding(false)} defaultDay={todayKey} />
//
// These are coach_todos only: never a client's todos, day plans or Backlog.

const SAVE_PROBLEM = 'That didn’t save. Check your connection and try again.';
const NEEDS_WORDS = 'Type what needs doing to carry on.';
const HOLD_MS = 450;
const NONE = '__none__';
const PICK = '__pick__';
const AFTER_WORK = '__after_work__';
const TICK = <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5" /></svg>;
const DOTS = <svg className="cc-todo-dots" viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><circle cx="5.5" cy="12" r="1.5" /><circle cx="12" cy="12" r="1.5" /><circle cx="18.5" cy="12" r="1.5" /></svg>;
const count = (n) => countWords(n, 'to-do');

// ---------------------------------------------------------------- saving, with Undo

/**
 * Every way a to-do is saved, each with its message and Undo for 10
 * seconds. All of them take whole rows (the to-dos as the page has them).
 */
export function useTodoActions() {
  const { userId, coach, state, todos, todoLists, tags, todayKey } = useCoachPortal();
  const toast = useToast();
  const links = rowsOf(state, 'coach_tag_links');

  const run = async (work, message, onUndo) => {
    try {
      const status = await work();
      if (message) toast.saved({ message: status === 'queued' ? 'Will sync' : message, long: true, onUndo });
      return true;
    } catch (error) {
      toast.error(error?.message && !/fetch|network/i.test(error.message) ? error.message : SAVE_PROBLEM);
      return false;
    }
  };
  const back = (before) => () => saveTodos(userId, before).catch(() => {});
  const changeAll = (list, change, message) => {
    const before = list;
    return run(() => saveTodos(userId, before.map(change)), message, back(before));
  };

  return {
    /** Adds what the quick add read (day.js's parseQuickAdd). Resolves the new to-do, or null. */
    add: async (parsed, defaults = {}) => {
      const { todo, pairs } = rowsForNew(parsed, { coachId: coach.id, todos, lists: todoLists, tags, defaults });
      const ok = await run(() => saveRows(userId, pairs), addedWords(parsed, todayKey), () => removePairs(userId, pairs));
      return ok ? todo : null;
    },
    /** Done at once; a repeating one makes its next. */
    tick: (list) => {
      const before = [].concat(list);
      const { pairs, made } = tickRows(before, { nowIso: new Date().toISOString(), todayKey });
      return run(() => saveRows(userId, pairs), before.length === 1 ? 'Done' : `Completed ${count(before.length)}.`,
        async () => { await removePairs(userId, made.map((t) => ['coach_todos', t])); await back(before)(); });
    },
    untick: (todo) => changeAll([todo], (t) => ({ ...t, done_at: null }), 'Marked as not done'),
    /** One change to one to-do: "Saved", with Undo. */
    change: (todo, patch, message = 'Saved') => changeAll([todo], (t) => ({ ...t, ...patch }), message),
    /** To a day, or to Someday (null): it keeps the day it was first planned for and loses its old time. */
    setDay: (list, day) => {
      const all = [].concat(list);
      return changeAll(all, (t) => (day ? moveToDay(t, day) : { ...moveToSomeday(t), after_work: false }), all.length === 1 ? 'Moved' : `Moved ${count(all.length)}.`);
    },
    /** Into a list (or out of every list: null). */
    setList: (list, to) => {
      const all = [].concat(list);
      return changeAll(all, (t) => ({ ...t, list_id: to ? to.id : null, heading_id: null }), to ? `Moved to ${to.name}` : 'Moved out of its list');
    },
    /** A tag onto each of them. */
    tag: (list, tag) => {
      const all = [].concat(list);
      const add = linksToAdd(all, tag, links, coach.id);
      return run(() => saveRows(userId, add.map((l) => ['coach_tag_links', l])), `${tag.name} added to ${count(all.length)}`, () => removePairs(userId, add.map((l) => ['coach_tag_links', l])));
    },
    /** A tag on or off one to-do. */
    toggleTag: (todo, tag) => {
      const link = todoLinks(links, todo.id).find((l) => l.tag_id === tag.id);
      const row = link || { tag_id: tag.id, item_kind: 'todo', item_id: todo.id, coach_id: coach.id };
      const put = () => saveRow(userId, 'coach_tag_links', row);
      const take = () => removeRow(userId, 'coach_tag_links', keyOf('coach_tag_links', row)).then(() => 'saved');
      return run(link ? take : put, 'Saved', () => (link ? put() : take()).catch(() => {}));
    },
    /** "Deleted", with Undo (its tags come back too). */
    remove: (list) => {
      const all = [].concat(list);
      let gone = [];
      return run(async () => { gone = await deleteTodos(userId, all, links); return 'saved'; }, all.length === 1 ? 'Deleted' : `Deleted ${count(all.length)}.`, () => saveRows(userId, gone).catch(() => {}));
    },
    /**
     * Puts a to-do at `index` among a list's others (day.js's positionAt),
     * with `patch` for a list it wasn't in (another heading, After work).
     * Quiet unless `say` is true ("Moved", with Undo).
     */
    place: (todo, listTodos, index, patch = null, say = false) => {
      const next = { ...todo, ...(patch || {}), position: positionAt(todo, listTodos, index) };
      if (next.position === todo.position && Object.keys(patch || {}).every((k) => todo[k] === next[k])) return Promise.resolve(true);
      return run(() => saveTodos(userId, [next]), say ? 'Moved' : null, back([todo]));
    },
  };
}

// ---------------------------------------------------------------- choosing several

/**
 * What is chosen, for a page to hold: a round tick on hover on a laptop,
 * inside the row on a tablet, press and hold on a phone. Escape clears it.
 */
export function useTodoPicks() {
  const isPhone = useIsPhone();
  const [picked, setPicked] = useState({});
  const hold = useRef(null);
  const ids = Object.keys(picked);
  const picking = ids.length > 0;
  const pick = (id, on) => setPicked((p) => { const n = { ...p }; if (on) n[id] = true; else delete n[id]; return n; });
  const clear = () => setPicked({});
  useEffect(() => {
    if (!picking) return undefined;
    const onKey = (e) => { if (e.key === 'Escape' && !document.querySelector('.ds-dialog, [role="menu"]')) setPicked({}); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [picking]);
  const holdEnd = () => { if (hold.current !== 'held') clearTimeout(hold.current); };
  return {
    picked, ids, picking, pick, clear, isPhone,
    /** The row's own handlers: a press held on a phone chooses it. */
    holdProps: (id) => ({
      onPointerDown: () => { if (!isPhone) return; clearTimeout(hold.current); hold.current = setTimeout(() => { hold.current = 'held'; pick(id, true); }, HOLD_MS); },
      onPointerUp: holdEnd, onPointerLeave: holdEnd, onPointerCancel: holdEnd,
      onContextMenu: (e) => { if (isPhone) e.preventDefault(); },
    }),
    /** True when a tap on the row was the hold ending, or chose the row (a phone, once choosing has begun), so it shouldn't open. */
    tapTaken: (id) => {
      if (hold.current === 'held') { hold.current = null; return true; }
      if (picking && isPhone) { pick(id, !picked[id]); return true; }
      return false;
    },
  };
}

function PickTick({ on, name, onChange }) {
  return (
    <button type="button" className="cc-pick" role="checkbox" aria-checked={on} aria-label={`Select ${name}`} onClick={(e) => { e.stopPropagation(); onChange(!on); }}>
      <i>{TICK}</i>
    </button>
  );
}

/** "2 chosen", then Date, Tag, Complete, Move and Delete, each with Undo, and Clear the choice. */
export function TodoBulkBar({ picks }) {
  const { todos, tags, todoLists, todayKey } = useCoachPortal();
  const actions = useTodoActions();
  const [menu, setMenu] = useState(null);
  const anchors = useRef({});
  const anchor = (key) => ({ current: anchors.current[key] || null });
  const ref = (key) => (el) => { anchors.current[key] = el; };
  const chosen = todos.filter((t) => picks.picked[t.id] && !t.done_at);
  // Something chosen that has since gone (ticked or deleted elsewhere) is let go.
  const stale = picks.ids.length !== chosen.length;
  useEffect(() => { if (stale) picks.ids.filter((id) => !chosen.some((t) => t.id === id)).forEach((id) => picks.pick(id, false)); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [stale]);
  // Toasts ("Completed", "Deleted" with Undo) rise above the bar, never over its buttons (tidy pass item 2).
  const barRef = useRef(null);
  useToastAbove(barRef, chosen.length > 0);
  if (!chosen.length) return null;
  const then = (work) => { setMenu(null); work(); picks.clear(); };
  const lists = todoLists.filter((l) => !l.finished_at);
  const button = (key, label, onClick) => (
    <button type="button" className="cc-bulk-btn" ref={ref(key)} aria-haspopup={onClick ? undefined : 'menu'} aria-expanded={onClick ? undefined : menu === key} onClick={onClick || (() => setMenu(key))}>{label}</button>
  );
  return (
    <div ref={barRef} className="cc-bulk cc-todo-bulk" role="toolbar" aria-label={`${countFigure(chosen.length)} chosen`}>
      <span className="cc-bulk-n" aria-live="polite">{countFigure(chosen.length)} chosen</span>
      <span className="cc-todo-bulk-acts">
        {button('date', 'Date')}
        {tags.length > 0 && button('tag', 'Tag')}
        {button('complete', 'Complete', () => then(() => actions.tick(chosen)))}
        {button('move', 'Move')}
        {button('delete', 'Delete', () => then(() => actions.remove(chosen)))}
      </span>
      <IconButton label="Clear the choice" className="cc-todo-bulk-clear" onClick={picks.clear} />
      <PopMenu open={menu === 'date'} onClose={() => setMenu(null)} anchorRef={anchor('date')} title="Date">
        {quickDays(todayKey).map((d) => <MenuItem key={d.label} onClick={() => then(() => actions.setDay(chosen, d.day))}>{d.label}</MenuItem>)}
      </PopMenu>
      <PopMenu open={menu === 'tag'} onClose={() => setMenu(null)} anchorRef={anchor('tag')} title="Tag">
        {tags.map((t) => <MenuItem key={t.id} onClick={() => then(() => actions.tag(chosen, t))}>{t.name}</MenuItem>)}
      </PopMenu>
      <PopMenu open={menu === 'move'} onClose={() => setMenu(null)} anchorRef={anchor('move')} title="Move to a list">
        {lists.map((l) => <MenuItem key={l.id} onClick={() => then(() => actions.setList(chosen, l))}>{l.name}</MenuItem>)}
        <MenuItem onClick={() => then(() => actions.setList(chosen, null))}>No list</MenuItem>
      </PopMenu>
    </div>
  );
}

// ---------------------------------------------------------------- the row and its list

// A fact that says when (it leads the row's quiet line, before the flag: "Today, 15:00 · P1 · Ellie Dubuque").
const WHEN_FACT = /^(Overdue|Planned|Today|Tomorrow|\d{2}:\d{2}|Due )/;

/**
 * One to-do's row (follow-up 18, item 1): one control at its left, the shared tick box, centred on the title's first
 * line; while several are being chosen the round tick takes its place, in the same spot (never a second control
 * outside the card). The title and its quiet line under it: when, the priority flag (greys and black, "P1"; a screen
 * reader hears ", priority 1"), the client, and the rest; "Overdue since …" in words, never red. The words open the
 * to-do; they look like words, not a link (no underline, no colour on hover: the row's soft fill says it opens).
 */
export function CoachTodoRow({ todo, facts = [], tagNames = [], done = false, picked = false, picking = false, onPick, onTick, onOpen, more = null, rowProps = {}, openProps = {}, className = '' }) {
  const p = done ? NO_PRIORITY : priorityOf(todo);
  const lead = facts.filter((f, i) => facts.slice(0, i + 1).every((x) => WHEN_FACT.test(x)));
  const rest = facts.slice(lead.length);
  const overdue = !done && facts.some((f) => f.startsWith('Overdue'));
  return (
    <div
      className={`${onPick ? 'cc-pick-row ' : ''}cc-todo-row${picked ? ' cc-pick-row--on' : ''} ${className}`.trim()}
      role="listitem"
      data-todo-row={todo.id}
      data-priority={p}
      data-overdue={overdue ? 'true' : undefined}
      data-done={done ? 'true' : undefined}
      {...rowProps}
    >
      <div className={`ds-todo cc-todo${done ? ' ds-todo--done' : ''}`}>
        {picking && onPick ? <PickTick on={picked} name={todo.title} onChange={onPick} /> : (
          <button type="button" role="checkbox" className="ds-check-box" aria-checked={done} aria-label={`Mark “${todo.title}”${p < NO_PRIORITY ? `, priority ${p},` : ''} as ${done ? 'not done' : 'done'}`} onClick={() => onTick?.(!done)}>
            <span>{TICK}</span>
          </button>
        )}
        <button type="button" className="ds-todo-open cc-todo-open" data-todo={todo.id} onClick={onOpen} {...openProps}>
          <span className="ds-todo-text">{keepWords(todo.title)}{p < NO_PRIORITY && <span className="ds-sr">, priority {p}</span>}</span>
          {(facts.length > 0 || tagNames.length > 0 || p < NO_PRIORITY) && (
            <span className="ds-todo-line">
              {lead.map((f) => <span key={f} className="ds-todo-tag" data-fact={f.startsWith('Overdue') ? 'overdue' : 'when'}>{f}</span>)}
              {p < NO_PRIORITY && <span className="ds-todo-tag cc-todo-flag" data-fact="priority" aria-hidden="true"><PriorityFlag priority={p} />{`P${p}`}</span>}
              {rest.map((f) => <span key={f} className="ds-todo-tag">{f}</span>)}
              {tagNames.map((t) => <span key={`t:${t}`} className="ds-todo-tag">{t}</span>)}
            </span>
          )}
        </button>
        {more}
      </div>
    </div>
  );
}

// The to-do being dragged, shared by every list on the page so one can be dropped under another heading.
let dragged = null;

/**
 * A list of to-dos, in the order given.
 * @param {{
 *   todos: object[], view?: 'today'|'upcoming'|'someday'|'list', label: string, picks?: object, onOpen: (id: string) => void,
 *   reorder?: boolean, dropPatch?: object, done?: boolean,
 * }} props
 * `reorder`: drag a row, or press the up and down arrows on a focused one.
 * `dropPatch`: what a to-do dropped in from another list takes on (`{ heading_id }`, `{ after_work: true }`).
 * `done`: ticked rows, with the day each was done (the Done fold).
 */
export function TodoList({ todos, view = 'today', label, picks = null, onOpen, reorder = false, dropPatch = null, done = false }) {
  const { todoLists, clients, leads = [], tags, state, todayKey } = useCoachPortal();
  const actions = useTodoActions();
  const isPhone = useIsPhone();
  const links = rowsOf(state, 'coach_tag_links');
  const namesOf = useMemo(() => {
    const names = new Map(tags.map((t) => [t.id, t.name]));
    const out = new Map();
    for (const l of links) {
      if (l.item_kind !== 'todo' || !names.has(l.tag_id)) continue;
      if (!out.has(l.item_id)) out.set(l.item_id, []);
      out.get(l.item_id).push(names.get(l.tag_id));
    }
    return out;
  }, [links, tags]);
  const ctx = useMemo(() => ({ lists: todoLists, clients, leads, view }), [todoLists, clients, leads, view]);

  const [menu, setMenu] = useState(null); // { id, step: 'root' | 'date' | 'tag' }
  const moreRefs = useRef({});
  const [drop, setDrop] = useState(null); // { id, after } while a dragged row is over this list
  const [said, setSaid] = useState('');
  const box = useRef(null);
  const refocus = useRef(null);
  const moves = reorder && !done;
  const order = todos.map((t) => t.id).join('|');
  // A row moved with the keyboard keeps the keyboard.
  useLayoutEffect(() => {
    if (!refocus.current) return;
    box.current?.querySelector(`[data-todo="${refocus.current}"]`)?.focus({ preventScroll: true });
    refocus.current = null;
  }, [order]);

  // Cmd, Ctrl or Shift and a click chooses it, as a mail list does; a plain click opens it.
  const open = (todo, e) => {
    if (picks && !done && e && (e.metaKey || e.ctrlKey || e.shiftKey)) { picks.pick(todo.id, !picks.picked[todo.id]); return; }
    if (picks?.tapTaken(todo.id)) return;
    if (picks?.picking) { picks.pick(todo.id, !picks.picked[todo.id]); return; }
    onOpen?.(todo.id);
  };
  const landAt = (moving, target, after) => {
    const others = todos.filter((t) => t.id !== moving.id);
    const at = target ? others.findIndex((t) => t.id === target.id) : -1;
    return at < 0 ? others.length : at + (after ? 1 : 0);
  };
  const dropOn = (e, target) => {
    if (!moves || !dragged) return;
    e.preventDefault();
    e.stopPropagation();
    const moving = dragged;
    const after = drop?.after;
    dragged = null;
    setDrop(null);
    if (target && target.id === moving.id) return;
    actions.place(moving, todos, landAt(moving, target, after), dropPatch, true);
  };
  const keyMove = (e, todo, i) => {
    if (!moves || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') || e.altKey || e.metaKey || e.ctrlKey || e.shiftKey) return;
    e.preventDefault();
    const up = e.key === 'ArrowUp';
    const same = todos.filter((t) => priorityOf(t) === priorityOf(todo));
    const target = same[same.findIndex((t) => t.id === todo.id) + (up ? -1 : 1)];
    if (!target) { setSaid(`${todo.title} is already at the ${up ? 'top' : 'bottom'}${same.length < todos.length ? ` of priority ${priorityOf(todo)}` : ''}.`); return; }
    refocus.current = todo.id;
    actions.place(todo, todos, landAt(todo, target, !up));
    setSaid(`${todo.title} moved ${up ? 'up' : 'down'}, ${countFigure(up ? i : i + 2)} of ${countFigure(todos.length)}.`);
  };

  const menuTodo = menu ? todos.find((t) => t.id === menu.id) : null;
  const closeMenu = () => setMenu(null);
  const act = (work) => { closeMenu(); work(); };

  return (
    <div
      ref={box}
      className={`cc-rows cc-todos${picks?.picking ? ' cc-picking' : ''}${drop && !drop.id ? ' cc-todos--drop' : ''}`}
      role="list"
      aria-label={label}
      onDragOver={moves ? (e) => { if (!dragged) return; e.preventDefault(); if (e.target === e.currentTarget || !todos.length) setDrop({ id: null, after: true }); } : undefined}
      onDragLeave={moves ? (e) => { if (!e.currentTarget.contains(e.relatedTarget)) setDrop(null); } : undefined}
      onDrop={moves ? (e) => dropOn(e, null) : undefined}
    >
      {todos.map((todo, i) => {
        const facts = done ? [doneWords(todo, todayKey)].filter(Boolean) : todoFacts(todo, ctx, todayKey);
        const canMenu = !done && !isPhone;
        return (
          <CoachTodoRow
            key={todo.id}
            todo={todo}
            facts={facts}
            tagNames={done ? [] : namesOf.get(todo.id) || []}
            done={done}
            picked={Boolean(picks?.picked[todo.id])}
            picking={Boolean(picks?.picking)}
            onPick={picks && !done ? (on) => picks.pick(todo.id, on) : null}
            onTick={(on) => (on ? actions.tick(todo) : actions.untick(todo))}
            onOpen={(e) => open(todo, e)}
            className={drop?.id === todo.id ? (drop.after ? 'cc-todo-row--after' : 'cc-todo-row--before') : ''}
            openProps={moves ? { onKeyDown: (e) => keyMove(e, todo, i) } : {}}
            rowProps={{
              ...(picks && !done ? picks.holdProps(todo.id) : {}),
              ...(moves && !isPhone ? {
                draggable: true,
                onDragStart: (e) => { dragged = todo; e.dataTransfer.effectAllowed = 'move'; try { e.dataTransfer.setData('text/plain', todo.title); } catch { /* not allowed here */ } },
                onDragEnd: () => { dragged = null; setDrop(null); },
                onDragOver: (e) => {
                  if (!dragged) return;
                  e.preventDefault();
                  e.stopPropagation();
                  const r = e.currentTarget.getBoundingClientRect();
                  const after = e.clientY > r.top + r.height / 2;
                  setDrop((d) => (d && d.id === todo.id && d.after === after ? d : { id: todo.id, after }));
                },
                onDrop: (e) => dropOn(e, todo),
              } : {}),
            }}
            more={canMenu ? (
              <button type="button" className="cc-round cc-todo-more" ref={(el) => { moreRefs.current[todo.id] = el; }} aria-label={`More for ${todo.title}`} aria-haspopup="menu" aria-expanded={menu?.id === todo.id} onClick={() => setMenu({ id: todo.id, step: 'root' })}>{DOTS}</button>
            ) : null}
          />
        );
      })}
      {moves && todos.length === 0 && <div className="cc-todo-none" aria-hidden="true" />}
      <span className="ds-sr" aria-live="polite">{said}</span>
      <PopMenu open={Boolean(menuTodo)} onClose={closeMenu} anchorRef={{ current: menu ? moreRefs.current[menu.id] || null : null }} title={menu?.step === 'date' ? 'Date' : menu?.step === 'tag' ? 'Tag' : 'More'}>
        {menuTodo && menu.step === 'root' && (
          <>
            <MenuItem onClick={() => act(() => onOpen?.(menuTodo.id))}>Edit</MenuItem>
            <MenuItem onClick={() => setMenu({ id: menuTodo.id, step: 'date' })}>Date</MenuItem>
            {tags.length > 0 && <MenuItem onClick={() => setMenu({ id: menuTodo.id, step: 'tag' })}>Tag</MenuItem>}
            {picks && <MenuItem onClick={() => act(() => picks.pick(menuTodo.id, true))}>Select</MenuItem>}
            <MenuItem onClick={() => act(() => actions.remove(menuTodo))}>Delete</MenuItem>
          </>
        )}
        {menuTodo && menu.step === 'date' && (
          <>
            <MenuLabel>Date</MenuLabel>
            {quickDays(todayKey).map((d) => <MenuItem key={d.label} onClick={() => act(() => actions.setDay(menuTodo, d.day))}>{d.label}</MenuItem>)}
          </>
        )}
        {menuTodo && menu.step === 'tag' && (
          <>
            <MenuLabel>Tag</MenuLabel>
            {tags.map((t) => <MenuItem key={t.id} checked={todoLinks(links, menuTodo.id).some((l) => l.tag_id === t.id)} onClick={() => act(() => actions.toggleTag(menuTodo, t))}>{t.name}</MenuItem>)}
          </>
        )}
      </PopMenu>
    </div>
  );
}

// ---------------------------------------------------------------- underlined tabs

/**
 * Underlined tabs move between parts of a page (Tim, 18 Nov): the same on
 * a laptop and a phone, where they scroll in their own strip. The gliding
 * switch only changes how the same thing is shown.
 * @param {{ label: string, tabs: { value: string, label: string }[], value: string, onChange: (value: string) => void, panelId?: string }} props
 */
export function UnderTabs({ label, tabs, value, onChange, panelId }) {
  const refs = useRef([]);
  const stripRef = useRef(null);
  useTabStrip(stripRef, value); // walk item 21: no tab cut at the strip's edge; the chosen one in view
  const go = (i) => { const n = (i + tabs.length) % tabs.length; onChange(tabs[n].value); refs.current[n]?.focus({ preventScroll: true }); };
  return (
    <div ref={stripRef} className="cc-utabs" role="tablist" aria-label={label}>
      {tabs.map((t, i) => (
        <button
          key={t.value}
          ref={(el) => { refs.current[i] = el; }}
          type="button"
          role="tab"
          className="cc-utab"
          id={panelId ? `${panelId}-${t.value}` : undefined}
          aria-selected={t.value === value}
          aria-controls={panelId}
          tabIndex={t.value === value ? 0 : -1}
          onClick={() => onChange(t.value)}
          onKeyDown={(e) => {
            if (e.key === 'ArrowRight') { e.preventDefault(); go(i + 1); }
            if (e.key === 'ArrowLeft') { e.preventDefault(); go(i - 1); }
            if (e.key === 'Home') { e.preventDefault(); go(0); }
            if (e.key === 'End') { e.preventDefault(); go(tabs.length - 1); }
          }}
        >
          <span>{t.label}</span>
        </button>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------- the quick add

const QUICK_HELP = {
  title: 'How the quick add reads what you type',
  terms: [
    { term: 'A day and a time', meaning: ['Type today, tomorrow, a weekday, next week, this weekend or 12 Dec.', 'Type a time such as 3pm or 15:00.'] },
    { term: 'How important', meaning: 'Type p1, p2 or p3. p1 is the highest; ! is p1 too.' },
    { term: 'How long it takes', meaning: 'Type 30m, 1h or 1h30. With none, it counts as 15 minutes.' },
    { term: 'Repeats', meaning: ['Type every day, every weekday, every Monday, every 2 weeks, every month or every year.', 'Type every 2 weeks after done to count from the day you tick it.'] },
    { term: 'A deadline', meaning: 'Type due and a day, such as due fri.' },
    { term: '# a list, client or lead', meaning: ['Type # and then its name, or one word of a client’s name.', 'A name that isn’t a list, client or lead yet makes a new list.'] },
    { term: '@ a tag', meaning: ['Type @ and then the tag.', 'A tag that isn’t there yet is made for you.'] },
    { term: 'Someday and after work', meaning: ['Type someday to give it no day yet.', 'Type after work to keep it out of your working day.'] },
  ],
};

function useAddCtx() {
  // B44 (cycle 8): "#name" and the Client chip offer clients, never a record that only carries a lead's quote.
  const { todoLists, tags, pickClients: clients = [], leads = [], todayKey } = useCoachPortal();
  return useMemo(() => ({ todayKey, lists: todoLists.filter((l) => !l.finished_at), tags, clients, leads }), [todayKey, todoLists, tags, clients, leads]);
}

/**
 * Adding with the quick add's state: the button is never greyed out; with no words it says what's missing. Resolves the
 * new to-do, or null. Enter adds and keeps the box open for the next one (follow-up 18, Todoist's quick add).
 */
/** How long an add with a "#" waits for the leads and clients that come after the first screen. */
const LATE_WAIT_MS = 8000;

function useAddTodo(state, defaults, shape = (t) => t) {
  const actions = useTodoActions();
  const { whole } = useCoachPortal();
  const latest = useRef(null);
  latest.current = { state, actions, whole };
  const busy = useRef(false);
  return async () => {
    if (busy.current) return null;
    if (!state.todo.title) { state.setProblem(NEEDS_WORDS); state.box.current?.focus(); return null; }
    busy.current = true;
    // "#name" is read against the clients, leads and lists, and leads and some clients arrive after the first screen.
    // Pressed before they're in, a lead's name was kept as a new list of that name, and every later "#name" went to
    // that list (cycle 6, h6: the full to-do set's 60 leads). So a "#" waits for the rest to arrive (a few seconds at
    // most), then is read again.
    if (!whole && /(^|\s)#\S/.test(state.text)) {
      const end = Date.now() + LATE_WAIT_MS;
      while (!latest.current.whole && Date.now() < end) await new Promise((r) => { setTimeout(r, 150); });
      await new Promise((r) => { setTimeout(r, 0); });
    }
    const now = latest.current;
    // The box empties at once, as Todoist's does, so the next one can be typed straight away; it comes back only if
    // the to-do couldn't be kept (the save's own message says why).
    const was = { text: now.state.text || state.text, picked: now.state.text ? now.state.picked : state.picked, todo: shape(now.state.text ? now.state.todo : state.todo) };
    state.reset();
    state.box.current?.focus({ preventScroll: true });
    try {
      const todo = await now.actions.add(was.todo, defaults);
      if (!todo) state.restore(was);
      return todo;
    } finally { busy.current = false; }
  };
}

/**
 * The quick add in the side panel (a client's page): the words and their chips, Add to-do, then the box is ready for
 * the next one. `defaults`: a client's page adds for that client.
 */
export function QuickAdd({ defaults, defaultDay = null, onAdded, boxRef }) {
  const ctx = useAddCtx();
  const state = useTodoQuickAdd({ ctx, defaultDay, boxRef });
  const add = useAddTodo(state, defaults);
  const submit = async () => { const todo = await add(); if (todo) onAdded?.(todo); };
  return (
    <form className="cc-qadd" noValidate onSubmit={(e) => { e.preventDefault(); submit(); }}>
      <TodoAddFields state={state} ctx={ctx} onEnter={submit} onEscape={() => {}} />
      <div className="cc-qadd-help">
        <span>p1 to p3 for how important, # a client or list, every Monday to repeat</span>
        <HelpLink helpKey="todo-quick-add" explain={QUICK_HELP}>More it understands</HelpLink>
      </div>
      <div className="cc-qadd-go"><Button variant="primary" type="submit">Add to-do</Button></div>
    </form>
  );
}

/**
 * A to-do from a calendar slot (cycle 6, h6; the Calendar's quick add, its To-do side): To-dos' own quick add, the
 * words and chips, with the slot's day, time and length standing until another day or time is typed or picked
 * (`todoFromSlot`). Enter or Save adds it and the quick add closes, as Google Calendar's does.
 */
export function CalendarTodoAdd({ slot, onDone, boxRef }) {
  const ctx = useAddCtx();
  const state = useTodoQuickAdd({ ctx, defaultDay: slot.day, boxRef });
  const shape = useCallback((t) => todoFromSlot(t, slot), [slot]);
  const shown = useMemo(() => ({ ...state, todo: shape(state.todo) }), [state, shape]);
  const add = useAddTodo(state, {}, shape);
  const submit = async () => { const todo = await add(); if (todo) onDone?.(todo); };
  return (
    <form className="cc-cal-quick-form cc-cal-quick-todo" noValidate onSubmit={(e) => { e.preventDefault(); submit(); }}>
      <TodoAddFields state={shown} ctx={ctx} onEnter={submit} onEscape={() => {}} />
      <div className="cc-cal-quick-go cc-cal-quick-go--end"><Button variant="primary" type="submit">Save</Button></div>
    </form>
  );
}

/**
 * Quick Add for the coach's to-dos (polish 1, rule 10; follow-up 18): the shared QuickAdd, a small box under the card's
 * label on a laptop and the panel from the bottom on a phone, with the chips under the words (todoAdd.jsx). Enter adds
 * and keeps it open for the next; Escape closes; Add to-do and Cancel stay. Pass it as a Card's `quickAdd`.
 */
export function TodoQuickAdd({ open, onClose, defaults, defaultDay = null }) {
  const ctx = useAddCtx();
  const state = useTodoQuickAdd({ ctx, defaultDay });
  // One close for the box's life, so a page drawing again never re-opens its layer or moves the cursor.
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  const { reset } = state;
  const close = useCallback(() => { reset(); closeRef.current?.(); }, [reset]);
  useEffect(() => {
    if (!open) return undefined;
    // The words box takes the cursor as it opens, unless the person is already in another part of it (a chip's time
    // picker clicked within the first moments would otherwise lose its list: cycle 4, T4).
    const t = setTimeout(() => {
      const el = state.box.current;
      const active = document.activeElement;
      if (el && active && active !== el && el.closest('.ds-qa')?.contains(active)) return;
      el?.focus();
    }, 60);
    return () => clearTimeout(t);
  }, [open, state.box]);
  const add = useAddTodo(state, defaults);
  return (
    <SharedQuickAdd open={open} onClose={close} onAdd={add} label="Add to-do" addLabel="Add to-do">
      <TodoAddFields state={state} ctx={ctx} onEnter={add} onEscape={close} />
      {state.text.trim() && <p className="cc-qa-help">Type p1 for the highest priority, fri 3pm for a day and time, # a client or list. <HelpLink helpKey="todo-quick-add" explain={QUICK_HELP}>More it understands</HelpLink></p>}
    </SharedQuickAdd>
  );
}

/**
 * The quick add in the side panel (full screen on a phone). Its draft is kept per client (a client's page adds for
 * that client), so words typed on one client's page never come back on another's, or on Today.
 */
export function QuickAddPanel({ open, onClose, defaults, defaultDay = null }) {
  const boxRef = useRef(null);
  return (
    <SlidePanel open={open} onClose={onClose} title="Add to-do" initialFocusRef={boxRef} draftKey={`coach-todo:${defaults?.profile_id || 'new'}`}>
      {open && <QuickAdd boxRef={boxRef} defaults={defaults} defaultDay={defaultDay} onAdded={() => {}} />}
    </SlidePanel>
  );
}

// ---------------------------------------------------------------- one to-do in its panel

/**
 * A day chosen from Today, Tomorrow, another day or none. "Another day"
 * asks the panel for the calendar (`onPick`), which sits under the two
 * boxes so they stay level. With `suggest` (When I'll do it), M11 seq 77's
 * menu: Today, "After work, today", Tomorrow, then the suggested days
 * (`suggestedDays`: "Thu 19 Nov", "Mon 23 Nov") before Another day
 * (tidy follow-up 3, run 6's 8). `afterWork` is whether the to-do sits in
 * After work; choosing "After work, today" sends `{ afterWork: true }`.
 */
function DayChoice({ label, value, noneLabel, picking, onPick, onChange, suggest = false, afterWork = false }) {
  const { todayKey } = useCoachPortal();
  const tomorrow = addDays(todayKey, 1);
  const extra = suggest ? suggestedDays(todayKey) : [];
  const options = [
    { value: todayKey, label: 'Today' },
    ...(suggest ? [{ value: AFTER_WORK, label: 'After work, today' }] : []),
    { value: tomorrow, label: 'Tomorrow' },
    ...extra.map((k) => ({ value: k, label: dayWords(k, todayKey) })),
    ...(value && value !== todayKey && value !== tomorrow && !extra.includes(value) ? [{ value, label: dayWords(value, todayKey) }] : []),
    { value: PICK, label: 'Another day' },
    { value: NONE, label: noneLabel },
  ];
  const shown = picking ? PICK : suggest && afterWork && value === todayKey ? AFTER_WORK : value || NONE;
  return (
    <div className="cc-daychoice">
      <Dropdown
        label={label}
        options={options}
        value={shown}
        onChange={(v) => {
          if (v === PICK) { onPick(true); return; }
          onPick(false);
          if (v === AFTER_WORK) onChange(todayKey, { afterWork: true });
          else onChange(v === NONE ? null : v);
        }}
      />
    </div>
  );
}

function Checklist({ todo, onSave }) {
  const items = Array.isArray(todo.checklist) ? todo.checklist : [];
  const [adding, setAdding] = useState(false);
  const [text, setText] = useState('');
  const [problem, setProblem] = useState(null);
  const boxRef = useRef(null);
  useEffect(() => { if (adding) boxRef.current?.focus(); }, [adding]);
  useEffect(() => { setAdding(false); setText(''); setProblem(null); }, [todo.id]);
  const add = () => {
    const words = cut(clean(text), 200);
    if (!words) { setProblem('Type the item to carry on.'); boxRef.current?.focus(); return; }
    if (items.length >= 50) { setProblem('A checklist holds up to 50 items. Take one out first.'); return; }
    onSave([...items, { text: words, done: false }]);
    setText('');
    boxRef.current?.focus();
  };
  return (
    <section className="cc-todo-sec" aria-label="Checklist">
      <div className="cc-todo-sechead"><h3 className="cc-todo-h">Checklist</h3><span>{checklistWords(todo)}</span></div>
      {items.length > 0 && (
        <div className="cc-checklist" role="list">
          {items.map((item, i) => (
            <div key={`${i}:${item.text}`} className={`cc-check-item${item.done ? ' cc-check-item--done' : ''}`} role="listitem">
              <button type="button" role="checkbox" className="ds-check-box" aria-checked={Boolean(item.done)} aria-label={item.text} onClick={() => onSave(items.map((x, n) => (n === i ? { ...x, done: !x.done } : x)))}><span>{TICK}</span></button>
              <span>{item.text}</span>
              <IconButton label={`Remove ${item.text}`} onClick={() => onSave(items.filter((_, n) => n !== i), 'Deleted')} />
            </div>
          ))}
        </div>
      )}
      {adding ? (
        <form className="cc-check-add" noValidate onSubmit={(e) => { e.preventDefault(); add(); }} onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); setAdding(false); setText(''); setProblem(null); } }}>
          <TextBox ref={boxRef} lines="one" ariaLabel="New item" placeholder="New item" value={text} maxLength={200} onChange={(v) => { setText(v); setProblem(null); }} onKeyDown={(e) => { if (e.key === 'Enter') add(); }} />
          {problem && <p className="cc-problem" role="alert">{problem}</p>}
          <div className="cc-check-add-go">
            <Button variant="outline" type="submit">Add item</Button>
            <TextLink onClick={() => { setAdding(false); setText(''); setProblem(null); }}>Done</TextLink>
          </div>
        </form>
      ) : <AddButton onClick={() => setAdding(true)}>Add item</AddButton>}
    </section>
  );
}

/**
 * One to-do in the side panel. Every change saves as it is made ("Saved",
 * with Undo). `id` is the to-do to show, or null for closed.
 */
export function TodoPanel({ id, onClose }) {
  const { todos, todoLists, todoHeadings, clients, pickClients, leads = [], tags, state, todayKey, emails } = useCoachPortal();
  const [mail, setMail] = useState(null);
  const actions = useTodoActions();
  const live = id ? todos.find((t) => t.id === id) || null : null;
  // What it showed stays while the panel slides away.
  const [todo, setTodo] = useState(live);
  useEffect(() => { if (live) setTodo(live); }, [live]);
  // Deleted (here or in another tab) while open: the panel closes.
  useEffect(() => { if (id && !live) onClose(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [id, live]);

  const [title, setTitle] = useState('');
  const [notes, setNotes] = useState('');
  const [problem, setProblem] = useState(null);
  const todoId = todo?.id || null;
  const [picking, setPicking] = useState(null); // 'when' | 'due' while the calendar is asked for
  useEffect(() => { setProblem(null); setPicking(null); }, [todoId]);
  useEffect(() => { setTitle(todo?.title || ''); }, [todoId, todo?.title]);
  useEffect(() => { setNotes(todo?.notes || ''); }, [todoId, todo?.notes]);

  if (!todo) return <SlidePanel open={false} onClose={onClose} title="To-do" />;
  const links = todoLinks(rowsOf(state, 'coach_tag_links'), todo.id);
  const change = (patch, message) => actions.change(todo, patch, message);
  const saveTitle = () => {
    const words = cut(clean(title), 300);
    if (!words) { setProblem(NEEDS_WORDS); return; }
    if (words !== todo.title) change({ title: words });
    setTitle(words);
  };
  const saveNotes = () => { const words = cut(notes, 4000); if (words !== (todo.notes || '')) change({ notes: words.trim() ? words : null }); };
  // The one time picker (doc item 4, F5): picked from a 15-minute list or typed as people type it, saved when taken.
  const saveTime = (next) => { if ((next || null) !== (timeWords(todo.planned_time) || null)) change({ planned_time: next || null }); };

  // "After work, today" puts it in After work; any other day from the menu takes it out (the switch below still sets it for a later day).
  const setWhen = (k, how) => change(k ? { ...moveToDay(todo, k), ...(how ? { after_work: Boolean(how.afterWork) } : todo.after_work && k === todayKey ? { after_work: false } : {}) } : { ...moveToSomeday(todo), after_work: false });
  const setDue = (k) => change({ due_on: k });
  const lists = todoLists.filter((l) => !l.finished_at || l.id === todo.list_id);
  const headings = todoHeadings.filter((h) => h.list_id === todo.list_id);
  const day = todo.planned_on && todo.planned_on < todayKey ? todayKey : todo.planned_on;
  const done = Boolean(todo.done_at);

  return (
    <SlidePanel
      open={Boolean(live)}
      onClose={onClose}
      title="To-do"
      footer={(
        <div className="cc-panel-foot">
          <TextLink onClick={() => { onClose(); actions.remove(todo); }}>Delete</TextLink>
          <Button variant="primary" className="ds-panel-go" onClick={() => { onClose(); if (done) actions.untick(todo); else actions.tick(todo); }}>{done ? 'Mark as not done' : 'Mark as done'}</Button>
        </div>
      )}
    >
      <p className="cc-todo-when">{done ? `Done ${doneWords(todo, todayKey)}` : overdueWords(todo, todayKey) || plannedWords({ ...todo, planned_on: day }, todayKey) || 'Someday'}</p>
      <div className="cc-field">
        <TextBox lines="one" label="To-do" value={title} maxLength={300} onChange={(v) => { setTitle(v); setProblem(null); }} onBlur={saveTitle} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }} />
        {problem && <p className="cc-problem" role="alert">{problem}</p>}
      </div>
      {/* Follow-up 18: four priorities, Todoist's flags in greys and black (Important was priority 1). */}
      <div className="cc-field cc-todo-prio" role="group" aria-labelledby="cc-todo-prio-l">
        <span className="cc-field-label" id="cc-todo-prio-l">Priority</span>
        <div className="cc-qa-choices">
          {PRIORITIES.map((n) => (
            <button key={n} type="button" className="ds-answer cc-qa-choice" aria-pressed={priorityOf(todo) === n} data-choice={`p${n}`} onClick={() => { if (priorityOf(todo) !== n) change(priorityPatch(n)); }}>
              <PriorityFlag priority={n} /><span>{priorityWords(n)}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="cc-field cc-two cc-todo-two">
        <DayChoice label="When I’ll do it" suggest afterWork={Boolean(todo.after_work)} value={day} noneLabel="Someday" picking={picking === 'when'} onPick={(on) => setPicking(on ? 'when' : null)} onChange={setWhen} />
        <DayChoice label="Deadline" value={todo.due_on} noneLabel="No deadline" picking={picking === 'due'} onPick={(on) => setPicking(on ? 'due' : null)} onChange={setDue} />
      </div>
      {picking && (
        <div className="cc-field">
          <DatePicker
            label={picking === 'when' ? 'Which day will you do it?' : 'Which day is the deadline?'}
            value={(picking === 'when' ? day : todo.due_on) || ''}
            format={(k) => dayWords(k, todayKey)}
            onChange={(k) => { const set = picking === 'when' ? setWhen : setDue; setPicking(null); set(k); }}
          />
        </div>
      )}
      {todo.planned_on && (
        <>
          <div className="cc-field"><TimePick label="Time" optional value={timeWords(todo.planned_time)} onChange={saveTime} /></div>
          <div className="cc-field cc-todo-switch"><SwitchRow label="After work" note="It sits apart from your working day." checked={Boolean(todo.after_work)} onChange={(on) => change({ after_work: on })} /></div>
        </>
      )}

      <div className="cc-field">
        <Dropdown label="List" options={[{ value: NONE, label: 'No list' }, ...lists.map((l) => ({ value: l.id, label: l.name }))]} value={todo.list_id || NONE} onChange={(v) => change({ list_id: v === NONE ? null : v, heading_id: null })} />
      </div>
      {headings.length > 0 && (
        <div className="cc-field">
          <Dropdown label="Heading" options={[{ value: NONE, label: 'No heading' }, ...headings.map((h) => ({ value: h.id, label: h.name }))]} value={headings.some((h) => h.id === todo.heading_id) ? todo.heading_id : NONE} onChange={(v) => change({ heading_id: v === NONE ? null : v })} />
        </div>
      )}
      <div className="cc-field">
        {/* A client or a lead (follow-up 18: "search your clients and leads"). */}
        <Dropdown
          label="Client"
          search="Search clients and leads"
          options={[{ value: NONE, label: 'No client' }, ...[...(pickClients || clients)].sort((a, b) => a.name.localeCompare(b.name)).map((c) => ({ value: c.id, label: c.name })),
            ...[...leads].filter((l) => !l.won_at && !l.lost_at && !l.merged_into).sort((a, b) => a.name.localeCompare(b.name)).map((l) => ({ value: `lead:${l.id}`, label: `${l.name} (lead)` }))]}
          value={clients.some((c) => c.id === todo.profile_id) ? todo.profile_id : todo.lead_id && leads.some((l) => l.id === todo.lead_id) ? `lead:${todo.lead_id}` : NONE}
          onChange={(v) => change(v === NONE ? { profile_id: null, lead_id: null } : v.startsWith('lead:') ? { profile_id: null, lead_id: v.slice(5) } : { profile_id: v, lead_id: null })}
        />
      </div>

      <div className="cc-field cc-todo-est">
        {/* One drop-down in the controls family, 40px high (44px on a phone; follow-up 5, item 12): the five answer rows
            took the panel's height once the estimates were full words. Every 15 minutes from 15 minutes to 8 hours, in
            order; "No estimate" takes it off. */}
        <Dropdown
          label="How long will it take?"
          className="cc-todo-est-dd"
          options={estimateOptions()}
          value={todo.minutes == null ? NO_ESTIMATE : String(todo.minutes)}
          onChange={(v) => change({ minutes: v === NO_ESTIMATE ? null : Number(v) })}
        />
      </div>

      <div className="cc-field">
        <Dropdown
          label="Repeats"
          options={repeatChoices(todo.repeat_rule, todo.planned_on).map((r) => ({ value: r.value, label: r.label }))}
          value={repeatValue(todo.repeat_rule)}
          onChange={(v) => {
            const rule = repeatChoices(todo.repeat_rule, todo.planned_on).find((r) => r.value === v)?.rule || null;
            // A repeat needs a day to count from: one with none starts today.
            change(rule && !todo.planned_on ? { ...moveToDay(todo, todayKey), repeat_rule: rule } : { repeat_rule: rule });
          }}
        />
      </div>

      {tags.length > 0 && (
        <div className="cc-field">
          <span className="cc-field-label" id="cc-todo-tags">Tags</span>
          <ChipRow label="Tags" className="cc-chips">
            {tags.map((t) => <Chip key={t.id} pressed={links.some((l) => l.tag_id === t.id)} onClick={() => actions.toggleTag(todo, t)}>{t.name}</Chip>)}
          </ChipRow>
        </div>
      )}

      <Checklist todo={todo} onSave={(checklist, message) => change({ checklist }, message)} />

      <div className="cc-field cc-todo-notes">
        <TextBox label="Notes" placeholder="Anything to remember" value={notes} maxLength={4000} onChange={setNotes} onBlur={saveNotes} />
      </div>

      {/* A to-do made from a forwarded email (run 4; M11's "A to-do from a forwarded email"): the email it came from, which
          opens when it is on a timeline too. The email's own attachments aren't kept (052 has nowhere for them). */}
      {todoEmailLine(todo, emails) && (
        <section className="cc-todo-sec" aria-label="Attachments">
          <div className="cc-todo-sechead"><h3 className="cc-todo-h">Attachments</h3></div>
          <div className="cc-todo-linked">
            {todoEmailLine(todo, emails).email
              ? <button type="button" className="cc-table-name" onClick={() => setMail(todoEmailLine(todo, emails).email)}>{todoEmailLine(todo, emails).title}</button>
              : <b>{todoEmailLine(todo, emails).title}</b>}
            <small>{todoEmailLine(todo, emails).small}</small>
          </div>
        </section>
      )}

      {todo.from_email_sender && (
        <section className="cc-todo-sec" aria-label="Linked to">
          <div className="cc-todo-sechead"><h3 className="cc-todo-h">Linked to</h3></div>
          <div className="cc-todo-linked">
            <b>{todo.from_email_sender}</b>
            <small>Sent you this by email</small>
            {todo.from_email_subject && <span>{todo.from_email_subject}</span>}
            {todo.from_email_at && <small>{whenWords(todo.from_email_at, todayKey)}</small>}
          </div>
        </section>
      )}

      <div className="cc-field cc-todo-remind">
        {/* Follow-up 18: a reminder in the portal only (the bell and a note on screen; follow-up 17: never an email). */}
        <Dropdown
          label="Reminder"
          options={REMINDERS.map((r) => ({ value: r.value, label: r.label }))}
          value={reminderValue(todo)}
          onChange={(v) => change(reminderPatch(todo, v, todayKey))}
        />
        <p className="cc-qa-note">{todo.remind ? 'It shows in your notifications here, never by email.' : 'Reminders show in your notifications here, never by email.'}</p>
      </div>
      {/* "Remove from calendar" goes here once run 3 places to-dos on the calendar. */}
      <Suspense fallback={null}>{mail && <EmailPanel email={mail} onClose={() => setMail(null)} />}</Suspense>
    </SlidePanel>
  );
}

import { useEffect, useRef, useState } from 'react';
import { AddTodoPanel } from './TodoPanels';
import useToolTodo from './useToolTodo';
import { TODO_WHERE } from '../../lib/performance/sprintPage';
import { NONE_OF_THESE } from '../../lib/performance/commitQuestions';
import { needsConnection } from '../../lib/friendlyError';
import { toolTodoDraftKey } from '../../lib/panelDraft';

// The add panel every tool opens for a next step (M10 "Add to-do" with
// its "Where should it go?"; Tim, 13 Nov, 10:42): what needs doing, which
// Strategy it serves, how much it will move it, then This week, Backlog
// or Don’t add it. It saves the to-do itself (useToolTodo) and shows
// "Added to this week" or "Added to your backlog" with Undo.
//
//   <ToolTodoPanel
//     open={open}
//     onClose={() => setOpen(false)}       closed with nothing chosen
//     startText="Ask the chair for 20 minutes"
//     startStrategyId={id}                  optional
//     startWhere="backlog"                  optional: 'week', 'backlog' or 'none'
//     source="get_unstuck"                  todos.source ('other_tool' when left out)
//     sourceId={decisionId}                 the saved item it came from, if any
//     item={act.id}                         optional: which of the tool's next steps this panel is
//                                           for, so one step's draft never shows in another's panel
//     onDone={({ where, id, text, strategyId, impact }) => …}
//     onUndone={({ where, id }) => …}      the toast's Undo was pressed
//     todoIds={[id, …]}                     optional: to-dos the tool made earlier
//     onPlaces={(places) => …}              { id: 'week' | 'backlog' | 'later' | 'gone' }
//     when="2026-12-17"                     optional: the day the tool's step was picked for (FK2): This
//                                           week becomes that day's week, and a day after the sprint
//                                           goes to the Backlog
//   />
//
// todoIds and onPlaces: the tool hears where its earlier to-dos are now
// (useToolTodo's placeOf), each time that changes, so its own lines never
// say "It’s in this week’s sprint." about one that has since been deleted
// or moved. Only places that can be told are given.
//
// onDone runs once the to-do is saved (or waiting to sync), or when "Don’t
// add it" was chosen (where 'none', id null); the panel has closed by then.
// With no sprint running there is no This week, so Backlog and Don’t add
// it are offered. With no Strategy in the plan (a to-do serves a Strategy)
// the panel offers "Add a Strategy" in place and keeps what was typed (B47,
// cycle 5; it used to say "…nothing to add this to." with only Done).

export default function ToolTodoPanel({ open, onClose, startText = '', startStrategyId = null, startWhere, source = 'other_tool', sourceId = null, item = null, onDone, onUndone, todoIds = null, onPlaces, when = null }) {
  const todo = useToolTodo();
  const options = todo.whereOptionsFor(when);
  const onPlacesRef = useRef(onPlaces);
  useEffect(() => { onPlacesRef.current = onPlaces; });
  const { placeOf } = todo;
  const places = {};
  for (const id of todoIds || []) {
    const place = placeOf(id);
    if (place) places[id] = place;
  }
  const placesKey = JSON.stringify(places);
  useEffect(() => {
    const now = JSON.parse(placesKey);
    if (Object.keys(now).length) onPlacesRef.current?.(now);
  }, [placesKey]);
  const start = () => ({
    text: startText || '',
    strategyId: startStrategyId,
    impact: null, // M9: unchosen until the person chooses
    where: options.some((o) => o.value === startWhere) ? startWhere : options[0]?.value === TODO_WHERE.week ? TODO_WHERE.week : TODO_WHERE.backlog,
  });
  const [form, setForm] = useState(start);
  // Each opening starts from what the tool hands over.
  const [was, setWas] = useState(open);
  if (open !== was) {
    setWas(open);
    if (open) setForm(start());
  }
  const busy = useRef(false); // one save per press
  // "This week" chosen before the sprint's rows arrived stays allowed only while it is offered.
  const where = options.some((o) => o.value === form.where) ? form.where : options[0]?.value === TODO_WHERE.week ? TODO_WHERE.week : TODO_WHERE.backlog;
  // With no Strategy yet the panel stays open on what was typed and offers "Add a Strategy" in place (B47, cycle 5):
  // the Team check's commit was lost behind "…nothing to add this to." and Done.
  const notice = !todo.ready && !todo.loading ? [needsConnection('Adding a to-do')] : null;

  const done = async (f) => {
    if (busy.current) return;
    const text = f.text.trim();
    if (f.where === TODO_WHERE.none) {
      onClose?.();
      onDone?.({ where: TODO_WHERE.none, id: null, text, strategyId: f.strategyId, impact: f.impact });
      return;
    }
    busy.current = true;
    // The Strategy is optional (B378 follow-on (c), NEXT.md 10 Dec 02:22 answer 6c): with none (nothing picked, or None of
    // these) the to-do is a step of the person's own, kept on its day with no Strategy (134), or in the Backlog with no
    // day when Backlog was chosen.
    const strategyId = f.strategyId && f.strategyId !== NONE_OF_THESE && todo.strategies.some((x) => x.value === f.strategyId) ? f.strategyId : null;
    const saved = await todo.add({ text, strategyId, impact: strategyId ? f.impact : 2, where: f.where, source, sourceId, onUndone, when, own: !strategyId, noDay: !strategyId && f.where === TODO_WHERE.backlog });
    busy.current = false;
    if (!saved) return;
    onClose?.();
    onDone?.({ ...saved, text, strategyId, impact: f.impact });
  };

  return (
    <AddTodoPanel
      open={open}
      onClose={onClose}
      // Never pre-picked (B378 follow-on (c), NEXT.md 10 Dec 02:22 answer 6c, over M9 and M10's first Strategy).
      form={{ ...form, where }}
      strategyOptional
      onFormChange={setForm}
      strategies={todo.strategies}
      where={options}
      notice={notice}
      onAddStrategy={todo.ready && !todo.canAdd ? todo.addStrategy : null}
      onAdd={done}
      // Closed without adding, what was typed is offered again next time (tidy pass item 3).
      draftKey={toolTodoDraftKey(source, sourceId, item)}
    />
  );
}

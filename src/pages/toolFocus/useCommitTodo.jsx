import { useContext, useRef } from 'react';
import { AuthContext } from '../../context/AuthContext';
import { Checkbox, Dropdown, useToolTodo } from '../../components/design';
import { TODO_WHERE } from '../../lib/performance/sprintPage';
import { COMMIT_STRATEGY, commitTodo } from '../../lib/performance/commitQuestions';
import { commitStillThere, keepCommit, readCommit } from '../../lib/performance/commitKept';
import { newId, waitingFor } from '../../lib/syncQueue';
import { COMMIT_SOURCE, TICK_LABEL, cleanTodo, commitOf, commitStep, wantsTodo } from '../../lib/draft6Tools/commitTodo';

// The commit to-do of the Meeting planner, Pre-mortem, Pressure plan and the peak review (B92) (NEXT.md 19:25 item 2; the rules in
// src/lib/draft6Tools/commitTodo.js). Saved only through the one shared way (useToolTodo: the sprint page's device
// copy and the offline queue), its id kept with the plan's answers (`todo`) and on the device (commitKept), so a
// reopened plan edits or moves the same to-do and never makes a second.
//
//   tool        'meeting', 'premortem' or 'pressure'
//   answers     the tool's answers (`todo` holds the kept to-do)
//   set         (patch) => the tool's answers changed
//   decisionId  the plan's own id (the to-do's source_id)
//   keyName     the device's name for the kept to-do, when one id has several commits (default `${tool}:${decisionId}`)
//   tickLabel   the tick's words (default "Add to my to-dos"; the inside Health Check's next step says "Add it to my week")
// Gives { tick, onNext }: `tick` goes under the commit step's answer, `onNext` is that step's onNext.
export default function useCommitTodo({ tool, answers, set, decisionId, keyName = null, tickLabel = TICK_LABEL }) {
  const userId = useContext(AuthContext)?.user?.id || null;
  const todos = useToolTodo();
  const busy = useRef(false); // one to-do per press (item 58)
  const answersRef = useRef(answers);
  answersRef.current = answers;
  const kept = cleanTodo(answers.todo);
  const { date } = commitOf(tool, answers);
  const ticked = wantsTodo(kept, date);
  const strategyId = kept?.strategyId && todos.strategies.some((s) => s.value === kept.strategyId) ? kept.strategyId : todos.strategies[0]?.value || null;
  // A tool with several commits under one id (a peak moment's reviews, one a day it comes round) names its own.
  const commitName = keyName || `${tool}:${decisionId}`;

  const keep = (patch) => set({ todo: { ...(cleanTodo(answersRef.current.todo) || {}), ...patch } });

  const tick = todos.canAdd ? (
    <div className="d6-commit-todo">
      <Checkbox checked={ticked} onChange={(add) => keep({ add })}>{tickLabel}</Checkbox>
      {ticked && todos.strategies.length > 1 && (
        <Dropdown label={COMMIT_STRATEGY} options={todos.strategies} value={strategyId} onChange={(v) => keep({ strategyId: v })} />
      )}
    </div>
  ) : null;

  const onNext = async () => {
    if (busy.current || !todos.canAdd || !todos.ready) return;
    const a = answersRef.current;
    const now = commitOf(tool, a);
    const had0 = cleanTodo(a.todo);
    const add = wantsTodo(had0, now.date);
    const t = commitTodo(now.text, had0?.strategyId || strategyId, todos.strategies);
    // The to-do it made: the plan's answers, else this device's copy (a reload before the plan was saved).
    const device = readCommit(userId, commitName);
    const had = had0?.id ? had0 : device ? { ...(had0 || {}), ...device, date: had0?.date || '', time: had0?.time || '', week: had0?.week ?? null } : had0;
    const waiting = Boolean(had?.id && waitingFor(userId, 'todos', had.id));
    const live = commitStillThere(todos.rows, had, { waiting });
    const row = had?.id ? (todos.rows || []).find((r) => r.id === had.id) || null : null;
    const step = commitStep({ wanted: t ? { ...t, date: now.date, time: now.time } : null, add, had, live, row, target: todos.weekFor(now.date) });
    if (step.kind === 'none') return;
    busy.current = true;
    try {
      if (step.kind === 'remove') {
        await todos.remove(had.id, { onUndo: () => set({ todo: { ...had, add: true } }) });
        set({ todo: { add: false, id: null, text: '', strategyId: had.strategyId, date: '', week: null } });
        return;
      }
      if (step.kind === 'edit') {
        let gone = false;
        if (step.words) gone = await todos.edit(had.id, t);
        if (!gone) {
          const week = step.move ? todos.moveFor(had.id, now.date) : had.week;
          if (step.when) todos.setWhen(had.id, { on: now.date, time: now.time });
          keep({ id: had.id, text: t.text, strategyId: t.strategyId, date: now.date, time: now.time, week: week ?? null });
          keepCommit(userId, commitName, { id: had.id, text: t.text, strategyId: t.strategyId });
          return;
        }
        // Deleted since on another device: a new one is made (F3).
      }
      const id = newId();
      const week = todos.weekFor(now.date);
      // Kept before it is sent, so a quick Save my plan carries its id.
      keep({ add: true, id, text: t.text, strategyId: t.strategyId, date: now.date, time: now.time, week: week ?? null });
      keepCommit(userId, commitName, { id, text: t.text, strategyId: t.strategyId });
      const made = await todos.add({
        id,
        text: t.text,
        strategyId: t.strategyId,
        where: TODO_WHERE.week,
        when: now.date,
        time: now.time || null,
        source: COMMIT_SOURCE[tool],
        sourceId: decisionId,
        onUndone: () => keep({ add: false, id: null, week: null }),
      });
      if (!made) keep({ id: null, week: null });
    } finally {
      busy.current = false;
    }
  };

  return { tick, onNext };
}

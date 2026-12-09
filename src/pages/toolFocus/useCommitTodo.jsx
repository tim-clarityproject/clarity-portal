import { useContext, useRef, useState } from 'react';
import { AuthContext } from '../../context/AuthContext';
import { Checkbox, ErrorMessage, useToolTodo } from '../../components/design';
import CommitStrategyPick from './CommitStrategyPick';
import { TODO_WHERE } from '../../lib/performance/sprintPage';
import { commitTodo } from '../../lib/performance/commitQuestions';
import { commitStillThere, keepCommit, readCommit } from '../../lib/performance/commitKept';
import { newId, waitingFor } from '../../lib/syncQueue';
import { STRATEGY_TO_CARRY_ON, commitStrategyMissing, commitStrategyOf, COMMIT_SOURCE, TICK_LABEL, cleanTodo, commitOf, commitStep, wantsTodo } from '../../lib/draft6Tools/commitTodo';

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
// The Strategy is never picked for the person, in any tool (B272, cycle 26 for the Time audit; everywhere since cycle 28,
// NEXT.md 9 Dec 17:22 answer 10): with several Strategies the one shared picker (CommitStrategyPick) starts on
// "Choose a Strategy", and the step says "Choose a Strategy to carry on." until one is picked or the tick is taken off.
// One Strategy is still the one (no picker shows).
// Gives { tick, onNext, check, problem }: `tick` goes under the commit step's answer, `onNext` is that step's onNext
// (it answers { added: true } when it made a new to-do, whose own toast then says so; B333);
// a GuidedTool step adds `problem` to its own check (`check: () => mine(a) || commit.problem`), and a tool with its
// own Next calls `check()`, which answers true, and shows the mistake under the picker, while the Strategy is missing.
export default function useCommitTodo({ tool, answers, set, decisionId, keyName = null, tickLabel = TICK_LABEL }) {
  const choose = true;
  const userId = useContext(AuthContext)?.user?.id || null;
  const todos = useToolTodo();
  const busy = useRef(false); // one to-do per press (item 58)
  const answersRef = useRef(answers);
  answersRef.current = answers;
  const kept = cleanTodo(answers.todo);
  const { date } = commitOf(tool, answers);
  const ticked = wantsTodo(kept, date);
  const strategyId = commitStrategyOf(kept?.strategyId, todos.strategies, choose);
  const [strategyError, setStrategyError] = useState('');
  const strategyMissing = commitStrategyMissing({ choose, canAdd: todos.canAdd, ticked, strategies: todos.strategies, strategyId });
  // A tool with several commits under one id (a peak moment's reviews, one a day it comes round) names its own.
  const commitName = keyName || `${tool}:${decisionId}`;

  const keep = (patch) => set({ todo: { ...(cleanTodo(answersRef.current.todo) || {}), ...patch } });

  // The picker shows only while ticked, so a pick keeps the tick too: a kept to-do with neither is dropped by cleanTodo,
  // and a Strategy picked before the tick was ever touched was lost (cycle 26, found walking B272).
  const tick = todos.canAdd ? (
    <div className="d6-commit-todo">
      <Checkbox checked={ticked} onChange={(add) => keep({ add })}>{tickLabel}</Checkbox>
      {ticked && (
        <CommitStrategyPick strategies={todos.strategies} value={strategyId} onChange={(v) => { setStrategyError(''); keep({ add: true, strategyId: v }); }} />
      )}
      {ticked && strategyError && strategyMissing && <ErrorMessage>{strategyError}</ErrorMessage>}
    </div>
  ) : null;

  const check = () => {
    if (!strategyMissing) return false;
    setStrategyError(STRATEGY_TO_CARRY_ON);
    return true;
  };

  const onNext = async () => {
    if (busy.current || !todos.canAdd || !todos.ready) return;
    if (strategyMissing) return;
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
      return { added: Boolean(made) };
    } finally {
      busy.current = false;
    }
  };

  return { tick, onNext, check, problem: strategyMissing ? STRATEGY_TO_CARRY_ON : null };
}

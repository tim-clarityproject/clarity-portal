import { useContext, useRef } from 'react';
import { AuthContext } from '../../context/AuthContext';
import { Checkbox, useToolTodo } from '../../components/design';
import CommitStrategyPick from './CommitStrategyPick';
import { TODO_WHERE } from '../../lib/performance/sprintPage';
import { commitStillThere, keepCommit, readCommit } from '../../lib/performance/commitKept';
import { newId, waitingFor } from '../../lib/syncQueue';
import { commitStrategyOf, commitTodoOf, COMMIT_SOURCE, TICK_LABEL, cleanTodo, commitOf, commitStep, pickValue, wantsTodo } from '../../lib/draft6Tools/commitTodo';
import { NONE_OF_THESE } from '../../lib/performance/commitQuestions';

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
// "Choose a Strategy". One Strategy is still the one (no picker shows), as Get unstuck's.
// B378 (cycle 31; NEXT.md 9 Dec 22:22 rule 9 point 3, 22:41 point 3, 23:22): the Strategy is optional. "None of these"
// is offered, and nothing picked is the same: the step is kept as a to-do with no Strategy on its own day (134; useToolTodo's
// `own`), as Get unstuck files one. Nothing ever holds the commit for a Strategy: `check()` answers false, `problem` null.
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
  // A tool with several commits under one id (a peak moment's reviews, one a day it comes round) names its own.
  const commitName = keyName || `${tool}:${decisionId}`;

  const keep = (patch) => set({ todo: { ...(cleanTodo(answersRef.current.todo) || {}), ...patch } });

  // The picker shows only while ticked, so a pick keeps the tick too: a kept to-do with neither is dropped by cleanTodo,
  // and a Strategy picked before the tick was ever touched was lost (cycle 26, found walking B272).
  // B487 (NEXT.md 10 Dec 17:22 answer 3): the tick shows with no Strategy too (no plan, or a plan with none), with no
  // picker, and the step is filed on its day (`own`). It used to wait for a Strategy, so a no-plan person's step was
  // promised on the summary and never saved.
  const tick = todos.canFile ? (
    <div className="d6-commit-todo">
      <Checkbox checked={ticked} onChange={(add) => keep({ add })}>{tickLabel}</Checkbox>
      {ticked && (
        <CommitStrategyPick none strategies={todos.strategies} value={pickValue(kept?.strategyId, strategyId)} onChange={(v) => keep({ add: true, strategyId: v })} />
      )}
    </div>
  ) : null;

  // B378: a Strategy is never needed to carry on.
  const check = () => false;

  const onNext = async () => {
    if (busy.current || !todos.canFile) return;
    const a = answersRef.current;
    const now = commitOf(tool, a);
    const had0 = cleanTodo(a.todo);
    const add = wantsTodo(had0, now.date);
    const picked = had0?.strategyId === NONE_OF_THESE ? NONE_OF_THESE : null; // kept as picked, so it still reads None of these
    const t = commitTodoOf(now.text, commitStrategyOf(had0?.strategyId, todos.strategies, choose), todos.strategies);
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
          // With no Strategy it leaves the sprint's weeks (its day kept); with one it goes to its day's week (B378).
          const week = step.move ? todos.moveFor(had.id, now.date, { toWeek: step.move.week != null }) : had.week;
          if (step.move && !t.strategyId && !step.when) todos.setWhen(had.id, { on: now.date, time: now.time });
          if (step.when) todos.setWhen(had.id, { on: now.date, time: now.time });
          keep({ id: had.id, text: t.text, strategyId: t.strategyId || picked, date: now.date, time: now.time, week: week ?? null });
          keepCommit(userId, commitName, { id: had.id, text: t.text, strategyId: t.strategyId });
          return;
        }
        // Deleted since on another device: a new one is made (F3).
      }
      const id = newId();
      const week = t.strategyId ? todos.weekFor(now.date) : null;
      // Kept before it is sent, so a quick Save my plan carries its id.
      keep({ add: true, id, text: t.text, strategyId: t.strategyId || picked, date: now.date, time: now.time, week: week ?? null });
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
        // No Strategy (nothing picked, or None of these): kept on its day as a step of the person's own (134).
        own: !t.strategyId,
      });
      if (!made) keep({ id: null, week: null });
      return { added: Boolean(made) };
    } finally {
      busy.current = false;
    }
  };

  return { tick, onNext, check, problem: null };
}

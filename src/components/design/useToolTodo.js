import { useCallback, useContext, useMemo } from 'react';
import { AuthContext } from '../../context/AuthContext';
import { useToast } from './toastContext';
import { useSprintPage } from '../../lib/performance/hooks';
import { addStrategyInPlace, editCommitTodo, moveTodo, saveTodo, setTodoDeleted, setTodoText, setTodoWhen } from '../../lib/performance/api';
import { withCommitEdited } from '../../lib/performance/commitKept';
import { localToday } from '../../lib/performance/rows';
import { TODO_WHERE, newTodoRow, sprintPageView, todoPlaceNow, todoWeekForDay, todoWhereOptions, todoWhereOptionsForDay, todoWhereToast, withTodoMoved } from '../../lib/performance/sprintPage';
import { newId, waitingToSend } from '../../lib/syncQueue';
import { friendlyError } from '../../lib/friendlyError';
import { ownDayToast } from '../../lib/performance/commitQuestions';
import { dayKeyWords } from '../../lib/time/words';
import { supabase } from '../../lib/supabase';

// A to-do added from a tool (Get unstuck, the Team performance check, the
// Emotional wash; Tim, 13 Nov, 10:42): This week, Backlog or Don’t add it.
// One way to save for every tool: the sprint page's own copy on the
// device (so the sprint page and Home show it at once, offline too) and
// the offline queue, like every other to-do. ToolTodoPanel uses it; a
// tool that asks "Where should it go?" inside its own step (TodoWhere)
// can call `add` itself.
//
//   running       a sprint is running, so "This week" can be offered
//   strategies    [{ value, label }]: the running sprint's, else the plan's
//   canAdd        there is a Strategy for a to-do to serve
//   ownOnly       the rows are here and there is no Strategy (no plan, or a plan with none): every step a tool files
//                 goes on its picked day and time as a step of the person's own (`own`; B487, NEXT.md 10 Dec 17:22
//                 answer 3, B161 and B378), never dropped. "Add a Strategy" stays an optional link.
//   canFile       a step can be filed now (the rows are here): with a Strategy into the sprint, without one on its day
//   addStrategy(name)  "Add a Strategy" in place when there is none (B47): saved to the plan (or a plan still
//                 being built), and offered at once; resolves { value, label } or null
//   ready         the person's rows are here (the device's copy, or loaded)
//   whereOptions  the choices for "Where should it go?" (no This week with
//                 no sprint running)
//   startWhere    'week' while a sprint runs, otherwise 'backlog'
//   add({ text, strategyId, impact, where, source, sourceId, when, time })
//                 `time`, its time if the person gave one ('HH:MM'); the day and
//                 time stay on the to-do (planned_on, planned_time; 107, R3).
//                 `when`, the day the person picked for the step ('YYYY-MM-DD',
//                 FK2): "This week" then means that day's week of the sprint,
//                 and a day after the sprint's last week waits in the Backlog
//                 (todoWeekForDay). Client to-dos keep no day of their own yet
//                 (FK1), so the week is where the day is kept.
//                 resolves { where, id, week } once saved or queued ('none' saves
//                 nothing and has no id), or null when it didn't save (a
//                 calm error has been shown). It shows the toast itself
//                 ("Added to this week" or "Added to your backlog", with
//                 Undo) unless `quiet` is set. `onUndone({ where, id })`
//                 runs when that Undo is pressed.
//                 `own`: a step of the person's own day with no Strategy (B161, B162: "None of these", or
//                 no plan; 134): no sprint or week, on `when` (today when none or passed); resolves
//                 { where: 'day', id, day }, its toast "Added to today." or "Added to Thu 10 Dec.".
//   follow(id, text)  a to-do follows its next step's words until it is
//                 ticked (Phase 8a follow-up, step 4); a done or deleted
//                 one, or one this device doesn't hold, is left alone
//   remove(id, { onUndo })  takes a to-do away when the next step it came
//                 from goes (an option un-chosen), with "Deleted" and Undo;
//                 Undo brings it back and calls onUndo
//   placeOf(id)   where a to-do a tool made earlier is now: 'week',
//                 'backlog', 'later' (a later week) or 'gone' (deleted,
//                 done in an earlier week, its sprint over); null while it
//                 can't be told (the rows aren't here yet, or a save is
//                 still waiting to be sent, so the rows may be behind)
// For a tool whose last step is its commit, what and when (the Meeting
// planner, Pre-mortem and Pressure plan; NEXT.md 19:25 item 2), as the plan
// tools keep theirs (commitKept.js):
//   rows          the sprint's to-dos and the Backlog as loaded (undefined
//                 until they are), for commitStillThere
//   weekFor(when) the week `add` would put a to-do for that day in, or null
//                 for the Backlog
//   moveFor(id, when)  moves a to-do the tool made to that day's week (or
//                 the Backlog), as the sprint page's Move does
//   setWhen(id, { on, time })  a commit's new day or time on its to-do (107)
//   edit(id, { text, strategyId })  its words and Strategy only
//                 (editCommitTodo); resolves true when it has gone
const SAVE_ERROR = 'That didn’t save. Check your connection and try again.';

export default function useToolTodo() {
  const userId = useContext(AuthContext)?.user?.id || null;
  const toast = useToast();
  const { data, loading, setData } = useSprintPage(userId);
  const today = localToday();
  const view = useMemo(() => (data ? sprintPageView(data, { today }) : null), [data, today]);
  const running = view?.state === 'running';
  const sprintId = running ? view.sprintId : null;
  const week = running ? view.current : null;
  const rows = data?.strategies?.length ? data.strategies : data?.planStrategies;
  const strategies = useMemo(() => (rows || []).map((s) => ({ value: s.id, label: s.name })), [rows]);
  const whereOptions = useMemo(() => todoWhereOptions({ running }), [running]);

  // The week a to-do for this day goes into, or null for the Backlog: "This week" needs a running sprint, a picked
  // day its own week, and a day after the sprint the Backlog (FK2).
  const weekFor = useCallback((when, where = TODO_WHERE.week) => {
    const forDay = where === TODO_WHERE.week ? todoWeekForDay(view, when) : null;
    if (where !== TODO_WHERE.week || !sprintId || forDay?.after) return null;
    return forDay?.week ?? week;
  }, [view, sprintId, week]);

  // A step of the person's own day with no Strategy (B161, B162: "None of these", or no plan at all; 134): no sprint
  // and no week, kept on its day (planned_on, 107; today when no day was picked), so Home and that day's Daily plan show
  // it. Its toast says the day: "Added to today." or "Added to Thu 10 Dec.".
  // noDay (a tool's panel with Backlog chosen and no Strategy; B378 (c)): in the Backlog with no day.
  const addOwn = useCallback(async ({ id: givenId = null, text, impact = 2, source = 'other_tool', sourceId = null, when = null, time = null, quiet = false, onUndone, dayWords = null, noDay = false }) => {
    if (!userId || !String(text || '').trim()) return null;
    const id = givenId || newId();
    const day = noDay ? null : /^\d{4}-\d{2}-\d{2}$/.test(String(when || '')) && when >= today ? when : today;
    const row = newTodoRow({ id, text, strategyId: null, impact, week: null, sprintId: null, today, source, sourceId, plannedOn: day, plannedTime: time });
    setData((d) => (d ? { ...d, backlogTodos: [...(d.backlogTodos || []), row] } : d));
    try {
      await saveTodo(userId, { id, strategyId: null, text: row.text, impact: row.impact, sprintId: null, week: null, createdOn: today, source, sourceId, plannedOn: day, plannedTime: row.planned_time });
    } catch (e) {
      setData((d) => (d ? { ...d, backlogTodos: (d.backlogTodos || []).filter((t) => t.id !== id) } : d));
      toast.error(friendlyError(e, SAVE_ERROR));
      return null;
    }
    if (!quiet) {
      toast.saved({
        message: day ? ownDayToast(day, today, dayWords || ((k) => dayKeyWords(k, { year: true, today }))) : todoWhereToast(TODO_WHERE.backlog),
        onUndo: () => {
          setData((d) => (d ? { ...d, backlogTodos: (d.backlogTodos || []).filter((t) => t.id !== id) } : d));
          setTodoDeleted(userId, id, new Date().toISOString()).catch(() => null);
          onUndone?.({ where: 'day', id });
        },
      });
    }
    return day ? { where: 'day', id, day, week: null, later: false } : { where: TODO_WHERE.backlog, id, week: null, later: false };
  }, [userId, today, setData, toast]);

  const add = useCallback(async ({ id: givenId = null, text, strategyId, impact = 2, where, source = 'other_tool', sourceId = null, quiet = false, onUndone, when = null, time = null, own = false, noDay = false }) => {
    if (where === TODO_WHERE.none && !own) return { where: TODO_WHERE.none, id: null };
    if (own) return addOwn({ id: givenId, text, impact, source, sourceId, when, time, quiet, onUndone, noDay });
    if (!userId || !strategyId || !String(text || '').trim()) return null;
    const intoWeek = weekFor(when, where);
    const to = intoWeek == null ? TODO_WHERE.backlog : TODO_WHERE.week;
    const id = givenId || newId();
    // The day the person picked (and its time, if they gave one) stays on the to-do (107; R3).
    const plannedOn = /^\d{4}-\d{2}-\d{2}$/.test(String(when || '')) ? when : null;
    const row = newTodoRow({ id, text, strategyId, impact, week: intoWeek, sprintId, today, source, sourceId, plannedOn, plannedTime: time });
    // A later week's to-do sits in the page's rows as every to-do does (todos holds the sprint's weeks).
    const list = to === TODO_WHERE.week ? 'todos' : 'backlogTodos';
    const put = () => setData((d) => (d ? { ...d, [list]: [...(d[list] || []), row] } : d));
    const take = () => setData((d) => (d ? { ...d, [list]: (d[list] || []).filter((t) => t.id !== id) } : d));
    put();
    try {
      await saveTodo(userId, { id, strategyId, text: row.text, impact: row.impact, sprintId: row.sprint_id, week: row.planned_week, createdOn: today, source, sourceId, plannedOn: row.planned_on, plannedTime: row.planned_time });
    } catch (e) {
      take();
      toast.error(friendlyError(e, SAVE_ERROR));
      return null;
    }
    if (!quiet) {
      toast.saved({
        message: todoWhereToast(to, intoWeek, week),
        onUndo: () => {
          take();
          setTodoDeleted(userId, id, new Date().toISOString()).catch(() => null);
          // The tool that asked takes it off its own screen too.
          onUndone?.({ where: to, id });
        },
      });
    }
    return { where: to, id, week: intoWeek, later: intoWeek != null && intoWeek !== week };
  }, [userId, sprintId, week, today, weekFor, setData, toast, addOwn]);

  const rowOf = useCallback((id) => [...(data?.todos || []), ...(data?.backlogTodos || [])].find((t) => t.id === id) || null, [data]);
  // The to-do as it is now: this device's copy, or (when this copy hasn't
  // caught up with one just made) the database's. Null when it can't be told.
  const current = useCallback(async (id) => {
    const here = rowOf(id);
    if (here) return here;
    try {
      const { data: row, error } = await supabase.from('todos').select('id, text, done_on, deleted_at').eq('id', id).eq('user_id', userId).maybeSingle();
      return error ? null : row;
    } catch {
      return null;
    }
  }, [rowOf, userId]);

  const follow = useCallback(async (id, text) => {
    const words = String(text || '').trim();
    if (!userId || !id || !words) return;
    const row = await current(id);
    if (!row || row.done_on || row.deleted_at || row.text === words) return;
    // This copy is changed only when it holds the row: writing back a copy
    // that hasn't caught up would leave the device's shared copy behind.
    if (rowOf(id)) {
      const swap = (list) => (list || []).map((t) => (t.id === id ? { ...t, text: words } : t));
      setData((d) => (d ? { ...d, todos: swap(d.todos), backlogTodos: swap(d.backlogTodos) } : d));
    }
    setTodoText(userId, id, words).catch(() => null);
  }, [userId, current, rowOf, setData]);

  const remove = useCallback(async (id, { onUndo } = {}) => {
    if (!userId || !id) return;
    const row = await current(id);
    // A ticked to-do stays: it was done.
    if (!row || row.deleted_at || row.done_on) return;
    const take = (d) => (d ? { ...d, todos: (d.todos || []).filter((t) => t.id !== id), backlogTodos: (d.backlogTodos || []).filter((t) => t.id !== id) } : d);
    const wasIn = (data?.todos || []).some((t) => t.id === id) ? 'todos' : (data?.backlogTodos || []).some((t) => t.id === id) ? 'backlogTodos' : null;
    if (wasIn) setData(take);
    setTodoDeleted(userId, id, new Date().toISOString()).catch(() => null);
    toast.saved({
      message: 'Deleted',
      onUndo: () => {
        if (wasIn) setData((d) => (d ? { ...d, [wasIn]: [...(d[wasIn] || []), rowOf(id) || row] } : d));
        setTodoDeleted(userId, id, null).catch(() => null);
        onUndo?.();
      },
    });
  }, [userId, data, current, rowOf, setData, toast]);

  // toWeek false (B378, cycle 31): a commit's to-do whose Strategy was taken off leaves the sprint's weeks (its day kept).
  const moveFor = useCallback((id, when, { toWeek = true } = {}) => {
    if (!userId || !id) return null;
    const to = toWeek ? weekFor(when) : null;
    const on = today;
    setData((d) => (d ? { ...d, ...withTodoMoved(d, id, { sprintId, week: to, on }) } : d));
    moveTodo(userId, id, { sprintId, week: to, on }).catch(() => null);
    return to;
  }, [userId, weekFor, sprintId, today, setData]);

  const edit = useCallback(async (id, { text, strategyId }) => {
    if (!userId || !id) return false;
    setData((d) => (d ? { ...d, todos: withCommitEdited(d.todos, id, { text, strategyId }), backlogTodos: withCommitEdited(d.backlogTodos, id, { text, strategyId }) } : d));
    try {
      const r = await editCommitTodo(userId, id, { text, strategyId });
      return r?.status === 'saved' && Array.isArray(r.data) && !r.data.length;
    } catch {
      return false;
    }
  }, [userId, setData]);

  // A commit's new day or time, written on the to-do it made (107; R3), in this copy and the database.
  const setWhen = useCallback((id, { on, time }) => {
    if (!userId || !id) return;
    const day = on || null;
    const swap = (list) => (list || []).map((t) => (t.id === id ? { ...t, planned_on: day, planned_time: day && time ? time : null } : t));
    setData((d) => (d ? { ...d, todos: swap(d.todos), backlogTodos: swap(d.backlogTodos) } : d));
    setTodoWhen(userId, id, { on: day, time }).catch(() => null);
  }, [userId, setData]);

  // "Add a Strategy" in place (B47, cycle 5): with none yet, the person adds one where they are; the to-do they typed
  // stays in its panel. Resolves the new Strategy as { value, label }, or null when it didn't save (said in a toast).
  const addStrategy = useCallback(async (name) => {
    if (!userId) return null;
    try {
      const { plan, strategy } = await addStrategyInPlace(userId, name);
      setData((d) => {
        if (!d) return d;
        const sameSprintPlan = d.sprint && d.sprint.plan_id === plan.id;
        return sameSprintPlan
          ? { ...d, strategies: [...(d.strategies || []), strategy] }
          : { ...d, plan: d.plan || plan, planStrategies: [...(d.planStrategies || []), strategy] };
      });
      return { value: strategy.id, label: strategy.name };
    } catch (e) {
      toast.error(friendlyError(e, SAVE_ERROR));
      return null;
    }
  }, [userId, setData, toast]);

  const todoRows = useMemo(() => (Array.isArray(data?.todos) ? [...data.todos, ...(data.backlogTodos || [])] : undefined), [data]);

  const placeOf = useCallback((id) => {
    if (!view || !id || waitingToSend(userId)) return null;
    return todoPlaceNow(view, id);
  }, [view, userId]);

  return {
    running,
    placeOf,
    follow,
    remove,
    strategies,
    canAdd: strategies.length > 0,
    ownOnly: Boolean(data) && strategies.length === 0,
    canFile: Boolean(data),
    ready: Boolean(data),
    loading,
    whereOptions,
    /** "Where should it go?" for a step with a picked day (FK2). */
    whereOptionsFor: (when) => (when ? todoWhereOptionsForDay(view, when) : whereOptions),
    startWhere: running ? TODO_WHERE.week : TODO_WHERE.backlog,
    /** This week's number in the running sprint (null with none), so a tool can tell a later week's to-do (FK2). */
    currentWeek: week,
    add,
    addStrategy,
    rows: todoRows,
    weekFor,
    moveFor,
    edit,
    setWhen,
  };
}

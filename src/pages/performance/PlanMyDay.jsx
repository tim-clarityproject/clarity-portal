import { useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { AuthContext } from '../../context/AuthContext';
import DesignHeader from '../../components/DesignHeader';
import {
  AddLink,
  CardHead,
  QuickAdd,
  RecentLink,
  Dropdown,
  ErrorMessage,
  Button,
  Choice,
  Collapsible,
  GuidedSummary,
  GuidedTool,
  InlineChoice,
  useSleepTarget,
  Counter,
  Loading,
  MultiChoice,
  NotePanel,
  PageHeader,
  Stat,
  TermInfo,
  TextBox,
  WhoSees,
  clearGuideDraft,
  useToast,
  LoadError,
  PausedGate,
  TravelDayPanel,
  TimePick,
  clockText,
} from '../../components/design';
import { PERFORMANCE_SCORE_EXPLAIN } from '../../lib/performance/scoreExplain';
import { useCachedLoad } from '../../lib/pageCache';
import { clearDraft, useDraft } from '../../lib/drafts';
import { friendlyError } from '../../lib/friendlyError';
import { keepForLater, newId, saveOrQueue, useQueueState, useSuperseded } from '../../lib/syncQueue';
import { useSendWaiting } from '../../lib/sendWaiting';
import { createDayPlan, dayPlanAnswersOp, loadDayPlan, loadDayPlanRow, readDayPlanTodos, saveTodo, setTodoDeleted, setTodoWhen } from '../../lib/performance/api';
import { useLatestWhenSuperseded } from '../../lib/performance/hooks';
import { dayLimitRefused, dayTodoCap, fitDayTodos, learnDayTodoCap, readDayChoices, refreshDayChoices, saveDayChoices, subscribeDayChoices } from '../../lib/performance/dayPlanHabits';
import { lastNightThoughts, refreshWindDown, windDownTodoSource } from '../../lib/performance/windDownStore';
import {
  DAY_TEXT_MAX,
  GRATITUDE_EXAMPLE,
  MAX_DAY_STRATEGIES,
  HABIT_LABEL,
  sleepStart,
  MOST_IMPORTANT,
  OWN_TODO_BOX,
  TIME_LABEL,
  RECOVERY_DAY_LINE,
  RESPONSE_NEEDED,
  RISK_QUESTION,
  SLEEP_MAX_HOURS,
  SLEEP_QUALITY_OPTIONS,
  WAY_FULL_LINE,
  WAY_MAX,
  WAY_SUGGESTIONS,
  answersFromRow,
  answersToRow,
  dayName,
  dayPlanView,
  dayStrategyOps,
  dayTodoOps,
  finishTodoOps,
  hoursWords,
  ifItHappens,
  localToday,
  nightBefore,
  responseQuestion,
  movedToTop,
  topFirst,
  WIND_DOWN_SOURCES,
  thingKey,
  sleepSaveDay,
  sleepToConfirm,
  sleepWords,
  splitPlanSave,
  isDayKey,
  askedRows,
  dayStepsAsked,
} from '../../lib/performance';
import { leadUpOn, noteLeadUp, peakTodoSource, recentLeadUps, usePeakMoments } from '../../lib/peakMoments/store';
import { LEAD_UP_MAX, countdownLine, leadUpFor, leadUpQuestion, leadUpSuggestions, onBreak } from '../../lib/peakMoments/model';
import useRoleWords from '../../lib/useRoleWords';
import { PATH as TRAVEL_PATH, travelToday } from '../../lib/travel/model';
import { useTravelPlans } from '../../lib/travel/store';
import '../peakMoments/peakMoments.css';
import { useOwnToolSteps } from '../../components/ownQuestions/ownSteps';
import '../../components/design/listRows.css';
import './performance.css';
import './stepFrame.css';
import StepFrame from './StepFrame';
import { DAILY_PLAN } from '../../content/pageLines/client';
import { useAppToday } from '../../lib/performance/dayZone';
import { TODO_NEEDS } from '../../components/design/TodoPanels';
import { COMMIT_STRATEGY_OPTIONAL, NONE_OF_THESE, strategyChoices } from '../../lib/performance/commitQuestions';

// Daily plan (mock-up M5, version 19, approved by Tim on 23 Oct; read in
// full with its notes). One guided tool, one question per screen on phone
// and desktop, with the % complete bar (the approved rule over M5's step
// list), "~4 minutes" on the first screen and the eye on every answer:
//   Sleep      "How did you sleep last night?" Total hours (half hours)
//              and Quality, skippable (day_plans, the same row as
//              Recovery's Sleep tile)
//   Gratitude  "What’s one thing you’re grateful for today?"
//   Be         "How do you want to be today?" own words, recent ones, three suggestions
//   Do         "What will you do today?" as many as chosen, from one Carried
//              over list (M19: Daily review's things for tomorrow, then
//              last night's sleep wind down thoughts, each with where it
//              came from), then This week's to-dos and weekly habits; last
//              night's note; Add to-do. The first chosen is the most
//              important: a small grey "Most important" on its row and
//              "Move to top" on the others (Stage D, Draft 11: no
//              separate priority screen, six questions, no stars)
//   Strategy   "Which of your Strategies does today move forward?" two at most
//   Risk       "What’s most likely to knock today off course?" then, under
//              it, "If “[their answer]” happens, what will you do?", the
//              commit question; the screen as a whole can be skipped (Stage E)
//   Your day   the summary, with the score this week so far; Set my day
//   Peak       (M18; Phase 8b) in the 3 days before a peak moment, straight
//              after Sleep: one question in the moment's own words, with
//              full-sentence suggestions; the answer becomes one of today's
//              to-dos. At most one a day (the nearer moment), never in
//              Recovery or on a break.
//
// Everything saves as it goes: the answers into today's day_plans row a
// moment after typing pauses, each choice at once, all through the offline
// queue (Saving, Will sync, Saved) with the version it was based on.
// Typing is kept as a draft on the device and the step is remembered, so
// a refresh carries on where it was. The to-dos chosen are the sprint's
// own (day_plan_todos), so the sprint page and its score see them; a
// habit chosen for the day is kept on the device and, once migration 039
// has run, in day_plan_habits (dayPlanHabits.js).

const SAVE_AFTER_MS = 800;
const SAVE_ERROR = 'That didn’t save. Check your connection and try again.';
const cacheName = (date) => `day-plan:${date}`;
const draftName = (date) => `day-plan:${date}`;
const stepKey = (userId, date) => `day-plan-${userId}-${date}`;

export default function PlanMyDay() {
  const { user } = useContext(AuthContext);
  const userId = user?.id;
  // The day the page opened on, kept while it stays open: a tool carried
  // past midnight stays on its day (and step) when the page redraws. Fixed
  // only once the person's saved zone is known (B429: the saved zone wins
  // over the device's, so a Chicago phone on a London account files the
  // plan on London's day), and re-keyed if that zone changes.
  const today = useAppToday(userId);
  if (!today) return <div className="ui-root plan-builder-wait"><Loading label="Loading your day" className="ds-loading--page" /></div>;
  return <PlanMyDayOn userId={userId} today={today} />;
}

function PlanMyDayOn({ userId, today }) {
  const params = useParams();
  const date = isDayKey(params.date) ? params.date : today;
  const loaded = useCachedLoad({ userId, name: cacheName(date), load: () => loadDayPlan(userId, date), deps: [date] });
  useLatestWhenSuperseded(loaded.reload);

  if (!loaded.data && loaded.error) {
    return (
      <Shell>
        <LoadError>Your day didn’t load. Check your connection and try again.</LoadError>
      </Shell>
    );
  }
  if (!loaded.data) {
    return <div className="ui-root plan-builder-wait"><Loading label="Loading your day" className="ds-loading--page" /></div>;
  }
  return <PlanFlow key={`${userId}:${date}`} userId={userId} date={date} today={today} loaded={loaded} />;
}

function Shell({ children }) {
  const navigate = useNavigate();
  return (
    <div className="ui-root">
      <DesignHeader />
      <div className="plan-page ipp-page">
        <PageHeader title="Daily plan" />
        {children}
        <div className="ds-actions ipp-actions">
          <Button onClick={() => navigate('/performance-sprint')}>Open my sprint</Button>
        </div>
      </div>
    </div>
  );
}

function PlanFlow({ userId, date, today, loaded }) {
  const navigate = useNavigate();
  const roleNow = useRoleWords();
  const location = useLocation();
  const toast = useToast();
  const queue = useQueueState();
  const { data, setData } = loaded;

  // The habits chosen, the order of the choices and the one at the top:
  // on the device at once, and in day_plan_habits once 039 has run
  // (dayPlanHabits.js), so another device sees them.
  const [local, setLocalState] = useState(() => readDayChoices(userId, date));
  const localRef = useRef(local);
  const setLocal = useCallback((fn) => {
    const next = typeof fn === 'function' ? fn(localRef.current) : fn;
    localRef.current = next;
    setLocalState(next);
    saveDayChoices(userId, date, next).catch(() => null); // kept on the device; sent again next time
  }, [userId, date]);

  // Last night's sleep wind down thoughts (windDownStore.js).
  const [windThoughts, setWindThoughts] = useState(() => lastNightThoughts(userId, date));

  // The peak moment whose lead-up today is (M18): the nearer one, 1 to 3 days away.
  const peak = usePeakMoments(userId);
  const leadUp = useMemo(() => (date === today ? leadUpFor(peak.moments, date) : null), [peak.moments, date, today]);
  // The day's Travel plan steps (M21): above the list, with no tick boxes (they're ticked on Home's card).
  const travel = useTravelPlans(userId, peak.moments);
  const travelDay = useMemo(() => travelToday(travel.plans, peak.moments, date), [travel.plans, peak.moments, date]);
  const leadKey = leadUp?.key || null;
  const [peakText, setPeakText] = useState(() => (leadKey ? leadUpOn(userId, leadKey, date)?.text || '' : ''));
  const peakTextFor = useRef(leadKey);
  useEffect(() => {
    // The moments arrive from the device a moment after the page: the answer comes with them.
    if (peakTextFor.current === leadKey) return;
    peakTextFor.current = leadKey;
    setPeakText(leadKey ? leadUpOn(userId, leadKey, date)?.text || '' : '');
  }, [leadKey, userId, date]);

  // Another device's choices and last night's thoughts, once 039 has run
  // (nothing until then): read quietly, shown when they differ.
  // The page follows the device's copy whenever it changes (another
  // device's choices read by any refresh, this page's or one started by a
  // mount that has since gone), never only on its own refresh's answer: a
  // second device opening a finished plan shows its habits, their order
  // and the most important (the functionality tester, Stage D, F1).
  useEffect(() => {
    const follow = () => {
      const fresh = readDayChoices(userId, date);
      if (JSON.stringify(fresh) === JSON.stringify(localRef.current)) return;
      localRef.current = fresh;
      setLocalState(fresh);
    };
    follow();
    return subscribeDayChoices(follow);
  }, [userId, date]);
  useEffect(() => {
    let live = true;
    refreshDayChoices(userId, date).then((changed) => {
      if (!live || !changed) return;
      const fresh = readDayChoices(userId, date);
      localRef.current = fresh;
      setLocalState(fresh);
    });
    refreshWindDown(userId, { night: nightBefore(date) }).then((changed) => {
      if (live && changed) setWindThoughts(lastNightThoughts(userId, date));
    });
    return () => { live = false; };
  }, [userId, date]);
  const view = useMemo(() => dayPlanView(data, { date, local, windDown: windThoughts }), [data, date, local, windThoughts]);
  // The day's picks as they are now, for a save that finishes later (a pick
  // made while a new to-do saves is never dropped: the break-it tester, 17 Nov).
  const viewRef = useRef(view);
  viewRef.current = view;
  const [answers, setAnswers] = useState(() => answersFromRow(data.dayPlan));
  const [confirmed, setConfirmed] = useState(() => (data.dayPlan && !data.dayPlan.sleep_to_confirm ? Number(data.dayPlan.sleep_hours) : null));
  const [save, setSave] = useState('idle');
  const [panel, setPanel] = useState(false);
  // Quick add's Strategy is optional and never pre-picked (B378 follow-on (c), NEXT.md 10 Dec 02:22 answer 6c).
  const [todoForm, setTodoForm] = useState(() => ({ text: '', strategyId: null, impact: 2 }));

  const planId = useRef(data.dayPlan?.id || null);
  const creating = useRef(null);
  const typedYet = useRef(false);
  const timer = useRef(null);
  const waiting = useRef(null); // the answers waiting for their delay
  const answersRef = useRef(answers);
  useEffect(() => { answersRef.current = answers; }, [answers]);
  useEffect(() => { if (data.dayPlan?.id) planId.current = data.dayPlan.id; }, [data.dayPlan?.id]);
  // A fresher copy from the server (the device's showed first): its
  // answers come in, unless something has been typed here already.
  useEffect(() => {
    if (!typedYet.current && data.dayPlan?.updated_at) setAnswers(answersFromRow(data.dayPlan));
  }, [data.dayPlan?.updated_at]); // eslint-disable-line react-hooks/exhaustive-deps

  // "Will sync" turns to "Saved" once the queue has sent everything.
  useEffect(() => {
    if (save === 'offline' && queue.waiting === 0 && queue.failed === 0) setSave('saved');
    if (save === 'offline' && queue.failed > 0) setSave('failed');
  }, [save, queue.waiting, queue.failed]);

  // Typing survives a refresh ("Draft restored"); the answers are saved too.
  const { clear: clearAnswersDraft } = useDraft({
    userId,
    name: draftName(date),
    value: answers,
    ready: true,
    onRestore: (d) => {
      if (!d || typeof d !== 'object') return;
      typedYet.current = true;
      setAnswers((a) => ({ ...a, ...d }));
    },
  });
  const { clear: clearTodoDraft } = useDraft({
    userId,
    name: `${draftName(date)}:todo`,
    value: panel ? todoForm : null,
    ready: true,
    onRestore: (d) => { if (d?.text) { setTodoForm(d); setPanel(true); } },
  });

  // ------------------------------------------------------------ saving

  const sent = async (fn) => {
    setSave('saving');
    try {
      const r = await fn();
      if (r?.status === 'superseded') {
        setSave('idle');
        return false;
      }
      setSave((s) => (r?.status === 'queued' || s === 'offline' ? 'offline' : 'saved'));
      return true;
    } catch (e) {
      setSave('idle');
      toast.error(friendlyError(e, SAVE_ERROR));
      return false;
    }
  };

  // The day's row, made once with its id from the device, so its to-dos
  // and Strategies can follow it at once, offline too.
  const ensurePlan = () => {
    if (planId.current) return Promise.resolve(planId.current);
    if (!creating.current) {
      creating.current = (async () => {
        const id = newId();
        const r = await createDayPlan(userId, id, date);
        let real = id;
        // Already there (Recovery's Sleep tile, or another window): use that row.
        if (r?.status === 'saved' && !r.data?.length) real = (await loadDayPlanRow(userId, date))?.id || id;
        planId.current = real;
        setData((d) => ({ ...d, dayPlan: { ...(d.dayPlan || {}), id: real, local_date: date, status: d.dayPlan?.status || 'draft' } }));
        return real;
      })().catch((e) => {
        creating.current = null;
        throw e;
      });
    }
    return creating.current;
  };

  // The day the sleep answer last changed on this page: an answer given
  // after midnight on a plan opened the day before belongs to the day it is
  // saved on (the question is about last night); the rest keeps its day.
  const sleepChangedOn = useRef(null);
  const sleepDay = () => sleepSaveDay({ planDate: date, openedOn: today, changedOn: sleepChangedOn.current });
  const answersSplit = (a, extra = {}) => splitPlanSave({ ...answersToRow(a), ...extra }, date, sleepDay());
  const answersOp = (a, extra = {}) => dayPlanAnswersOp(userId, date, answersSplit(a, extra).plan);
  // The moved sleep answer's own save, on its day's row (none when it stays).
  const sleepOp = (a, extra = {}) => {
    const moved = answersSplit(a, extra).sleep;
    return moved ? dayPlanAnswersOp(userId, moved.date, moved.values) : null;
  };

  const sendAnswers = (extra = {}) => {
    clearTimeout(timer.current);
    timer.current = null;
    waiting.current = null;
    const a = answersRef.current;
    return sent(async () => {
      await ensurePlan();
      // The device's copy of the page learns the answers too, so the
      // next visit shows them at once, offline as well.
      setData((d) => ({ ...d, dayPlan: { ...(d.dayPlan || {}), ...answersSplit(a, extra).plan } }));
      const moved = sleepOp(a, extra);
      if (moved) await saveOrQueue(userId, moved);
      const r = await saveOrQueue(userId, extra.status === 'finished' ? { ...answersOp(a, extra), newestWins: true } : answersOp(a, extra)) // Finish: newest choice wins;
      // Saved, with nothing newer typed: the draft goes, so a reload shows
      // the saved row, never older typing over another window's newer save.
      if (r?.status === 'saved' && answersRef.current === a) clearAnswersDraft();
      return r;
    });
  };

  // Another window saved first ("Showing the latest."): its answers come
  // in and this window's older typing is set aside (break-it tester, 5 Nov).
  useSuperseded(['day_plans'], () => {
    typedYet.current = false;
    clearTimeout(timer.current);
    timer.current = null;
    waiting.current = null;
    clearAnswersDraft();
  });

  const change = (patch) => {
    typedYet.current = true;
    setSave('saving');
    if ('hours' in patch || 'quality' in patch) sleepChangedOn.current = localToday();
    setAnswers((a) => ({ ...a, ...patch }));
  };

  // A moment after each change, the answers go to the day's row.
  // "Saving" is set where the typing happens (a sync update) and the effect sets it only when it isn't already: a state
  // set in an effect is a default-priority update, and one left waiting while keystrokes keep coming (each a sync
  // render) is counted by React as a nested update, so ~50 characters typed in one burst threw "Maximum update depth
  // exceeded" and lost a character (the functionality tester, Stage E, F2).
  const saveNow = useRef(save);
  saveNow.current = save;
  useEffect(() => {
    if (!typedYet.current) return;
    if (saveNow.current !== 'saving') setSave('saving');
    waiting.current = answers;
    clearTimeout(timer.current);
    timer.current = setTimeout(() => sendAnswers(), SAVE_AFTER_MS);
    // Only when the answers change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [answers]);

  // Leaving a box or the screen sends what waits at once, as well as the pause (Tim, 3 Dec, Part 4).
  useSendWaiting(() => { if (waiting.current) sendAnswers(); });

  // Closing or refreshing with answers still waiting keeps them on the
  // device, sent on the next start; leaving the page sends them now.
  useEffect(() => {
    const onHide = () => {
      if (!waiting.current || !planId.current) return;
      const moved = sleepOp(waiting.current);
      if (moved) keepForLater(userId, moved);
      keepForLater(userId, answersOp(waiting.current));
      waiting.current = null;
      clearTimeout(timer.current);
    };
    window.addEventListener('pagehide', onHide);
    return () => {
      window.removeEventListener('pagehide', onHide);
      if (waiting.current) {
        clearTimeout(timer.current);
        const a = waiting.current;
        waiting.current = null;
        const moved = sleepOp(a);
        ensurePlan().then(async () => {
          if (moved) await saveOrQueue(userId, moved);
          return saveOrQueue(userId, answersOp(a));
        }).catch(() => null);
      }
    };
    // Once, for the page's life.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ------------------------------------------------------------ the day's to-dos

  // Where the database is now (or will be once the queue has sent it).
  const dbTodos = useRef({ todos: view.pickedTodoIds, top: view.topTodoId });
  useEffect(() => {
    dbTodos.current = { todos: (data.dayTodos || []).map((t) => t.todo_id), top: (data.dayTodos || []).find((t) => t.is_top)?.todo_id || null };
  }, [data.dayTodos]);

  // A choice's saves join the queue together, at once, so the database
  // takes every choice in the order it was made and the newest one is
  // always the last to land (never one of an earlier choice's saves after
  // it). Resolves with the last save's answer.
  const sendInOrder = async (ops) => {
    const answers = await Promise.all(ops.map((op) => saveOrQueue(userId, op)));
    return answers[answers.length - 1] ?? null;
  };

  // The day's to-dos the database is sent, and those kept on the device
  // while it can't hold them (before 047: three at most). No limit for the
  // person either way (Tim, 16 Nov).
  const fitTodos = (todos, topTodo) => {
    const { sent: toSend, extra } = fitDayTodos(todos, topTodo, dayTodoCap(userId));
    setLocal((l) => ({ ...l, extra }));
    setData((d) => ({ ...d, dayTodos: toSend.map((id) => ({ todo_id: id, is_top: id === topTodo })) }));
    const before = dbTodos.current;
    const after = { todos: toSend, top: topTodo };
    dbTodos.current = after;
    return { before, after };
  };

  const applyPicks = async (keys, top) => {
    const todos = keys.filter((k) => k.startsWith('todo:')).map((k) => k.slice(5));
    const topTodo = top && top.startsWith('todo:') ? top.slice(5) : null;
    setLocal((l) => ({ ...l, habits: keys.filter((k) => k.startsWith('habit:')).map((k) => k.slice(6)), order: keys, top }));
    const { before, after } = fitTodos(todos, topTodo);
    if (before.todos.join() === after.todos.join() && before.top === after.top) return true;
    return sent(async () => {
      await ensurePlan();
      try {
        return await sendInOrder(dayTodoOps(userId, planId.current, before, after));
      } catch (e) {
        if (!dayLimitRefused(e) || dayTodoCap(userId) === 3) throw e;
        // Before 047: the database holds three. Read what it holds now,
        // keep the rest on the device and send again, quietly.
        learnDayTodoCap(userId);
        const held = await readDayPlanTodos(planId.current);
        dbTodos.current = { todos: held.map((t) => t.todo_id), top: held.find((t) => t.is_top)?.todo_id || null };
        const again = fitTodos(todos, topTodo);
        return sendInOrder(dayTodoOps(userId, planId.current, again.before, again.after));
      }
    });
  };

  // To-dos kept on the device while the database held three (before 047)
  // are sent once the day opens and the limit is gone (the break-it
  // tester, 17 Nov). Each is an upsert, so one already there is left as it is.
  const extrasSent = useRef(false);
  useEffect(() => {
    if (extrasSent.current || !(local.extra || []).length || !planId.current || dayTodoCap(userId) === 3) return;
    extrasSent.current = true;
    // Sent as they are, whatever this device's copy of the day says the
    // database holds (that copy may be older). The highest priority is
    // never among them: it always went first.
    const picked = new Set(viewRef.current.picks);
    const extra = (local.extra || []).filter((id) => picked.has(`todo:${id}`));
    sent(async () => {
      await sendInOrder(extra.map((id) => ({
        table: 'day_plan_todos', kind: 'upsert', onConflict: 'day_plan_id,todo_id',
        values: { day_plan_id: planId.current, todo_id: id, user_id: userId, is_top: false },
      })));
      setLocal((l) => ({ ...l, extra: [] }));
      setData((d) => ({ ...d, dayTodos: [...(d.dayTodos || []).filter((t) => !extra.includes(t.todo_id)), ...extra.map((id) => ({ todo_id: id, is_top: false }))] }));
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data.dayTodos, local.extra, userId]);

  // A thing carried over becomes a to-do only when chosen (decisions 23
  // Oct, 12:58), on this week of the sprint. From Daily review it keeps
  // that review as its source; a wind-down thought alone is from the sleep
  // wind down once 039 has added that source, from another tool before.
  const todoFromNight = async (option) => {
    const id = newId();
    const review = option.review && view.review;
    const source = review ? 'review_my_day' : await windDownTodoSource();
    const sourceId = review ? view.review.id : null;
    const row = {
      id, strategy_id: view.nightStrategyId, text: option.text, impact: 2, sprint_id: view.sprintId, planned_week: view.week,
      created_on: date, done_on: null, source, source_id: sourceId, move_on: null, deleted_at: null,
    };
    const listKey = view.running ? 'todos' : 'looseTodos';
    setData((d) => ({ ...d, [listKey]: [...(d[listKey] || []), row] }));
    const ok = await sent(() => saveTodo(userId, { id, strategyId: row.strategy_id, text: row.text, impact: 2, sprintId: row.sprint_id, week: row.planned_week, createdOn: date, source, sourceId }));
    if (!ok) {
      setData((d) => ({ ...d, [listKey]: (d[listKey] || []).filter((t) => t.id !== id) }));
      return null;
    }
    return `todo:${id}`;
  };

  // A thing from last night's list takes a moment to become a to-do; taps
  // on the list until it is made and shown as chosen are ignored, so a
  // double or triple tap can't choose, unchoose and remove the new to-do
  // while it is still being made.
  const converting = useRef(false);
  const choosePicks = async (values) => {
    if (converting.current) return;
    const added = values.find((v) => !view.picks.includes(v));
    const removed = view.picks.find((v) => !values.includes(v));
    setLastPicked(added || null);
    let keys = values.filter((v) => !v.startsWith('night:'));
    if (added?.startsWith('night:')) {
      if (!view.nightStrategyId) return;
      const option = view.options.find((o) => o.value === added);
      converting.current = true;
      try {
        const key = await todoFromNight(option);
        // The pick shows at once; its save carries on behind.
        if (key) applyPicks([...keys, key], keys.includes(view.top) ? view.top : keys[0] || key);
      } finally {
        converting.current = false;
      }
      return;
    }
    const top = keys.includes(view.top) ? view.top : keys[0] || null;
    await applyPicks(keys, top);
    // Unchosen the same day it was made from last night's list: it goes
    // back to being only on that list, out of the sprint.
    if (removed?.startsWith('todo:')) {
      const id = removed.slice(5);
      const row = [...(data.todos || []), ...(data.looseTodos || [])].find((t) => t.id === id);
      const carried = (row?.source === 'review_my_day' && row.source_id === view.review?.id)
        || (WIND_DOWN_SOURCES.includes(row?.source) && windThoughts.some((t) => thingKey(t) === thingKey(row.text)));
      if (row && carried && row.created_on === date) {
        const listKey = view.running ? 'todos' : 'looseTodos';
        setData((d) => ({ ...d, [listKey]: (d[listKey] || []).filter((t) => t.id !== id) }));
        sent(() => setTodoDeleted(userId, id, new Date().toISOString()));
      }
    }
  };

  // The first chosen is the most important (Draft 11): the list numbers it 1, with "Move to top" on the others.
  const pickOrder = topFirst(view.picks, view.top);
  // Move to top puts the row first and keeps the others as they are shown, so [Two hours, Call, Send] with Send moved
  // reads [Send, Two hours, Call] on every device (the order is the day's own, dayPlanHabits.js; the functionality
  // tester, Stage E, Q5: the old top used to drop back to where it was first picked).
  const chooseTop = (key) => applyPicks(movedToTop(pickOrder, key), key);
  const pickSide = (option, on) => {
    if (!on || pickOrder.length < 2) return null;
    if (option.value === pickOrder[0]) return { text: MOST_IMPORTANT };
    // Two chosen to-dos with the same words are told apart by their place (the Stage E break-it tester, Q4).
    const twin = pickOrder.some((k) => k !== option.value && (view?.options || []).find((o) => o.value === k)?.label === option.label);
    const place = twin ? `, ${pickOrder.indexOf(option.value) + 1} of ${pickOrder.length}` : '';
    return { action: 'Move to top', ariaLabel: `Move “${option.label}” to the top${place}`, onClick: () => chooseTop(option.value) };
  };
  // The chosen rows lead, in their order, so the most important is the first in the list and "Move to top" moves the
  // row there (Draft 11 and Tim's answer 5; the Stage D UI tester's polish 2). The group holding it comes first, so its
  // name stays true ("This week" over "Carried over" when the most important is this week's).
  const pickRank = (o) => { const i = pickOrder.indexOf(o.value); return i < 0 ? Infinity : i; };
  const inPickOrder = (list) => list.map((o, i) => ({ o, i })).sort((a, b) => (pickRank(a.o) - pickRank(b.o)) || (a.i - b.i)).map((x) => x.o);
  const dayGroups = () => {
    const both = [{ key: 'carried', title: 'Carried over' }, { key: 'week', title: 'This week' }];
    const topGroup = dayOptions.find((o) => o.value === pickOrder[0])?.group;
    return topGroup === 'week' ? both.reverse() : both;
  };

  const chooseStrategies = (ids) => {
    if (ids.length > MAX_DAY_STRATEGIES) return;
    const before = view.dayStrategies;
    setData((d) => ({ ...d, dayStrategies: ids.map((strategy_id) => ({ strategy_id })) }));
    sent(async () => {
      await ensurePlan();
      return sendInOrder(dayStrategyOps(userId, planId.current, before, ids));
    });
  };

  // Quick add (Stage E, decision 5): it never greys out; a press with something missing says what.
  const [quickNeeds, setQuickNeeds] = useState(false);
  const openQuick = () => {
    if (panel) { setPanel(false); return; }
    setQuickNeeds(false);
    setPanel(true);
  };
  const closeQuick = useCallback(() => { setPanel(false); setQuickNeeds(false); }, []);
  const quickBusy = useRef(false); // a triple tap on Add adds one to-do
  const quickAdd = async () => {
    if (quickBusy.current) return;
    const form = { ...todoForm, impact: todoForm.impact || 2 };
    if (!form.text.trim()) { setQuickNeeds(true); return; }
    setQuickNeeds(false);
    quickBusy.current = true;
    try { await addTodo(form); } finally { quickBusy.current = false; }
  };

  const addTodo = async (form) => {
    const id = newId();
    setPanel(false);
    setTodoForm({ text: '', strategyId: null, impact: 2 });
    clearTodoDraft();
    // No Strategy (nothing picked, or None of these): a to-do of the day's own, never in a sprint week (134), kept on
    // this day (planned_on), so the day, Home and the sprint's week show it (B300).
    const strategyId = form.strategyId && form.strategyId !== NONE_OF_THESE && view.strategies.some((x) => x.value === form.strategyId) ? form.strategyId : null;
    const own = !strategyId;
    const sprintId = own ? null : view.sprintId;
    const week = own ? null : view.week;
    const ok = await sent(async () => {
      const dayId = await ensurePlan();
      return saveTodo(userId, { id, strategyId, text: form.text.trim(), impact: form.impact, sprintId, week, createdOn: date, source: 'plan_my_day', sourceId: dayId, ...(own ? { plannedOn: date } : {}) });
    });
    if (!ok) {
      setTodoForm(form);
      setPanel(true);
      return;
    }
    const row = {
      id, strategy_id: strategyId, text: form.text.trim(), impact: form.impact, sprint_id: sprintId, planned_week: week,
      created_on: date, done_on: null, source: 'plan_my_day', source_id: planId.current, move_on: null, deleted_at: null,
      ...(own ? { planned_on: date, planned_time: null } : {}),
    };
    const listKey = own ? 'backlogTodos' : view.running ? 'todos' : 'looseTodos';
    setData((d) => ({ ...d, [listKey]: [...(d[listKey] || []), row] }));
    // Always added to today too: there is no limit (Tim, 16 Nov).
    const now = viewRef.current;
    await applyPicks([...now.picks.filter((k) => k !== `todo:${id}`), `todo:${id}`], now.top || `todo:${id}`);
    const where = view.running ? 'this week' : 'your to-dos';
    toast.show(own ? 'Added to today.' : `Added to today and ${where}.`);
  };

  // No plan yet (cycle 6, NEXT.md 8 Dec 04:25 answer 9): the day's own to-dos as list rows, type and Enter, the box
  // staying ready for the next. Each is a to-do with no Strategy (134), kept on today (planned_on) so Home lists it,
  // and chosen for today at once.
  const [ownTyped, setOwnTyped] = useState('');
  const ownBox = useRef(null);
  const ownBusy = useRef(false);
  const addOwnTodo = async () => {
    const text = ownTyped.replace(/\s+/g, ' ').trim().slice(0, DAY_TEXT_MAX);
    if (!text || ownBusy.current) return;
    ownBusy.current = true;
    setOwnTyped('');
    const id = newId();
    const row = {
      id, strategy_id: null, text, impact: 2, sprint_id: null, planned_week: null, created_on: date, done_on: null,
      source: 'plan_my_day', source_id: null, move_on: null, deleted_at: null, planned_on: date, planned_time: null,
    };
    setData((d) => ({ ...d, backlogTodos: [...(d.backlogTodos || []), row] }));
    try {
      const ok = await sent(async () => {
        const dayId = await ensurePlan();
        return saveTodo(userId, { id, strategyId: null, text, impact: 2, sprintId: null, week: null, createdOn: date, source: 'plan_my_day', sourceId: dayId, plannedOn: date });
      });
      if (!ok) {
        setData((d) => ({ ...d, backlogTodos: (d.backlogTodos || []).filter((t) => t.id !== id) }));
        setOwnTyped(text);
        return;
      }
      const now = viewRef.current;
      await applyPicks([...now.picks.filter((k) => k !== `todo:${id}`), `todo:${id}`], now.top || `todo:${id}`);
    } finally {
      ownBusy.current = false;
      ownBox.current?.focus({ preventScroll: true });
    }
  };

  // B99 (cycle 6; Todoist): a chosen to-do can take a time, an optional chip under its row with the one time picker.
  // The time is today's (planned_on is the plan's day), on the person's own clock (107), and the summary and Home show it.
  const [timeOpen, setTimeOpen] = useState(null);
  // 14:22 §2 (h8, Todoist's way): a to-do's time shows only once it's set; until then "Time" shows on the row just
  // tapped, or on hover and keyboard focus (`day-time-chip--quiet` in design.css), never on every chosen row.
  const [lastPicked, setLastPicked] = useState(null);
  const todoRowOf = (id) => [...(data.todos || []), ...(data.looseTodos || []), ...(data.backlogTodos || [])].find((t) => t.id === id) || null;
  const setTodoTime = (id, time) => {
    const row = todoRowOf(id);
    // With no time a no-plan to-do keeps today; a sprint to-do keeps its week either way.
    const on = time ? date : (row && !row.sprint_id ? row.planned_on : null);
    const patch = (t) => (t.id === id ? { ...t, planned_on: on, planned_time: time || null } : t);
    setData((d) => ({ ...d, todos: (d.todos || []).map(patch), looseTodos: (d.looseTodos || []).map(patch), backlogTodos: (d.backlogTodos || []).map(patch) }));
    setTimeOpen(null);
    sent(() => setTodoWhen(userId, id, { on, time: time || null }));
  };
  const timeChip = (option, on) => {
    if (!on || option.kind !== 'todo') return null;
    const t = todoRowOf(option.id)?.planned_time || null;
    const words = t ? clockText(t) : TIME_LABEL;
    return (
      <>
        <button
          type="button"
          className={`ds-lrow-chip day-time-chip${t ? ' ds-lrow-chip--set' : ''}${!t && timeOpen !== option.id && lastPicked !== option.value ? ' day-time-chip--quiet' : ''}`}
          aria-expanded={timeOpen === option.id}
          aria-label={t ? `Time for ${option.label}, ${words}` : `Add a time for ${option.label}`}
          onClick={() => setTimeOpen((x) => (x === option.id ? null : option.id))}
        >
          {words}
        </button>
        {timeOpen === option.id && (
          <TimePick label={TIME_LABEL} optional value={t || ''} onChange={(v) => setTodoTime(option.id, v)} />
        )}
      </>
    );
  };

  // The lead-up answer becomes one of today's to-dos (M18), made when Next
  // is pressed on its screen, and its words follow an edit while it isn't
  // ticked. Its source is 'peak_moment' once 048 is there ('other_tool'
  // before), with the moment as its source_id.
  const committingPeak = useRef(false);
  const commitPeak = async () => {
    const text = peakText.trim().slice(0, LEAD_UP_MAX);
    if (!leadUp || !text || committingPeak.current) return;
    const had = leadUpOn(userId, leadUp.key, date);
    if (had?.todoId && had.text === text) return;
    committingPeak.current = true;
    try {
      const row = had?.todoId ? [...(data.todos || []), ...(data.looseTodos || [])].find((t) => t.id === had.todoId) : null;
      if (row) {
        if (row.done_on) return;
        const listKey = view.running ? 'todos' : 'looseTodos';
        setData((d) => ({ ...d, [listKey]: (d[listKey] || []).map((t) => (t.id === row.id ? { ...t, text } : t)) }));
        noteLeadUp(userId, leadUp.key, date, { text, todoId: row.id });
        await sent(() => saveTodo(userId, { id: row.id, strategyId: row.strategy_id, text, impact: row.impact, sprintId: row.sprint_id, week: row.planned_week, createdOn: row.created_on, source: row.source, sourceId: row.source_id }));
        return;
      }
      const strategyId = view.nightStrategyId || view.strategies[0]?.value || null;
      // Every to-do serves a Strategy: with none in the plan, the answer is kept as the lead-up alone.
      if (!strategyId) {
        noteLeadUp(userId, leadUp.key, date, { text, todoId: null });
        return;
      }
      const id = newId();
      const source = await peakTodoSource();
      const todo = {
        id, strategy_id: strategyId, text, impact: 2, sprint_id: view.sprintId, planned_week: view.week,
        created_on: date, done_on: null, source, source_id: leadUp.moment.id, move_on: null, deleted_at: null,
      };
      const listKey = view.running ? 'todos' : 'looseTodos';
      setData((d) => ({ ...d, [listKey]: [...(d[listKey] || []), todo] }));
      noteLeadUp(userId, leadUp.key, date, { text, todoId: id, did: null });
      const ok = await sent(() => saveTodo(userId, { id, strategyId, text, impact: 2, sprintId: view.sprintId, week: view.week, createdOn: date, source, sourceId: leadUp.moment.id }));
      if (!ok) {
        setData((d) => ({ ...d, [listKey]: (d[listKey] || []).filter((t) => t.id !== id) }));
        noteLeadUp(userId, leadUp.key, date, { text, todoId: null });
        return;
      }
      const now = viewRef.current;
      await applyPicks([...now.picks.filter((k) => k !== `todo:${id}`), `todo:${id}`], now.top || `todo:${id}`);
    } finally {
      committingPeak.current = false;
    }
  };
  const askPeak = Boolean(leadUp) && !view.inRecovery && !onBreak(peak.moments, date) && !view.finished;
  // Examples in the person's own role words, behind See an example; their own recent answers behind Use a recent one
  // (the Stage E UI tester, 19).
  const peakSuggestions = leadUp ? leadUpSuggestions(leadUp.moment.kind, roleNow.person) : [];
  const peakRecent = leadUp ? recentLeadUps(userId, date) : [];

  // ------------------------------------------------------------ the steps

  // The eye sits beside each screen's question (GuidedTool's eye), not in its body.
  const eye = null;
  const screenEye = <WhoSees audience="me" />;
  // An odd night (outside 2 to 14 hours, M12) is asked about once.
  const odd = sleepToConfirm(answers.hours, confirmed !== answers.hours);
  const noPlan = (
    <div className="day-quiet">
      <p>Your to-dos and Strategies come from your plan.</p>
      <p>Build your plan, and they show here.</p>
      <Button className="day-quiet-btn" onClick={() => navigate('/performance-plan/build')}>Build my plan</Button>
    </div>
  );
  const stepIndex = (key) => steps.findIndex((s) => s.key === key);

  // The day's own list, and the Backlog's to-dos in their fold (no sprint running).
  // Each pick row is two lines (Tim's walk, item 19): the name, then the Strategy in grey. A carried-over
  // row keeps its one line of where it came from instead ("From Daily review").
  // A habit keeps a small "Habit" label beside its Strategy, so it's told apart from a to-do (cycle 6, NEXT.md 8 Dec
  // 08:35 answer 4: "Is a habit something I do today, or a to-do?", Margaret and Kofi).
  const twoLines = (o) => (o.kind === 'habit' ? { ...o, tags: [HABIT_LABEL] } : o.onlyTags || o.group === 'carried' || !o.detail ? o : { ...o, tags: [] });
  const dayOptions = (view?.options || []).filter((o) => o.group !== 'backlog').map(twoLines);
  const backlogOptions = (view?.options || []).filter((o) => o.group === 'backlog').map(twoLines);
  // A person's own questions come last, just before the summary (run 7).
  const own = useOwnToolSteps(userId, 'daily_plan', { date });
  // The sleep target (My Account, Settings): an empty counter shows its middle, in half hours.
  const [sleepTarget] = useSleepTarget();
  // Cycle 6 (NEXT.md 8 Dec 08:35 answer 4): it starts at the last answer this past week, nearer most nights than the
  // target's middle (Grace, Hannah and Rhiannon tapped six times to say 5 hours); with none, the target's middle.
  const targetHours = sleepStart(data.lastSleepHours, sleepTarget);

  const allSteps = [
    {
      key: 'sleep',
      name: 'Sleep',
      question: 'How did you sleep last night?',
      // Empty, the counter shows the sleep target's middle in half hours (Polish 1); Next keeps what it shows.
      onNext: () => { if (answers.hours == null) change({ hours: targetHours }); },
      render: () => (
        <div className="day-narrow">
          <div className="sf-field">
            <span className="sf-label" id="day-hours-label">How many hours?</span>
            <Counter
              label="How many hours?"
              value={answers.hours ?? targetHours}
              onChange={(hours) => change({ hours })}
              min={0}
              max={SLEEP_MAX_HOURS}
              step={0.5}
              lessLabel="Half an hour less"
              moreLabel="Half an hour more"
            />
            {/* Nothing under the question (question rule 9; Stage D, Q1): the counter starts at the sleep target's middle, with no line about it. */}
          </div>
          {odd && (
            <div className="day-confirm">
              <p>{`Is ${hoursWords(answers.hours)} right?`}</p>
              <Button
                variant="text"
                onClick={() => {
                  setConfirmed(answers.hours);
                  sendAnswers({ sleep_to_confirm: false });
                }}
              >
                Yes, that’s right
              </Button>
            </div>
          )}
          <div className="sf-field">
            <InlineChoice label="How well?" form="boxes" options={SLEEP_QUALITY_OPTIONS} value={answers.quality} onChange={(quality) => change({ quality })} />
          </div>
        </div>
      ),
    },
    ...(askPeak ? [{
      key: 'peak',
      name: 'Peak moment',
      // A long name ends in "…" on one line and the countdown stays whole (label-wrap); the whole name is still in
      // the words, so a screen reader reads it in full.
      label: (
        <span className="pm-peak-eyebrow">
          <span className="pm-peak-eyebrow-name">{String(leadUp.moment.name || '').trim()}</span>
          <span className="pm-peak-eyebrow-when">{countdownLine('', leadUp.on, date)}</span>
        </span>
      ),
      question: leadUpQuestion(leadUp.moment.kind, leadUp.moment.name),
      onNext: () => { commitPeak(); },
      example: peakSuggestions,
      render: () => (
        <div>
          <TextBox ariaLabel={leadUpQuestion(leadUp.moment.kind, leadUp.moment.name)} lines="one" maxLength={LEAD_UP_MAX} value={peakText} onChange={setPeakText} />
          {/* Only their own recent answers sit behind "Use a recent one" (Stage E, decision 10), open while one of
              them is the answer; the examples are behind See an example. */}
          <RecentLink count={peakRecent.length} defaultOpen={peakRecent.includes(peakText.trim())}>
            <Choice ariaLabel="Your recent answers" form="rows" options={peakRecent.map((w) => ({ value: w, label: w }))} value={peakRecent.find((w) => w === peakText.trim()) ?? null} onChange={setPeakText} />
          </RecentLink>
        </div>
      ),
    }] : []),
    {
      key: 'gratitude',
      name: 'Gratitude',
      question: 'What’s one thing you’re grateful for today?',
      example: GRATITUDE_EXAMPLE,
      render: () => (
        <TextBox ariaLabel="One thing you’re grateful for today" maxLength={DAY_TEXT_MAX} value={answers.grateful} onChange={(grateful) => change({ grateful })} />
      ),
    },
    {
      key: 'be',
      name: 'Be',
      question: 'How do you want to be today?',
      // The suggestions are behind "See an example", all three at once (question rules 9 and 10;
      // Stage D, Q1): Draft 11 keeps the question and writes nothing under it.
      example: [...WAY_SUGGESTIONS],
      render: () => {
        const pick = (list, name) => (
          <Choice ariaLabel={name} form="rows" options={list.map((w) => ({ value: w, label: w }))} value={list.find((w) => w === answers.way.trim()) ?? null} onChange={(way) => change({ way })} />
        );
        return (
          <div>
            <TextBox ariaLabel="How you want to be today" lines="one" maxLength={WAY_MAX} value={answers.way} onChange={(way) => change({ way })} />
            {/* B168: the box stops at WAY_MAX, so say so once it's reached, never a silent cut (as the Journal's limit line). */}
            {(answers.way || '').length >= WAY_MAX && <p className="day-quiet-line" role="status">{WAY_FULL_LINE}</p>}
            {/* Behind a quiet link, never shown by default (Stage E, decision 10; question rule 9). */}
            <RecentLink count={view.recent.length}>
              {pick(view.recent, 'Ways of being you’ve used recently')}
            </RecentLink>
          </div>
        );
      },
    },
    {
      key: 'do',
      name: 'Do',
      question: 'What will you do today?',
      // No nudge (Tim, 16 Nov): the ticks show several can be chosen, and there is no limit.
      nudges: [],
      // No plan: words still in the box when Next is pressed are added then, never on leaving the box (a row added on
      // blur moved Next from under the finger, and the press was lost; step-frame's walk, cycle 6).
      onNext: () => { if (!view.hasPlan && ownTyped.trim()) addOwnTodo(); },
      render: () => (!view.hasPlan ? (
        // No plan yet: the day's own to-dos as list rows (04:25 answer 9), each chosen as it's added.
        <div className="day-narrow day-own">
          {dayOptions.length > 0 && (
            <MultiChoice
              variant="pick"
              ariaLabel="What will you do today?"
              options={inPickOrder(dayOptions)}
              values={pickOrder}
              onChange={choosePicks}
              side={pickSide}
              after={timeChip}
            />
          )}
          <input
            ref={ownBox}
            className="day-own-box"
            value={ownTyped}
            maxLength={DAY_TEXT_MAX}
            placeholder={dayOptions.length ? 'Add another to-do' : OWN_TODO_BOX}
            aria-label="Add a to-do for today"
            autoComplete="off"
            enterKeyHint="next"
            onChange={(e) => setOwnTyped(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); addOwnTodo(); } }}
          />
        </div>
      ) : (
        <div className="day-narrow">
          {travelDay && travelDay.steps.length > 0 && (
            <TravelDayPanel
              steps={travelDay.steps}
              onOpen={() => navigate(travelDay.view.short ? `${TRAVEL_PATH}/${travelDay.plan.id}` : `${TRAVEL_PATH}/${travelDay.plan.id}/day/${date}`, { state: { from: location.pathname } })}
            />
          )}
          <CardHead label="Your to-dos" add={<AddLink label="Add a to-do" onClick={openQuick} expanded={panel} controls="day-quick-add" />} as="h2" />
          {/* Quick add, as Home's (Stage E, decision 5): the name first, the Strategy once something is typed. */}
          <QuickAdd id="day-quick-add" open={panel} onClose={closeQuick} onAdd={quickAdd} label="Add a to-do">
            <input
              className="ds-qa-box"
              value={todoForm.text}
              placeholder="What do you need to do?"
              aria-label="What needs doing?"
              autoComplete="off"
              enterKeyHint="done"
              autoFocus
              maxLength={DAY_TEXT_MAX}
              onChange={(e) => setTodoForm((f) => ({ ...f, text: e.target.value }))}
              onKeyDown={(e) => {
                if (e.key === 'Enter') { e.preventDefault(); quickAdd(); }
                if (e.key === 'Escape') { e.preventDefault(); closeQuick(); }
              }}
            />
            {quickNeeds && !todoForm.text.trim() && <div className="ds-panel-needs"><ErrorMessage>{TODO_NEEDS.text}</ErrorMessage></div>}
            {(todoForm.text.trim() || quickNeeds) && (
              <div className="day-qa-more">
                {/* The box and its mistake line are one item, so the line sits straight under the box (Stage E UI tester, 6). */}
                <div>
                  <Dropdown label={COMMIT_STRATEGY_OPTIONAL} options={strategyChoices(view.strategies)} value={todoForm.strategyId} onChange={(strategyId) => setTodoForm((f) => ({ ...f, strategyId }))} placeholder="Choose a Strategy" />
                </div>
              </div>
            )}
          </QuickAdd>
          {dayOptions.length ? (
            <MultiChoice
              variant="pick"
              ariaLabel="What will you do today?"
              options={inPickOrder(dayOptions)}
              values={pickOrder}
              onChange={choosePicks}
              side={pickSide}
              after={timeChip}
              // The group names only when something is carried over (no stray "This week" under the label).
              groups={dayOptions.some((o) => o.group === 'carried') ? dayGroups() : undefined}
            />
          ) : (
            <>
              {eye}
              <p className="day-quiet-line">Nothing is on this week’s list yet.</p>
            </>
          )}
          {/* No sprint running: the Backlog's to-dos sit in a quiet fold, never as the day's list (Phase 8a follow-up, step 4). Open while one of them is chosen. */}
          {backlogOptions.length > 0 && (
            <div className="day-backlog">
              <Collapsible summary="From your Backlog" defaultOpen={backlogOptions.some((o) => view.picks.includes(o.value))}>
                <MultiChoice
                  variant="pick"
                  ariaLabel="From your Backlog"
                  options={inPickOrder(backlogOptions)}
                  values={pickOrder}
                  onChange={choosePicks}
                  side={pickSide}
                  after={timeChip}
                />
              </Collapsible>
            </div>
          )}
          {!view.running && <p className="day-quiet-line">{view.inRecovery ? RECOVERY_DAY_LINE : 'No sprint is running, so today’s to-dos aren’t scored yet.'}</p>}
          {view.note && (
            <NotePanel className="day-note" label={view.note.label} after="If it needs doing, add it as a to-do.">{view.note.text}</NotePanel>
          )}
        </div>
      )),
    },
    {
      key: 'strategy',
      name: 'Strategy',
      question: 'Which of your Strategies does today move forward?',
      render: () => (!view.hasPlan ? noPlan : (
        <div className="day-narrow">
        <MultiChoice
          ariaLabel="Which of your Strategies does today move forward?"
          options={view.strategies}
          values={view.dayStrategies}
          onChange={chooseStrategies}
          max={MAX_DAY_STRATEGIES}
        />
        </div>
      )),
    },
    {
      key: 'risk',
      name: 'Risk',
      question: RISK_QUESTION,
      // The two parts of one thing stay on one screen (experience rule 48), and the screen as a
      // whole can be skipped (Tim, Stage E, decision 3). Next with a risk typed asks for its answer.
      check: () => (answers.risk.trim() && !answers.response.trim() ? RESPONSE_NEEDED : null),
      render: () => (
        <div className="day-stack">
          <TextBox ariaLabel={RISK_QUESTION} maxLength={DAY_TEXT_MAX} value={answers.risk} onChange={(risk) => change({ risk })} />
          <TextBox label={responseQuestion(answers.risk)} maxLength={DAY_TEXT_MAX} value={answers.response} onChange={(response) => change({ response })} />
        </div>
      ),
    },
    ...own.steps,
    {
      key: 'summary',
      name: 'Your day',
      // The same pattern as the review's "This was your day", with no
      // lines describing the screen (5e rules 1 and 5; Tim, 10 Nov).
      question: 'This was your plan',
      render: (tool) => {
        const strategyName = new Map(view.strategies.map((s) => [s.value, s.label]));
        return (
          <div>
            <GuidedSummary
              emptyWord="Skipped"
              addWhenEmpty
              onChange={tool.go}
              // A row whose question isn't asked (no plan: the to-dos and Strategies) isn't shown either, never
              // "Skipped" with an Add that opens nothing (the persona walks of 8 Dec, B48).
              rows={askedRows([
                { label: 'Sleep', value: sleepWords(answers), step: stepIndex('sleep') },
                ...(askPeak ? [{ label: leadUp.moment.name, editName: `what you’ll do for ${leadUp.moment.name}`, value: peakText.trim(), step: stepIndex('peak') }] : []),
                { label: 'Gratitude', value: answers.grateful.trim(), step: stepIndex('gratitude') },
                { label: 'How you want to be', value: answers.way.trim(), step: stepIndex('be') },
                {
                  label: 'To-dos',
                  // As the Do step shows it (Draft 11): the first numbered 1 with a small grey "Most important", no box (the Stage E UI tester's polish 9).
                  value: view.ordered.map((o, i) => (
                    <span key={o.value ?? i} className="day-sum-todo">
                      {`${i + 1}. ${o.label}`}
                      {o.kind === 'todo' && todoRowOf(o.id)?.planned_time && <><span className="ds-sr">,</span> <small className="day-sum-time">{clockText(todoRowOf(o.id).planned_time)}</small></>}
                      {i === 0 && <><span className="ds-sr">,</span> <small className="day-sum-most">{MOST_IMPORTANT}</small></>}
                    </span>
                  )),
                  step: stepIndex('do'),
                },
                { label: 'Strategies of the day', value: view.dayStrategies.map((id) => strategyName.get(id)), step: stepIndex('strategy') },
                { label: 'Biggest risk', value: answers.risk.trim(), sub: ifItHappens(answers.response), step: stepIndex('risk') },
              ])}
            />
            {view.score && (
              <div className="day-score">
                <Stat label={<TermInfo explain={PERFORMANCE_SCORE_EXPLAIN} helpKey="performance-score" label="How your Performance score is worked out">Performance score this week so far</TermInfo>} value={view.score.value} good={view.score.good} empty="Your score starts with your first log." />
              </div>
            )}
            {own.summary}
          </div>
        );
      },
    },
  ];
  // With no plan yet there are no to-dos or Strategies to choose: those steps don't show at all, never a screen that
  // only says "Build your plan" (NEXT.md 8 Dec 00:00, items 1 and 6: no dead-end steps). Build my plan stays on Home
  // and the Plan hub.
  const steps = dayStepsAsked(allSteps, view);

  // One eye per screen, beside its question (5e rules 10 and 29d): never a
  // second one in the body.
  for (const s of steps) if (!s.plain && !s.bare) s.eye = screenEye;

  // With no sprint running the sprint page only says so, so Finish and × go Home (B52, the persona walks of 8 Dec).
  const backTo = location.state?.from || (view?.running ? '/performance-sprint' : '/welcome');
  const [anyway, setAnyway] = useState(false);

  // Finish: newest choice wins for the day's to-dos as for its answers (syncQueue's newestWins): what the database
  // holds now is read, and every to-do another device chose and this one didn't goes, so the device finishing last
  // keeps its to-dos everywhere (the Stage D break-it tester). Offline, the read can't happen and the to-dos go as
  // chosen, change by change, as before.
  const finishTodos = async () => {
    if (!planId.current) return null;
    let held;
    try { held = await readDayPlanTodos(planId.current); } catch { return null; }
    const there = { todos: held.map((t) => t.todo_id), top: held.find((t) => t.is_top)?.todo_id || null };
    const ops = finishTodoOps(userId, planId.current, there, dbTodos.current);
    return ops.length ? sendInOrder(ops) : null;
  };

  const finish = async () => {
    if (planId.current && !(await sent(() => finishTodos()))) return false;
    const ok = await sendAnswers({ status: 'finished', finished_at: new Date().toISOString() });
    if (!ok) return false; // the tool lets Finish be tapped again
    setData((d) => ({ ...d, dayPlan: { ...(d.dayPlan || {}), status: 'finished' } }));
    clearAnswersDraft();
    clearDraft(userId, draftName(date));
    clearGuideDraft(stepKey(userId, date));
    // CHOICE: Home doesn't show the day's to-dos until Phase 4, so the
    // toast says where they are now.
    toast.show(view.running ? 'Your day is set, and your to-dos are in this week’s sprint.' : 'Your day is set.');
    navigate(backTo, { replace: true });
  };

  const close = () => {
    if (waiting.current) sendAnswers();
    if (!view.finished) toast.show(DAILY_PLAN.closed);
    else {
      // Looking at a finished one never makes it part-way again (Tim, 5
      // Nov): any change is already sent, so the device forgets the step
      // and the typing, and Home's Carry on never lists it.
      clearAnswersDraft();
      clearDraft(userId, draftName(date));
      clearGuideDraft(stepKey(userId, date));
    }
    navigate(backTo, { replace: true });
  };

  // A paused tool is a gate (Tim, 5 Nov, 11:09): in Recovery, only the
  // calm screen, until they choose to go on (this visit only).
  if (view.inRecovery && !anyway && !view.finished) {
    return (
      <div className="ui-root plan-builder-wait">
        <GuidedTool
          name="Daily plan"
          steps={[{
            key: 'paused',
            name: 'Paused',
            plain: true,
            render: (tool) => (
              <PausedGate
                toolName="Daily plan" anywayLabel="Start my daily plan anyway"
                headingRef={tool.headingRef}
                onBack={() => navigate(location.state?.from || '/recovery/today', { replace: true })}
                onAnyway={() => setAnyway(true)}
              />
            ),
          }]}
          onClose={() => navigate(backTo, { replace: true })}
        />
      </div>
    );
  }

  return (
    <div className="ui-root plan-builder-wait sf-page">
      <StepFrame
        name={date === today ? DAILY_PLAN.name : `${DAILY_PLAN.name}, ${dayName(date, today)}`}
        toolName={DAILY_PLAN.name}
        steps={steps}
        saveState={save}
        draftKey={stepKey(userId, date)}
        initialStep={view.finished || date < today ? 'summary' : undefined}
        onClose={close}
        onFinish={finish}
      />
    </div>
  );
}

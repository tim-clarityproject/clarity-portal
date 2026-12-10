import { useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { AuthContext } from '../../context/AuthContext';
import DesignHeader from '../../components/DesignHeader';
import {
  AddLink,
  AddTodoPanel,
  CardHead,
  PageOpening,
  AddWinPanel,
  Button,
  Choice,
  Collapsible,
  ExpandList,
  GuidedTool,
  InlineChoice,
  Loading,
  LoggingWeekRow,
  ObjectiveFigureRow,
  PatternCard,
  Section,
  Stat,
  TermInfo,
  StatGroup,
  StatusAction,
  SwitchRow,
  TextBox,
  TodoList,
  TodoRow,
  WhoSees,
  clearGuideDraft,
  useToast,
  LoadError,
  PdfDownload,
} from '../../components/design';
import { PERFORMANCE_SCORE_EXPLAIN } from '../../lib/performance/scoreExplain';
import { useCachedLoad } from '../../lib/pageCache';
import { clearDraft, useDraft } from '../../lib/drafts';
import { friendlyError } from '../../lib/friendlyError';
import { isOnline } from '../../lib/connection';
import { keepForLater, newId, saveOrQueue, useQueueState, waitingFor, waitingToSend } from '../../lib/syncQueue';
import { useSendWaiting } from '../../lib/sendWaiting';
import { toStored } from '../../lib/units';
import {
  createDebrief,
  debriefAnswersOp,
  freezeWeek,
  habitLogOp,
  loadDebrief,
  loadDebriefRow,
  objectiveFigureOp,
  saveHabitLog,
  saveMilestoneReached,
  saveTodo,
  editCommitTodo,
  moveTodo,
  saveWin,
  setTodoDeleted,
  setTodoWhen,
  setWinDeleted,
} from '../../lib/performance/api';
import { useLatestWhenSuperseded } from '../../lib/performance/hooks';
import {
  DEBRIEF_TEXT_MAX,
  STRESS_OPTIONS,
  STRESS_QUESTION,
  dayName,
  debriefAnswersFromRow,
  debriefAnswersToRow,
  debriefHeading,
  debriefView,
  figureChange,
  finishToast,
  OBJECTIVE_RATING_OPTIONS,
  ratingOption,
  shareLine,
  yourDaysLine,
} from '../../lib/performance';
import { debriefPattern, patternCardWords } from '../../lib/performance/patterns';
import { usePatterns } from './usePatterns';
import { useOwnToolSteps } from '../../components/ownQuestions/ownSteps';
import { B2_LINES } from '../../content/pageLines/client';
import './performance.css';
import { useAppToday } from '../../lib/performance/dayZone';
import { TOOL_CLOSED } from '../../content/pageLines/client';
import { COMMIT_NEEDED, FIRST_DAY_NEEDED, LATE_FIRST_QUESTION, MONDAY_QUESTION } from '../../lib/performance/commitQuestions';
import { commitStrategyOf, commitTodoOf, pickValue } from '../../lib/draft6Tools/commitTodo';
import { withTodoMoved } from '../../lib/performance/sprintPage';
import { FILL_DAYS_LINE, FIRST_LOG_LINE, hasEmptyDay } from '../../lib/performance/debrief';
import { commitStillThere, commitToShow, keepCommit, readCommit, withCommitEdited } from '../../lib/performance/commitKept';
import CommitTodo from './CommitTodo';
import CoachingCommitments from './CoachingCommitments';
import {
  NOT_LOWER_MAX,
  RATING_OPTIONS,
  dropScaling,
  keepScaling,
  notLowerQuestion,
  readScaling,
  scalingKnown,
  scalingChoice,
  scalingFrom,
  scalingOp,
  scalingQuestion,
  scalingSummaryLine,
  scalingAnswered,
  scalingToRow,
} from '../../lib/performance/debriefScaling';

// The Weekly performance debrief (mock-up M1, R.debrief, read in full with
// its notes; decisions "Weekly performance debrief"). One guided tool,
// one question per screen on phone and desktop, with the % complete bar
// (the approved rule over M1's step list) and "~5 minutes" ("No more than
// 5 minutes"):
//   Scaling     "Out of 10, how did week 3 go?" (one tap, 1 to 10), then
//               "Why not a [n-1]?" (Stage D, Draft 11; question rule 21;
//               none after a 1), kept as week_rating and not_lower once
//               migration 069 is there, on the device until then
//               (debriefScaling.js)
//   Numbers     "Here's week 3 in numbers.": every habit's seven days, grouped by
//               Strategy, with its total and score; Unplanned wins
//   Stress      the agreed question, Not at all to Very much, "Only you"
//               always: it is never shared
//   Objectives  "Where are your Outcome Objectives now?" a figure for each
//               number or rating (M9, objective_figures), Mark as done for
//               a milestone
//   Went well   with "Your days" (the week's Daily review entries) folded
//   In the way, "What will you change next week?" (Stage D, Draft 11; saved as adjust)
//   Next week   the open to-dos that roll over and next week's, Add to-do
//               (into the sprint, next week chosen)
//   Monday      "What will you do first on Monday?" (Stage D, Draft 11), the
//               commit question: a to-do in next week, or the Backlog
//   Summary     the week's score (mint and a glow at or above the
//               standard), the usual range, the debrief streak (M11), and
//               Share with [coach] when there is a coach; Finish my debrief
//
// The window (M0.4, audit 2.4): /performance-sprint/debrief opens the week
// whose window is open, from its last 3 days until 3 days after it ends;
// /performance-sprint/debrief/:sprintId/:week opens a given week. Before
// its window, or once closed with no debrief done, the page says so (a
// closed week shows its score). A finished debrief opens on its summary
// and can still be changed (experience rule 7).
//
// Finishing marks the debrief finished, then finalises the week's score
// through the database's own freeze_week when online with nothing waiting
// (otherwise the sprint page freezes it on its next visit). Every figure
// comes from src/lib/scores through src/lib/performance (debriefView).
//
// Everything saves as it goes, as the daily tools do: the answers into the
// week's weekly_debriefs row a moment after typing pauses, logs, figures,
// wins and to-dos at once, all through the offline queue (Saving, Will
// sync, Saved) with the version it was based on. Typing is kept as a
// draft on the device and the step is remembered, so a refresh carries on.
//
// Sharing (decisions, confirmed 21 Oct): Share with [coach] starts off,
// and switching it on sets weekly_debriefs.shared_with_coach, nothing
// more. What the coach may read of it (this week's scores, the objective
// figures and the three answers, never stress) comes with the coach's view
// in Phase 6a, through a checked read (progress.md, Step 3).

const SAVE_AFTER_MS = 800;
const LOG_AFTER_MS = 700;
const SAVE_ERROR = 'That didn’t save. Check your connection and try again.';
const toText = (v) => (v == null ? '' : String(v));
const parseTyped = (text) => {
  const t = (text || '').replace(',', '.');
  if (t === '' || t === '.') return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
};
const emptyWin = (day) => ({ text: '', strategyIds: [], impact: 2, day });
const emptyTodo = (week) => ({ text: '', strategyId: null, impact: 2, week });
const nameOf = (sprintId, week) => `${sprintId}:${week}`;

export default function WeeklyDebrief() {
  const { user } = useContext(AuthContext);
  const userId = user?.id;
  // The day the page opened on, kept while it stays open: a tool carried
  // past midnight stays on its day (and step) when the page redraws. Fixed
  // only once the person's saved zone is known (B429), re-keyed if it changes.
  const today = useAppToday(userId);
  if (!today) return <div className="ui-root plan-builder-wait"><Loading label="Loading your week" className="ds-loading--page" /></div>;
  return <WeeklyDebriefOn userId={userId} today={today} />;
}

function WeeklyDebriefOn({ userId, today }) {
  const params = useParams();
  const pinned = params.sprintId && /^\d+$/.test(params.week || '') ? { sprintId: params.sprintId, week: Number(params.week) } : null;
  const loaded = useCachedLoad({
    userId,
    name: pinned ? `debrief:${nameOf(pinned.sprintId, pinned.week)}` : 'debrief:now',
    load: () => loadDebrief(userId, { ...(pinned || {}), today }),
    deps: [pinned?.sprintId, pinned?.week, today],
  });
  useLatestWhenSuperseded(loaded.reload);
  const view = useMemo(() => (loaded.data ? debriefView(loaded.data, { today }) : null), [loaded.data, today]);

  if (!loaded.data && loaded.error) {
    return (
      <Shell>
        <LoadError>Your debrief didn’t load. Check your connection and try again.</LoadError>
      </Shell>
    );
  }
  if (!view) {
    return <div className="ui-root plan-builder-wait"><Loading label="Loading your week" className="ds-loading--page" /></div>;
  }
  if (view.state !== 'open') return <NotOpen view={view} />;
  return <DebriefFlow key={nameOf(view.sprintId, view.week)} userId={userId} today={today} loaded={loaded} view={view} />;
}

function Shell({ children }) {
  const navigate = useNavigate();
  return (
    <div className="ui-root">
      <DesignHeader />
      <div className="plan-page ipp-page">
        <PageOpening title="Weekly performance debrief" line={B2_LINES.debrief} />
        {children}
        <div className="ds-actions ipp-actions">
          <Button onClick={() => navigate('/performance-sprint')}>Open my sprint</Button>
        </div>
      </div>
    </div>
  );
}

// No week to debrief today: when the next one opens, or a closed week's score.
function NotOpen({ view }) {
  const navigate = useNavigate();
  const nextLine = view.next ? `Your next debrief opens on ${dayName(view.next.opensOn, view.today)}, in the last 3 days of week ${view.next.week}.` : null;
  let lines;
  if (view.state === 'none') {
    lines = nextLine ? ['No debrief is open today.', nextLine] : ['No sprint is running, so there’s no week to debrief.'];
  } else if (view.state === 'before') {
    lines = [`The debrief for week ${view.week} opens on ${view.opensOn}.`];
  } else {
    lines = [`The debrief for week ${view.week} closed on ${view.closedOn}.`];
  }
  // Another week's debrief open today says so (an old week's link), else when the next opens.
  const openLine = view.openNow ? `The debrief for week ${view.openNow.week} is open now.` : null;
  if (openLine && view.state !== 'none') lines.push(openLine);
  else if (nextLine && view.state === 'closed') lines.push(nextLine);
  return (
    <Shell>
      <div className="deb-closed">
        {lines.map((l) => <p key={l}>{l}</p>)}
      </div>
      {openLine && (
        <div className="ds-actions deb-open-now">
          <Button variant="primary" onClick={() => navigate('/performance-sprint/debrief')}>Start my debrief</Button>
        </div>
      )}
      {view.state === 'closed' && (
        <div className="deb-closed-score">
          <Stat
            label={view.score ? <TermInfo explain={PERFORMANCE_SCORE_EXPLAIN} helpKey="performance-score" label="How your Performance score is worked out">{`Week ${view.week} Performance score`}</TermInfo> : `Week ${view.week} Performance score`}
            value={view.score ? `${view.score.value}%` : 'None'}
            good={Boolean(view.score?.good)}
            note={view.score ? null : 'Nothing was planned this week.'}
          />
        </div>
      )}
    </Shell>
  );
}


/** The weekly debrief's pattern (rule 17) or its one logging-gap line (rule 22), marked as shown once seen. */
function DebriefPattern({ shown, names, onShown, onAct }) {
  const marked = useRef(false);
  useEffect(() => {
    if (marked.current) return;
    marked.current = true;
    onShown();
  }, [onShown]);
  if (shown.kind === 'gap') {
    return (
      <Section title="Patterns in your numbers" as="h3" className="deb-pattern">
        {shown.lines.map((l) => <p key={l} className="day-quiet-line">{l}</p>)}
      </Section>
    );
  }
  return (
    <Section title="A new pattern in your numbers" as="h3" className="deb-pattern">
      <PatternCard card={patternCardWords(shown.card, names)} onAct={onAct} />
    </Section>
  );
}

function DebriefFlow({ userId, today, loaded, view }) {
  const { user } = useContext(AuthContext);
  const navigate = useNavigate();
  const location = useLocation();
  const toast = useToast();
  const queue = useQueueState();
  const { data, setData } = loaded;
  const { sprintId, week } = view;
  const key = nameOf(sprintId, week);
  // A new pattern arrives here, at most one a week (pattern rule 17), or a
  // logging gap is explained once (rule 22). What showed first stays for
  // this visit, even once it is marked as shown.
  const pat = usePatterns(today);
  const patFirst = useRef(null);
  const patNow = useMemo(() => debriefPattern(pat.state, key, pat.built || {}), [pat.state, pat.built, key]);
  if (!patFirst.current && patNow && !pat.checking) patFirst.current = patNow;
  const patShown = patFirst.current;

  // The commit's to-do, once made: its words and Strategy come back with the answers, and an edit edits it (F1).
  const commitName = `debrief:${sprintId}:${week}`;
  // The sprint's to-dos and the Backlog: a commit moved to the Backlog is still the commit (F2). Gone from both once
  // deleted on any device, so the box comes back empty and the next commit makes a new one (F3).
  const commitRows = (d) => (Array.isArray(d.todos) ? [...d.todos, ...(d.backlogTodos || [])] : undefined);
  const madeCommit = (d = data) => {
    const kept = readCommit(userId, commitName);
    return commitToShow({ todos: commitRows(d), source: 'debrief', sourceId: d.debrief?.id || debriefId.current, kept, waiting: Boolean(kept && waitingFor(userId, 'todos', kept.id)) });
  };
  const commitLive = (c, d = data) => commitStillThere(commitRows(d), c, { waiting: waitingFor(userId, 'todos', c?.id) });
  const withCommit = (a, d = data) => {
    if (a.mondayTodo && commitLive(a.mondayTodo, d)) return a;
    const base = a.mondayTodo ? { ...a, mondayTodo: null } : a;
    const c = madeCommit(d);
    return c ? { ...base, monday: base.monday || c.text, mondayStrategy: base.mondayStrategy || c.strategyId, mondayTodo: c } : base;
  };
  const debriefId = useRef(data.debrief?.id || null);
  const [answers, setAnswers] = useState(() => withCommit(debriefAnswersFromRow(data.debrief, readScaling(userId, sprintId, week))));
  const [shared, setShared] = useState(() => Boolean(data.debrief?.shared_with_coach));
  const [save, setSave] = useState('idle');
  const [typed, setTyped] = useState({});      // habit:day -> what is in the box
  const [figTyped, setFigTyped] = useState({}); // objective id -> what is in the box
  const [panel, setPanel] = useState(null);    // 'win' | 'todo'
  const [winForm, setWinForm] = useState(() => emptyWin(view.winDays[view.winDays.length - 1]?.value));
  const [todoForm, setTodoForm] = useState(() => emptyTodo(view.nextWeek?.number ?? null));

  const creating = useRef(null);
  const typedYet = useRef(false);
  const timer = useRef(null);
  const waiting = useRef(null);
  const answersRef = useRef(answers);
  const logTimers = useRef({});
  const logsWaiting = useRef({}); // habit:day -> { habitId, day, value }
  const figTimers = useRef({});
  const figsWaiting = useRef({}); // objective id -> op
  const figIds = useRef({});      // objective id -> this debrief's figure row id
  useEffect(() => { answersRef.current = answers; }, [answers]);
  useEffect(() => { if (data.debrief?.id) debriefId.current = data.debrief.id; }, [data.debrief?.id]);
  useEffect(() => {
    if (!typedYet.current && data.debrief?.updated_at) {
      setAnswers(withCommit(debriefAnswersFromRow(data.debrief, readScaling(userId, sprintId, week))));
      setShared(Boolean(data.debrief.shared_with_coach));
    }
  }, [data.debrief?.updated_at]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (save === 'offline' && queue.waiting === 0 && queue.failed === 0) setSave('saved');
    if (save === 'offline' && queue.failed > 0) setSave('failed');
  }, [save, queue.waiting, queue.failed]);

  const { clear: clearAnswersDraft } = useDraft({
    userId,
    name: `debrief:${key}`,
    value: answers,
    ready: true,
    onRestore: (d) => {
      if (!d || typeof d !== 'object') return;
      typedYet.current = true;
      setAnswers((a) => withCommit({ ...a, ...d }));
    },
  });
  const { clear: clearWinDraft } = useDraft({
    userId,
    name: `debrief:${key}:win`,
    value: panel === 'win' ? winForm : null,
    ready: true,
    onRestore: (d) => { if (d?.text) { setWinForm(d); setPanel('win'); } },
  });
  const { clear: clearTodoDraft } = useDraft({
    userId,
    name: `debrief:${key}:todo`,
    value: panel === 'todo' ? todoForm : null,
    ready: true,
    onRestore: (d) => { if (d?.text) { setTodoForm(d); setPanel('todo'); } },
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

  // The week's debrief row, made once with its id from the device, so the
  // to-dos added for next week can name it at once, offline too.
  const ensureDebrief = () => {
    if (debriefId.current) return Promise.resolve(debriefId.current);
    if (!creating.current) {
      creating.current = (async () => {
        const id = newId();
        const r = await createDebrief(userId, id, sprintId, week);
        let real = id;
        if (r?.status === 'saved' && !r.data?.length) real = (await loadDebriefRow(userId, sprintId, week))?.id || id;
        // A device that has never read a debrief row with 069's columns reads the new one once (select=*, noteScaling),
        // so its first answer goes to the row on this visit rather than waiting on the device (Tim, 30 Nov).
        else if (r?.status === 'saved' && !scalingKnown()) await loadDebriefRow(userId, sprintId, week).catch(() => null);
        debriefId.current = real;
        setData((d) => ({ ...d, debrief: { ...(d.debrief || {}), id: real, sprint_id: sprintId, sprint_week: week, status: d.debrief?.status || 'draft' } }));
        return real;
      })().catch((e) => {
        creating.current = null;
        throw e;
      });
    }
    return creating.current;
  };

  // The row's answers, with the scaling pair only once 069's columns are there (debriefScaling.js).
  // Only once this page has an answer time (Tim, 30 Nov: the later answer wins), so a tab that never answered never
  // sends an empty pair over another device's answer.
  const rowOf = (a) => ({ ...debriefAnswersToRow(a), ...(scalingKnown() && scalingAnswered(a) ? scalingToRow(a) : {}) });
  const answersOp = (a, extra = {}) => debriefAnswersOp(userId, sprintId, week, { ...rowOf(a), ...extra });

  const sendAnswers = (extra = {}) => {
    clearTimeout(timer.current);
    timer.current = null;
    waiting.current = null;
    const a = answersRef.current;
    return sent(async () => {
      await ensureDebrief();
      setData((d) => ({ ...d, debrief: { ...(d.debrief || {}), ...rowOf(a), ...extra } }));
      const r = await saveOrQueue(userId, extra.status === 'finished' ? { ...answersOp(a, extra), newestWins: true } : answersOp(a, extra)); // Finish: newest choice wins
      // Saved (or waiting in the queue) with the row: the device's copy of the scaling pair goes.
      if (scalingKnown() && r?.status !== 'superseded') dropScaling(userId, sprintId, week);
      return r;
    });
  };

  const change = (patch) => {
    typedYet.current = true;
    setSave('saving');
    // The scaling pair carries the time it was answered on this device (069's week_rating_at: the later answer wins).
    const stamped = 'weekRating' in patch || 'notLower' in patch ? { ...patch, weekRatingAt: new Date().toISOString() } : patch;
    setAnswers((a) => ({ ...a, ...stamped }));
  };

  // Before 069, the scaling pair is kept on the device for this week (debriefScaling.js).
  useEffect(() => {
    keepScaling(userId, sprintId, week, answers);
  }, [userId, sprintId, week, answers.weekRating, answers.notLower]); // eslint-disable-line react-hooks/exhaustive-deps

  // Kept on this device before 069 ran, and the row has the columns now: sent once. Looked at again whenever the row
  // arrives or changes, so the fresh row that first shows 069 sends them on that same visit (the functionality tester,
  // Stage E, P1). Decided on a fresh read of the row, never the page's cached copy, and only the pair is sent, never
  // the other answers (the break-it tester, Stage E, F1); the latest answer wins, and an older one is dropped quietly
  // (Q1; scalingChoice).
  const scalingSent = useRef(false);
  const knownNow = scalingKnown();
  useEffect(() => {
    if (scalingSent.current) return;
    const kept = readScaling(userId, sprintId, week);
    if (!kept || !knownNow) return;
    scalingSent.current = true;
    (async () => {
      let row;
      try {
        row = await loadDebriefRow(userId, sprintId, week);
      } catch {
        scalingSent.current = false; // offline: looked at again when the row next arrives
        return;
      }
      const choice = scalingChoice(kept, row);
      if (choice === 'wait') {
        scalingSent.current = false; // no row yet: the page's first save sends them with it
        return;
      }
      const pair = choice === 'send' ? scalingFrom(null, kept) : scalingFrom(row, null);
      if (choice === 'send') {
        try {
          const r = await saveOrQueue(userId, scalingOp(userId, sprintId, week, kept));
          if (r?.status === 'superseded') { scalingSent.current = false; return; }
        } catch {
          scalingSent.current = false;
          return;
        }
      }
      dropScaling(userId, sprintId, week);
      setData((d) => ({ ...d, debrief: d.debrief ? { ...d.debrief, ...scalingToRow(pair) } : d.debrief }));
      setAnswers((a) => (a.weekRating === pair.weekRating && a.notLower === pair.notLower && a.weekRatingAt === pair.weekRatingAt ? a : { ...a, ...pair }));
    })();
  }, [knownNow, data.debrief?.updated_at, data.debrief?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // Set only when it isn't already: a state set in an effect is a default-priority update, and one left waiting while
  // keystrokes keep coming (each a sync render) is counted by React as a nested update, so ~50 characters typed in one
  // burst threw "Maximum update depth exceeded" and lost a character (the functionality tester, Stage E, F2).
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

  // Logs and figures still waiting for their delay: kept on the device when
  // the page is closed or refreshed, sent now when it is left.
  const takeWaiting = () => {
    Object.values(logTimers.current).forEach((t) => clearTimeout(t));
    Object.values(figTimers.current).forEach((t) => clearTimeout(t));
    logTimers.current = {};
    figTimers.current = {};
    const logs = Object.values(logsWaiting.current);
    const figs = Object.values(figsWaiting.current);
    logsWaiting.current = {};
    figsWaiting.current = {};
    return { logs, figs };
  };
  useEffect(() => {
    const onHide = () => {
      const w = takeWaiting();
      w.logs.forEach((l) => keepForLater(userId, habitLogOp(userId, l.habitId, l.day, l.value)));
      w.figs.forEach((op) => keepForLater(userId, op));
      if (!waiting.current || !debriefId.current) return;
      keepForLater(userId, answersOp(waiting.current));
      waiting.current = null;
      clearTimeout(timer.current);
    };
    window.addEventListener('pagehide', onHide);
    return () => {
      window.removeEventListener('pagehide', onHide);
      const w = takeWaiting();
      w.logs.forEach((l) => { saveHabitLog(userId, l.habitId, l.day, l.value).catch(() => null); });
      w.figs.forEach((op) => { saveOrQueue(userId, op).catch(() => null); });
      if (waiting.current) {
        clearTimeout(timer.current);
        const a = waiting.current;
        waiting.current = null;
        ensureDebrief().then(() => saveOrQueue(userId, answersOp(a))).catch(() => null);
      }
    };
    // Once, for the page's life.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ------------------------------------------------------------ numbers

  const putLog = (habitId, day, value, { delay = 0 } = {}) => {
    setData((d) => {
      const others = (d.logs || []).filter((l) => !(l.sprint_habit_id === habitId && l.local_date === day));
      const before = (d.logs || []).find((l) => l.sprint_habit_id === habitId && l.local_date === day);
      return {
        ...d,
        logs: value == null ? others : [...others, { id: before?.id || `device-${habitId}-${day}`, sprint_habit_id: habitId, local_date: day, value, to_confirm: false }],
      };
    });
    const k = `${habitId}:${day}`;
    clearTimeout(logTimers.current[k]);
    const go = () => {
      delete logTimers.current[k];
      delete logsWaiting.current[k];
      return sent(() => saveHabitLog(userId, habitId, day, value));
    };
    if (!delay) {
      delete logsWaiting.current[k];
      return go();
    }
    setSave('saving');
    logsWaiting.current[k] = { habitId, day, value };
    logTimers.current[k] = setTimeout(go, delay);
    return Promise.resolve(true);
  };

  const typeNumber = (h, day, text) => {
    if (h.measure === 'rating' && text !== '' && !/^[1-5]$/.test(text)) return;
    const shown = parseTyped(text);
    if ((h.measure === 'count' || h.measure === 'count_limit') && shown != null && (!Number.isInteger(shown) || shown > h.top)) return;
    setTyped((t) => ({ ...t, [`${h.id}:${day}`]: text }));
    const stored = h.measure === 'amount' ? toStored(shown, h.storedUnit, data.personSettings?.units) : shown;
    putLog(h.id, day, stored, { delay: LOG_AFTER_MS });
  };

  const leaveNumber = (h, day) => {
    const k = `${h.id}:${day}`;
    if (logTimers.current[k]) {
      const w = logsWaiting.current[k];
      clearTimeout(logTimers.current[k]);
      delete logTimers.current[k];
      delete logsWaiting.current[k];
      sent(() => saveHabitLog(userId, h.id, day, w?.value ?? null));
    }
    setTyped((t) => {
      const next = { ...t };
      delete next[k];
      return next;
    });
  };

  // Once a week: the tick logs the week's last day it can (today, or the
  // week's end); untick clears every day logged.
  const tickWeekly = (h, done) => {
    if (done) {
      putLog(h.id, view.figureDay, 1);
      return;
    }
    Object.entries(h.values).filter(([, v]) => v > 0).forEach(([day]) => putLog(h.id, day, null));
  };

  // ------------------------------------------------------------ wins and to-dos

  const addWin = async (form) => {
    const id = newId();
    const strategyIds = [...form.strategyIds];
    const row = { id, what: form.text.trim(), local_date: form.day, impact: form.impact, deleted_at: null };
    setData((d) => ({
      ...d,
      wins: [...(d.wins || []), row],
      winLinks: [...(d.winLinks || []), ...strategyIds.map((s) => ({ win_id: id, strategy_id: s }))],
    }));
    setPanel(null);
    setWinForm(emptyWin(form.day));
    clearWinDraft();
    // The database saves every win to Confidence Bank too (wins_to_evidence).
    const ok = await sent(() => saveWin(userId, { id, what: row.what, date: row.local_date, impact: row.impact, strategyIds }));
    if (!ok) {
      setData((d) => ({ ...d, wins: (d.wins || []).filter((w) => w.id !== id) }));
      setWinForm(form);
      setPanel('win');
      return;
    }
    const names = view.strategies.filter((s) => strategyIds.includes(s.value));
    toast.saved({
      message: `Win added to ${names.length === 1 ? names[0].label : `${names.length} Strategies`} and your confidence bank.`,
      onUndo: () => {
        setData((d) => ({ ...d, wins: (d.wins || []).filter((w) => w.id !== id) }));
        sent(() => setWinDeleted(userId, id, new Date().toISOString()));
      },
    });
  };

  const addTodo = async (form) => {
    const id = newId();
    const row = { id, strategy_id: form.strategyId, text: form.text.trim(), impact: form.impact, sprint_id: sprintId, planned_week: form.week, created_on: today, done_on: null, source: 'debrief', move_on: null, deleted_at: null };
    setData((d) => ({ ...d, todos: [...(d.todos || []), row] }));
    setPanel(null);
    setTodoForm(emptyTodo(view.nextWeek?.number ?? null));
    clearTodoDraft();
    const ok = await sent(async () => {
      const source = await ensureDebrief();
      return saveTodo(userId, { id, strategyId: row.strategy_id, text: row.text, impact: row.impact, sprintId, week: row.planned_week, createdOn: today, source: 'debrief', sourceId: source });
    });
    if (!ok) {
      setData((d) => ({ ...d, todos: (d.todos || []).filter((t) => t.id !== id) }));
      setTodoForm(form);
      setPanel('todo');
      return;
    }
    toast.saved({
      message: `Added to week ${form.week}.`,
      onUndo: () => {
        setData((d) => ({ ...d, todos: (d.todos || []).filter((t) => t.id !== id) }));
        sent(() => setTodoDeleted(userId, id, new Date().toISOString()));
      },
    });
  };

  // The Monday commit (Draft 11) as one to-do: made once, then its words and Strategy follow an edit.
  const committingMonday = useRef(false);
  // B434 (NEXT.md 10 Dec 06:22 answer 6): the Strategy is optional and never pre-picked, as every other commit's (B378):
  // nothing picked, or None of these, keeps the step as a to-do with no Strategy on its own day (134), outside the
  // sprint's weeks: Monday's (view.mondayOn) or a late debrief's picked day.
  const commitMonday = async () => {
    const sid = commitStrategyOf(answersRef.current.mondayStrategy, view.strategies, true);
    const t = commitTodoOf(answersRef.current.monday, sid, view.strategies);
    if (!t || committingMonday.current) return;
    // The to-do it already made (answers, the rows on screen or this device), so a reopened debrief never makes a second.
    const inAnswers = answersRef.current.mondayTodo;
    const had = (inAnswers && commitLive(inAnswers) ? inAnswers : null) || madeCommit();
    // B465 (NEXT.md 10 Dec 12:22, Need): the time is picked, never typed (Quick add's TimePick, as Todoist's), and kept
    // on the to-do's day (107): Monday's, or a late debrief's picked day. Only this field changed.
    const pickedDay = view.late && view.firstDays.some((d) => d.value === answersRef.current.mondayOn) ? answersRef.current.mondayOn : null;
    const time = /^\d{2}:\d{2}$/.test(answersRef.current.mondayTime || '') ? answersRef.current.mondayTime : null;
    if (had && had.text === t.text && (had.strategyId || null) === t.strategyId) {
      if (!answersRef.current.mondayTodo) change({ mondayTodo: had });
      // Only the time changed: it moves on its to-do, the day kept (or Monday's when it had none).
      const row = had.id ? [...(data?.todos || []), ...(data?.backlogTodos || [])].find((x) => x.id === had.id) : null;
      const hadTime = row ? (row.planned_time ? String(row.planned_time).slice(0, 5) : null) : had.time || null;
      if (had.id && hadTime !== time) {
        const on = row?.planned_on || pickedDay || view.mondayOn || today;
        const patch = (x) => (x.id === had.id ? { ...x, planned_on: on, planned_time: time } : x);
        setData((d) => ({ ...d, todos: (d.todos || []).map(patch), backlogTodos: d.backlogTodos ? d.backlogTodos.map(patch) : d.backlogTodos }));
        change({ mondayTodo: { ...had, time } });
        sent(() => setTodoWhen(userId, had.id, { on, time }));
      }
      return;
    }
    committingMonday.current = true;
    try {
      const commit = (id) => {
        change({ mondayTodo: { id, text: t.text, strategyId: t.strategyId, time } });
        keepCommit(userId, commitName, { id, text: t.text, strategyId: t.strategyId });
      };
      // An edit edits its to-do in place: only the words and Strategy, so a week or the Backlog the person moved it
      // to stays (Tim, 30 Nov; the break-it tester, Stage E, F2). One deleted since (any device) is never edited: the
      // edit finds nothing and a new to-do is made (F3).
      const editId = had?.id || readCommit(userId, commitName)?.id || null;
      if (editId) {
        setData((d) => ({ ...d, todos: withCommitEdited(d.todos, editId, t), backlogTodos: d.backlogTodos ? withCommitEdited(d.backlogTodos, editId, t) : d.backlogTodos }));
        commit(editId);
        let gone = false;
        await sent(async () => {
          const r = await editCommitTodo(userId, editId, t);
          gone = r?.status === 'saved' && !r.data?.length;
          return r;
        });
        // B434: a Strategy taken off takes it out of the sprint's weeks onto its day, as 134's own to-dos are (CheckIn's).
        if (!gone && !t.strategyId && had?.strategyId) {
          const out = { sprintId: null, week: null, on: pickedDay || view.mondayOn || today };
          setData((d) => ({ ...d, ...withTodoMoved(d, editId, out) }));
          sent(() => moveTodo(userId, editId, out));
        }
        if (!gone) return;
        setData((d) => ({ ...d, todos: (d.todos || []).filter((x) => x.id !== editId), backlogTodos: d.backlogTodos ? d.backlogTodos.filter((x) => x.id !== editId) : d.backlogTodos }));
      }
      const id = newId();
      const own = !t.strategyId;
      const week = own ? null : view.nextWeek?.number ?? null;
      // A late debrief's day (C7-T3): the to-do keeps the day picked, in the running week (or the Backlog after the
      // sprint's last week), as a tool's commit does (107). With no Strategy (B434) it is filed on its day: the picked
      // day, else Monday's.
      // A time needs its day (107): Monday's when none was picked.
      const plannedOn = own || time ? pickedDay || view.mondayOn || null : pickedDay;
      const plannedTime = plannedOn ? time : null;
      const row = { id, strategy_id: t.strategyId, text: t.text, impact: 2, sprint_id: week == null || own ? null : sprintId, planned_week: week, created_on: today, done_on: null, source: 'debrief', source_id: debriefId.current, move_on: null, deleted_at: null, planned_on: plannedOn, planned_time: plannedTime };
      setData((d) => ({ ...d, todos: [...(d.todos || []).filter((x) => x.id !== id), row] }));
      commit(id);
      await sent(async () => {
        const source = await ensureDebrief();
        return saveTodo(userId, { id, strategyId: t.strategyId, text: t.text, impact: 2, sprintId: own ? null : sprintId, week, createdOn: today, source: 'debrief', sourceId: source, plannedOn, plannedTime });
      });
    } finally {
      committingMonday.current = false;
    }
  };

  // ------------------------------------------------------------ objectives

  const typeFigure = (o, text) => {
    if (o.kind === 'rating' && text !== '' && !/^(10|[0-9](\.5)?)$/.test(text)) return;
    setFigTyped((t) => ({ ...t, [o.id]: text }));
    const value = parseTyped(text);
    // One figure row per objective and debrief, whatever is typed and cleared.
    if (!figIds.current[o.id]) figIds.current[o.id] = o.figureId || newId();
    const id = figIds.current[o.id];
    const op = objectiveFigureOp(userId, { id, objectiveId: o.id, value, recordedOn: view.figureDay, sprintId, sprintWeek: week });
    setData((d) => {
      const others = (d.figures || []).filter((f) => f.id !== id);
      return {
        ...d,
        figures: value == null ? others : [...others, { id, objective_id: o.id, value, recorded_on: view.figureDay, sprint_id: sprintId, sprint_week: week, created_at: new Date().toISOString() }],
      };
    });
    clearTimeout(figTimers.current[o.id]);
    setSave('saving');
    figsWaiting.current[o.id] = op;
    figTimers.current[o.id] = setTimeout(() => {
      delete figTimers.current[o.id];
      delete figsWaiting.current[o.id];
      sent(() => saveOrQueue(userId, op));
    }, LOG_AFTER_MS);
  };

  const markReached = async (o, done) => {
    const on = done ? view.figureDay : null;
    const before = data.objectives.find((r) => r.id === o.id)?.reached_on ?? null;
    const set = (v) => setData((d) => ({ ...d, objectives: d.objectives.map((r) => (r.id === o.id ? { ...r, reached_on: v } : r)) }));
    set(on);
    const ok = await sent(() => saveMilestoneReached(userId, o.id, on));
    if (!ok) {
      set(before);
      return;
    }
    if (done) {
      toast.saved({
        message: `${o.name} is marked as reached.`,
        onUndo: () => {
          set(before);
          sent(() => saveMilestoneReached(userId, o.id, before));
        },
      });
    }
  };

  // ------------------------------------------------------------ sharing

  const share = (on) => {
    setShared(on);
    sent(async () => {
      await ensureDebrief();
      setData((d) => ({ ...d, debrief: { ...(d.debrief || {}), shared_with_coach: on } }));
      return saveOrQueue(userId, debriefAnswersOp(userId, sprintId, week, { shared_with_coach: on }));
    });
  };

  // ------------------------------------------------------------ the steps

  // The who-sees label follows the share switch (M1): "You and [coach]"
  // on what is shared; stress is always "Only you".
  const audience = shared && view.coach ? 'coach' : 'me';
  const eye = (who = audience) => <WhoSees audience={who} coachName={view.coach || undefined} />;
  const habitRow = (h) => {
    // Empty days look as Log today's do, tappable boxes (C7-T15, NEXT.md 8 Dec 17:22 §3.10): no dashed edge.
    const common = { name: h.name, detail: h.measureLine, days: view.days, total: h.total };
    if (h.measure === 'yes_no_weekly') {
      return <LoggingWeekRow key={h.id} {...common} kind="tick" tickWords="Happened this week" value={Object.values(h.values).some((v) => v > 0)} onChange={(v) => tickWeekly(h, v)} />;
    }
    if (h.measure === 'yes_no_days_limit' || h.measure === 'yes_no_days_target') {
      return <LoggingWeekRow key={h.id} {...common} kind="yesno" values={h.values} onChange={(d, v) => putLog(h.id, d, v)} />;
    }
    // A rated habit: a mint box for each day, never a number (Tim, 10 Nov, 23:22).
    if (h.measure === 'rating') {
      return <LoggingWeekRow key={h.id} {...common} kind="rating" values={h.values} onChange={(d, v) => putLog(h.id, d, v)} />;
    }
    const texts = Object.fromEntries(view.days.map((d) => [d.key, typed[`${h.id}:${d.key}`] ?? toText(h.shown[d.key])]));
    return (
      <LoggingWeekRow
        key={h.id}
        {...common}
        kind="boxes"
        decimals={h.decimals}
        texts={texts}
        onChange={(d, text) => typeNumber(h, d, text)}
        onBlur={(d) => leaveNumber(h, d)}
      />
    );
  };
  // The eye sits beside each step's question (rule 29d), so the box has none.
  const box = (k, label) => (
    <TextBox
      ariaLabel={label}
      maxLength={DEBRIEF_TEXT_MAX}
      value={answers[k]}
      onChange={(v) => change({ [k]: v })}
    />
  );

  // A person's own questions come last, just before the summary (run 7);
  // the summary also gathers the week's answers to their daily ones.
  const own = useOwnToolSteps(userId, 'weekly_debrief', { sprintId, week, workingDays: view.workingDays });

  const notLower = notLowerQuestion(answers.weekRating);
  const steps = [
    // The scaling, the solution-focused way (Stage D, Draft 11; question rule 21): rate the week, then
    // "Why not a [n-1]?" in their own words (none after a 1, which has nothing lower).
    {
      key: 'rating',
      name: 'Your week',
      question: scalingQuestion(week),
      oneTap: true,
      eye: eye(),
      render: (tool) => (
        <div className="day-narrow">
          <InlineChoice
            ariaLabel={scalingQuestion(week)}
            form="boxes"
            options={RATING_OPTIONS}
            value={answers.weekRating}
            onChange={(weekRating) => change({ weekRating })}
            onChoose={() => tool.next()}
          />
        </div>
      ),
    },
    ...(notLower ? [{
      key: 'notLower',
      name: 'Not lower',
      question: notLower,
      eye: eye(),
      render: () => (
        <TextBox ariaLabel={notLower} maxLength={NOT_LOWER_MAX} value={answers.notLower || ''} onChange={(v) => change({ notLower: v })} />
      ),
    }] : []),
    {
      key: 'numbers',
      name: 'Numbers',
      // Stage D, Draft 11: "Out of 10, how did week [3] go?" takes the old question's place, so the numbers screen
      // carries its week as a title, one sentence.
      title: `Here’s week ${week} in numbers.`,
      // The eye beside the question, never on its own row (rule 29d, Tim, 5 Nov).
      eye: eye(),
      render: () => (
        <div>
          <div className="deb-subrow">
            <span>{view.range}</span>
          </div>
          {/* One line while a day so far is empty: every walker who tapped a box left it empty (C7-T15). */}
          {hasEmptyDay(view.groups, view.days) && <p className="day-quiet-line deb-fill-line">{FILL_DAYS_LINE}</p>}
          {view.groups.length ? view.groups.map((g) => (
            <div key={g.id} className="deb-group">
              <p className="deb-group-name">{g.name}</p>
              <div className="deb-habits">{g.habits.map(habitRow)}</div>
            </div>
          )) : <p className="day-quiet-line">This sprint has no habits to log.</p>}
          {/* "+ Add" at the right of the list's label (Polish 1, rule 10): it opens the win panel. */}
          <section className="deb-wins">
            <CardHead
              label="Unplanned wins"
              as="h3"
              add={<AddLink label="Add an unplanned win" haspopup="dialog" onClick={() => { setWinForm((f) => (f.text ? f : emptyWin(view.winDays[view.winDays.length - 1]?.value))); setPanel('win'); }} />}
            />
            {view.wins.length > 0 ? (
              <TodoList label="Unplanned wins" className="rev-list">
                {view.wins.map((w) => <TodoRow key={w.id} win text={w.text} strategyName={w.strategyName} winTag={`Unplanned win, ${w.day}`} />)}
              </TodoList>
            ) : <p className="day-quiet-line">No unplanned wins this week yet.</p>}
          </section>
        </div>
      ),
    },
    {
      key: 'stress',
      name: 'Stress',
      question: STRESS_QUESTION,
      oneTap: true,
      eye: eye('me'),
      render: (tool) => (
        <div className="day-narrow">
          <Choice ariaLabel={STRESS_QUESTION} options={STRESS_OPTIONS} value={answers.stress} onChange={(stress) => change({ stress })} onChoose={() => tool.next()} form="rows" />
        </div>
      ),
    },
    {
      key: 'objectives',
      name: 'Objectives',
      question: 'Where are your Outcome Objectives now?',
      eye: eye(),
      render: () => (
        <div className="day-narrow deb-objectives">
          {view.objectives.length ? view.objectives.map((o) => (o.kind === 'milestone' ? (
            <div key={o.id} className="ds-objfig">
              <div className="ds-objfig-name">{o.name}</div>
              <StatusAction done={o.reached} onChange={(done) => markReached(o, done)} doneLabel="Reached" notDoneLabel={o.status} />
            </div>
          ) : (
            <ObjectiveFigureRow
              key={o.id}
              name={o.name}
              entryLabel={`${o.name} now`}
              value={o.kind === 'rating' ? ratingOption(figTyped[o.id] ?? o.value) : (figTyped[o.id] ?? toText(o.value))}
              // A rating's own word tapped: the figure stays exactly as it is (an older 7 is never rewritten
              // as the word's own 7.5). If this week has no figure yet, that same figure is saved for the week.
              onChange={(text) => {
                const same = o.kind === 'rating' && text === ratingOption(figTyped[o.id] ?? o.value);
                if (!same) typeFigure(o, text);
                else if (figTyped[o.id] == null) typeFigure(o, /^(10|[0-9](\.5)?)$/.test(toText(o.value)) ? toText(o.value) : text);
              }}
              options={o.kind === 'rating' ? OBJECTIVE_RATING_OPTIONS : undefined}
              unit={o.unit}
              decimals={o.decimals}
              negative={o.negative}
              belowZero={o.belowZero}
              lastLine={o.lastLine}
              change={figureChange(o.objective, o.value, o.before)}
            />
          ))) : <p className="day-quiet-line">Your plan has no Outcome Objectives yet.</p>}
          {/* Phase 6c: Did your coaching commitments happen? */}
          <CoachingCommitments />
        </div>
      ),
    },
    {
      key: 'well',
      name: 'Went well',
      // Late, the week debriefed is last week (C7-T3: the words are true on the day), so it's named by its number.
      question: view.late ? `What went well in week ${week}?` : 'What went well this week?',
      eye: eye(),
      render: () => (
        <div>
          {view.yourDays.length > 0 && (
            <div className="deb-days">
              <Collapsible twoLines summary={(
                <span className="sprint-later-head">
                  <span className="sprint-later-title">Your days</span>
                  <span className="sprint-later-line">{yourDaysLine(view.yourDays.length)}</span>
                </span>
              )}
              >
                <ExpandList
                  label="Your days"
                  items={view.yourDays.map((x) => ({
                    key: x.key,
                    title: x.title,
                    summary: x.wentWell || x.differently,
                    render: () => (
                      <div className="deb-day">
                        {x.wentWell && <p><span>What went well?</span>{x.wentWell}</p>}
                        {x.differently && <p><span>What would you do differently next time?</span>{x.differently}</p>}
                        {x.moved.length > 0 && <p><span>{x.moved.length === 1 ? 'Strategy that moved' : 'Strategies that moved'}</span>{x.moved.map((m) => <span key={m} className="deb-day-line">{m}</span>)}</p>}
                      </div>
                    ),
                  }))}
                />
              </Collapsible>
            </div>
          )}
          {box('wentWell', view.late ? `What went well in week ${week}?` : 'What went well this week?')}
        </div>
      ),
    },
    {
      key: 'inTheWay',
      name: 'In the way',
      question: 'What got in the way?',
      eye: eye(),
      render: () => box('inTheWay', 'What got in the way?'),
    },
    {
      key: 'adjust',
      name: 'Adjust',
      // Stage D, Draft 11: one question where "differently" and "adjust" were two; saved as adjust, as before.
      // Once the new week has started it's this week (C7-T3: the words are true on the day).
      question: view.late ? 'What will you change this week?' : 'What will you change next week?',
      eye: eye(),
      render: () => box('adjust', view.late ? 'What will you change this week?' : 'What will you change next week?'),
    },
    // The sprint's last week has no next week: "What comes next?" gives way to
    // the Monday question (Draft 11), whose to-do goes to the Backlog.
    ...(!view.nextWeek && view.strategies.length ? [] : [{
      key: 'next',
      name: view.late ? 'This week' : 'Next week',
      question: view.nextWeek ? (view.late ? 'What’s planned for this week?' : 'What’s planned for next week?') : 'What comes next?',
      eye: view.nextWeek ? eye('me') : null,
      render: () => (!view.nextWeek ? (
        // UNDEFINED (audit D7): the sprint's last week has no next week.
        <div className="day-quiet">
          <p>Your sprint ends with this week.</p>
          <p>Your end-of-sprint review comes next.</p>
        </div>
      ) : (
        <div className="day-narrow">
          <div className="deb-subrow">
            <span>{view.nextWeek.range}</span>
          </div>
          <CardHead
            label={view.late ? 'This week’s to-dos' : 'Next week’s to-dos'}
            as="h3"
            add={<AddLink label="Add a to-do" expanded={panel === 'todo'} onClick={() => { setTodoForm((f) => (f.text ? f : emptyTodo(view.nextWeek.number))); setPanel('todo'); }} />}
          />
          {view.nextWeek.todos.length ? (
            <TodoList label={view.late ? 'This week’s to-dos' : 'Next week’s to-dos'} className="rev-list">
              {view.nextWeek.todos.map((t) => <TodoRow key={t.id} plain text={t.text} strategyName={t.strategyName} done={t.done} tags={t.tags} />)}
            </TodoList>
          ) : <p className="day-quiet-line">{view.late ? 'Nothing is planned for this week yet.' : 'Nothing is planned for next week yet.'}</p>}
          <div className="deb-carry">
            <p>Habits carry on with the same targets.</p>
            <p>You can change them in the sprint.</p>
          </div>
        </div>
      )),
    }]),
    // The commit question (Stage D, Draft 11): "What will you do first on
    // Monday?", never skipped while the debrief is open; the answer is a
    // to-do in next week (the Backlog after the sprint's last week), made
    // when Next is pressed and edited in place after (one to-do, its id kept).
    ...(view.strategies.length ? [{
      key: 'monday',
      name: view.late ? 'First' : 'Monday',
      // Late (C7-T3, NEXT.md 8 Dec 17:22 §3.1): Monday may be gone, so "What will you do first?" with a day from today
      // to Sunday, picked; Friday to Sunday keep Draft 11's Monday question.
      question: view.late ? LATE_FIRST_QUESTION : MONDAY_QUESTION,
      required: !view.finished,
      eye: eye('me'),
      check: () => {
        if (view.finished) return null;
        if (!(answers.monday || '').trim()) return COMMIT_NEEDED;
        if (view.late && view.firstDays.length && !view.firstDays.some((d) => d.value === answers.mondayOn)) return FIRST_DAY_NEEDED;
        return null;
      },
      onNext: () => { commitMonday(); },
      render: () => (
        <CommitTodo
          question={view.late ? LATE_FIRST_QUESTION : MONDAY_QUESTION}
          text={answers.monday || ''}
          onText={(monday) => change({ monday })}
          {...(view.late && view.firstDays.length ? { days: view.firstDays, date: answers.mondayOn || '', onDate: (mondayOn) => change({ mondayOn }) } : {})}
          time={answers.mondayTime || ''}
          onTime={(mondayTime) => change({ mondayTime })}
          strategies={view.strategies}
          none
          strategyId={pickValue(answers.mondayStrategy, commitStrategyOf(answers.mondayStrategy, view.strategies, true))}
          onStrategy={(mondayStrategy) => change({ mondayStrategy })}
        />
      ),
    }] : []),
    ...own.steps,
    {
      key: 'summary',
      name: 'Summary',
      question: debriefHeading(view),
      nudges: view.finished
        ? ['Your week is debriefed.', 'You can still change your answers.']
        : view.score?.good ? ['Finish to lock in your score.'] : ['What went well is saved with your week.', 'Finish to lock in your score.'],
      render: () => (
        <div>
          <StatGroup className="deb-facts">
            <Stat
              panel
              celebrate={Boolean(view.score?.good)}
              label={view.score ? <TermInfo explain={PERFORMANCE_SCORE_EXPLAIN} helpKey="performance-score" label="How your Performance score is worked out">{view.scoreLabel}</TermInfo> : view.scoreLabel}
              value={view.score ? `${view.score.value}%` : 'None'}
              empty={view.score ? FIRST_LOG_LINE : undefined}
              good={Boolean(view.score?.good)}
              note={view.score ? [view.usualLine].filter(Boolean) : ['Nothing was planned this week.']}
            />
            <Stat panel label="Debrief streak" value={String(view.streak)} unit={view.streak === 1 ? 'week' : 'weeks'} note={view.streakLine} />
          </StatGroup>
          {/* The out-of-10 answer, plain text, here only (Tim's answer, Stage E Q1); before 069 the device's copy. */}
          {scalingSummaryLine(week, answers.weekRating) && <p className="deb-scaling-line">{scalingSummaryLine(week, answers.weekRating)}</p>}
          {view.coach && (
            <div className="deb-share">
              <SwitchRow label={`Share with ${view.coach}`} note={shareLine(view.coach, shared)} checked={shared} onChange={share} />
            </div>
          )}
          {patShown && (
            <DebriefPattern
              shown={patShown}
              names={pat.built?.names}
              onShown={() => { pat.markDebrief(key, patShown).catch(() => {}); }}
              onAct={(a) => navigate(a.to, a.state ? { state: a.state } : undefined)}
            />
          )}
          {own.summary}
          {/* The week as a report (Polish 1, Stage C: the approved 25 Nov weekly debrief PDF), light or dark. */}
          <div className="deb-pdf">
            <PdfDownload
              variant="text"
              label="Download my PDF"
              getDocument={async () => {
                const { debriefFacts, weeklyDebriefPdf } = await import('../../lib/pdf/docs/weeklyDebrief');
                const meta = user?.user_metadata || {};
                const name = [meta.first_name, meta.last_name].filter(Boolean).join(' ').trim() || meta.full_name || view.firstName || 'You';
                // The week's sleep for the report's Sleep tile (the nights' hours and quality from its day plans; M12).
                // Without a connection the report keeps the debrief streak in that place.
                const sleep = await weekSleep(userId, (view.days || []).map((d) => d.key));
                return weeklyDebriefPdf(debriefFacts(view, { name, coachName: view.coach || '', answers, sleep }));
              }}
            />
          </div>
        </div>
      ),
    },
  ];
  // The step count stays steady (the Stage E UI tester, 20): "Why not a …?" is counted from the start, so rating the
  // week never moves "of 10" to "of 11"; while it isn't asked (no rating yet, or a 1) its number is passed over.
  const listedCount = steps.filter((s) => !s.bare).length;
  let listedAt = -1;
  const shownSteps = notLower ? steps : steps.map((s) => {
    if (s.bare) return s;
    listedAt += 1;
    return s.place ? s : { ...s, place: { n: listedAt === 0 ? 1 : listedAt + 2, of: listedCount + 1 } };
  });

  const backTo = location.state?.from || '/performance-sprint';
  const draftKey = `debrief-${userId}-${key}`;

  const finish = async () => {
    // Anything still waiting for its delay goes first, so the score is frozen with it.
    const w = takeWaiting();
    for (const l of w.logs) await sent(() => saveHabitLog(userId, l.habitId, l.day, l.value));
    for (const op of w.figs) await sent(() => saveOrQueue(userId, op));
    const ok = await sendAnswers({ status: 'finished', finished_at: new Date().toISOString() });
    if (!ok) return false; // the tool lets Finish be tapped again
    setData((d) => ({ ...d, debrief: { ...(d.debrief || {}), status: 'finished' }, allDebriefs: [...(d.allDebriefs || []).filter((x) => !(x.sprint_id === sprintId && x.sprint_week === week)), { sprint_id: sprintId, sprint_week: week, status: 'finished' }] }));
    // Finalise the week's score (M0.4) through the database's own
    // freeze_week, once everything this page saved has arrived; offline,
    // the sprint page freezes it on its next visit.
    if (isOnline() && waitingToSend(userId) === 0) {
      try {
        await freezeWeek(sprintId, week);
      } catch {
        // Best effort: frozen on the next visit.
      }
    }
    clearAnswersDraft();
    clearDraft(userId, `debrief:${key}`);
    clearGuideDraft(draftKey);
    toast.show(finishToast(view, shared));
    navigate(backTo, { replace: true });
  };

  const close = () => {
    if (waiting.current) sendAnswers();
    if (!view.finished) toast.show(TOOL_CLOSED);
    else {
      // A finished debrief looked at again never becomes part-way (Tim, 5 Nov).
      clearAnswersDraft();
      clearDraft(userId, `debrief:${key}`);
      clearGuideDraft(draftKey);
    }
    navigate(backTo, { replace: true });
  };

  return (
    <div className="ui-root plan-builder-wait">
      <GuidedTool
        name="Weekly performance debrief"
        steps={shownSteps}
        progress="percent"
        skipLabel="Skip"
        finishLabel={view.finished ? 'Save my edit' : 'Finish my debrief'} // B171: a finished debrief never offers Finish again
        saveState={save}
        draftKey={draftKey}
        initialStep={view.finished ? 'summary' : undefined}
        onClose={close}
        onFinish={finish}
      />
      <AddWinPanel
        open={panel === 'win'}
        onClose={() => setPanel(null)}
        form={winForm}
        onFormChange={setWinForm}
        strategies={view.strategies}
        days={view.winDays}
        onAdd={addWin}
        draftKey={`debrief:${key}:win`}
      />
      {view.nextWeek && (
        <AddTodoPanel
          open={panel === 'todo'}
          onClose={() => setPanel(null)}
          form={todoForm}
          onFormChange={setTodoForm}
          strategies={view.strategies}
          weeks={view.nextWeek.weekOptions}
          onAdd={addTodo}
          draftKey={`debrief:${key}:todo`}
        />
      )}
    </div>
  );
}

/** The week's sleep as logged in its day plans, for the debrief report's Sleep tile; null when it can't be read. */
async function weekSleep(userId, keys) {
  if (!userId || !keys.length) return null;
  try {
    const { supabase } = await import('../../lib/supabase');
    const { data, error } = await supabase.from('day_plans').select('local_date, sleep_hours, sleep_quality, sleep_to_confirm')
      .eq('user_id', userId).in('local_date', keys);
    if (error || !data) return null;
    return {
      hours: data.filter((r) => r.sleep_hours != null).map((r) => ({ value: Number(r.sleep_hours), toConfirm: Boolean(r.sleep_to_confirm) })),
      quality: data.filter((r) => r.sleep_quality).map((r) => ({ value: r.sleep_quality })),
    };
  } catch {
    return null;
  }
}

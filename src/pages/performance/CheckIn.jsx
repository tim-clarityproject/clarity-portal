import { useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Navigate, useLocation, useNavigate, useParams } from 'react-router-dom';
import { AuthContext } from '../../context/AuthContext';
import { madeBeforeGoLive } from '../../lib/preparingRule.js';
import DesignHeader from '../../components/DesignHeader';
import {
  Bar,
  Button,
  ChartTable,
  CheckinChart,
  Choice,
  Collapsible,
  GuidedTool,
  HabitEditor,
  LoadError,
  Loading,
  NotePanel,
  PageOpening,
  Section,
  SlidePanel,
  Stat,
  StatGroup,
  StatementPanel,
  TermInfo,
  PriorityRows,
  Stepper,
  NumberField,
  TextBox,
  WhoSees,
  clearGuideDraft,
  dayTitle,
  useToast,
} from '../../components/design';
import { ONE_TAP_MS } from '../../components/design/GuidedTool';
import { useCachedLoad, readCache, writeCache } from '../../lib/pageCache';
import { clearDraft, useDraft } from '../../lib/drafts';
import { friendlyError } from '../../lib/friendlyError';
import { newId, keepForLater, saveOrQueue, useQueueState, waitingFor } from '../../lib/syncQueue';
import { useSendWaiting } from '../../lib/sendWaiting';
import { deviceKey, readJson, writeJson } from '../../lib/deviceStore';
import { dropCheckinExtras, extrasKnown, keepCheckinExtras, readCheckinExtras } from '../../lib/performance/answerExtras';
import {
  addSprintHabit,
  checkinAnswersOp,
  createCheckin,
  loadCheckinPage,
  loadCheckinRow,
  editCommitTodo,
  moveTodo,
  saveSharing,
  saveTodo,
} from '../../lib/performance/api';
import { useLatestWhenSuperseded, useSprintPage } from '../../lib/performance/hooks';
import {
  CLOSE_TOAST,
  HARDWARE_SOFTWARE_EXPLAIN,
  LATER_TOAST,
  NAME_MAX,
  DRINKS,
  SCORE_EXPLAIN,
  DRINK_MAX,
  TRIP_OPTIONS,
  addedLine,
  answerWords,
  checkinKind,
  checkinDoneDay,
  checkinMonth,
  checkinPath,
  checkinPoints,
  checkinResults,
  checkinTitle,
  drinkUnits,
  optionsToOffer,
  tripAnswers,
  tripKind,
  unitsAnswer,
  unitsLine,
  cleanAnswers,
  cleanGoals,
  extrasFromRow,
  extrasToRow,
  finishToastWords,
  CHECKIN_ROUTE,
  goalQuestions,
  habitComplete,
  habitRow,
  monthFromParam,
  monthFull,
  noSprintLine,
  previousCheckin,
  questionsFor,
  sprintPageView,
  tripsWords,
  whoSeesLines,
  whyExplain,
  withMeasure,
  termParts,
  termExplain,
  termHelpKey,
} from '../../lib/performance';
import { exampleRole } from '../../content/planBuilder';
import { PORTAL_NAME } from '../../lib/navigation';
import { B2_LINES } from '../../content/pageLines/client';
import { AppTodayGate, useGatedToday } from '../../lib/performance/AppToday';
import './performance.css';
import { PLAN_FIRST_QUESTION, commitDayOptions, commitDayProblem, dayAfter, shortDay } from '../../lib/performance/commitQuestions';
import { LEAD_IN_CODES, PAST_LEAD_IN, coachReadsLine } from '../../lib/performance/checkin';
import { commitStrategyOf, commitTodoOf, pickValue } from '../../lib/draft6Tools/commitTodo';
import { withTodoMoved } from '../../lib/performance/sprintPage';
import { commitStillThere, commitToShow, keepCommit, readCommit, withCommitEdited } from '../../lib/performance/commitKept';
import CommitTodo from './CommitTodo';
import { firstTodoPlace } from '../../lib/performance/sprintStart';

// The Hardware and Software check-in (mock-up M12 version 14, read in full
// with its notes; Phase 5 step 1). Two flows on one guided tool, one
// question per screen with the % complete bar:
//   First check-in  coaching clients who have never finished one: "What
//                   would make coaching useful for you?", the five goal
//                   questions, then the check-in; Do this later saves and
//                   closes ("Home will ask you to finish before your
//                   first session.")
//   Monthly         everyone else: "Ready to look back on your month?",
//                   then the same questions; Skip leaves one unanswered
// One tap on an answer moves on (the arrow keys only change it); Back
// always works. The results come last: Hardware and Software out of 100,
// last month's figure beside each (only here, never before answering,
// experience rule 50), what improved (up to three, mint), one thing to
// work on with Add to my sprint, the two-line graph and the areas folded.
// Every figure comes from src/lib/scores (methods M13) through
// src/lib/performance/checkin.js.
//
// Saving (Phase 0e, as the weekly debrief): the answers go into this
// month's checkins row a moment after each tap, through the offline queue
// with the version it was based on ("Saving", "Will sync", "Saved"); the
// answers are also a draft on the device and the step is remembered, so
// a half-done check-in is never lost. Finishing sets it finished, once
// (the row is found by person and month, so a resend writes the same
// row). The database works out the scores again (029's checkins_score)
// and, for a coaching client sharing the check-in, makes the coach's
// flags with the answer that caused each (029's checkins_flag). The
// client never sees a flag or a note unless the coach sends one (rule 51);
// the coach's side is Phase 6a.
//
// /check-in             this month's (its results once finished)
// /check-in/2026-10     a month's results (a saved item in My reviews)
// /check-in/2026-10/answers  change a month's answers (experience rule 7)

export const CHECKIN_CACHE = 'checkin-page';
const SAVE_AFTER_MS = 600;
// One tap moves on: chosen at once, the next screen after 150ms (rule 21, the guided tools' ONE_TAP_MS).
const ADVANCE_MS = ONE_TAP_MS;
const SAVE_ERROR = 'That didn’t save. Check your connection and try again.';

/** A finished or changed check-in: the device's copies learn it at once, so Home and the lists show it offline too. */
function noteCheckinOnDevice(userId, row) {
  const page = readCache(userId, CHECKIN_CACHE)?.v;
  if (page?.checkins) {
    const others = page.checkins.filter((c) => c.month !== row.month);
    writeCache(userId, CHECKIN_CACHE, { ...page, checkins: [{ ...(page.checkins.find((c) => c.month === row.month) || {}), ...row }, ...others] });
  }
  const list = readCache(userId, 'checkins')?.v;
  if (Array.isArray(list)) {
    const others = list.filter((c) => c.month !== row.month);
    writeCache(userId, 'checkins', [{ ...(list.find((c) => c.month === row.month) || {}), ...row }, ...others]);
  }
}

export default function CheckIn() {
  return <AppTodayGate label="Loading your monthly review"><CheckInOn /></AppTodayGate>;
}

function CheckInOn() {
  const { user } = useContext(AuthContext);
  const userId = user?.id;
  const params = useParams();
  const location = useLocation();
  const today = useGatedToday(); // B429 widened: the app's day on the saved zone
  const loaded = useCachedLoad({ userId, name: CHECKIN_CACHE, load: () => loadCheckinPage(userId) });
  useLatestWhenSuperseded(loaded.reload);
  const current = checkinMonth(today);
  const asked = params.month ? monthFromParam(params.month) : current;
  const changing = /\/answers$/.test(location.pathname);

  if (!loaded.data && loaded.error) {
    return (
      <Shell>
        <LoadError>Your monthly review didn’t load. Check your connection and try again.</LoadError>
      </Shell>
    );
  }
  if (!loaded.data) {
    return <div className="ui-root plan-builder-wait"><Loading label="Loading your monthly review" className="ds-loading--page" /></div>;
  }
  const row = asked ? loaded.data.checkins.find((c) => c.month === asked) || null : null;
  if (!asked || (asked !== current && !row)) {
    return (
      <Shell>
        <p className="ck-quiet">There’s no monthly review saved for that month.</p>
        <OpenThisMonth />
      </Shell>
    );
  }
  if (row?.status === 'finished' && !changing) {
    if (!params.month) return <Navigate to={checkinPath(row.month)} replace state={location.state} />;
    return <CheckinRead userId={userId} today={today} loaded={loaded} row={row} />;
  }
  return <CheckinFlow key={asked} userId={userId} today={today} month={asked} loaded={loaded} />;
}

/**
 * The browser tab names the first check-in by its own name (rule 26a; the functionality tester, Q7): its address is
 * the Monthly review's, so tabTitle alone would name the Monthly review. Put back when the page goes.
 */
function useFirstCheckinTab(first) {
  useEffect(() => {
    if (!first) return undefined;
    const was = document.title;
    document.title = `First check-in, ${PORTAL_NAME}`;
    return () => { document.title = was; };
  }, [first]);
}

function Shell({ children }) {
  return (
    <div className="ui-root">
      <DesignHeader />
      <div className="plan-page ipp-page">
        <PageOpening title="Monthly review" line={B2_LINES.monthlyReview} />
        {children}
      </div>
    </div>
  );
}

function OpenThisMonth() {
  const navigate = useNavigate();
  return (
    <div className="ds-actions ipp-actions">
      <Button variant="primary" onClick={() => navigate(CHECKIN_ROUTE)}>Open this month’s review</Button>
    </div>
  );
}

// ------------------------------------------------------------------ the eye

/**
 * Who sees the answers (M12: "You and Tim" under the answers on every
 * screen). With a coach it can be tapped to change who sees it, there and
 * then (26 Oct rule 7), using My Account's setting for the check-in.
 */
function useCheckinEye(userId, loaded) {
  const { data, setData } = loaded;
  const coach = data.coach?.firstName || null;
  const sharing = Boolean(coach) && data.sharingOn !== false;
  const change = async (audience) => {
    const on = audience === 'coach';
    setData((d) => ({ ...d, sharingOn: on }));
    try {
      await saveSharing(userId, 'checkin', on);
      return true;
    } catch (e) {
      setData((d) => ({ ...d, sharingOn: !on }));
      throw e;
    }
  };
  const eye = coach
    ? <WhoSees audience={sharing ? 'coach' : 'me'} coachName={coach} name="Your monthly review" onChange={change} />
    : <WhoSees audience="me" />;
  return { coach, sharing, eye };
}

// ------------------------------------------------------------------ the flow

function CheckinFlow({ userId, today, month, loaded }) {
  const navigate = useNavigate();
  const location = useLocation();
  const toast = useToast();
  const queue = useQueueState();
  const sprint = useSprintPage(userId);
  const { data, setData } = loaded;
  const row = data.checkins.find((c) => c.month === month) || null;
  const { coach, sharing, eye } = useCheckinEye(userId, loaded);
  // An existing client (an account made before go-live) does the monthly one, never a "first" (NEXT.md 8 Dec 19:24 §4).
  const { user: me } = useContext(AuthContext) || {};
  const existing = madeBeforeGoLive(me?.created_at) === true;
  const [kind] = useState(() => row?.kind || checkinKind({ hasCoach: Boolean(coach), checkins: data.checkins, month, existing }));
  const first = kind === 'first';
  useFirstCheckinTab(first);
  const role = exampleRole(data.describesYou);

  // The drinks counted and the kind of trip: with the month's row once
  // migration 040 is there (checkins.drinks, checkins.trip), so another
  // device sees them; until then on this device only (answerExtras.js).
  // The row's own wins over the device's.
  // The commit's to-do, once made (kept on this device: it carries no source id): its words and Strategy come back with
  // the answers, and an edit edits it, never a second to-do (the functionality tester, Stage E, F1).
  const commitName = `checkin:${month}`;
  // The sprint's to-dos and the Backlog: a commit moved to the Backlog is still the commit (the break-it tester,
  // Stage E, F2); gone from both once deleted on any device, so the box comes back empty and the next commit makes a
  // new one (F3). Nothing loaded yet: the device's copy still counts.
  const commitRows = () => (Array.isArray(sprint.data?.todos) ? [...sprint.data.todos, ...(sprint.data.backlogTodos || [])] : undefined);
  const madeCommit = () => {
    const kept = readCommit(userId, commitName);
    return commitToShow({ todos: commitRows(), source: 'other_tool', sourceId: null, kept, waiting: Boolean(kept && waitingFor(userId, 'todos', kept.id)) });
  };
  const commitLive = (c) => commitStillThere(commitRows(), c, { waiting: waitingFor(userId, 'todos', c?.id) });
  const withFirst = (a) => {
    if (a._firstTodo && commitLive(a._firstTodo)) return a;
    const base = a._firstTodo ? { ...a, _firstTodo: null } : a;
    const c = madeCommit();
    return c ? { ...base, _first: base._first || c.text, _firstStrategy: base._firstStrategy || c.strategyId, _firstTodo: c } : base;
  };
  const [answers, setAnswers] = useState(() => withFirst({ ...(readCheckinExtras(userId, month) || {}), ...(row?.answers || {}), ...extrasFromRow(row) }));
  const [goals, setGoals] = useState(() => ({ ...(row?.goals || {}) }));
  const [save, setSave] = useState('idle');
  const checkinId = useRef(row?.id || null);
  const creating = useRef(null);
  const typedYet = useRef(false);
  const timer = useRef(null);
  const waiting = useRef(false);
  const latest = useRef({ answers, goals });
  useEffect(() => { latest.current = { answers, goals }; }, [answers, goals]);
  useEffect(() => { if (row?.id) checkinId.current = row.id; }, [row?.id]);
  // Another device's answers, until this one changes something.
  useEffect(() => {
    if (!typedYet.current && row?.updated_at) {
      setAnswers((a) => withFirst({ _drinks: a._drinks, _trip: a._trip, _first: a._first, _firstStrategy: a._firstStrategy, _firstTodo: a._firstTodo, ...(row.answers || {}), ...extrasFromRow(row) }));
      setGoals({ ...(row.goals || {}) });
    }
  }, [row?.updated_at]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (save === 'offline' && queue.waiting === 0 && queue.failed === 0) setSave('saved');
    if (save === 'offline' && queue.failed > 0) setSave('failed');
  }, [save, queue.waiting, queue.failed]);

  const draftName = `checkin:${month}`;
  const { clear: clearAnswersDraft } = useDraft({
    userId,
    name: draftName,
    value: { answers, goals },
    ready: true,
    onRestore: (d) => {
      if (!d || typeof d !== 'object') return;
      typedYet.current = true;
      setAnswers((a) => ({ ...a, ...(d.answers || {}) }));
      setGoals((g) => ({ ...g, ...(d.goals || {}) }));
    },
  });

  // ---------------------------------------------------------------- saving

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

  // This month's row, made once with its id from the device.
  const ensureCheckin = () => {
    if (checkinId.current) return Promise.resolve(checkinId.current);
    if (!creating.current) {
      creating.current = (async () => {
        const id = newId();
        const r = await createCheckin(userId, id, month, kind);
        let real = id;
        if (r?.status === 'saved' && !r.data?.length) real = (await loadCheckinRow(userId, month))?.id || id;
        checkinId.current = real;
        setData((d) => ({
          ...d,
          checkins: d.checkins.some((c) => c.month === month)
            ? d.checkins.map((c) => (c.month === month ? { ...c, id: real } : c))
            : [{ id: real, kind, month, status: 'draft', answers: {}, goals: null }, ...d.checkins],
        }));
        return real;
      })().catch((e) => {
        creating.current = null;
        throw e;
      });
    }
    return creating.current;
  };

  const values = (extra = {}) => {
    const { answers: a, goals: g } = latest.current;
    // The drinks and the trip go with the row once 040's columns are there.
    return { kind, answers: cleanAnswers(a), ...(extrasKnown() ? extrasToRow(a) : {}), ...(first ? { goals: cleanGoals(g) } : {}), ...extra };
  };

  const send = (extra = {}) => {
    clearTimeout(timer.current);
    timer.current = null;
    waiting.current = false;
    const v = values(extra);
    return sent(async () => {
      await ensureCheckin();
      const patch = { month, ...v };
      setData((d) => ({ ...d, checkins: d.checkins.map((c) => (c.month === month ? { ...c, ...patch } : c)) }));
      noteCheckinOnDevice(userId, patch);
      // Finish: newest choice wins (Tim, 17 Nov): never refused as another tab's.
      const op = checkinAnswersOp(userId, month, v);
      const r = await saveOrQueue(userId, v.status === 'finished' ? { ...op, newestWins: true } : op);
      // Saved with the row (or waiting with it in the queue): the device's own copy goes.
      if ('drinks' in v || 'trip' in v) dropCheckinExtras(userId, month);
      return r;
    });
  };

  // "Saving" is set where the typing happens (a sync update) and the effect sets it only when it isn't already: a state
  // set in an effect is a default-priority update, and one left waiting while keystrokes keep coming (each a sync
  // render) is counted by React as a nested update, so ~50 characters typed in one burst threw "Maximum update depth
  // exceeded" and lost a character (the functionality tester, Stage E, F2).
  const saveNow = useRef(save);
  saveNow.current = save;
  useEffect(() => {
    if (!typedYet.current) return;
    if (saveNow.current !== 'saving') setSave('saving');
    waiting.current = true;
    clearTimeout(timer.current);
    timer.current = setTimeout(() => send(), SAVE_AFTER_MS);
    // Only when the answers change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [answers, goals]);

  // Leaving a box or the screen sends what waits at once, as well as the pause (Tim, 3 Dec, Part 4).
  useSendWaiting(() => { if (waiting.current) send(); });

  // Closing or refreshing with a save still waiting: kept on the device and sent next time.
  useEffect(() => {
    const onHide = () => {
      if (!waiting.current || !checkinId.current) return;
      keepForLater(userId, checkinAnswersOp(userId, month, values()));
      waiting.current = false;
      clearTimeout(timer.current);
    };
    window.addEventListener('pagehide', onHide);
    return () => {
      window.removeEventListener('pagehide', onHide);
      if (waiting.current) {
        clearTimeout(timer.current);
        waiting.current = false;
        const v = values();
        ensureCheckin().then(() => saveOrQueue(userId, checkinAnswersOp(userId, month, v))).catch(() => null);
      }
    };
    // Once, for the page's life.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Until 040 is there, the device keeps them (answerExtras.js).
  useEffect(() => {
    keepCheckinExtras(userId, month, answers);
  }, [answers._drinks, answers._trip]); // eslint-disable-line react-hooks/exhaustive-deps
  const patchAnswers = (fn) => {
    typedYet.current = true;
    setSave('saving');
    setAnswers((a) => fn(a));
  };
  const answer = (code, value) => {
    // The same answer again (moving on with one tap) changes nothing, so nothing is saved.
    if (latest.current.answers[code] === value) return;
    typedYet.current = true;
    setSave('saving');
    setAnswers((a) => ({ ...a, [code]: value }));
  };
  const setGoal = (code, value) => {
    typedYet.current = true;
    setSave('saving');
    setGoals((g) => ({ ...g, [code]: value }));
  };

  // ---------------------------------------------------------------- the steps

  const previous = previousCheckin(data.checkins, month);
  const results = useMemo(() => checkinResults({ answers, previous }), [answers, previous]);
  const points = useMemo(() => checkinPoints(data.checkins, { month, answers }), [data.checkins, month, answers]);
  const goalQs = goalQuestions(coach);
  const finishedBefore = row?.status === 'finished';

  const intro = first
    ? {
      key: 'start',
      name: 'Start',
      question: 'What would make coaching really useful for you?',
      // The coach by name first (C7-T5, NEXT.md 8 Dec 17:22 §3.3), only with a coach who sees the answers.
      nudges: [coachReadsLine({ coachName: coach, sharing }), 'Let’s start with 5 questions about that.', 'Then your first Hardware and Software review.'].filter(Boolean),
      nudgeInfo: { label: 'What are Hardware and Software?', explain: HARDWARE_SOFTWARE_EXPLAIN, helpKey: 'checkin-hardware-software' },
      nextLabel: 'Start with my goals',
      render: () => <WhoSeesFold coach={coach} sharing={sharing} />,
    }
    : {
      key: 'start',
      name: 'Start',
      question: 'Ready to look back on your month?',
      // "The past month" is said on each section's first question now (C7-T13), so this screen names the coach
      // instead (C7-T5).
      ...(coachReadsLine({ coachName: coach, sharing }) ? { nudges: [coachReadsLine({ coachName: coach, sharing })] } : {}),
      nextLabel: 'Start my monthly review',
      // No Skip here: skipping the opening screen would only open the first question.
      required: true,
      render: () => <WhoSeesFold coach={coach} sharing={sharing} />,
    };

  const goalSteps = first ? goalQs.map((g) => ({
    key: g.code,
    name: 'Goals',
    label: 'Your goals',
    question: g.question,
    example: g.example,
    // Every question but the commit one can be skipped (question rule 34; Stage D, Q2): only
    // the opening screen's "Do this later" leaves the tool.
    ...(first ? { skipLabel: 'Skip this step', skipMoves: true } : {}),
    // The eye beside the question (Tim, 5 Nov, 11:09).
    eye,
    render: () => (g.three ? (
      <div className="ck-three">
        {/* An "up to three" list: numbered, in order (Tim, 5 Nov). */}
        <PriorityRows
          rows={Array.isArray(goals.G3) ? goals.G3 : []}
          onChange={(rows) => setGoal('G3', rows)}
          count={3}
          maxLength={150}
          itemLabel={(n) => `Thing ${n}`}
        />
      </div>
    ) : (
      <div>
        <TextBox ariaLabel={g.question} focusMode maxLength={1000} value={goals[g.code] || ''} onChange={(v) => setGoal(g.code, v)} />
      </div>
    )),
  })) : [];

  const questionSteps = questionsFor(answers).map((q) => ({
    key: q.code,
    name: q.label.replace(' · ', ', '),
    // M12 draws "Hardware · Sleep"; no dots between items (26 Oct rule 5),
    // so the two are separate labels, 20px apart.
    label: <AreaLabel label={q.label} />,
    info: q.why ? { explain: whyExplain(q.why, sharing ? coach : null), helpKey: `checkin-why-${q.why}` } : undefined,
    // Nothing under a question (question rule 9). A definition sits behind an ⓘ beside its
    // term (5e rule 3; Stage E, decision 10): "See an example" holds examples only.
    question: questionWithTerm(q),
    // "In the past month" once, on each section's first screen (C7-T13, NEXT.md 8 Dec 17:22 §3.6).
    ...(LEAD_IN_CODES.includes(q.code) ? { nudges: [PAST_LEAD_IN] } : {}),
    ...(first ? { skipLabel: 'Skip this step', skipMoves: true } : {}),
    // One answer moves on by itself, with no Next (Tim, 5 Nov, 10:23); the drinks keep Next.
    oneTap: !q.drinks,
    // The eye beside the question (Tim, 5 Nov, 11:09).
    eye,
    render: (tool) => (
      q.drinks ? (
        <DrinksBody drinks={answers._drinks || null} saved={answers.H8 || null} onPatch={patchAnswers} onNext={() => tool.go(tool.index + 1)} eye={null} />
      ) : q.trip ? (
        <QuestionBody
          q={{ ...q, options: TRIP_OPTIONS }}
          value={tripKind(answers)}
          onAnswer={(v) => patchAnswers((a) => tripAnswers(a, v))}
          onNext={() => tool.go(tool.index + 1)}
          eye={null}
        />
      ) : (
        <QuestionBody q={q} value={answers[q.code] ?? null} onAnswer={(v) => answer(q.code, v)} onNext={() => tool.go(tool.index + 1)} eye={null} />
      )
    ),
  }));

  const resultsStep = {
    key: 'results',
    name: 'Results',
    title: first || !results.compared ? 'Your starting point' : 'Your month',
    nudges: [first || !results.compared ? 'Next month’s review will show what’s changed.' : 'Here’s how this month compares with last month.'],
    nextLabel: first ? 'Finish my first check-in' : 'Finish my monthly review',
    // The eye beside the title, never on its own row (rule 29d, Tim, 5 Nov).
    eye,
    render: () => (
      <Results
        userId={userId}
        today={today}
        kind={kind}
        coach={coach}
        results={results}
        points={points}
        goals={first ? goals : null}
        note={data.notes?.find((n) => n.month === month)?.note || null}
        sprint={sprint}
        checkinId={checkinId}
        ensureCheckin={ensureCheckin}
        month={month}
        eye={null}
        commitment={!first && planStrategies.length ? { todo: answers._firstTodo || null, day: answers._firstOn || null } : null}
      />
    ),
  };

  // The Monthly review ends on its commit question (Stage D, Draft 11): it
  // can't be skipped, and its answer is a to-do this week (the Backlog with
  // no sprint running), for the Strategy it serves, made when Next is
  // pressed and edited in place after. Kept on the device as _first until then.
  const planStrategies = (sprint.data?.strategies || []).map((x) => ({ value: x.id, label: x.name }));
  // B272 everywhere (cycle 28): never the first Strategy for them; the only one when there is one, else their own pick.
  // B378 (cycle 31; NEXT.md 9 Dec 22:22 rule 9 point 3): optional. "None of these", or nothing picked, keeps the step as
  // a to-do with no Strategy on its own day (134), outside the sprint's weeks, as Get unstuck's.
  const firstStrategy = commitStrategyOf(answers._firstStrategy, planStrategies, true);
  const committing = useRef(false);
  const commitFirst = async () => {
    const sid = commitStrategyOf(latest.current.answers._firstStrategy, planStrategies, true);
    const t = commitTodoOf(latest.current.answers._first, sid, planStrategies);
    const sv = sprint.data ? sprintPageView(sprint.data, { today }) : null;
    // Words need their day (C7-T10, NEXT.md 8 Dec 17:22 §2): without one nothing is made (Skip this step).
    if (!t || committing.current || !sv || commitDayProblem({ text: t.text, day: latest.current.answers._firstOn })) return;
    const inAnswers = latest.current.answers._firstTodo;
    const had = (inAnswers && commitLive(inAnswers) ? inAnswers : null) || madeCommit();
    if (had && had.text === t.text && (had.strategyId || null) === t.strategyId) return;
    committing.current = true;
    try {
      const commit = (id) => {
        patchAnswers((a) => ({ ...a, _firstTodo: { id, text: t.text, strategyId: t.strategyId } }));
        keepCommit(userId, commitName, { id, text: t.text, strategyId: t.strategyId });
      };
      // An edit edits its to-do in place: only the words and Strategy, so a week or the Backlog the person moved it
      // to stays (Tim, 30 Nov; the break-it tester, Stage E, F2). One deleted since (any device) is never edited: the
      // edit finds nothing and a new to-do is made (F3).
      const editId = had?.id || inAnswers?.id || readCommit(userId, commitName)?.id || null;
      if (editId) {
        sprint.setData((d) => ({ ...d, todos: withCommitEdited(d.todos, editId, t), backlogTodos: d.backlogTodos ? withCommitEdited(d.backlogTodos, editId, t) : d.backlogTodos }));
        commit(editId);
        let gone = false;
        await sent(async () => {
          const r = await editCommitTodo(userId, editId, t);
          gone = r?.status === 'saved' && !r.data?.length;
          return r;
        });
        // B378: a Strategy taken off takes it out of the sprint's weeks (its day kept), as 134's own to-dos are.
        if (!gone && !t.strategyId && had?.strategyId) {
          const out = { sprintId: null, week: null, on: today };
          sprint.setData((d) => ({ ...d, ...withTodoMoved(d, editId, out) }));
          sent(() => moveTodo(userId, editId, out));
        }
        if (!gone) return;
        sprint.setData((d) => ({ ...d, todos: (d.todos || []).filter((x) => x.id !== editId), backlogTodos: d.backlogTodos ? d.backlogTodos.filter((x) => x.id !== editId) : d.backlogTodos }));
      }
      const id = newId();
      const running = sv.state === 'running';
      // "…and when?" is answered with a day (and a time if they like) as Build your plan's first step is (C7-T10, cycle 7,
      // h9): the to-do goes to the sprint week holding that day, or the Backlog with its day outside the sprint.
      const plannedOn = /^\d{4}-\d{2}-\d{2}$/.test(latest.current.answers._firstOn || '') ? latest.current.answers._firstOn : null;
      const plannedTime = plannedOn ? latest.current.answers._firstTime || null : null;
      const place = running && plannedOn ? firstTodoPlace({ startOn: sv.dates?.start, lengthWeeks: sv.lengthWeeks, plannedOn }) : null;
      const inSprint = running && Boolean(t.strategyId) && (!place || place.sprint);
      const sprintId = inSprint ? sv.sprintId : null;
      const week = inSprint ? (place ? place.week : sv.current) : null;
      commit(id);
      sprint.setData((d) => ({
        ...d,
        todos: [...(d.todos || []).filter((x) => x.id !== id), { id, strategy_id: t.strategyId, text: t.text, impact: 2, sprint_id: sprintId, planned_week: week, created_on: today, done_on: null, source: 'other_tool', source_id: null, move_on: null, deleted_at: null, planned_on: plannedOn, planned_time: plannedTime }],
      }));
      // No source_id: the review's "work on" offer reads a to-do with this review's id as its own (WorkOn's inSprint).
      await sent(() => saveTodo(userId, { id, strategyId: t.strategyId, text: t.text, impact: 2, sprintId, week, createdOn: today, source: 'other_tool', sourceId: null, plannedOn, plannedTime }));
    } finally {
      committing.current = false;
    }
  };
  // The one next-step ask (C7-T8, 17:22 §3.4): the summary's suggestions for the area to work on sit behind "See an
  // example" here, and the summary shows the commitment with its day, never a second ask.
  const workOnExamples = results.workOn ? optionsToOffer(results.workOn.key, {}, today).map((o) => o.text) : [];
  const commitStep = !first && planStrategies.length ? [{
    key: 'first',
    name: 'First step',
    question: PLAN_FIRST_QUESTION,
    // Once a step is written it needs its day: Today, Tomorrow, Next Monday or another day (C7-T10, NEXT.md 8 Dec
    // 17:22 §2, as Build your plan's first step). Skipping the whole question still works, and makes no to-do: Skip
    // this step shows while Next is blocked.
    skipLabel: 'Skip this step',
    skipMoves: true,
    ...(workOnExamples.length ? { example: workOnExamples } : {}),
    eye,
    check: () => (finishedBefore ? null : commitDayProblem({ text: answers._first, day: answers._firstOn })),
    // The Guided tool frame (8 Dec 04:25; NEXT.md 9 Dec 17:22, sweep slice 3 answer 7): before anything is typed only
    // Skip this step shows; once something is typed only Next shows, and a press with no day says so.
    empty: () => !finishedBefore && !String(answers._first || '').trim(),
    onNext: () => { commitFirst(); },
    render: () => (
      <CommitTodo
        question={PLAN_FIRST_QUESTION}
        text={answers._first || ''}
        onText={(v) => patchAnswers((a) => ({ ...a, _first: v }))}
        strategies={planStrategies}
        strategyId={pickValue(answers._firstStrategy, firstStrategy)}
        onStrategy={(v) => patchAnswers((a) => ({ ...a, _firstStrategy: v }))}
        none
        date={answers._firstOn || ''}
        onDate={(v) => patchAnswers((a) => ({ ...a, _firstOn: v }))}
        days={commitDayOptions(today)}
        anotherDay
        time={answers._firstTime || ''}
        onTime={(v) => patchAnswers((a) => ({ ...a, _firstTime: v }))}
      />
    ),
  }] : [];

  const steps = [intro, ...goalSteps, ...questionSteps, ...commitStep, resultsStep];
  const backTo = location.state?.from || '/welcome';
  const draftKey = `checkin-${userId}-${month}`;

  const leave = (words) => {
    if (waiting.current) send();
    if (!finishedBefore) toast.show(words);
    navigate(backTo, { replace: true });
  };

  const finish = async () => {
    // The time it was pressed goes with it: the newest Finish wins (syncQueue's newestWins).
    const ok = await send({ status: 'finished', finished_at: new Date().toISOString() });
    if (!ok) return false; // the tool lets Finish be tapped again
    const done = { month, status: 'finished', finished_at: row?.finished_at || new Date().toISOString() };
    setData((d) => ({ ...d, checkins: d.checkins.map((c) => (c.month === month ? { ...c, ...done } : c)) }));
    noteCheckinOnDevice(userId, done);
    clearAnswersDraft();
    clearDraft(userId, draftName);
    clearGuideDraft(draftKey);
    toast.show(finishToastWords({ kind, coachName: coach, sharing }));
    navigate(backTo, { replace: true });
    return true;
  };

  return (
    <div className="ui-root plan-builder-wait">
      <GuidedTool
        name={first ? 'First check-in' : 'Monthly review'}
        steps={steps}
        progress="percent"
        role={role}
        skipLabel={first ? 'Do this later' : 'Skip'}
        skipMoves={!first}
        onSkip={first ? (key) => { if (key === 'start') leave(LATER_TOAST); } : undefined}
        finishLabel={first ? 'Finish my first check-in' : 'Finish my monthly review'}
        saveState={save}
        draftKey={draftKey}
        initialStep={finishedBefore ? questionSteps[0]?.key : undefined}
        onClose={() => leave(CLOSE_TOAST)}
        onFinish={finish}
      />
    </div>
  );
}

/**
 * One question (M12 klist): the statement for a Software one, the answer
 * rows, the eye under them. A tap moves on after a moment (M12: 380ms);
 * leaving the screen first (Back) cancels it, as the screen goes.
 */
function QuestionBody({ q, value, onAnswer, onNext, eye }) {
  const timer = useRef(null);
  useEffect(() => () => clearTimeout(timer.current), []);
  return (
    <div className="ck-q">
      {q.statement && <StatementPanel>{q.statement}</StatementPanel>}
      <Choice
        ariaLabel={q.statement || q.question}
        options={q.options}
        value={value}
        onChange={onAnswer}
        onChoose={() => {
          clearTimeout(timer.current);
          timer.current = setTimeout(onNext, ADVANCE_MS);
        }}
        form="rows"
      />
      {eye}
    </div>
  );
}

/** A question with its term's ⓘ (checkin.js termParts): the words as they are where it has none. */
function questionWithTerm(q) {
  const parts = termParts(q);
  if (!parts) return q.question;
  return (
    <>
      {parts.before}
      <TermInfo explain={termExplain(q)} helpKey={termHelpKey(q)} label={q.termTitle}>{parts.term}</TermInfo>
      {parts.after}
    </>
  );
}

/** "Who sees my answers?" (M12 whoSees): a quiet fold on the opening screen. */
function WhoSeesFold({ coach, sharing }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="ck-who">
      <button type="button" className="ds-guide-example-link" aria-expanded={open} aria-controls="ck-who-lines" onClick={() => setOpen((v) => !v)}>
        Who sees my answers?
      </button>
      {open && (
        <div id="ck-who-lines" className="ds-guide-example ck-who-lines">
          {whoSeesLines({ coachName: coach, sharing }).map((l) => <p key={l}>{l}</p>)}
        </div>
      )}
    </div>
  );
}

/**
 * "On average, what do you drink in a week?" (Tim, 5 Nov, 10:25): one row
 * per drink with a minus and plus, the units added up live as one full
 * sentence, "Other" for typed units and "None" as one tap. The units go in
 * as H8's band (unitsAnswer), which is what 029 scores.
 */
function DrinksBody({ drinks: counted, saved, onPatch, onNext, eye }) {
  const drinks = counted || {};
  const timer = useRef(null);
  useEffect(() => () => clearTimeout(timer.current), []);
  const units = drinkUnits(drinks);
  const set = (key, value) => onPatch((a) => {
    const next = { ...(a._drinks || {}), [key]: value };
    return { ...a, _drinks: next, H8: unitsAnswer(drinkUnits(next)) };
  });
  const none = () => {
    onPatch((a) => ({ ...a, _drinks: {}, H8: 'none' }));
    clearTimeout(timer.current);
    timer.current = setTimeout(onNext, ADVANCE_MS);
  };
  return (
    <div className="ck-q ck-drinks">
      <Button className="ck-drinks-none" onClick={none}>None</Button>
      <div className="ck-drinks-rows">
        {DRINKS.map((d) => (
          <div key={d.key} className="ck-drink">
            <span className="ck-drink-name">{d.label}</span>
            <Stepper value={Number(drinks[d.key]) || 0} onChange={(v) => set(d.key, v)} min={0} max={DRINK_MAX} label={d.label} lessLabel={`One fewer: ${d.label.toLowerCase()}`} moreLabel={`One more: ${d.label.toLowerCase()}`} />
          </div>
        ))}
        <div className="ck-drink">
          <span className="ck-drink-name">Other, in units</span>
          <NumberField value={drinks.other ?? ''} onChange={(v) => set('other', v)} unit="units" label="Other drinks, in units" decimals maxDigits={3} />
        </div>
      </div>
      {/* Answered before drinks were counted: say the answer as it was seen (writing rule 48). */}
      <p className="ck-drinks-total" aria-live="polite">
        {!counted && saved && saved !== 'none' ? `You answered “${answerWords('H8', saved)}”.` : unitsLine(units)}
      </p>
      {eye}
    </div>
  );
}

// ------------------------------------------------------------------ results

function AreaFold({ title, fold }) {
  if (!fold.rows.length) return null;
  return (
    <div className="ck-fold">
      <Collapsible capitals summary={(
        <span className="ck-fold-head">
          <span className="ck-fold-title">{title}</span>
        </span>
      )}
      >
        <div className="ck-areas">
          {fold.rows.map((r) => (
            <div key={r.key} className="ck-area">
              <span className="ck-area-name">{r.name}</span>
              <Bar value={r.value / 100} band={r.band} className="ck-area-bar" />
              <span className="ck-area-value">{`${r.value}/100`}</span>
            </div>
          ))}
        </div>
      </Collapsible>
    </div>
  );
}

function ChangeNote({ change }) {
  if (!change) return null;
  return (
    <>
      {change.lead}
      {change.up && <span className="ck-up">{change.up}</span>}
      {change.rest}
    </>
  );
}

/**
 * The results (M12 kresults and mresults), shared by the tool's last
 * screen and the saved check-in's page.
 */
function Results({ userId, today, kind, coach, results, points, goals, note, sprint, checkinId, ensureCheckin, month, eye, commitment = null }) {
  const first = kind === 'first';
  const r = results;
  return (
    <div className="ck-results">
      {note && coach && <NotePanel label={`From ${coach}`} className="ck-note">{note}</NotePanel>}
      <StatGroup className="ck-scores">
        {r.hardware && (
          <Stat panel label={<TermInfo explain={SCORE_EXPLAIN.hardware} helpKey="checkin-hardware-score" label="About the Hardware score">Hardware score</TermInfo>} value={String(r.hardware.value)} unit="/100" note={r.compared ? <ChangeNote change={r.hardware.change} /> : undefined} />
        )}
        {r.software && (
          <Stat panel label={<TermInfo explain={SCORE_EXPLAIN.software} helpKey="checkin-software-score" label="About the Software score">Software score</TermInfo>} value={String(r.software.value)} unit="/100" note={r.compared ? <ChangeNote change={r.software.change} /> : undefined} />
        )}
      </StatGroup>

      {r.compared && (
        <Section title="What improved" as="h3" className="ck-sec">
          {r.improved.length ? (
            <ul className="ck-improved">
              {r.improved.map((x) => <li key={x.key}><i aria-hidden="true" />{x.line}</li>)}
            </ul>
          ) : <p className="ck-plain">{r.improvedEmpty}</p>}
        </Section>
      )}

      {/* Three words at most in capitals (5e rule 29b): M12 drew "One thing to work on". */}
      {/* With a commit question the step was asked there (C7-T8): the summary shows it with its day, no second ask. */}
      {commitment && commitment.todo && (
        <Section title="Your next step" as="h3" className="ck-sec">
          <p className="ck-one-added">{commitment.todo.text}</p>
          {commitment.day && <p className="ck-one-line">{`It’s in your to-dos for ${commitment.day === today ? 'today' : commitment.day === dayAfter(today, 1) ? 'tomorrow' : shortDay(commitment.day)}.`}</p>}
        </Section>
      )}
      {!commitment && r.workOn && (
        <Section title="One next step" as="h3" className="ck-sec">
          <WorkOn userId={userId} today={today} kind={kind} coach={coach} workOn={r.workOn} sprint={sprint} checkinId={checkinId} ensureCheckin={ensureCheckin} month={month} />
        </Section>
      )}

      {r.compared && (
        <Section title="Over time" as="h3" className="ck-sec">
          <CheckinChart points={points} />
          {points.length >= 2 && (
            <ChartTable
              caption="Hardware score and Software score by month"
              columns={[
                { key: 'month', label: 'Month' },
                { key: 'hw', label: 'Hardware score' },
                { key: 'sw', label: 'Software score' },
                ...(points.some((p) => p.trips) ? [{ key: 'trips', label: 'Travel' }] : []),
              ]}
              rows={points.map((p) => ({
                key: p.month,
                cells: { month: p.when, hw: p.hardware == null ? 'Not answered' : `${p.hardware}/100`, sw: p.software == null ? 'Not answered' : `${p.software}/100`, trips: tripsWords(p.trips) },
              }))}
            />
          )}
        </Section>
      )}

      <AreaFold title="Hardware areas" fold={r.hardwareAreas} />
      <AreaFold title="Software areas" fold={r.softwareAreas} />

      {first && goals && <MyGoals goals={goals} />}
      {eye}
    </div>
  );
}

function MyGoals({ goals }) {
  const three = (Array.isArray(goals.G3) ? goals.G3 : []).filter((t) => (t || '').trim());
  if (!(goals.G1 || '').trim() && !three.length) return null;
  return (
    <Section title="My goals" as="h3" className="ck-sec">
      <div className="ck-goals">
        {(goals.G1 || '').trim() && (
          <div className="ck-goal"><span className="ck-goal-label">A year on</span><span className="ck-goal-text">{goals.G1}</span></div>
        )}
        {three.length > 0 && (
          <div className="ck-goal">
            <span className="ck-goal-label">3 things I want from coaching</span>
            {/* One per line, never joined by dots (M12 joined them with " · "). */}
            {three.map((t, i) => <span key={i} className="ck-goal-text">{t}</span>)}
          </div>
        )}
      </div>
    </Section>
  );
}

/** A question's area and topic ("Hardware", "Sleep") as two labels, never with a dot. */
function AreaLabel({ label }) {
  const parts = label.split(' · ');
  return <span className="ck-topic">{parts.map((p) => <span key={p}>{p}</span>)}</span>;
}

// ------------------------------------------------------------------ one thing to work on, and Add to my sprint

const addedKey = (userId, month) => deviceKey('checkin-added', userId, month);

function WorkOn({ userId, today, kind, coach, workOn, sprint, checkinId, ensureCheckin, month }) {
  const toast = useToast();
  const view = useMemo(() => (sprint.data ? sprintPageView(sprint.data, { today }) : null), [sprint.data, today]);
  const running = view?.state === 'running' && (sprint.data?.strategies || []).length > 0;
  const [open, setOpen] = useState(false);
  const [added, setAdded] = useState(() => readJson(addedKey(userId, month)));
  const sprintName = view?.name;
  // The short choice (Tim, 5 Nov, 10:29): up to 3 options, each with
  // "Already doing this", and "Something else". "Already doing this" is
  // remembered on this device for 90 days; choosing nothing is fine.
  const doingKey = deviceKey('checkin-doing', userId);
  const nothingKey = deviceKey('checkin-nothing', userId, month);
  const [doing, setDoing] = useState(() => readJson(doingKey) || {});
  const [kept, setKept] = useState(false);
  const [nothing, setNothing] = useState(() => Boolean(readJson(nothingKey)));
  const offered = optionsToOffer(workOn.key, doing, today);
  const [chosen, setChosen] = useState(null);
  const s = chosen?.key === 'other' ? { as: 'todo', todo: '', habit: { name: '' } } : (chosen || offered[0] || { as: 'todo', todo: '' });
  const habitFrom = running && view.current < view.lengthWeeks ? view.current + 1 : null;
  // Already in this sprint (from this check-in): never offered twice.
  const inSprint = added?.sprintId && added.sprintId === view?.sprintId ? added
    : running && (sprint.data.todos || []).some((t) => t.source === 'other_tool' && t.source_id && t.source_id === checkinId.current)
      ? { as: 'todo' } : null;

  const strategies = (sprint.data?.strategies || []).map((x) => ({ value: x.id, label: x.name }));
  const emptyForm = () => ({
    as: s.as === 'habit' && habitFrom ? 'habit' : 'todo',
    strategyId: strategies.length === 1 ? strategies[0].value : null,
    habit: { id: null, name: s.habit?.name || '', measure: s.habit?.measure || 'count', target: s.habit?.target ?? '', unit: '', per: s.habit?.per || 'week', direction: 'higher', impact: 2, topNumber: null },
    todo: s.todo || '',
  });
  const [form, setForm] = useState(emptyForm);
  const { clear: clearFormDraft } = useDraft({
    userId,
    name: `checkin-add:${month}`,
    value: open ? form : null,
    ready: running,
    onRestore: (d) => { if (d?.as) { setForm(d); setOpen(true); } },
  });

  const add = async () => {
    const sprintId = view.sprintId;
    let ok;
    if (form.as === 'habit') {
      const shaped = habitRow({ ...form.habit, id: newId(), strategyId: form.strategyId }, (sprint.data.sprintHabits || []).length);
      const sh = { sprintHabitId: newId(), settingId: newId(), sprintId, strategyId: form.strategyId, name: shaped.name, sortOrder: shaped.sortOrder, fromWeek: habitFrom, ...shaped };
      sprint.setData((d) => ({
        ...d,
        sprintHabits: [...(d.sprintHabits || []), { id: sh.sprintHabitId, sprint_id: sprintId, habit_id: null, strategy_id: sh.strategyId, name: sh.name, sort_order: sh.sortOrder }],
        sprintSettings: [...(d.sprintSettings || []), {
          id: sh.settingId, sprint_habit_id: sh.sprintHabitId, from_week: habitFrom, measure: sh.measure, unit: sh.unit, target: sh.target, target_per: sh.targetPer,
          limit_value: sh.limit, limit_per: sh.limitPer, direction: sh.direction, top_number: sh.topNumber, impact: sh.impact,
        }],
      }));
      try {
        const r = await addSprintHabit(userId, sh);
        ok = r?.status !== 'superseded';
      } catch (e) {
        toast.error(friendlyError(e, SAVE_ERROR));
        ok = false;
      }
      if (!ok) {
        sprint.setData((d) => ({ ...d, sprintHabits: (d.sprintHabits || []).filter((x) => x.id !== sh.sprintHabitId), sprintSettings: (d.sprintSettings || []).filter((x) => x.id !== sh.settingId) }));
        return;
      }
    } else {
      const id = newId();
      const text = form.todo.trim();
      try {
        const source = await ensureCheckin();
        sprint.setData((d) => ({
          ...d,
          todos: [...(d.todos || []), { id, strategy_id: form.strategyId, text, impact: 2, sprint_id: sprintId, planned_week: view.current, created_on: today, done_on: null, source: 'other_tool', source_id: source, move_on: null, deleted_at: null }],
        }));
        const r = await saveTodo(userId, { id, strategyId: form.strategyId, text, impact: 2, sprintId, week: view.current, createdOn: today, source: 'other_tool', sourceId: source });
        ok = r?.status !== 'superseded';
      } catch (e) {
        toast.error(friendlyError(e, SAVE_ERROR));
        ok = false;
      }
      if (!ok) {
        sprint.setData((d) => ({ ...d, todos: (d.todos || []).filter((t) => t.id !== id) }));
        return;
      }
    }
    const done = { as: form.as, sprintId, sprintName };
    writeJson(addedKey(userId, month), done);
    setAdded(done);
    setOpen(false);
    clearFormDraft();
    toast.show(`Added to your ${sprintName} as a ${form.as === 'todo' ? 'to-do' : 'habit'}.`);
  };

  const ready = Boolean(form.strategyId) && (form.as === 'habit'
    ? habitComplete({ ...form.habit, strategyId: form.strategyId }) && (form.habit.name || '').trim().length <= NAME_MAX
    : Boolean(form.todo.trim()));
  const strategyName = strategies.find((x) => x.value === form.strategyId)?.label;

  const choose = (option) => {
    setChosen(option);
    const next = option.key === 'other'
      ? { as: habitFrom ? 'habit' : 'todo', strategyId: strategies.length === 1 ? strategies[0].value : null, habit: { id: null, name: '', measure: 'count', target: '', unit: '', per: 'week', direction: 'higher', impact: 2, topNumber: null }, todo: '' }
      : {
        as: option.as,
        strategyId: strategies.length === 1 ? strategies[0].value : null,
        habit: { id: null, name: option.habit?.name || '', measure: option.habit?.measure || 'count', target: option.habit?.target ?? '', unit: '', per: option.habit?.per || 'week', direction: 'higher', impact: 2, topNumber: null },
        todo: option.todo || '',
      };
    setForm(next);
    setOpen(true);
  };
  const alreadyDoing = (option) => {
    const next = { ...doing, [`${workOn.key}:${option.key}`]: today };
    writeJson(doingKey, next);
    setDoing(next);
    setKept(true);
  };
  const nothingThisMonth = () => {
    writeJson(nothingKey, true);
    setNothing(true);
  };
  // A habit needs a week to start in; a one-off goes in this week.
  const canAdd = (option) => running && (option.as === 'todo' || Boolean(habitFrom));

  return (
    <div className="ck-one">
      {inSprint ? (
        <>
          <p className="ck-one-added">{addedLine(inSprint.sprintName || sprintName, inSprint.as)}</p>
          {inSprint.as === 'habit' && <p className="ck-one-line">It starts next week.</p>}
        </>
      ) : nothing ? (
        <p className="ck-one-line">Nothing to add this month.</p>
      ) : (
        <>
          <p className="ck-one-question">{workOn.question}</p>
          {kept && <p className="ck-one-kept" role="status">Good, keep it going.</p>}
          <ul className="ck-options">
            {offered.map((o) => (
              <li key={o.key} className="ck-option">
                <span className="ck-option-text">{o.text}</span>
                <span className="ck-option-reason">{o.reason}</span>
                <span className="ck-option-actions">
                  {canAdd(o) && <Button variant="text" onClick={() => choose(o)}>{o.as === 'habit' ? 'Add it as a habit' : 'Add it as a to-do'}</Button>}
                  <Button variant="text" onClick={() => alreadyDoing(o)}>Already doing this</Button>
                </span>
              </li>
            ))}
          </ul>
          {running && <Button className="ck-one-add" onClick={() => choose({ key: 'other' })}>Something else</Button>}
          {!running && <p className="ck-one-next">{noSprintLine({ kind, coachName: coach })}</p>}
          <Button variant="text" className="ck-one-nothing" onClick={nothingThisMonth}>Nothing this month</Button>
        </>
      )}
      {running && (
        <SlidePanel
          open={open}
          onClose={() => setOpen(false)}
          title="Add to my sprint"
          footer={(
            <div className="ds-panel-actions">
              <Button onClick={() => setOpen(false)}>Cancel</Button>
              <Button variant="primary" disabled={!ready} onClick={() => ready && add()}>Add to my sprint</Button>
            </div>
          )}
        >
          <div className="ds-panel-form">
            {habitFrom && chosen?.key === 'other' && (
              <Choice
                label="How do you want to add it?"
                options={[{ value: 'habit', label: 'Add it as a habit' }, { value: 'todo', label: 'Add it as a to-do' }]}
                value={form.as}
                onChange={(as) => setForm((f) => ({ ...f, as }))}
                form="pills"
              />
            )}
            {form.as === 'habit' ? (
              <>
                <HabitEditor
                  habit={form.habit}
                  onChange={(patch) => setForm((f) => ({ ...f, habit: patch.measure ? withMeasure({ ...f.habit, ...patch }, patch.measure) : { ...f.habit, ...patch } }))}
                />
                <p className="ds-panel-note">It starts in week {habitFrom}, so this week’s score stays as it is.</p>
              </>
            ) : (
              <TextBox label="What needs doing?" who="me" lines="one" maxLength={300} value={form.todo} onChange={(todo) => setForm((f) => ({ ...f, todo }))} />
            )}
            <Choice
              label={strategyName ? 'Which Strategy does it serve?' : 'Which Strategy?'}
              options={strategies}
              value={form.strategyId}
              onChange={(strategyId) => setForm((f) => ({ ...f, strategyId }))}
              form="rows"
            />
          </div>
        </SlidePanel>
      )}
    </div>
  );
}

// ------------------------------------------------------------------ a saved check-in

function CheckinRead({ userId, today, loaded, row }) {
  useFirstCheckinTab(row?.kind === 'first');
  const navigate = useNavigate();
  const sprint = useSprintPage(userId);
  const { data } = loaded;
  const { coach, eye } = useCheckinEye(userId, loaded);
  const previous = previousCheckin(data.checkins, row.month);
  const results = useMemo(() => checkinResults({ answers: row.answers || {}, previous }), [row.answers, previous]);
  const points = useMemo(() => checkinPoints(data.checkins.filter((c) => c.month <= row.month)), [data.checkins, row.month]);
  const checkinId = useRef(row.id);
  // B479 (cycle 35; Action first rule 2): a review whose commit made its next step shows that step, "Your next step"
  // with its day, as its summary did, never "One next step" again straight after. The step is the to-do this device
  // kept for the month (commitKept), while it's still there; with none (skipped, or another device) the offer stays.
  const savedCommitment = useMemo(() => {
    const kept = readCommit(userId, `checkin:${row.month}`);
    const rows = Array.isArray(sprint.data?.todos) ? [...sprint.data.todos, ...(sprint.data.backlogTodos || [])] : undefined;
    const todo = commitToShow({ todos: rows, source: 'other_tool', sourceId: null, kept, waiting: Boolean(kept && waitingFor(userId, 'todos', kept.id)) });
    if (!todo) return null;
    const r = (rows || []).find((x) => x && x.id === todo.id);
    return { todo, day: r?.planned_on || null };
  }, [userId, row.month, sprint.data]);
  // Walk item 24 (27 Nov): the eyebrow is the date alone, "Thursday 5 November", as Home's is; a date in another
  // year keeps its year (a date drops its year only in the current year).
  const doneKey = checkinDoneDay(row.finished_at); // B448: the app's day on the saved zone, as its month
  const when = doneKey ? `${dayTitle(doneKey)}${doneKey.slice(0, 4) === today.slice(0, 4) ? '' : ` ${doneKey.slice(0, 4)}`}` : monthFull(row.month);
  return (
    <div className="ui-root">
      <DesignHeader />
      <div className="plan-page ipp-page ck-page">
        <PageOpening label={when} title={checkinTitle(row)} line={B2_LINES.monthlyReview} aside={eye} />
        <Results
          userId={userId}
          today={today}
          kind={row.kind}
          coach={coach}
          results={results}
          points={points}
          goals={row.kind === 'first' ? row.goals || {} : null}
          note={data.notes?.find((n) => n.month === row.month)?.note || null}
          sprint={sprint}
          checkinId={checkinId}
          ensureCheckin={() => Promise.resolve(row.id)}
          month={row.month}
          eye={null}
          commitment={savedCommitment}
        />
        <div className="ck-change">
          <Button onClick={() => navigate(`${checkinPath(row.month)}/answers`, { state: { from: checkinPath(row.month) } })}>Edit my answers</Button>
        </div>
      </div>
    </div>
  );
}

import { useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { AuthContext } from '../../context/AuthContext';
import DesignHeader from '../../components/DesignHeader';
import { BackLink } from '../../components/ui/DiscardLink';
import {
  AddLink,
  CardHead,
  Button,
  PeakMomentList,
  PeakMomentRow,
  ErrorMessage,
  GuidedSummary,
  GuidedTool,
  Loading,
  PageOpening,
  SprintDial,
  SprintLengthChoice,
  SprintStartChoice,
  StandardChoice,
  TextBox,
  WhoSees,
  clearGuideDraft,
  dayLabel,
  nextMondayKey,
  useToast,
  LoadError,
} from '../../components/design';
import { readCache, writeCache } from '../../lib/pageCache';
import { clearDraft, readDraft, useDraft } from '../../lib/drafts';
import { isNetworkError } from '../../lib/connection';
import { newId } from '../../lib/syncQueue';
import { friendlyError } from '../../lib/friendlyError';
import { loadSprintStart, makeSprintSummary, recordPlanVersion, saveStrategy, saveStrategyLink, startSprint } from '../../lib/performance/api';
import {
  LABEL_MAX,
  carrySources,
  earliestStart,
  finishDay,
  openRecovery,
  recoveriesEnded,
  recoveryToEnd,
  habitCountWords,
  habitDraftOf,
  habitFromPlanRow,
  planSnapshot,
  localToday,
  nextSprintNumber,
  pendingAction,
  pendingStart,
  runningSprint,
  sprintAnswersFrom,
  sprintHabitsFrom,
  sprintLabel,
  sprintStanding,
  sprintStandard,
  sprintWeeks,
  startingSprint,
  strategyMissing,
  suggestedStart,
  addedHabitLine,
  withPickedMeasure,
} from '../../lib/performance';
import {
  clearPendingStart,
  clearSprintSetup,
  keepPendingStart,
  readPendingStart,
  readSprintSetup,
} from '../../lib/performance/sprintSetup';
import { SPRINT_LABEL_PLACEHOLDER, exampleRole } from '../../content/planBuilder';
import { usePeakMoments } from '../../lib/peakMoments/store';
import { COMMIT_NEEDED, DAY_ONE_QUESTION, commitTodo } from '../../lib/performance/commitQuestions';
import CommitTodo from './CommitTodo';
import SprintHabitsStep from './SprintHabitsStep';
import { metaItems, sprintMoments, whenWords } from '../../lib/peakMoments/model';
import { addDays as addDayKey } from '../../lib/scores/dates.js';
import '../peakMoments/peakMoments.css';
import { B2_LINES } from '../../content/pageLines/client';
import './performance.css';
import { TOOL_CLOSED } from '../../content/pageLines/client';

// Start a sprint (mock-up M6, "Start a sprint"; read in full with its
// notes). One guided tool, one question per screen, with the % complete
// bar (the approved rule over M6's step list): how long (2 to 16 weeks, 12
// suggested, and an optional label), when it starts (any day), the
// performance standard (85 suggested; 85 and fixed for an organisation
// seat), the habits it takes from the plan (keep, change or remove each,
// or add one for this sprint only), the peak moments in it, "What will you
// do on day one?" (Stage D, Draft 11: the commit question, never skipped,
// saved as a to-do in week 1 for the Strategy it serves), then Ready.
//
// Coming from Build your plan, the first sprint was chosen there: it is
// created straight away from that hand-over (sprintSetup.js), with every
// habit in the plan.
//
// One running sprint per person (audit risk R4): when one is running, the
// page says so first, with its review or a new sprint; starting the new
// one finishes the old one, even when its review was skipped.
//
// Nothing is written until "Start": the answers wait in the draft on the
// device. The start itself is kept on the device with all its ids before
// anything is sent (pendingStart), so a double tap or a refresh mid-save
// sends the same rows again and never makes a second sprint.

const CACHE = 'performance-sprint-start';
const DRAFT = 'performance-sprint-start';
const stepDraftKey = (userId) => `performance-sprint-start-${userId}`;
const START_ERROR = 'Your sprint didn’t start. Check your connection and try again.';

// One start at a time for each pending record, even if the page is
// mounted twice (a second tap, or React checking effects in development).
const underWay = new Map();

export default function SprintStart() {
  const { user } = useContext(AuthContext);
  const userId = user?.id;
  const [state, setState] = useState({ data: null, error: null });

  // Fresh from the server, as the start writes over what is there (which
  // sprint is running, the next number). Offline, the device's copy.
  useEffect(() => {
    if (!userId) return undefined;
    let live = true;
    loadSprintStart(userId).then((data) => {
      if (!live) return;
      writeCache(userId, CACHE, data);
      setState({ data, error: null });
    }).catch((error) => {
      if (!live) return;
      const cached = isNetworkError(error) ? readCache(userId, CACHE) : null;
      setState(cached ? { data: cached.v, error: null } : { data: null, error });
    });
    return () => { live = false; };
  }, [userId]);

  if (state.error) {
    return (
      <Shell>
        <LoadError>Your plan didn’t load. Check your connection and try again.</LoadError>
      </Shell>
    );
  }
  if (!state.data) {
    return <div className="ui-root plan-builder-wait"><Loading label="Loading your plan" className="ds-loading--page" /></div>;
  }
  return <SprintStartView key={userId} userId={userId} data={state.data} />;
}

// A plain page (not the full-screen tool): the header, the back link and
// the title, for the states around the tool.
function Shell({ children, title = 'Start a sprint' }) {
  const navigate = useNavigate();
  return (
    <div className="ui-root">
      <DesignHeader />
      <div className="plan-page ipp-page">
        <div className="plan-back-row"><BackLink onClick={() => navigate('/performance-plan')} label="Individual Performance Plan" /></div>
        <PageOpening title={title} line={B2_LINES.sprintStart} />
        {children}
      </div>
    </div>
  );
}

function SprintStartView({ userId, data }) {
  const navigate = useNavigate();
  const location = useLocation();
  const today = localToday();
  const running = runningSprint(data.sprints);
  const number = nextSprintNumber(data.sprints);
  const allHabits = useMemo(() => (data.habits || []).map(habitFromPlanRow), [data.habits]);

  // What this visit does, decided once from what is saved and on the device.
  const [phase, setPhase] = useState(() => {
    const pending = readPendingStart(userId);
    if (pending) {
      if (pendingAction(pending, data.sprints) === 'resend') return { kind: 'starting', pending };
      clearPendingStart(userId);
    }
    if (!data.plan) return { kind: 'noplan' };
    const handover = location.state?.sprintSetup || readSprintSetup(userId);
    if (handover && data.sprints.length) clearSprintSetup(userId);
    // The first sprint, chosen in Build your plan: made straight away,
    // unless its start day has passed (then it is asked again).
    if (handover && !data.sprints.length && handover.startOn >= today) {
      return {
        kind: 'starting',
        pending: pendingStart({
          endRecovery: recoveryToEnd(data.recoveries || [], today),
          planId: data.plan.id,
          number: 1,
          startOn: handover.startOn,
          lengthWeeks: handover.lengthWeeks,
          standard: data.fixedStandard ?? handover.standard,
          label: handover.label,
          habits: allHabits,
          // Build your plan's commit answer, as a to-do in week 1 (Stage D, Draft 11).
          firstTodo: handover.firstTodo || null,
        }, newId),
      };
    }
    const proceeded = Boolean(readDraft(userId, DRAFT)?.v?.proceed) || Boolean(location.state?.skipReview);
    if (running && !proceeded) return { kind: 'running' };
    return { kind: 'flow' };
  });

  const forgetFlow = useCallback(() => {
    clearDraft(userId, DRAFT);
    clearGuideDraft(stepDraftKey(userId));
  }, [userId]);

  const begin = useCallback((pending) => {
    keepPendingStart(userId, pending);
    setPhase({ kind: 'starting', pending });
  }, [userId]);

  // The start itself, once per pending record.
  useEffect(() => {
    if (phase.kind !== 'starting') return;
    const p = phase.pending;
    keepPendingStart(userId, p);
    let work = underWay.get(p.sprintId);
    if (!work) {
      work = startSprint(userId, p).finally(() => underWay.delete(p.sprintId));
      underWay.set(p.sprintId, work);
    }
    let live = true;
    work.then((r) => {
      // An organisation seat's summary of the sprint just finished: online
      // only, best effort.
      if (p.finish && !r.queued) makeSprintSummary(p.finish.sprintId).catch(() => {});
      // Waiting in the offline queue (or cut off by a refresh, which the
      // queue then holds): kept, so the next visit sends it again.
      if (r.queued) keepPendingStart(userId, { ...p, queued: true });
      else clearPendingStart(userId);
      clearSprintSetup(userId);
      forgetFlow();
      if (!live) return;
      navigate('/performance-sprint', {
        replace: true,
        state: { toast: `Saved. Your Performance Sprint starts ${dayLabel(p.startOn)}.` },
      });
    }).catch((error) => {
      if (live) setPhase({ kind: 'failed', pending: p, error });
    });
    return () => { live = false; };
  }, [phase, userId, navigate, forgetFlow]);

  if (phase.kind === 'starting') {
    return <div className="ui-root plan-builder-wait"><Loading label="Starting your Performance Sprint" className="ds-loading--page" /></div>;
  }

  if (phase.kind === 'failed') {
    return (
      <Shell>
        <div className="ipp-gap">
          <ErrorMessage keepsHappening>{friendlyError(phase.error, START_ERROR)}</ErrorMessage>
        </div>
        <div className="ds-actions ipp-actions">
          <Button variant="primary" onClick={() => setPhase({ kind: 'starting', pending: phase.pending })}>Try again</Button>
        </div>
      </Shell>
    );
  }

  if (phase.kind === 'noplan') {
    return (
      <Shell>
        <div className="ipp-gap ipp-coming">
          <p>A sprint carries out your plan.</p>
          <p>Build your plan first, and your first sprint starts from there.</p>
        </div>
        <div className="ds-actions ipp-actions">
          <Button variant="primary" onClick={() => navigate('/performance-plan/build')}>Build my plan</Button>
        </div>
      </Shell>
    );
  }

  if (phase.kind === 'running') {
    const standing = sprintStanding(running, data.recoveries, today);
    const name = 'Your Performance Sprint';
    const review = () => navigate('/performance-sprint/review');
    const proceed = () => setPhase({ kind: 'flow' });
    return (
      <Shell>
        <div className="ipp-gap ipp-coming sprint-start-running">
          {standing.over ? (
            <>
              <p>{`${name} ended on ${dayLabel(standing.endOn)}.`}</p>
              <p>Its review is waiting for you.</p>
            </>
          ) : standing.started ? (
            <>
              <p>{`${name} is still running.`}</p>
              <p>{`It ends on ${dayLabel(standing.endOn)}.`}</p>
            </>
          ) : (
            <>
              <p>{`${name} hasn’t started yet.`}</p>
              <p>{`It starts on ${dayLabel(running.start_on)}.`}</p>
            </>
          )}
          <p>Starting a new sprint finishes this one.</p>
        </div>
        <div className="ds-actions ipp-actions">
          {standing.over ? (
            <>
              <Button variant="primary" onClick={review}>Review this sprint</Button>
              <Button onClick={proceed}>Start a new sprint</Button>
            </>
          ) : (
            <>
              <Button variant="primary" onClick={proceed}>Start a new sprint</Button>
              <Button onClick={review}>Review this sprint</Button>
            </>
          )}
        </div>
      </Shell>
    );
  }

  return (
    <SprintFlow
      userId={userId}
      data={data}
      today={today}
      number={number}
      running={running}
      proceed={Boolean(running)}
      onStart={begin}
    />
  );
}

function SprintFlow({ userId, data, today, number, running, proceed, onStart }) {
  const navigate = useNavigate();
  const toast = useToast();
  const role = exampleRole(data.personSettings?.describes_you);
  const fixedStandard = data.fixedStandard ?? null;
  const planHabits = data.habits || [];
  // The plan's Strategies, and any added in place from the habits step ("Add a Strategy", when there are none).
  const [strategies, setStrategies] = useState(() => data.strategies || []);
  const [links, setLinks] = useState(() => data.links || []);
  const planRef = useRef({ ...data.plan, snapshot: data.latestVersion?.snapshot || null });
  const sources = useMemo(
    () => carrySources({ planHabits, lastSprintHabits: data.lastSprintHabits || [], strategies }),
    [planHabits, data.lastSprintHabits, strategies],
  );
  const name = 'Performance Sprint';

  // The answers start as M6 suggests (12 weeks, next Monday, 85%), or from
  // a first sprint chosen in Build your plan whose start day has passed.
  // Never on a day the last sprint still holds (its review finished it today).
  const earliest = earliestStart(data.sprints || [], today);
  const [initial] = useState(() => {
    const handover = readSprintSetup(userId);
    const monday = nextMondayKey(today);
    // Today from Monday to Wednesday, next Monday from Thursday (suggestedStart; cycle 6).
    const answers = handover ? sprintAnswersFrom(handover, monday) : startingSprint(suggestedStart(today, earliest));
    return {
      planId: data.plan.id,
      number,
      proceed,
      sprint: answers.start < earliest ? { ...answers, start: monday } : answers,
      label: handover?.label && !handover.template ? handover.label : '',
      carry: {},
      added: [],
      addTo: strategies[0]?.id || null,
      dayOne: '',
      dayOneStrategy: strategies[0]?.id || null,
    };
  });
  const [draft, setDraft] = useState(initial);
  const set = useCallback((patch) => setDraft((d) => ({ ...d, ...(typeof patch === 'function' ? patch(d) : patch) })), []);
  const draftRef = useRef(draft);
  useEffect(() => { draftRef.current = draft; }, [draft]);

  // Kept on the device and put back after a refresh ("Draft restored"),
  // for this same plan and sprint number.
  useDraft({
    userId,
    name: DRAFT,
    value: draft,
    ready: true,
    onRestore: (d) => {
      if (!d || d.planId !== data.plan.id || d.number !== number || !d.sprint) return;
      const sprintBack = d.sprint.start < earliest ? { ...d.sprint, start: initial.sprint.start } : d.sprint;
      setDraft({ ...initial, ...d, sprint: sprintBack, proceed: initial.proceed || d.proceed });
    },
  });

  const sprint = draft.sprint;
  const setSprint = (patch) => set((d) => ({ sprint: { ...d.sprint, ...patch } }));
  const weeks = sprintWeeks(sprint);
  const standard = sprintStandard(sprint, fixedStandard);
  const label = sprintLabel(draft.label, sprint.tpl);
  const chosen = sprintHabitsFrom([...sources.fromSprint, ...sources.fromPlan], draft.carry, draft.added);
  const peak = usePeakMoments(userId);
  const sprintDates = weeks && sprint.start ? { start: sprint.start, end: addDayKey(sprint.start, weeks * 7 - 1) } : null;
  const peakInSprint = sprintDates ? sprintMoments(peak.moments, sprintDates) : [];

  // ------------------------------------------------------------ habits
  const choose = (src, choice) => set((d) => {
    const had = d.carry[src.key];
    return { carry: { ...d.carry, [src.key]: { choice, edit: had?.edit || habitDraftOf(src) } } };
  });
  const changeEdit = (src, patch) => set((d) => {
    const had = d.carry[src.key]?.edit || habitDraftOf(src);
    const edit = patch.measure ? withPickedMeasure({ ...had, ...patch }, patch.measure) : { ...had, ...patch };
    return { carry: { ...d.carry, [src.key]: { choice: 'change', edit } } };
  });
  const dayOneStrategy = strategies.some((s) => s.id === draft.dayOneStrategy) ? draft.dayOneStrategy : strategies[0]?.id || null;
  const [chipOpen, setChipOpen] = useState(null); // { id, chip } of the row whose chip shows its choices
  const addHabit = (h) => set((d) => ({ added: [...d.added, h] }));
  const changeAdded = (id, patch) => set((d) => ({
    added: d.added.map((h) => (h.id === id ? (patch.measure ? withPickedMeasure({ ...h, ...patch }, patch.measure) : { ...h, ...patch }) : h)),
  }));
  const removeAdded = (h) => {
    const at = draftRef.current.added.findIndex((x) => x.id === h.id);
    set((d) => ({ added: d.added.filter((x) => x.id !== h.id) }));
    toast.saved({
      message: 'Deleted',
      onUndo: () => set((d) => ({ added: [...d.added.slice(0, at), h, ...d.added.slice(at)] })),
    });
  };
  // "Add a Strategy" in place (NEXT.md 8 Dec 00:07): saved to the plan as Edit my plan saves one (a major version,
  // versions.js), then the step carries on with it chosen for the list.
  const addStrategy = async (strategyName, objectiveIds) => {
    const plan = planRef.current;
    const row = { id: newId(), plan_id: plan.id, name: strategyName, description: null, sort_order: strategies.length, archived_at: null };
    const newLinks = objectiveIds.map((objective_id) => ({ strategy_id: row.id, objective_id }));
    const snap = (list, l) => planSnapshot({ mission: plan.mission, objectives: data.objectives || [], strategies: list, links: l, habits: planHabits });
    const before = plan.snapshot || snap(strategies, links);
    await saveStrategy(userId, plan.id, { id: row.id, name: row.name, description: null, sortOrder: row.sort_order }).save;
    for (const oid of objectiveIds) await saveStrategyLink(userId, row.id, oid, true);
    const after = snap([...strategies, row], [...links, ...newLinks]);
    const v = await recordPlanVersion(userId, plan, { before, after });
    planRef.current = { ...plan, major: v.major, minor: v.minor, snapshot: after };
    setStrategies((list) => [...list, row]);
    setLinks((l) => [...l, ...newLinks]);
    set({ addTo: row.id, dayOneStrategy: row.id });
  };


  // ------------------------------------------------------------ steps
  const steps = [
    {
      key: 'length',
      percent: 0,
      name: 'Length',
      label: name,
      question: 'How long is this sprint?',
      render: () => (
        <div>
          <SprintLengthChoice sprint={sprint} onChange={setSprint} />
          <div className="sprint-start-label">
            <TextBox
              label="What do you want to call it?"
              lines="one"
              maxLength={LABEL_MAX}
              value={draft.label}
              onChange={(v) => set({ label: v })}
              placeholder={SPRINT_LABEL_PLACEHOLDER}
            />
            <p className="ds-hint">Optional.</p>
          </div>
        </div>
      ),
    },
    {
      key: 'start',
      percent: 25,
      name: 'Start',
      question: 'When does it start?',
      render: () => <SprintStartChoice sprint={sprint} onChange={setSprint} earliest={earliest} />,
    },
    {
      key: 'standard',
      percent: 50,
      name: 'Standard',
      question: 'What’s your performance standard this time?',
      render: () => <StandardChoice sprint={sprint} onChange={setSprint} fixed={fixedStandard} label="What’s your performance standard this time?" />,
    },
    {
      key: 'habits',
      percent: 75,
      name: 'Habits',
      label: 'Habits',
      question: 'What habits will you work on this sprint?',
      // Next waits while a new habit has no Strategy picked (more than one Strategy: picked on the row, never a default),
      // and its Strategy chip opens; the step itself can be left empty, so there's nothing to skip (cycle 6).
      required: true,
      check: () => strategyMissing(draft.added, strategies)?.message || null,
      onRefused: () => { const m = strategyMissing(draftRef.current.added, strategies); if (m) setChipOpen({ id: m.id, chip: 'strategy' }); },
      // The eye beside the question (rule 29d, Tim, 5 Nov).
      eye: <WhoSees audience="me" />,
      render: () => (
        <SprintHabitsStep
          strategies={strategies}
          objectives={data.objectives || []}
          sources={sources}
          carry={draft.carry}
          onCarryChoose={choose}
          onCarryEdit={changeEdit}
          added={draft.added}
          onAdd={addHabit}
          onChangeAdded={changeAdded}
          onRemoveAdded={removeAdded}
          onAddStrategy={addStrategy}
          chipOpen={chipOpen}
          onChipOpen={setChipOpen}
        />
      ),
    },
    // Peak moments (M18; Phase 8b): which moments in this sprint need you
    // at your best. It can be skipped. Add opens Add a peak moment and
    // comes back here (the sprint's answers and this step are kept).
    // Only when a peak moment falls in this sprint (cycle 6, NEXT.md 8 Dec 08:35 answer 4: 51 of 51 test people saw an
    // empty screen here, and the low ones felt behind for it). Peak moments has its own tile for adding one.
    ...(peakInSprint.length ? [{
      key: 'peak',
      percent: 88,
      name: 'Peak moments',
      question: 'When do you need to be at your best?',
      render: () => (
        <div>
          <CardHead label="Peak moments in this sprint" as="h3" add={<AddLink label="Add a peak moment" onClick={() => navigate('/peak-moments/add', { state: { from: '/performance-sprint/start' } })} />} />
          {peakInSprint.length > 0 && (
            <PeakMomentList label="Peak moments in this sprint">
              {peakInSprint.map((o) => (
                <PeakMomentRow key={o.key} name={o.moment.name} meta={metaItems(o.moment, today)} date={whenWords(o.on, o.endsOn, today)} />
              ))}
            </PeakMomentList>
          )}
        </div>
      ),
    }] : []),
    // The commit question (Stage D, Draft 11): it can't be skipped, and the
    // answer is a to-do in the sprint's first week, for the Strategy chosen.
    ...(strategies.length ? [{
      key: 'dayOne',
      percent: 94,
      name: 'Day one',
      question: DAY_ONE_QUESTION,
      required: true,
      eye: <WhoSees audience="me" />,
      check: () => (draft.dayOne.trim() ? null : COMMIT_NEEDED),
      render: () => (
        <CommitTodo
          question={DAY_ONE_QUESTION}
          text={draft.dayOne}
          onText={(dayOne) => set({ dayOne })}
          strategies={strategies}
          strategyId={dayOneStrategy}
          onStrategy={(dayOneStrategy) => set({ dayOneStrategy })}
        />
      ),
    }] : []),
  ];
  const stepAt = (key) => Math.max(0, steps.findIndex((s) => s.key === key));

  const habitNotes = [];
  if (chosen.unfinishedChanges) {
    habitNotes.push(chosen.unfinishedChanges === 1
      ? 'One change isn’t finished, so that habit stays as your plan has it.'
      : `${chosen.unfinishedChanges} changes aren’t finished, so those habits stay as your plan has them.`);
  }
  if (chosen.unfinishedAdded) {
    habitNotes.push(chosen.unfinishedAdded === 1
      ? 'One new habit isn’t finished, so it isn’t added.'
      : `${chosen.unfinishedAdded} new habits aren’t finished, so they aren’t added.`);
  }
  const habitsValue = (
    <span className="plan-sum-list">
      <span>{habitCountWords(chosen.habits.length)}</span>
      {chosen.habits.filter((h) => !h.habitId).map((h) => (
        <small key={`${h.strategyId}-${h.name}`} className="plan-sum-note">{addedHabitLine(h.name)}</small>
      ))}
      {habitNotes.map((n) => <small key={n} className="plan-sum-note">{n}</small>)}
    </span>
  );

  steps.push({
    key: 'ready',
    name: 'Ready',
    title: name,
    nudges: ['Check it, then start.'],
    eye: <WhoSees audience="me" />,
    render: (tool) => (
      <div>
        <SprintDial length={weeks ?? 12} />
        <GuidedSummary
          onChange={tool.go}
          rows={[
            { label: 'Length', step: stepAt('length'), value: weeks ? `${weeks} weeks${sprint.tpl ? ', for your first 90 days in a new role' : ''}` : '' },
            { label: 'Label', step: stepAt('length'), value: label || 'None' },
            { label: 'Starts', editName: 'the start date', step: stepAt('start'), value: sprint.start === today ? `Today, ${dayLabel(sprint.start)}` : dayLabel(sprint.start) },
            { label: 'Performance standard', step: stepAt('standard'), value: standard != null ? `${standard}%` : '' },
            { label: 'Habits', step: stepAt('habits'), value: habitsValue },
            ...(strategies.length ? [{ label: 'Day one', editName: 'what you’ll do on day one', step: stepAt('dayOne'), value: draft.dayOne.trim() }] : []),
          ]}
        />
        {running && (
          <p className="plan-muted sprint-start-gap">Starting it finishes your current sprint.</p>
        )}
        {openRecovery(data.recoveries || []) && (
          <p className="plan-muted sprint-start-gap">Starting it ends your recovery today.</p>
        )}
      </div>
    ),
  });

  const leaving = useRef(false);
  const close = () => {
    navigate('/performance-plan', { replace: true, state: { toast: TOOL_CLOSED } });
  };

  const finish = () => {
    if (leaving.current) return;
    if (!weeks) {
      toast.error('This sprint has no length yet. Pick one from 2 to 16 weeks, then start.');
      return;
    }
    if (standard == null) {
      toast.error('This sprint has no performance standard yet. Pick one from 50 to 100, then start.');
      return;
    }
    leaving.current = true;
    const ending = recoveryToEnd(data.recoveries || [], today);
    onStart(pendingStart({
      planId: data.plan.id,
      number,
      startOn: sprint.start,
      lengthWeeks: weeks,
      standard,
      label,
      habits: chosen.habits,
      firstTodo: ((t) => (t ? { ...t, createdOn: today } : null))(commitTodo(draft.dayOne, dayOneStrategy, strategies)),
      finish: running ? { sprintId: running.id, number: running.number, endOn: finishDay(running, recoveriesEnded(data.recoveries, ending), today, sprint.start) } : null,
      endRecovery: ending,
    }, newId));
  };

  return (
    <div className="ui-root plan-builder-wait">
      <GuidedTool
        name="Start a sprint"
        steps={steps}
        progress="percent"
        skipLabel="Skip"
        finishLabel="Start my sprint"
        role={role}
        draftKey={stepDraftKey(userId)}
        onClose={close}
        onFinish={finish}
      />
    </div>
  );
}

import { useCallback, useContext, useEffect, useRef, useState } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { AuthContext } from '../../context/AuthContext';
import { MissionContext } from '../../context/MissionContext';
import {
  AddLink,
  CardHead,
  AlignmentCheck,
  Button,
  Dropdown,
  GuidedSummary,
  GuidedTool,
  HabitEditor,
  ListRows,
  Loading,
  RowChip,
  movedInList,
  SprintDial,
  TextBox,
  WhoSees,
  clearGuideDraft,
  dayLabel,
  dayTimeWords,
  useToast,
  LoadError,
} from '../../components/design';
import { readCache, writeCache } from '../../lib/pageCache';
import { useDraft, clearDraft } from '../../lib/drafts';
import { isNetworkError } from '../../lib/connection';
import { newId } from '../../lib/syncQueue';
import { friendlyError } from '../../lib/friendlyError';
import {
  loadEarlierVersion,
  loadPlanEditor,
  loadPlanVersions,
  saveSharing,
} from '../../lib/performance/api';
import { draftFromEarlier, earlierRows } from '../../lib/performance/earlierPlan';
import {
  MAX_OBJECTIVES,
  MISSION_MAX,
  NAME_MAX,
  alignmentCheck,
  alignmentLines,
  applySave,
  draftFromRows,
  draftMission,
  missionTooLong,
  emptyHabit,
  emptyObjective,
  hasHabitStep,
  habitsQuestion,
  habitsWords,
  localToday,
  namedObjectives,
  objectiveComplete,
  objectiveDateChip,
  objectiveKindChip,
  objectiveMissingLine,
  objectiveSummary,
  objectiveTargetChip,
  removeObjective,
  removeStrategyFrom,
  reorderWithin,
  savableRows,
  servesNames,
  sprintSetupFrom,
  sprintStandard,
  sprintWeeks,
  unfinishedObjectivesProblem,
  startingSprint,
  strategySections,
  suggestedStart,
  switchIsOn,
  versionLabel,
  withMeasure,
  workingDaysWords,
} from '../../lib/performance';
import { keepSprintSetup } from '../../lib/performance/sprintSetup';
import StrategyInPlace from '../../components/design/StrategyInPlace';
import usePlanSaves from './usePlanSaves';
import CommitTodo from './CommitTodo';
import { COMMIT_NEEDED, FIRST_DAY_NEEDED, FIRST_STRATEGY_NEEDED, PLAN_FIRST_QUESTION, commitTodo } from '../../lib/performance/commitQuestions';
import { MISSION_EXAMPLE, PLAN_PLACEHOLDERS, STRATEGY_EXAMPLES, exampleRole } from '../../content/planBuilder';
import { FirstSprintSheet, ObjectiveDateSheet, ObjectiveKindSheet, ObjectiveSheet, ObjectiveTargetSheet, StrategySheet } from './PlanListParts';
import './performance.css';
import { TOOL_CLOSED } from '../../content/pageLines/client';

// Build your plan, and editing it afterwards (mock-up M6, "Build your
// plan"; read in full with its notes). One guided tool, one question per
// screen, with the % complete bar (the approved rule over M6's step list):
// My Mission, Outcome Objectives, one Strategies screen with a section for
// each named objective (cycle 6; NEXT.md 8 Dec 04:25 answer 1, Todoist's
// sections), habits, then for a new plan "Your first sprint" (the working
// days, length, start and standard, already answered, as four rows each
// with Edit opening its picker in a sheet, Apple's Settings; 04:25 answer
// 1), the first step (always: 04:25 answer 1), and Ready. Editing uses the
// same steps, without the sprint's (Start a sprint asks those each time).
//
// Everything saves as you go (Saving, Saved, Will sync offline): each
// change is written once it is complete enough for the tables, and until
// then it waits in the draft on the device (src/lib/performance/builder.js).
// A plan's version is kept when the plan is first finished (1.0) and,
// when editing, each time the editor is left after a change, major or
// minor by the rules in versions.js.
//
// The first sprint's length, start and standard are handed to Start a
// sprint, which creates the sprint (Phase 2 step 3).

const CACHE = 'performance-plan-editor';
const draftName = (mode) => `performance-plan:${mode}`;
const stepDraftKey = (mode, userId) => `performance-plan-${mode}-${userId}`;
const SAVE_ERROR = 'That didn’t save. Check your connection and try again.';

// Moves focus to a box that has just been added, once it is on screen.
function focusSoon(id) {
  requestAnimationFrame(() => requestAnimationFrame(() => document.getElementById(id)?.focus()));
}

export default function PlanBuilder({ editing = false }) {
  const { user } = useContext(AuthContext);
  const userId = user?.id;
  const { search } = useLocation();
  const [state, setState] = useState({ data: null, error: null });

  // The plan as it stands now, fresh from the server: the editor writes
  // over it, so it never starts from an old copy. Offline, the device's
  // copy is used, and the saves wait in the queue.
  useEffect(() => {
    if (!userId) return undefined;
    let live = true;
    // "Start from my last plan" (follow-up 14, item 4): the newest earlier version, read whole, fills a new plan's
    // builder to check and confirm. Never over a plan already being built (its own rows win).
    const fromLast = new URLSearchParams(search).get('from') === 'last';
    const lastPlan = async (data) => {
      if (!fromLast || (data.plan && data.latestVersion) || (data.strategies || []).length || (data.objectives || []).length) return null;
      const { earlier } = await loadPlanVersions(userId).catch(() => ({ earlier: [] }));
      const newest = earlierRows(earlier)[0];
      const whole = newest ? await loadEarlierVersion(userId, newest.id).catch(() => null) : null;
      return whole ? draftFromEarlier(whole.snapshot, newId) : null;
    };
    loadPlanEditor(userId).then(async (data) => {
      const start = await lastPlan(data);
      if (!live) return;
      writeCache(userId, CACHE, data);
      setState({ data, start, error: null });
    }).catch((error) => {
      if (!live) return;
      const cached = isNetworkError(error) ? readCache(userId, CACHE) : null;
      setState(cached ? { data: cached.v, error: null } : { data: null, error });
    });
    return () => { live = false; };
  }, [userId]);

  if (state.error) {
    return (
      <div className="ui-root plan-builder-wait">
        <LoadError>Your plan didn’t load. Check your connection and try again.</LoadError>
      </div>
    );
  }
  if (!state.data) {
    return <div className="ui-root plan-builder-wait"><Loading label="Loading your plan" className="ds-loading--page" /></div>;
  }
  // A plan with a version is edited; one without is still being built
  // (never a second active plan).
  // The address's question (?step=mission, the header's pill) goes along.
  const mode = state.data.plan && state.data.latestVersion ? 'edit' : 'build';
  if (mode === 'edit' && !editing) return <Navigate to={`/performance-plan/edit${search}`} replace />;
  if (mode === 'build' && editing) return <Navigate to={`/performance-plan/build${search}`} replace />;
  return <PlanTool key={`${userId}-${mode}`} userId={userId} data={state.data} mode={mode} start={mode === 'build' ? state.start : null} />;
}

// `guest`: a guest building their plan through a coach's link (the Friday pack, part 3): the plan only (Mission,
// objectives, Strategies, habits and the first step), no sprint, their own eye on the first screen and the summary.
//   { send(op, planId), recordVersion(plan, v), eye, draftKey, initialStep, onClose(), onFinish({ rows, firstStep }) }
export function PlanTool({ userId, data, mode, guest = null, start = null }) {
  const navigate = useNavigate();
  const location = useLocation();
  const toast = useToast();
  const { mission: fromAccount } = useContext(MissionContext) || {};
  const oldMission = guest ? null : fromAccount;
  const building = mode === 'build';
  const today = localToday();
  const role = exampleRole(data.personSettings?.describes_you);
  const fixedStandard = data.fixedStandard ?? null;
  const coachName = data.coach?.firstName || null;
  const params = new URLSearchParams(location.search);
  const askedStrategy = params.get('strategy');

  // The draft starts from what is saved. A new plan starts with one empty
  // objective, the first sprint as M6 suggests it, and the old mission
  // (the live portal's) to start from, if there was one.
  const [initial] = useState(() => {
    const d = draftFromRows(data, { planId: newId(), sprint: startingSprint(suggestedStart(today)) });
    // From the newest earlier version (follow-up 14, item 4): its Mission, Strategies and their actions as habits.
    if (building && start) {
      if (!d.mission && start.mission) d.mission = start.mission;
      if (!d.strategies.length && start.strategies.length) {
        d.strategies = start.strategies;
        d.habits = start.habits;
        d.habitStrategy = start.strategies[0].id;
      }
    }
    // Objectives and Strategies are list rows (NEXT.md 8 Dec, 00:05): a row exists once it has a name, and a new one
    // starts in the box at the list's foot, so no empty row is made up front (an old draft's unnamed one is dropped).
    d.objectives = d.objectives.filter((o) => (o.name || '').trim());
    d.strategies = d.strategies.filter((s) => (s.name || '').trim());
    if (building && !d.mission && oldMission) d.mission = String(oldMission).slice(0, MISSION_MAX);
    // A guest's plan reopened: its first step comes back from its latest version (src/lib/guest/plan.js).
    if (guest?.firstStep && !d.firstStep) d.firstStep = guest.firstStep;
    if (askedStrategy && d.strategies.some((s) => s.id === askedStrategy)) d.habitStrategy = askedStrategy;
    return d;
  });
  const [draft, setDraft] = useState(initial);
  const [run, setRun] = useState(0); // a new run of the tool after a finish that didn't save
  const set = useCallback((patch) => setDraft((d) => ({ ...d, ...(typeof patch === 'function' ? patch(d) : patch) })), []);

  // Typing is kept on the device and put back after a refresh ("Draft
  // restored"), as long as it is for this same plan.
  const { clear: clearOwnDraft } = useDraft({
    userId: guest ? null : userId,
    name: draftName(mode),
    value: draft,
    ready: true,
    onRestore: (d) => {
      if (!d || !Array.isArray(d.objectives)) return;
      if (data.plan && d.planId !== data.plan.id) return;
      const named = (list) => (Array.isArray(list) ? list.filter((x) => (x.name || '').trim()) : list);
      setDraft({ ...initial, ...d, objectives: named(d.objectives), strategies: named(d.strategies) || initial.strategies });
    },
  });

  // ------------------------------------------------------------ saving
  // One engine for building, editing and changing one part (usePlanSaves).
  const { draftRef, savedRef, planExistsRef, send, sync, keepVersion, shownState } = usePlanSaves({ userId, data, draft, initial, today, guest });

  const forget = () => {
    clearOwnDraft();
    clearDraft(userId, draftName('build'));
    clearDraft(userId, draftName('edit'));
    clearGuideDraft(stepDraftKey('build', userId));
    clearGuideDraft(stepDraftKey('edit', userId));
  };

  const leaving = useRef(false);
  const close = async () => {
    if (leaving.current) return;
    leaving.current = true;
    try {
      if (draftRef.current !== initial) await sync();
      if (guest) {
        leaving.current = false;
        guest.onClose();
        return;
      }
      let message = TOOL_CLOSED;
      if (!building) {
        const v = await keepVersion(false);
        message = v ? `Saved. Your plan is now ${versionLabel(v)}.` : 'Saved';
      }
      navigate('/performance-plan', { replace: true, state: { toast: message } });
    } catch {
      leaving.current = false;
    }
  };

  const finish = async () => {
    if (leaving.current) return;
    leaving.current = true;
    const tryAgain = () => {
      leaving.current = false;
      setRun((n) => n + 1);
    };
    try {
      await sync();
    } catch {
      tryAgain(); // sync has said what happened
      return;
    }
    try {
      if (guest) {
        if (!planExistsRef.current) {
          const op = { kind: 'plan', row: savableRows(draftRef.current, today).plan };
          await send(op);
          savedRef.current = applySave(savedRef.current, op);
          planExistsRef.current = true;
        }
        // The first step rides in the first version's snapshot, so it is kept with the plan (a guest has no to-dos).
        guest.setFirstStep?.((draftRef.current.firstStep || '').trim() || null);
        await keepVersion(true);
        leaving.current = false;
        guest.onFinish({ rows: savableRows(draftRef.current, today), firstStep: (draftRef.current.firstStep || '').trim(), firstStepStrategy: draftRef.current.firstStepStrategy || null });
        return;
      }
      if (building) {
        if (!planExistsRef.current) {
          const op = { kind: 'plan', row: savableRows(draftRef.current, today).plan };
          await send(op);
          savedRef.current = applySave(savedRef.current, op);
          planExistsRef.current = true;
        }
        await keepVersion(true);
        const commit = commitTodo(draftRef.current.firstStep, draftRef.current.firstStepStrategy, savableRows(draftRef.current, today).strategies);
        // The commit answer rides with the first sprint, as a to-do for the day picked (B68: the Backlog with its day when that's before the sprint starts).
        const setup = { ...sprintSetupFrom(draftRef.current.sprint, fixedStandard), firstTodo: commit ? { ...commit, createdOn: today, plannedOn: draftRef.current.firstStepOn || null, plannedTime: draftRef.current.firstStepOn ? draftRef.current.firstStepTime || null : null } : null };
        keepSprintSetup(userId, setup);
        forget();
        navigate('/performance-sprint/start', { replace: true, state: { sprintSetup: setup, toast: 'Saved' } });
        return;
      }
      const v = await keepVersion(false);
      forget();
      navigate('/performance-plan', { replace: true, state: { toast: v ? `Saved. Your plan is now ${versionLabel(v)}.` : 'Saved' } });
    } catch (e) {
      toast.error(guest?.say ? guest.say(e) : friendlyError(e, SAVE_ERROR));
      tryAgain();
    }
  };

  // ------------------------------------------------------------ who sees it
  const [switches, setSwitches] = useState(data.switches || []);
  const who = (part, name) => {
    if (!coachName) return { audience: 'me' };
    const shared = switchIsOn(switches, part);
    return {
      audience: shared ? 'coach' : 'me',
      coachName,
      name,
      onChange: async (next) => {
        await saveSharing(userId, part, next === 'coach');
        setSwitches((list) => [...list.filter((s) => s.part !== part), { part, is_on: next === 'coach' }]);
      },
    };
  };
  const missionWho = who('mission', 'Your Mission');
  const progressWho = who('progress', 'Your Outcome Objective figures and scores');

  // ------------------------------------------------------------ edits
  const changeObjective = (id, patch) => set((d) => ({ objectives: d.objectives.map((o) => (o.id === id ? { ...o, ...patch } : o)) }));
  const changeStrategy = (id, patch) => set((d) => ({ strategies: d.strategies.map((s) => (s.id === id ? { ...s, ...patch } : s)) }));
  const changeHabit = (id, patch) => set((d) => ({
    habits: d.habits.map((h) => (h.id === id ? (patch.measure ? withMeasure({ ...h, ...patch }, patch.measure) : { ...h, ...patch }) : h)),
  }));

  // Deleting happens straight away, with "Deleted" and Undo (writing rule 14). `restore` is the draft to put back, or a
  // function of the draft as it is when Undo is pressed (the list rows: a copy taken before the delete had landed in
  // draftRef doubled the row).
  const removeWithUndo = (next, restore) => {
    setDraft(next);
    toast.saved({ message: 'Deleted', onUndo: () => setDraft(restore) });
  };

  // ------------------------------------------------------------ the list rows (NEXT.md 8 Dec, 00:05)
  // Objectives and Strategies are added as rows: type, Enter, the next row ready. A row's chips open their pickers and
  // its name the whole thing in a side panel, with Delete and Undo.
  const [opened, setOpened] = useState(null); // { kind: 'objective'|'target'|'date'|'strategy', id, objectiveId }
  const closeOpened = () => setOpened(null);
  const openedObjective = opened && opened.kind !== 'strategy' ? draft.objectives.find((o) => o.id === opened.id) || null : null;
  const openedStrategy = opened?.kind === 'strategy' ? draft.strategies.find((x) => x.id === opened.id) || null : null;

  const addObjective = (name) => set((d) => ({
    objectives: [...d.objectives.filter((o) => (o.name || '').trim()), { ...emptyObjective(newId()), name }],
  }));

  const deleteObjective = (o) => {
    const before = draftRef.current;
    const i = before.objectives.findIndex((x) => x.id === o.id);
    setOpened(null);
    // Undo works from the draft as it is then, so nothing typed since is lost and the row comes back in its place.
    removeWithUndo(removeObjective(before, o.id), (cur) => (cur.objectives.some((x) => x.id === o.id) ? cur : {
      ...cur,
      objectives: [...cur.objectives.slice(0, i), before.objectives[i], ...cur.objectives.slice(i)],
      strategies: cur.strategies.map((s) => {
        const had = before.strategies.find((x) => x.id === s.id)?.objectiveIds.includes(o.id);
        return had && !s.objectiveIds.includes(o.id) ? { ...s, objectiveIds: [...s.objectiveIds, o.id] } : s;
      }),
    }));
  };

  const addStrategy = (objectiveId, name, extra = null) => {
    const s = { id: newId(), name, description: null, objectiveIds: objectiveId ? [objectiveId] : [], ...(extra || {}) };
    set((d) => ({ strategies: [...d.strategies, s], habitStrategy: d.habitStrategy || s.id }));
    return s;
  };

  const deleteStrategy = (s, objectiveId) => {
    const before = draftRef.current;
    const next = removeStrategyFrom(before, s.id, objectiveId);
    const gone = !next.strategies.some((x) => x.id === s.id);
    const at = before.strategies.findIndex((x) => x.id === s.id);
    setOpened(null);
    removeWithUndo(next, (cur) => (gone
      ? (cur.strategies.some((x) => x.id === s.id) ? cur : {
        ...cur,
        strategies: [...cur.strategies.slice(0, at), before.strategies[at], ...cur.strategies.slice(at)],
        habits: [...cur.habits, ...before.habits.filter((h) => h.strategyId === s.id && !cur.habits.some((x) => x.id === h.id))],
        habitStrategy: cur.habitStrategy || s.id,
      })
      : { ...cur, strategies: cur.strategies.map((x) => (x.id === s.id ? before.strategies[at] : x)) }));
  };

  const namedStrategies = draft.strategies.filter((s) => (s.name || '').trim());
  const habitStrategyId = namedStrategies.some((s) => s.id === draft.habitStrategy) ? draft.habitStrategy : namedStrategies[0]?.id;

  const addHabit = () => {
    if (!habitStrategyId) return;
    const h = emptyHabit(newId(), habitStrategyId);
    set((d) => ({ habits: [...d.habits, h] }));
    focusSoon(`plan-habit-${h.id}`);
  };

  // ------------------------------------------------------------ steps
  const named = namedObjectives(draft);
  const rows = savableRows(draft, today);

  const missionStep = {
    key: 'mission',
    name: 'Mission',
    question: 'What’s your Mission?',
    example: MISSION_EXAMPLE,
    nextLabel: 'Save my Mission',
    // The saving tip sits on the first screen (C5-1, cycle 6): on the Objectives step it showed over an objective that
    // wasn't saved yet (the table takes one only once it has its figures and date).
    tip: { key: 'performance-plan-saves', text: 'Everything saves as you go.' },
    // A drafted Mission longer than the plan keeps is shown whole, and shortened by the person, never cut (B66).
    check: () => missionTooLong(draft.mission),
    // The eye beside the question (rule 29d, Tim, 5 Nov).
    eye: guest ? guest.eye : <WhoSees {...missionWho} />,
    render: () => (
      <div>
        <TextBox
          ariaLabel="My Mission"
          value={draft.mission}
          maxLength={MISSION_MAX}
          onChange={(mission) => set({ mission })}
          placeholder={PLAN_PLACEHOLDERS.mission}
        />
        {draft.help?.open ? (
          <div className="plan-help-card">
            <TextBox
              label="What do you want to be known for?"
              value={draft.help.known}
              onChange={(known) => set((d) => ({ help: { ...d.help, known } }))}
            />
            <TextBox label="Who do you serve?" value={draft.help.serve} onChange={(serve) => set((d) => ({ help: { ...d.help, serve } }))} />
            <TextBox label="What does great look like in 3 years?" value={draft.help.great} onChange={(great) => set((d) => ({ help: { ...d.help, great } }))} />
            <div className="plan-help-act">
              <Button onClick={() => set((d) => ({ mission: draftMission(d.help) }))}>Draft my Mission</Button>
            </div>
          </div>
        ) : (
          <Button variant="text" className="plan-help-link" onClick={() => set((d) => ({ help: { ...d.help, open: true } }))}>
            Not sure? Answer 3 questions
          </Button>
        )}
      </div>
    ),
  };

  const objectiveChips = (o) => {
    const target = objectiveTargetChip(o);
    const date = objectiveDateChip(o, today);
    const kind = objectiveKindChip(o);
    return (
      <>
        {/* What it tracks, picked in its own sheet (cycle 6, 08:35 answer 4). */}
        <RowChip set label={`${kind}, how ${o.name.trim()} is tracked`} onClick={() => setOpened({ kind: 'kind', id: o.id })}>{kind}</RowChip>
        {o.kind !== 'milestone' && (
          <RowChip set={target.set} label={`${target.words}, ${o.name.trim()}’s target`} onClick={() => setOpened({ kind: 'target', id: o.id })}>{target.words}</RowChip>
        )}
        <RowChip set={date.set} label={`${date.words}, ${o.name.trim()}’s date`} onClick={() => setOpened({ kind: 'date', id: o.id })}>{date.words}</RowChip>
      </>
    );
  };

  const objectivesStep = {
    key: 'objectives',
    name: 'Objectives',
    question: 'What 2 to 4 results would show your Mission is moving?',
    eye: guest ? undefined : <WhoSees {...progressWho} />,
    // An objective named but not finished is never dropped without a word (B102, cycle 5): Next waits and says what's missing.
    check: () => unfinishedObjectivesProblem(draft),
    render: () => (
      <ListRows
        label="Your Outcome Objectives"
        items={named.map((o) => ({ id: o.id, name: o.name.trim() }))}
        itemLabel={(n) => `Outcome Objective ${n}`}
        boxLabel="New Outcome Objective"
        inputId="plan-objective-new"
        placeholder={PLAN_PLACEHOLDERS.objective}
        maxLength={NAME_MAX}
        max={MAX_OBJECTIVES}
        maxLine="2 to 4 works best."
        onAdd={addObjective}
        onOpen={(item) => setOpened({ kind: 'objective', id: item.id })}
        onMove={(from, to) => set((d) => ({ objectives: movedInList(d.objectives.filter((o) => (o.name || '').trim()), from, to) }))}
        chips={(item) => objectiveChips(named.find((o) => o.id === item.id))}
      />
    ),
  };

  // One Strategies screen (cycle 6; NEXT.md 8 Dec 04:25 answer 1): a section for each named Outcome Objective, each its
  // own list rows (Todoist's sections); a row added in a section is filed under that Objective. Which other Objectives
  // a Strategy serves is picked in its sheet. Ideas sit only behind "See an example", one written for each of CEO or
  // executive, Head coach and Leader (23:45; 00:00 item 5); none inline.
  const sections = strategySections(draft);
  // Strategies serving no named Objective yet (a plan started from the last one, or one whose Objective was removed):
  // each section offers them, and one tap files it there (the approved "Also in your plan").
  const unlinked = draft.strategies.filter((x) => (x.name || '').trim() && !named.some((o) => (x.objectiveIds || []).includes(o.id)));
  const fileUnder = (strategyId, objectiveId) => set((d) => ({
    strategies: d.strategies.map((x) => (x.id === strategyId && !x.objectiveIds.includes(objectiveId) ? { ...x, objectiveIds: [...x.objectiveIds, objectiveId] } : x)),
  }));
  const strategiesStep = {
    key: 'strategies',
    name: 'Strategies',
    question: named.length > 1 ? 'How will you achieve each of these?' : 'How will you achieve this?',
    statement: named.length === 1 ? named[0].name.trim() : undefined,
    eye: guest ? undefined : <WhoSees {...progressWho} />,
    example: STRATEGY_EXAMPLES,
    label: 'Strategies',
    info: 'Strategies are medium to long-term approaches to achieving your objectives.',
    render: () => (
      <div className="plan-strategy-sections">
        {(sections.length ? sections : [{ objective: null, strategies: draft.strategies.filter((x) => (x.name || '').trim()) }]).map(({ objective: o, strategies: mine }) => (
          <section key={o?.id || 'all'} className="plan-strategy-section" aria-label={o ? `Strategies for ${o.name.trim()}` : 'Your Strategies'}>
            {o && named.length > 1 && <h3 className="plan-strategy-head">{o.name.trim()}</h3>}
            <ListRows
              label={o ? `Strategies for ${o.name.trim()}` : 'Your Strategies'}
              items={mine.map((x) => ({ id: x.id, name: x.name.trim() }))}
              itemLabel={(n) => `Strategy ${n}`}
              boxLabel={o ? `New Strategy for ${o.name.trim()}` : 'New Strategy'}
              inputId={`plan-strategy-new-${o?.id || 'all'}`}
              placeholder={PLAN_PLACEHOLDERS.strategy}
              maxLength={NAME_MAX}
              addLabel="Add a Strategy"
              // One add per section (C6-10): a section with Strategies shows "Add a Strategy", which opens its box.
              addOpens
              // With more than one section (cycle 8, NEXT.md 8 Dec 14:22 §3, the long Strategies screen), an empty
              // section's box waits behind its "Add a Strategy" too, as Todoist's add task under each section; one
              // section alone keeps its box open, as it is the screen's only question.
              boxWaits={sections.length > 1}
              addName={o && sections.length > 1 ? `Add a Strategy for ${o.name.trim()}` : undefined}
              onAdd={(name) => addStrategy(o?.id || null, name)}
              onOpen={(item) => setOpened({ kind: 'strategy', id: item.id, objectiveId: o?.id || null })}
              onMove={(from, to) => set((d) => ({ strategies: reorderWithin(d.strategies, mine.map((x) => x.id), from, to) }))}
            />
            {o && unlinked.length > 0 && (
              <div className="plan-picks">
                <p className="ds-hint">Also in your plan</p>
                {unlinked.map((x) => <Button key={x.id} className="plan-pick" onClick={() => fileUnder(x.id, o.id)}>{x.name.trim()}</Button>)}
              </div>
            )}
          </section>
        ))}
      </div>
    ),
  };

  const habitsStep = {
    key: 'habits',
    name: 'Habits',
    // Stage D, Draft 11: the Strategy chosen below, quoted back.
    question: habitsQuestion(namedStrategies.find((s) => s.id === habitStrategyId)?.name),
    // The eye beside the question, once (rule 29d), not at the far edge
    // of the drop-down's label row.
    eye: guest ? undefined : <WhoSees audience="me" />,
    render: () => {
      const list = draft.habits.filter((h) => h.strategyId === habitStrategyId);
      return (
        <div>
          <Dropdown
            label="Which Strategy?"
            options={namedStrategies.map((s) => ({ value: s.id, label: s.name.trim() }))}
            value={habitStrategyId}
            onChange={(habitStrategy) => set({ habitStrategy })}
          />
          <CardHead label="Your habits" as="h3" add={<AddLink label="Add a habit" onClick={addHabit} />} />
          <div className="plan-habits">
            {list.map((h) => (
              <HabitEditor
                key={h.id}
                nameId={`plan-habit-${h.id}`}
                habit={h}
                impactAsChip
                onChange={(patch) => changeHabit(h.id, patch)}
                onRemove={() => {
                  const at = draftRef.current.habits.indexOf(h);
                  removeWithUndo(
                    { ...draftRef.current, habits: draftRef.current.habits.filter((x) => x.id !== h.id) },
                    (cur) => (cur.habits.some((x) => x.id === h.id) ? cur : { ...cur, habits: [...cur.habits.slice(0, at), h, ...cur.habits.slice(at)] }),
                  );
                }}
              />
            ))}
          </div>
        </div>
      );
    },
  };

  const sprint = draft.sprint;
  const setSprint = (patch) => set((d) => ({ sprint: { ...d.sprint, ...patch } }));
  // "Your first sprint" (cycle 6; NEXT.md 8 Dec 04:25 answer 1): the four parts already answered (M6's suggestions, or
  // what the person picked), one row each with Edit opening its picker in a sheet (Apple's Settings), where they were
  // four screens of their own before.
  const [sprintPart, setSprintPart] = useState(null);
  const sprintRows = () => {
    const weeks = sprintWeeks(sprint);
    const std = sprintStandard(sprint, fixedStandard);
    return [
      { label: 'Working days', step: 'days', value: workingDaysWords(draft.workingDays) },
      { label: 'Length', step: 'length', value: weeks ? `${weeks} weeks${sprint.tpl ? ', for your first 90 days in a new role' : ''}` : '' },
      { label: 'Starts', editName: 'the start date', step: 'start', value: sprint.start === today ? `Today, ${dayLabel(sprint.start)}` : dayLabel(sprint.start) },
      // An organisation's seat has its standard set (M7): shown, with nothing to edit.
      { label: 'Performance standard', step: fixedStandard != null ? null : 'standard', value: std != null ? `${std}%` : '' },
    ];
  };
  const firstSprintStep = {
    key: 'sprint',
    name: 'Your first sprint',
    question: 'Does your first sprint look right?',
    eye: <WhoSees audience="me" />,
    check: () => (!draft.workingDays.length ? 'Pick at least 1 working day to carry on.' : null),
    render: () => (
      <div className="plan-first-sprint">
        <GuidedSummary rows={sprintRows()} onChange={(part) => setSprintPart(part)} />
      </div>
    ),
  };

  // The commit question before Ready (Stage D, Draft 11), for a new plan
  // with a Strategy to serve: it can't be skipped, and becomes a to-do in
  // the first sprint's week 1. Editing a plan has no commit question.
  const firstStrategy = rows.strategies.some((s) => s.id === draft.firstStepStrategy) ? draft.firstStepStrategy : rows.strategies[0]?.id || null;
  const firstStep = {
    key: 'first',
    name: 'First step',
    question: PLAN_FIRST_QUESTION,
    required: true,
    eye: guest ? undefined : <WhoSees audience="me" />,
    check: () => {
      if (!(draft.firstStep || '').trim()) return COMMIT_NEEDED;
      if (!guest && !draft.firstStepOn) return FIRST_DAY_NEEDED;
      // A to-do serves a Strategy (todos.strategy_id, 028): with none yet, one is added in place for the Objective.
      if (!guest && !rows.strategies.length) return FIRST_STRATEGY_NEEDED;
      return null;
    },
    render: () => (
      <>
      <CommitTodo
        question={PLAN_FIRST_QUESTION}
        text={draft.firstStep || ''}
        onText={(text) => set({ firstStep: text })}
        strategies={rows.strategies}
        strategyId={firstStrategy}
        onStrategy={(id) => set({ firstStepStrategy: id })}
        // The day is picked (B68, cycle 5): the to-do goes where that day is, this week before the sprint starts.
        date={draft.firstStepOn || ''}
        onDate={guest ? undefined : (firstStepOn) => set({ firstStepOn })}
        time={draft.firstStepTime || ''}
        onTime={guest ? undefined : (firstStepTime) => set({ firstStepTime })}
      />
      {/* A plan with no Strategies still gets its first step (04:25 answer 1): "Add a Strategy" in place, filed under
          the first Outcome Objective, never a dead end (B47's pattern), and the step's words and day stay. */}
      {!guest && !rows.strategies.length && (
        <StrategyInPlace
          line={named.length ? `Your first step serves a Strategy for “${named[0].name.trim()}”, and your plan has none yet.` : 'Your first step serves a Strategy, and your plan has none yet.'}
          // Marked, so no habits step appears behind the person while they're on this one (the steps keep their places).
          onAdd={async (name) => { const s = addStrategy(named[0]?.id || null, name, { fromFirstStep: true }); return { value: s.id, label: s.name }; }}
          onAdded={(s) => set({ firstStepStrategy: s.value })}
        />
      )}
      </>
    ),
  };

  const steps = [
    missionStep,
    objectivesStep,
    strategiesStep,
    // No habits step until there's a Strategy to give habits to (NEXT.md 8 Dec 00:00, item 1: a step that only says
    // "Add a Strategy first" was a dead end). It is skipped quietly; Ready's Habits row opens the Strategies then.
    ...(hasHabitStep({ strategies: draft.strategies.filter((x) => !x.fromFirstStep) }) ? [habitsStep] : []),
    // A guest builds the plan only: no working days and no sprint (the Friday pack, part 3).
    ...(building && !guest ? [firstSprintStep] : []),
    // Always asked when building, with or without Strategies (04:25 answer 1): every sprint starts with one thing on its
    // day. A guest's plan asks it once there is a Strategy, as before (a guest has no to-dos).
    ...(building && (!guest || rows.strategies.length) ? [firstStep] : []),
  ];
  const stepAt = (key) => Math.max(0, steps.findIndex((s) => s.key === key));
  const firstStrategyStep = stepAt('strategies');

  // Ready: the plan (and the first sprint) on one page, each with Change.
  const readyRows = () => {
    const complete = draft.objectives.filter(objectiveComplete);
    const unfinished = draft.objectives.filter((o) => !objectiveComplete(o) && ((o.name || '').trim() || o.start || o.target || o.date)).length;
    const missing = draft.objectives.map((o) => ({ id: o.id, line: objectiveMissingLine(o) })).filter((m) => m.line);
    const nameOf = new Map(rows.objectives.map((o) => [o.id, o.name]));
    const habitStrategies = new Set(rows.habits.map((h) => h.strategyId));
    const out = [
      // A guest's summary shows My Mission too, as their end page and PDF do (the UI tester, the Friday pack, part 3).
      ...(guest ? [{ label: 'My Mission', step: stepAt('mission'), value: (draft.mission || '').trim() }] : []),
      {
        label: 'Outcome Objectives',
        step: stepAt('objectives'),
        value: complete.length || unfinished ? (
          <span className="plan-sum-list">
            {complete.map((o) => (
              <span key={o.id} className="plan-sum-item">
                <span>{o.name.trim()}</span>
                <small>{objectiveSummary(o)}</small>
              </span>
            ))}
            {/* Each one named, with what it still needs (B65, cycle 5), so it is never dropped without a word. */}
            {missing.map((m) => <small key={m.id} className="plan-sum-note">{m.line}</small>)}
            {unfinished > missing.length && (
              <small className="plan-sum-note">
                {unfinished - missing.length === 1 ? 'One objective isn’t finished, so it isn’t saved yet.' : `${unfinished - missing.length} objectives aren’t finished, so they aren’t saved yet.`}
              </small>
            )}
          </span>
        ) : '',
      },
      {
        label: 'Strategies',
        step: Math.max(0, firstStrategyStep),
        value: rows.strategies.length ? (
          <span className="plan-sum-list">
            {rows.strategies.map((s) => {
              const names = rows.links.filter((l) => l.strategyId === s.id).map((l) => nameOf.get(l.objectiveId));
              return (
                <span key={s.id} className="plan-sum-item">
                  <span>{s.name}</span>
                  <small>{servesNames(names)}</small>
                </span>
              );
            })}
          </span>
        ) : '',
      },
      { label: 'Habits', step: steps.some((s) => s.key === 'habits') ? stepAt('habits') : Math.max(0, firstStrategyStep), value: habitsWords(rows.habits.length, habitStrategies.size) },
    ];
    if (building && !guest) {
      const weeks = sprintWeeks(sprint);
      const std = sprintStandard(sprint, fixedStandard);
      out.push(
        { label: 'Working days', step: stepAt('sprint'), value: workingDaysWords(draft.workingDays) },
        { label: 'Length', step: stepAt('sprint'), value: weeks ? `${weeks} weeks${sprint.tpl ? ', for your first 90 days in a new role' : ''}` : '' },
        { label: 'Starts', editName: 'the start date', step: stepAt('sprint'), value: sprint.start === today ? `Today, ${dayLabel(sprint.start)}` : dayLabel(sprint.start) },
        { label: 'Performance standard', step: stepAt('sprint'), value: std != null ? `${std}%` : '' },
      );
      out.push({ label: 'First step', editName: 'what you’ll do first', step: stepAt('first'), value: (draft.firstStep || '').trim() ? (
        <span className="plan-sum-list"><span className="plan-sum-item"><span>{draft.firstStep.trim()}</span>{draft.firstStepOn && <small>{dayTimeWords(draft.firstStepOn, draft.firstStepTime || '')}</small>}</span></span>
      ) : '' });
    }
    if (guest && rows.strategies.length) out.push({ label: 'First step', editName: 'what you’ll do first', step: stepAt('first'), value: (draft.firstStep || '').trim() });
    return out;
  };

  const check = alignmentCheck(rows.objectives, rows.strategies, rows.links);
  // C5-1 (cycle 6): "Saved" never shows over an Outcome Objective that isn't saved yet (named, its figures or date
  // still to set); its row's grey chips say what it needs.
  const unsavedObjective = draft.objectives.some((o) => objectiveMissingLine(o));
  steps.push({
    key: 'ready',
    name: 'Ready',
    title: building && !guest ? 'Your plan and first sprint' : 'Your plan',
    nudges: guest ? ['Check it, then finish.'] : building ? ['Check it, then start.', 'You can change anything later.'] : ['Check it, then save.', 'You can change anything later.'],
    eye: guest ? guest.eye : <WhoSees audience="me" />,
    // Start (or Save) waits while an objective is unfinished, so one skipped past is never lost at the end (B102).
    check: () => unfinishedObjectivesProblem(draft),
    render: (tool) => (
      <div>
        {building && !guest && <SprintDial length={sprintWeeks(sprint) ?? 12} />}
        <GuidedSummary rows={readyRows()} onChange={tool.go} />
        {(rows.objectives.length > 0 || rows.strategies.length > 0) && (
          <AlignmentCheck lines={alignmentLines(check)} className="plan-ready-align" />
        )}
      </div>
    ),
  });

  // "Edit this Strategy" opens that Strategy's own step; the header's pill
  // with no mission opens the mission step (?step=mission).
  const [initialStep] = useState(() => {
    if (params.get('step') === 'mission') return 'mission';
    if (!askedStrategy) return undefined;
    const s = initial.strategies.find((x) => x.id === askedStrategy);
    const objectiveId = s?.objectiveIds.find((id) => initial.objectives.some((o) => o.id === id && (o.name || '').trim()));
    return objectiveId ? 'strategies' : s ? 'habits' : undefined;
  });

  return (
    <div className="ui-root plan-builder-wait">
      <GuidedTool
        key={run}
        name={building ? 'Build your plan' : 'Edit my plan'}
        steps={steps}
        progress="percent"
        skipLabel="Skip"
        finishLabel={guest ? 'Finish my plan' : building ? 'Start my first sprint' : 'Save my plan'}
        saveState={unsavedObjective && shownState === 'saved' ? null : shownState}
        role={role}
        draftKey={guest ? guest.draftKey : stepDraftKey(mode, userId)}
        initialStep={run === 0 ? (guest ? guest.initialStep : initialStep) : undefined}
        onClose={close}
        onFinish={finish}
      />
      {/* What a list row's chips and name open (PlanListParts.jsx). */}
      <ObjectiveTargetSheet
        objective={opened?.kind === 'target' ? openedObjective : null}
        open={opened?.kind === 'target' && Boolean(openedObjective)}
        startLabel={openedObjective?.saved && !building ? 'Where did you start?' : 'Where are you now?'}
        onClose={closeOpened}
        onChange={(patch) => changeObjective(opened.id, patch)}
      />
      <ObjectiveKindSheet
        objective={opened?.kind === 'kind' ? openedObjective : null}
        open={opened?.kind === 'kind' && Boolean(openedObjective)}
        onClose={closeOpened}
        onChange={(patch) => changeObjective(opened.id, patch)}
      />
      <FirstSprintSheet
        part={sprintPart}
        open={Boolean(sprintPart)}
        onClose={() => setSprintPart(null)}
        workingDays={draft.workingDays}
        onWorkingDays={(workingDays) => set({ workingDays })}
        sprint={sprint}
        onSprint={setSprint}
        fixedStandard={fixedStandard}
      />
      <ObjectiveDateSheet
        objective={opened?.kind === 'date' ? openedObjective : null}
        open={opened?.kind === 'date' && Boolean(openedObjective)}
        onClose={closeOpened}
        onChange={(patch) => changeObjective(opened.id, patch)}
      />
      <ObjectiveSheet
        objective={opened?.kind === 'objective' ? openedObjective : null}
        open={opened?.kind === 'objective' && Boolean(openedObjective)}
        startLabel={openedObjective?.saved && !building ? 'Where did you start?' : 'Where are you now?'}
        onClose={closeOpened}
        onChange={(patch) => changeObjective(opened.id, patch)}
        onDelete={() => deleteObjective(openedObjective)}
      />
      <StrategySheet
        strategy={opened?.kind === 'strategy' ? openedStrategy : null}
        open={opened?.kind === 'strategy' && Boolean(openedStrategy)}
        servesOthers={Boolean(opened?.objectiveId && openedStrategy && openedStrategy.objectiveIds.some((id) => id !== opened.objectiveId))}
        objectives={named}
        onClose={closeOpened}
        onChange={(patch) => changeStrategy(opened.id, patch)}
        onDelete={() => deleteStrategy(openedStrategy, opened.objectiveId)}
      />
    </div>
  );
}

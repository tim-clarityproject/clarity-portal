import { useEffect, useMemo, useRef, useState } from 'react';
import {
  GuidedSummary,
  GuidedTool,
  MultiChoice,
  NextStepRow,
  NextSteps,
  RowList,
  TextBox,
  Timer,
  ToolTodoPanel,
  GuestEye,
  WhoSees,
  useCoach,
  useToast,
  useToolTodo,
} from '../../components/design';
import CommitDay from '../toolFocus/CommitDay';
import { clockText } from '../../components/design/clockTimes';
import { TODO_WHERE } from '../../lib/performance/sprintPage';
import { newId } from '../../lib/syncQueue';
import { commitStrategyOf } from '../../lib/draft6Tools/commitTodo';
import {
  GOAL_EXAMPLE,
  GOAL_MAX,
  NOUN,
  PLACEHOLDER,
  ROW_MAX,
  STAGE,
  STEP_KEYS,
  TODO_SOURCE,
  TOOL_NAME,
  WHEN_LABELS,
  WHERE,
  optionChoices,
  optionWords,
  placeKey,
  pickedOptions,
  question,
  removeOption,
  requiredMessage,
  setAct,
  summaryRows,
  togglePick,
  whereLine,
} from '../../lib/getUnstuck/model';
import '../toolFocus/draft6.css';
import './getUnstuck.css';

// Get unstuck (mock-up M9, version 12; read in full with its notes): one
// guided tool, one question per screen, in the calm stepped frame. The
// same screens for someone signed in and for a guest (a coach's link):
// the page around it owns the plan and saves it; this owns the screens.
//
//   plan, onPlan(fn)   the plan (src/lib/getUnstuck/model.js) and its setter
//                      (onPlan(fn, { quiet: true }) for a change the page makes itself)
//   guest              no sprint lines, no add panel, "start soon"
//   name               the person's first name, for "Here’s your plan, Sam."
//   coachName          a guest's coach's first name (from the link)
//   onShare(shared)    saves who can see it (signed in, with a coach; a guest, always)
//   sourceId           the saved item's id, for the to-dos made from it
//   onTodoGone(id)     a to-do replaced by an edit: the page deletes it
//   pdf                “Download my PDF”, the quiet link at Your plan's bottom bar (signed in)
//   onEdited           “Save my edit” went back to Your plan: the page saves
//                      the plan as it stands and says so (“Saved”)
//   actions            “Delete”, for a plan opened from My plans: under Your plan,
//                      and under the first question while it is still a draft
//                      (`actionsFirst`), which opens there
//   draftKey, initialStep, onClose, onFinish   as GuidedTool's
//
// The eye shows on the first step and on Your plan only (Tim, 13 Nov,
// 09:32), never on every step.

// A step's `after` (the page's "Delete", for a saved plan) sits under its answers.
const withAfter = (steps) => steps.map((s) => (s.after ? { ...s, render: (tool) => <>{s.render(tool)}{s.after}</> } : s));

const cap = (word) => `${word.charAt(0).toUpperCase()}${word.slice(1)}`;

export default function GetUnstuckTool({
  plan,
  onPlan,
  guest = false,
  name = '',
  coachName,
  onShare,
  sourceId = null,
  onTodoGone,
  pdf = null,
  draftKey,
  initialStep,
  onClose,
  onFinish,
  onEdited,
  actions = null,
  actionsFirst = false,
}) {
  const coach = useCoach();
  const toast = useToast();
  const [adding, setAdding] = useState(null); // the next step whose add panel is open
  const linkRefs = useRef({});
  // The next steps as they were when an option was taken out, for its Undo.
  const actsBefore = useRef(null);
  // To-dos made while the tool has been open: the sprint's rows may not
  // have caught up with them yet, so their place isn't second-guessed.
  const madeHere = useRef(new Set());
  const todoIds = useMemo(() => (guest ? [] : (plan.acts || []).map((a) => a.todoId).filter(Boolean)), [guest, plan.acts]);
  // A next step's to-do follows its words until it is ticked, and goes when
  // its option is un-chosen, with "Deleted" and Undo (Phase 8a follow-up, step 4).
  const todo = useToolTodo();
  const following = useRef({});
  const followWords = (act, text) => {
    if (guest || !act.todoId) return;
    clearTimeout(following.current[act.id]);
    following.current[act.id] = setTimeout(() => todo.follow(act.todoId, text), 800);
  };
  useEffect(() => () => Object.values(following.current).forEach(clearTimeout), []);
  // Where each next step's to-do is now (the sprint page's own answer): a
  // step never goes on saying "It’s in this week’s sprint." once its to-do
  // has been deleted, moved to the Backlog or a later week, or left behind
  // in an earlier week. One that has gone is forgotten, so "Add to this
  // week" makes a new one and never touches the old.
  const onPlaces = (places) => onPlan((p) => {
    let changed = false;
    const acts = (p.acts || []).map((a) => {
      const place = a.todoId && !madeHere.current.has(a.todoId) ? places[a.todoId] : null;
      if (!place) return a;
      const where = place === WHERE.week || place === WHERE.backlog ? place : null;
      const todoId = place === 'gone' ? null : a.todoId;
      if (where === a.where && todoId === a.todoId) return a;
      changed = true;
      // A to-do that has gone is forgotten with the day it was put on, so the next Next makes a new one (B234).
      return { ...a, where, todoId, ...(todoId ? {} : { placed: null }) };
    });
    return changed ? { ...p, acts } : p;
  }, { quiet: true });

  // What and when (B234, cycle 25; NEXT.md 9 Dec 09:22): Next on "What will you do?" puts each next step's to-do on its
  // picked day (and time), as every tool's commit does (useCommitTodo): made once, kept by its id, moved when the day
  // or time changes, its words following the box. A step with no Strategy to file under lands on its day all the
  // same (useToolTodo's `own`). A guest's day and time stay in their plan and summary.
  const placing = useRef(false);
  const planRef = useRef(plan);
  planRef.current = plan;
  const placeSteps = async () => {
    // With no Strategy yet (no plan), a step still lands on its day, as a step of the person's own day (`own`).
    if (guest || placing.current || !todo.ready) return;
    placing.current = true;
    try {
      let made = 0;
      let intoWeek = 0;
      for (const a of planRef.current.acts || []) {
        const words = String(a.text || '').trim();
        const key = placeKey(a);
        if (!words || !key || a.placed === key) continue;
        if (a.todoId) {
          todo.setWhen(a.todoId, { on: a.on, time: a.time || null });
          const week = a.where === WHERE.day ? null : todo.moveFor(a.todoId, a.on);
          const where = a.where === WHERE.day ? WHERE.day : week == null ? WHERE.backlog : WHERE.week;
          onPlan((p) => setAct(p, a.id, { placed: key, where }));
          continue;
        }
        // B272 everywhere (cycle 28): never the first Strategy picked for them. Their own pick, or the one Strategy when
        // there is only one; with several and none picked, the step lands on its day as a step of their own day, and
        // its line's link opens the panel where they choose a Strategy (commitStrategyOf, the commits' one rule).
        const strategyId = commitStrategyOf(a.strategyId, todo.strategies, true);
        const id = newId();
        madeHere.current.add(id);
        // Kept before it is sent, so a quick Finish carries its id.
        onPlan((p) => setAct(p, a.id, { todoId: id, placed: key, strategyId }));
        const res = await todo.add({ id, text: words, strategyId, where: TODO_WHERE.week, when: a.on, time: a.time || null, source: TODO_SOURCE, sourceId, quiet: true, own: !strategyId });
        if (!res) { onPlan((p) => setAct(p, a.id, { todoId: null, placed: null })); continue; }
        made += 1;
        if (res.where === WHERE.week && !res.later) intoWeek += 1;
        onPlan((p) => setAct(p, a.id, { where: res.where === 'day' ? WHERE.day : res.where === WHERE.week ? WHERE.week : WHERE.backlog }));
      }
      // One line for them all, as the other tools' commits say it ("Added to this week").
      if (made) toast.show(made === intoWeek ? 'Added to this week' : 'Added to your to-dos');
    } finally {
      placing.current = false;
    }
  };

  // A guest chooses Only you or You and the coach (Tim, 14 Nov, 09:52).
  const eye = guest ? (
    <GuestEye coachName={coachName} shared={plan.shared !== false} onShare={onShare} />
  ) : coach && onShare ? (
    <WhoSees plain audience={plan.shared ? 'coach' : 'me'} onChange={(audience) => onShare(audience === 'coach')} />
  ) : (
    <WhoSees audience="me" />
  );

  const rowsStep = (key) => ({
    key,
    name: STAGE[key],
    label: STAGE[key],
    question: question(key, plan),
    render: () => (
      <>
        {key === 'opts' && <Timer className="gu-timer" />}
        <RowList
          rows={plan[key]}
          max={Infinity}
          maxLength={ROW_MAX}
          removeAlways
          undo
          itemLabel={(n) => `${cap(NOUN[key])} ${n}`}
          addLabel={`Add another ${NOUN[key]}`}
          placeholder={PLACEHOLDER[key]}
          onChange={(rows, change) => onPlan((p) => {
            if (key !== 'opts') return { ...p, [key]: rows };
            if (change?.removed != null) {
              actsBefore.current = p.acts;
              return { ...removeOption(p, change.removed), opts: rows };
            }
            if (change?.restored != null && actsBefore.current) {
              const acts = actsBefore.current;
              actsBefore.current = null;
              return { ...p, opts: rows, acts };
            }
            return { ...p, opts: rows };
          })}
        />
      </>
    ),
  });

  const choices = useMemo(() => optionChoices(plan), [plan]);
  const addingAct = adding ? plan.acts.find((a) => a.id === adding) : null;

  const steps = [
    {
      key: 'goal',
      name: STAGE.goal,
      label: STAGE.goal,
      question: question('goal', plan),
      example: GOAL_EXAMPLE,
      required: true,
      check: () => requiredMessage('goal', plan),
      eye,
      render: () => (
        <TextBox
          ariaLabel={question('goal', plan)}
          className="gu-goal"
          maxLength={GOAL_MAX}
          placeholder={PLACEHOLDER.goal}
          value={plan.goal}
          onChange={(goal) => onPlan((p) => ({ ...p, goal }))}
        />
      ),
      after: actionsFirst ? actions : null,
    },
    rowsStep('opps'),
    rowsStep('cons'),
    rowsStep('opts'),
    {
      key: 'will',
      name: STAGE.will,
      label: STAGE.will,
      question: question('will', plan),
      required: true,
      check: () => requiredMessage('will', plan),
      render: () => (
        choices.length ? (
          <MultiChoice
            ariaLabel={question('will', plan)}
            options={choices}
            values={pickedOptions(plan)}
            onChange={(values) => {
              const had = pickedOptions(plan);
              const before = plan.acts;
              // An option un-chosen takes its next step away, and that step's to-do with it.
              const gone = before.filter((a) => Number.isInteger(a.option) && had.includes(a.option) && !values.includes(a.option) && a.todoId);
              onPlan((p) => {
                const was = pickedOptions(p);
                const changed = [...values.filter((v) => !was.includes(v)), ...was.filter((v) => !values.includes(v))];
                return changed.reduce((q, option) => togglePick(q, option, newId), p);
              });
              if (!guest) {
                gone.forEach((a) => todo.remove(a.todoId, {
                  // Undo puts the next step back where it was, with its to-do.
                  onUndo: () => onPlan((p) => {
                    if (p.acts.some((x) => x.id === a.id)) return p;
                    const acts = p.acts.filter((x) => x.option !== a.option);
                    acts.splice(Math.min(before.indexOf(a), acts.length), 0, a);
                    return { ...p, acts };
                  }),
                }));
              }
            }}
          />
        ) : (
          <div className="gu-lines">
            <p>You haven’t typed any options yet.</p>
            <p>Go back to add at least one.</p>
          </div>
        )
      ),
    },
    {
      key: 'steps',
      name: STAGE.steps,
      label: STAGE.steps,
      question: question('steps', plan),
      // The commit question (Stage D, Draft 11): it can't be skipped.
      required: true,
      check: () => requiredMessage('steps', plan),
      onNext: () => { placeSteps(); },
      render: () => (
        <NextSteps>
          {plan.acts.map((a, j) => {
            const w = guest ? null : whereLine(a, j + 1, { clock: clockText });
            return (
              <NextStepRow
                key={a.id}
                label={`Next step ${j + 1}`}
                maxLength={ROW_MAX}
                value={a.text}
                onChange={(text) => { onPlan((p) => setAct(p, a.id, { text })); followWords(a, text); }}
                from={optionWords(plan, a)}
                fromId={`gu-from-${a.id}`}
                line={w?.line}
                good={w?.good}
                link={w?.link}
                linkLabel={w?.linkLabel}
                linkRef={(el) => { linkRefs.current[a.id] = el; }}
                onLink={() => setAdding(a.id)}
              >
                {/* The one commit-day control (cycle 29, C28-COMMIT-DAY): Today, Tomorrow, Next Monday, Another day, then Time. */}
                <div className="d6-when-row gu-when">
                  <CommitDay label={WHEN_LABELS.day} date={a.on || ''} onDate={(on) => onPlan((p) => setAct(p, a.id, { on }))} time={a.time || ''} onTime={(time) => onPlan((p) => setAct(p, a.id, { time }))} timeLabel={WHEN_LABELS.time} />
                </div>
              </NextStepRow>
            );
          })}
        </NextSteps>
      ),
    },
    {
      key: 'sum',
      name: 'Your plan',
      question: question('sum', plan, { name, guest }),
      // A plan with no goal is never finished (the place kept on the device
      // can say "Your plan" for a plan with nothing in it).
      check: () => requiredMessage('goal', plan),
      eye,
      // "Download my PDF" is the quiet link at the bottom bar's left, as on the two Visual tools (M10).
      footAside: pdf || undefined,
      render: (tool) => (
        <GuidedSummary
          stacked
          rows={summaryRows(plan, { guest, clock: clockText }).map((r) => ({ ...r, step: STEP_KEYS.indexOf(r.step) }))}
          onChange={tool.go}
        />
      ),
      after: actions,
    },
  ];

  return (
    <>
      <GuidedTool
        calm
        name={TOOL_NAME}
        steps={withAfter(steps)}
        progress="percent"
        finishLabel="Finish my plan"
        draftKey={draftKey}
        initialStep={initialStep}
        onClose={onClose}
        onFinish={onFinish}
        onEdited={onEdited || (() => toast.show('Saved'))}
      />
      {!guest && (
        <ToolTodoPanel
          open={Boolean(addingAct)}
          onClose={() => setAdding(null)}
          startText={addingAct?.text || ''}
          startStrategyId={addingAct?.strategyId || null}
          startWhere={addingAct?.where || undefined}
          source={TODO_SOURCE}
          sourceId={sourceId}
          item={addingAct?.id || null}
          todoIds={todoIds}
          onPlaces={onPlaces}
          onDone={({ where, id, text, strategyId }) => {
            const act = addingAct;
            if (!act) return;
            if (id) madeHere.current.add(id);
            // An edit puts a new to-do in the old one's place.
            if (act.todoId && act.todoId !== id) onTodoGone?.(act.todoId);
            onPlan((p) => setAct(p, act.id, {
              text: text || act.text,
              where,
              todoId: where === WHERE.none ? null : id,
              strategyId: strategyId || act.strategyId || null,
            }));
          }}
          onUndone={({ id }) => onPlan((p) => ({
            ...p,
            acts: p.acts.map((a) => (a.todoId === id ? { ...a, where: null, todoId: null } : a)),
          }))}
        />
      )}
    </>
  );
}

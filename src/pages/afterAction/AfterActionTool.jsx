import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  Dropdown, ExplainInfo, GuidedSummary, GuidedTool, InlineChoice, TextBox, ToolTodoPanel, WhoSees, useCoach, useToast,
} from '../../components/design';
import { useStartChat } from '../../components/coach/startChat';
import { BoxAndWhen } from '../toolFocus/Draft6Parts';
import { dayKeyWords, todayIn } from '../../lib/time/index.js';
import {
  LINE_EXPLAIN, LINE_HELP_KEY, LINE_OPTIONS, OWN, NAME_MAX, QUESTIONS, SCORE_OPTIONS, TEXT_MAX, TODO_SOURCE, TOOL_NAME, WHERE,
  commitMissing, higherQuestion, lowerQuestion, placeOf, reviewRows, subjectValue, talkLine, todoLine, todoText,
} from '../../lib/afterAction/model';
import './afterAction.css';

// The After-action review (the Friday pack, part 5; Draft 6, word for word) on the focus-mode GuidedTool, as Prepare
// for a difficult conversation's screens are: what you're looking back on (a drop-down of your peak moments and plans
// from the last 30 days, or a box), the classic three questions, the scaling (out of 10 in answer boxes, then "Why not a
// 6?" and "What would have made it an 8?" from their own number), the line (the five positions, one tap), what you'll
// keep doing, and what you'll change and when (the commit, which can't be skipped), then the summary.
//
//   review, onReview(fn)    the answers (src/lib/afterAction/model.js)
//   choices                 the drop-down's choices (lookBackChoices)
//   sourceId                the saved review's id, for its to-do
//   onTodoGone(id)          the old to-do, once a new place replaces it or Don't add it takes it away
//   onPressurePlan()        "Make a pressure plan for next time": saves the review and opens the Pressure plan
//   draftKey, initialStep, onClose, onFinish, onEdited, actions   as GuidedTool's
export default function AfterActionTool({
  review, onReview, choices = [], sourceId = null, onTodoGone, onPressurePlan,
  draftKey, initialStep, onClose, onFinish, onEdited, actions = null,
}) {
  const toast = useToast();
  const coach = useCoach();
  const startChat = useStartChat();
  const [adding, setAdding] = useState(false);
  const today = todayIn();
  const dayWords = (d) => dayKeyWords(d, { year: true, today });
  const set = (patch) => onReview((r) => ({ ...r, ...patch }));
  // Nobody else reads an After-action review: it has always been the person's own (journal_entries).
  const eye = <WhoSees audience="me" />;
  // Each screen's steady place and its share of the line, whether or not the two follow-ups are asked.
  const where = (key) => {
    const place = placeOf(key);
    return { place, percent: Math.round(((place.n - 1) / (place.of - 1)) * 100) };
  };

  const box = (key, question) => ({
    key,
    name: TOOL_NAME,
    question,
    ...where(key),
    render: () => (
      <TextBox id={`aar-${key}`} lines="many" focusMode ariaLabel={question} maxLength={TEXT_MAX} value={review[key]} onChange={(v) => set({ [key]: v })} />
    ),
  });

  // A follow-up that isn't asked (no number yet, or none lower than 1 or higher than 10): reached by Next from the one
  // before it, it moves straight on to where `to` says.
  const passOver = (key, to) => ({
    key,
    name: TOOL_NAME,
    question: QUESTIONS.score,
    ...where(key),
    render: (tool) => <PassOver tool={tool} to={to} />,
  });

  // The drop-down keeps the saved choice even once it's older than the 30 days it offers.
  const chosen = subjectValue(review.subject);
  const listed = chosen && chosen !== OWN && !choices.some((c) => c.value === chosen)
    ? [{ value: chosen, label: review.subject.on ? `${review.subject.name}, ${dayWords(review.subject.on)}` : review.subject.name, kind: review.subject.kind, ref: review.subject.ref, on: review.subject.on, name: review.subject.name }, ...choices]
    : choices;
  const options = listed.length ? [...listed.map((c) => ({ value: c.value, label: c.label })), { value: OWN, label: 'Something else' }] : [];
  const pick = (value) => {
    if (value === OWN) {
      set({ subject: { kind: OWN, ref: '', on: '', name: review.subject.kind === OWN ? review.subject.name : '' } });
      return;
    }
    const c = listed.find((x) => x.value === value);
    if (c) set({ subject: { kind: c.kind, ref: c.ref, on: c.on || '', name: c.name } });
  };
  const typing = !options.length || chosen === OWN;

  const lower = lowerQuestion(review.score);
  const higher = higherQuestion(review.score);
  // The latest answers, for where Next and Back go: a one-tap score moves on after the answer is kept, so it reads them
  // here rather than from the screen it was chosen on.
  const latest = useRef(review);
  useLayoutEffect(() => { latest.current = review; });
  const asks = () => ({ lower: Boolean(lowerQuestion(latest.current.score)), higher: Boolean(higherQuestion(latest.current.score)) });
  const placed = todoLine(review);

  const steps = [
    {
      key: 'subject',
      name: TOOL_NAME,
      question: QUESTIONS.subject,
      ...where('subject'),
      eye,
      render: () => (
        <div className="aar-subject">
          {options.length > 0 && (
            <Dropdown label="From your peak moments and plans" options={options} value={chosen || null} onChange={pick} placeholder="Choose one" />
          )}
          {typing && (
            <TextBox
              id="aar-subject"
              lines="one"
              label={options.length ? 'What was it?' : undefined}
              ariaLabel={QUESTIONS.subject}
              maxLength={NAME_MAX}
              value={review.subject.kind === OWN ? review.subject.name : ''}
              onChange={(name) => set({ subject: { kind: OWN, ref: '', on: '', name } })}
            />
          )}
        </div>
      ),
    },
    box('meant', QUESTIONS.meant),
    box('happened', QUESTIONS.happened),
    box('difference', QUESTIONS.difference),
    {
      key: 'score',
      name: TOOL_NAME,
      question: QUESTIONS.score,
      ...where('score'),
      oneTap: true,
      onward: () => (asks().lower ? 'lower' : asks().higher ? 'higher' : 'line'),
      render: (tool) => (
        <div className="day-narrow">
          {/* A new number clears the two follow-ups, which were about the old one (the functionality tester). */}
          <InlineChoice ariaLabel={QUESTIONS.score} form="boxes" options={SCORE_OPTIONS} value={review.score} onChange={(score) => onReview((r) => (r.score === score ? r : { ...r, score, lower: '', higher: '' }))} onChoose={() => tool.next()} />
        </div>
      ),
    },
    // "Why not a 6?" and "What would have made it an 8?": asked from their own number, so passed over until there is
    // one (and none lower than 1 or higher than 10). Both screens are always in the list, so every screen keeps its place
    // (a step kept on the device, an edit from the summary); Next and Back pass over one that isn't asked.
    lower ? box('lower', lower) : passOver('lower', () => (asks().higher ? 'higher' : 'line')),
    { ...(higher ? box('higher', higher) : passOver('higher', () => 'line')), back: () => (asks().lower ? 'lower' : 'score') },
    {
      key: 'line',
      back: () => (asks().higher ? 'higher' : asks().lower ? 'lower' : 'score'),
      name: TOOL_NAME,
      question: QUESTIONS.line,
      ...where('line'),
      oneTap: true,
      // The ⓘ explains a term, so it sits at the end of the question, named for what it explains (the UI tester).
      eye: <ExplainInfo explain={LINE_EXPLAIN} helpKey={LINE_HELP_KEY} label={LINE_EXPLAIN.title} className="ds-guide-i ds-guide-i--end" />,
      render: (tool) => (
        <InlineChoice ariaLabel={QUESTIONS.line} options={LINE_OPTIONS.map(({ value, label }) => ({ value, label }))} value={review.line || null} onChange={(line) => set({ line })} onChoose={() => tool.next()} />
      ),
    },
    box('keep', QUESTIONS.keep),
    {
      key: 'change',
      name: TOOL_NAME,
      question: QUESTIONS.change,
      ...where('change'),
      // The commit question can't be skipped (question rule 34).
      required: true,
      check: () => commitMissing(review),
      render: () => (
        <BoxAndWhen
          question={QUESTIONS.change}
          text={review.change}
          onText={(change) => set({ change: change.slice(0, TEXT_MAX) })}
          date={review.changeOn}
          onDate={(changeOn) => set({ changeOn })}
          dayLabel="By when?"
        />
      ),
    },
  ];
  const talk = startChat ? talkLine(coach?.firstName) : null;
  const at = (key) => steps.findIndex((s) => s.key === key);
  steps.push({
    key: 'sum',
    name: 'Your review',
    question: QUESTIONS.sum,
    ...where('sum'),
    check: () => commitMissing(review),
    eye,
    render: (tool) => (
      <div>
        <GuidedSummary
          stacked
          rows={reviewRows(review, { dayWords }).map((r) => ({ ...r, step: at(r.step) })).filter((r) => r.step >= 0)}
          onChange={tool.go}
        />
        {/* Draft 6's two offers for the change: on the summary, so the commit's mistake line sits straight under its
            box and day (the UI tester). */}
        <div className="aar-offers">
          {placed && <p className="aar-todo-line">{placed}</p>}
          <button type="button" className="ds-more ds-more--bare aar-link" onClick={() => setAdding(true)}>
            {review.todo ? 'Edit where it goes' : 'Add to this week'}
          </button>
          {onPressurePlan && (
            <button type="button" className="ds-more ds-more--bare aar-link" onClick={onPressurePlan}>Make a pressure plan for next time</button>
          )}
        </div>
        {talk && (
          <p className="aar-talk"><button type="button" className="ds-more ds-more--bare aar-link" onClick={startChat}>{talk}</button></p>
        )}
        {/* Delete, for a review opened from My reviews (GuidedTool draws no step's `after`: the functionality tester). */}
        {actions}
      </div>
    ),
  });

  return (
    <>
      <GuidedTool
        calm
        name={TOOL_NAME}
        steps={steps}
        progress="percent"
        finishLabel="Save my review"
        draftKey={draftKey}
        initialStep={initialStep}
        onClose={onClose}
        onFinish={onFinish}
        onEdited={onEdited || (() => toast.show('Saved'))}
      />
      <ToolTodoPanel
        open={adding}
        onClose={() => setAdding(false)}
        startText={todoText(review, dayWords)}
        startWhere={review.todo?.where || undefined}
        source={TODO_SOURCE}
        sourceId={sourceId}
        item={review.todo?.id || null}
        when={review.changeOn || null}
        onDone={({ where, id, week, later }) => {
          // A new place makes a new to-do: the old one goes, so there is only ever one.
          const old = review.todo?.id || null;
          if (old && old !== id) onTodoGone?.(old);
          onReview((r) => ({ ...r, todo: where === WHERE.none || !id ? null : { id, where, ...(later ? { week, later } : {}) } }));
        }}
        onUndone={() => onReview((r) => ({ ...r, todo: null }))}
      />
    </>
  );
}

// Moves the tool on from a screen that isn't asked, once it's drawn.
// It waits a moment first: on opening, the device's draft (with the score) is put back just after the first draw, and
// the follow-up it was left on then draws as itself and this goes (the break-it tester: a reload on "Why not a 5?"
// skipped to the line).
const PASS_OVER_WAIT_MS = 400;
function PassOver({ tool, to }) {
  useEffect(() => {
    const timer = setTimeout(() => {
      const at = tool.steps.findIndex((s) => s.key === to());
      if (at >= 0 && at !== tool.index) tool.go(at);
    }, PASS_OVER_WAIT_MS);
    return () => clearTimeout(timer);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return null;
}

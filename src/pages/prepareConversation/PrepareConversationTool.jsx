import { useState } from 'react';
import {
  GuestEye, GuidedSummary, GuidedTool, TextBox, ToolTodoPanel, WhoSees, useCoach, useToast,
} from '../../components/design';
import { useStartChat } from '../../components/coach/startChat';
import { BoxAndWhen, PairRows } from '../toolFocus/Draft6Parts';
import { dayKeyWords, todayIn } from '../../lib/time/index.js';
import {
  PAIRS_MAX, QUESTIONS, STEP_KEYS, TEXT_MAX, TODO_SOURCE, TOOL_NAME, WHERE,
  commitMissing, howDue, prepRows, talkLine, todoLine, todoText,
} from '../../lib/prepareConversation/model';
import './prepareConversation.css';

// Prepare for a difficult conversation (the Friday pack, part 4; Draft 6, word for word): the same screens signed in
// and for a guest, on the focus-mode GuidedTool as Get unstuck's are. Eleven questions, then the summary with the PDF.
// Signed in, the summary also offers "Want to talk this through with Maya?" (question rule 36) and puts the
// conversation into the week as a to-do (rule 31: This week, Backlog or Don't add it); once the day has passed it asks
// "How did it go?" (Home offers it from the next day).
//
//   plan, onPlan(fn)        the answers (src/lib/prepareConversation/model.js)
//   guest, coachName        a guest through a coach's link: their eye, no to-do, no chat
//   guestAfter              for a guest, under the summary: the coach's Reply by email and booking page (C7-T11)
//   onShare(shared)         who sees it (a guest's eye; signed in with a coach, WhoSees)
//   sourceId                the saved item's id, for its to-do
//   onTodoGone(id)          the old to-do, once a new place replaces it or Don't add it takes it away (as Get unstuck's)
//   pdf                     "Download my PDF" at the summary's foot
//   draftKey, initialStep, onClose, onFinish, onEdited, actions   as GuidedTool's
export default function PrepareConversationTool({
  plan, onPlan, guest = false, coachName = '', onShare, sourceId = null, pdf = null, onTodoGone, guestAfter = null,
  draftKey, initialStep, onClose, onFinish, onEdited, actions = null,
}) {
  const toast = useToast();
  const coach = useCoach();
  const startChat = useStartChat();
  const [adding, setAdding] = useState(false);
  const today = todayIn();
  const dayWords = (d) => dayKeyWords(d, { year: true, today });
  const set = (patch) => onPlan((p) => ({ ...p, ...patch }));

  const eye = guest ? (
    <GuestEye coachName={coachName} shared={plan.shared !== false} onShare={onShare} />
  ) : coach && onShare ? (
    <WhoSees plain audience={plan.shared !== false ? 'coach' : 'me'} onChange={(audience) => onShare(audience === 'coach')} />
  ) : (
    <WhoSees audience="me" />
  );

  const box = (key) => ({
    key,
    name: TOOL_NAME,
    question: QUESTIONS[key],
    ...(key === 'success' ? { eye } : {}),
    render: () => (
      <TextBox id={`pc-${key}`} lines="many" focusMode ariaLabel={QUESTIONS[key]} maxLength={TEXT_MAX} value={plan[key]} onChange={(v) => set({ [key]: v })} />
    ),
  });

  const steps = [
    box('success'), box('mine'), box('theirs'), box('agree'), box('before'),
    {
      key: 'pushback',
      name: TOOL_NAME,
      question: QUESTIONS.pushback,
      // The shared pairs (Draft 6's parts): side by side on a laptop, the × at the row's right.
      render: () => (
        <PairRows
          rows={plan.pushback}
          onRows={(rows) => onPlan((p) => ({ ...p, pushback: rows.slice(0, PAIRS_MAX).map((r) => ({ id: r.id, point: r.point || '', answer: r.answer || '' })) }))}
          fields={[{ key: 'point', label: 'Their point' }, { key: 'answer', label: 'Your answer' }]}
          itemName="push-back"
        />
      ),
    },
    box('missing'), box('integrity'), box('opening'), box('hold'),
    {
      key: 'when',
      name: TOOL_NAME,
      question: QUESTIONS.when,
      // The commit question can't be skipped (question rule 34).
      required: true,
      check: () => commitMissing(plan),
      // The shared box and its day (Draft 6's parts): the box first, then the day, never in the past.
      render: () => (
        <BoxAndWhen question={QUESTIONS.when} text={plan.whenWhere} onText={(whenWhere) => set({ whenWhere: whenWhere.slice(0, TEXT_MAX) })} date={plan.whenOn} onDate={(whenOn) => set({ whenOn })} />
      ),
    },
  ];
  const talk = !guest && startChat ? talkLine(coach?.firstName) : null;
  const placed = todoLine(plan);
  steps.push({
    key: 'sum',
    name: 'Your plan',
    // Once the day has passed the plan asks how it went, its box first (Draft 6; the UI tester).
    question: howDue(plan, today) ? QUESTIONS.how : QUESTIONS.sum,
    check: () => commitMissing(plan),
    eye,
    footAside: pdf || undefined,
    render: (tool) => (
      <div>
        {howDue(plan, today) && (
          <div className="pc-how">
            <TextBox id="pc-how" lines="many" focusMode ariaLabel={QUESTIONS.how} maxLength={TEXT_MAX} value={plan.howItWent} onChange={(howItWent) => set({ howItWent })} />
          </div>
        )}
        <GuidedSummary
          stacked
          rows={prepRows(plan, { dayWords }).map((r) => ({ ...r, step: STEP_KEYS.indexOf(r.step) }))}
          onChange={tool.go}
        />
        {!guest && (
          <div className="pc-todo">
            {placed && <p className="pc-todo-line">{placed}</p>}
            <button type="button" className="ds-more ds-more--bare pc-todo-link" onClick={() => setAdding(true)}>
              {plan.todo ? 'Edit where it goes' : 'Add it to my week'}
            </button>
          </div>
        )}
        {talk && (
          <p className="pc-talk"><button type="button" className="ds-more ds-more--bare pc-talk-link" onClick={startChat}>{talk}</button></p>
        )}
        {/* A guest whose coach sent the link: "Want to talk this through with Alex?" with Reply by email and the
            coach's booking page (C7-T11), where the signed-in summary offers the chat. */}
        {guest && guestAfter}
        {/* Delete, for a plan opened from My plans (GuidedTool draws no step's `after`: the After-action review's
            functionality tester, 2 Dec). */}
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
        finishLabel="Save my plan"
        draftKey={draftKey}
        initialStep={initialStep}
        onClose={onClose}
        onFinish={onFinish}
        onEdited={onEdited || (() => toast.show('Saved'))}
      />
      {!guest && (
        <ToolTodoPanel
          open={adding}
          onClose={() => setAdding(false)}
          startText={todoText(plan, dayWords)}
          startWhere={plan.todo?.where || undefined}
          source={TODO_SOURCE}
          sourceId={sourceId}
          item={plan.todo?.id || null}
          when={plan.whenOn || null}
          onDone={({ where, id, week, later }) => {
            // A new place makes a new to-do: the old one goes, so there is only ever one (the functionality tester).
            const old = plan.todo?.id || null;
            if (old && old !== id) onTodoGone?.(old);
            onPlan((p) => ({ ...p, todo: where === WHERE.none || !id ? null : { id, where, ...(later ? { week, later } : {}) } }));
          }}
          onUndone={() => onPlan((p) => ({ ...p, todo: null }))}
        />
      )}
    </>
  );
}



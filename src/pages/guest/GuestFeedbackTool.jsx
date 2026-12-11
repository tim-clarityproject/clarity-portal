import { Checkbox, GuestEye, GuidedSummary, GuidedTool, PdfDownload, TextBox, useToast } from '../../components/design';
import CommitDay from '../toolFocus/CommitDay';
import '../toolFocus/draft6.css';
import { FormField } from '../toolFocus/FormTool';
import {
  COACHING_QUESTIONS, QUESTIONS, TEXT_MAX, TOOL_NAME, WHEN_LABELS, feedbackRows, scriptParts, stopAfter, whenMissing,
} from '../../lib/feedback/model';

// Give difficult feedback for a guest (the Friday pack, part 3): the built tool's own questions, in its order (Stage D,
// Draft 11), on the focus-mode GuidedTool as Get unstuck's guest page is: what success looks like, the script, the
// questions to ask, then when and where (the commit, which can't be skipped), and the summary with the PDF. Saving,
// sharing and the end page are the guest page's (GuestLink.jsx); this draws the screens.
//
//   plan               the answers (src/lib/feedback/model.js), with `shared`
//   onPlan(fn)         a change
//   coachName, onShare the eye: Only you, or You and the coach
//   draftKey, initialStep, onClose, onFinish, onEdited   as GuidedTool's
export default function GuestFeedbackTool({ plan, onPlan, coachName, onShare, draftKey, initialStep, onClose, onFinish, onEdited }) {
  const toast = useToast();
  const set = (patch) => onPlan((p) => ({ ...p, ...patch }));
  const eye = <GuestEye coachName={coachName} shared={plan.shared !== false} onShare={onShare} />;
  const parts = scriptParts(plan);
  const blank = '_______________';
  const toggle = (i) => onPlan((p) => {
    const had = p.selectedQuestions.includes(i);
    return { ...p, selectedQuestions: had ? p.selectedQuestions.filter((x) => x !== i) : [...p.selectedQuestions, i].sort((a, b) => a - b) };
  });
  const pdf = (
    <PdfDownload
      label="Download my PDF"
      getDocument={async () => {
        const { feedbackPdf } = await import('../../lib/pdf/docs/feedback');
        return feedbackPdf({ feedback: plan, guest: true });
      }}
    />
  );

  const steps = [
    {
      key: 'success',
      name: TOOL_NAME,
      question: QUESTIONS.success,
      eye,
      render: () => (
        <TextBox id="gf-success" lines="many" focusMode ariaLabel={QUESTIONS.success} maxLength={TEXT_MAX} value={plan.success} onChange={(success) => set({ success })} />
      ),
    },
    {
      key: 'script',
      name: TOOL_NAME,
      question: QUESTIONS.script,
      render: () => (
        <div>
          <FormField label={QUESTIONS.noticed} htmlFor="gf-observation">
            <TextBox id="gf-observation" lines="many" focusMode ariaLabel={QUESTIONS.noticed} placeholder="I’ve noticed…" maxLength={TEXT_MAX} value={plan.observation} onChange={(observation) => set({ observation })} />
          </FormField>
          <FormField label={QUESTIONS.impact} htmlFor="gf-impact">
            <TextBox id="gf-impact" lines="many" focusMode ariaLabel={QUESTIONS.impact} placeholder="The impact of that is…" maxLength={TEXT_MAX} value={plan.impact} onChange={(impact) => set({ impact })} />
          </FormField>
          <FormField label={QUESTIONS.need} htmlFor="gf-need">
            <TextBox id="gf-need" lines="many" focusMode ariaLabel={QUESTIONS.need} placeholder="So, what I need from you is…" maxLength={TEXT_MAX} value={plan.need} onChange={(need) => set({ need })} />
          </FormField>
          <div className="tc-script">
            <p className="tc-script-sent">
              I’ve noticed <span className={parts.observation ? 'tc-filled' : 'tc-blank'}>{parts.observation || blank}</span>
              {stopAfter(parts.observation)} The impact of that is <span className={parts.impact ? 'tc-filled' : 'tc-blank'}>{parts.impact || blank}</span>
              {stopAfter(parts.impact)} So, what I need from you is <span className={parts.need ? 'tc-filled' : 'tc-blank'}>{parts.need || blank}</span>{stopAfter(parts.need)}
            </p>
          </div>
        </div>
      ),
    },
    {
      key: 'asks',
      name: TOOL_NAME,
      question: QUESTIONS.asks,
      render: () => (
        <div>
          <div className="tc-ck-list" role="group" aria-label="Coaching questions">
            {COACHING_QUESTIONS.map((q, i) => (
              <Checkbox key={q} checked={plan.selectedQuestions.includes(i)} onChange={() => toggle(i)}>{q}</Checkbox>
            ))}
          </div>
          <div className="plan-field">
            <TextBox id="gf-own" label={QUESTIONS.own} lines="many" placeholder="Type here" maxLength={TEXT_MAX} value={plan.customQuestion} onChange={(customQuestion) => set({ customQuestion })} />
          </div>
        </div>
      ),
    },
    {
      key: 'when',
      name: TOOL_NAME,
      question: QUESTIONS.when,
      // The commit question can't be skipped (question rule 34).
      required: true,
      // The day picked, a time if it has one, and where (B100, cycle 5: one typed box held them all).
      check: () => whenMissing(plan),
      render: () => (
        <div className="d6-when">
          {/* The one commit-day control (cycle 30, item 7; C28-COMMIT-DAY), as the signed-in tool's: Today, Tomorrow,
              Next Monday, Another day, then the optional Time. */}
          <CommitDay label={WHEN_LABELS.day} date={plan.whenOn || ''} onDate={(whenOn) => set({ whenOn })} time={plan.whenTime || ''} onTime={(whenTime) => set({ whenTime })} timeLabel={WHEN_LABELS.time} />
          <TextBox id="gf-when" label={WHEN_LABELS.where} lines="one" maxLength={200} value={plan.whenWhere} onChange={(whenWhere) => set({ whenWhere })} />
        </div>
      ),
    },
  ];
  const keys = steps.map((s) => s.key);
  steps.push({
    key: 'sum',
    name: 'Your feedback',
    question: QUESTIONS.sum,
    check: () => whenMissing(plan),
    eye,
    footAside: pdf,
    render: (tool) => (
      <GuidedSummary
        stacked
        rows={feedbackRows(plan).map((r) => ({ ...r, step: keys.indexOf(r.step) }))}
        onChange={tool.go}
      />
    ),
  });

  return (
    <GuidedTool
      calm
      name={TOOL_NAME}
      steps={steps}
      progress="percent"
      finishLabel="Finish"
      draftKey={draftKey}
      initialStep={initialStep}
      onClose={onClose}
      onFinish={onFinish}
      onEdited={onEdited || (() => toast.show('Saved'))}
    />
  );
}

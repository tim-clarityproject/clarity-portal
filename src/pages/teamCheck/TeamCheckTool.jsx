import { useEffect, useRef, useState } from 'react';
import {
  AddButton,
  Button,
  ChartTable,
  Choice,
  ErrorMessage,
  GuidedTool,
  NameRows,
  ResultsHeadline,
  ResultsSection,
  SlidePanel,
  StartQuestions,
  StepBarRows,
  StepBars,
  TextBox,
  TextField,
  ToolTodoPanel,
  WhoSees,
  dayTimeWords,
  useCoach,
  useToast,
} from '../../components/design';
import '../toolFocus/draft6.css';
import { newId } from '../../lib/syncQueue';
import useCommitTodo from '../toolFocus/useCommitTodo';
import CommitDay from '../toolFocus/CommitDay';
import { cleanTodo } from '../../lib/draft6Tools/commitTodo';
import {
  NAME_MAX,
  PEOPLE_MAX,
  DECIDE_COLOURS,
  DECIDE_TITLE,
  QUESTIONS_TITLE,
  REQUIRED,
  ROLE_MAX,
  TODO_SOURCE,
  TOOL_NAME,
  addPerson,
  countLine,
  firstUnanswered,
  headline,
  isComplete,
  skipRating,
  options,
  question,
  COMMIT_MAX,
  WORKING_MAX,
  commitMessage,
  commitPerson,
  commitText,
  commitWhen,
  setCommit,
  setCommitWhen,
  setWorking,
  ratingSteps,
  removePerson,
  requiredMessage,
  restorePerson,
  setRating,
  startQuestions,
  skippedLine,
  tableRows,
  trustRows,
} from '../../lib/teamCheck/model';
import TeamChart from './TeamChart';
import './teamCheck.css';

// Team performance check (mock-up M10, version 5.6; read in full with its
// notes): one guided tool in the calm stepped frame. Who reports to you,
// then three one-tap questions for each person (trust, alignment,
// autonomy), then "Your team". The page around it owns the check and
// saves it; this owns the screens.
//
//   check, onCheck(fn)  the check (src/lib/teamCheck/model.js) and its setter
//   onShare(shared)     saves who can see it (with a coach)
//   sourceId            the saved item's id, for the to-dos made from it
//   pdf                 the "Download my PDF" link in the results' bottom bar
//   onResults()         the results are showing with every answer in: the page saves it
//   actions             “Delete”, for a check opened from My plans: under the
//                       results, and under the list while it is still a draft
//                       (`actionsFirst`), which opens there
//   draftKey, initialStep, onClose   as GuidedTool's
//
// The eye shows on the first step and on the results only (Tim, 13 Nov,
// 09:32). One-answer questions move straight on (rule 21), so they have no
// bottom bar. "Add to-do" is the results' one coral button; it opens the
// shared add panel ("Where should it go?", rule 31).

// Every rating question skipped: nothing to draw yet.
const NOBODY_RATED = 'Your team shows here once you’ve rated someone on all three questions.';

const TABLE_COLUMNS = [
  { key: 'person', label: 'Person' },
  { key: 'alignment', label: 'Alignment' },
  { key: 'autonomy', label: 'Autonomy' },
];

// Runs once the results are on screen: with an answer missing (a list
// edited on another device) it goes to that question instead.
function Results({ check, tool, onResults, onEditList }) {
  const complete = isComplete(check);
  const missing = complete ? null : firstUnanswered(check);
  const reached = useRef(false);
  useEffect(() => {
    if (complete) {
      if (!reached.current) {
        reached.current = true;
        onResults?.();
      }
      return;
    }
    // Everything skipped: the results say so rather than going round again.
    if (!missing) return;
    tool.go(Math.max(0, tool.steps.findIndex((s) => s.key === missing)));
    // Only when what's missing changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [complete, missing]);
  if (!complete) return missing ? null : <ResultsSection first><p className="ds-hint">{NOBODY_RATED}</p></ResultsSection>;
  const rows = tableRows(check);
  return (
    <>
      <ResultsSection first>
        <ResultsHeadline>{headline(check)}</ResultsHeadline>
      </ResultsSection>
      <ResultsSection title="Alignment and autonomy">
        <TeamChart check={check} />
        <ChartTable
          link
          rowHead
          caption="Alignment and autonomy, one row for each person"
          columns={TABLE_COLUMNS}
          rows={rows.map((r) => ({
            key: r.id,
            cells: {
              person: <><b>{r.name}</b>{r.role && <small>{r.role}</small>}</>,
              alignment: <StepBars value={r.alignment.value} tone={r.alignment.tone} word={r.alignment.word} />,
              autonomy: <StepBars value={r.autonomy.value} tone={r.autonomy.tone} word={r.autonomy.word} />,
            },
          }))}
        />
        {skippedLine(check, 'chart') && <p className="ds-hint tc-skipped">{skippedLine(check, 'chart')}</p>}
      </ResultsSection>
      <ResultsSection title="Trust" rows>
        <StepBarRows rows={trustRows(check).map((r) => ({ id: r.id, title: r.name, sub: r.role, value: r.value, word: r.word, tone: r.tone, label: r.label }))} />
        {/* Who skipped a question is said, never left off without a word (Stage E, decision 7). */}
        {skippedLine(check, 'trust') && <p className="ds-hint tc-skipped">{skippedLine(check, 'trust')}</p>}
        <div className="ds-results-link">
          <Button variant="text" onClick={onEditList}>Edit who’s on the list</Button>
        </div>
      </ResultsSection>
      {/* Before the questions, which always come last in a summary (rule 29ar; the Stage D UI tester's polish 3). */}
      {startQuestions(check).some((q) => q.kind === 'autonomy') && <DecideColours />}
      <StartQuestions title={QUESTIONS_TITLE} questions={startQuestions(check).map((q) => q.text)} />
    </>
  );
}

// Decide who decides (Stage D, item 4): what each colour of the autonomy
// question means, in the portal's own data colours (DECIDE_COLOURS; never
// coral): Green a filled mint light at the top, Amber a mint ring in the
// middle, Red a filled grey light at the bottom.
export function TrafficLight({ colour }) {
  const at = DECIDE_COLOURS.findIndex((c) => c.key === colour);
  return (
    <span className="tpc-light" aria-hidden="true">
      {DECIDE_COLOURS.map((c, i) => <span key={c.key} className={`tpc-light-dot${i === at ? ` tpc-light-dot--${c.key}` : ''}`} />)}
    </span>
  );
}

function DecideColours() {
  return (
    <ResultsSection title={DECIDE_TITLE} rows>
      <ul className="tpc-decide" aria-label={DECIDE_TITLE}>
        {DECIDE_COLOURS.map((c) => (
          <li key={c.key} className="tpc-decide-row">
            <TrafficLight colour={c.key} />
            <span className="tpc-decide-words"><b>{c.name}</b><span>{c.meaning}</span></span>
          </li>
        ))}
      </ul>
    </ResultsSection>
  );
}

function AddPersonPanel({ open, onClose, onAdd }) {
  const [name, setName] = useState('');
  const [role, setRole] = useState('');
  const [asked, setAsked] = useState(false);
  const nameRef = useRef(null);
  // Each opening starts empty.
  const [was, setWas] = useState(open);
  if (open !== was) {
    setWas(open);
    if (open) { setName(''); setRole(''); setAsked(false); }
  }
  const add = () => {
    if (!name.trim()) {
      setAsked(true);
      nameRef.current?.focus();
      return;
    }
    onAdd({ name, role });
  };
  const onEnter = (e) => {
    if (e.key === 'Enter') { e.preventDefault(); add(); }
  };
  return (
    <SlidePanel
      open={open}
      onClose={onClose}
      title="Add person"
      initialFocusRef={nameRef}
      footer={<Button variant="primary" className="ds-panel-go" onClick={add}>Add this person</Button>}
    >
      <div className="tpc-add-form">
        <TextField ref={nameRef} label="What’s their name?" placeholder="e.g. Sam Carter" autoComplete="off" maxLength={NAME_MAX} value={name} onChange={(e) => setName(e.target.value)} onKeyDown={onEnter} />
        <TextField label="What’s their role?" placeholder="e.g. Their job title" autoComplete="off" maxLength={ROLE_MAX} value={role} onChange={(e) => setRole(e.target.value)} onKeyDown={onEnter} />
        {/* Never a greyed-out button: a calm line says what is needed (M10). */}
        {asked && !name.trim() && <ErrorMessage>{REQUIRED.name}</ErrorMessage>}
      </div>
    </SlidePanel>
  );
}

export default function TeamCheckTool({
  check,
  onCheck,
  onShare,
  sourceId = null,
  pdf = null,
  onResults,
  draftKey,
  initialStep,
  onClose,
  actions = null,
  actionsFirst = false,
}) {
  const coach = useCoach();
  const toast = useToast();
  const [adding, setAdding] = useState(false);
  const [todoOpen, setTodoOpen] = useState(false);
  // The commit's to-do (B185): the shared commit hook, its kept to-do on the check (`todo`), one per check.
  const commit = useCommitTodo({
    tool: 'team',
    answers: { commit: { text: commitText(check), ...commitWhen(check) }, todo: check.todo },
    set: (patch) => onCheck((c) => ({ ...c, ...patch })),
    decisionId: sourceId,
  });
  const kept = cleanTodo(check.todo);
  const filed = kept?.id && kept.add !== false ? kept : null;
  const todoChosenOff = kept?.add === false;

  const eye = coach && onShare ? (
    <WhoSees plain audience={check.shared ? 'coach' : 'me'} line="The people you rate never see it." onChange={(audience) => onShare(audience === 'coach')} />
  ) : (
    <WhoSees audience="me" />
  );

  const people = check.people;
  const remove = (row, index) => {
    const person = people.find((p) => p.id === row.id);
    if (!person) return;
    onCheck((c) => removePerson(c, person.id));
    toast.saved({ message: 'Deleted', onUndo: () => onCheck((c) => restorePerson(c, person, index)) });
  };

  const ratings = ratingSteps(check);
  const steps = [
    {
      key: 'people',
      name: 'Who reports to you',
      question: question('people'),
      eye,
      // The list itself: the questions are about the people on it, so there is nothing to skip to.
      required: true,
      check: () => requiredMessage(check),
      // Someone added from the results is asked about before the results show again.
      onward: () => firstUnanswered(check) || 'results',
      render: () => (
        <>
          <NameRows
            label="Who reports to you"
            rows={people.map((p) => ({ id: p.id, title: p.name, sub: p.role }))}
            onRemove={remove}
          />
          {people.length < PEOPLE_MAX && (
            <div className={`tpc-add${people.length ? ' tpc-add--after' : ''}`}>
              <AddButton onClick={() => setAdding(true)}>Add person</AddButton>
            </div>
          )}
          {actionsFirst && actions}
        </>
      ),
    },
    ...ratings.flatMap((s) => [s, ...(s.kind === 'u' ? [{ key: `w:${s.person.id}`, kind: 'w', person: s.person, n: s.n, of: s.of }] : [])]).map((s, j) => (s.kind === 'w' ? {
      // What's working, after each person's three ratings (Stage D, Draft 11): it can be skipped.
      key: s.key,
      name: s.person.name,
      label: countLine(s.n, s.of),
      question: question('w', s.person),
      render: () => (
        <TextBox
          ariaLabel={question('w', s.person)}
          maxLength={WORKING_MAX}
          value={s.person.w || ''}
          onChange={(words) => onCheck((c) => setWorking(c, s.person.id, words))}
        />
      ),
    } : {
      key: s.key,
      name: s.person.name,
      label: countLine(s.n, s.of),
      question: question(s.kind, s.person),
      // One answer moves straight on (rule 21): no Next; Skip this step in the foot (Stage D question rules: only the
      // commit can't be skipped; the UI tester's fault 5). A skipped person stays off the results.
      oneTap: true,
      render: (tool) => (
        <Choice
          form="rows"
          tick
          ariaLabel={question(s.kind, s.person)}
          options={options(s.kind)}
          value={s.person[s.kind]}
          onChange={(value) => onCheck((c) => setRating(c, s.person.id, s.kind, value))}
          onChoose={() => tool.next()}
        />
      ),
    })),
    // The commit question (Stage D, Draft 11): once, last, naming one person; it can't be skipped.
    ...(commitPerson(check) ? [{
      key: 'commit',
      name: commitPerson(check).name,
      question: question('c', commitPerson(check)),
      required: true,
      check: () => commitMessage(check) || commit.problem,
      // The answer becomes a to-do as every tool's commit does (B185; Stage D: for the Strategy it serves, in the sprint
      // week of the picked day or the Backlog, timed when a time is picked), made once and edited on a reopen.
      onNext: commit.onNext,
      // What, then its own day picked with the one date picker and an optional time, never typed (B46).
      render: () => (
        <div className="d6-when">
          <TextBox
            ariaLabel={question('c', commitPerson(check))}
            maxLength={COMMIT_MAX}
            value={commitText(check)}
            onChange={(words) => onCheck((c) => setCommit(c, words))}
          />
          {/* The one commit-day control (sweep slice 3 answer 8; it was the month picker alone). */}
          <CommitDay date={commitWhen(check).on} onDate={(on) => onCheck((c) => setCommitWhen(c, { on }))} time={commitWhen(check).time} onTime={(time) => onCheck((c) => setCommitWhen(c, { time }))} />
          {commit.tick}
        </div>
      ),
    }] : []),
    {
      key: 'results',
      name: 'Your team',
      title: 'Your team',
      eye,
      noProgress: true,
      className: 'tpc-results',
      footAside: pdf,
      render: (tool) => (
        <>
          <Results check={check} tool={tool} onResults={onResults} onEditList={() => tool.go(0, { fromSummary: true })} />
          {filed && (
            <ResultsSection
              title="Your first step"
              action={<button type="button" className="ds-link" aria-label="Edit your first step" onClick={() => tool.go(Math.max(0, tool.steps.findIndex((x) => x.key === 'commit')), { fromSummary: true })}>Edit</button>}
            >
              <p className="tpc-filed" data-commit-todo={filed.id}>{`Added to your to-dos: ${filed.text}, ${dayTimeWords(filed.date, filed.time)}.`}</p>
            </ResultsSection>
          )}
          {isComplete(check) && actions}
        </>
      ),
    },
  ];

  return (
    <>
      <GuidedTool
        browserBack
        calm
        longName
        name={TOOL_NAME}
        steps={steps}
        // B386 (cycle 31): the line is GuidedTool's own forward share (lineForward, B348), as every other tool's: with
        // its own percents (progress "percent") the first Next left it where it was once people were added (17, 17),
        // since the list screen was drawn while the check had no ratings to count.
        finishLabel={filed || todoChosenOff ? 'Done' : 'Add to-do'}
        onSkip={(key) => {
          const [kind, id] = String(key || '').split(':');
          if (id && ['t', 'a', 'u'].includes(kind)) onCheck((c) => skipRating(c, id, kind));
        }}
        draftKey={draftKey}
        initialStep={initialStep}
        onClose={onClose}
        // The commit's to-do is filed already (B185), so the results end the tool with Done, never a second blank Add
        // to-do; only without a plan to file it under does the button still open the add panel (rule 31's Backlog).
        onFinish={() => {
          if (filed || todoChosenOff) { onClose?.(); return true; }
          setTodoOpen(true);
          return false;
        }}
      />
      <AddPersonPanel
        open={adding}
        onClose={() => setAdding(false)}
        onAdd={({ name, role }) => {
          onCheck((c) => addPerson(c, { id: newId(), name, role }));
          setAdding(false);
          toast.show('Added');
        }}
      />
      <ToolTodoPanel
        open={todoOpen}
        onClose={() => setTodoOpen(false)}
        source={TODO_SOURCE}
        sourceId={sourceId}
      />
    </>
  );
}

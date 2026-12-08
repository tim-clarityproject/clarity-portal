import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { MoreLink, SaveStatus, ToolFrame } from '../../components/design';
import { ONE_TAP_MS } from '../../components/design/GuidedTool';
import { stepSkip } from '../../components/design/stepFrame';
import { STEP_PREFIX, openStepIndex } from '../../components/design/guideDraft';
import { pushLayer } from '../../components/design/layers';
import { readJson, writeJson } from '../../lib/deviceStore';
import { examplesOf } from '../../components/design/examples.js';
import { ErrorMessage } from '../../components/design';

// A guided tool in focus mode (Polish 1, rule 21; example-pages-25nov.html "Tool: Plan my day"),
// built on A1's ToolFrame: the top row has Back and the tool's name at the left, Saving and Saved
// and × (saves and goes back) at the right (NEXT.md 8 Dec 00:00, item 3; rule 29o); the progress
// line (no step count; full on the last step); the step's question at 20px with its eye; Next at
// the foot, with Skip this step only where Next would be blocked (the step's check still has
// something to say) or there is no Next (a one-tap answer); and the summary last with Finish.
//
// It keeps GuidedTool's behaviour, so the tool's own code is unchanged: the step (and the steps
// skipped, and an edit open from the summary) is kept on the device under the same key
// (guideDraft.js), so the tool carries on where it was left; initialStep opens a step by its key;
// "Edit" on the summary opens one question and Next goes straight back to the summary; a one-tap
// answer moves on by itself after ONE_TAP_MS; a step's onNext runs before moving on; Finish runs
// onFinish once, and again only when it answered false; Escape closes (× does the same).
//
// steps: [{ key, name, question, nudges, example, eye, oneTap, skipLabel, onNext, required, check, render(tool) }]
// Stage D (question rules 9, 10 and 34): "See an example" shows two or three examples at once
// (examplesOf); a `required` step (the commit question) has no Skip, and its `check` says what's
// missing under the answer when Next is pressed too early, never a greyed-out button.

export default function StepFrame({ name, toolName, steps, draftKey, initialStep, saveState, finishLabel = 'Finish', onClose, onFinish }) {
  const saved = draftKey ? readJson(STEP_PREFIX + draftKey, null) : null;
  const [changeLeft] = useState(() => {
    const at = steps.findIndex((s) => s.key === saved?.changing?.step);
    const from = steps.findIndex((s) => s.key === saved?.changing?.from);
    return at >= 0 && from >= 0 && at !== from ? { at, from } : null;
  });
  const [index, setIndex] = useState(() => {
    if (changeLeft) return changeLeft.at;
    const asked = initialStep ? steps.findIndex((s) => s.key === initialStep) : -1;
    const left = Number.isInteger(saved?.index) && saved.index >= 0 ? saved.index : 0;
    return asked >= 0 ? asked : Math.min(left, steps.length - 1);
  });
  const openedOn = useRef(!changeLeft && initialStep ? initialStep : null);
  const stepKeys = steps.map((s) => s.key).join('\n');
  useLayoutEffect(() => {
    if (!openedOn.current) return;
    const at = openStepIndex(steps, openedOn.current, index);
    if (at !== index) setIndex(at);
    // Only when the steps themselves change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stepKeys]);
  const [skipped, setSkipped] = useState(() => new Set(Array.isArray(saved?.skipped) ? saved.skipped : []));
  const [returnTo, setReturnTo] = useState(() => (changeLeft ? changeLeft.from : null));
  const [exampleOpen, setExampleOpen] = useState(false);
  const [problem, setProblem] = useState(null);
  const finished = useRef(false);
  const oneTapTimer = useRef(null);
  const headingRef = useRef(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  useEffect(() => () => clearTimeout(oneTapTimer.current), []);

  const i = Math.min(index, steps.length - 1);
  const step = steps[i];
  const last = i === steps.length - 1;
  const changing = returnTo != null && returnTo !== i;
  const indexRef = useRef(i);
  indexRef.current = i;
  const changingRef = useRef(changing);
  changingRef.current = changing;

  // Where they are, kept on the device by the steps' keys (GuidedTool's own shape).
  const changingKey = changing && steps[returnTo] ? `${step.key}\n${steps[returnTo].key}` : '';
  useEffect(() => {
    if (!draftKey) return;
    const [at, from] = changingKey.split('\n');
    writeJson(STEP_PREFIX + draftKey, { index: i, skipped: [...skipped], ...(changingKey ? { changing: { step: at, from } } : {}) });
  }, [draftKey, i, skipped, changingKey]);

  // Escape closes the tool once nothing above it is open (× does the same).
  useEffect(() => pushLayer(() => onCloseRef.current?.()), []);
  useEffect(() => { setExampleOpen(false); setProblem(null); }, [i]);
  // The message goes once the answer is given.
  const stillMissing = problem ? step.check?.() : null;
  useEffect(() => { if (problem && !stillMissing) setProblem(null); }, [problem, stillMissing]);

  const go = (to) => {
    const target = Math.max(0, Math.min(steps.length - 1, to));
    if (target === i) return;
    openedOn.current = null;
    setIndex(target);
  };
  const backToSummary = () => {
    const to = returnTo;
    setReturnTo(null);
    go(to);
  };
  const finish = () => {
    if (finished.current) return;
    finished.current = true;
    Promise.resolve(onFinish?.()).then(
      (ok) => { if (ok === false) finished.current = false; },
      () => { finished.current = false; },
    );
  };
  const next = () => {
    const missing = step.check?.();
    if (missing) { setProblem(missing); return; }
    step.onNext?.();
    if (skipped.has(step.key)) {
      const rest = new Set(skipped);
      rest.delete(step.key);
      setSkipped(rest);
    }
    if (changing) { backToSummary(); return; }
    if (last) { finish(); return; }
    go(i + 1);
  };
  const skip = () => {
    setSkipped((s) => new Set(s).add(step.key));
    if (changing) { backToSummary(); return; }
    if (last) { finish(); return; }
    go(i + 1);
  };
  const back = () => {
    if (changing) { backToSummary(); return; }
    go(i - 1);
  };

  const tool = {
    go: (to, opts) => {
      if (opts?.fromSummary) { setReturnTo(i); go(to); return; }
      if (changing && to > i) { backToSummary(); return; }
      go(to);
    },
    // A one-tap answer: shown as chosen for a moment, then on (or back to the summary).
    next: () => {
      clearTimeout(oneTapTimer.current);
      const from = i;
      oneTapTimer.current = setTimeout(() => {
        if (indexRef.current !== from) return;
        if (changingRef.current) { setReturnTo(null); setIndex(returnTo); return; }
        setIndex(from + 1);
      }, ONE_TAP_MS);
    },
    index: i,
    skipped,
    steps,
    headingRef,
  };

  const nudges = (step.nudges || []).filter(Boolean);
  const examples = examplesOf(step.example);
  const hasNext = !(step.oneTap && !last);
  // Skip only where Next would be blocked or isn't there (NEXT.md 8 Dec 00:00, item 3): a step that can be left empty
  // has Next alone, which simply moves on. A `required` step (the commit question) never has it.
  const skipRule = stepSkip({ hasNext, blocked: hasNext && Boolean(step.check?.()), allowed: !last && !step.required });
  return (
    <ToolFrame
      step={i + 1}
      steps={steps.length}
      // A step's own small line (the peak moment's "Board away-day, 2 days to go") takes the
      // eyebrow's place, as GuidedTool's step.label did.
      name={step.label || name}
      toolName={toolName || name}
      question={step.question ? <>{step.question}{step.eye ? <span className="sf-eye">{step.eye}</span> : null}</> : null}
      hint={nudges.length ? nudges.join(' ') : null}
      onClose={onClose}
      onNext={hasNext ? next : undefined}
      nextLabel={changing ? 'Save my edit' : last ? finishLabel : 'Next'}
      onBack={i > 0 || changing ? back : undefined}
      onSkip={skipRule.show ? skip : undefined}
      skipLabel={step.skipLabel || 'Skip this step'}
      skipWhy={skipRule.why === 'blocked' ? 'blocked' : undefined}
      last={last}
      // Saving, Saved and Will sync sit before ×, out of the step's own flow.
      aside={saveState ? <span className="sf-steps"><SaveStatus state={saveState} /></span> : null}
      className="sf-tool"
    >
      {examples.length > 0 && (
        <div className="sf-example">
          <MoreLink bare onClick={() => setExampleOpen((v) => !v)} aria-expanded={exampleOpen} aria-controls={`sf-example-${step.key}`}>
            {exampleOpen ? 'Hide the example' : 'See an example'}
          </MoreLink>
          {exampleOpen && (examples.length === 1
            ? <p id={`sf-example-${step.key}`} className="sf-example-text">{examples[0]}</p>
            : (
              <ul id={`sf-example-${step.key}`} className="sf-example-text ds-guide-examples" aria-label="Examples">
                {examples.map((x) => <li key={x}>{x}</li>)}
              </ul>
            ))}
        </div>
      )}
      {step.render(tool)}
      {problem && <ErrorMessage>{problem}</ErrorMessage>}
    </ToolFrame>
  );
}

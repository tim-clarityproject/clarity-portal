import { useContext, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { useGuideBack } from './guideBack';
import { ONLY_YOU_LINE, StraightInContext, stepCountWords } from './straightIn';
import { toastReaches } from './toastAbove';
import { createPortal } from 'react-dom';
import { IconButton } from './Button';
import { ToolTopRow } from './Blocks';
import { percentWidth, progressWords, lineForward, stepSkip } from './stepFrame';
import InfoIcon from './InfoIcon';
import { ExplainInfo } from './Explain';
import InfoPop from './InfoPop';
import { useEscapeLayer, pushLayer } from './layers';
import { lockPage, openerOf, returnFocus, trapTab, unlockPage } from './pageLock';
import { SaveStatus } from './Status';
import { themeProps, useThemeScope } from './themeScope';
import { STEP_PREFIX, openStepIndex } from './guideDraft';
import useKeepScroll from './useKeepScroll';
import useViewportFit from './useViewportFit';
import { useHidePhoneBar } from './phoneBar';
import { useFocusMode } from './Frame';
import { endWithIcon, titleWithAside } from './keepWords';
import useInfoToggle from './useInfoToggle';
import { inSentence } from '../../lib/performance/words.js';
import { examplesOf } from './examples.js';
import StatementPanel from './StatementPanel';
import './design.css';

// The guided-step component: every tool people work through in order,
// one question per screen.
//
// Polish 1 (25 Nov design reference, rule 21; B3, Stage B): it runs in
// ToolFrame's focus mode, as Plan my day does (example-pages-25nov.html
// "Tool: Plan my day"). Still a full-screen layer over the page, it draws
// the frame itself: on a laptop the portal's rounded panel with no menu and
// the tool's 560px column in its middle 720px, 40px from the top; on a
// phone edge to edge, 20px in. The top row (NEXT.md 8 Dec 00:00, item 3;
// rule 29o; ToolTopRow, shared with ToolFrame): Back as a chevron and the
// tool's name at the left, Saving and Saved and × ("Close and save my
// place", onClose saves and goes back) at the right. No "Step n of m": the
// 2px progress line shows how far along, only ever moves forward on a move
// on, and is full on the last step. Then a small grey eyebrow (the step's
// stage name, where it has one); the question in DM Sans 20px (a step's
// `title` too: no Nekst inside a tool); its grey lines; then the step.
// The foot holds Next and, only where Next would be blocked (the step's
// check still has something to say) or there is no Next (a one-tap
// answer), the quiet skip: never Next and Skip on a step that can be left
// empty, and never Back (it's at the top). One row on a laptop, stacked and
// centred on a phone. Steps settle in (a fade and an 8px rise).
// Keyboard and screen readers: focus moves to the new question on each
// step, which also says where you are; Enter in a text box never moves on;
// Escape closes open help, panels and drop-downs before the tool.
// $SP/polish/b3/NOTES.md lists what changed for the tools.
//
// The tool owns its answers and saves them (useAutosave). This component
// owns where people are, and with `draftKey` remembers the step and the
// skipped steps on the device, so an unfinished tool carries on as a
// draft.
//
// steps: [{
//   key, name,            name: the step list's word for it
//   label,                the small label above the question (optional)
//   info,                 one line of why behind the "i" (optional)
//   question | title,     the heading: a question, or a short Nekst title
//   nudges: [],           one or two short lines under it
//   statement,            words the question is about, in the soft statement panel straight under it (rule 51; the
//                         plan's "How will you achieve this?" with its Outcome Objective, NEXT.md 8 Dec 00:00 item 4)
//   example,              text, or 2 or 3 as an array (or { ceo, coach, leader }), all shown
//   tip: { key, text },   a one-off tip
//   nudgeInfo: { label, text } an "i" at the end of the last nudge,
//              opening its one line in place (M19's Close the day);
//              { label, explain } opens a longer explanation in the side
//              panel instead (Explain.jsx; Tim, 16 Nov, 23:31)
//   info may also be { explain }: "Why we ask" in the side panel,
//   required, nextLabel, skippable (for the last step, or a titled step), bare,
//   eye:       the screen's eye (WhoSees), shown beside the question.
//   skipLabel: this step's own word for the quiet skip under one-tap
//              answers ("Skip this one" on a person's own question; run 7),
//   oneTap:    a one-answer question (Tim, 5 Nov, 10:23): the chosen answer
//              shows as selected for a moment (ONE_TAP_MS), then the step
//              moves itself on with tool.next(); no Next button. Back keeps
//              the answer. Several-answer, typed and slider steps keep Next.
//   wide:      the step uses the whole 720px column (a results page with a
//              chart); a step with `top` or `noProgress` is wide anyway.
//   plain:     only the top bar (name, Saving and Saved, close) and the
//              step's own content: no % bar, question or footer (M19's
//              breathing, Sleep well and Work's done screens). Its
//              content puts tool.headingRef on its heading, for focus.
//   where:     a plain step's own words at the bar's right, in the step's place (Sleep wind down's time left),
//   className: added to the tool while on this step ('ds-night', M19's
//              night colours),
//   render: (tool) => content; tool has go(i), index, skipped, steps
// }]
// layout:   'fullscreen' (real pages) or 'framed' (fills its box; gallery).
// autoFocus: framed only, move focus to the question when it appears
//           (e.g. when a finished tool starts again in place).
// progress: 'steps' or 'percent'.
// initialStep: the key of the step to open on (instead of where it was left).
// skipMoves: false when the quiet word only calls onSkip and stays put
//           (the First review's "Do this later" closes the tool, M12).
// calm:     the stepped frame of M9, M10 and M7b (Tim, 13 Nov): the top bar
//           and the bottom bar line up with the page's own column, Back
//           shows on the first step too (there it closes the tool), the %
//           bar has no figure beside it, the step's `label` is the small
//           grey stage name above the question ("Goal", "Reality"), Skip is
//           a quiet link at the bottom bar's left, and a question opened
//           from the summary shows the bar full.
// More a step can say (M10, 14 Nov):
//   percent:   the % bar's own figure, where the steps aren't equal parts
//              (three questions for each person on a list);
//   noProgress: no % bar on this step (a results page with its own title);
//   place:     { n, of }, the step's own place where the screens grow as answers come in (the Emotional wash counts
//              its nine kinds of screen, so the total stays steady: Stage D, P3); the progress line follows it (no
//              step count is drawn: NEXT.md 8 Dec 00:00, item 3);
//   whereWords: the step's own words (the Health Check's "Project 2 of 7", M7b version 52.2), said to screen readers
//              with how far along; no longer drawn at the bar's right, where × now is;
//   footAside: a quiet link at the bottom bar's left, where Skip would be
//              ("Download my PDF" beside "Add to-do");
//   onward:    () => the key of the step Next goes to from here, or null
//              for the usual one. It wins over going back to a summary, so
//              an edit that needs more answers (someone added to a list)
//              asks for them before the summary shows again.
// longName: the tool's name may run to two lines on a phone (M10: "long
//           tool names wrap rather than being cut off"): its lines balance.
// skipLabel "Finish later" with skipMoves false is M10's quiet link at the
// left of every typing step: it calls onSkip and stays put (the tool saves
// and closes).
// More a step can say (M10's Emotional wash, 14 Nov):
//   onNext:    () => runs when Next (or Save my edit) is pressed and the
//              step's check has nothing to say, just before the tool moves
//              on: a step that asks "Where should it go?" adds its to-do
//              here. It never holds the move up.
//   thenEdit:  the key of a step that belongs with this one on a summary
//              ("The feeling" is the kind, then its words). Opened from the
//              summary, this step is followed by that one, and the summary
//              shows again after it.
// More a step can say (M7b's Health Check, 14 Nov):
//   back:      () => the key of the step Back goes to from here, or null for
//              the usual one (the first rating of a project opened from the
//              results goes back to the results). A question opened from a
//              summary stays an edit after it.
//   top:       what shows in place of the top bar on this step (M7b's
//              results: the bold crosshair alone, centred, as a guest page),
//              so a results step keeps the tool's own "Save my edit".
//   editNext:  the button's words while this step is open from a summary
//              and has a second part to come (`thenEdit`): "Next" (M7b: the
//              Success Factors, then how much each matters, then "Save my
//              edit").
//   A one-tap answer follows the step's `onward` too, when it gives a key.
// More a step can say (M21's Travel plan, 18 Nov):
//   foot:      the step's own bottom bar in place of the coral button (a
//              day of the plan: "Previous day" and "Next day"), or null for
//              no bottom bar at all (a summary page with nothing to press,
//              Your plan). Its words are the step's own; the bar is the
//              tool's, so it lines up as every other.
// onBack:   Back on the first step, when it isn't the same as Close (M7b:
//           Back leaves for the email and code screen; Close saves).
// browserBack: the browser's Back (and a phone's swipe back) steps back one
//           question inside the tool, every answer kept, and leaves only from
//           the first (FK7, cycle 29; guideBack.js). The form tools take it;
//           the Daily plan waits for the redesign (09:30's hold).
// A step's `check`: () => a calm message, or null. Pressing Next (or Save
//           my edit) on a step whose check gives a message shows it under
//           the answer ("Type your goal to carry on.") and stays put: the
//           button is never greyed out. The message goes once the answer
//           is given.

const NEXT_GUARD_MS = 400;     // a second tap this soon after a move is ignored
const TIP_PREFIX = 'ds-tip-seen:';

function readJson(key, fallback) {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function writeJson(key, value) {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage blocked: the draft lasts until the page is closed.
  }
}



function Tip({ tip, onClosed }) {
  const [shown, setShown] = useState(() => !readJson(TIP_PREFIX + tip.key, false));
  if (!shown) return null;
  return (
    <div className="ds-guide-tip" role="note">
      <span>{tip.text}</span>
      <IconButton
        label="Close tip"
        onClick={() => {
          writeJson(TIP_PREFIX + tip.key, true);
          setShown(false);
          // The close button goes with the tip; focus moves to the question.
          onClosed?.();
        }}
      />
    </div>
  );
}

function StepHead({ step, headingRef, positionId, onlyYou = false }) {
  // The "i" opens as every "i" does (useInfoToggle), and Escape closes open help first.
  const { open: infoOpen, buttonRef: infoButtonRef, panelRef: infoPanelRef, buttonProps: infoProps } = useInfoToggle();
  const { open: nudgeOpen, buttonRef: nudgeButtonRef, panelRef: nudgePanelRef, buttonProps: nudgeProps } = useInfoToggle();
  const nudgeInfoId = useId();
  const [exampleOpen, setExampleOpen] = useState(false);
  const infoId = useId();
  const exampleId = useId();
  useEscapeLayer(exampleOpen, () => setExampleOpen(false));
  const examples = examplesOf(step.example);
  const example = examples.length > 0;
  const Heading = 'h2';
  // The small grey line over the question (the example's eyebrow, Polish 1): the step's own stage name where it has
  // one ("Goal"). The tool's name is in the top row now (NEXT.md 8 Dec 00:00, item 3), so it isn't said twice.
  const eyebrow = step.label || null;

  return (
    <>
      {(eyebrow || step.info) && (
        <div className="ds-guide-label">
          {eyebrow && <span>{eyebrow}</span>}
          {step.info?.explain && <ExplainInfo explain={step.info.explain} helpKey={step.info.helpKey} label="Why we ask" className="ds-guide-i" />}
          {step.info && !step.info.explain && (
            <button
              type="button"
              className="ds-guide-i"
              aria-controls={infoId}
              aria-label="Why we ask"
              ref={infoButtonRef}
              aria-expanded={infoOpen}
              {...infoProps}
            >
              <InfoIcon />
            </button>
          )}
        </div>
      )}
      {step.info && !step.info.explain && <InfoPop id={infoId} open={infoOpen} anchorRef={infoButtonRef} panelRef={infoPanelRef} lines={step.info} />}
      <Heading
        ref={headingRef}
        tabIndex={-1}
        // One kind of heading in focus mode: a 20px DM Sans question (Polish 1,
        // rules 1 and 2). A step that had a short Nekst title keeps its class.
        className={`ds-q ds-guide-question${step.title ? ' ds-guide-title' : ''}`}
        aria-describedby={positionId}
      >
        {/* The eye beside the question it belongs to, wrapped with its last
            word so it is never on its own line (Tim, 5 Nov, 11:09). */}
        {titleWithAside(step.title || step.question, step.eye)}
      </Heading>
      {/* Straight in (17:55 point 1; B361, cycle 30): "Only you see this until you save it." is the first screen's one
          line, straight under the question, before any nudge or See an example. */}
      {onlyYou && <p className="ds-guide-only-you">{ONLY_YOU_LINE}</p>}
      {step.statement && <StatementPanel>{step.statement}</StatementPanel>}
      {step.nudges?.map((line, n) => (
        <p key={line} className="ds-guide-nudge">
          {/* The ⓘ wrapped with the nudge's last word, never on a line of its own (tidy pass item 1). */}
          {endWithIcon(line, step.nudgeInfo && n === step.nudges.length - 1 && (step.nudgeInfo.explain ? (
            <ExplainInfo explain={step.nudgeInfo.explain} helpKey={step.nudgeInfo.helpKey} label={step.nudgeInfo.label} className="ds-guide-i ds-guide-i--end" />
          ) : (
            <button
              type="button"
              className="ds-guide-i ds-guide-i--end"
              aria-controls={nudgeInfoId}
              aria-label={step.nudgeInfo.label}
              ref={nudgeButtonRef}
              aria-expanded={nudgeOpen}
              {...nudgeProps}
            >
              <InfoIcon />
            </button>
          )))}
        </p>
      ))}
      {step.nudgeInfo && !step.nudgeInfo.explain && <InfoPop id={nudgeInfoId} open={nudgeOpen} anchorRef={nudgeButtonRef} panelRef={nudgePanelRef} lines={step.nudgeInfo.text} />}
      {example && (
        <>
          <button
            type="button"
            className="ds-guide-example-link"
            aria-expanded={exampleOpen}
            aria-controls={exampleId}
            onClick={() => setExampleOpen((v) => !v)}
          >
            {exampleOpen ? 'Hide the example' : 'See an example'}
          </button>
          {exampleOpen && (examples.length === 1
            ? <div id={exampleId} className="ds-guide-example">{`For example: ${examples[0]}`}</div>
            : (
              <ul id={exampleId} className="ds-guide-example ds-guide-examples" aria-label="Examples">
                {examples.map((x) => <li key={x}>{x}</li>)}
              </ul>
            ))}
        </>
      )}
      {step.tip && <Tip tip={step.tip} onClosed={() => headingRef.current?.focus({ preventScroll: true })} />}
    </>
  );
}

/**
 * How long a one-tap answer shows as chosen before the tool moves on: the
 * answer shows as chosen the instant it's tapped, then the next screen
 * follows after 150ms (rule 21, Tim, 5 Nov, 15:00: 300ms felt like the
 * tap hadn't registered). The same as --dur-fast.
 */
export const ONE_TAP_MS = 150;

// onEdited: runs when a question opened from the summary has gone back to
// it ("Save my edit", or a one-tap answer): the tool says "Saved" (M9).
export default function GuidedTool({
  open = true,
  layout = 'fullscreen',
  name,
  steps,
  progress = 'steps',
  skipLabel = 'Skip this step',
  finishLabel = 'Finish',
  saveState,
  role,
  draftKey,
  onSkip,
  onClose,
  onFinish,
  onEdited,
  autoFocus = false,
  initialStep,
  skipMoves = true,
  calm = false,
  longName = false,
  onBack,
  browserBack = false,
}) {
  const straightIn = useContext(StraightInContext);
  const scope = useThemeScope();
  const fullscreen = layout === 'fullscreen';
  const saved = draftKey ? readJson(STEP_PREFIX + draftKey, null) : null;
  // initialStep (a step's key) opens the tool on that step, e.g. "Edit
  // this Strategy"; otherwise it carries on where it was left.
  // A change from a summary that was still open when the page went (a
  // refresh, or the tab closed): that same step opens again, with "Save
  // my change" still going straight back to the summary (Tim, 10 Nov,
  // 09:15: nothing is ever lost). It wins over initialStep, which a
  // finished tool uses to open on its summary.
  const [changeLeft] = useState(() => {
    const at = steps.findIndex((s) => s.key === saved?.changing?.step);
    const from = steps.findIndex((s) => s.key === saved?.changing?.from);
    return at >= 0 && from >= 0 && at !== from ? { at, from } : null;
  });
  const [index, setIndex] = useState(() => {
    if (changeLeft) return changeLeft.at;
    const asked = initialStep ? steps.findIndex((s) => s.key === initialStep) : -1;
    // Only a whole step number counts: anything else kept there (a damaged
    // or older draft) opens the first step, never a blank screen.
    const left = Number.isInteger(saved?.index) && saved.index >= 0 ? saved.index : 0;
    return asked >= 0 ? asked : Math.min(left, steps.length - 1);
  });
  // Until the person moves, the step asked for stays the one shown by its
  // key, even when steps arrive before it after the first render (own
  // questions before a finished tool's summary).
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
  // "Change" on a summary (Tim, 5 Nov, 10:41): only that question opens,
  // and moving on from it goes straight back to the summary, with the
  // change shown. The steps in between are never shown again.
  const [returnTo, setReturnTo] = useState(() => (changeLeft ? changeLeft.from : null));
  const [direction, setDirection] = useState('none');
  // The step Next was pressed on while its check still had something to say.
  const [asked, setAsked] = useState(null);
  const rootRef = useRef(null);
  // The progress line's last place ({ at: step index, shown: percent }), so it only ever moves forward (B312).
  const lineAt = useRef(null);
  const scrollRef = useRef(null);
  const headingRef = useRef(null);
  const lastMove = useRef(0);
  const finished = useRef(false);
  const onCloseRef = useRef(onClose);
  const onBackRef = useRef(onBack);
  const positionId = useId();
  // The progress line as last drawn ({ i, width }), so a move on never shows less (NEXT.md 8 Dec 00:35, answer 6).
  const shownLine = useRef(null);
  useEffect(() => {
    onCloseRef.current = onClose;
    onBackRef.current = onBack;
  }, [onClose, onBack]);

  const i = Math.min(index, steps.length - 1);
  const oneTapTimer = useRef(null);
  const indexRef = useRef(i);
  indexRef.current = i;
  const changingRef = useRef(false);
  const backToSummaryRef = useRef(() => {});
  useEffect(() => () => clearTimeout(oneTapTimer.current), []);
  const step = steps[i];
  const last = i === steps.length - 1;
  const shown = fullscreen ? open : true;

  // A tap in the first moment after the tool appears (the second half of
  // a double tap that opened or restarted it) is ignored too.
  useEffect(() => {
    if (shown) lastMove.current = Date.now();
  }, [shown]);

  // Remember where they are (and what they skipped) on the device, and a
  // change from a summary while it is open, by the steps' keys.
  const changingKey = returnTo != null && returnTo !== i && steps[returnTo] ? `${step.key}\n${steps[returnTo].key}` : '';
  useEffect(() => {
    if (!draftKey) return;
    const [at, from] = changingKey.split('\n');
    writeJson(STEP_PREFIX + draftKey, { index: i, skipped: [...skipped], ...(changingKey ? { changing: { step: at, from } } : {}) });
  }, [draftKey, i, skipped, changingKey]);

  // Full screen: the page steps back (pinned, inert), Escape closes the
  // tool once nothing above it is open, and focus returns afterwards.
  useLayoutEffect(() => {
    if (!fullscreen || !open) return undefined;
    const returnTo = openerOf(document.activeElement);
    lockPage();
    const removeLayer = pushLayer(() => closeRef.current());
    return () => {
      removeLayer();
      unlockPage();
      returnFocus(returnTo);
    };
  }, [fullscreen, open]);

  useViewportFit(rootRef, fullscreen && open);
  // The phone bar steps back while a full-screen tool covers it (phoneBar.js),
  // so its measured height (--tabbar-height) no longer lifts toasts over the
  // tool's last answer (the UI tester, 22 Nov: "Draft restored" sat over
  // the Team performance check's "Committed" at 390px).
  useHidePhoneBar(fullscreen && open);
  // Inside a tool the menu goes (rule 21): the frame behind hides its menu and phone header too.
  useFocusMode(fullscreen && open);
  useKeepScroll(scrollRef, shown);

  // A toast never covers the bottom bar's button (the functionality
  // tester, 14 Nov: on a phone "Saved" and "Added to this week" sat on the
  // middle of Next for as long as they showed). Where the button runs
  // under the middle of the screen, toasts rise to 16px above the bar, as
  // M9 draws them on a phone; on a laptop the button is at the right and
  // the toast stays where M9 draws it. Dialogs do the same for their own
  // footers (Dialogs.jsx). A step's own bar (`foot`, M21's "Previous day"
  // and "Next day") is measured as one row: on a phone its buttons share
  // the width, so toasts rise above it there too (the UI tester, 22 Nov).
  useLayoutEffect(() => {
    if (!fullscreen || !open || !shown) return undefined;
    const foot = rootRef.current?.querySelector('.ds-guide-foot');
    // Any control in the foot: a one-tap step has no Next, only Back and Skip this step (Stage D, DG item 1: calm-rules'
    // toast check found a toast over the outside Health Check's foot "Back" at 390).
    const button = foot?.querySelector('.ds-guide-next, .ds-guide-foot-own, button, a[href]');
    if (!foot || !button) return undefined;
    const html = document.documentElement;
    const before = html.style.getPropertyValue('--ds-toast-offset');
    // Polish 1 (Stage B put the foot 32px under the step, not pinned to the screen's foot; Stage C, calm-rules' toast
    // check on the Daily review): a toast at its usual place (32px up, 44px high) that would meet the foot rises to
    // 16px above the foot's top wherever the foot is; a foot well above that place leaves the toast where it is.
    const place = () => {
      const r = foot.getBoundingClientRect();
      const clear = window.innerHeight - r.bottom >= 32 + 44 + 8;
      if (toastReaches(foot) && !clear) html.style.setProperty('--ds-toast-offset', `${Math.max(0, Math.round(window.innerHeight - r.top) - 16)}px`);
      else if (before) html.style.setProperty('--ds-toast-offset', before);
      else html.style.removeProperty('--ds-toast-offset');
    };
    place();
    window.addEventListener('resize', place);
    return () => {
      window.removeEventListener('resize', place);
      if (before) html.style.setProperty('--ds-toast-offset', before);
      else html.style.removeProperty('--ds-toast-offset');
    };
  }, [fullscreen, open, shown, i, returnTo]);

  // Each step: back to the top, and focus on the new question.
  useEffect(() => {
    if (!shown) return;
    if (scrollRef.current) scrollRef.current.scrollTop = 0;
    if (direction !== 'none' || fullscreen || autoFocus) headingRef.current?.focus({ preventScroll: true });
    // Only when the step changes or the tool opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [i, shown]);

  const go = (to, how) => {
    const now = Date.now();
    if (how !== 'jump' && now - lastMove.current < NEXT_GUARD_MS) return;
    const target = Math.max(0, Math.min(steps.length - 1, to));
    if (target === i) return;
    openedOn.current = null;
    lastMove.current = now;
    setDirection(target > i ? 'forward' : 'back');
    setIndex(target);
  };

  // FK7 (cycle 29): the browser's Back steps back one question inside the tool, every answer kept (guideBack.js).
  const goBackRef = useRef(() => {});
  const guideBack = useGuideBack({ enabled: browserBack && shown, deep: i > 0 || (returnTo != null && returnTo !== i), onBack: () => goBackRef.current() });
  const closeRef = useRef(() => {});
  closeRef.current = () => { guideBack.leave(() => onCloseRef.current?.()); };

  // The last button runs onFinish once, however often it is tapped. When
  // onFinish answers false (its save was refused and it said so), the
  // button works again, so a second tap can try once more.
  const finish = () => {
    if (finished.current) return;
    finished.current = true;
    // FK7: the tool's own history entry comes off first, so the page's next move replaces the page's entry as before.
    guideBack.leave(() => Promise.resolve(onFinish?.()).then(
      (ok) => { if (ok === false) { finished.current = false; guideBack.sync(); } },
      () => { finished.current = false; guideBack.sync(); },
    ));
  };

  // Back to the summary the change was made from.
  const backToSummary = () => {
    const to = returnTo;
    setReturnTo(null);
    go(to, 'jump');
  };
  // "Save my edit" (or a one-tap answer changed from the summary) went back
  // to the summary: the tool says so (M9: "Saved").
  const savedEdit = () => {
    backToSummary();
    onEdited?.();
  };

  // A step opened from a summary that has a second part (thenEdit): that
  // part opens next, still as an edit. True when it did.
  const editOn = () => {
    const at = step.thenEdit ? steps.findIndex((s) => s.key === step.thenEdit) : -1;
    if (at < 0 || at === i || at === returnTo) return false;
    go(at, 'jump');
    return true;
  };

  const next = () => {
    if (Date.now() - lastMove.current < NEXT_GUARD_MS) return;
    if (step.check?.()) {
      setAsked(step.key);
      // A step may also show where the answer is still missing (the Health Check's weights: fix list 1's question,
      // Tim, 1 Dec): called only on the press, never as the page draws.
      step.onRefused?.();
      return;
    }
    step.onNext?.();
    if (skipped.has(step.key)) {
      const rest = new Set(skipped);
      rest.delete(step.key);
      setSkipped(rest);
    }
    const onwardKey = step.onward?.();
    const onward = onwardKey ? steps.findIndex((s) => s.key === onwardKey) : -1;
    if (onward >= 0 && onward !== i) {
      setReturnTo(null);
      go(onward, 'jump');
      return;
    }
    if (returnTo != null && returnTo !== i) {
      if (!editOn()) savedEdit();
      return;
    }
    if (last) {
      finish();
      return;
    }
    go(i + 1);
  };

  const skip = () => {
    if (Date.now() - lastMove.current < NEXT_GUARD_MS) return;
    // A step may say for itself (`step.skipMoves`): the First check-in's questions move on
    // while its opening screen's "Do this later" leaves (Stage D, Q2).
    if (!(step.skipMoves ?? skipMoves)) {
      onSkip?.(step.key);
      return;
    }
    setSkipped((s) => new Set(s).add(step.key));
    onSkip?.(step.key);
    if (returnTo != null && returnTo !== i) {
      backToSummary();
      return;
    }
    if (last) {
      finish();
      return;
    }
    go(i + 1);
  };

  if (!shown) return null;

  // Where you are, for the step list and for screen readers.
  const listed = steps.map((s, j) => ({ s, j })).filter(({ s }) => !s.bare);
  const place = step.place && Number.isInteger(step.place.n) && Number.isInteger(step.place.of) ? step.place : null;
  const position = place ? place.n - 1 : listed.findIndex(({ j }) => j === i);
  const countOf = place ? place.of : listed.length;
  // B312 (cycle 28): the line moves forward on every Next and is full on the last step, even when steps appear part-way
  // (the Monthly review's travel follow-ups held it at 64%): a forward move shares what is left of the line among the
  // steps still to come (`lineForward`); with no steps added this is exactly i / (n - 1). A move back shows that step's
  // own place, as before.
  lineAt.current = lineForward(lineAt.current, i, steps.length);
  const stepPercent = Math.round(lineAt.current.shown);
  // One question opened from the summary: the plan is whole, so the bar is full (M9).
  const percent = calm && returnTo != null && returnTo !== i ? 100 : (Number.isFinite(step.percent) ? step.percent : stepPercent);
  // The step's own words (the Health Check's "Project 2 of 7") are said to screen readers with where they are; nothing
  // draws a step count any more (NEXT.md 8 Dec 00:00, item 3).
  const whereWords = typeof step.whereWords === 'string' && step.whereWords ? step.whereWords : null;

  // A titled step (a screen, not a question) has no Skip unless it says so (`skippable`: the Daily review's Log today).
  const skipAllowed = !(step.required || (step.title && !last && !step.skippable) || (last && !step.skippable));
  const previous = steps[i - 1];
  const changing = returnTo != null && returnTo !== i;
  // Back shows on a change from a summary too, even on the first question:
  // it goes back to the summary.
  // On the first step Back shows only where it isn't the same as × (onBack:
  // M7b's email and code screen; Polish 1, rule 21).
  const showBack = changing || (i > 0 && !previous?.bare) || (i === 0 && Boolean(onBack));
  const problem = asked === step.key ? step.check?.() || null : null;
  // A one-answer screen moves on by itself, so it has no Next (rule 21).
  const ownFoot = Object.prototype.hasOwnProperty.call(step, 'foot');
  const hasNext = ownFoot ? Boolean(step.foot) : !(step.oneTap && !last);
  // Skip only where Next would be blocked or isn't there (NEXT.md 8 Dec 00:00, item 3): a one-tap answer (no Next), a
  // step whose check still has something to say (Next won't move on yet), or a quiet word that does another job (the
  // First check-in's "Do this later" leaves the tool). A step that can be left empty has Next alone: it simply moves on.
  const skipFound = stepSkip({
    hasNext,
    blocked: hasNext && !ownFoot && Boolean(step.check?.()),
    leaves: !(step.skipMoves ?? skipMoves),
    allowed: skipAllowed,
  });
  // `step.empty` (the Guided tool frame, NEXT.md 8 Dec 04:25; the Monthly review's commit, cycle 28): () => true while
  // nothing is answered. Then Skip this step stands in Next's place, alone; once something is typed Next stands alone,
  // and a press that still lacks something says so (the step's check).
  const emptyNow = !ownFoot && typeof step.empty === 'function' ? Boolean(step.empty()) : null;
  const nextShown = emptyNow === true ? false : hasNext;
  const showSkip = emptyNow === null ? skipFound.show : emptyNow && skipAllowed;
  const skipWhy = emptyNow === null ? skipFound.why : emptyNow ? 'blocked' : null;
  changingRef.current = changing;
  backToSummaryRef.current = () => { if (!editOn()) savedEdit(); };
  // tool.go(to, { fromSummary: true }) opens one question from a summary
  // (GuidedSummary does this); a step moving itself on (a one-tap answer)
  // then goes back to that summary too.
  const tool = {
    go: (to, opts) => {
      if (opts?.fromSummary) {
        setReturnTo(i);
        go(to, 'jump');
        return;
      }
      if (changing && to > i) {
        backToSummary();
        return;
      }
      go(to, 'jump');
    },
    // A one-tap answer: shown as chosen for a moment, then on (or back to
    // the summary it was changed from). Leaving the step first cancels it.
    next: () => {
      clearTimeout(oneTapTimer.current);
      const from = i;
      oneTapTimer.current = setTimeout(() => {
        if (indexRef.current !== from) return;
        if (changingRef.current) {
          backToSummaryRef.current();
          return;
        }
        // The step's own next place, when it names one (a Health Check
        // goes straight to the next answer still missing).
        const onwardKey = steps[from]?.onward?.();
        const onward = onwardKey ? steps.findIndex((s) => s.key === onwardKey) : -1;
        go(onward >= 0 && onward !== from ? onward : from + 1, 'jump');
      }, ONE_TAP_MS);
    },
    index: i,
    skipped,
    steps,
    headingRef,
  };

  // Where you are: the 2px progress line under the top row, never "Step 2 of 3" (NEXT.md 8 Dec 00:00, item 3). A tool
  // with uneven parts (progress 'percent') fills the line by the step's own percent.
  // Step 1 already shows a short filled start (the example's Plan my day: a third of a step's share; UI tester P15),
  // as ToolFrame's line does (no floor since C7-T14, NEXT.md 8 Dec 17:22 §3.9); each later step adds its share, and the last fills it.
  // The last step is full whichever questions showed (NEXT.md 8 Dec 00:35, answer 6), and a move on (or answers that add
  // steps ahead) never shows less than before: only Back shows an earlier step's share.
  // No 8% floor (C7-T14, NEXT.md 8 Dec 17:22 §3.9): over 27 steps the floor held the line still for three screens, so
  // the start is a third of one step's share and every screen moves it on.
  const firstShare = 100 / Math.max(1, steps.length) / 3;
  const rawWidth = last ? 100 : progress === 'percent' ? percentWidth({ percent, steps: steps.length })
    // From the first share to full in even steps (stepFrame.js's progressWidth).
    // B348 (cycle 30): by the line's own forward share (`lineForward`), so a screen added ahead (the Emotional wash's
    // thought screens, the Monthly review's follow-ups) never holds the line still on the next Next.
    : place ? Math.min(100, firstShare + (position / Math.max(1, countOf - 1)) * (100 - firstShare))
      : Math.min(100, firstShare + (lineAt.current.shown / 100) * (100 - firstShare));
  const before = shownLine.current;
  const lineWidth = before && i >= before.i && direction !== 'back' && rawWidth < before.width ? before.width : rawWidth;
  shownLine.current = { i, width: lineWidth };
  // B386 (cycle 31): a line held where it was while steps were added on the same screen (the team check's list: drawn
  // with no people, then two added) carries on from what it shows, so the next Next moves it on (it held 17, 17).
  if (!last && !place && progress !== 'percent' && lineWidth > rawWidth && lineAt.current?.at === i && firstShare < 100) {
    lineAt.current = { at: i, shown: Math.min(100, ((lineWidth - firstShare) / (100 - firstShare)) * 100) };
  }
  const positionText = `${progressWords(lineWidth)}${whereWords ? `, ${whereWords}` : ''}${step.name ? `: ${step.name}` : ''}`;
  const progressLine = (
    <div
      className="ds-guide-pct"
      role="progressbar"
      aria-valuenow={Math.round(lineWidth)}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuetext={progressWords(lineWidth)}
      aria-label={name ? `${name}: progress` : 'Progress'}
    >
      <span className="ds-guide-pct-track"><span style={{ width: `${lineWidth}%` }} /></span>
    </div>
  );

  // B223: answers on a step that has only just appeared take no press (the guard Next and Back have). Only an answer
  // (an answer box, a radio or tick, a pressed-or-not choice): a box that opens a picker or takes typing is never held.
  const guardAnswer = (e) => {
    if (Date.now() - lastMove.current >= NEXT_GUARD_MS) return;
    const answer = e.target?.closest?.('.ds-answer, [role="radio"], [role="checkbox"], [role="option"], [aria-pressed], input[type="radio"], input[type="checkbox"]');
    // "Another day" looks like an answer but opens the month picker (the commit-day control, cycle 28): never held.
    if (!answer || answer.hasAttribute('aria-haspopup')) return;
    e.preventDefault();
    e.stopPropagation();
  };

  // Back: the step's own place when it names one, the summary an edit came
  // from, the step before, or out of the tool from the first step.
  const goBack = () => {
    const backKey = step.back?.();
    const at = backKey ? steps.findIndex((s) => s.key === backKey) : -1;
    if (at >= 0 && at !== i) {
      // Back to the summary itself ends the edit.
      if (at === returnTo) setReturnTo(null);
      go(at, 'jump');
      return;
    }
    if (changing) backToSummary();
    else if (i === 0) { if (onBackRef.current) onBackRef.current(); else closeRef.current(); }
    else go(i - 1);
  };
  goBackRef.current = goBack;
  // An edit with a second part to come keeps its own word on the button.
  const editHasMore = changing && step.editNext && step.thenEdit
    && steps.some((s, j) => s.key === step.thenEdit && j !== i && j !== returnTo);

  // Back is at the top left, beside the tool's name (rule 29o; NEXT.md 8 Dec 00:00, item 3).
  const backShown = !step.plain && showBack;
  const nextWords = editHasMore ? step.editNext : changing ? 'Save my edit' : (step.nextLabel || (last ? finishLabel : 'Next'));
  // "Skip this step" (rule 21): a tool's older plain "Skip" reads the same.
  const skipWords = ((w) => (w === 'Skip' ? 'Skip this step' : w))(step.skipLabel || skipLabel);
  const footShown = !step.bare && !step.plain && (ownFoot ? Boolean(step.foot) : (hasNext || showSkip || step.footAside));

  // Steps settle in (a fade and an 8px rise, rule 21), forward or back alike.
  const motion = direction === 'none' ? '' : ' ds-guide-page--next';

  const tree = (
    <div
      ref={rootRef}
      className={`ds-guide ds-guide--${layout} ds-guide--focus${calm ? ' ds-guide--calm' : ''}${longName ? ' ds-guide--long-name' : ''}${step.bare ? ' ds-guide--bare' : ''}${step.plain ? ' ds-guide--plain' : ''}${step.className ? ` ${step.className}` : ''}`}
      role={fullscreen ? 'dialog' : 'region'}
      aria-modal={fullscreen ? 'true' : undefined}
      aria-label={name}
      tabIndex={fullscreen ? -1 : undefined}
      onKeyDown={fullscreen ? (e) => trapTab(e, rootRef.current) : undefined}
    >
      {/* Focus mode (Polish 1, rule 21; example-pages-25nov.html "Tool: Plan my
          day"): on a laptop the portal's panel with the menu gone and the
          tool in its middle column; on a phone edge to edge. The whole layer
          scrolls as one page. */}
      <div ref={scrollRef} className="ds-guide-scroll">
        <div className="ds-guide-frame">
          <div className="ds-guide-col">
            <div className={`ds-tool ds-guide-tool${step.wide || step.top || step.noProgress ? ' ds-guide-tool--wide' : ''}`}>
              {step.top && <div className="ds-guide-top">{step.top}</div>}
              {!step.bare && !step.top && (
                // × saves where they are and goes back (rule 21): the tool's onClose does both. Back's place is kept on
                // the first step so the name never moves.
                <ToolTopRow
                  className="ds-guide-bar"
                  name={name}
                  onBack={backShown ? goBack : undefined}
                  backSlot={steps.length > 1 && !step.plain}
                  onClose={() => closeRef.current()}
                  aside={(
                    <span className="ds-guide-where">
                      {/* Straight in from a standing link (17:55): a calm "Step 3 of 8" for screen sharing, never Saved. */}
                      {!step.plain && straightIn && !last && <span className="ds-guide-count">{whereWords || stepCountWords(position + 1, countOf)}</span>}
                      {!step.plain && !straightIn && <SaveStatus state={saveState} />}
                      {/* A plain step's own corner (Sleep wind down's "4:54 left"; NEXT-BREATHE-TOOLS.md point 7). */}
                      {step.plain && step.where}
                    </span>
                  )}
                />
              )}
              {/* A summary that ends a tool of several steps shows the line full, whichever questions came before it
                  (NEXT.md 8 Dec 00:35, answer 6); a results page of its own (`top`) and a one-page tool keep none. */}
              {!step.bare && !step.plain && (!step.noProgress || (last && steps.length > 1)) && !step.top && progressLine}
              {/* The tool's title is the page's one level-1 heading (follow-up 7, part 4; the design check's one-h1),
                  for screen readers only, so nothing drawn changes: the question under it stays the h2, and the eyebrow
                  that repeats the name is hidden from them (StepHead). */}
              {fullscreen && name && <h1 className="ds-sr ds-guide-h1">{name}</h1>}
              {/* Said once for screen readers; the line itself names a percent. */}
              {!step.plain && <span id={positionId} className="ds-sr">{step.noProgress || step.top ? name : positionText}</span>}
              {/* B223 (cycle 25, NEXT.md 9 Dec 09:22 call 1): a press on the new step's answers within NEXT_GUARD_MS of a
                  move is ignored, as Next and Back are, so the second half of a double tap on Next never answers the
                  next one-tap screen (iOS and Typeform ignore a tap on a screen that has only just appeared). */}
              <div key={step.key} className={`ds-guide-page${motion}`} onClickCapture={guardAnswer} data-guard-ms={NEXT_GUARD_MS}>
                {step.bare || step.plain ? (
                  step.render(tool)
                ) : (
                  <>
                    <StepHead step={step} headingRef={headingRef} positionId={positionId} onlyYou={straightIn && position === 0} />
                    <div className="ds-guide-body">{step.render(tool)}</div>
                    {/* Never a greyed-out button: a calm line says what is needed (M9). */}
                    {problem && (
                      <div className="ds-error ds-guide-problem" role="alert">
                        <span className="ds-error-mark" aria-hidden="true">!</span>
                        <span>{problem}</span>
                      </div>
                    )}
                  </>
                )}
              </div>
              {/* The foot (rule 21): Next, and Skip only where Next would be blocked or isn't there, in one row on a
                  laptop, stacked and centred on a phone (rule 11). Back is at the top. */}
              {footShown && (
                <div className={`ds-tool-foot ds-guide-foot${nextShown ? '' : ' ds-guide-foot--quiet'}`}>
                  {ownFoot ? (step.foot && <div className="ds-guide-foot-own">{step.foot}</div>) : (
                    nextShown && (
                      <button type="button" className="ds-btn ds-btn--primary ds-guide-next" onClick={next}>
                        {nextWords}
                      </button>
                    )
                  )}
                  {!ownFoot && showSkip && !step.footAside && (
                    <button type="button" className="ds-more ds-more--bare ds-tool-skip ds-guide-skip" data-skip={skipWhy} onClick={skip}>{skipWords}</button>
                  )}
                  {!ownFoot && step.footAside && <div className="ds-guide-foot-aside">{step.footAside}</div>}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );

  if (!fullscreen) return tree;
  return createPortal(
    <div className="ui-root ds-portal" {...themeProps(scope)}>{tree}</div>,
    document.body,
  );
}

// The editable summary at the end: every answer on one page, each with a
// way to change it (M6). Skipped answers show "Not yet", to fill in later.
//
// For the daily tools (M5 srow), a row can also have:
//   value: an array, one line each (the day's to-dos, numbered);
//   sub:   a grey line under the value ("If it happens: …");
//   good:  a mint line under the value ("Plus 1 unplanned win.");
//   step:  null for a row that can't be changed here.
// emptyWord: "Skipped" (M5) instead of "Not yet"; the action then reads
// "Add" for an empty row (M5: "Skipped" with an Add link).
//
// stacked (M9's "Your plan", Tim, 13 Nov): each row is one button, the
// small grey label over its answer and "Edit" at the right; the whole row
// opens that one question. A row then has
//   lines: [{ text, sub, good }]  one paragraph each; `sub` is the small
//          line under it ("It’s in this week’s sprint."), mint when `good`.
export function GuidedSummary({ rows, onChange, emptyWord = 'Not yet', addWhenEmpty = false, stacked = false }) {
  if (stacked) {
    return (
      <div className="ds-guide-plan">
        {rows.map((row) => {
          const open = () => onChange(row.step, { fromSummary: true });
          return (
            // A row, not a control (Polish 1: its two lines are a name and its value):
            // tapping anywhere on it opens that question, and its "Edit" is the button.
            // eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions
            <div key={row.key || row.label} className="ds-guide-plan-row" onClick={open}>
              <span className="ds-guide-plan-value">
                <span className="ds-guide-plan-label">{row.label}</span>
                {(row.lines || []).map((line, j) => (
                  // The lines have no ids of their own; their order is their identity.
                  // eslint-disable-next-line react/no-array-index-key
                  <span key={j} className="ds-guide-plan-line">
                    {line.text}
                    {line.sub && <small className={line.good ? 'ds-guide-plan-good' : undefined}>{line.sub}</small>}
                  </span>
                ))}
              </span>
              <button
                type="button"
                className="ds-guide-plan-edit"
                aria-label={`Edit ${(typeof row.editName === 'string' && row.editName.trim()) || inSentence(row.label)}`}
                onClick={(e) => { e.stopPropagation(); open(); }}
              >
                Edit
              </button>
            </div>
          );
        })}
      </div>
    );
  }
  return (
    <div className="ds-guide-summary">
      {rows.map((row) => {
        const lines = Array.isArray(row.value) ? row.value.filter(Boolean) : null;
        const has = lines ? lines.length > 0 : Boolean(row.value);
        // "Edit", never "Change" (Tim, 11 Nov, 12:59); a screen reader hears "Edit how it went".
        const action = has || !addWhenEmpty ? 'Edit' : 'Add';
        return (
          <div key={row.label} className="ds-guide-summary-row">
            <span className="ds-guide-summary-label">{row.label}</span>
            <span className={`ds-guide-summary-value${has ? '' : ' ds-guide-summary-value--empty'}`}>
              {!has && emptyWord}
              {has && (lines
                ? lines.map((line, j) => <span key={j} className="ds-guide-summary-line">{line}</span>)
                : row.value)}
              {has && row.sub && <span className="ds-guide-summary-sub">{row.sub}</span>}
              {has && row.good && <span className="ds-guide-summary-good">{row.good}</span>}
            </span>
            {row.step != null ? (
              <button
                type="button"
                className="ds-guide-summary-change"
                aria-label={`${action} ${(typeof row.editName === 'string' && row.editName.trim()) || inSentence(row.label)}`.trim()}
                onClick={() => onChange(row.step, { fromSummary: true })}
              >
                {action}
              </button>
            ) : <span />}
          </div>
        );
      })}
    </div>
  );
}

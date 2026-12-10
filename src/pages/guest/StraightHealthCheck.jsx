import { useCallback, useEffect, useRef, useState } from 'react';
import { Button } from '../../components/design/Button';
import { Card } from '../../components/design/Blocks';
import PdfPanel from '../../components/design/PdfPanel';
import TextField from '../../components/design/TextField';
import { ErrorMessage } from '../../components/design/Status';
import TitleIcons from '../../components/design/TitleIcons';
import { titleWithAside } from '../../components/design/keepWords';
import { useToast } from '../../components/design/toastContext';
import { ONLY_YOU_LINE, StraightInContext } from '../../components/design/straightIn';
import { HealthCheckEye, HealthCheckResults, HealthCheckTool } from '../healthCheck';
import { emptyDraft, draftFromData, dataFromDraft } from '../alignment/alignmentFlow';
import { at, firstGap } from '../../health-check/flow';
import OutsideFrame from '../../health-check/OutsideFrame';
import { healthCheckCoachLine } from '../../lib/guest/rules';
import { sharingLine } from '../../lib/guest/sharing';
import { getLocalDateKey } from '../../lib/dateFormatter';
import { loadWithReload } from '../../lib/loadWithReload';
import { accountOfferFor, forgetCopy, keepCopy, offersAccount, saveProblem } from '../../lib/guest/straightIn';
import TextBox from '../../components/design/TextBox';
import CommitDay from '../toolFocus/CommitDay';
import { clockText } from '../../components/design/clockTimes';
import { dayKeyWords, getAppDay } from '../../lib/time';
import { NEXT_STEP_LABEL, NEXT_STEP_MAX, cleanNextStep, nextStepWhen } from '../../lib/guest/hcNextStep';
import '../../health-check/outside.css';

// The outside Strategic Alignment Health Check straight in from a coach's standing link (NEXT.md 9 Dec 17:55, point 1;
// migration 186). StraightIn.jsx hands over here once the link says it opens the Health Check.
//
//   the questions   the first question at once: no welcome page, no email and no access code. The shared guided screens
//                   (HealthCheckTool, the outside's look), "Only you see this until you save it." under the first, a calm
//                   "Step 1 of 4" (or "Project 2 of 7") for screen sharing. Kept only in this browser (7 days) until saved.
//   the results     the outside page's results (health-check.md rules 8 to 10): the title with the eye, Download my PDF,
//                   the cards with their Edits, then Keep your results: "Email me a link to come back to this" (email
//                   only) and Delete. The eye chooses who sees it once saved (rule 12: You and Tim by default); Save
//                   emails a one-time link back with the results PDF (rule 22), and, while shared, the coach's results
//                   email, once (api/_toolReturn.js; the live site only, a stand-in writes its sent file).
//
// Screen-share rules (17:55 point 4): one tab (the crosshair links nowhere, the PDF is the shared side panel), nothing on
// screen but the Health Check.

const TITLE = 'Strategic Alignment Health Check';
const SAVE_HELP = 'Saved.';

export default function StraightHealthCheck({ token, copyId, kept, coachName, local, rpc, askToSend, onSignIn, onCreate }) {
  const toast = useToast();
  const [draft, setDraft] = useState(() => (kept?.plan ? draftFromData(kept.plan) : emptyDraft()));
  const [reached, setReached] = useState(() => kept?.reached === true);
  const [phase, setPhase] = useState(() => {
    if (kept?.phase === 'saved' || kept?.phase === 'end') return kept?.plan && !firstGap(draftFromData(kept.plan)) ? kept.phase : 'tool';
    return 'tool';
  });
  const [saved, setSaved] = useState(() => kept?.phase === 'saved');
  const [view, setView] = useState(kept?.view || null);
  const [email, setEmail] = useState(kept?.email || '');
  const [shared, setShared] = useState(() => kept?.shared !== false);
  const [account, setAccount] = useState(() => kept?.account === true);
  const [sent, setSent] = useState(false);
  const [edit, setEdit] = useState(null);
  const [toolN, setToolN] = useState(0);
  const [panel, setPanel] = useState(null);
  const [sort, setSort] = useState('att');
  const [problem, setProblem] = useState(null);
  // "One small next step" (NEXT.md 10 Dec 00:22 answer 6): optional, with the one day control and an optional time; kept
  // with the saved results (form_data.nextStep), filed as a to-do only once claimed into an account (191), and in the
  // PDF while unsaved.
  const [nextStep, setNextStep] = useState(() => cleanNextStep(kept?.nextStep || kept?.plan?.nextStep));
  const nextRef = useRef(nextStep);
  nextRef.current = nextStep;
  const busy = useRef(false);
  const boxRef = useRef(null);
  const headingRef = useRef(null);
  const draftRef = useRef(draft);
  draftRef.current = draft;

  useEffect(() => { document.title = TITLE; }, []);
  // Kept only in this browser as it changes (7 days, then StraightIn's purgeOld deletes it).
  useEffect(() => {
    if (phase === 'deleted') return;
    keepCopy(local, copyId, {
      tool: 'health-check', plan: dataFromDraft(draft), phase: phase === 'tool' || phase === 'closed' ? (saved ? 'saved' : reached ? 'end' : 'tool') : phase,
      view, email, shared, reached, account, nextStep,
    });
  }, [draft, phase, saved, view, email, shared, reached, account, copyId, local, nextStep]);
  useEffect(() => { if (phase === 'end' || phase === 'saved') headingRef.current?.focus({ preventScroll: true }); }, [phase]);

  const onDraft = useCallback((fn) => {
    setDraft((d) => (typeof fn === 'function' ? fn(d) : fn));
    // A change after saving is saved again with the same key (Save updates the same work).
    setPhase((p) => (p === 'saved' ? 'end' : p));
  }, []);
  // A change to the next step after saving is saved again with the same key, as the answers are.
  const onNextStep = (patch) => {
    setNextStep((s) => cleanNextStep({ ...s, ...patch }));
    setPhase((p) => (p === 'saved' ? 'end' : p));
  };
  const onResults = useCallback(() => {
    setReached(true);
    setEdit(null);
    setPhase(saved ? 'saved' : 'end');
    window.scrollTo(0, 0);
  }, [saved]);
  const openEdit = (what) => {
    setEdit(what);
    setToolN((n) => n + 1);
    setPhase('tool');
  };

  // The eye (rule 12): before saving it chooses who sees it once saved; after, it switches at once.
  const onShare = async (next) => {
    setShared(next);
    if (!view) return;
    try {
      const r = await rpc('tool_link_set_sharing', { p_view: view, p_shared: next });
      if (!r?.ok) throw new Error('gone');
      toast.show('Saved');
      if (r.tell) await askToSend({ kind: 'coach', view });
    } catch {
      toast.error('That didn’t save. Check your connection and try again.');
    }
  };

  const save = async (e) => {
    e?.preventDefault();
    if (busy.current) return; // one request per press
    if (!String(email).trim()) { setProblem('Type your email to carry on.'); boxRef.current?.focus(); return; }
    busy.current = true;
    setProblem(null);
    try {
      const d = draftRef.current;
      const data = dataFromDraft({ ...d, completedAt: d.completedAt || new Date().toISOString() });
      const step = cleanNextStep(nextRef.current);
      const r = await rpc('tool_link_save', {
        p_token: token, p_email: email, p_title: d.objective.trim().slice(0, 300) || TITLE, p_form: step.text ? { ...data, nextStep: step } : data, p_view: view, p_shared: shared,
      });
      if (!r?.ok) { setProblem(saveProblem(r?.error)); return; }
      setDraft((x) => ({ ...x, completedAt: data.completedAt }));
      setView(r.view);
      setAccount(r.has_account === true);
      setSent(await askToSend({ kind: 'return', view: r.view }));
      setSaved(true);
      setPhase('saved');
    } catch {
      setProblem(saveProblem(null));
    } finally {
      busy.current = false;
    }
  };
  const remove = async () => {
    if (busy.current) return;
    busy.current = true;
    try {
      if (view) await rpc('tool_link_delete', { p_view: view });
      forgetCopy(local, copyId);
      setPhase('deleted');
      toast.show('Deleted');
    } catch {
      setProblem('That didn’t delete. Check your connection and try again.');
    } finally {
      busy.current = false;
    }
  };
  const pdfDocument = async () => {
    const { healthCheckPdf } = await loadWithReload(() => import('../../lib/pdf/docs/healthCheck'));
    // Unsaved into an account, the next step goes in the PDF so it isn't lost (00:22 answer 6).
    const step = cleanNextStep(nextRef.current);
    const when = nextStepWhen(step, { dayWords: (k) => dayKeyWords(k, { year: true, today: getAppDay() }), clock: clockText });
    return healthCheckPdf({ draft: draftRef.current, completedAt: draftRef.current.completedAt || null, updatedAt: null, organisation: null, nextStep: step.text ? { text: step.text, when } : null });
  };

  if (phase === 'deleted') {
    return (
      <div className="ui-root">
        <OutsideFrame width="book">
          <h1 className="hc-out-q" role="status">Your answers have been deleted.</h1>
          <p className="hc-out-lead">You can close this page now.</p>
        </OutsideFrame>
      </div>
    );
  }

  if (phase === 'closed') {
    return (
      <div className="ui-root">
        <OutsideFrame width="book">
          <h1 className="hc-out-q">{TITLE}</h1>
          <p className="hc-out-lead">Your answers are kept in this browser for 7 days.</p>
          <Button variant="primary" className="hc-out-big" onClick={() => { setToolN((n) => n + 1); setPhase('tool'); }}>Carry on</Button>
        </OutsideFrame>
      </div>
    );
  }

  if (phase === 'tool') {
    const gap = firstGap(draft);
    return (
      <div className="ui-root">
        <StraightInContext.Provider value>
          <HealthCheckTool
            key={toolN}
            draft={draft}
            onDraft={onDraft}
            reached={reached}
            initialStep={edit ? undefined : (gap || (reached ? at('results') : at('objective')))}
            eye={<HealthCheckEye coachName={coachName} />}
            asOf={getLocalDateKey()}
            onResults={onResults}
            onEdited={() => {}}
            editOn={edit}
            toolClass="hc-out-tool"
            onClose={() => setPhase('closed')}
          />
        </StraightInContext.Provider>
      </div>
    );
  }

  // The results, then Keep your results.
  const isSaved = phase === 'saved';
  const coachLine = isSaved ? healthCheckCoachLine(coachName, shared) : null;
  return (
    <div className="ui-root">
      <OutsideFrame className="hc-out--results">
        <div className="hc-out-open">
          <h1 ref={headingRef} tabIndex={-1} className="hc-out-t1">
            {titleWithAside(TITLE, <TitleIcons><HealthCheckEye coachName={coachName} shared={shared} onShare={onShare} /></TitleIcons>)}
          </h1>
          {!isSaved && <p className="hc-out-coach">{ONLY_YOU_LINE}</p>}
          {coachLine && <p className="hc-out-coach">{coachLine}</p>}
          <div className="hc-out-act"><Button variant="primary" onClick={() => setPanel('pdf')}>Download my PDF</Button></div>
        </div>
        <HealthCheckResults
          draft={draft}
          asOf={getLocalDateKey()}
          sort={sort}
          onSort={setSort}
          onLine={(line) => onDraft((d) => ({ ...d, importantLine: line }))}
          onEdit={openEdit}
          onEditProject={(id) => openEdit({ project: id })}
        />
        <Card className="hc-card hc-straight-next" data-part="hc-next-step">
          <div className="ds-card-head hc-chead"><h2 className="ds-label" id="hc-next-step-label">{NEXT_STEP_LABEL}</h2></div>
          <div className="hc-out-kp d6-when">
            <TextBox lines="one" ariaLabel={NEXT_STEP_LABEL} maxLength={NEXT_STEP_MAX} value={nextStep.text} onChange={(text) => onNextStep({ text })} placeholder="e.g. A next step, starting with a verb" />
            <CommitDay date={nextStep.on} onDate={(on) => onNextStep({ on })} time={nextStep.time} onTime={(time) => onNextStep({ time })} today={getAppDay()} />
          </div>
        </Card>
        <Card className="hc-card hc-out-keep hc-straight-keep">
          <div className="ds-card-head hc-chead"><h2 className="ds-label">Keep your results</h2></div>
          {isSaved ? (
            <div className="hc-out-kp" role="status">
              <p>{sent ? `A link to come back to this is on its way to ${email}.` : SAVE_HELP}</p>
              {account && <Button variant="text" onClick={onSignIn}>Sign in to keep it with your other work</Button>}
            </div>
          ) : null}
          {/* B446: saved with no account yet: the outside Health Check's own offer, the email carried over. */}
          {offersAccount({ saved: isSaved, account }) ? (
            <div className="hc-out-kp">
              <p className="hc-out-kp-line">{accountOfferFor('health-check').line}</p>
              <p className="hc-out-kp-sub">{accountOfferFor('health-check').sub}</p>
              <Button variant="outline" onClick={() => onCreate?.(email)}>Create my free account</Button>
            </div>
          ) : null}
          {isSaved ? null : (
            <form className="hc-out-kp" onSubmit={save} noValidate>
              <TextField
                ref={boxRef}
                className="hc-out-field"
                label="Your email"
                type="email"
                autoComplete="email"
                inputMode="email"
                value={email}
                onChange={(ev) => { setEmail(ev.target.value); if (problem) setProblem(null); }}
              />
              {problem && <ErrorMessage className="hc-keep-mistake">{problem}</ErrorMessage>}
              <Button variant="outline" type="submit">Email me a link to come back to this</Button>
              <p className="hc-keep-note">{sharingLine(coachName, shared)}</p>
            </form>
          )}
          <div className="hc-out-kp hc-straight-delete">
            <Button variant="text" onClick={remove}>Delete</Button>
          </div>
        </Card>
      </OutsideFrame>
      <PdfPanel open={panel === 'pdf'} onClose={() => setPanel(null)} getDocument={pdfDocument} />
    </div>
  );
}

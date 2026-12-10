import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import {
  Button,
  CalmCard,
  CoachContext,
  ErrorMessage,
  GuestFrame,
  GuestTitle,
  PdfDownload,
  StraightInContext,
  TextField,
  useToast,
} from '../../components/design';
import { supabase } from '../../lib/supabase';
import { apiFetch } from '../../lib/readShare';
import { newId } from '../../lib/syncQueue';
import { PORTAL_NAME } from '../../lib/navigation';
import { clockText } from '../../components/design/clockTimes';
import { TOOL_NAME, emptyPlan, planFrom, planTitle, savedForm, stepLines, tidyPlan } from '../../lib/getUnstuck/model';
import {
  TOOL_NAME as FEEDBACK_NAME, emptyFeedback, feedbackForm, feedbackFrom, feedbackTitle, scriptCopyText, tidyFeedback, whenLine,
} from '../../lib/feedback/model';
import {
  TOOL_NAME as PREP_NAME, emptyPrep, prepForm, prepFrom, prepTitle, tidyPrep,
} from '../../lib/prepareConversation/model';
import {
  CREATE_ACCOUNT_HASH, KEEP_PREFIX, TAB_PREFIX, accountOfferFor, forgetCopy, keepCopy, newCopyId, offersAccount, purgeOld, readCopy, saveProblem,
  signUpWith, standInSendUrl, tabCopyId, tokenOf,
} from '../../lib/guest/straightIn';
import { loadWithReload } from '../../lib/loadWithReload';
import { draftFromData, dataFromDraft } from '../alignment/alignmentFlow';
import GetUnstuckTool from '../getUnstuck/GetUnstuckTool';
import GuestFeedbackTool from './GuestFeedbackTool';
import { CopyAll } from './GuestCoach';
import PrepareConversationTool from '../prepareConversation/PrepareConversationTool';
import '../performance/performance.css';

// Tools open straight in from one link (NEXT.md 9 Dec 17:55, Tim's Need; migration 175).
//
//   /t/<token>       a coach's standing link: the tool's first question at once, no sign-in, no code, no email. Each
//                    opening is a fresh private copy kept only in this browser (7 days, then deleted); a reload keeps
//                    this tab's copy. The first question says "Only you see this until you save it.", and the frame
//                    shows a calm "Step 3 of 8" (StraightInContext).
//   end              the tool's own end, then "Email me a link to come back to this" (email only), the PDF and Delete.
//                    Saving keeps the work for the person and the coach (tool_link_save) and emails a one-time link
//                    back (from the live site only; a stand-in records it). An email with an account gets "Sign in to
//                    keep it with your other work", and it moves in on sign-in (tool_link_claim).
//   /t/back/<token>  the emailed one-time link: opens the saved work once in any browser and hands it a key of its
//                    own; a used link offers a new one, sent only to the email on file.
//
// Made to be screen-shared: one tab, no pop-ups, new windows or browser dialogs, nothing but the tool on screen.

const ADAPTERS = {
  grow: { name: TOOL_NAME, empty: emptyPlan, tidy: (p) => tidyPlan(p, newId), fromForm: (f) => planFrom(f, newId), toForm: savedForm, title: planTitle },
  'give-feedback': { name: FEEDBACK_NAME, empty: emptyFeedback, tidy: tidyFeedback, fromForm: feedbackFrom, toForm: feedbackForm, title: feedbackTitle },
  'prepare-conversation': { name: PREP_NAME, empty: emptyPrep, tidy: (p) => tidyPrep(p, newId), fromForm: (f) => prepFrom(f, newId), toForm: prepForm, title: prepTitle },
};
// The Health Check (186) runs its own page (StraightHealthCheck.jsx); its adapter is for the emailed link's way back in.
const HEALTH_CHECK = { name: 'Strategic Alignment Health Check', own: true, fromForm: (f) => dataFromDraft(draftFromData(f || {})) };
ADAPTERS['health-check'] = HEALTH_CHECK;
const StraightHealthCheck = lazy(() => loadWithReload(() => import('./StraightHealthCheck')));
/* global __CLARITY_LIVE__ */
const LIVE = typeof __CLARITY_LIVE__ !== 'undefined' && __CLARITY_LIVE__ === true;
const adapterOf = (tool) => (typeof tool === 'string' && Object.hasOwn(ADAPTERS, tool) ? ADAPTERS[tool] : null);
const local = () => { try { return window.localStorage; } catch { return null; } };
const session = () => { try { return window.sessionStorage; } catch { return null; } };

async function rpc(name, args) {
  const { data, error } = await supabase.rpc(name, args);
  if (error) throw error;
  return data;
}
// The server sends the queued email from the live site only; elsewhere it answers { sent: false }.
// Off the live site with no /api, on a local stand-in, the stand-in's copy of the server's code writes the emails to its
// sent file (186; standInSendUrl), so a suite can follow the link.
async function askToSend(body) {
  try {
    let r = await apiFetch('/api/guest-copy', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const local = standInSendUrl({ status: r.status, live: LIVE, base: import.meta.env?.VITE_SUPABASE_URL });
    if (local) r = await globalThis.fetch(local, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    if (!r.ok) return false;
    const j = await r.json().catch(() => null);
    return j?.sent === true;
  } catch {
    return false;
  }
}

export default function StraightIn() {
  const { token: raw } = useParams();
  const back = useLocation().pathname.startsWith('/t/back/');
  const token = tokenOf(raw);
  useEffect(() => { purgeOld(local()); }, []);
  if (!token) return <Message title={PORTAL_NAME} line="This link isn’t working. Ask your coach for a new one." />;
  return back ? <ComeBack key={token} token={token} /> : <OpenTool key={token} token={token} />;
}

function Message({ title, line, children = null }) {
  useEffect(() => { document.title = `${title}, ${PORTAL_NAME}`; }, [title]);
  return (
    <div className="ui-root">
      <GuestFrame message>
        <h1 className="ds-guest-question">{title}</h1>
        {line && <p className="ds-guest-sub" role="status">{line}</p>}
        {children && <div className="ds-guest-save-go">{children}</div>}
      </GuestFrame>
    </div>
  );
}

// The emailed one-time link: opened once, the saved work becomes this browser's own copy, then the standing link's
// page shows it (the one-time address leaves the address bar).
function ComeBack({ token }) {
  const navigate = useNavigate();
  // B446: the return email's "Create my free account" (CREATE_ACCOUNT_HASH) goes on to Create my account.
  const toAccount = useLocation().hash === CREATE_ACCOUNT_HASH;
  const [state, setState] = useState('opening'); // opening | used | sent | asked | problem
  const asked = useRef(false);
  useEffect(() => {
    let live = true;
    rpc('tool_link_return', { p_token: token }).then((r) => {
      if (!live) return;
      const a = adapterOf(r?.tool);
      if (!r?.ok || !a || !tokenOf(r.token)) {
        // A used link from the email's Create my free account still goes there, without the email (never a dead end).
        if (r?.error === 'used' && toAccount) { navigate('/auth/sign-up', { replace: true }); return; }
        setState(r?.error === 'used' ? 'used' : 'problem');
        return;
      }
      const copyId = newCopyId();
      keepCopy(local(), copyId, {
        tool: r.tool, plan: a.fromForm(r.form_data || {}), phase: 'saved', view: r.view, email: r.email || '', account: r.has_account === true,
        shared: r.shared !== false, reached: true,
      });
      try { session()?.setItem(TAB_PREFIX + r.token, copyId); } catch { /* this load only */ }
      if (toAccount && r.has_account !== true) { navigate('/auth/sign-up', { replace: true, state: signUpWith(r.email) }); return; }
      navigate(`/t/${r.token}`, { replace: true });
    }).catch(() => { if (live) setState('problem'); });
    return () => { live = false; };
  }, [token, navigate, toAccount]);
  const sendNew = async () => {
    if (asked.current) return; // one request per press
    asked.current = true;
    try {
      const r = await rpc('tool_link_send_new', { p_token: token });
      if (!r?.ok) { setState('problem'); return; }
      setState((await askToSend({ kind: 'return-used', token })) ? 'sent' : 'asked');
    } catch {
      asked.current = false;
      setState('problem');
    }
  };
  if (state === 'opening') return <Message title="Opening your saved work" line={null} />;
  if (state === 'used') {
    return (
      <Message title="This link has already been used" line="Each link opens your saved work once.">
        <Button variant="primary" onClick={sendNew}>Email me a new link</Button>
      </Message>
    );
  }
  if (state === 'sent') return <Message title="A new link is on its way" line="It goes to the email you saved with." />;
  if (state === 'asked') return <Message title="Saved" line="Your new link is ready to send to the email you saved with." />;
  return <Message title="This link isn’t working" line="Ask your coach for a new one." />;
}

function OpenTool({ token }) {
  const toast = useToast();
  const navigate = useNavigate();
  const [copyId] = useState(() => tabCopyId(token, session()));
  const [kept] = useState(() => readCopy(local(), copyId));
  const [info, setInfo] = useState(null); // { tool, coachName } | { bad: true }
  const [plan, setPlan] = useState(null);
  const [phase, setPhase] = useState(kept?.phase || 'tool'); // tool | end | saved | closed | deleted
  const [view, setView] = useState(kept?.view || null);
  const [email, setEmail] = useState(kept?.email || '');
  const [account, setAccount] = useState(false);
  const [sent, setSent] = useState(false);
  const planRef = useRef(null);
  planRef.current = plan;

  useEffect(() => {
    let live = true;
    rpc('tool_link_info', { p_token: token }).then((r) => {
      if (!live) return;
      const a = adapterOf(r?.tool);
      if (!r?.ok || !a) { setInfo({ bad: true }); return; }
      setInfo({ tool: r.tool, coachName: String(r.coach_name || '').trim() });
      if (a.own) return; // the Health Check keeps its own answers (StraightHealthCheck)
      setPlan(kept && kept.tool === r.tool && kept.plan ? a.tidy(kept.plan) : a.empty());
    }).catch(() => { if (live) setInfo({ bad: true, offline: true }); });
    return () => { live = false; };
  }, [token, kept]);

  const a = adapterOf(info?.tool);
  useEffect(() => { if (a) document.title = `${a.name}, ${PORTAL_NAME}`; }, [a]);
  // The copy is kept in this browser only, as it changes (7 days, then purgeOld deletes it).
  useEffect(() => {
    if (!info?.tool || !plan || phase === 'deleted') return;
    keepCopy(local(), copyId, { tool: info.tool, plan, phase: phase === 'closed' ? 'tool' : phase, view, email });
  }, [info, plan, phase, view, email, copyId]);

  const onPlan = useCallback((fn) => setPlan((p) => fn(p)), []);
  const noShare = useCallback(() => undefined, []);

  if (!info) return <Message title="Opening" line={null} />;
  if (info.bad) {
    return info.offline
      ? <Message title="This page needs a connection" line="Check your connection, then open the link again." />
      : <Message title="This link isn’t working" line="Ask your coach for a new one." />;
  }
  if (a.own) {
    return (
      <Suspense fallback={<Message title={a.name} line={null} />}>
        <StraightHealthCheck
          token={token}
          copyId={copyId}
          kept={kept && kept.tool === info.tool ? kept : null}
          coachName={info.coachName}
          local={local()}
          rpc={rpc}
          askToSend={askToSend}
          onSignIn={() => navigate('/auth/login')}
          onCreate={(saved) => navigate('/auth/sign-up', { state: signUpWith(saved) })}
        />
      </Suspense>
    );
  }
  if (!plan) return <Message title={a.name} line={null} />;

  const finished = () => { setPhase('end'); return true; };
  const closed = () => { setPhase('closed'); };
  const tool = info.tool;
  const toolProps = {
    plan, onPlan, coachName: info.coachName, draftKey: `straight-${copyId}`, onShare: noShare,
    onClose: closed, onFinish: finished, onEdited: () => setPhase('end'),
    initialStep: phase === 'tool' && (kept?.phase === 'end' || kept?.phase === 'saved') ? 'sum' : undefined,
  };

  if (phase === 'tool') {
    return (
      <div className="ui-root plan-builder-wait">
        <StraightInContext.Provider value>
          <CoachContext.Provider value={null}>
            {tool === 'grow' && <GetUnstuckTool guest {...toolProps} />}
            {tool === 'give-feedback' && <GuestFeedbackTool {...toolProps} />}
            {tool === 'prepare-conversation' && <PrepareConversationTool guest {...toolProps} />}
          </CoachContext.Provider>
        </StraightInContext.Provider>
      </div>
    );
  }

  if (phase === 'closed') {
    return (
      <Message title={a.name} line="Your answers are kept in this browser for 7 days.">
        <Button variant="primary" onClick={() => setPhase('tool')}>Carry on</Button>
      </Message>
    );
  }

  if (phase === 'deleted') return <Message title="Your answers have been deleted." line="You can close this page now." />;

  return (
    <SaveEnd
      tool={tool}
      adapter={a}
      plan={plan}
      token={token}
      view={view}
      email={email}
      saved={phase === 'saved'}
      sent={sent}
      account={account || kept?.account === true}
      onEmail={setEmail}
      onEdit={() => setPhase('tool')}
      onSaved={(r, wasSent) => { setView(r.view); setAccount(r.has_account === true); setSent(wasSent); setPhase('saved'); }}
      onDeleted={() => { forgetCopy(local(), copyId); setPhase('deleted'); toast.show('Deleted'); }}
      onSignIn={() => navigate('/auth/login')}
      onCreate={() => navigate('/auth/sign-up', { state: signUpWith(email) })}
    />
  );
}

// The last screen: the tool's own end, then Save (email only), the PDF and Delete.
function SaveEnd({ tool, adapter, plan, token, view, email, saved, sent, account, onEmail, onEdit, onSaved, onDeleted, onSignIn, onCreate }) {
  const [problem, setProblem] = useState(null);
  const busy = useRef(false);
  const boxRef = useRef(null);
  const lines = useMemo(() => {
    if (tool === 'grow') return stepLines(plan, { clock: clockText }).map((s) => [s.text, s.when].filter(Boolean).join(', '));
    if (tool === 'give-feedback') return [whenLine(plan)].filter(Boolean);
    const p = tidyPrep(plan);
    return [p.whenWhere.trim()].filter(Boolean);
  }, [tool, plan]);
  const title = tool === 'grow' ? 'Here’s what you’ll do next.' : 'Here’s when you’ll have the conversation.';

  const save = async (e) => {
    e?.preventDefault();
    if (busy.current) return; // one request per press
    if (!String(email).trim()) { setProblem('Type your email to carry on.'); boxRef.current?.focus(); return; }
    busy.current = true;
    setProblem(null);
    try {
      const r = await rpc('tool_link_save', { p_token: token, p_email: email, p_title: adapter.title(plan), p_form: adapter.toForm(plan), p_view: view });
      if (!r?.ok) { setProblem(saveProblem(r?.error)); return; }
      const wasSent = await askToSend({ kind: 'return', view: r.view });
      onSaved(r, wasSent);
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
      onDeleted();
    } catch {
      setProblem('That didn’t delete. Check your connection and try again.');
    } finally {
      busy.current = false;
    }
  };

  return (
    <div className="ui-root">
      <GuestFrame>
        <GuestTitle>{title}</GuestTitle>
        {lines.length > 0 && <ul className="ds-guest-list">{lines.map((l) => <li key={l}>{l}</li>)}</ul>}
        {tool === 'give-feedback' && scriptCopyText(plan) && <CopyAll text={scriptCopyText(plan)} />}
        {saved ? (
          <div className="ds-guest-part" role="status">
            <p className="ds-guest-sub">{sent ? `A link to come back to this is on its way to ${email}.` : 'Saved.'}</p>
            {account && (
              <p className="ds-guest-sub">
                <Button variant="text" onClick={onSignIn}>Sign in to keep it with your other work</Button>
              </p>
            )}
            {/* B446: no account yet, so the way to make one is right here, the email carried over (as GuestLink's end). */}
            {offersAccount({ saved, account }) && (
              <CalmCard line={accountOfferFor(tool).line} sub={accountOfferFor(tool).sub}>
                <Button onClick={onCreate}>Create my free account</Button>
              </CalmCard>
            )}
          </div>
        ) : (
          <form className="ds-guest-part" onSubmit={save} noValidate>
            <TextField
              ref={boxRef}
              className="ds-guest-field"
              label="Your email"
              type="email"
              autoComplete="email"
              inputMode="email"
              value={email}
              onChange={(ev) => { onEmail(ev.target.value); if (problem) setProblem(null); }}
            />
            {problem && (
              <ErrorMessage className="ds-guest-problem">{problem}</ErrorMessage>
            )}
            <div className="ds-guest-save-go"><Button variant="primary" type="submit">Email me a link to come back to this</Button></div>
          </form>
        )}
        <PdfDownload
          className="ds-guest-pdf"
          variant="text"
          placement="down"
          label="Download my PDF"
          getDocument={async () => {
            if (tool === 'grow') {
              const { getUnstuckPdf } = await import('../../lib/pdf/docs/getUnstuck');
              return getUnstuckPdf({ plan, guest: true });
            }
            if (tool === 'give-feedback') {
              const { feedbackPdf } = await import('../../lib/pdf/docs/feedback');
              return feedbackPdf({ feedback: plan, guest: true });
            }
            const { prepareConversationPdf } = await import('../../lib/pdf/docs/prepareConversation');
            return prepareConversationPdf({ plan });
          }}
        />
        <div className="ds-guest-legal">
          <Button variant="text" onClick={onEdit}>Edit my answers</Button>
          <Button variant="text" onClick={remove}>Delete</Button>
        </div>
      </GuestFrame>
    </div>
  );
}

// Kept for the sign-out check's list of keys (tests/performance/sign-out-clears.test.mjs): a guest's own copies live
// under KEEP_PREFIX and TAB_PREFIX, never anyone's account data.
export const STRAIGHT_IN_KEYS = [KEEP_PREFIX, TAB_PREFIX];

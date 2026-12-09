import { useCallback, useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import {
  Button,
  ButtonNote,
  CalmCard,
  CoachContext,
  GuestEye,
  GuestFrame,
  GuestTitle,
  PdfDownload,
  TextField,
  titleWithAside,
  useToast,
} from '../../components/design';
import { newId } from '../../lib/syncQueue';
import { dayKeyWords, todayIn } from '../../lib/time/index.js';
import { PORTAL_NAME, TOOLS } from '../../lib/navigation';
import {
  GUEST_WORDS,
  cleanCode,
  cleanEmail,
  codeFromPaste,
  forgetVisit,
  guestDeleteLinkAnswers,
  guestEmailConfirm,
  guestError,
  guestWords,
  guestFinish,
  guestLinkInfo,
  guestOpen,
  guestRows,
  guestSave,
  guestSetSharing,
  guestSharing,
  keepVisit,
  signUpState,
  maskEmail,
  openProblem,
  readVisit,
  searchWithoutEmail,
  tokenFrom,
  visitEnded,
  visitFrom,
} from '../../lib/guest/api';
import { guestLinkEmail, sendGuestCode, sendGuestCopy } from '../../lib/guest/copyEmail';
import { closedLine, newLinkAsk } from '../../lib/guest/rules';
import { functionMissing, keptChoice, openingChoice, saveChoice, sendKeptChoice } from '../../lib/guest/sharing';
import { TOOL_NAME, emptyPlan, hasAnswers, planFrom, planTitle, savedForm, stepLines, tidyPlan } from '../../lib/getUnstuck/model';
import { clockText } from '../../components/design/clockTimes';
import {
  TOOL_NAME as FEEDBACK_NAME, chosenQuestions, emptyFeedback, feedbackForm, feedbackFrom, feedbackTitle, hasFeedback, scriptCopyText, scriptText,
  tidyFeedback, whenLine,
} from '../../lib/feedback/model';
import { guestPlanSend, guestPlanVersion } from '../../lib/guest/plan';
import { planSaves } from '../../lib/performance';
import GetUnstuckTool from '../getUnstuck/GetUnstuckTool';
import GuestFeedbackTool from './GuestFeedbackTool';
import GuestPlan from './GuestPlan';
import { CopyAll, TalkItThrough } from './GuestCoach';
import PrepareConversationTool from '../prepareConversation/PrepareConversationTool';
import {
  TOOL_NAME as PREP_NAME, emptyPrep, hasPrep, prepForm, prepFrom, prepTitle, tidyPrep,
} from '../../lib/prepareConversation/model';
import '../performance/performance.css';

// A tool used without an account, through a coach's link (mock-up M9,
// "Guest start" and "Guest end"; migration 035's guest links). The address
// is /guest/<token>, as guest_link_create makes it. The email the link was
// made for is asked of the server by the token and shows already filled in;
// it is never in the address (fix list 4, w), and an older link's ?email= is
// taken out of the address bar and never read.
//
//   start  the bold crosshair alone, the tool's name, Email and Access
//          code (one plain box), "Only you and Tim will see your answers.",
//          the tool's own start ("Start my plan", "Start preparing") with
//          its time, the two legal links
//   tool   the same guided tool as signed in, with no sprint lines
//   end    "Here’s what you’ll do next.", the next steps, the PDF, the
//          free account offer and "Delete my answers"
//
// The answers are saved through 035's checked functions with the visit
// key the database hands back, kept for this tab only. Every call fails
// calmly until Tim has run 035 (one line; nothing is lost from the tab).
//
// Tools a guest link can open here (the Friday pack, part 3: any tool with a guest page): Get unstuck ('grow') and
// Give difficult feedback ('give-feedback'), each one row in decisions; the Individual Performance Plan
// ('performance-plan'), the plan's own tables (GuestPlan). A link for a tool with no guest page yet says so.

const AUTOSAVE_MS = 1500;
// One adapter per tool kept in decisions: its empty answers, how what a tab kept is read back, whether anything is
// typed, and its row's form_data and title (the signed-in tool's own shape, so it moves into an account as it is).
const TOOL_PAGES = {
  grow: {
    name: TOOL_NAME, time: TOOLS.grow.time, start: 'Start my plan',
    empty: emptyPlan, tidy: (p) => tidyPlan(p, newId), has: hasAnswers, fromForm: (f) => planFrom(f, newId), toForm: savedForm, title: planTitle,
  },
  'give-feedback': {
    name: FEEDBACK_NAME, time: TOOLS.fb.time, start: 'Start my script',
    empty: emptyFeedback, tidy: tidyFeedback, has: hasFeedback, fromForm: feedbackFrom, toForm: feedbackForm, title: feedbackTitle,
  },
  // The Friday pack, part 4: Draft 6's tool, one decisions row ('difficult-conversation').
  'prepare-conversation': {
    name: PREP_NAME, time: TOOLS.prep.time, start: 'Start preparing',
    empty: emptyPrep, tidy: (p) => tidyPrep(p, newId), has: hasPrep, fromForm: (f) => prepFrom(f, newId), toForm: prepForm, title: prepTitle,
  },
  // Saves as it goes in the plan's own tables (GuestPlan), so it has no decisions row.
  'performance-plan': {
    name: 'Individual Performance Plan', time: '~20 minutes', start: 'Build my plan', plan: true,
    empty: () => ({ shared: true, rows: null, firstStep: '' }), tidy: (p) => tidyPlanEnd(p), has: () => false,
  },
};
// An older link's ?email= (before fix list 4, w) comes out of the address bar, keeping the rest of the address and the
// router's state; the email in it is never read.
function useStripEmail() {
  const location = useLocation();
  const navigate = useNavigate();
  useEffect(() => {
    const rest = searchWithoutEmail(location.search);
    if (rest === null) return;
    navigate({ pathname: location.pathname, search: rest, hash: location.hash }, { replace: true, state: location.state });
  }, [location.search, location.pathname, location.hash, location.state, navigate]);
}

const NOT_HERE_YET = 'This tool can’t be used from a link yet. Ask your coach to send it another way.';
// Only a tool of the list's own, whatever a tab kept (the break-it tester: "__proto__" read the object's own parts).
const pageOf = (tool) => (typeof tool === 'string' && Object.hasOwn(TOOL_PAGES, tool) ? TOOL_PAGES[tool] : null);
const emptyFor = (tool) => (pageOf(tool) || TOOL_PAGES.grow).empty();
// What a tab kept of a finished plan, for its end page: the saved rows and the first step, read safely.
function tidyPlanEnd(p) {
  const k = p && typeof p === 'object' ? p : {};
  const r = k.rows && typeof k.rows === 'object' ? k.rows : null;
  const list = (x) => (Array.isArray(x) ? x.filter((y) => y && typeof y === 'object') : []);
  return {
    shared: k.shared !== false,
    firstStep: typeof k.firstStep === 'string' ? k.firstStep.slice(0, 500) : '',
    rows: r ? { plan: r.plan && typeof r.plan === 'object' ? r.plan : null, objectives: list(r.objectives), strategies: list(r.strategies), links: list(r.links), habits: list(r.habits) } : null,
  };
}

const rowOf = (item, status, tool) => {
  const a = pageOf(tool) || TOOL_PAGES.grow;
  return {
    id: item.id,
    title: a.title(item.plan),
    form_data: a.toForm(item.plan),
    status,
    draft: status === 'draft',
  };
};

export default function GuestLink() {
  const { token: raw } = useParams();
  const token = tokenFrom(raw);
  // An older link's ?email= leaves the address bar at once (fix list 4, w), whatever the link.
  useStripEmail();
  useEffect(() => { if (!token) document.title = PORTAL_NAME; }, [token]);
  if (!token) {
    return (
      <div className="ui-root">
        <GuestFrame message>
          <GuestTitle>{TOOL_NAME}</GuestTitle>
          <div className="ds-error ds-guest-problem" role="alert">
            <span className="ds-error-mark" aria-hidden="true">!</span>
            <span data-align="start">{GUEST_WORDS.wrongLink}</span>
          </div>
        </GuestFrame>
      </div>
    );
  }
  return <Guest key={token} token={token} />;
}

function Guest({ token }) {
  const navigate = useNavigate();
  const toast = useToast();
  const [kept] = useState(() => readVisit(token));
  const [visit, setVisit] = useState(() => (kept ? { visit: kept.visit, email: kept.email, tool: kept.tool, toolLabel: kept.toolLabel, coachName: kept.coachName, firstName: kept.firstName } : null));
  const [phase, setPhase] = useState(() => (kept?.phase === 'end' || kept?.phase === 'tool' ? kept.phase : 'start'));
  // What the tab kept is read into a plan the screens can always draw.
  const [item, setItem] = useState(() => (kept?.item && typeof kept.item === 'object' && typeof kept.item.id === 'string' && kept.item.id && kept.item.plan
    ? { id: kept.item.id, plan: (pageOf(kept.tool) || TOOL_PAGES.grow).tidy(kept.item.plan), status: kept.item.status === 'completed' ? 'completed' : 'draft' }
    : { id: newId(), plan: emptyFor(kept?.tool), status: 'draft' }));
  const [info, setInfo] = useState(null); // the tool and the coach, before the code is typed
  const [copySent, setCopySent] = useState(Boolean(kept?.copySent));
  const [startMessage, setStartMessage] = useState(null);
  const itemRef = useRef(item);
  itemRef.current = item;
  const visitRef = useRef(visit);
  visitRef.current = visit;
  // The guest's choice of who sees the answers, kept for this visit until the database has it (044).
  const shareId = `guest:${token}`;

  useEffect(() => {
    let live = true;
    guestLinkInfo(token).then((v) => { if (live) setInfo(v); });
    return () => { live = false; };
  }, [token]);
  // The email the link was made for, from the server (never the address), for the start page's box.
  const [linkEmail, setLinkEmail] = useState('');
  useEffect(() => {
    if (kept?.email) return undefined;
    let live = true;
    guestLinkEmail(token).then((e) => { if (live) setLinkEmail(e); });
    return () => { live = false; };
  }, [token, kept]);

  // This tab keeps the visit, where the person is and what they've typed.
  useEffect(() => {
    if (!visit) return;
    keepVisit(token, { ...visit, phase: phase === 'deleted' ? 'start' : phase, item, copySent });
  }, [token, visit, phase, item, copySent]);

  // The visit has ended (12 hours, or the work has moved into an account):
  // back to the start, saying so.
  const heldRef = useRef(null); // the answers on the screen when a visit ended, and whose they were
  const ended = useCallback((error) => {
    const was = visitRef.current;
    if (was) heldRef.current = { email: `${was.email || ''}`.trim().toLowerCase(), item: itemRef.current };
    forgetVisit(token);
    setVisit(null);
    setPhase('start');
    setStartMessage(guestError(error, GUEST_WORDS.open, was?.coachName));
  }, [token]);

  // Who sees the answers (Tim, 14 Nov, 09:52): saved on the link through
  // 044 (guest_set_sharing). Until 044 has run it is kept for the visit and
  // sent when it can be; nothing alarming is said.
  const sendChoice = useCallback(async (value) => {
    const v = visitRef.current;
    if (!v) return { ok: false };
    try {
      const r = await guestSetSharing(v.visit, value);
      return { ok: r?.ok === true };
    } catch (error) {
      if (visitEnded(error)) {
        ended(error);
        return { ok: false };
      }
      return { ok: false, missing: functionMissing(error) };
    }
  }, [ended]);

  // Saved a moment after each change, so the coach's copy keeps up.
  const dirty = useRef(false);
  const saving = useRef(Promise.resolve());
  const saveNow = useCallback((status) => {
    const v = visitRef.current;
    if (!v) return Promise.resolve(null);
    const now = itemRef.current;
    dirty.current = false;
    if (pageOf(v.tool)?.plan) return Promise.resolve(null); // the plan saves itself, as it goes (GuestPlan)
    saving.current = saving.current.catch(() => null).then(() => guestSave(v.visit, 'decisions', rowOf(now, status || now.status, v.tool)));
    return saving.current;
  }, []);
  // A save that didn't go (no connection) is tried again when the
  // connection is back, not only at the next word typed.
  const [again, setAgain] = useState(0);
  useEffect(() => {
    const online = () => setAgain((n) => n + 1);
    window.addEventListener('online', online);
    return () => window.removeEventListener('online', online);
  }, []);
  useEffect(() => {
    if (phase !== 'tool' || !visit || !dirty.current || !(pageOf(visit.tool) || TOOL_PAGES.grow).has(item.plan)) return undefined;
    const timer = setTimeout(() => {
      // Saved meanwhile (Save my edit, or closing): nothing new to send.
      if (!dirty.current) return;
      saveNow().catch((error) => {
        dirty.current = true;
        if (visitEnded(error)) ended(error);
      });
    }, AUTOSAVE_MS);
    return () => clearTimeout(timer);
  }, [item, phase, visit, saveNow, ended, again]);

  const onPlan = useCallback((fn) => {
    dirty.current = true;
    setItem((s) => ({ ...s, plan: fn(s.plan) }));
  }, []);

  // The choice is also kept in the saved item (form_data.shared_with_coach).
  const onShare = useCallback(async (next) => {
    onPlan((p) => ({ ...p, shared: next }));
    await saveChoice(shareId, next, sendChoice);
  }, [onPlan, shareId, sendChoice]);

  const toolKey = visit?.tool || info?.tool || 'grow';
  const page = pageOf(toolKey);
  const coachName = visit?.coachName || info?.coachName || '';
  // How the guest reaches the coach who sent the link (C7-T11; 150): their email and booking page, an open link only.
  const coach = { coachName, coachEmail: info?.coachEmail || '', bookKey: info?.bookKey || '' };
  // The tab names the tool the link opens (fix list 4, x), once it is known.
  const tabName = visit?.tool || info?.tool ? page?.name || visit?.toolLabel || info?.toolLabel || '' : '';
  useEffect(() => { document.title = tabName ? `${tabName}, ${PORTAL_NAME}` : PORTAL_NAME; }, [tabName]);

  // Opening the link again after choosing Only you (046): the earlier
  // answers show once the email is confirmed with the code emailed to it,
  // never an empty tool. The coach knows the link's code, so that alone
  // never shows them.
  const [codeSent, setCodeSent] = useState(null); // 'sent' | 'unsent' | 'never' | 'limit'
  const [confirmWhy, setConfirmWhy] = useState(null); // why the email is confirmed first (Only you, or a plan already there)
  const askCode = useCallback(async (v) => {
    const r = await sendGuestCode(v.visit);
    setCodeSent(r.sent ? 'sent' : r.never ? 'never' : r.limit ? 'limit' : 'unsent');
    return r;
  }, []);

  const opened = async (answer, email) => {
    const v = visitFrom(answer, email);
    if (v.earlierHidden) {
      visitRef.current = v;
      setVisit(v);
      setStartMessage(null);
      setCodeSent(null);
      setConfirmWhy(null);
      setPhase('confirm');
      askCode(v);
      return;
    }
    await enter(v);
  };

  const confirmed = async () => {
    const v = visitRef.current;
    if (v) await enter({ ...v, earlierHidden: false });
  };

  const enter = async (v) => {
    const email = v.email || '';
    const a = pageOf(v.tool) || TOOL_PAGES.grow;
    let next = { id: newId(), plan: a.empty(), status: 'draft' };
    // The visit ended while this tab still held the answers (the tab was
    // left open past the visit's 12 hours), and the same email has opened
    // the link again: the answers stay on the screen. A new visit can't
    // see or change the earlier visit's row until the email is confirmed
    // (035), so they are saved as a new row (the break-it tester, 14 Nov:
    // the tool opened empty and everything typed was gone from the page).
    const held = heldRef.current;
    if (held && held.email === email.trim().toLowerCase() && a.has(held.item.plan)) {
      next = { id: newId(), plan: held.item.plan, status: 'draft' };
      dirty.current = true;
    }
    heldRef.current = null;
    try {
      // What this visit may see of the link's earlier work (a plan reads its own tables, in GuestPlan).
      const rows = a.plan ? [] : await guestRows(v.visit, 'decisions');
      const row = rows[rows.length - 1];
      if (held && next.plan === held.item.plan) {
        // The typing held on the screen is newer than any saved row: it
        // stays, and is saved over the same plan when this visit can see it
        // (046), otherwise as a new row (the break-it tester, 17 Nov).
        if (rows.some((r) => r.id === held.item.id)) next = { ...next, id: held.item.id };
      } else if (row?.form_data) {
        next = { id: row.id, plan: a.fromForm(row.form_data), status: row.status === 'completed' ? 'completed' : 'draft' };
        dirty.current = false;
      }
    } catch {
      // A new plan; saving says so if the link can't be used.
    }
    // Who sees it: a choice kept on this device and not yet sent wins (and
    // is sent now); otherwise the link's (044), then the device's, then You
    // and the coach.
    const kept = keptChoice(shareId);
    let fromLink = null;
    try {
      const r = await guestSharing(v.visit);
      if (r?.ok && typeof r.shared_with_coach === 'boolean') fromLink = r.shared_with_coach;
    } catch {
      // 044 not run yet, or no connection: the device's choice, or the default.
    }
    const choice = openingChoice(kept, fromLink);
    if (next.plan.shared !== choice) {
      next = { ...next, plan: { ...next.plan, shared: choice } };
      if (a.has(next.plan)) dirty.current = true;
    }
    visitRef.current = v;
    if (kept && !kept.sent) sendKeptChoice(shareId, sendChoice);
    setItem(next);
    setVisit(v);
    setStartMessage(null);
    setPhase('tool');
  };

  const close = async () => {
    try {
      if ((pageOf(visitRef.current?.tool) || TOOL_PAGES.grow).has(itemRef.current.plan)) await saveNow();
      toast.show('Saved');
      setPhase('start');
    } catch (error) {
      dirty.current = true; // still to be saved: tried again when the connection is back
      if (visitEnded(error)) ended(error);
      else toast.error(guestError(error, GUEST_WORDS.save, coachName));
    }
  };

  // "Save my edit" on the guest's plan: saved there and then, as it says.
  const edited = async () => {
    try {
      await saveNow();
      toast.show('Saved');
    } catch (error) {
      dirty.current = true;
      if (visitEnded(error)) ended(error);
      else toast.error(guestError(error, GUEST_WORDS.save, coachName));
    }
  };

  const finish = async () => {
    const v = visitRef.current;
    const before = itemRef.current.status;
    try {
      setItem((s) => ({ ...s, status: 'completed' }));
      itemRef.current = { ...itemRef.current, status: 'completed' };
      await saveNow('completed');
      await guestFinish(v.visit).catch(() => null);
    } catch (error) {
      // Not finished after all: a later save keeps it as it was.
      setItem((s) => ({ ...s, status: before }));
      dirty.current = true;
      if (visitEnded(error)) ended(error);
      else toast.error(guestError(error, GUEST_WORDS.save, coachName));
      return false;
    }
    setPhase('end');
    // A choice still on the device goes now (the coach's lists read it).
    sendKeptChoice(shareId, sendChoice);
    // The copy by email: only said once the server has sent it.
    sendGuestCopy(v.visit).then((r) => { if (r?.sent) setCopySent(true); });
    return true;
  };

  // The plan has saved itself as it went (GuestPlan): finishing marks the link finished and keeps what the end page shows.
  const planFinished = async ({ rows, firstStep }) => {
    const v = visitRef.current;
    setItem((s) => ({ ...s, plan: { ...s.plan, rows, firstStep: firstStep || '' }, status: 'completed' }));
    await guestFinish(v.visit).catch(() => null);
    setPhase('end');
    sendKeptChoice(shareId, sendChoice);
  };
  const planShare = useCallback(async (next) => {
    setItem((s) => ({ ...s, plan: { ...s.plan, shared: next } }));
    await saveChoice(shareId, next, sendChoice);
  }, [shareId, sendChoice]);

  const removing = useRef(false); // one request per press
  const remove = async () => {
    if (removing.current) return;
    const v = visitRef.current;
    const gone = itemRef.current;
    removing.current = true;
    try {
      await guestDeleteLinkAnswers(v.visit);
    } catch (error) {
      if (visitEnded(error)) ended(error);
      else toast.error(guestError(error, GUEST_WORDS.remove, coachName));
      return;
    } finally {
      removing.current = false;
    }
    setPhase('deleted');
    setItem({ id: newId(), plan: emptyFor(v.tool), status: 'draft' });
    toast.saved({
      message: 'Deleted',
      // Undo saves the same answers again through the same link.
      onUndo: async () => {
        try {
          if (pageOf(v.tool)?.plan) {
            // The plan's rows, sent again from nothing, then its first version (src/lib/guest/plan.js).
            const r = gone.plan.rows;
            if (r?.plan) {
              const send = guestPlanSend(v.visit);
              for (const op of planSaves(null, { ...r, workingDays: null }, { planExists: false })) await send(op, r.plan.id);
              await guestPlanVersion(v.visit, { firstStep: () => gone.plan.firstStep || null })(r.plan, { after: r, first: true });
            }
          } else {
            await guestSave(v.visit, 'decisions', rowOf(gone, 'completed', v.tool));
          }
          await guestFinish(v.visit).catch(() => null);
          setItem(gone);
          setPhase('end');
        } catch (error) {
          toast.error(guestError(error, GUEST_WORDS.save, coachName));
        }
      },
    });
  };

  if (phase === 'tool' && visit && page?.plan) {
    return (
      <CoachContext.Provider value={null}>
        <GuestPlan
          visit={visit}
          coachName={coachName}
          shared={item.plan.shared !== false}
          onShare={planShare}
          finished={item.status === 'completed'}
          draftKey={`guest-plan-${token.slice(0, 16)}`}
          onClose={() => { toast.show('Saved'); setPhase('start'); }}
          onFinish={planFinished}
          onEnded={ended}
          onNeedsConfirm={() => { setConfirmWhy(GUEST_WORDS.planFirst); setCodeSent(null); setPhase('confirm'); askCode(visitRef.current); }}
        />
      </CoachContext.Provider>
    );
  }

  if (phase === 'tool' && visit && toolKey === 'prepare-conversation') {
    return (
      <div className="ui-root plan-builder-wait">
        <CoachContext.Provider value={null}>
          <PrepareConversationTool
            guest
            plan={item.plan}
            onPlan={onPlan}
            coachName={coachName}
            guestAfter={<TalkItThrough coach={coach} subject={PREP_NAME} />}
            pdf={(
              <PdfDownload
                variant="text"
                label="Download my PDF"
                getDocument={async () => {
                  const { prepareConversationPdf } = await import('../../lib/pdf/docs/prepareConversation');
                  return prepareConversationPdf({ plan: itemRef.current.plan });
                }}
              />
            )}
            draftKey={`guest-${token.slice(0, 16)}`}
            initialStep={item.status === 'completed' ? 'sum' : undefined}
            onShare={onShare}
            onClose={close}
            onFinish={finish}
            onEdited={edited}
          />
        </CoachContext.Provider>
      </div>
    );
  }

  if (phase === 'tool' && visit && toolKey === 'give-feedback') {
    return (
      <div className="ui-root plan-builder-wait">
        <CoachContext.Provider value={null}>
          <GuestFeedbackTool
            plan={item.plan}
            onPlan={onPlan}
            coachName={coachName}
            draftKey={`guest-${token.slice(0, 16)}`}
            initialStep={item.status === 'completed' ? 'sum' : undefined}
            onShare={onShare}
            onClose={close}
            onFinish={finish}
            onEdited={edited}
          />
        </CoachContext.Provider>
      </div>
    );
  }

  if (phase === 'tool' && visit && page) {
    return (
      <div className="ui-root plan-builder-wait">
        <CoachContext.Provider value={null}>
          <GetUnstuckTool
            guest
            plan={item.plan}
            onPlan={onPlan}
            coachName={coachName}
            draftKey={`guest-${token.slice(0, 16)}`}
            initialStep={item.status === 'completed' ? 'sum' : undefined}
            onShare={onShare}
            onClose={close}
            onFinish={finish}
            onEdited={edited}
          />
        </CoachContext.Provider>
      </div>
    );
  }

  if (phase === 'end' && visit && toolKey !== 'grow') {
    return (
      <ToolEnd
        tool={toolKey}
        item={item}
        visit={visit}
        coachName={coachName}
        coach={coach}
        copySent={copySent}
        onShare={page?.plan ? planShare : onShare}
        onAccount={() => navigate('/auth/sign-up', { state: signUpState(visit) })}
        onRemove={remove}
      />
    );
  }

  if (phase === 'end' && visit) {
    // Each step with its day and time in a grey line under it (B297): "Fri 11 Dec, 15:00".
    const steps = stepLines(item.plan, { clock: clockText });
    return (
      <div className="ui-root">
        <GuestFrame>
          <EndHeading coachName={coachName} shared={item.plan.shared !== false} onShare={onShare}>Here’s what you’ll do next.</EndHeading>
          {copySent && <p className="ds-guest-sub">{`A copy is on its way to ${visit.email}.`}</p>}
          {steps.length > 0 && (
            <ul className="ds-guest-list">
              {steps.map((step, j) => (
                // The steps have no ids here; their order is their identity.
                // eslint-disable-next-line react/no-array-index-key
                <li key={j}>
                  {step.text}
                  {step.when ? <span className="ds-guest-when">{step.when}</span> : null}
                </li>
              ))}
            </ul>
          )}
          <PdfDownload
            className="ds-guest-pdf"
            variant="primary"
            placement="down"
            label="Download my PDF"
            getDocument={async () => {
              const { getUnstuckPdf } = await import('../../lib/pdf/docs/getUnstuck');
              return getUnstuckPdf({ plan: item.plan, guest: true });
            }}
          />
          <CalmCard
            line="Plan this into your week with The Clarity Portal, your personal performance tool."
            sub="It’s free, and this plan moves into it."
          >
            <Button onClick={() => navigate('/auth/sign-up', { state: signUpState(visit) })}>Create my free account</Button>
          </CalmCard>
          <div className="ds-guest-legal">
            <Button variant="text" onClick={remove}>Delete my answers</Button>
          </div>
        </GuestFrame>
      </div>
    );
  }

  if (phase === 'confirm' && visit) {
    return (
      <ConfirmEmail
        title={page?.name || visit.toolLabel || TOOL_NAME}
        visit={visit}
        why={confirmWhy}
        sent={codeSent}
        onSendAgain={() => askCode(visit)}
        onConfirmed={confirmed}
        onEnded={ended}
      />
    );
  }

  if (phase === 'deleted') {
    return (
      <div className="ui-root">
        <GuestFrame message>
          <h1 className="ds-guest-question">Your answers have been deleted.</h1>
          <p className="ds-guest-sub">You can close this page now.</p>
        </GuestFrame>
      </div>
    );
  }

  // A link the coach has ended, or one past its day, says so on arrival, before anything is typed (the Part 5
  // functionality tester); a visit already under way carries on to its own answer.
  if (!visit && info && info.open === false) {
    return (
      <div className="ui-root">
        <GuestFrame message>
          <h1 className="ds-guest-question">{page?.name || info.toolLabel || TOOL_NAME}</h1>
          <p className="ds-guest-sub" role="status">{closedLine(info.coachName)}</p>
          {(() => {
            const ask = newLinkAsk({ coachName: info.coachName, coachEmail: info.coachEmail, tool: page?.name || info.toolLabel });
            return ask ? <p className="ds-guest-talk-links"><a className="ds-link-words ds-guest-talk-link" href={ask.mail}>{ask.label}</a></p> : null;
          })()}
        </GuestFrame>
      </div>
    );
  }

  return (
    <Start
      token={token}
      page={page}
      title={page?.name || visit?.toolLabel || info?.toolLabel || TOOL_NAME}
      coachName={coachName}
      startEmail={visit?.email || linkEmail}
      carryOn={visit && page ? () => setPhase(item.status === 'completed' ? 'end' : 'tool') : null}
      message={startMessage}
      onOpened={opened}
    />
  );
}

// The end of Give difficult feedback and of the Individual Performance Plan for a guest (the Friday pack, part 3), as
// Get unstuck's (get-unstuck rule 6): what they'll do, the PDF, "Create my free account" (their answers move into
// it) and Delete my answers.
const ENDS = {
  'give-feedback': {
    title: 'Here’s when you’ll have the conversation.',
    line: 'Keep your scripts and plan when to use them with The Clarity Portal, your personal performance tool.',
    sub: 'It’s free, and this script moves into it.',
  },
  'prepare-conversation': {
    title: 'Here’s when you’ll have the conversation.',
    line: 'Keep your plans and see them through with The Clarity Portal, your personal performance tool.',
    sub: 'It’s free, and this plan moves into it.',
  },
  'performance-plan': {
    title: 'Here’s what you’ll do first.',
    line: 'Run this plan week by week with The Clarity Portal, your personal performance tool.',
    sub: 'It’s free, and this plan moves into it.',
  },
};

function ToolEnd({ tool, item, visit, coachName, coach = null, copySent, onShare, onAccount, onRemove }) {
  const end = ENDS[tool] || ENDS['give-feedback'];
  const plan = item.plan || {};
  // Only the commit, as Get unstuck lists only its next steps (the UI tester): the rest is in the PDF.
  const lines = [];
  const commit = tool === 'give-feedback' ? whenLine(plan)
    : tool === 'prepare-conversation' ? [tidyPrep(plan).whenOn ? dayKeyWords(tidyPrep(plan).whenOn, { year: true, today: todayIn() }) : '', tidyPrep(plan).whenWhere.trim()].filter(Boolean).join(', ')
      : String(plan.firstStep || '').trim();
  if (commit) lines.push(commit);
  // Give difficult feedback ends on what they came for (C7-T6): the script and the questions, with one Copy script
  // that copies the whole thing (7 Dec 20:18), which is then the page's one main button, the PDF beside it.
  const feedback = tool === 'give-feedback';
  const script = feedback ? scriptText(plan) : '';
  const asks = feedback ? chosenQuestions(plan) : [];
  const copyAll = feedback ? scriptCopyText(plan) : '';
  return (
    <div className="ui-root">
      <GuestFrame>
        <EndHeading coachName={coachName} shared={plan.shared !== false} onShare={onShare}>{end.title}</EndHeading>
        {copySent && <p className="ds-guest-sub">{`A copy is on its way to ${visit.email}.`}</p>}
        {lines.length > 0 && (
          <ul className="ds-guest-list">
            {lines.map((l) => <li key={l}>{l}</li>)}
          </ul>
        )}
        {script && (
          <section className="ds-guest-part" aria-label="Your script">
            <p className="ds-label ds-guest-label">Your script</p>
            <div className="tc-script" data-field="tc-script">
              <p className="tc-script-sent"><span className="tc-filled">{script}</span></p>
            </div>
          </section>
        )}
        {asks.length > 0 && (
          <section className="ds-guest-part" aria-label="The questions you’ll ask">
            <p className="ds-label ds-guest-label">The questions you’ll ask</p>
            <ul className="ds-guest-list ds-guest-list--plain">
              {asks.map((q) => <li key={q}>{q}</li>)}
            </ul>
          </section>
        )}
        {copyAll && <CopyAll text={copyAll} />}
        {tool === 'prepare-conversation' && <TalkItThrough coach={coach} subject={PREP_NAME} />}
        <PdfDownload
          className="ds-guest-pdf"
          variant={copyAll ? 'outline' : 'primary'}
          placement="down"
          label="Download my PDF"
          getDocument={async () => {
            if (tool === 'give-feedback') {
              const { feedbackPdf } = await import('../../lib/pdf/docs/feedback');
              return feedbackPdf({ feedback: plan, guest: true });
            }
            if (tool === 'prepare-conversation') {
              const { prepareConversationPdf } = await import('../../lib/pdf/docs/prepareConversation');
              return prepareConversationPdf({ plan });
            }
            const { performancePlanPdf } = await import('../../lib/pdf/docs/performancePlan');
            return performancePlanPdf({ rows: plan.rows, firstStep: plan.firstStep });
          }}
        />
        <CalmCard line={end.line} sub={end.sub}>
          <Button onClick={onAccount}>Create my free account</Button>
        </CalmCard>
        <div className="ds-guest-legal">
          <Button variant="text" onClick={onRemove}>Delete my answers</Button>
        </div>
      </GuestFrame>
    </div>
  );
}

// The end page's heading, with the eye in it (M9): the guest's choice of
// who sees the answers (Tim, 14 Nov, 09:52), You and the coach by default.
function EndHeading({ children, coachName, shared, onShare }) {
  const eye = <GuestEye coachName={coachName} shared={shared} onShare={onShare} />;
  return <h1 className="ds-guest-question">{titleWithAside(children, eye)}</h1>;
}

function Start({ token, page, title, coachName, startEmail, carryOn, message, onOpened }) {
  const navigate = useNavigate();
  const [email, setEmail] = useState(startEmail || '');
  // The server's answer arrives after the first draw: it fills the box only while nothing has been typed there.
  const typed = useRef(false);
  useEffect(() => { if (startEmail && !typed.current) setEmail(startEmail); }, [startEmail]);
  // The email the link was made for shows masked, with "Not you?" (C7-T12, DocuSign's access code): the guest types
  // only the code. "Not you?" opens an empty Email box, as a forwarded link's reader needs.
  const [notMe, setNotMe] = useState(false);
  const masked = !notMe && !typed.current && cleanEmail(startEmail) ? maskEmail(startEmail) : '';
  const [code, setCode] = useState('');
  const [problem, setProblem] = useState(message ? { at: 'code', text: message } : null);
  const busy = useRef(false); // one request per press
  const emailRef = useRef(null);
  const codeRef = useRef(null);
  // The masked email arrives after the first draw: the code box then takes the cursor, as DocuSign's access code does.
  const hasMask = Boolean(masked);
  useEffect(() => { if (hasMask) codeRef.current?.focus(); }, [hasMask]);

  const start = async (e, codeNow = code) => {
    e?.preventDefault();
    if (busy.current) return;
    // This tab already holds the visit (the tool was closed part-way): straight back in.
    if (carryOn && !codeNow && cleanEmail(email) === startEmail) {
      carryOn();
      return;
    }
    const address = cleanEmail(email);
    if (!address) {
      setProblem({ at: 'email', text: GUEST_WORDS.emailFirst });
      emailRef.current?.focus();
      return;
    }
    if (cleanCode(codeNow).length < 6) {
      setProblem({ at: 'code', text: GUEST_WORDS.codeFirst });
      codeRef.current?.focus();
      return;
    }
    if (!page) {
      setProblem({ at: 'code', text: NOT_HERE_YET });
      return;
    }
    busy.current = true;
    setProblem(null);
    try {
      const answer = await guestOpen(token, address, codeNow);
      if (!answer?.ok) {
        setProblem({ at: 'code', text: openProblem(answer, coachName) });
        codeRef.current?.focus();
        return;
      }
      await onOpened(answer, address);
    } catch (error) {
      setProblem({ at: 'code', text: guestError(error, GUEST_WORDS.open, coachName) });
    } finally {
      busy.current = false;
    }
  };

  // A whole code, typed or pasted, moves on by itself once there is an email (C7-T12): nothing else to press.
  const takeCode = (value, pasted = false) => {
    const next = (pasted && codeFromPaste(value)) || cleanCode(value);
    setCode(next);
    if (problem?.at === 'code') setProblem(null);
    if (next.length === 6 && cleanEmail(email) && page) start(null, next);
  };

  const said = (at) => problem?.at === at && (
    <div className="ds-error ds-guest-problem" role="alert">
      <span className="ds-error-mark" aria-hidden="true">!</span>
      <span>{problem.text}</span>
    </div>
  );

  return (
    <div className="ui-root">
      <GuestFrame>
        <form onSubmit={start} noValidate>
          <GuestTitle>{title}</GuestTitle>
          {masked ? (
            <div className="ds-guest-field ds-guest-for">
              <p className="ds-guest-for-line">
                <span className="ds-guest-for-label">Email</span>
                <span className="ds-guest-for-email" aria-label={`Email ${masked}`}>{masked}</span>
              </p>
              <Button variant="text" onClick={() => { setNotMe(true); setEmail(''); typed.current = true; setTimeout(() => emailRef.current?.focus(), 0); }}>Not you?</Button>
            </div>
          ) : (
            <TextField
              ref={emailRef}
              className="ds-guest-field"
              label="Email"
              type="email"
              autoComplete="email"
              inputMode="email"
              value={email}
              onChange={(e) => { typed.current = true; setEmail(e.target.value); if (problem?.at === 'email') setProblem(null); }}
            />
          )}
          {said('email')}
          <TextField
            ref={codeRef}
            className="ds-guest-field"
            label="Access code"
            autoComplete="one-time-code"
            autoCapitalize="characters"
            autoCorrect="off"
            spellCheck={false}
            value={code}
            onPaste={(e) => {
              const text = e.clipboardData?.getData('text') || '';
              if (!text) return;
              e.preventDefault();
              takeCode(text, true);
            }}
            onChange={(e) => takeCode(e.target.value)}
          />
          {said('code')}
          <p className="ds-guest-sentence">{`Only you and ${coachName || 'your coach'} will see your answers.`}</p>
          <ButtonNote beside note={page?.time}>
            <Button variant="primary" type="submit">{page?.start || 'Start'}</Button>
          </ButtonNote>
          <div className="ds-guest-legal">
            <Button variant="text" onClick={() => navigate('/legal/privacy')}>Privacy Policy</Button>
            <Button variant="text" onClick={() => navigate('/legal/privacy#health-data-us')}>Health data notice (US)</Button>
            <Button variant="text" onClick={() => navigate('/legal/data-storage')}>Data Storage Notice</Button>
          </div>
        </form>
      </GuestFrame>
    </div>
  );
}

// "Type the code we emailed you" (046): a guest who chose Only you and opens
// their link again sees their answers once their email is confirmed.
function ConfirmEmail({ title, visit, why = null, sent, onSendAgain, onConfirmed, onEnded }) {
  const [code, setCode] = useState('');
  const [problem, setProblem] = useState(null);
  const [again, setAgain] = useState(false);
  const busy = useRef(false); // one request per press
  const codeRef = useRef(null);
  const line = sent === 'sent' ? GUEST_WORDS.codeSent(visit.email)
    : sent === 'never' ? GUEST_WORDS.codeNoEmail
      : sent === 'limit' ? GUEST_WORDS.codeLimit
        : sent === 'unsent' ? GUEST_WORDS.codeUnsent : null;

  const show = async (e) => {
    e?.preventDefault();
    if (busy.current) return;
    if (code.replace(/\D/g, '').length < 6) {
      setProblem(GUEST_WORDS.confirmFirst);
      codeRef.current?.focus();
      return;
    }
    busy.current = true;
    setProblem(null);
    try {
      const answer = await guestEmailConfirm(visit.visit, code);
      if (!answer?.ok) {
        setProblem(guestWords(answer?.message) || GUEST_WORDS.open);
        codeRef.current?.focus();
        return;
      }
      await onConfirmed();
    } catch (error) {
      if (visitEnded(error)) onEnded(error);
      else setProblem(guestError(error, GUEST_WORDS.open, visit.coachName));
    } finally {
      busy.current = false;
    }
  };

  const sendAgain = async () => {
    if (again) return;
    setAgain(true);
    try { await onSendAgain(); } finally { setAgain(false); }
  };

  return (
    <div className="ui-root">
      <GuestFrame>
        <form onSubmit={show} noValidate>
          <GuestTitle>{title}</GuestTitle>
          <p className="ds-guest-sentence">{why || GUEST_WORDS.onlyYou}</p>
          {line && <p className="ds-guest-sub" role="status">{line}</p>}
          <TextField
            ref={codeRef}
            className="ds-guest-field"
            label="Code"
            autoComplete="one-time-code"
            inputMode="numeric"
            value={code}
            // Full-width digits read as digits, as the coach's code box does (sign-in rule 37).
            onChange={(e) => { setCode(e.target.value.replace(/[\uFF10-\uFF19]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xFEE0)).replace(/\D/g, '').slice(0, 6)); setProblem(null); }}
          />
          {problem && (
            <div className="ds-error ds-guest-problem" role="alert">
              <span className="ds-error-mark" aria-hidden="true">!</span>
              <span>{problem}</span>
            </div>
          )}
          <div className="ds-guest-go">
            <Button variant="primary" type="submit">Show my answers</Button>
          </div>
          {sent !== 'never' && (
            <div className="ds-guest-legal">
              <Button variant="text" onClick={sendAgain}>{sent === 'unsent' ? 'Send it again' : 'Didn’t get it? Send it again'}</Button>
            </div>
          )}
        </form>
      </GuestFrame>
    </div>
  );
}

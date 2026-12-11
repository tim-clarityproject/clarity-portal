import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { openSession, findHealthCheck, createSaveQueue, readBackup, clearBackup, setSharing, linkSender, linkEnded, SAVE_REFUSED } from '../lib/alignmentApi';
import { forgetChoice, keepChoice, keptChoice, mayTellCoach, maySendChoice, openingChoice, saveChoice, sendKeptChoice } from '../lib/guest/sharing';
import { loadWithReload } from '../lib/loadWithReload';
import { linkFromPartner, requestAlignmentEmail } from '../lib/alignmentEmail';
import { formatDocDate, getLocalDateKey, parseDbTimestamp } from '../lib/dateFormatter';
import { emptyDraft, draftFromData, dataFromDraft } from '../pages/alignment/alignmentFlow';
import { at, clampStep, firstGap, stepFromJson, stepToJson } from './flow';
import { HC_PREVIEW_LINE, HC_STOP_LINE, HC_TIME, HEALTH_DATA_NOTICE, READING, endedLine } from './words';
import { Button } from '../components/design/Button';
import ButtonNote from '../components/design/ButtonNote';
import { Card } from '../components/design/Blocks';
import { GuestFrame, GuestTitle } from '../components/design/GuestPage';
import { titleWithAside } from '../components/design/keepWords';
import TitleIcons, { PlayButton } from '../components/design/TitleIcons';
import PdfPanel from '../components/design/PdfPanel';
import { ErrorMessage, Loading } from '../components/design/Status';
import { SentenceInfo } from '../components/design/TermInfo';
import TextField from '../components/design/TextField';
import { useToast } from '../components/design/toastContext';
import { cleanEmail, codeFromPaste, healthCheckCoachLine, maskEmail } from '../lib/guest/rules';
import { healthCheckLinkEmail } from '../lib/guest/copyEmail';
import { BackLink, ExampleReport, GuideCard, GuidePanel, HealthCheckEye, HealthCheckResults, HealthCheckTool, readWatched } from '../pages/healthCheck';
import OutsideFrame from './OutsideFrame';
import { useStepHistory } from './stepHistory';
import { ReadingPanel } from './Reading';
import { handOverSignUpEmail } from '../lib/signIn/remembered';

// The outside Strategic Alignment Health Check, built to the approved mock-up
// (M7b version 51, read in full with its notes) from the portal's shared
// parts: the guest frame (the bold crosshair alone, centred) for the
// welcome, the email and code screen and the example report, and the shared
// Health Check tool (src/pages/healthCheck) for the guided screens and the
// results. Its answers, saving, backup and emails use the same code and
// database functions as before (src/lib/alignmentApi.js and friends).

const SITE = 'https://theclarityproject.co.uk';
const SITE_LABEL = 'The Clarity Project website, opens in a new tab';
const PAGE_TITLE = 'Strategic Alignment Health Check';
const looksLikeEmail = (v) => /^\S+@\S+\.\S+$/.test(v.trim());
/** The access code as typed: letters and digits only, in capitals, 6 at most. */
const cleanCode = (v) => String(v || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);

const accessKey = (token) => `alignment-access:${token}`;
const lastSavedKey = (token) => `hc-last-saved:${token}`;
const seenKey = (token) => `hc-seen:${token}`;
// The guest's choice of who sees the answers, kept for this visit (src/lib/guest/sharing.js).
const shareId = (token) => `hc:${token}`;
// Kept on this device (not only this tab), so the link opened again in a new
// tab still knows Only you was chosen and never asks for the coach's email
// (the break-it tester, 15 Nov). Only the choice is kept, never the answers.
const shareStore = () => { try { return window.localStorage; } catch { return null; } };
// The coach's first name from the last time this link opened on this device,
// so the email and code screen can name them on a return visit. A new name
// from 036 on: before it, an older link was named from 034 although its
// answers go to the owner list, so a name kept then is never read.
const coachKey = (token) => `hc-coach-036:${token}`;
// Whether the link is a Health Check partner's, as the server last said ('1' or '0'; Thursday 3 Dec, part 3), so a
// return visit with no connection still offers a partner's guest no "Only you". Only that yes or no is kept.
const partnerKey = (token) => `hc-partner:${token}`;
const store = {
  get(area, key) { try { return window[area].getItem(key); } catch { return null; } },
  set(area, key, v) { try { window[area].setItem(key, v); } catch { /* storage blocked: nothing kept */ } },
  del(area, key) { try { window[area].removeItem(key); } catch { /* nothing to clear */ } },
};
/**
 * Sends whatever waits and resolves how it went: 'saved' (nothing waits),
 * 'waiting' (kept on the device, sent again by the queue) or 'refused'.
 * Gives up waiting after 15 seconds, as 'waiting'.
 */
function settledSave(queue) {
  if (!queue) return Promise.resolve('saved');
  return new Promise((resolve) => {
    let off = () => {};
    let timer = null;
    const end = (outcome) => { off(); clearTimeout(timer); resolve(outcome); };
    const read = (status, detail = {}) => {
      if (status === 'saving') return false;
      if (status === 'error') end(detail.retryable === false ? 'refused' : 'waiting');
      else end('saved');
      return true;
    };
    off = queue.on('status', (status, detail) => { read(status, detail); });
    timer = setTimeout(() => end('waiting'), 15000);
    queue.flush();
    // Nothing waited: no status follows the flush.
    const now = queue.getStatus();
    if (now !== 'saving') read(now, now === 'error' ? { retryable: true } : {});
  });
}
// The coach's completion email asked for on this visit (044 sends it once
// whatever; before 044 the page is what keeps it to once).
const toldKey = (token) => `hc-told:${token}`;
const readAccess = (token) => { try { return JSON.parse(store.get('sessionStorage', accessKey(token)) || 'null'); } catch { return null; } };

/** "Tue 27 Oct", with the year when it isn't this year. */
function shortDate(value) {
  if (!value) return '';
  const full = formatDocDate(value);
  const year = String(new Date().getFullYear());
  return full.endsWith(` ${year}`) ? full.slice(0, -5) : full;
}

// Two terms together, so the side panel (Tim, 16 Nov, 23:31).
const HOW_KEPT = {
  title: 'How your answers are kept',
  terms: [
    { term: 'Saved as you go', meaning: 'You can stop and come back with the same email and access code.' },
    { term: 'Kept securely', meaning: 'Your answers are kept for 2 years after your last visit.' },
  ],
};


function Page() {
  const { token } = useParams();
  // K60 (NEXT.md 10 Dec 22:50): a bare /health-check has no link. It opens straight on the email and code screen, with
  // no welcome to go back to and nothing said about the link's coach, and the email and code find the person's own
  // Health Check (201's alignment_find), which then opens at its own address as if the link had been followed.
  const noLink = !token;
  const navigate = useNavigate();
  const toast = useToast();
  const firstAccess = useMemo(() => (noLink ? null : readAccess(token)), [noLink, token]);
  const backup = useMemo(() => (noLink ? null : readBackup(token)), [noLink, token]);
  const returning = useMemo(() => !noLink && (!!backup || !!store.get('localStorage', seenKey(token)) || !!firstAccess), [noLink, backup, token, firstAccess]);

  const [phase, setPhase] = useState(() => (firstAccess ? 'boot' : returning || noLink ? 'signin' : 'welcome'));
  const [ret, setRet] = useState(returning);
  const [email, setEmail] = useState(firstAccess?.email || '');
  const [code, setCode] = useState(firstAccess?.code || '');
  // B314 (C7-T12, as guest links): the email the link was sent to shows masked with "Not you?", so only the code is
  // typed; it comes from the server, never the address, and fills the box only while nothing has been typed there.
  const [linkEmail, setLinkEmail] = useState('');
  const [notMe, setNotMe] = useState(false);
  const typedEmail = useRef(false);
  const emailRef = useRef(null);
  const codeRef = useRef(null);
  useEffect(() => {
    if (!token || firstAccess?.email) return undefined;
    let live = true;
    healthCheckLinkEmail(token).then((e) => { if (live && e) { setLinkEmail(e); if (!typedEmail.current) setEmail(e); } });
    return () => { live = false; };
  }, [token, firstAccess]);
  const startEmail = firstAccess?.email || linkEmail;
  const masked = !notMe && cleanEmail(startEmail) && email === startEmail ? maskEmail(startEmail) : '';
  const [opening, setOpening] = useState(false);
  const [openError, setOpenError] = useState('');
  const [watched, setWatched] = useState(readWatched);
  const [draft, setDraft] = useState(emptyDraft);
  const [reached, setReached] = useState(false);
  const [organisation, setOrganisation] = useState(null);
  const [coachName, setCoachName] = useState(() => store.get('localStorage', coachKey(token)) || null);
  // Who sent the link, for the welcome (fix list 2, part B: "Adie sent you this."), before the code is typed.
  useEffect(() => {
    if (!token || coachName) return undefined;
    let live = true;
    linkSender(token).then((name) => { if (live && name) setCoachName(name); });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);
  // A Health Check partner's link (Thursday 3 Dec, part 3; Tim's 2 Dec decision): the partner always sees the answers,
  // so the eye offers no "Only you" and says in one sentence where they go. null until the server says (a link from
  // Tim, or one not known yet, keeps the choice as before).
  const [partner, setPartner] = useState(() => ({ 1: true, 0: false })[store.get('localStorage', partnerKey(token))] ?? null);
  const partnerRef = useRef(partner);
  const [serverCompletedAt, setServerCompletedAt] = useState(null);
  const [panel, setPanel] = useState(null); // 'guide' | 'pdf' | 'doc:privacy' | 'doc:dataStorage'
  const [linkMail, setLinkMail] = useState({ status: 'idle' });
  // Only you has replaced the access code (045): 'sent' (on its way to the
  // guest's email), 'changed' (a preview, which never sends), 'unsent' (the
  // email didn't go) or 'waiting' (the page met the replaced code: its own
  // change's answer was lost, or it was opened again later).
  const [newCode, setNewCode] = useState('');
  const oldCodeRef = useRef(null); // the code the page had, only to ask for the new one again
  const leaveRef = useRef(() => {});
  // Who sees the answers (Tim, 14 Nov, 09:52): You and the coach unless the guest chose Only you.
  const [shared, setShared] = useState(() => openingChoice(keptChoice(shareId(token), shareStore()), null));
  const sharedRef = useRef(shared);
  // The tool opens on a step once; a new opening (or another window's answers) starts it again there.
  const [tool, setTool] = useState({ n: 0, step: at('objective') });
  // The results are a page of their own (M7b version 52.2: the crosshair,
  // the title and Download my PDF near the top, then the cards); an Edit
  // there opens the tool on that part, which comes back here when done.
  const [edit, setEdit] = useState(null);
  const [sort, setSort] = useState('att');
  // The question showing (its place as saved), for the browser's Back and Forward (stepHistory.js).
  const [shownStep, setShownStep] = useState(null);
  const editOpenRef = useRef(null); // an Edit just opened from the results, until its first question shows

  const queueRef = useRef(null);
  const credsRef = useRef(firstAccess);
  const draftRef = useRef(draft);
  const stepRef = useRef(tool.step);
  const notifyRef = useRef(false);
  const completeRef = useRef(false);
  const headingRef = useRef(null);
  // A switched-off partner's link nobody has started (076): the run-out page, with the partner's first name.
  const [ended, setEnded] = useState(null); // null, or { name }
  const endedRef = useRef(false);
  const endLink = useCallback((name) => {
    endedRef.current = true;
    queueRef.current?.destroy();
    queueRef.current = null;
    credsRef.current = null;
    store.del('sessionStorage', accessKey(token));
    setCode('');
    setEnded({ name: name || null });
    window.scrollTo(0, 0);
    requestAnimationFrame(() => headingRef.current?.focus({ preventScroll: true }));
  }, [token]);
  useEffect(() => {
    if (!token) return undefined;
    let live = true;
    linkEnded(token).then((r) => { if (live && r.ended) endLink(r.name); });
    return () => { live = false; };
  }, [token, endLink]);

  // ---- page chrome ----
  useEffect(() => {
    const previous = document.title;
    document.title = PAGE_TITLE;
    return () => { document.title = previous; };
  }, []);

  // Each screen outside the tool starts at its top, with focus on its heading.
  const showPhase = useCallback((next) => {
    setPhase(next);
    window.scrollTo(0, 0);
    requestAnimationFrame(() => headingRef.current?.focus({ preventScroll: true }));
  }, []);

  /** Records the answers and the step, and saves them. */
  const commit = useCallback((nextDraft, step, immediate = true) => {
    let d = nextDraft;
    if (step.screen === 'results' && !d.completedAt) {
      d = { ...d, completedAt: new Date().toISOString() };
      // The first completion tells the coach once the save lands; a Health
      // Check the server already has as complete (an older one, saved
      // without completedAt) never asks again.
      if (!completeRef.current) notifyRef.current = true;
      completeRef.current = true;
    }
    draftRef.current = d;
    setDraft(d);
    // A finished Health Check's place is always its results: a reload or ×
    // part-way through an Edit (or a question Back stepped to) comes back to
    // the results, never to the whole walk (the break-it tester, 30 Nov).
    const place = completeRef.current ? at('results') : step;
    queueRef.current?.queueSave({
      data: dataFromDraft(d),
      currentStep: stepToJson(place),
      complete: place.screen === 'results',
    }, { immediate });
  }, []);

  const onDraft = useCallback((fn, immediate = false) => {
    const next = fn(draftRef.current);
    if (next === draftRef.current) return;
    commit(next, stepRef.current, immediate);
  }, [commit]);

  // The tool says which step is showing: the place is saved with the answers.
  const onStep = useCallback((step) => {
    const before = stepRef.current;
    const same = before.screen === step.screen && before.pi === step.pi && before.fi === step.fi;
    stepRef.current = step;
    // An Edit's first question remembers the Edit, so Forward opens it as an Edit again.
    // (Kept for that question alone: it may be told twice.)
    const json = JSON.stringify(stepToJson(step));
    const open = editOpenRef.current;
    if (open && step.screen !== 'results' && open.at == null) open.at = json;
    const editing = open && open.at === json ? open.what : null;
    if (open && open.at != null && open.at !== json) editOpenRef.current = null;
    setShownStep(step.screen === 'results' ? null : JSON.stringify({ step: stepToJson(step), ...(editing ? { edit: editing } : {}) }));
    if (step.screen === 'results') setReached(true);
    if (same && !(step.screen === 'results' && !draftRef.current.completedAt)) return;
    commit(draftRef.current, step, true);
  }, [commit]);

  // ---- who sees the answers ----
  // Only you replaced the code (045), whichever way the choice was sent (now,
  // or later when the connection came back): the coach was given the old code
  // with the link, so it stops here. The new one goes to the guest's own
  // email, and the page asks for it.
  const onNewCode = useCallback(async (old) => {
    oldCodeRef.current = { email: old.email, code: old.code };
    leaveRef.current('');
    setNewCode('changed');
    const mail = await requestAlignmentEmail({ token, email: old.email, code: old.code, kind: 'code' });
    // Only a preview answers sent: false; a failure says so, with Send it again.
    setNewCode((n) => (n ? (mail.ok ? (mail.sent !== false ? 'sent' : 'changed') : 'unsent') : n));
  }, [token]);
  // The replaced code met anywhere (a save, the choice, opening): ask for the new one.
  const onReplaced = useCallback((old) => {
    if (old) oldCodeRef.current = { email: old.email, code: old.code };
    leaveRef.current('');
    setNewCode('waiting');
  }, []);

  const sendChoice = useCallback(async (value) => {
    const creds = credsRef.current;
    if (!creds) return { ok: false };
    // A partner's link never sends Only you (a choice kept from before is dropped where it is read).
    if (!maySendChoice(partnerRef.current, value)) return { ok: false };
    const r = await setSharing(token, creds.email, creds.code, value);
    if (r.ok && r.newCode) onNewCode(creds);
    // The answer to this page's own change was lost, and the code had changed.
    if (!r.ok && r.error === 'new_code') onReplaced(creds);
    // The link ended (076) while the guest chose who sees it: the run-out page, never "Will sync".
    if (!r.ok && r.error === 'ended') endLink(r.name);
    return r;
  }, [token, onNewCode, onReplaced, endLink]);

  // The coach's completion email, asked for only while the guest's choice is
  // You and the coach, and only after any choice kept on the device has
  // reached the database (044 then refuses it for Only you as well). The
  // server sends it once only, so a repeat does no harm; a failure isn't shown.
  const tellCoach = useCallback(async () => {
    await sendKeptChoice(shareId(token), sendChoice, shareStore());
    const creds = credsRef.current;
    if (!creds || !mayTellCoach(sharedRef.current)) return;
    store.set('sessionStorage', toldKey(token), '1');
    requestAlignmentEmail({ token, email: creds.email, code: creds.code, kind: 'complete' });
  }, [token, sendChoice]);

  const onShare = useCallback(async (next) => {
    if (!maySendChoice(partnerRef.current, next)) return { quiet: true };
    // Only you may replace the code (045), after which the old one saves
    // nothing: whatever waits is sent first.
    if (!next) await settledSave(queueRef.current);
    sharedRef.current = next;
    setShared(next);
    const r = await saveChoice(shareId(token), next, sendChoice, shareStore());
    if (endedRef.current) return { quiet: true }; // the link ended (076): the run-out page says it all
    if (r.newCode) return { say: 'Saved' }; // the page now asks for the new code
    // Back to You and the coach after finishing: the coach hears now, once.
    // Asked for once on this visit: a second switch back doesn't ask again (the
    // functionality tester, 15 Nov), whether or not 044 says it went.
    const told = r.notified === true || store.get('sessionStorage', toldKey(token)) === '1';
    if (next && completeRef.current && !told && sharedRef.current) tellCoach();
    // Not sent (no connection): kept on the device and sent when the
    // connection is back, so it says "Will sync" (Smoothness). Before 044 it
    // is kept on the device with nothing alarming said.
    return { say: r.sent || r.missing ? 'Saved' : 'Will sync' };
  }, [token, sendChoice, tellCoach]);

  // A choice kept on the device and not yet sent goes when the connection is
  // back; a choice made in another tab shows here too (the break-it tester,
  // 15 Nov).
  useEffect(() => {
    const resend = () => {
      if (!credsRef.current) return;
      sendKeptChoice(shareId(token), sendChoice, shareStore()).catch(() => {});
    };
    const onStorage = (e) => {
      if (e.key !== `clarity-share:${shareId(token)}`) return;
      const kept = keptChoice(shareId(token), shareStore());
      if (kept && kept.shared !== sharedRef.current) {
        sharedRef.current = kept.shared;
        setShared(kept.shared);
      }
    };
    window.addEventListener('online', resend);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener('online', resend);
      window.removeEventListener('storage', onStorage);
    };
  }, [token, sendChoice]);

  // A partner's link: an Only you kept on this device and never sent (chosen before the page knew) is dropped, never
  // sent, and the eye goes back to the answers going to the partner. One already saved in the database stays as it is.
  const dropPartnerOnlyYou = useCallback(() => {
    if (partnerRef.current !== true) return false;
    const kept = keptChoice(shareId(token), shareStore());
    if (!kept || kept.sent || kept.shared !== false) return false;
    forgetChoice(shareId(token), shareStore());
    return true;
  }, [token]);
  useEffect(() => {
    if (!token) return undefined;
    let live = true;
    linkFromPartner(token).then((p) => {
      if (!live || typeof p !== 'boolean') return;
      partnerRef.current = p;
      setPartner(p);
      store.set('localStorage', partnerKey(token), p ? '1' : '0');
      if (dropPartnerOnlyYou() && sharedRef.current === false) {
        sharedRef.current = true;
        setShared(true);
      }
    });
    return () => { live = false; };
  }, [token, dropPartnerOnlyYou]);

  // ---- opening the Health Check ----
  const leave = useCallback((message) => {
    queueRef.current?.destroy();
    queueRef.current = null;
    credsRef.current = null;
    store.del('sessionStorage', accessKey(token));
    setCode('');
    setOpenError(message || '');
    setRet(true);
    showPhase('signin');
  }, [token, showPhase]);
  leaveRef.current = leave;

  const resendBusy = useRef(false);
  const resendCode = async () => {
    const old = oldCodeRef.current;
    if (!old || resendBusy.current) return;
    resendBusy.current = true;
    const r = await requestAlignmentEmail({ token, email: old.email, code: old.code, kind: 'code' });
    resendBusy.current = false;
    if (r.ok) { toast.show('Sent'); if (r.sent !== false) setNewCode('sent'); }
    else if (r.error === 'limit') toast.error('That’s as many as can be sent for now. Try again in an hour.');
    else toast.error();
  };

  const start = useCallback((session, creds) => {
    queueRef.current?.destroy();
    credsRef.current = creds;
    store.set('sessionStorage', accessKey(token), JSON.stringify(creds));
    store.set('localStorage', seenKey(token), '1');
    if (session.updatedAt) store.set('localStorage', lastSavedKey(token), session.updatedAt);
    completeRef.current = session.status === 'complete';
    setOrganisation(session.organisation || null);
    setCoachName(session.coachName || null);
    if (session.coachName) store.set('localStorage', coachKey(token), session.coachName);
    else store.del('localStorage', coachKey(token));
    setServerCompletedAt(session.completedAt || null);
    // The choice: one kept on this device and not yet sent wins, and is sent
    // now; otherwise the database's (044), then the device's, then the default.
    dropPartnerOnlyYou();
    const kept = keptChoice(shareId(token), shareStore());
    const choice = openingChoice(kept, session.sharedWithCoach);
    sharedRef.current = choice;
    setShared(choice);
    if (kept && !kept.sent) sendKeptChoice(shareId(token), sendChoice, shareStore());
    else if (typeof session.sharedWithCoach === 'boolean') keepChoice(shareId(token), session.sharedWithCoach, true, shareStore());
    // The browser copy is used only if it holds unsaved changes made against
    // the same version the server returned; otherwise the server copy wins.
    const saved = readBackup(token);
    let data = session.data;
    let currentStep = session.currentStep;
    let applyBackup = false;
    if (saved) {
      if (saved.unsaved && saved.version === session.version) {
        applyBackup = true;
        data = saved.data;
        currentStep = saved.currentStep;
      } else {
        clearBackup(token);
      }
    }
    const d = draftFromData(data);
    const complete = session.status === 'complete';
    const s = stepFromJson(currentStep, d, complete && !applyBackup);
    draftRef.current = d;
    setDraft(d);
    setReached(complete || !!d.completedAt);
    stepRef.current = s;
    setTool((t) => ({ n: t.n + 1, step: s }));
    const queue = createSaveQueue({ token, email: creds.email, code: creds.code, session });
    queueRef.current = queue;
    queue.on('status', (state, detail) => {
      if (state === 'saved') store.set('localStorage', lastSavedKey(token), new Date().toISOString());
      if (state === 'saved' && notifyRef.current && credsRef.current) {
        // A conflict is reported straight after 'saved': wait a moment, so it can cancel this.
        setTimeout(() => {
          if (!notifyRef.current || !credsRef.current) return;
          notifyRef.current = false;
          tellCoach();
        }, 0);
      }
      if (state === 'error' && detail?.retryable === false) {
        // Answers the server refuses can never be saved: drop the browser copy,
        // or every reopen would send them again and be refused again.
        if (detail.message === SAVE_REFUSED) clearBackup(token);
        // The code was replaced (045): unsaved answers stay on the device for
        // when the new code opens it.
        if (detail.error === 'new_code') onReplaced(credsRef.current);
        else if (detail.error === 'ended') endLink(detail.name);
        else leave(detail.message);
      }
    });
    queue.on('conflict', ({ data: serverData, currentStep: serverStep, status }) => {
      notifyRef.current = false;
      completeRef.current = status === 'complete';
      const sd = draftFromData(serverData);
      draftRef.current = sd;
      setDraft(sd);
      setReached(status === 'complete' || !!sd.completedAt);
      // Results that were never saved aren't shown: go where the server copy is.
      const s2 = stepRef.current.screen === 'results' && status !== 'complete'
        ? stepFromJson(serverStep, sd, false)
        : clampStep(stepRef.current, sd);
      stepRef.current = s2;
      setPanel(null);
      setEdit(null);
      setTool((t) => ({ n: t.n + 1, step: s2 }));
      setPhase(s2.screen === 'results' && !firstGap(sd) ? 'results' : 'flow');
      toast.show('Another window changed your answers.');
    });
    if (applyBackup) queue.queueSave({ data: dataFromDraft(d), currentStep: stepToJson(s), complete: s.screen === 'results' }, { immediate: true });
    setEdit(null);
    setPhase(s.screen === 'results' && !firstGap(d) ? 'results' : 'flow');
  }, [token, leave, toast, tellCoach, sendChoice, onReplaced, endLink, dropPartnerOnlyYou]);

  const openingRef = useRef(false); // one request per press
  const open = useCallback(async (e, c) => {
    if (openingRef.current) return;
    if (!looksLikeEmail(e) || cleanCode(c).length !== 6) {
      setOpenError('Enter your email and the 6-character access code from your email.');
      return;
    }
    openingRef.current = true;
    setOpening(true);
    setOpenError('');
    if (noLink) {
      // K60: find the link by the email and code, then open it at its own address (the same tab, so the
      // credentials kept for this tab open it straight away, as a reload does).
      const found = await findHealthCheck(e.trim(), cleanCode(c));
      openingRef.current = false;
      if (!found.ok) { setOpening(false); setOpenError(found.message); return; }
      store.set('sessionStorage', accessKey(found.token), JSON.stringify({ email: e.trim(), code: cleanCode(c) }));
      navigate(`/health-check/${found.token}`, { replace: true });
      return;
    }
    const result = await openSession(token, e.trim(), cleanCode(c));
    openingRef.current = false;
    setOpening(false);
    if (!result.ok) {
      store.del('sessionStorage', accessKey(token));
      if (result.error === 'ended') { endLink(result.name); return; }
      if (result.error === 'new_code') {
        // The replaced code: the new one is on its way to their email.
        oldCodeRef.current = { email: e.trim(), code: cleanCode(c) };
        setCode('');
        setOpenError('');
        setNewCode('waiting');
      } else setOpenError(result.message);
      setPhase('signin');
      return;
    }
    setNewCode('');
    oldCodeRef.current = null;
    start(result.session, { email: e.trim(), code: cleanCode(c) });
  }, [token, noLink, navigate, start, endLink]);

  // B314 (C7-T12): a whole code, typed or pasted, moves on by itself once there is an email: nothing else to press.
  const takeCode = (value, pasted = false) => {
    const next = (pasted && codeFromPaste(value)) || cleanCode(value);
    setCode(next);
    setOpenError('');
    if (next.length === 6 && looksLikeEmail(email)) open(email, next);
  };
  // The masked email arrives after the first draw: the code box then takes the cursor, as DocuSign's access code does.
  const hasMask = phase === 'signin' && Boolean(masked);
  // (After the screen's own heading focus, which showPhase asks for in the same frame: the code box's label says where it is.)
  useEffect(() => { if (hasMask) requestAnimationFrame(() => codeRef.current?.focus({ preventScroll: true })); }, [hasMask]);

  // A reload in the same tab opens straight away.
  useEffect(() => {
    if (phase === 'boot' && firstAccess) open(firstAccess.email, firstAccess.code);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Send anything waiting when the page is hidden or closed.
  useEffect(() => {
    const flush = () => queueRef.current?.flush();
    const onVis = () => { if (document.visibilityState === 'hidden') flush(); };
    document.addEventListener('visibilitychange', onVis);
    window.addEventListener('pagehide', flush);
    return () => {
      document.removeEventListener('visibilitychange', onVis);
      window.removeEventListener('pagehide', flush);
      queueRef.current?.destroy();
    };
  }, []);

  // ---- leaving the guided screens ----
  // Back on the first question: the email and code screen, as M7b.
  const backOut = () => {
    queueRef.current?.flush();
    setRet(false);
    showPhase('signin');
  };
  // Close: everything is saved as it is typed, so it says so and waits on
  // the return screen, where the same email and code carry on (M7b's close
  // says "Saved"; the mock-up has nowhere to go).
  // "Saved" only once the save has reached the server; a save still waiting
  // (no connection: it is kept on the device and sent when the connection is
  // back) says "Will sync" (Smoothness; the functionality tester, 15 Nov).
  const close = async () => {
    const outcome = await settledSave(queueRef.current);
    setPanel(null);
    setRet(true);
    showPhase('signin');
    if (outcome === 'saved') toast.show('Saved');
    else if (outcome === 'waiting') toast.show('Will sync');
    else toast.error();
  };

  // "Save my edit": "Saved" only once the save has reached the server, "Will
  // sync" while it waits on the device, as × says it (rule 21; the break-it
  // tester, 30 Nov: it said "Saved" while the save was refused or hung).
  const onEdited = useCallback(async () => {
    const outcome = await settledSave(queueRef.current);
    if (outcome === 'saved') toast.show('Saved');
    else if (outcome === 'waiting') toast.show('Will sync');
    else toast.error();
  }, [toast]);

  // ---- the browser's Back and Forward (stepHistory.js) ----
  // Each screen is a history entry: Back and Forward (and a phone's swipe
  // back) step through the questions, an Edit and the results; the first
  // screen's Back leaves the page (the lead's call, 30 Nov).
  const shownEntry = phase === 'boot' ? null
    : phase === 'flow' ? (shownStep ? { phase, ...JSON.parse(shownStep) } : null)
      : phase === 'signin' ? { phase, ret: Boolean(ret) } : { phase };
  useStepHistory({
    shown: shownEntry,
    apply: (entry) => {
      setPanel(null);
      window.scrollTo(0, 0);
      if (entry.phase === 'welcome' || entry.phase === 'example') { setPhase(entry.phase); return; }
      if (entry.phase === 'signin') {
        queueRef.current?.flush();
        setRet(Boolean(entry.ret));
        setPhase('signin');
        return;
      }
      // Answers that aren't open on this page (the code was asked for again) show the email and code screen.
      if (!credsRef.current) { setRet(true); setPhase('signin'); return; }
      const d = draftRef.current;
      const gap = firstGap(d);
      if (entry.phase === 'results' && !gap) {
        onStep(at('results'));
        setEdit(null);
        setPhase('results');
        return;
      }
      if (entry.edit && !gap) {
        // An Edit's first question, opened as the Edit again ("Save my edit").
        editOpenRef.current = { what: entry.edit, at: null };
        setShownStep(JSON.stringify({ step: entry.step, edit: entry.edit }));
        setEdit(entry.edit);
        setTool((t) => ({ n: t.n + 1, step: at('results') }));
        setPhase('flow');
        return;
      }
      const s = entry.phase === 'results' ? gap : stepFromJson(entry.step, d, false);
      stepRef.current = s;
      setShownStep(JSON.stringify({ step: stepToJson(s) }));
      setEdit(null);
      setTool((t) => ({ n: t.n + 1, step: s }));
      setPhase('flow');
    },
  });

  // ---- results actions ----
  const pdfDocument = async () => {
    const { healthCheckPdf } = await loadWithReload(() => import('../lib/pdf/docs/healthCheck'));
    const done = serverCompletedAt || draftRef.current.completedAt || null;
    return healthCheckPdf({ draft: draftRef.current, completedAt: done, updatedAt: null, organisation });
  };
  const mailBusy = useRef(false);
  const emailLink = async () => {
    const creds = credsRef.current;
    if (!creds || mailBusy.current) return;
    mailBusy.current = true;
    setLinkMail({ status: 'sending' });
    // The finished answers reach the database first, so the email carries the results PDF (follow-up 5;
    // rule 22). A save that doesn't land (no answer, or refused) sends nothing, so the PDF is never of
    // the answers from before an edit: the mistake line under the button says so (rule 28; the break-it
    // tester, 30 Nov).
    const outcome = await settledSave(queueRef.current);
    if (outcome !== 'saved') {
      mailBusy.current = false;
      setLinkMail({ status: 'unsaved' });
      return;
    }
    let timeZone = null;
    try { timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || null; } catch { /* the PDF's paper then follows the browser's language alone */ }
    const r = await requestAlignmentEmail({ token, email: creds.email, code: creds.code, kind: 'link', timeZone });
    mailBusy.current = false;
    // A preview never sends (api/_routes/alignment-email.js), so it claims nothing and says so, as the coach side does
    // (C22-HC-EMAIL): pressing Email my link never ends in silence.
    if (r.ok && r.sent === false) { setLinkMail({ status: 'preview' }); return; }
    setLinkMail({ status: r.ok ? 'sent' : (r.error === 'limit' ? 'limit' : 'error'), to: creds.email });
  };
  const createAccount = () => {
    // The email goes across on the device, never in the address (fix list 4, w).
    handOverSignUpEmail(credsRef.current?.email || '');
    window.open('/auth/sign-up', '_blank', 'noopener');
  };

  // The last answer, "Save my edit" or "Back to results": the results page.
  const onResults = useCallback(() => {
    onStep(at('results'));
    setEdit(null);
    showPhase('results');
  }, [onStep, showPhase]);
  const openEdit = (what) => {
    editOpenRef.current = { what, at: null };
    setEdit(what);
    setTool((t) => ({ n: t.n + 1, step: at('results') }));
    setPhase('flow');
  };

  const frame = { markHref: SITE, markLabel: SITE_LABEL };
  const guide = <GuidePanel open={panel === 'guide'} onClose={() => setPanel(null)} onWatched={() => setWatched(true)} />;
  const reading = <ReadingPanel doc={panel?.startsWith('doc:') ? READING[panel.slice(4)] : null} onClose={() => setPanel(null)} />;

  if (ended) {
    // A short message, centred (sign-in rule 49): the partner who sent it is switched off and nobody had started it.
    return (
      <div className="ui-root">
        {/* As the Health Check's own error page (PageError) and the one-click run-out page: centred throughout, the
            crosshair above the title (the UI tester: a left crosshair over centred words was a mix). */}
        <GuestFrame narrow="wide" message markHref={frame.markHref} markLabel={frame.markLabel}>
          <div className="hc-out-ended" role="status">
            <GuestTitle headingRef={headingRef}>This link has ended</GuestTitle>
            <p className="hc-lead">{endedLine(ended.name)}</p>
          </div>
        </GuestFrame>
      </div>
    );
  }

  if (phase === 'welcome') {
    return (
      <div className="ui-root">
        <OutsideFrame width="wide" {...frame} sender={coachName ? `${coachName} sent you this.` : null}>
          <h1 ref={headingRef} tabIndex={-1} className="hc-out-t1">Strategic Alignment Health Check</h1>
          <p className="hc-out-lead">Check whether the work your team does every day aligns with what it’s trying to achieve.</p>
          {/* One job: watch the Quick guide. Begin stays quiet until it has been watched. */}
          <GuideCard onWatched={() => setWatched(true)} onOpenPanel={() => setPanel('guide')} />
          <div className="hc-out-begin">
            <ButtonNote beside note={HC_TIME}>
              <Button variant={watched ? 'primary' : 'outline'} onClick={() => { setRet(false); showPhase('signin'); }}>Begin the Health Check</Button>
            </ButtonNote>
          </div>
          {/* Answers save as they're typed, and the same link with the same email and code picks up where they stopped
              (the sign-in's "Welcome back"), so the first screen says so (NEXT.md 8 Dec 17:22 §3.12; walked in cycle 8). */}
          {token && <p className="hc-out-stop">{HC_STOP_LINE}</p>}
        </OutsideFrame>
        {guide}
      </div>
    );
  }

  if (phase === 'signin') {
    return (
      <div className="ui-root">
        <OutsideFrame width="book" {...frame}>
          <form noValidate onSubmit={(e) => { e.preventDefault(); open(email, code); }}>
            {!ret && !noLink && <BackLink onClick={() => showPhase('welcome')} />}
            {ret
              ? <h1 ref={headingRef} tabIndex={-1} className="hc-out-t1">Welcome back</h1>
              : <h1 ref={headingRef} tabIndex={-1} className="hc-out-q">What’s your email and access code?</h1>}
            <p className="hc-out-lead">
              {newCode === 'sent' ? 'We’ve emailed you a new access code, so only you can open your answers. Type it to carry on.'
                : newCode === 'changed' ? 'Your access code has changed, so only you can open your answers. Type the new one to carry on.'
                  : newCode === 'unsent' ? 'Your access code has changed, but the email with the new one didn’t go. Send it again to carry on.'
                    : newCode === 'waiting' ? 'Your access code has changed, so only you can open your answers. Check your email for the new one.'
                  : ret ? 'Enter the same email and access code to pick up where you left off.' : 'Find your access code in the email with your link.'}
            </p>
            {masked ? (
              <div className="hc-out-field ds-guest-for">
                <p className="ds-guest-for-line">
                  <span className="ds-guest-for-label">Email</span>
                  <span className="ds-guest-for-email" aria-label={`Email ${masked}`}>{masked}</span>
                </p>
                <Button variant="text" onClick={() => { setNotMe(true); setEmail(''); typedEmail.current = true; setTimeout(() => emailRef.current?.focus(), 0); }}>Not you?</Button>
              </div>
            ) : (
              <TextField ref={emailRef} className="hc-out-field" label="Email" type="email" autoComplete="email" inputMode="email" value={email} onChange={(e) => { typedEmail.current = true; setEmail(e.target.value); }} />
            )}
            <TextField
              ref={codeRef}
              className="hc-out-field"
              label="Access code"
              autoComplete="one-time-code"
              autoCapitalize="characters"
              autoCorrect="off"
              spellCheck={false}
              value={code}
              onPaste={(e) => {
                // B314: the email's whole line pasted ("Your access code: K7MP2Q. Rowan") gives its code, as guest links do.
                const text = e.clipboardData?.getData('text') || '';
                if (!text) return;
                e.preventDefault();
                takeCode(text, true);
              }}
              onChange={(e) => takeCode(e.target.value)}
            />
            {openError && <div className="hc-out-problem"><ErrorMessage>{openError}</ErrorMessage></div>}
            {['sent', 'unsent', 'waiting'].includes(newCode) && <p className="hc-out-sent"><Button variant="text" onClick={resendCode}>{newCode === 'unsent' ? 'Send it again' : 'Didn’t get it? Send it again'}</Button></p>}
            {!noLink && <p className="hc-out-sent">
              <SentenceInfo explain={HOW_KEPT} helpKey="hc-how-kept" label="How your answers are kept">{shared === false ? 'Only you will see your answers.' : `Only you and ${coachName || 'your coach'} will see your answers.`}</SentenceInfo>
            </p>}
            <Button variant="primary" type="submit" className="hc-out-big" aria-busy={opening || undefined}>{noLink ? 'Open my Health Check' : ret ? 'Pick up where you left off' : 'Start the Health Check'}</Button>
          </form>
          <div className="hc-out-legal">
            {!ret && <Button variant="text" onClick={() => showPhase('example')}>See an example report</Button>}
            {[READING.privacy, HEALTH_DATA_NOTICE, READING.dataStorage].map((d) => (
              <a
                key={d.key}
                className="ds-link"
                href={d.href}
                target="_blank"
                rel="noopener noreferrer"
                aria-haspopup={d === HEALTH_DATA_NOTICE ? undefined : 'dialog'}
                onClick={(e) => {
                  if (d === HEALTH_DATA_NOTICE) return; // its own page, at the section, in a new tab
                  if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return; // a new tab when asked for one
                  e.preventDefault();
                  setPanel(`doc:${d.key}`);
                }}
              >
                {d.title}
              </a>
            ))}
          </div>
        </OutsideFrame>
        {reading}
      </div>
    );
  }

  if (phase === 'example') {
    return (
      <div className="ui-root">
        <OutsideFrame {...frame}>
          {/* Back returns to the email and code screen, where the example was opened. */}
          <BackLink onClick={() => showPhase('signin')} />
          <h1 ref={headingRef} tabIndex={-1} className="hc-out-t1 hc-out-t1--open">Example report</h1>
          <ExampleReport onEdit={() => toast.show('The example can’t be edited.')} />
          <div className="hc-out-end"><Button variant="primary" onClick={() => showPhase('signin')}>Start my Health Check</Button></div>
        </OutsideFrame>
      </div>
    );
  }

  if (phase === 'boot') {
    return (
      <div className="ui-root">
        <OutsideFrame {...frame}><div className="hc-loading"><Loading label="Loading" /></div></OutsideFrame>
      </div>
    );
  }

  const done = serverCompletedAt || draft.completedAt;
  const eye = <HealthCheckEye coachName={coachName} shared={shared} onShare={onShare} partner={partner === true} />;
  const pdfPanel = <PdfPanel open={panel === 'pdf'} onClose={() => setPanel(null)} getDocument={pdfDocument} />;

  if (phase === 'results') {
    const meta = [organisation, done ? shortDate(done) : null].filter(Boolean);
    return (
      <div className="ui-root">
        <OutsideFrame {...frame} className="hc-out--results">
          <div className="hc-out-open">
            <h1 ref={headingRef} tabIndex={-1} className="hc-out-t1">
              {titleWithAside(PAGE_TITLE, <TitleIcons><PlayButton label="Quick guide" onClick={() => setPanel('guide')} />{eye}</TitleIcons>)}
            </h1>
            {meta.length > 0 && <div className="hc-meta hc-meta--open">{meta.map((m) => <span key={m}>{m}</span>)}</div>}
            {/* A coach's link, shared with them: what the coach will do with the results (C7-T11). */}
            {healthCheckCoachLine(coachName, shared) && <p className="hc-out-coach">{healthCheckCoachLine(coachName, shared)}</p>}
            {/* The page's one main button, near the top (M7b version 52.2). */}
            <div className="hc-out-act"><Button variant="primary" onClick={() => setPanel('pdf')}>Download my PDF</Button></div>
          </div>
          <HealthCheckResults
            draft={draft}
            asOf={done ? parseDbTimestamp(done) : getLocalDateKey()}
            sort={sort}
            onSort={setSort}
            onLine={(line) => onDraft((d) => ({ ...d, importantLine: line }), true)}
            onEdit={openEdit}
            onEditProject={(id) => openEdit({ project: id })}
          />
          <Card className="hc-card hc-out-keep">
            <div className="ds-card-head hc-chead"><h2 className="ds-label">Keep your results</h2></div>
            <div className="hc-out-kp">
              <p>We’ll email you a link, so you can find your results again at any time.</p>
              <Button variant="outline" onClick={emailLink}>Email my link</Button>
              {linkMail.status === 'sent' && <p className="hc-keep-note" role="status">We’ve sent your link to {linkMail.to}.</p>}
              {linkMail.status === 'preview' && <p className="hc-keep-note" role="status">{HC_PREVIEW_LINE}</p>}
              {linkMail.status === 'limit' && <p className="hc-keep-note" role="status">You’ve asked for this a few times already. Try again tomorrow.</p>}
              {linkMail.status === 'error' && <p className="hc-keep-note" role="status">That didn’t send. Check your connection and try again.</p>}
              {linkMail.status === 'unsaved' && <ErrorMessage className="hc-keep-mistake">Your latest answers haven’t saved yet, so we didn’t send your link. Check your connection and try again.</ErrorMessage>}
            </div>
            <div className="hc-out-kp">
              <p className="hc-out-kp-line">Keep all your work in The Clarity Portal, your personal performance tool.</p>
              <p className="hc-out-kp-sub">It’s free, and this Health Check moves into it.</p>
              <Button variant="outline" onClick={createAccount}>Create my free account</Button>
            </div>
          </Card>
        </OutsideFrame>
        {guide}
        {pdfPanel}
      </div>
    );
  }

  return (
    <div className="ui-root">
      <HealthCheckTool
        key={tool.n}
        draft={draft}
        onDraft={onDraft}
        reached={reached}
        initialStep={edit ? undefined : tool.step}
        onStep={onStep}
        // The guest chooses who sees the answers (Tim, 14 Nov, 09:52).
        eye={eye}
        onGuide={() => setPanel('guide')}
        // The Timing question counts months from the completed date, or today.
        asOf={done ? parseDbTimestamp(done) : getLocalDateKey()}
        onResults={onResults}
        onEdited={onEdited}
        editOn={edit}
        // The outside page's own look for the shared guided steps (outside.css).
        toolClass="hc-out-tool"
        onClose={close}
        onBack={backOut}
      />
      {guide}
    </div>
  );
}

export default function HealthCheckPage() {
  return <Page />;
}

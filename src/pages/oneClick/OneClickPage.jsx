import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
import { Button, Card, Checkbox, Chevron, Figure, InlineChoice, MoreLink, PageOpening, PdfDownload, Row, Rows, TextField } from '../../components/design';
import MistakeLine from '../../components/agreements/MistakeLine';
import SigningChoices from '../../components/agreements/SigningChoices';
import { getLocalDateKey } from '../../lib/dateFormatter';
import { clockWords, dayIn, dayKeyWords, dayWords, deviceZone, isZone } from '../../lib/time/index.js';
import { pauseAheadLine, pauseOf, pausedBookingLine, pausedEmailWords, pausedMailto } from '../../lib/coaching/pausedBooking';
import { isNewClause } from '../../lib/billing/agreementText';
import { mainPoints, resolveChoice } from '../../lib/agreements/clauses';
import { applies as coolingApplies, START_NOW_LINE } from '../../lib/agreements/coolingOff';
import { selfFunded } from '../../lib/agreements/terms';
import { firstPayment } from '../../lib/agreements/settling';
import { moneyText } from '../../lib/agreements/currency';
import { agreementNow, signedDay } from '../../lib/agreements/duringAgreement';
import { tidyAgreements } from '../../lib/coaching/agreementRules';
import { agreementSections, glanceRows } from '../../lib/coaching/agreements';
import { AGREE_TICK, FULL_NAME, pendingClause, pendingLine } from '../../lib/coaching/clientMoney';
import { storedPdf } from '../../lib/coaching/clientAsk';
import { isOnline } from '../../lib/connection';
import { isOwnTime } from '../../lib/coaching/ownTime';
import {
  askChangeByLink, askLinkServer, bookByLink, cancelByLink, cutoffByLink, isToken, linkTimes, moveByLink, openLink, pauseByLink, signByLinkHere, whoCallsByLink, withdrawnByLink,
} from '../../lib/oneClick/asks';
import { cutoffButton, cutoffLine, cutoffMessage, pastCutoff } from '../../lib/coach/calendar';
import { clientPlaceLine, sessionLengthOk } from '../../lib/coach/day';
import { bookingPriceLine } from '../../lib/coach/engagementInvoice';
import {
  LINK, atWords, cancelNotice, cancelWhen, coachName, coolingLine, hoursLeftParts, hoursWords, lateMoveLine, movedLine, recapParagraphs, sessionOf,
  sessionWhen, usedLine, workWords,
} from '../../lib/oneClick/words';
import { ClausesCard, PointsCard, SettleSwitch } from '../coaching/AgreementParts';
import SignBox from '../coaching/SignBox';
import { Frame, TimePicker, ZoneLine, useHolidayLine } from '../coach/BookingPublic';
import '../coach/coach.css';
import '../coach/booking.css';
import '../coaching/clientAgreement.css';
import { COMPANY_WEBSITE } from '../../lib/pdf/theme';
import './oneClick.css';
// B461: the day it was signed, so a one-off's instalments name their own days.
const signedDayOf = (v) => (v?.signedAt ? signedDay({ client_signed_at: v.signedAt }) : null);

// A one-click link's page (073; M29, Tim approved 30 Nov 2026): /l/<token>. One link opens one thing for one person with
// no sign-in, and nothing else in the portal opens from it. Every page follows the public booking page (the crosshair,
// a small grey line, the title, one black button, light or dark by the device) and ends with a quiet "Open my portal"
// for a client who has an account. Coral only for a mistake. The kinds: the agreement to read and sign (then Settle my
// first invoice, straight to Stripe's own page), a coaching session (Join on Zoom, Move, Cancel within the agreement's
// notice), the booking page for the next session in their package, the session summaries, and a block of hours.
// A link past its 90 days says so and offers Send my new link (to the email address on file only); a link the coach
// ended says so and offers nothing (FK14, 9 Dec).

const DAY_MS = 86400000;
const failedWords = () => (isOnline() ? LINK.didntLoad : LINK.offline);

/** The quiet line at the foot: "Open my portal" for a client with an account; the business's name otherwise. */
function Foot({ link }) {
  if (link?.has_account) {
    return (
      <div className="oc-foot">
        <p className="oc-foot-ask">{LINK.portalAsk(link.coach_first)}</p>
        <MoreLink href="/welcome">{LINK.portalLink}</MoreLink>
      </div>
    );
  }
  return (
    <div className="oc-foot">
      <p className="oc-foot-ask">{LINK.company}</p>
      <a className="ds-link oc-foot-site" href={`https://${COMPANY_WEBSITE}`} target="_blank" rel="noreferrer">{COMPANY_WEBSITE}</a>
    </div>
  );
}

/** A short message page, centred (sign-in rule 49): a title, a line or two, at most one button and one link. */
function Message({ title, lines = [], children, link }) {
  return (
    <Frame message>
      <PageOpening title={title} />
      {lines.filter(Boolean).map((l) => <p key={l} className="cc-quiet oc-say" role="status">{l}</p>)}
      {children}
      {link !== undefined && <Foot link={link} />}
    </Frame>
  );
}

/** One black button, full width, as the booking page's. */
const Main = ({ children, onClick, busy = false }) => (
  <Button variant="primary" className="cc-book-go" aria-busy={busy || undefined} onClick={onClick}>{children}</Button>
);

// ---------------------------------------------------------------- run out, and Send my new link

function RunOut({ token, link }) {
  const [sent, setSent] = useState(false);
  const [problem, setProblem] = useState(null);
  const busy = useRef(false);
  const send = async () => {
    if (busy.current) return;
    if (!isOnline()) { setProblem(LINK.offline); return; }
    busy.current = true;
    setProblem(null);
    const a = await askLinkServer('renew', { token });
    busy.current = false;
    // Only an email that went says "Check your email" (the functionality tester, 1 Dec); one sent in the last few
    // minutes says so; anything else says plainly that nothing went.
    if (a.ok && a.status === 'sent') { setSent(true); return; }
    if (a.ok && a.status === 'recent') { setSent('recent'); return; }
    if (a.ok && a.status === 'open') { window.location.reload(); return; }
    setProblem(a.here === false || (a.ok && a.status === 'preview') ? 'New links are emailed only from the live site.' : a.message || 'That didn’t send. Try again in a moment.');
  };
  if (sent === 'recent') return <Message title={LINK.sentTitle} lines={['We sent your new link a few minutes ago.', LINK.sentNote]} />;
  if (sent) return <Message title={LINK.sentTitle} lines={[LINK.sentLine(link.coach_first), LINK.sentNote]} />;
  return (
    <Message title={LINK.runOutTitle} lines={[LINK.runOutLine]} link={{ has_account: false }}>
      {problem && <MistakeLine>{problem}</MistakeLine>}
      <div className="oc-acts"><Main onClick={send}>{LINK.runOutButton}</Main></div>
      <p className="cc-book-note oc-after">{LINK.runOutNote(link.coach_first)}</p>
    </Message>
  );
}

// ---------------------------------------------------------------- the agreement

/** The clauses as the reader sees them: 065's stored clauses with the choice applied, else run 1's sections. */
function readerClauses(version, choice) {
  const stored = Array.isArray(version?.clauses) ? version.clauses : [];
  if (stored.some(isNewClause)) return resolveChoice(stored, choice);
  return agreementSections(version).filter((c) => c.title).map((c) => ({ key: c.key, number: c.number, title: c.title, paragraphs: c.paragraphs }));
}
function readerPoints(version, choice, clauses, today) {
  const t = version?.terms || {};
  if ((version?.clauses || []).some(isNewClause) && t.kind) {
    const now = version.signedAt ? agreementNow(version.now || {}, t) : null;
    const shown = now?.end && now.end !== t.endsOn ? { ...t, endsOn: now.end } : t;
    try { return mainPoints(shown, { choice, seesMoney: !version.fundedBy, clauses, paused: now?.paused || null, endingOn: now?.endingOn || null, today, signedDay: signedDayOf(version) }); } catch { /* the older rows below */ }
  }
  return glanceRows(version);
}

/** "This agreement is between The Clarity Project LTD, company number 12817337, and Priya Mehta." */
function partiesLine(business, clientName) {
  const name = String(business?.company_name || '').trim();
  if (!name || !clientName) return null;
  const number = String(business?.company_number || '').trim();
  return `This agreement is between ${name}${number ? `, company number ${number},` : ''} and ${clientName}.`;
}

function Signed({ token, link, version, emailed }) {
  const [problem, setProblem] = useState(null);
  // Whether the server's part is here (it isn't on the local stand-in): asked once with an empty ask, never a PDF.
  const [serverHere, setServerHere] = useState(null);
  useEffect(() => { let live = true; askLinkServer('ping').then((a) => { if (live) setServerHere(a.here !== false); }); return () => { live = false; }; }, []);
  const busy = useRef(false);
  const terms = { ...(version.terms || {}), fundedBy: version.fundedBy || null };
  const first = link.first_invoice;
  const paid = first?.status === 'paid';
  // What is settled at signing (M28's firstPay): a self-funded client's first invoice; an organisation settles nothing here.
  let amount = 0;
  try { amount = selfFunded(terms) && !version.amends ? firstPayment(terms, version.settleChoice || 'upfront', terms.extrasChosen || []) : 0; } catch { amount = 0; }
  // An invoice from this agreement already out and not settled (fix list 4, ff): Settle my invoice opens Stripe's own
  // page straight away, above Download my signed agreement, as M29's Signed screen.
  const unpaid = first?.status === 'sent' && /^https:\/\//.test(String(first.hosted_url || ''));
  const owes = (amount > 0 && !paid) || unpaid;
  const owed = unpaid && Number(first.total_minor) > 0 ? Math.round(Number(first.total_minor)) : amount;
  const settle = async () => {
    if (busy.current) return;
    if (unpaid) { window.location.assign(first.hosted_url); return; }
    if (!isOnline()) { setProblem(LINK.offline); return; }
    busy.current = true;
    setProblem(null);
    const a = await askLinkServer('settle', { token });
    busy.current = false;
    if (a.ok && a.url) { window.location.assign(a.url); return; }
    if (a.ok && a.settled) { setProblem(null); window.location.reload(); return; }
    // No server here (the local stand-in): Stripe's page when the invoice is already out, else what's true.
    if (a.here === false && /^https:\/\//.test(String(first?.hosted_url || ''))) { window.location.assign(first.hosted_url); return; }
    setProblem(a.here === false ? 'Settling opens Stripe’s secure page on the live site.' : a.message);
  };
  const pdf = async () => {
    const a = await askLinkServer('pdf', { token });
    if (!a.ok) throw new Error(a.message || 'no pdf');
    return storedPdf(a, `${LINK.agreementTitle}.pdf`);
  };
  const download = serverHere === false
    ? <p className="cc-book-note oc-after">Your signed PDF is made on the live site.</p>
    : <PdfDownload lightOnly variant={owes ? 'text' : 'primary'} label={LINK.downloadSigned} getDocument={pdf} className={owes ? '' : 'oc-pdf-main'} />;
  return (
    <Frame message={!owes}>
      <PageOpening title={LINK.signedTitle} line={LINK.signedLine(link.coach_first, emailed)} />
      {owes && (
        <Card label={LINK.nextLabel}>
          <Row name={LINK.firstInvoice} sub={LINK.firstInvoiceNote} value={moneyText(owed, version.currency || terms.currency || 'GBP')} />
        </Card>
      )}
      {paid && <p className="cc-quiet oc-say">{LINK.settledLine}</p>}
      {problem && <MistakeLine>{problem}</MistakeLine>}
      <div className="oc-acts">
        {owes && <Main onClick={settle}>{LINK.settleFirst}</Main>}
        {download}
      </div>
      <Foot link={link} />
    </Frame>
  );
}

function AgreementLink({ token, link, reload }) {
  const [today] = useState(() => getLocalDateKey());
  const version = useMemo(() => tidyAgreements({ agreements: [link.agreement] }).agreements[0] || null, [link.agreement]);
  const terms = useMemo(() => version?.terms || {}, [version]);
  const coachFirst = link.coach_first || terms.coachFirst || '';
  const [choice, setChoice] = useState(null);
  const fullTerms = { ...terms, fundedBy: version?.fundedBy || terms.fundedBy || null };
  const self = selfFunded(fullTerms);
  const shownChoice = choice || version?.settleChoice || terms.choice || 'upfront';
  const clauses = useMemo(() => readerClauses(version, shownChoice), [version, shownChoice]);
  const points = useMemo(() => readerPoints(version, shownChoice, clauses, today), [version, shownChoice, clauses, today]);
  const [agreed, setAgreed] = useState(false);
  const [startNow, setStartNow] = useState(false);
  // The two signing choices (086): unticked to start with, apart from the agreement's tick, never needed to sign.
  const [health, setHealth] = useState(false);
  const [noRecording, setNoRecording] = useState(false);
  const [name, setName] = useState(() => (typeof terms.clientName === 'string' ? terms.clientName : ''));
  const [need, setNeed] = useState(null);
  const [problem, setProblem] = useState(null);
  const [askProblem, setAskProblem] = useState(null);
  const [asked, setAsked] = useState(null);
  const [signed, setSigned] = useState(null); // { emailed }
  const sigRef = useRef(null);
  const busy = useRef(false);

  if (!version) return <Message title={LINK.endedTitle} lines={[LINK.endedLine(coachFirst)]} />;
  if (signed || version.signedAt) return <Signed token={token} link={link} version={version} emailed={signed?.emailed === true} />;

  const pending = asked ? { clauseKey: asked } : version.changePending;
  const runOut = version.expiresOn && version.expiresOn < today;
  const notNewest = version.current === false;
  const blocked = pending || runOut || notNewest;
  const blockLine = pending ? pendingLine(pendingClause({ clause_key: pending.clauseKey, title: pending.title }, clauses), coachFirst)
    : runOut ? `This agreement has run out. Ask ${coachName(coachFirst)} to open it again.`
      : 'A newer version of this agreement has been sent, so ask for its link to sign.';
  const sendAsk = async (clause, typed) => {
    setAskProblem(null);
    if (!isOnline()) { setAskProblem(LINK.offline); return; }
    try {
      const r = await askChangeByLink(token, clause.key, typed);
      if (!r.ok) { setAskProblem(r.message); return; }
      setAsked(clause.key);
      reload();
    } catch { setAskProblem(failedWords()); }
  };

  const sign = async () => {
    // One coral line at a time, above the button (M29): the tick first, then the name, then the signature.
    if (!agreed) { setNeed(LINK.tickNeeded); return; }
    if (String(name).trim().length < 3) { setNeed('Type your full name to sign.'); return; }
    if (!sigRef.current?.has()) { setNeed(LINK.signatureNeeded); return; }
    const typed = Boolean(sigRef.current?.typed);
    const image = typed ? '' : sigRef.current?.image();
    if (!typed && !image) { setNeed(LINK.signatureNeeded); return; }
    if (busy.current) return;
    if (!isOnline()) { setProblem(LINK.offline); return; }
    busy.current = true;
    setNeed(null);
    setProblem(null);
    const body = { token, name: name.trim(), ...(typed ? { typed: name.trim() } : { image }), fingerprint: link.fingerprint || '',
      startNow: self && coolingApplies(terms) && !version.amends ? startNow : false, choice: shownChoice, healthConsent: health, noRecording };
    let a = await askLinkServer('sign', body);
    if (a.here === false) {
      // The local stand-in (no server): straight to the database's own signing, as the server does.
      try {
        const r = await signByLinkHere(token, body);
        a = r.ok ? { ok: true, emailed: false } : { ok: false, message: r.message };
      } catch { a = { ok: false, message: failedWords() }; }
    }
    busy.current = false;
    // Signed already in another tab: show it signed rather than a refusal (the break-it tester, 1 Dec).
    if (!a.ok && /already signed/i.test(String(a.message || ''))) { reload(); return; }
    if (!a.ok) { setProblem(a.message); return; }
    setSigned({ emailed: a.emailed === true });
    reload();
  };

  const parties = partiesLine(link.business, terms.clientName);
  const coachSigned = version.coachSignedAt ? `${coachName(coachFirst, { start: true })} signed it on ${dayWords(new Date(version.coachSignedAt), deviceZone())}.` : null;
  const note = version.personalNote || terms.personalNote;
  return (
    <Frame>
      <PageOpening label={version.version ? `Version ${version.version}` : null} title={LINK.agreementTitle} line={blocked ? null : LINK.readTime} />
      {blocked && <p className="cl-say cl-blocked" role="status">{blockLine}</p>}
      {!blocked && note && <p className="cl-quote">{`“${String(note).trim()}”`}</p>}
      {askProblem && <MistakeLine>{askProblem}</MistakeLine>}
      <PointsCard points={points} label={LINK.mainPoints} />
      <div className="oc-full">
        {parties && <p className="cc-book-note oc-parties">{parties}</p>}
        <ClausesCard clauses={clauses} idPrefix="oc" label={LINK.fullAgreement} ask={blocked ? null : { coachFirst, onSend: sendAsk }} />
      </div>
      {!blocked && (
        <Card label={LINK.signLabel} className="oc-sign">
          <Checkbox checked={agreed} onChange={(v) => { setAgreed(v); setNeed(null); }}>{AGREE_TICK}</Checkbox>
          {self && coolingApplies(terms) && !version.amends && <Checkbox checked={startNow} onChange={setStartNow}>{START_NOW_LINE}</Checkbox>}
          <TextField label={FULL_NAME} autoComplete="name" value={name} maxLength={160} onChange={(e) => { setName(e.target.value); setNeed(null); }} />
          <SignBox ref={sigRef} name={name} startTyped={false} onChange={() => setNeed(null)} />
          <SigningChoices coachFirst={coachFirst} health={health} onHealth={setHealth} noRecording={noRecording} onNoRecording={setNoRecording} />
          <SettleSwitch terms={fullTerms} value={shownChoice} onChange={setChoice} chosenExtras={terms.extrasChosen} />
        </Card>
      )}
      {!blocked && (
        <>
          {need && <MistakeLine>{need}</MistakeLine>}
          {problem && <MistakeLine>{problem}</MistakeLine>}
          <div className="oc-acts"><Main onClick={sign}>{LINK.signButton}</Main></div>
          {coachSigned && <p className="cc-book-note oc-after">{coachSigned}</p>}
        </>
      )}
      <Foot link={link} />
    </Frame>
  );
}

// ---------------------------------------------------------------- times (book and move)

function useLinkTimes(token, on, aheadWeeks = 4, ask = null) {
  const [starts, setStarts] = useState(null);
  const load = useCallback(async () => {
    setStarts(null);
    try {
      const now = Date.now();
      setStarts(await linkTimes(token, new Date(now), new Date(now + Math.min(45, aheadWeeks * 7) * DAY_MS), ask));
    } catch { setStarts([]); }
  }, [token, aheadWeeks, ask]);
  useEffect(() => { if (on) load(); }, [on, load]);
  return [starts, load];
}

function Picker({ token, on, zone, setZone, minutes, chosen, setChosen, aheadWeeks, ask = null, current = null }) {
  const [starts] = useLinkTimes(token, on, aheadWeeks, ask);
  return (
    <>
      {starts === null ? <div role="status" aria-label="Loading" /> : (
        <TimePicker starts={starts} zone={zone} minutes={minutes} chosen={chosen} onChoose={setChosen} current={current} everyTime /* 19:24 §4 (h4): every free time, early and late too; B578: a Move's own time marked */ />
      )}
      <ZoneLine zone={zone} onZone={(z) => { setZone(z); setChosen(null); }} />
    </>
  );
}

// ---------------------------------------------------------------- a coaching session

function SessionLink({ token, link, reload }) {
  const s = link.session;
  const coachFirst = link.coach_first;
  const [zone, setZone] = useState(() => (isZone(s?.time_zone) ? s.time_zone : deviceZone()));
  const [view, setView] = useState('view'); // view | move | late_move | cancel | moved | cancelled
  const [chosen, setChosen] = useState(null);
  const [problem, setProblem] = useState(null);
  const [moved, setMoved] = useState(null);
  const [emailed, setEmailed] = useState(false);
  const [bookToken, setBookToken] = useState(null);
  const [calendarGone, setCalendarGone] = useState(false);
  // After a cancel (or a move inside the notice, which cancels the old time): the calendar's own cancellation, when the
  // portal sent the invite.
  const cancelInvite = () => askLinkServer('cancel_email', { token }).then((a) => setCalendarGone(a.ok && a.emailed === true));
  const busy = useRef(false);
  const holiday = useHolidayLine(chosen, zone);
  // Follow-up 17 (099): past the coach's cut-off, Move and Cancel give way to "Contact Tim to change it".
  const [cutoff, setCutoff] = useState(null);
  useEffect(() => { let on = true; cutoffByLink(token).then((h) => { if (on) setCutoff(h); }); return () => { on = false; }; }, [token]);
  const go = (v) => { setView(v); setProblem(null); if (v === 'move') setChosen(null); };
  // B490 (198): while coaching is paused, Move says so first (B467's line) over the times after the pause, which
  // link_times already keeps to; an open-ended pause has no times to offer, so the line stands alone.
  const [pause, setPause] = useState(undefined);
  const askPause = useCallback(() => pauseByLink(token).then((p) => setPause(pauseOf({ paused: p }))), [token]);
  useEffect(() => { if (view === 'move') askPause(); }, [view, askPause]);

  if (link.state === 'cancelled' || view === 'cancelled') {
    // Only what's true (Claude's call, 1 Dec): the calendar's own cancellation went when the portal had sent the invite;
    // otherwise the client removes it from their own calendar.
    return (
      <Message title={LINK.cancelledTitle} lines={[LINK.cancelledLine(coachFirst), calendarGone ? null : LINK.removeYourself]} link={link}>
        {bookToken && <div className="oc-acts"><a className="ds-btn ds-btn--primary cc-book-go" href={`/l/${bookToken}`}>{LINK.bookAgain}</a></div>}
      </Message>
    );
  }
  if (!s) return <Message title={LINK.endedTitle} lines={[LINK.endedLine(coachFirst)]} />;
  if (view === 'moved' && moved) {
    return <Message title={LINK.movedTitle} lines={[movedLine(coachFirst, moved.starts_at, zone), emailed ? LINK.inviteOnItsWay : null]} link={link} />;
  }
  const total = Number.isInteger(s.total) ? s.total : null;
  const when = sessionWhen(s.starts_at, s.minutes, zone);
  if (s.outcome === 'late_cancel' || s.outcome === 'moved') {
    // Cancelled (or moved) inside the notice: kept as used, and said so (the functionality tester, 1 Dec).
    return <Message title={LINK.cancelledTitle} lines={[`Your coaching session on ${atWords(s.starts_at, zone)} was cancelled.`]} link={link} />;
  }
  if (s.past || s.outcome) {
    return <Message title={LINK.sessionTitle} lines={[when, LINK.pastLine]} link={link} />;
  }

  const doMove = async (lateOk = false) => {
    if (busy.current) return;
    if (!chosen) { setProblem(LINK.pick); return; }
    // B544: its own time is no change: back to the session as it was, nothing sent, nothing said (Google Calendar).
    if (isOwnTime(chosen, s.starts_at)) { go('view'); setChosen(null); return; }
    if (!isOnline()) { setProblem(LINK.offline); return; }
    busy.current = true;
    setProblem(null);
    try {
      const r = await moveByLink(token, chosen, lateOk);
      const st = r.ok ? r.data?.status : null;
      if (st === 'late') { setView('late_move'); return; }
      // B575 (204): the server's own word that its own time is no change: back to the session, nothing said.
      if (st === 'unchanged') { go('view'); setChosen(null); return; }
      if (st === 'too_late') { setCutoff(r.data.cutoff_hours ?? cutoff ?? 24); go('view'); return; }
      if (st === 'moved') {
        setMoved(r.data);
        setView('moved');
        askLinkServer('session_email', { token, sessionId: r.data.session_id, what: 'moved' }).then((a) => setEmailed(a.ok && a.emailed === true));
        if (r.data.late) cancelInvite();
        return;
      }
      if (st === 'paused') { setChosen(null); setPause(pauseOf(r.data)); setView('move'); setProblem(pausedBookingLine({ to: pauseOf(r.data)?.to, coach: coachFirst, today: dayIn(zone) })); return; }
      setProblem(st === 'taken' ? 'That time has just gone. Choose another.' : st === 'cooling' ? coolingLine(r.data.bookable_from, zone) : r.message || LINK.didntLoad);
    } catch { setProblem(failedWords()); } finally { busy.current = false; }
  };
  const doCancel = async (lateOk = false) => {
    if (busy.current) return;
    if (!isOnline()) { setProblem(LINK.offline); return; }
    busy.current = true;
    setProblem(null);
    try {
      const r = await cancelByLink(token, lateOk || s.late);
      const st = r.ok ? r.data?.status : null;
      if (st === 'cancelled') { setBookToken(isToken(r.data.book_token) ? r.data.book_token : null); setView('cancelled'); cancelInvite(); return; }
      if (st === 'late') { reload(); return; }
      if (st === 'too_late') { setCutoff(r.data.cutoff_hours ?? cutoff ?? 24); go('view'); return; }
      setProblem(r.message || LINK.didntLoad);
    } catch { setProblem(failedWords()); } finally { busy.current = false; }
  };

  const back = <MoreLink back className="cc-book-back" onClick={() => go('view')}>{LINK.sessionTitle}</MoreLink>;
  if (view === 'late_move' && chosen) {
    // Inside the notice: a check before it moves, as the cancel's (the UI tester: the new time named, no picker words).
    return (
      <Frame>
        <MoreLink back className="cc-book-back" onClick={() => setView('move')}>{LINK.moveTitle}</MoreLink>
        <PageOpening title="Move it?" line={`Your coaching session moves to ${atWords(chosen, zone)}.`} />
        <Card><p className="oc-b">{lateMoveLine(s.notice_hours, total)}</p><p className="cc-book-note">{`Your agreement asks for ${s.notice_hours || 24} hours’ notice.`}</p></Card>
        {problem && <MistakeLine>{problem}</MistakeLine>}
        <div className="oc-acts">
          <Main onClick={() => doMove(true)}>{LINK.move}</Main>
          <button type="button" className="ds-link oc-link" onClick={() => go('view')}>{LINK.keepIt}</button>
        </div>
      </Frame>
    );
  }
  if (view === 'move' || view === 'late_move') {
    // B527 (cycle 38): a pause still to come (its first day after today) is said above the times, which link_times
    // already keeps out of it; only a pause today is inside closes or narrows Move (B490).
    const today = dayIn(zone);
    const ahead = pause && pause.from && pause.from > today ? pause : null;
    const now = pause && !ahead ? pause : null;
    const mail = now && !now.to ? pausedMailto(link.coach_email, { coach: coachFirst, today }) : null;
    if (now && !now.to) {
      // B490 (NEXT.md 10 Dec 22:22 answer 4): an open-ended pause has no times to offer, so the page is "Coaching is
      // paused", one line, and its main action is "Email Alex" (a message in the client's own words), never a picker's title.
      return (
        <Frame>
          {back}
          <PageOpening label={`Moving ${atWords(s.starts_at, zone).replace(' at ', ', ')}`} title={LINK.pausedTitle} line={LINK.pausedLine(coachFirst)} />
          {problem && problem !== pausedBookingLine({ to: null, coach: coachFirst, today }) && <MistakeLine>{problem}</MistakeLine>}
          {mail && <div className="oc-acts"><a className="ds-btn ds-btn--primary cc-book-go" data-action="email-coach" href={mail}>{pausedEmailWords(coachFirst)}</a></div>}
        </Frame>
      );
    }
    return (
      <Frame>
        {back}
        <PageOpening label={`Moving ${atWords(s.starts_at, zone).replace(' at ', ', ')}`} title={LINK.moveTitle} line={LINK.dayThenTime} />
        {now && !problem && <p className="cc-book-read" role="status" data-line="paused">{pausedBookingLine({ to: now.to, coach: coachFirst, today })}</p>}
        {ahead && <p className="cc-book-read" role="status" data-line="pause-ahead">{pauseAheadLine(ahead, today)}</p>}
        {pause === undefined ? <div role="status" aria-label="Loading" /> : (
          <Picker token={token} on zone={zone} setZone={setZone} minutes={s.minutes} current={s.starts_at} chosen={chosen} setChosen={(c) => { setChosen(c); setProblem(null); }} />
        )}
        {holiday && <p className="cc-book-read" role="status">{holiday}</p>}
        {problem && <MistakeLine>{problem}</MistakeLine>}
        {pause !== undefined && <div className="oc-acts"><Main onClick={() => doMove(false)}>{LINK.move}</Main></div>}
      </Frame>
    );
  }
  if (view === 'cancel') {
    const n = cancelNotice({ late: s.late, noticeHours: s.notice_hours, total });
    return (
      <Frame>
        {back}
        <PageOpening title={LINK.cancelTitle} line={cancelWhen(s.starts_at, zone)} />
        <Card><p className="oc-b">{n.line}</p>{n.note && <p className="cc-book-note">{n.note}</p>}</Card>
        {problem && <MistakeLine>{problem}</MistakeLine>}
        <div className="oc-acts">
          <Main onClick={() => doCancel(s.late)}>{LINK.cancel}</Main>
          {s.late && /@/.test(String(link.coach_email || ''))
            ? <a className="ds-link oc-link" href={`mailto:${link.coach_email}`}>{LINK.messageCoach(coachFirst)}</a>
            : <button type="button" className="ds-link oc-link" onClick={() => go('view')}>{LINK.keepIt}</button>}
        </div>
      </Frame>
    );
  }

  const join = () => {
    if (/^https:\/\//.test(String(s.meeting_link || ''))) { window.open(s.meeting_link, '_blank', 'noopener'); return; }
    setProblem(LINK.joinLater);
  };
  const number = sessionOf(s.number, total);
  const tooLate = cutoff != null && pastCutoff(s.starts_at, new Date(), cutoff);
  const zoom = s.place_kind !== 'in_person' && s.place_kind !== 'phone';
  // M29: Join on Zoom is the page's one black button once the session has its meeting link; until then, one line says
  // where it will be (fix list 4, gg).
  const joinable = zoom && Boolean(s.has_meeting_link || /^https:\/\//.test(String(s.meeting_link || '')));
  return (
    <Frame>
      <PageOpening title={LINK.sessionTitleWith(coachFirst)} line={when} />
      <Card>
        {number && <Row name="Session" value={number} />}
        <Row name="Where" value={zoom ? 'Zoom' : s.location || (s.place_kind === 'phone' ? 'By phone' : 'In person')} />
      </Card>
      {zoom && !joinable && <p className="cc-book-note oc-zoom-later">{LINK.zoomLater}</p>}
      {problem && <MistakeLine>{problem}</MistakeLine>}
      <div className="oc-acts">
        {joinable && <Main onClick={join}>{LINK.join}</Main>}
        {tooLate ? (
          <>
            <p className="cc-book-note" role="note" data-past-cutoff="true">{cutoffLine(coachFirst, cutoff)}</p>
            {/@/.test(String(link.coach_email || ''))
              && <a className="ds-link oc-link" href={`mailto:${link.coach_email}?subject=${encodeURIComponent('My coaching session')}&body=${encodeURIComponent(cutoffMessage(coachFirst, when))}`}>{cutoffButton(coachFirst)}</a>}
          </>
        ) : (
          <>
            <button type="button" className="ds-link oc-link" onClick={() => go('move')}>{LINK.move}</button>
            <button type="button" className="ds-link oc-link" onClick={() => go('cancel')}>{LINK.cancel}</button>
          </>
        )}
      </div>
      <Foot link={link} />
    </Frame>
  );
}

// ---------------------------------------------------------------- booking the next session

/** "on Zoom", "by phone", "in person": where a booking link's session is (item 61). */
const PLACE_WORDS = { zoom: 'on Zoom', phone: 'by phone', in_person: 'in person' };

function BookLink({ token, link }) {
  const b = link.book || {};
  const coachFirst = link.coach_first;
  const [zone, setZone] = useState(() => (isZone(link.time_zone) ? link.time_zone : deviceZone()));
  const [chosen, setChosen] = useState(null);
  const [problem, setProblem] = useState(null);
  const [booked, setBooked] = useState(null);
  const [emailed, setEmailed] = useState(false);
  const [round, setRound] = useState(0);
  const busy = useRef(false);
  const holiday = useHolidayLine(chosen, zone);
  // Item 61 (118): the lengths the engagement offers, the usual first (several: picked here), and where it is.
  const lengths = Array.isArray(b.lengths) ? b.lengths.map(Number).filter(sessionLengthOk) : [];
  const [length, setLength] = useState(null);
  const minutes = length || lengths[0] || b.minutes || 60;
  // 130: who calls on a phone session, asked once (they call: the place is the coach's number, "Call Tim on …").
  const [whoCalls, setWhoCalls] = useState('coach');
  useEffect(() => { let live = true; if (b.place_kind === 'phone') whoCallsByLink(token).then((w) => { if (live) setWhoCalls(w); }); return () => { live = false; }; }, [token, b.place_kind]);
  const place = { kind: ['phone', 'in_person'].includes(b.place_kind) ? b.place_kind : 'zoom', place: b.place || null, whoCalls };

  if (booked) {
    return <Message title={LINK.bookedTitle} lines={[`${atWords(booked.starts_at, zone)}.`, emailed ? LINK.bookedInvite : null]} link={link} />;
  }
  if (b.settle_first) {
    return (
      <Message title={LINK.bookTitle} lines={[LINK.settleFirstLine]} link={link}>
        {/^https:\/\//.test(String(b.settle_url || '')) && <div className="oc-acts"><a className="ds-btn ds-btn--primary cc-book-go" href={b.settle_url}>{LINK.settleFirst}</a></div>}
      </Message>
    );
  }
  // B467 (195): while the agreement is paused, the pause is said with no times (Calendly hides a host's slots while away).
  // B490 (cycle 37): its one action is "Email Alex", a message to the coach (NEXT.md 10 Dec 18:22 4a).
  if (pauseOf(b)) {
    const mail = pausedMailto(link.coach_email, { to: pauseOf(b).to, coach: coachFirst, today: dayIn(zone) });
    return (
      <Message title={LINK.bookTitle} lines={[pausedBookingLine({ to: pauseOf(b).to, coach: coachFirst, today: dayIn(zone) })]} link={link}>
        {mail && <div className="oc-acts"><a className="ds-link oc-link" data-action="email-coach" href={mail}>{pausedEmailWords(coachFirst)}</a></div>}
      </Message>
    );
  }
  if (b.none_left) return <Message title={LINK.bookTitle} lines={[LINK.noneLeft(coachFirst)]} link={link} />;
  // The next session is booked already: one waiting at a time (073's link_book).
  if (b.upcoming) return <Message title={LINK.bookedTitle} lines={[`Your next coaching session is on ${atWords(b.upcoming, zone)}.`]} link={link} />;

  const book = async () => {
    if (busy.current) return;
    if (!chosen) { setProblem(LINK.pick); return; }
    if (!isOnline()) { setProblem(LINK.offline); return; }
    busy.current = true;
    setProblem(null);
    try {
      const r = await bookByLink(token, chosen, lengths.length > 1 ? minutes : null);
      const st = r.ok ? r.data?.status : null;
      if (st === 'booked') {
        setBooked(r.data);
        askLinkServer('session_email', { token, sessionId: r.data.session_id, what: 'booked' }).then((a) => setEmailed(a.ok && a.emailed === true));
        return;
      }
      if (st === 'taken') { setChosen(null); setRound((n) => n + 1); setProblem('That time has just gone. Choose another.'); return; }
      if (st === 'booked_already') { setBooked({ starts_at: r.data.starts_at }); return; }
      if (st === 'paused') { setChosen(null); setProblem(pausedBookingLine({ to: pauseOf(r.data)?.to, coach: coachFirst, today: dayIn(zone) })); return; }
      setProblem(st === 'cooling' ? coolingLine(r.data.bookable_from, zone) : st === 'none_left' ? LINK.noneLeft(coachFirst)
        : st === 'settle_first' ? LINK.settleFirstLine : r.message || LINK.didntLoad);
    } catch { setProblem(failedWords()); } finally { busy.current = false; }
  };
  const lines = [`Your next coaching session${lengths.length > 1 ? '' : `, ${minutes} minutes`} ${PLACE_WORDS[place.kind]}.`, LINK.dayThenTime];
  const next = sessionOf(b.next, b.total);
  return (
    <Frame>
      <PageOpening label={link.coach_full || null} title={LINK.bookTitle} line={lines[0]} />
      <p className="ds-open-line oc-line2">{lines[1]}</p>
      {b.bookable_from && <p className="cc-book-note">{coolingLine(b.bookable_from, zone)}</p>}
      {place.kind !== 'zoom' && <p className="cc-book-note">{clientPlaceLine(place, coachFirst)}</p>}
      {lengths.length > 1 && (
        <div className="cc-field oc-length"><InlineChoice label="How long?" options={lengths.map((m) => ({ value: String(m), label: `${m} minutes` }))} value={String(minutes)} onChange={(v) => { setLength(Number(v)); setChosen(null); setProblem(null); }} /></div>
      )}
      <Picker key={`${round}:${minutes}`} token={token} on zone={zone} setZone={setZone} minutes={minutes} ask={lengths.length > 1 ? minutes : null} chosen={chosen} setChosen={(c) => { setChosen(c); setProblem(null); }} aheadWeeks={b.ahead_weeks || 4} />
      {holiday && <p className="cc-book-read" role="status">{holiday}</p>}
      {/* B124 (140): once a time is chosen, what the session costs, for a client charged per booking (Calendly's way). */}
      {chosen && bookingPriceLine(b.price, minutes) && <p className="cc-book-note" data-line="booking-price">{bookingPriceLine(b.price, minutes)}</p>}
      {problem && <MistakeLine>{problem}</MistakeLine>}
      <div className="oc-acts"><Main onClick={book}>{LINK.bookButton}</Main></div>
      {next && <p className="cc-book-note oc-after">{`Session ${next}.`}</p>}
      <Foot link={link} />
    </Frame>
  );
}

// ---------------------------------------------------------------- session summaries

function SummaryLink({ link, openItem }) {
  const s = link.summary;
  const coachFirst = link.coach_first;
  const zone = isZone(link.time_zone) ? link.time_zone : deviceZone();
  if (!s) return <Message title={LINK.summaryTitle} lines={[LINK.noSummary(coachFirst)]} link={link} />;
  const earlier = Array.isArray(link.earlier) ? link.earlier : [];
  const actions = Array.isArray(s.actions) ? s.actions : [];
  return (
    <Frame>
      <PageOpening label={dayWords(new Date(s.starts_at), zone)} title={LINK.summaryTitle} line={LINK.summaryLine(coachFirst)} />
      <Card label={LINK.talkedAbout}>
        {recapParagraphs(s.recap).map((p, i) => <p key={`${i}:${p.slice(0, 12)}`} className="oc-b">{p}</p>)}
      </Card>
      {actions.length > 0 && (
        <Card label={LINK.committedTo}>
          {actions.map((a, i) => <Row key={`${i}:${a.title}`} name={a.title} value={a.done ? LINK.done : null} />)}
        </Card>
      )}
      {earlier.length > 0 && (
        <Card label={LINK.earlier}>
          <Rows label={LINK.earlier}>
            {earlier.map((e) => {
              // Two summaries on one day are told apart by their times (UI tester, 2 Dec).
              const day = dayWords(new Date(e.starts_at), zone);
              const twin = [s, ...earlier].some((x) => x.id !== e.id && dayWords(new Date(x.starts_at), zone) === day);
              const name = twin ? `${day}, ${clockWords(new Date(e.starts_at), zone)}` : day;
              return <Row key={e.id} name={name} value={<Chevron direction="right" />} onClick={() => openItem(e.id)} label={`Open the summary from ${name}`} />;
            })}
          </Rows>
        </Card>
      )}
      <p className="cc-book-note oc-after">{LINK.onlyYou(coachFirst)}</p>
      <Foot link={link} />
    </Frame>
  );
}

// ---------------------------------------------------------------- a block of hours

function HoursLink({ link }) {
  const h = link.hours;
  const coachFirst = link.coach_first;
  if (!h) return <Message title={LINK.hoursTitle(coachFirst)} lines={[LINK.endedLine(coachFirst)]} link={link} />;
  const left = hoursLeftParts(h.block_minutes, h.used_minutes);
  const share = h.block_minutes > 0 ? Math.min(100, Math.round((h.used_minutes / h.block_minutes) * 100)) : 0;
  const entries = Array.isArray(h.entries) ? h.entries : [];
  const thisYear = Number(getLocalDateKey().slice(0, 4));
  return (
    <Frame>
      <PageOpening title={LINK.hoursTitle(coachFirst)} line={h.work ? `For ${workWords(h.work)}.` : null} />
      <Card>
        {h.block_minutes ? <Figure value={left.figure} unit={left.unit} /> : null}
        {h.block_minutes ? <div className="oc-meter" aria-hidden="true"><i style={{ width: `${share}%` }} /></div> : null}
        <p className="cc-book-note oc-used">{usedLine(h.used_minutes)}</p>
      </Card>
      <Card label={LINK.hoursUsed}>
        {entries.length === 0 ? <p className="cc-book-note">{LINK.noHoursYet}</p> : entries.map((e, i) => (
          <Row key={`${e.day}:${i}`} name={e.note || 'Time logged'} sub={dayKeyWords(e.day, { year: Number(String(e.day).slice(0, 4)) !== thisYear })} value={hoursWords(e.minutes)} />
        ))}
      </Card>
      <Foot link={link} />
    </Frame>
  );
}

// ---------------------------------------------------------------- the page

export default function OneClickPage() {
  const { token: raw } = useParams();
  const token = String(raw || '').toLowerCase();
  const [item, setItem] = useState(null);
  const [state, setState] = useState({ loading: true, link: null, problem: null });
  const load = useCallback(async () => {
    if (!isToken(token)) { setState({ loading: false, link: null, problem: null }); return; }
    if (!isOnline()) { setState({ loading: false, link: null, problem: LINK.offline }); return; }
    try {
      const r = await openLink(token, item);
      // B303 (172): an agreement link that reads ended asks whether the coach withdrew the agreement, so it can say so.
      const withdrawn = r.ok && r.data?.kind === 'agreement' && r.data?.state === 'ended' ? await withdrawnByLink(token) : false;
      setState({ loading: false, link: r.ok ? (withdrawn ? { ...r.data, withdrawn: true } : r.data) : null, problem: r.ok ? null : r.message });
    } catch { setState({ loading: false, link: null, problem: failedWords() }); }
  }, [token, item]);
  useEffect(() => { load(); }, [load]);
  const link = state.link;
  useEffect(() => {
    const titles = { agreement: LINK.agreementTitle, session: LINK.sessionTitle, book: LINK.bookTitle, summary: LINK.summaryTitle, hours: LINK.hoursTitle(null) };
    document.title = link?.kind && titles[link.kind] ? `${titles[link.kind]}, The Clarity Project` : 'The Clarity Project';
  }, [link?.kind]);
  const openItem = (id) => { setItem(id); window.scrollTo(0, 0); };

  if (state.loading) return <Frame message><div role="status" aria-label="Loading" /></Frame>;
  if (state.problem) return <Message title={LINK.endedTitle} lines={[state.problem]} />;
  if (!link) return <Message title={LINK.endedTitle} lines={[LINK.endedLine(null)]} />;
  if (link.state === 'run_out') return <RunOut token={token} link={link} />;
  if (link.state === 'ended') {
    if (link.withdrawn) return <Message title={LINK.agreementTitle} lines={[LINK.withdrawnLine(link.coach_first)]} />;
    // FK14 (9 Dec): a link the coach ended says who ended it, with no self-service resend (156's `ended_by`).
    if (link.ended_by === 'coach') return <Message title={LINK.endedTitle} lines={[LINK.coachEndedLine(link.coach_first)]} />;
    return <Message title={LINK.endedTitle} lines={[link.kind === 'summary' ? LINK.summaryEndedLine(link.coach_first) : LINK.endedLine(link.coach_first)]} />;
  }
  if (link.kind === 'agreement') return <AgreementLink token={token} link={link} reload={load} />;
  if (link.kind === 'session') return <SessionLink token={token} link={link} reload={load} />;
  if (link.kind === 'book') return <BookLink token={token} link={link} />;
  if (link.kind === 'summary') return <SummaryLink link={link} openItem={openItem} />;
  if (link.kind === 'hours') return <HoursLink link={link} />;
  return <Message title={LINK.endedTitle} lines={[LINK.endedLine(link.coach_first)]} />;
}

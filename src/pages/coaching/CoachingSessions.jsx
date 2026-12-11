import { useCallback, useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { showOpened } from '../../lib/keepPlace';
import { Button, Card, Empty, InlineChoice, useToast } from '../../components/design';
import { TimePicker } from '../coach/TimePicker';
import { useCoach } from '../../components/design/coachContext';
import { chatWays, openChat } from '../../lib/contactCoach';
import { dayIn, deviceZone, zoneLabel } from '../../lib/time/index.js';
import { pauseAheadLine, pauseOf, pausedBookingLine, pausedEmailWords, pausedMailto } from '../../lib/coaching/pausedBooking';
import { BOOKING_WORDS, bookButtonWords, bookingWords, cutoffButton, cutoffEmailWords, cutoffLine, cutoffMailto, cutoffMessage, lateLine, MY_BOOKING_DAYS, mySessionWords, pastCutoff } from '../../lib/coach/calendar';
import { isOwnTime } from '../../lib/coaching/ownTime';
import { bookMySession, cancelMySession, loadMyBookingInfo, loadMyCoachEmail, loadMyCutoff, loadMySessions, loadMyTimes, loadMyWhoCalls, moveMySession } from '../../lib/coach/bookingActions';
import { clientPlaceLine, sessionLengthOk } from '../../lib/coach/day';
import { bookingPriceLine } from '../../lib/coach/engagementInvoice';
import { askNoticesNow } from '../../lib/coach/noticeAsk';

// A client's own sessions on their Coaching page (Phase 6a run 3, step 4):
// the sessions still to come, each with Move and Cancel, and "Book a
// session" from their coach's weekly hours less anything busy. The free
// times are worked out in the database (migration 051's my_ functions), so
// a client never sees their coach's calendar. Times are in the client's own
// time, with its city's name. Moving or cancelling inside 24 hours says
// first that it uses a session (050's late cancellation). Before 051 has
// run the section says one calm line, and the database is asked once an hour.
// Follow-up 17 (Tim, 7 Dec): past the coach's cut-off (Settings, Booking; 24 hours unless Tim sets another, 099's
// my_change_cutoff) Move and Cancel give way to one line and "Contact Tim to change it", which opens the chat with
// the coach (WhatsApp or iMessage, as Chat to Tim does); the database refuses a change past it too ('too_late').
// Moving uses the same free-time picker as booking.

const DAY_MS = 86400000;
const NO_ANSWER = 'That didn’t go through. Check your connection and try again.';

/**
 * The days and times a client can choose, in their own time: the booking pages' own picker (cycle 6: the month with
 * days that have no free time greyed, any month one tap away, only free times offered; Calendly). It replaced a strip
 * of day pills whose last one was cut at 390 (C5-9).
 */
function Times({ starts, zone, minutes, chosen, onChoose, current = null }) {
  // NEXT.md 8 Dec 19:24 §4 (h4): every free time in the client's own zone, early and late ones too (Calendly).
  // B578: a Move marks the session's own time "Current time".
  return <TimePicker starts={starts} zone={zone} minutes={minutes} chosen={chosen} onChoose={onChoose} current={current} everyTime />;
}

/**
 * "Your sessions": shown to someone with a coach.
 * @param {{ coachName?: string, ready: boolean }} props `ready`: the coaching day's tables are there (051 needs them), so the database can be asked
 */
export default function CoachingSessions({ coachName = null, ready = true, mainTaken = false, pauseAhead = null }) {
  const toast = useToast();
  const [zone] = useState(() => deviceZone());
  const [state, setState] = useState(ready ? undefined : { there: false, data: [] });
  const [mode, setMode] = useState(null); // { kind: 'book' } | { kind: 'move'|'cancel', session, late? }
  // The month replaces Book a session (or Move), so it's brought into view itself, its last week above the floating
  // Breathe button (C6-6, cycle 7), once its times have loaded.
  const bookRef = useRef(null);
  const [starts, setStarts] = useState(null);
  const opened = mode && mode.kind !== 'cancel' ? mode.kind : null;
  const loaded = starts !== null;
  useEffect(() => {
    if (!opened || !loaded) return undefined;
    const frame = requestAnimationFrame(() => showOpened(bookRef.current));
    return () => cancelAnimationFrame(frame);
  }, [opened, loaded]);
  const [chosen, setChosen] = useState(null);
  const [problem, setProblem] = useState(null);
  // B390 (cycle 31; NEXT.md 9 Dec 23:22, rule 9 point 4): a button the client must press never sits under the Breathe
  // band. Once a time is chosen (Book or Move), the step asks again with a late move, or Cancel asks, the step's foot is
  // brought just into view above the band (showOpened measures it), never a jump to the top (rule 29aq).
  const actsRef = useRef(null);
  const cancelRef = useRef(null);
  const cancelling = mode?.kind === 'cancel';
  const askedLate = Boolean(mode?.late);
  useEffect(() => {
    const el = cancelling ? cancelRef.current : chosen || askedLate ? actsRef.current : null;
    if (!el) return undefined;
    // Once the step has drawn, and again once the page has settled (the times redraw as one is chosen, and the browser
    // keeps its place round them), as keepPlaceOnReveal does: the second look scrolls only if the foot is still hidden.
    const frame = requestAnimationFrame(() => showOpened(el));
    const later = setTimeout(() => showOpened(el), 350);
    return () => { cancelAnimationFrame(frame); clearTimeout(later); };
  }, [chosen, cancelling, askedLate, starts]); // and again if the times redraw under a chosen one
  const busy = useRef(false);
  const [cutoff, setCutoff] = useState(null);
  const load = useCallback(() => loadMySessions().then(setState).catch(() => setState((was) => was || { there: true, data: [], down: true })), []);
  // 130: who calls on phone sessions ("Tim will call you on …" or "Call Tim on …"), asked with the sessions.
  const [calls, setCalls] = useState({ offer: 'coach', sessions: {} });
  useEffect(() => { if (ready) { load(); loadMyCutoff().then(setCutoff); loadMyWhoCalls().then(setCalls); } }, [ready, load]);
  const who = coachName || 'your coach';
  const coach = useCoach();
  const ways = chatWays(coach);
  const contact = (s) => { if (ways.length) openChat(ways[0], { mobile: coach.mobile, message: cutoffMessage(coachName, mySessionWords(s, zone)) }); };
  const tooLate = (s) => cutoff != null && pastCutoff(s.starts_at, new Date(), cutoff);
  // B112 (cycle 7): past the cut-off a client with no chat app to reach the coach gets the coach's email instead, asked
  // only then (142's my_coach_email), so the line is never a dead end.
  const [coachEmail, setCoachEmail] = useState(null);
  const anyTooLate = Boolean(state?.data?.some?.((s) => tooLate(s)));
  useEffect(() => { if (anyTooLate && !ways.length && coachEmail == null) loadMyCoachEmail().then((e) => setCoachEmail(e || '')); }, [anyTooLate, ways.length, coachEmail]);
  // The search's "Book my next session" (client-search.md, item 4) arrives here asking for the booking: it opens at
  // once, once the sessions are in, and only once.
  const location = useLocation();
  const askedToBook = location.state?.open === 'book';
  const booked = useRef(false);

  // Booking that's closed is said before any times (FM1): a set of sessions all booked or used shows its line where
  // the times would be, never after a day and a time are chosen. A move is never closed this way.
  const [closed, setClosed] = useState(null); // null | 'none_left' | 'no_coach' | 'paused'
  // B467 (195): the pause that closed booking ({ from, to }), said as "Coaching is paused until …" with no times.
  const [pause, setPause] = useState(null);
  // B490 (cycle 37): the paused card's one action is "Email Alex", so the coach's address is asked once it shows.
  const pausedCard = closed === 'paused';
  // B547 (cycle 40; NEXT.md 11 Dec 04:22 answer 1): booking's state is asked on load too, so while a pause runs the card
  // shows the paused line and "Email Alex" where Book a session was (Calendly's "unavailable", nothing to press), never a
  // Book button that says so only once pressed. A pause still to come leaves booking open (195 says 'open'), so Book stays.
  // undefined until asked, so Book a session never shows for a moment before the paused line replaces it.
  const [pausedNow, setPausedNow] = useState(ready ? undefined : null); // { from, to } while a pause runs today, else null
  useEffect(() => {
    if (!ready) return undefined;
    let live = true;
    loadMyBookingInfo().then((info) => {
      if (live) setPausedNow(info?.there && info.data?.status === 'paused' ? (pauseOf(info.data) || { from: null, to: null }) : null);
    }, () => { if (live) setPausedNow(null); });
    return () => { live = false; };
  }, [ready]);
  useEffect(() => { if ((pausedCard || pausedNow) && coachEmail == null) loadMyCoachEmail().then((e) => setCoachEmail(e || '')); }, [pausedCard, pausedNow, coachEmail]);
  // Item 61 (118): the lengths the engagement offers (the usual first) and where the sessions are, asked with the state.
  const [offer, setOffer] = useState(null); // { lengths: number[], place_kind, place }
  const [length, setLength] = useState(null);
  const offerOf = (data) => {
    const lengths = Array.isArray(data?.lengths) ? data.lengths.map(Number).filter(sessionLengthOk) : [];
    // B124 (140): the price of a session, only for a client charged per booking.
    return { lengths, place: { kind: ['phone', 'in_person'].includes(data?.place_kind) ? data.place_kind : 'zoom', place: data?.place || null }, price: data?.price || null };
  };
  // B505 (NEXT.md 10 Dec 19:22): Book (and Move) is the step's own confirm, so it's the black main button, as every other
  // confirm step, unless the page's opening already has its one main button (Sign my agreement waiting).
  const confirmVariant = mainTaken ? 'outline' : 'primary';
  // B512 (199): a move leaves its own session out of what's busy, so its own day and time show free.
  const loadTimes = async (minutes, sessionId = null) => {
    setStarts(null); setChosen(null);
    try { const now = Date.now(); setStarts((await loadMyTimes(new Date(now), new Date(now + MY_BOOKING_DAYS * DAY_MS), minutes, sessionId)).data); } catch { setStarts([]); setProblem(NO_ANSWER); }
  };
  const openTimes = async (next, minutes = null) => {
    setMode(next); setChosen(null); setProblem(null); setStarts(null); setClosed(null); setPause(null);
    let ask = minutes;
    if (next.kind === 'book') {
      let info = null;
      try { info = await loadMyBookingInfo(); } catch { info = null; }
      const st = info?.there && typeof info.data?.status === 'string' ? info.data.status : 'open';
      if (st !== 'open') { setPause(pauseOf(info?.data)); setClosed(st); setStarts([]); return; }
      const o = offerOf(info?.data);
      setOffer(o);
      ask = o.lengths[0] || null;
      setLength(ask);
    }
    // B490 (198): a move while coaching is paused says so first, as booking does (B467), over the times after the pause
    // (my_booking_times leaves out every time inside it); an open-ended pause has no times to offer, so it closes.
    if (next.kind === 'move') {
      let info = null;
      try { info = await loadMyBookingInfo(); } catch { info = null; }
      const p = info?.there && info.data?.status === 'paused' ? pauseOf(info.data) : null;
      setPause(p);
      if (p && !p.to) { setClosed('paused'); setStarts([]); return; }
    }
    await loadTimes(ask, next.kind === 'move' ? next.session?.session_id || null : null);
  };
  const pickLength = (v) => { setLength(Number(v)); setProblem(null); loadTimes(Number(v)); };
  const done = async (words) => { setMode(null); setChosen(null); toast.show(words); await load(); };
  const once = async (work) => {
    if (busy.current) return;
    busy.current = true;
    try { await work(); } catch { setProblem(NO_ANSWER); } finally { busy.current = false; }
  };
  const book = () => once(async () => {
    if (!chosen) { setProblem(BOOKING_WORDS.pick); return; }
    const answer = await bookMySession(chosen, length);
    const status = answer.there ? answer.data?.status : 'not_ready';
    if (status === 'booked') { askNoticesNow(); await done('Booked'); return; }
    if (status === 'paused') { setPause(pauseOf(answer.data)); setClosed('paused'); setStarts([]); setChosen(null); return; }
    setProblem(bookingWords(status));
    if (status === 'taken') openTimes({ kind: 'book' }).then(() => setProblem(bookingWords('taken')));
  });
  const move = (lateOk) => once(async () => {
    if (!chosen) { setProblem(BOOKING_WORDS.pick); return; }
    // B544: its own time is no change: Move closes quietly, nothing sent, no toast (Google Calendar).
    if (isOwnTime(chosen, mode.session.starts_at)) { setMode(null); setChosen(null); setProblem(null); return; }
    const answer = await moveMySession(mode.session.session_id, chosen, lateOk);
    const status = answer.there ? answer.data?.status : 'not_ready';
    if (status === 'moved') { askNoticesNow(); await done('Moved'); return; }
    // B575 (204): the server says its own time is no change too, so the Move closes as quietly as B544's.
    if (status === 'unchanged') { setMode(null); setChosen(null); setProblem(null); return; }
    if (status === 'late') { setMode({ ...mode, late: true }); return; }
    if (status === 'too_late') { setCutoff(answer.data?.cutoff_hours ?? cutoff ?? 24); setMode(null); await load(); return; }
    // B490 (198): a new time inside a pause is refused; the line names the pause and the times are asked again.
    if (status === 'paused') {
      const p = pauseOf(answer.data);
      setPause(p); setChosen(null); setMode({ ...mode, late: false });
      if (p && !p.to) { setClosed('paused'); setStarts([]); return; }
      await loadTimes(mode.session.minutes, mode.session.session_id);
      setProblem(pausedBookingLine({ to: p?.to, coach: coachName, today: dayIn(zone) }));
      return;
    }
    setProblem(bookingWords(status));
  });
  const cancel = (lateOk) => once(async () => {
    const answer = await cancelMySession(mode.session.session_id, lateOk);
    const status = answer.there ? answer.data?.status : 'not_ready';
    if (status === 'cancelled') { askNoticesNow(); await done('Your session is cancelled.'); return; }
    if (status === 'late') { setMode({ ...mode, late: true }); return; }
    if (status === 'too_late') { setCutoff(answer.data?.cutoff_hours ?? cutoff ?? 24); setMode(null); await load(); return; }
    setProblem(bookingWords(status));
  });

  useEffect(() => {
    if (!askedToBook || booked.current || state === undefined || mode) return;
    booked.current = true;
    openTimes({ kind: 'book' });
    // openTimes is this render's; asked once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [askedToBook, state, mode]);
  let body;
  if (state === undefined) body = <div role="status" aria-label="Loading" />;
  else if (!state.there) body = <p className="ipp-muted">{BOOKING_WORDS.not_ready}</p>;
  else {
    const late = mode?.session ? lateLine(mode.session.starts_at, new Date(), mode.kind === 'cancel' ? 'cancel' : 'move') : null;
    const priceLine = mode && mode.kind === 'book' && !closed && chosen && offer ? bookingPriceLine(offer.price, length || 60) : null;
    body = (
      <>
        {/* B549 (S39-3): no "yet", which was untrue for a client with sessions held (Calendly's "No upcoming events"). */}
        {state.data.length === 0 && !mode && <Empty>No sessions are booked with {who}.</Empty>}
        {state.data.length > 0 && (
          <ul className="coaching-sessions" aria-label="Sessions to come">
            {state.data.map((s) => (
              <li key={s.session_id} className="coaching-session" data-session-row={s.session_id} data-past-cutoff={tooLate(s) ? 'true' : 'false'}>
                <span className="coaching-session-when">{mySessionWords(s, zone)}</span>
                {s.place_kind === 'phone' || s.place_kind === 'in_person' ? <span className="coaching-note">{clientPlaceLine({ kind: s.place_kind, place: s.location, whoCalls: calls.sessions[s.session_id] || 'coach' }, coachName)}</span> : null}
                {s.meeting_link && /^https:\/\//.test(s.meeting_link) && <a className="ds-link" href={s.meeting_link} target="_blank" rel="noreferrer">Join on Zoom</a>}
                {/* B490 (cycle 37): with Not now gone from the paused card, each session keeps its own Move and Cancel
                    beside it, so the card is never a dead end (rule 13). */}
                {(!mode || pausedCard) && tooLate(s) && (
                  <span className="coaching-session-cutoff">
                    <span className="coaching-note" role="note">{cutoffLine(coachName, cutoff)}</span>
                    {ways.length > 0 && <Button variant="text" aria-label={`${cutoffButton(coachName)}: the session on ${mySessionWords(s, zone)}`} onClick={() => contact(s)}>{cutoffButton(coachName)}</Button>}
                    {ways.length === 0 && cutoffMailto(coachEmail, coachName, mySessionWords(s, zone)) && <a className="ds-link" data-cutoff-email href={cutoffMailto(coachEmail, coachName, mySessionWords(s, zone))} aria-label={`${cutoffEmailWords(coachName)} about the session on ${mySessionWords(s, zone)}`}>{cutoffEmailWords(coachName)}</a>}
                  </span>
                )}
                {(!mode || pausedCard) && !tooLate(s) && (
                  <span className="coaching-session-acts">
                    <Button variant="text" aria-label={`Move the session on ${mySessionWords(s, zone)}`} onClick={() => openTimes({ kind: 'move', session: s }, s.minutes)}>Move</Button>
                    <Button variant="text" aria-label={`Cancel the session on ${mySessionWords(s, zone)}`} onClick={() => { setMode({ kind: 'cancel', session: s }); setProblem(null); }}>Cancel</Button>
                  </span>
                )}
              </li>
            ))}
          </ul>
        )}
        {!mode && pausedNow && (
          <div className="coaching-paused" data-part="paused-now">
            <p className="coaching-ask-line" role="status" data-line="paused">{pausedBookingLine({ to: pausedNow.to, coach: coachName, today: dayIn(zone) })}</p>
            {pausedMailto(coachEmail, { to: pausedNow.to, coach: coachName, today: dayIn(zone) })
              // On the line's own left edge, a quiet link under its sentence, so at 390 it's never under the round
              // Breathe button at the right (8 Dec: the button never covers a control).
              ? <div className="coaching-acts coaching-acts--links"><a className="ds-link" data-action="email-coach" href={pausedMailto(coachEmail, { to: pausedNow.to, coach: coachName, today: dayIn(zone) })}>{pausedEmailWords(coachName)}</a></div>
              : null}
          </div>
        )}
        {!mode && pausedNow === null && <div className="coaching-acts"><Button variant="outline" onClick={() => openTimes({ kind: 'book' })}>Book a session</Button></div>}

        {mode && mode.kind !== 'cancel' && (
          <div ref={bookRef} className="coaching-book" role="group" aria-label={mode.kind === 'move' ? 'Move the session' : 'Book a session'}>
            {!closed && <p className="coaching-ask-line">{mode.kind === 'move' ? `Choose a new time for ${mySessionWords(mode.session, zone)}.` : `Choose a time with ${who}.`}</p>}
            {!closed && mode.kind === 'move' && pause?.to && !problem && <p className="coaching-note" role="status" data-line="paused">{pausedBookingLine({ to: pause.to, coach: coachName, today: dayIn(zone) })}</p>}
            {/* B527 (cycle 38; NEXT.md 10 Dec 22:22 answer 5): a pause still to come, said above the times (the times
                inside it are already left out, 195); nothing for a client with no pause. */}
            {!closed && mode.kind === 'move' && !pause && pauseAheadLine(pauseAhead, dayIn(zone)) && <p className="coaching-note" role="status" data-line="pause-ahead">{pauseAheadLine(pauseAhead, dayIn(zone))}</p>}
            {!closed && <p className="coaching-note">The times are in {zoneLabel(zone)}.</p>}
            {!closed && mode.kind === 'book' && offer && offer.lengths.length > 1 && (
              <InlineChoice label="How long?" options={offer.lengths.map((m) => ({ value: String(m), label: `${m} minutes` }))} value={length == null ? null : String(length)} onChange={pickLength} />
            )}
            {!closed && mode.kind === 'book' && offer && offer.place.kind !== 'zoom' && <p className="coaching-note">{clientPlaceLine({ ...offer.place, whoCalls: calls.offer }, coachName)}</p>}
            {late && <p className="coaching-late" role="status">{late.line}</p>}
            {closed ? <p className="coaching-ask-line" role="status" data-line={closed === 'paused' ? 'paused' : undefined}>{closed === 'paused' ? pausedBookingLine({ to: pause?.to, coach: coachName, today: dayIn(zone) }) : bookingWords(closed)}</p>
              : starts === null ? <div role="status" aria-label="Loading" /> : <Times starts={starts} zone={zone} minutes={mode.session?.minutes || length || 60} current={mode.kind === 'move' ? mode.session?.starts_at : null} chosen={chosen} onChoose={(s) => { setChosen(s); setProblem(null); }} />}
            {/* B124: the confirm step says what the session costs, as Calendly's does when it takes payment. */}
            {/* B124 at 390 (NEXT.md 9 Dec 17:22, answer 5): on a phone the line sits in the foot with Book instead, so it
                is on screen whenever Book is; at 1280 it stays here, as built. */}
            {priceLine && <p className="coaching-note coaching-price--page" data-line="booking-price">{priceLine}</p>}
            {problem && <p className="coaching-problem" role="alert">{problem}</p>}
            <div ref={actsRef} className="coaching-acts" data-foot="booking">
              {priceLine && <p className="coaching-note coaching-price--foot" data-line="booking-price-foot">{priceLine}</p>}
              {mode.kind === 'book' && !closed && <Button variant={confirmVariant} onClick={book}>{chosen ? bookButtonWords(chosen, zone) : 'Book my session'}</Button>}
              {mode.kind === 'move' && !closed && <Button variant={confirmVariant} onClick={() => move(Boolean(late))}>{late ? late.go : chosen ? bookButtonWords(chosen, zone).replace(/^Book/, 'Move to') : 'Move my session'}</Button>}
              {/* B490 (cycle 37; NEXT.md 10 Dec 18:22 4a): paused, the card's action is "Email Alex", a message to the
                  coach, in place of "Not now" (Not now only while no sound address is known). */}
              {pausedCard && pausedMailto(coachEmail, { to: pause?.to, coach: coachName, today: dayIn(zone) })
                ? <a className="ds-link" data-action="email-coach" href={pausedMailto(coachEmail, { to: pause?.to, coach: coachName, today: dayIn(zone) })}>{pausedEmailWords(coachName)}</a>
                : pausedCard && coachEmail == null ? null
                  : <Button variant="text" onClick={() => setMode(null)}>{late ? late.stay : 'Not now'}</Button>}
            </div>
          </div>
        )}
        {mode?.kind === 'cancel' && (
          <div ref={cancelRef} className="coaching-book" role="group" aria-label="Cancel the session">
            <p className="coaching-ask-line">Cancel the session on {mySessionWords(mode.session, zone)}?</p>
            <p className="coaching-late" role="status">{late ? late.line : `${coachName || 'Your coach'} is told, and the time is free again.`}</p>
            {problem && <p className="coaching-problem" role="alert">{problem}</p>}
            <div className="coaching-acts">
              <Button variant="outline" onClick={() => cancel(Boolean(late))}>{late ? late.go : 'Cancel my session'}</Button>
              <Button variant="text" onClick={() => setMode(null)}>{late ? late.stay : 'Keep my session'}</Button>
            </div>
          </div>
        )}
      </>
    );
  }
  return <Card label="Your sessions" className="coaching-section">{body}</Card>;
}

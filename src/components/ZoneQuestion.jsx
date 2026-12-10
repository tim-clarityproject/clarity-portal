// The device is in another zone than the saved one: ask once, as Google Calendar does, in one calm line at the top of the
// page for coach and client alike (ZoneLine; B440, B463, B464; NEXT.md 9 Dec 17:22, item 12; travelZone.js holds the
// rules and the words): "You're on Chicago time. Use it · Keep UK time". Nothing moves until it's answered, and the
// page works under it meanwhile (closedThisVisit: the browser suites about other jobs close it for every zone).
//
// The client: the travel zone and the answers are page settings (person_settings.page_preferences: travel_zone,
// zone_answers, sent through the offline queue), the day reads the travel zone at once (setAppDayZone), and the coach's
// record of the client has it too (set_my_travel_zone, 171; quiet before 171 runs).
// The coach (NEXT.md 9 Dec 20:22, answer 5): "Use Chicago time" changes what's shown and the coach's own day (to-dos,
// Today, reminders: calendars.travel_zone, read first by coachZoneOf and 185's _cal_coach_zone), never their booking
// hours, which stay on Settings' own zone (time_zone), as Calendly keeps an availability schedule in its own zone. One
// tick, asked only after "Use it" (B464, HoursLine), "Use these hours there too", moves Settings' zone as well, the
// home zone and its place waiting in calendars.home_zone and home_place; coming home puts the hours back. The answers
// are in calendars.zone_answers; a "keep" holds for that trip only (answersOnReturn).
import { useEffect, useRef, useState } from 'react';
import { deviceZone } from '../lib/time/index.js';
import { answersOnReturn, coachZoneChange, coachZoneState, zoneQuestion, zoneQuestionWords } from '../lib/time/travelZone.js';
import { Checkbox, IconButton, useToast } from './design';

const CLOSED = 'clarity-zone-ask-closed';
export function closedThisVisit(zone) {
  // "*": closed for every zone this visit (the browser suites about other jobs set it; tests/mute-audio.mjs).
  try { const v = window.sessionStorage.getItem(CLOSED); return v === zone || v === '*'; } catch { return false; }
}

/**
 * B440, B464, B463 (NEXT.md 10 Dec 09:22 and 12:22; Google Calendar's banner): the question is one calm line at the top
 * of the page, never a sheet or a step in front of it, so the page works while it is unanswered, the coach's and the
 * client's alike. On a phone it is one line: "You're on New York time. Use it · Keep UK time", the two answers quiet
 * links and nothing else (B464's words have no ×: an unanswered line simply stays, the page working under it, as
 * Google Calendar's banner does). The zones are named by place (zoneLabel).
 */
export function ZoneLine({ question, onAnswer }) {
  if (!question) return null;
  const words = zoneQuestionWords(question);
  return (
    <section className="ds-zone-line" aria-label="Time zone" data-zone-ask={question.zone} data-zone-line="">
      <p className="ds-zone-line-q">
        {/* B464 (18:22 4d): on a phone the line stays one row; a long place is cut with "…", the whole line in its title. */}
        <span className="ds-zone-line-words" title={words.line}>
          <span className="ds-zone-line-fixed">{words.parts.before}</span><span className="ds-zone-line-place">{words.parts.place}</span><span className="ds-zone-line-fixed">{words.parts.after}</span>
        </span>
        <span className="ds-zone-line-acts">
          <button type="button" className="ds-link ds-zone-line-use" onClick={() => onAnswer(true)}>{words.use}</button>
          <span className="ds-zone-line-dot" aria-hidden="true">·</span>
          <button type="button" className="ds-link ds-zone-line-keep" onClick={() => onAnswer(false)}>{words.keep}</button>
        </span>
      </p>
    </section>
  );
}

/**
 * B464 (NEXT.md 10 Dec 12:22): the coach's one extra tick, asked only after "Use it", as Google Calendar asks about
 * the rest once the zone is chosen. Ticked, it moves Settings' zone (the booking hours) too and the line goes; the ×
 * leaves the hours where they are.
 */
export function HoursLine({ zone, onMove, onClose }) {
  if (!zone) return null;
  const words = zoneQuestionWords({ zone, inUse: zone });
  return (
    <section className="ds-zone-line ds-zone-line--hours" aria-label="Booking hours" data-zone-hours-line={zone}>
      <div className="ds-zone-line-tick" data-zone-hours>
        <Checkbox checked={false} onChange={(on) => { if (on) onMove(); }}>{words.moveHours}</Checkbox>
      </div>
      <IconButton label="Not now" className="ds-zone-line-x" onClick={onClose} />
    </section>
  );
}

/** The coach's question: `settings` is their coach_settings row; `save(change)` saves it (saveRow). */
export function CoachZoneAsk({ settings, save }) {
  const toast = useToast();
  const [question, setQuestion] = useState(null);
  // B464: after "Use it", the hours tick: { zone, before } (the settings as they were when asked, so the move is worked
  // out from the same start as the answer).
  const [hours, setHours] = useState(null);
  const { home, inUse, answers } = coachZoneState(settings);
  const answersKey = JSON.stringify(answers);
  const tidied = useRef(false);
  useEffect(() => {
    // A coach with no zone in Settings already reads the device's (coachZoneOf): nothing to ask.
    if (!inUse) { setQuestion(null); return; }
    const device = deviceZone();
    // Home again: a "keep" for another zone held for that trip only, so it's forgotten quietly (answer 5).
    const forget = answersOnReturn({ home, device, answers });
    if (forget && !tidied.current) {
      tidied.current = true;
      const cal = settings?.calendars && typeof settings.calendars === 'object' ? settings.calendars : {};
      Promise.resolve(save({ calendars: { ...cal, zone_answers: forget } })).catch(() => {});
    }
    const q = zoneQuestion({ home, inUse, answers, device });
    setQuestion(q?.kind === 'ask' && !closedThisVisit(q.zone) ? q : null);
    // Only when the zones or the answers change (settings and save are new on every render).
  }, [home, inUse, answersKey]);

  const said = (status) => toast.saved({ message: status === 'queued' ? 'Will sync' : 'Saved' });
  const saveChange = async (change, quiet = false) => {
    try {
      const status = await save(change);
      if (!quiet) said(status);
      return { ok: true, status };
    } catch {
      toast.error('That didn’t save. Check your connection and try again.');
      return { ok: false };
    }
  };
  const answer = async (use) => {
    const q = question;
    const before = settings;
    // The tick only on the way out (never on the way home, which puts the hours back by itself), in the line's own place
    // in the same moment, so nothing on the page jumps. Its "Saved" waits for the tick's answer: a toast now would
    // scroll the page under it (toastPlace) and take the tick out of view.
    const tick = use && Boolean(zoneQuestionWords(q).moveHours);
    setQuestion(null);
    if (tick) setHours({ zone: q.zone, before, status: null });
    const done = await saveChange(coachZoneChange({ settings: before, zone: q.zone, use, moveHours: false }), tick);
    if (tick) setHours((h) => (h && h.zone === q.zone ? (done.ok ? { ...h, status: done.status } : null) : h));
  };
  const moveHours = async () => {
    const h = hours;
    setHours(null);
    await saveChange(coachZoneChange({ settings: h.before, zone: h.zone, use: true, moveHours: true }));
  };
  // × leaves the booking hours where they are: the zone itself was saved on Use it, said now.
  const leaveHours = () => { const h = hours; setHours(null); said(h?.status); };
  if (hours) return <HoursLine zone={hours.zone} onMove={moveHours} onClose={leaveHours} />;
  return <ZoneLine question={question} onAnswer={answer} />;
}

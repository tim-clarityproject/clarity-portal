// The device is in another zone than the saved one: ask once, as Google Calendar does (NEXT.md 9 Dec 17:22, item 12;
// travelZone.js holds the rules and the words). "You're on Chicago time. Use Chicago time while you're there?" with
// "Use Chicago time" (the main button) and "Keep UK time". Nothing moves until it's answered; closing it with × asks
// again on the next visit, never twice in one.
//
// The client: the travel zone and the answers are page settings (person_settings.page_preferences: travel_zone,
// zone_answers, sent through the offline queue), the day reads the travel zone at once (setAppDayZone), and the coach's
// record of the client has it too (set_my_travel_zone, 171; quiet before 171 runs).
// The coach (NEXT.md 9 Dec 20:22, answer 5): "Use Chicago time" changes what's shown and the coach's own day (to-dos,
// Today, reminders: calendars.travel_zone, read first by coachZoneOf and 185's _cal_coach_zone), never their booking
// hours, which stay on Settings' own zone (time_zone), as Calendly keeps an availability schedule in its own zone. One
// tick, unticked unless they tick it, "Move my booking hours to Chicago time too", moves Settings' zone as well, the
// home zone and its place waiting in calendars.home_zone and home_place; coming home puts the hours back. The answers
// are in calendars.zone_answers; a "keep" holds for that trip only (answersOnReturn).
import { useEffect, useRef, useState } from 'react';
import { deviceZone } from '../lib/time/index.js';
import { answersOnReturn, coachZoneChange, coachZoneState, zoneQuestion, zoneQuestionWords } from '../lib/time/travelZone.js';
import { Button, Checkbox, Sheet, useToast } from './design';

const CLOSED = 'clarity-zone-ask-closed';
export function closedThisVisit(zone) {
  // "*": closed for every zone this visit (the browser suites about other jobs set it; tests/mute-audio.mjs).
  try { const v = window.sessionStorage.getItem(CLOSED); return v === zone || v === '*'; } catch { return false; }
}
export function closeThisVisit(zone) {
  try { window.sessionStorage.setItem(CLOSED, zone); } catch { /* private mode: asked again next page */ }
}

/** The one question, drawn the same for client and coach; `moveHours` (the coach's) adds the one tick. */
export function ZoneQuestion({ question, onAnswer, onClose, moveHours = false }) {
  const words = question ? zoneQuestionWords(question) : null;
  const [move, setMove] = useState(false);
  useEffect(() => { setMove(false); }, [question?.zone]);
  const tick = moveHours && words?.moveHours;
  return (
    <Sheet open={Boolean(question)} onClose={onClose} title={words?.title || ''}>
      {tick && <div className="cc-field" data-zone-hours><Checkbox checked={move} onChange={setMove}>{words.moveHours}</Checkbox></div>}
      <div className="ds-signout-choice" data-zone-ask={question?.zone || ''}>
        <Button variant="primary" onClick={() => onAnswer(true, tick ? move : false)}>{words?.use}</Button>
        <Button variant="outline" onClick={() => onAnswer(false, false)}>{words?.keep}</Button>
      </div>
    </Sheet>
  );
}

/** The coach's question: `settings` is their coach_settings row; `save(change)` saves it (saveRow). */
export function CoachZoneAsk({ settings, save }) {
  const toast = useToast();
  const [question, setQuestion] = useState(null);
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

  const answer = async (use, moveHours) => {
    const q = question;
    setQuestion(null);
    const change = coachZoneChange({ settings, zone: q.zone, use, moveHours });
    try {
      const status = await save(change);
      toast.saved({ message: status === 'queued' ? 'Will sync' : 'Saved' });
    } catch {
      toast.error('That didn’t save. Check your connection and try again.');
    }
  };
  const close = () => { if (question) closeThisVisit(question.zone); setQuestion(null); };
  return <ZoneQuestion question={question} onAnswer={answer} onClose={close} moveHours />;
}

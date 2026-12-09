// The device is in another zone than the saved one: ask once, as Google Calendar does (NEXT.md 9 Dec 17:22, item 12;
// travelZone.js holds the rules and the words). "You're on Chicago time. Use Chicago time while you're there?" with
// "Use Chicago time" (the main button) and "Keep UK time". Nothing moves until it's answered; closing it with × asks
// again on the next visit, never twice in one.
//
// The client: the travel zone and the answers are page settings (person_settings.page_preferences: travel_zone,
// zone_answers, sent through the offline queue), the day reads the travel zone at once (setAppDayZone), and the coach's
// record of the client has it too (set_my_travel_zone, 171; quiet before 171 runs).
// The coach: the zone in use is Settings' own (coach_settings.time_zone), so the calendar, working hours and the server
// all move together, as Google Calendar's primary zone does; the home zone and its place wait in calendars.home_zone
// and calendars.home_place for the way back, and the answers in calendars.zone_answers.
import { useEffect, useState } from 'react';
import { deviceZone } from '../lib/time/index.js';
import { answerZone, zoneQuestion, zoneQuestionWords } from '../lib/time/travelZone.js';
import { Button, Sheet, useToast } from './design';

const CLOSED = 'clarity-zone-ask-closed';
export function closedThisVisit(zone) {
  // "*": closed for every zone this visit (the browser suites about other jobs set it; tests/mute-audio.mjs).
  try { const v = window.sessionStorage.getItem(CLOSED); return v === zone || v === '*'; } catch { return false; }
}
export function closeThisVisit(zone) {
  try { window.sessionStorage.setItem(CLOSED, zone); } catch { /* private mode: asked again next page */ }
}

/** The one question, drawn the same for client and coach. */
export function ZoneQuestion({ question, onAnswer, onClose }) {
  const words = question ? zoneQuestionWords(question) : null;
  return (
    <Sheet open={Boolean(question)} onClose={onClose} title={words?.title || ''}>
      <div className="ds-signout-choice" data-zone-ask={question?.zone || ''}>
        <Button variant="primary" onClick={() => onAnswer(true)}>{words?.use}</Button>
        <Button variant="outline" onClick={() => onAnswer(false)}>{words?.keep}</Button>
      </div>
    </Sheet>
  );
}

/** The coach's question: `settings` is their coach_settings row; `save(change)` saves it (saveRow). */
export function CoachZoneAsk({ settings, save }) {
  const toast = useToast();
  const [question, setQuestion] = useState(null);
  const cal = settings?.calendars && typeof settings.calendars === 'object' ? settings.calendars : {};
  const home = cal.home_zone || settings?.time_zone || null;
  const inUse = settings?.time_zone || null;
  const answers = cal.zone_answers;
  useEffect(() => {
    // A coach with no zone in Settings already reads the device's (coachZoneOf): nothing to ask.
    if (!inUse) { setQuestion(null); return; }
    const q = zoneQuestion({ home, inUse, answers, device: deviceZone() });
    setQuestion(q?.kind === 'ask' && !closedThisVisit(q.zone) ? q : null);
  }, [home, inUse, answers]);

  const answer = async (use) => {
    const q = question;
    setQuestion(null);
    const next = answerZone({ home, inUse, answers, zone: q.zone, use });
    const backHome = use && !next.travelZone;
    const change = use
      ? {
        time_zone: q.zone,
        time_zone_place: backHome ? (cal.home_place ?? settings.time_zone_place ?? null) : null,
        calendars: backHome
          ? { ...Object.fromEntries(Object.entries(cal).filter(([k]) => k !== 'home_zone' && k !== 'home_place')), zone_answers: next.answers }
          : { ...cal, home_zone: home, home_place: cal.home_zone ? (cal.home_place ?? null) : (settings.time_zone_place ?? null), zone_answers: next.answers },
      }
      : { calendars: { ...cal, zone_answers: next.answers } };
    try {
      const status = await save(change);
      toast.saved({ message: status === 'queued' ? 'Will sync' : 'Saved' });
    } catch {
      toast.error('That didn’t save. Check your connection and try again.');
    }
  };
  const close = () => { if (question) closeThisVisit(question.zone); setQuestion(null); };
  return <ZoneQuestion question={question} onAnswer={answer} onClose={close} />;
}

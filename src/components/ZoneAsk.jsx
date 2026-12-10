// The client's zone question (ZoneQuestion.jsx holds the question, the coach's own and the rules' notes). Kept apart so
// the coach portal never imports the client's settings reads. B463 (NEXT.md 10 Dec 12:22, k): the same calm line as the
// coach's at the top of the page (ZoneLine), drawn into the place under DesignHeader (zoneSlot.js), never a sheet in
// front of the page; what it saves and the device's rules are as before.
import { useContext, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { AuthContext } from '../context/AuthContext';
import { ownSettingsQuery } from '../lib/sharedReads';
import { setPreferences } from '../lib/menuPins';
import { supabase } from '../lib/supabase';
import { deviceZone, setAppDayZone } from '../lib/time/index.js';
import { noteDayZone } from '../lib/performance/dayZone';
import { answersOnReturn, answerZone, zoneInUse, zoneQuestion } from '../lib/time/travelZone.js';
import { useToast } from './design';
import { closedThisVisit, ZoneLine } from './ZoneQuestion';
import { ZoneSlotContext } from './zoneSlot';

/** ClientFrame's holder of the place each page's DesignHeader keeps for the line. */
export function ZoneSlotProvider({ children }) {
  const [slot, setSlot] = useState(null);
  const value = useMemo(() => ({ slot, setSlot }), [slot]);
  return <ZoneSlotContext.Provider value={value}>{children}</ZoneSlotContext.Provider>;
}

/** The client's question, once their settings row is read. */
export function ClientZoneAsk() {
  const { user } = useContext(AuthContext);
  const userId = user?.id || null;
  const toast = useToast();
  const slot = useContext(ZoneSlotContext)?.slot || null;
  const [state, setState] = useState(null); // { home, travel, answers, question }
  useEffect(() => {
    if (!userId) return undefined;
    let live = true;
    ownSettingsQuery(userId).then(({ data, error }) => {
      if (!live || error) return;
      const row = data?.[0] || {};
      const prefs = row.page_preferences && typeof row.page_preferences === 'object' ? row.page_preferences : {};
      const home = row.time_zone || null;
      const travel = prefs.travel_zone || null;
      let answers = prefs.zone_answers || {};
      // "Keep" holds for this trip only (NEXT.md 9 Dec 20:22, answer 5): home again, it's forgotten quietly, so a later
      // trip to that zone asks again.
      const forget = answersOnReturn({ home, device: deviceZone(), answers });
      if (forget) { answers = forget; setPreferences(userId, { zone_answers: forget }).catch(() => {}); }
      const q = zoneQuestion({ home, inUse: zoneInUse(home, travel), answers, device: deviceZone() });
      // 'set-home' is readSettings' own first save (api.js); only a real move is asked.
      if (q?.kind === 'ask' && !closedThisVisit(q.zone)) setState({ home, travel, answers, question: q });
    }).catch(() => {});
    return () => { live = false; };
  }, [userId]);

  const answer = async (use) => {
    const { home, answers, question } = state;
    setState(null);
    const next = answerZone({ home, inUse: question.inUse, answers, zone: question.zone, use });
    const inUse = zoneInUse(home, next.travelZone);
    if (inUse) noteDayZone(userId, inUse); else setAppDayZone(null); // kept as the device's copy too (B429)
    try {
      const status = await setPreferences(userId, { travel_zone: next.travelZone, zone_answers: next.answers });
      toast.saved({ message: status === 'queued' ? 'Will sync' : 'Saved' });
    } catch {
      toast.error('That didn’t save. Check your connection and try again.');
    }
    // The coach's record of the client (171); quiet before it runs, or for someone who isn't a client.
    supabase.rpc('set_my_travel_zone', { p_zone: next.travelZone }).then(() => {}, () => {});
  };
  // A page with no header (a tool in focus mode) has no place: the line waits for the next page that has one.
  if (!slot || !state?.question) return null;
  return createPortal(<ZoneLine question={state.question} onAnswer={answer} />, slot);
}


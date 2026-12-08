import { useContext, useEffect, useState } from 'react';
import { AuthContext } from '../../context/AuthContext';
import { supabase } from '../supabase';
import { deviceKey, readJson, writeJson } from '../deviceStore';
import { openingRole } from './earlyScreen';

// Who is signed in, as a coach (public.coaches, migration 026): the owner
// (Tim), an associate, or not a coach at all. The coach area opens only for
// a coach who is switched on; the database's own rules decide what each
// one may read, whatever a page shows.
//
// The last answer is kept on the device, so the coach portal opens with no
// signal; a fresh answer replaces it whenever the database gives one.

const keyFor = (userId) => deviceKey('cache', userId, 'coach-role');
/** How long before a role read that got no answer is asked once more. */
export const ROLE_RETRY_MS = 1000;
/** How long a first visit waits for the role with no answer before saying it didn't load (Try again stays). */
export const ROLE_GIVE_UP_MS = 6000;

/** The signed-in person's coach row, or null when they aren't an active coach. */
export async function loadCoachRole(userId) {
  const { data, error } = await supabase.from('coaches').select('*').eq('user_id', userId).limit(1);
  if (error) throw error;
  const row = data?.[0];
  return row && row.active ? row : null;
}

/**
 * A client opening a coach portal address (polish 1, "Menu and routing"): when this device already knows the person
 * isn't a coach (its last answer, or the app's opening read), they go Home at once, with nothing blank. The role is
 * asked again quietly as they go, so someone made a coach since is let in on their next visit.
 */
export function knownNotCoach(userId) {
  if (!userId) return false;
  const early = openingRole(userId);
  if (early !== undefined) return early === null;
  const kept = readJson(keyFor(userId));
  return Boolean(kept && 'coach' in kept && kept.coach === null);
}

/** Has this device an answer about the person's coach role yet? */
export function roleKnown(userId) {
  if (!userId) return false;
  const kept = readJson(keyFor(userId));
  return Boolean(kept && 'coach' in kept);
}

// Listeners told when this tab writes a fresh answer (another tab's write arrives as a storage event).
const heardHere = new Set();
function keep(userId, coach) {
  writeJson(keyFor(userId), { coach });
  heardHere.forEach((fn) => { try { fn(userId); } catch { /* one listener never stops the others */ } });
}

export function refreshCoachRole(userId) {
  if (!userId) return;
  loadCoachRole(userId).then((coach) => keep(userId, coach)).catch(() => {});
}

/**
 * Whether the person has an active coach row, from the device's last answer (follow-up 14, item 3: the client menu's
 * "Coach portal" shows only for them). Nothing is asked here: the client frame already asks once per device when it
 * has no answer (refreshCoachRole), and the coach portal writes each fresh answer; both reach this at once.
 */
export function useKeptCoachRow(userId) {
  const read = () => Boolean(userId && readJson(keyFor(userId))?.coach);
  const [has, setHas] = useState(read);
  useEffect(() => {
    if (!userId) { setHas(false); return undefined; }
    setHas(read());
    const mine = (id) => { if (id === userId) setHas(read()); };
    const other = (e) => { if (e.key === keyFor(userId)) setHas(read()); };
    heardHere.add(mine);
    window.addEventListener('storage', other);
    return () => { heardHere.delete(mine); window.removeEventListener('storage', other); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId]);
  return has;
}

/**
 * @returns {{ loading: boolean, coach: object|null, failed: boolean, sure: boolean, isOwner: boolean, userId: string|null, reload: () => void, retry: () => void }}
 * `failed`: no answer twice and none kept on this device, so it isn't known whether this is a coach.
 */
export function useCoachRole() {
  const { user } = useContext(AuthContext);
  const userId = user?.id || null;
  const [state, setState] = useState(() => {
    const kept = userId ? readJson(keyFor(userId)) : null;
    // A kept coach row is used at once; a kept "not a coach" waits for the fresh read, so a coach switched back on is
    // never sent to the clients' Home by an old answer (break-it tester, tidy follow-up 4).
    // `sure` (cycle 4, B36): whether this visit's own read has answered. A kept row opens the portal at once, but a
    // page that only some roles may open waits for `sure` before sending anyone away, so an older answer kept on the
    // device never turns an owner away from Leads or Finances.
    if (kept?.coach) return { loading: false, coach: kept.coach, sure: false };
    // A first visit on this device: the answer the app's opening read already has (earlyScreen.js), if it is in.
    const early = userId ? openingRole(userId) : undefined;
    return early !== undefined ? { loading: false, coach: early, sure: true } : { loading: true, coach: null, sure: false };
  });
  const [turn, setTurn] = useState(0);
  useEffect(() => {
    if (!userId) return undefined;
    let live = true;
    let timer = null;
    // A read that gets no answer is asked once more a moment later (tidy follow-up 4, part 2, item 6).
    const again = () => new Promise((resolve, reject) => {
      timer = setTimeout(() => { if (live) loadCoachRole(userId).then(resolve, reject); else reject(new Error('gone')); }, ROLE_RETRY_MS);
    });
    // The connection layer already retries a busy database, so two reads could take ~15 s: after ROLE_GIVE_UP_MS with
    // no answer the calm error shows, and an answer that comes later still opens the portal (functionality tester).
    const giveUp = setTimeout(() => { if (live) setState((s) => (s.loading ? { loading: false, coach: null, failed: true, sure: false } : s)); }, ROLE_GIVE_UP_MS);
    loadCoachRole(userId).catch(again).then((coach) => {
      if (!live) return;
      keep(userId, coach);
      setState({ loading: false, coach, sure: true });
    }).catch(() => {
      // Still no answer (offline, or the database didn't answer): the device's last answer stands. With none, the coach
      // portal says it didn't load, with Try again (`failed`): never "not a coach", which sent a coach to the clients'
      // Home on a first visit (tidy follow-up 4, part 2, item 6).
      // A kept answer that couldn't be checked stands as sure as it can be: nothing more will come this visit.
      if (live) setState((s) => (s.loading ? { loading: false, coach: null, failed: true, sure: false } : { ...s, sure: true }));
    });
    return () => { live = false; clearTimeout(timer); clearTimeout(giveUp); };
  }, [userId, turn]);
  // Another tab's fresh answer (capacity edited there, say) shows here too, with nothing asked of the database.
  useEffect(() => {
    if (!userId) return undefined;
    const heard = (e) => {
      if (e.key !== keyFor(userId) || !e.newValue) return;
      const kept = readJson(keyFor(userId));
      if (kept && 'coach' in kept) setState({ loading: false, coach: kept.coach, sure: true });
    };
    window.addEventListener('storage', heard);
    return () => window.removeEventListener('storage', heard);
  }, [userId]);
  return {
    ...state, failed: state.failed === true, sure: state.sure === true, isOwner: state.coach?.role === 'owner', userId,
    reload: () => setTurn((n) => n + 1),
    // Try again, from the coach portal's calm error: the turning crosshair while it asks again.
    retry: () => { setState((s) => (s.failed ? { loading: true, coach: null, sure: false } : s)); setTurn((n) => n + 1); },
  };
}

/**
 * Whether the signed-in person is a Health Check partner (075), switched on or off (the functionality tester: a switched-
 * off partner is no active coach, so useCoachRole gives nothing, yet they still have no coach and no coaching). For the
 * client side's own pages (My Account leaves out Coaching). Answers at once from the role the device knows, then from
 * the account's own coaches row.
 */
export function useIsPartner() {
  const { coach } = useCoachRole();
  const { user } = useContext(AuthContext);
  const userId = user?.id || null;
  const [read, setRead] = useState(null);
  useEffect(() => {
    if (!userId) return undefined;
    let live = true;
    supabase.from('coaches').select('role').eq('user_id', userId).limit(1)
      .then(({ data, error }) => { if (live && !error) setRead(data?.[0]?.role === 'partner'); }, () => {});
    return () => { live = false; };
  }, [userId]);
  return coach?.role === 'partner' || read === true;
}

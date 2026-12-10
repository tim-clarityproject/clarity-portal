import { supabase } from './supabase';
import { deviceZone, isZone } from './time/index.js';

/**
 * Before the server is asked to judge a day (freeze_week and
 * make_sprint_summary read the database's own today, person_today(), and
 * guest_claim and tool_link_claim file a step "today once its day has
 * passed", all from the saved zone, or London when none is saved): a person
 * with no zone saved yet has the device's put on their row first, sent
 * directly and waited for, so the server's "today" is the client's own day
 * even on a first visit (163; time-zones.md rule 13). A saved zone is never
 * replaced here (a device abroad asks once instead; travelZone.js). Once per
 * visit; if it can't be saved the call goes ahead as before.
 *
 * Cycle 32 triage: a guest in Dubuque picked "Today" (9 Dec on their own
 * clock) and made an account just after; the claim ran before any zone was
 * saved, read London's 10 Dec and filed the step a day late. The claims now
 * wait for this too (claim.js).
 */
const zoneSent = { userId: null, zone: null };
export async function zoneInStep() {
  try {
    // Only a real place-name zone is ever saved (the one time library's check).
    const zone = deviceZone();
    if (!zone || zone.length > 64) return;
    const { data: auth } = await supabase.auth.getSession();
    const userId = auth?.session?.user?.id;
    if (!userId || (zoneSent.userId === userId && zoneSent.zone === zone)) return;
    const { data, error } = await supabase.from('person_settings').select('time_zone').eq('user_id', userId).limit(1);
    if (error) return;
    if (!isZone(data?.[0]?.time_zone)) {
      const saved = await supabase.from('person_settings').upsert({ user_id: userId, time_zone: zone }, { onConflict: 'user_id' });
      if (saved.error) return;
    }
    zoneSent.userId = userId;
    zoneSent.zone = zone;
  } catch {
    // Offline or refused: the call that follows says so itself.
  }
}

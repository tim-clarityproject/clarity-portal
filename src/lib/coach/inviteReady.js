// Whether the server tells a workshop's registrants and a poll's people now (106's invite_notices_ready). Asked once a
// visit and kept, so the workshop and poll pages, and the calendar's Google and Zoom round, agree. Before 106 runs the
// pages say what they said before and nothing new is written to the database (its columns aren't there yet).
import { useEffect, useState } from 'react';
import { supabase } from '../supabase';

let asked = null;
let known = false;

/** Asks once; resolves true when 106 is on the database. */
export function inviteNoticesReady() {
  if (!asked) {
    asked = Promise.resolve(supabase.rpc('invite_notices_ready'))
      .then(({ data, error }) => { known = !error && data === true; if (error) asked = null; return known; }, () => { asked = null; return false; });
  }
  return asked;
}

/** The answer so far, without asking. */
export const inviteNoticesKnown = () => known;

export function useInviteNoticesReady() {
  const [ready, setReady] = useState(known);
  useEffect(() => {
    let live = true;
    inviteNoticesReady().then((v) => { if (live) setReady(v); });
    return () => { live = false; };
  }, []);
  return ready;
}

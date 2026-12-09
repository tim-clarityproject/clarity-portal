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

// 135: whether a paste's "Email them the confirmation" can be honoured (workshop_attendees.confirm). Asked once a visit
// and kept, as above; before 135 runs the tick isn't shown and every pasted person is told, as 106 does.
let pasteAsked = null;
let pasteKnown = false;
export function pasteConfirmReady() {
  if (!pasteAsked) {
    pasteAsked = Promise.resolve(supabase.rpc('workshop_paste_confirm_ready'))
      .then(({ data, error }) => { pasteKnown = !error && data === true; if (error) pasteAsked = null; return pasteKnown; }, () => { pasteAsked = null; return false; });
  }
  return pasteAsked;
}
export function usePasteConfirmReady() {
  const [ready, setReady] = useState(pasteKnown);
  useEffect(() => {
    let live = true;
    pasteConfirmReady().then((v) => { if (live) setReady(v); });
    return () => { live = false; };
  }, []);
  return ready;
}

export function useInviteNoticesReady() {
  const [ready, setReady] = useState(known);
  useEffect(() => {
    let live = true;
    inviteNoticesReady().then((v) => { if (live) setReady(v); });
    return () => { live = false; };
  }, []);
  return ready;
}

// 173 (B286): whether a place the coach cancels can be told ("Email [name] to say their place is cancelled"). Asked once
// a visit and kept, as above; before 173 runs the place is cancelled as before (status only) and nobody is told.
let placeAsked = null;
let placeKnown = false;
export function placeCancelReady() {
  if (!placeAsked) {
    placeAsked = Promise.resolve(supabase.rpc('workshop_place_cancel_ready'))
      .then(({ data, error }) => { placeKnown = !error && data === true; if (error) placeAsked = null; return placeKnown; }, () => { placeAsked = null; return false; });
  }
  return placeAsked;
}
export function usePlaceCancelReady() {
  const [ready, setReady] = useState(placeKnown);
  useEffect(() => {
    let live = true;
    placeCancelReady().then((v) => { if (live) setReady(v); });
    return () => { live = false; };
  }, []);
  return ready;
}

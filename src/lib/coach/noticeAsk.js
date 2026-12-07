// Asks the live site to tell clients about the calls just booked, moved or cancelled (follow-up 15; migration 095;
// api/_routes/session-notice.js). A change the coach makes waits 15 seconds in the database (the Undo), so the coach's
// pages ask just after that; a client's or a visitor's booking asks at once. It sends nothing itself and never throws:
// the server only does what the database has queued, and the 15-minute reminder run does it anyway.
import { apiFetch } from '../readShare';
import { NOTICE_ASK_AFTER_MS } from './sessionNotice';

/* global __CLARITY_LIVE__ */
const LIVE = typeof __CLARITY_LIVE__ !== 'undefined' && __CLARITY_LIVE__;
let timer = null;

/** Asks now (a client's or a visitor's own booking). Resolves the server's answer, or null. */
export async function askNoticesNow() {
  if (!LIVE) return null;
  try {
    const res = await apiFetch('/api/session-notice', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
    return await res.json().catch(() => null);
  } catch {
    return null;
  }
}

/** Asks once the coach's Undo has passed; a second change before then asks once for both. */
export function askNoticesSoon() {
  if (!LIVE) return;
  clearTimeout(timer);
  timer = setTimeout(() => { askNoticesNow(); }, NOTICE_ASK_AFTER_MS);
}

// Offer times by email's one ask of the server (B202, cycle 24): the rules are offerTimes.js's.
/* global __CLARITY_LIVE__ */
import { supabase } from '../supabase';
import { apiFetch } from '../readShare';

const LIVE = typeof __CLARITY_LIVE__ !== 'undefined' && __CLARITY_LIVE__ === true;

/**
 * Makes the link and asks the portal's server to email it (api/_routes/coach-send.js, kind 'offer_times'). Off the live
 * site, where no /api answers (the local stand-in), the stand-in's copy of the server's code writes the email to its
 * sent file instead (/standin/v1/offer-email). Answers { ok: true, sent, reason } or { ok: false, message }; never throws.
 */
export async function offerTimesByEmail(row) {
  const made = await supabase.from('coach_booking_links').insert(row);
  if (made.error) {
    const missing = /offered|offer_zone|column/i.test(String(made.error.message || ''));
    return { ok: false, message: missing ? 'Offer times needs the latest update to the database (158) first.' : 'That didn’t save. Check your connection and try again.' };
  }
  let token = '';
  try { const { data } = await supabase.auth.getSession(); token = data?.session?.access_token || ''; } catch { token = ''; }
  const body = JSON.stringify({ kind: 'offer_times', linkId: row.id });
  const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` };
  try {
    const r = await apiFetch('/api/coach-send', { method: 'POST', headers, body });
    const answer = await r.json().catch(() => ({}));
    if (r.status === 404 && !answer.message && !LIVE) {
      const base = String(import.meta.env?.VITE_SUPABASE_URL || '').replace(/\/$/, '');
      if (/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(base)) {
        const s2 = await globalThis.fetch(`${base}/standin/v1/offer-email`, { method: 'POST', headers, body });
        const a2 = await s2.json().catch(() => ({}));
        return a2.sent === true ? { ok: true, sent: true } : { ok: !a2.message, sent: false, reason: a2.reason || null, message: a2.message || null };
      }
      return { ok: true, sent: false, reason: 'preview' };
    }
    if (answer.sent === true) return { ok: true, sent: true };
    if (answer.sent === false && answer.reason) return { ok: true, sent: false, reason: answer.reason, message: answer.message || null };
    return { ok: false, message: answer.message || 'That didn’t send. Check your connection and try again.' };
  } catch {
    return { ok: false, message: 'That didn’t send. Check your connection and try again.' };
  }
}

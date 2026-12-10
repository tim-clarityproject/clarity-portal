// The one-click link pages' asks (073, M29). The page holds only the link's token: every ask goes to 073's checked
// functions, which decide everything from the link itself (whose it is, what it opens, whether it still works).
//   openLink, linkTimes, bookByLink, moveByLink, pauseByLink, cancelByLink, askChangeByLink, signByLinkHere: the database's own.
//   askLinkServer: the server's part (api/_routes/one-click.js): signing with the signed copy emailed, the first
//   invoice's Stripe page, the signed PDF, Send my new link, a session's calendar invite. Off the live site (the
//   local stand-in, a developer's machine) the server isn't there: it answers { ok: false, here: false }, and the page
//   says what it can (signing then goes straight to the database, as the server would).
import { supabase } from '../supabase';

const TOKEN = /^[0-9a-f]{64}$/;
export const isToken = (t) => TOKEN.test(String(t || ''));
const iso = (d) => (d instanceof Date ? d.toISOString() : d);

/** A database refusal's own words (073 raises calm sentences), or null for anything technical. */
function calmWords(error) {
  const m = typeof error?.message === 'string' ? error.message : '';
  return ['CC409', '22023', 'P0002', '42501'].includes(String(error?.code || '')) && m.length < 200 ? m : null;
}

async function rpc(name, args) {
  const { data, error } = await supabase.rpc(name, args);
  if (error) {
    const words = calmWords(error);
    if (words) return { ok: false, calm: true, message: words };
    throw error;
  }
  return { ok: true, data };
}

export const openLink = (token, item = null) => rpc('link_open', { p_token: token, p_item: item });
// `minutes`: the length chosen on a booking link whose engagement offers several (118); left out, the usual length.
export async function linkTimes(token, from, to, minutes = null) {
  const r = await rpc('link_times', { p_token: token, p_from: iso(from), p_to: iso(to), ...(minutes ? { p_minutes: minutes } : {}) });
  return (Array.isArray(r.data) ? r.data : []).map((x) => new Date(typeof x === 'string' ? x : x.starts_at)).filter((d) => !Number.isNaN(d.getTime()));
}
/** Who calls on the link's phone sessions (130): 'coach' or 'client'; 'coach' before 130, or on any problem. */
export const whoCallsByLink = (token) => supabase.rpc('link_who_calls', { p_token: token }).then(({ data, error }) => (!error && data === 'client' ? 'client' : 'coach'), () => 'coach');
export const bookByLink = (token, start, minutes = null) => rpc('link_book', { p_token: token, p_start: iso(start), ...(minutes ? { p_minutes: minutes } : {}) });
export const moveByLink = (token, start, lateOk = false) => rpc('link_move', { p_token: token, p_start: iso(start), p_late_ok: lateOk });
/** B490 (198's link_pause): the pause today is inside ({ from, to }) for a booking or session link, else null; null before 198 or on any problem. */
export const pauseByLink = (token) => supabase.rpc('link_pause', { p_token: token }).then(({ data, error }) => (!error && data && typeof data === 'object' ? data : null), () => null);
export const cancelByLink = (token, lateOk = false) => rpc('link_cancel', { p_token: token, p_late_ok: lateOk });
/** The coach's cut-off for a session link, in hours (follow-up 17, 099's link_change_cutoff); null before 099 or when it can't be read. */
export async function cutoffByLink(token) {
  try { const r = await rpc('link_change_cutoff', { p_token: token }); return r.ok && Number.isInteger(r.data) ? r.data : null; } catch { return null; }
}
/** B303 (172): whether this agreement link is to an agreement the coach withdrew before it was signed. */
export const withdrawnByLink = (token) => supabase.rpc('link_withdrawn', { p_token: token }).then(({ data, error }) => !error && data === true, () => false);
export const askChangeByLink = (token, clause, words) => rpc('link_ask_change', { p_token: token, p_clause: clause, p_words: words });
export const signByLinkHere = (token, { name, image, typed, fingerprint, startNow, choice, healthConsent, noRecording }) => rpc('link_sign', {
  p_token: token, p_name: name, p_image: image || null, p_typed: typed || null, p_fingerprint: fingerprint, p_start_now: startNow === true, p_choice: choice || null,
  p_health_consent: healthConsent === true, p_no_recording: noRecording === true,
});

/** One ask of the server's part. Never throws: { ok, ...answer } | { ok: false, here: false } | { ok: false, message }. */
export async function askLinkServer(kind, body = {}, { fetcher = globalThis.fetch } = {}) {
  try {
    const res = await fetcher('/api/one-click', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ kind, ...body }) });
    if (res.status === 404 && !String(res.headers?.get?.('content-type') || '').includes('json')) return { ok: false, here: false };
    const answer = await res.json().catch(() => null);
    if (!answer) return { ok: false, here: false };
    // Stripe not connected, or a live key off the live site (refused by the server, never used): the page's own fallback.
    if (answer.reason === 'not_connected' || answer.reason === 'live_key_here') return { ok: false, here: false };
    if (answer.ok) return answer;
    return { ok: false, message: typeof answer.message === 'string' && answer.message ? answer.message : 'That didn’t work. Try again in a moment.' };
  } catch {
    return { ok: false, offline: true, message: 'That needs a connection, so try again when you’re back online.' };
  }
}

// Guest links for any tool, from the coach portal (the Friday pack, part 3; migration 078): the database's asks. Each
// goes through 078's own functions, which the database allows only for a coach signed in with the 6-digit code, and
// only for the coach's own clients and leads (the owner: anyone's). The words are in guestLinkWords.js.
import { supabase } from '../supabase';
import { friendlyError, isOffline } from '../friendlyError';
import { guestLinkUrl, leadOrganisationPatch, SEND_AGAIN_REFUSED } from './guestLinkWords.js';
export { leadOrganisationPatch };
import { apiFetch } from '../readShare';

export * from './guestLinkWords.js';

const theirWords = (error) => {
  const words = typeof error?.message === 'string' && ['22023', '42501'].includes(String(error.code || '')) && error.message.length < 200 ? error.message : null;
  if (words) return words;
  if (isOffline(error) || globalThis.navigator?.onLine === false) return 'Sending a tool needs a connection, so try again when you’re back online.';
  return friendlyError(error, 'That didn’t work. Try again in a moment.');
};

/** The coach's links (the owner: everyone's), newest first; for one client, lead or contact (116) when one is given. */
export async function loadGuestLinks({ profileId = null, leadId = null, personId = null, limit = 100 } = {}) {
  const { data, error } = await supabase.rpc('coach_guest_links', { p_profile: profileId, p_lead: leadId, p_limit: limit, ...(personId ? { p_person: personId } : {}) });
  if (error) return { ok: false, error, message: theirWords(error), links: [] };
  return { ok: true, links: Array.isArray(data) ? data : [] };
}

/** Makes a link: { ok, link: { link_id, tool, link_path, code, expires_at, url } } or { ok: false, message }. */
export async function makeGuestLink({ tool, email, name = null, profileId = null, leadId = null }) {
  const { data, error } = await supabase.rpc('guest_link_make', { p_tool: tool, p_email: String(email || '').trim(), p_name: name ? String(name).trim() : null, p_profile: profileId, p_lead: leadId });
  if (error || !data?.link_path) return { ok: false, message: theirWords(error) };
  return { ok: true, link: { ...data, url: guestLinkUrl(data.link_path) } };
}

/**
 * Sends a tool to the person picked (CM; 116's guest_link_send): a client, a lead or a contact by id, their email taken
 * from their record (a lead or contact with none yet takes `email`, kept on their record), or someone new by `name` and
 * `email`, who joins Leads ("Sent a tool") unless their email is already one of the coach's people.
 * Answers { ok, link: { link_id, tool, tool_label, url, code, expires_at, for_name }, leadId, madeLead } or { ok: false, message }.
 */
export async function sendGuestLink({ tool, profileId = null, leadId = null, personId = null, name = null, email = null }) {
  const { data, error } = await supabase.rpc('guest_link_send', { p_tool: tool, p_profile: profileId, p_lead: leadId, p_person: personId,
    p_name: name ? String(name).trim() : null, p_email: email ? String(email).trim() : null });
  if (error || !data?.link_path) {
    if (['PGRST202', '42883'].includes(String(error?.code || ''))) return { ok: false, message: 'Sending a tool to someone needs an update to the database first.' };
    return { ok: false, message: theirWords(error) };
  }
  return { ok: true, link: { ...data, url: guestLinkUrl(data.link_path) }, leadId: data.lead_id || null, madeLead: data.made_lead === true };
}

/** Someone new (by name and email): the coach's own person with that email, or a new lead (116's tool_person_for). */
export async function toolPersonFor({ name, email }) {
  const { data, error } = await supabase.rpc('tool_person_for', { p_name: String(name || '').trim(), p_email: String(email || '').trim() });
  if (error || !data) return { ok: false, message: theirWords(error) };
  return { ok: true, profileId: data.profile_id || null, leadId: data.lead_id || null, personId: data.person_id || null, madeLead: data.made_lead === true };
}

/** B229: the lead just made keeps the organisation the Health Check was for. Never stops the send. */
export async function giveLeadOrganisation(leadId, label, organisations = []) {
  const patch = leadOrganisationPatch(label, organisations);
  if (!leadId || !patch) return false;
  try {
    const { error } = await supabase.from('coach_leads').update(patch).eq('id', leadId);
    return !error;
  } catch {
    return false;
  }
}

/* global __CLARITY_LIVE__ */
const LIVE = typeof __CLARITY_LIVE__ !== 'undefined' && __CLARITY_LIVE__ === true;

/**
 * Email it (CM; NEXT.md 8 Dec 00:35 answer 7): the portal's server emails the link and its code to the person the link
 * was made for (their email from their record, never typed), from the no-reply address named as the coach's full name,
 * replying to the coach (api/_routes/coach-send.js, kind 'tool_link'). Off the live site, where no /api answers (the
 * local stand-in), the stand-in's own copy of the server's code writes the email to its sent file instead
 * (tests/scale/stack.mjs, /standin/v1/tool-email). Answers { ok, sent, reason } or { ok: false, message }; never throws.
 */
export async function emailGuestLink(linkId) {
  let token = '';
  try { const { data } = await supabase.auth.getSession(); token = data?.session?.access_token || ''; } catch { token = ''; }
  const body = JSON.stringify({ kind: 'tool_link', linkId });
  const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` };
  try {
    const r = await apiFetch('/api/coach-send', { method: 'POST', headers, body });
    const answer = await r.json().catch(() => ({}));
    if (r.status === 404 && !answer.message && !LIVE) {
      const base = String(import.meta.env?.VITE_SUPABASE_URL || '').replace(/\/$/, '');
      if (/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(base)) {
        const s2 = await globalThis.fetch(`${base}/standin/v1/tool-email`, { method: 'POST', headers, body });
        const a2 = await s2.json().catch(() => ({}));
        return a2.sent === true ? { ok: true, sent: true } : { ok: a2.sent === false && !a2.message, sent: false, reason: a2.reason || null, message: a2.message || null };
      }
      return { ok: true, sent: false, reason: 'preview' };
    }
    if (answer.sent === true) return { ok: true, sent: true };
    if (answer.sent === false && answer.reason) return { ok: true, sent: false, reason: answer.reason, message: answer.message || null }; // B190: the server's why kept
    return { ok: false, message: answer.message || 'That didn’t send. Check your connection and try again.' };
  } catch {
    return { ok: false, message: 'That didn’t send. Check your connection and try again.' };
  }
}

/** The link and code again for Copy link, while the link is open: { ok, url, code, tool } or { ok: false, message }. */
export async function copyGuestLink(linkId) {
  const { data, error } = await supabase.rpc('guest_link_copy', { p_link: linkId });
  if (error) return { ok: false, message: theirWords(error) };
  if (!data?.ok) return { ok: false, message: 'That link has ended, so make a new one to send.' };
  return { ok: true, url: guestLinkUrl(data.link_path), code: data.code, tool: data.tool };
}

/** End this link: { ok } or { ok: false, message }. */
export async function endGuestLink(linkId) {
  const { error } = await supabase.rpc('guest_link_end', { p_link: linkId });
  return error ? { ok: false, message: theirWords(error) } : { ok: true };
}

/**
 * Sends the Strategic Alignment Health Check (follow-up 14, item 5; migration 094) through the partners' route as a
 * coach (`as: 'coach'`): { ok, link: { tool, tool_label, url, code, emailed } } or { ok: false, message }. With no server
 * here (the local stand-in, or a build served without /api: a bare 404) the link is made straight through 094's
 * coach_hc_create, as the server would, and nothing is emailed, as on a preview.
 */
export async function makeHealthCheckLink({ label, email, firstName = '' }) {
  const body = { label: String(label || '').trim(), email: String(email || '').trim(), firstName: String(firstName || '').trim(), as: 'coach' };
  const shaped = (a) => ({ ok: true, link: { tool: 'health-check', tool_label: 'Strategic Alignment Health Check', url: a.link, code: a.code, emailed: Boolean(a.emailed) } });
  try {
    const { data: s } = await supabase.auth.getSession();
    const r = await apiFetch('/api/partner-health-check', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${s?.session?.access_token || ''}` },
      body: JSON.stringify(body),
    });
    const answer = await r.json().catch(() => ({}));
    if (r.status === 404 && !answer.message) {
      const { data, error } = await supabase.rpc('coach_hc_create', { p_label: body.label, p_email: body.email });
      if (error || !data?.token) {
        if (['PGRST202', '42883'].includes(String(error?.code || ''))) return { ok: false, message: 'Sending a Health Check needs an update to the database first.' };
        return { ok: false, message: theirWords(error) };
      }
      return shaped({ link: guestLinkUrl(data.link_path), code: data.access_code, emailed: false });
    }
    if (!answer.ok) return { ok: false, message: answer.message || 'That didn’t send. Check your connection and try again.' };
    return shaped(answer);
  } catch (error) {
    return { ok: false, message: theirWords(error) };
  }
}


/**
 * FP1 and B244's leftover (NEXT.md 9 Dec 18:22; 179): a Health Check link nobody has started, sent again: the same link
 * with a new access code, its 30 days from now, emailed by the server to the address on it (or handed back to copy where
 * nothing is sent). A partner's page and a coach's Tools sent both ask it (`as: 'coach'` for a coach). Without a server
 * (the stand-in, a build served without /api: a bare 404) 179 is asked straight, and nothing is emailed, as on a preview.
 * @returns {Promise<{ ok: true, link: string, code: string, emailed: boolean, email: string|null } | { ok: false, message: string }>}
 */
export async function sendHealthCheckAgain(token, { asCoach = false } = {}) {
  try {
    const { data: s } = await supabase.auth.getSession();
    const r = await apiFetch('/api/partner-health-check', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${s?.session?.access_token || ''}` },
      body: JSON.stringify({ again: token, ...(asCoach ? { as: 'coach' } : {}) }),
    });
    const answer = await r.json().catch(() => ({}));
    if (r.status === 404 && !answer.message) {
      const { data, error } = await supabase.rpc('hc_link_send_again', { p_token: token });
      if (error) {
        if (['PGRST202', '42883'].includes(String(error?.code || ''))) return { ok: false, message: 'Sending it again needs an update to the database first.' };
        return { ok: false, message: theirWords(error) };
      }
      if (!data?.ok) return { ok: false, message: SEND_AGAIN_REFUSED[data?.error] || SEND_AGAIN_REFUSED.invalid };
      return { ok: true, link: guestLinkUrl(data.link_path), code: data.access_code, emailed: false, email: data.email || null };
    }
    if (!answer.ok) return { ok: false, message: answer.message || 'That didn’t send. Check your connection and try again.' };
    return { ok: true, link: answer.link, code: answer.code, emailed: Boolean(answer.emailed), email: answer.email || null };
  } catch (error) {
    return { ok: false, message: theirWords(error) };
  }
}

/** The coach's Health Check links (the owner: every coach's), newest first; none before 094. */
export async function loadHealthCheckLinks() {
  const { data, error } = await supabase.rpc('coach_hc_list');
  if (error) return { ok: false, links: [] };
  return { ok: true, links: Array.isArray(data) ? data : [] };
}

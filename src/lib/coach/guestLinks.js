// Guest links for any tool, from the coach portal (the Friday pack, part 3; migration 078): the database's asks. Each
// goes through 078's own functions, which the database allows only for a coach signed in with the 6-digit code, and
// only for the coach's own clients and leads (the owner: anyone's). The words are in guestLinkWords.js.
import { supabase } from '../supabase';
import { friendlyError, isOffline } from '../friendlyError';
import { guestLinkUrl } from './guestLinkWords.js';

export * from './guestLinkWords.js';

const theirWords = (error) => {
  const words = typeof error?.message === 'string' && ['22023', '42501'].includes(String(error.code || '')) && error.message.length < 200 ? error.message : null;
  if (words) return words;
  if (isOffline(error) || globalThis.navigator?.onLine === false) return 'Sending a tool needs a connection, so try again when you’re back online.';
  return friendlyError(error, 'That didn’t work. Try again in a moment.');
};

/** The coach's links (the owner: everyone's), newest first; for one client or lead when one is given. */
export async function loadGuestLinks({ profileId = null, leadId = null, limit = 100 } = {}) {
  const { data, error } = await supabase.rpc('coach_guest_links', { p_profile: profileId, p_lead: leadId, p_limit: limit });
  if (error) return { ok: false, error, message: theirWords(error), links: [] };
  return { ok: true, links: Array.isArray(data) ? data : [] };
}

/** Makes a link: { ok, link: { link_id, tool, link_path, code, expires_at, url } } or { ok: false, message }. */
export async function makeGuestLink({ tool, email, name = null, profileId = null, leadId = null }) {
  const { data, error } = await supabase.rpc('guest_link_make', { p_tool: tool, p_email: String(email || '').trim(), p_name: name ? String(name).trim() : null, p_profile: profileId, p_lead: leadId });
  if (error || !data?.link_path) return { ok: false, message: theirWords(error) };
  return { ok: true, link: { ...data, url: guestLinkUrl(data.link_path, email) } };
}

/** The link and code again for Copy link, while the link is open: { ok, url, code, tool } or { ok: false, message }. */
export async function copyGuestLink(linkId) {
  const { data, error } = await supabase.rpc('guest_link_copy', { p_link: linkId });
  if (error) return { ok: false, message: theirWords(error) };
  if (!data?.ok) return { ok: false, message: 'That link has ended, so make a new one to send.' };
  return { ok: true, url: guestLinkUrl(data.link_path, data.for_email), code: data.code, tool: data.tool };
}

/** End this link: { ok } or { ok: false, message }. */
export async function endGuestLink(linkId) {
  const { error } = await supabase.rpc('guest_link_end', { p_link: linkId });
  return error ? { ok: false, message: theirWords(error) } : { ok: true };
}

// Copy link (M29): the coach's one press that puts a link, or the words that go round it, on the clipboard.
import { supabase } from '../supabase';
import { dayWords } from '../time/index.js';

/** The page's own address for a link: /l/<token> on this site. */
export const linkAddress = (token, origin = globalThis.location?.origin || '') => `${String(origin).replace(/\/$/, '')}/l/${token}`;

/** Puts words on the clipboard; true when it worked (an older browser's copy command as the fallback). */
export async function copyText(text) {
  try {
    await globalThis.navigator.clipboard.writeText(String(text));
    return true;
  } catch {
    try {
      const area = document.createElement('textarea');
      area.value = String(text);
      area.setAttribute('readonly', '');
      area.className = 'ds-sr';
      document.body.appendChild(area);
      area.select();
      const ok = document.execCommand('copy');
      area.remove();
      return ok;
    } catch {
      return false;
    }
  }
}

/**
 * The client's link for one thing (073's link_make: the same link again while it has 30 days), as its address.
 * { ok: true, url } or { ok: false, message } in the database's own words ("Add Sam's email address first…").
 */
export async function makeLink(profileId, kind, targetId = null) {
  const { data, error } = await supabase.rpc('link_make', { p_profile: profileId, p_kind: kind, p_target: targetId });
  if (error) {
    const words = typeof error.message === 'string' && ['22023', 'CC409', '42501'].includes(String(error.code || '')) && error.message.length < 200 ? error.message : null;
    return { ok: false, message: words || (globalThis.navigator?.onLine === false ? 'Copy link needs a connection, so try again when you’re back online.' : 'That didn’t work. Try again in a moment.') };
  }
  return /^[0-9a-f]{64}$/.test(String(data?.token || '')) ? { ok: true, url: linkAddress(data.token), expiresAt: data.expires_at || null } : { ok: false, message: 'That didn’t work. Try again in a moment.' };
}

/** "Link copied. It works until Sun 1 Mar." (an existing link handed back may have less than 90 days left), or the summary's own words. */
export function copiedWords(made, { zone, summaryFor = null } = {}) {
  if (summaryFor) return `Link copied. It works while ${summaryFor} is your client, with their earlier summaries too.`;
  return made?.expiresAt ? `Link copied. It works until ${dayWords(new Date(made.expiresAt), zone)}.` : 'Link copied.';
}

export { invoiceShareText } from './share.js';

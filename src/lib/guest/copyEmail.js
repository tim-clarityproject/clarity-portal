// Guest links: asks the server to email the guest a copy of their plan
// (api/_routes/guest-copy.js). The browser sends only its visit key: the server
// learns who to email, and what the plan says, from the database. It never
// sends from a preview or a developer's machine, and then answers
// { sent: false }.

import { apiFetch } from '../readShare';
import { cleanEmail } from './rules.js';

/**
 * @param {string} visit the visit key from guest_open
 * @returns {Promise<{sent: boolean, limit?: boolean}>} never throws; `limit`
 *   when too many copies have been asked for (3 a link each hour)
 */
export async function sendGuestCopy(visit) {
  try {
    const res = await apiFetch('/api/guest-copy', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ visit }),
    });
    const body = await res.json().catch(() => ({}));
    if (res.ok && body && body.ok === true && body.sent === true) return { sent: true };
    return res.status === 429 ? { sent: false, limit: true } : { sent: false };
  } catch {
    return { sent: false };
  }
}

/**
 * The 6-digit code that shows a guest their earlier answers (migration 046):
 * the server emails it to the guest's own address, from the database.
 * @returns {Promise<{sent: boolean, never?: boolean, limit?: boolean}>} never
 *   throws; `never` on a deployment that never sends (a preview, a
 *   developer's machine)
 */
export async function sendGuestCode(visit) {
  try {
    const res = await apiFetch('/api/guest-copy', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ visit, kind: 'code' }),
    });
    const body = await res.json().catch(() => ({}));
    if (res.ok && body?.ok === true && body.sent === true) return { sent: true };
    if (res.ok && body?.ok === true && body.sent === false) return { sent: false, never: true };
    return res.status === 429 ? { sent: false, limit: true } : { sent: false };
  } catch {
    return { sent: false };
  }
}

/**
 * The email the link was made for, for the start page's box (fix list 4, w): asked of the server by the link's token,
 * so it is never in the address. '' when there is none, the link has closed, or no server answers (a developer's
 * machine): the guest then types it.
 * @param {string} token the link's 64-character token
 * @returns {Promise<string>} never throws
 */
export async function guestLinkEmail(token) {
  try {
    const res = await apiFetch('/api/guest-copy', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token, kind: 'email' }),
    });
    const body = await res.json().catch(() => ({}));
    return res.ok && body?.ok === true && typeof body.email === 'string' ? cleanEmail(body.email) : '';
  } catch {
    return '';
  }
}

/**
 * B314 (C7-T12 for the Health Check): the email a Health Check link was sent to, from the server (never the address), so
 * the start page shows it masked with "Not you?". '' when there is none, the link is switched off, or no server answers.
 * @param {string} token the Health Check link's token
 * @returns {Promise<string>} never throws
 */
export async function healthCheckLinkEmail(token) {
  try {
    const res = await apiFetch('/api/guest-copy', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token, kind: 'hc-email' }),
    });
    const body = await res.json().catch(() => ({}));
    return res.ok && body?.ok === true && typeof body.email === 'string' ? cleanEmail(body.email) : '';
  } catch {
    return '';
  }
}

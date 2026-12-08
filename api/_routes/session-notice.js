// /api/session-notice (follow-up 15; migration 095): tells clients about the calls booked, moved or cancelled that are
// due (api/_sessionNotices.js), and (106; S12) a workshop's registrants and a poll's people (api/_inviteNotices.js).
// Asked by the pages just after a change, by 095's and 106's triggers through pg_net, and every 15 minutes with the
// reminders. It takes nothing from the asker: it only ever does what the database has queued, each notice claimed
// once, so asking it again sends nothing twice.
//   POST {}  → { ok: true, done, invites }   or { ok: true, done: 0, reason: 'preview' | 'setup' | 'not_ready' }
// Only the live site tells anyone (maySend).
import { runSessionNotices } from '../_sessionNotices.js';
import { runInviteNotices } from '../_inviteNotices.js';
import { portalOrigin } from '../_portalOrigin.js';

export const config = { maxDuration: 60 };

export default async function handler(req, res, env = process.env) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST' && req.method !== 'GET') { res.status(405).json({ ok: false }); return; }
  try {
    const origin = portalOrigin(req.headers || {}, env);
    const out = await runSessionNotices(env, { origin });
    const invites = await runInviteNotices(env, { origin }).catch(() => ({ done: 0, reason: 'db' }));
    res.status(200).json({ ok: true, ...out, invites: invites.done || 0 });
  } catch {
    res.status(200).json({ ok: false, done: 0 });
  }
}

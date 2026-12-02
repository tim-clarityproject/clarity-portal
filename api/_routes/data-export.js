// "Download my data" (the Friday pack 2, part 3; migration 083): emails the one-click link to a ZIP the person's own
// device kept, when it took longer than a minute to make.
//   POST /api/data-export  { id }      with the person's own sign-in (Authorization: Bearer <their session>)
//   200 { ok: true, sent: true }       the link went to their own account's email
//   200 { ok: true, sent: false }      this deployment never sends (anywhere but the live site)
//   200 { ok: false, sent: false }     not set up yet (083 hasn't run, or no email settings), or already emailed
//   400 the id is the wrong shape;  401 not signed in;  403 the ZIP isn't theirs;  502 no answer
//
// The browser never says who the email goes to, and never sees the link. First the database is asked AS THE PERSON
// (083's data_export_may_link: the ZIP is theirs, has no link yet, and a client's is still theirs, with the 6-digit
// code); then, with the server's key, data_export_link makes the link for that same person and hands back their own
// account's email, and the link goes only into that email. Nothing is logged: no address, link or answer. The link
// starts with one of the portal's own addresses, never the request's host.
//
// Environment variables (Vercel): RESEND_API_KEY, COACH_EMAIL_FROM (or GUEST_EMAIL_FROM, or ALIGNMENT_EMAIL_FROM),
// SUPABASE_SERVICE_ROLE_KEY, and the Supabase URL and anon key the app already has.

import { createClient } from '@supabase/supabase-js';
import { asCallerClient, canSend, emailFrom, isMissingFunction, sendWithResend, supabaseOf, UUID } from '../_coachEmails.js';
import { maySend } from '../_guestEmails.js';
import { portalOrigin } from '../_portalOrigin.js';
import { dataReadyEmail } from '../../src/lib/email/linkEmails.js';

function reply(res, status, body) {
  res.setHeader('Cache-Control', 'no-store');
  res.status(status).json(body);
}

const bearer = (req) => {
  const h = String(req.headers?.authorization || '');
  return /^Bearer [A-Za-z0-9._-]{20,4096}$/.test(h) ? h.slice(7) : null;
};

export default async function handler(req, res, env = process.env, opts = {}) {
  if (req.method !== 'POST') return reply(res, 405, { ok: false });
  const token = bearer(req);
  if (!token) return reply(res, 401, { ok: false });
  const id = String(req.body?.id || '');
  if (!UUID.test(id)) return reply(res, 400, { ok: false });
  // Only the live site sends: anywhere else nothing is asked or sent, so a test can never email a person.
  if (!maySend(env)) return reply(res, 200, { ok: true, sent: false });
  if (!canSend(env) || !env.SUPABASE_SERVICE_ROLE_KEY) return reply(res, 200, { ok: false, sent: false });
  try {
    const db = asCallerClient(env, token);
    const who = await db.auth.getUser(token);
    const userId = who?.data?.user?.id;
    if (who?.error || !userId) return reply(res, 401, { ok: false });
    const may = await db.rpc('data_export_may_link', { p_id: id });
    if (may.error) return reply(res, isMissingFunction(may.error) ? 200 : 502, { ok: false, sent: false });
    if (may.data !== true) return reply(res, 403, { ok: false });
    const server = createClient(supabaseOf(env).url, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
    const made = await server.rpc('data_export_link', { p_id: id, p_user: userId });
    if (made.error) return reply(res, made.error.code === '42501' ? 403 : 502, { ok: false });
    const r = made.data || {};
    if (!r.ok || typeof r.link !== 'string' || !/^[0-9a-f]{64}$/.test(r.link) || !r.email) return reply(res, 200, { ok: false, sent: false });
    const link = `${portalOrigin(req.headers, env)}/download/${r.link}`;
    const doc = dataReadyEmail({ firstName: r.first_name || '', link, client: r.client ? r.client_name || 'Your client' : null });
    // Throws when Resend didn't take it (the catch answers 502).
    await sendWithResend(env, { to: r.email, ...emailFrom(doc) }, opts);
    await server.rpc('data_export_mark_emailed', { p_id: id, p_user: userId });
    return reply(res, 200, { ok: true, sent: true });
  } catch {
    return reply(res, 502, { ok: false });
  }
}

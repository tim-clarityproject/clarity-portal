// Add a coach (Phase 6a run 1; M11's Settings, Coaches): the owner adds an
// associate, who gets the branded invite to set their password.
//
// POST { firstName, fullName, email, role ('coach' or 'partner', 075) }, with the owner's own sign-in as the
// Authorization header. It:
//   1. checks that the caller is the owner (public.is_owner(), asked as them);
//   2. only on the live site, asks Supabase to invite that email (Supabase
//      sends its saved invite template: email-templates/supabase-invite, made
//      from the portal's one shared email template) and adds their row to
//      public.coaches as a coach, switched on.
// POST { kind: 'resend', coachId } (B140, C54's bugs, cycle 8; Google Workspace's Resend invite): the owner sends an
// invited coach's invite again while they haven't set up. B224 (cycle 25): that works until a password is set.
// Supabase's invite goes again to anyone whose link hasn't been used (the invite's page hands the link in only at
// Set my password, so opening it, or a mail scanner's check, never uses it); for one whose link was used but who never
// finished (an invite opened before B224), Supabase's own set-a-password email goes instead (resetPasswordForEmail,
// to New password). Only someone who has set up is told to sign in at the coaches' page.
// Nothing is sent, and nobody is added, from a preview or a developer's
// machine (maySend: production only): the answer then says sent: false.
//
// Needs SUPABASE_URL (or VITE_SUPABASE_URL), SUPABASE_ANON_KEY (or
// VITE_SUPABASE_ANON_KEY) and SUPABASE_SERVICE_ROLE_KEY in Vercel.
import { createClient } from '@supabase/supabase-js';
import { codeRefusal } from '../_coachCode.js';
import { maySend, oneAddress } from '../_guestEmails.js';
import { portalOrigin } from '../_portalOrigin.js';
import { hasAgreed } from '../../src/lib/signIn/terms.js';

const reply = (res, status, body) => { res.status(status).setHeader('Cache-Control', 'no-store'); res.json(body); };
const clean = (v, max) => String(v ?? '').replace(/[\u0000-\u001F\u007F​-‏‪-‮⁠-⁤﻿]/g, '').replace(/\s+/g, ' ').trim().slice(0, max);

export default async function handler(req, res) {
  if (req.method !== 'POST') return reply(res, 405, { message: 'That didn’t work. Try again in a moment.' });
  const env = process.env;
  const url = env.SUPABASE_URL || env.VITE_SUPABASE_URL;
  const anon = env.SUPABASE_ANON_KEY || env.VITE_SUPABASE_ANON_KEY;
  const token = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  if (!url || !anon || !token) return reply(res, 401, { message: 'Sign in again to carry on.' });

  const resend = req.body?.kind === 'resend';
  const coachId = clean(req.body?.coachId, 40);
  if (resend) {
    if (!/^[0-9a-f-]{36}$/i.test(coachId)) return reply(res, 400, { message: 'That didn’t work. Try again in a moment.' });
    return resendInvite(req, res, { env, url, anon, token, coachId });
  }
  const firstName = clean(req.body?.firstName, 60);
  const fullName = clean(req.body?.fullName, 120) || null;
  const email = clean(req.body?.email, 254).toLowerCase();
  // An associate coach, or a Health Check partner (075: makes and sends outside Health Checks, and nothing else).
  const role = req.body?.role === 'partner' ? 'partner' : 'coach';
  if (!firstName) return reply(res, 400, { message: 'Type their first name to carry on.' });
  if (!oneAddress(email)) return reply(res, 400, { message: 'That email doesn’t look right. Check it and try again.' });

  // Only a sign-in that has given its 6-digit code (054).
  const noCode = codeRefusal(token, {});
  if (noCode) return reply(res, noCode.status, noCode.body);

  // Asked as the caller: only the owner may add a coach.
  const asCaller = createClient(url, anon, { global: { headers: { Authorization: `Bearer ${token}` } }, auth: { persistSession: false, autoRefreshToken: false } });
  const { data: owner, error: ownerError } = await asCaller.rpc('is_owner');
  if (ownerError || owner !== true) return reply(res, 403, { message: 'Only the owner can add a coach.' });

  if (!maySend(env)) return reply(res, 200, { ok: true, sent: false });
  if (!env.SUPABASE_SERVICE_ROLE_KEY) return reply(res, 500, { message: 'That didn’t work. Let Tim know the invite isn’t set up yet.' });

  const admin = createClient(url, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: invited, error: inviteError } = await admin.auth.admin.inviteUserByEmail(email, { redirectTo: `${portalOrigin(req.headers, env)}/auth/invite`, data: { first_name: firstName } });
  if (inviteError || !invited?.user?.id) {
    const already = /already|registered|exists/i.test(inviteError?.message || '');
    return reply(res, already ? 409 : 502, { message: already ? 'Someone already has an account with that email. Ask them to sign in, then add them as a coach.' : 'The invite didn’t go. Try again in a moment.' });
  }
  const row = { user_id: invited.user.id, role, display_first_name: firstName, email, active: true };
  let { error: rowError } = await admin.from('coaches').insert({ ...row, full_name: fullName });
  // Before migration 049 there is no full name to keep.
  if (rowError && /full_name/.test(rowError.message || '')) ({ error: rowError } = await admin.from('coaches').insert(row));
  if (rowError) return reply(res, 502, { message: 'The invite went, but their coach page didn’t open. Let Tim know.' });
  return reply(res, 200, { ok: true, sent: true });
}

/** B140: the invite again, for a coach the owner added who hasn't opened it yet. */
async function resendInvite(req, res, { env, url, anon, token, coachId }) {
  const noCode = codeRefusal(token, {});
  if (noCode) return reply(res, noCode.status, noCode.body);
  const asCaller = createClient(url, anon, { global: { headers: { Authorization: `Bearer ${token}` } }, auth: { persistSession: false, autoRefreshToken: false } });
  const { data: owner, error: ownerError } = await asCaller.rpc('is_owner');
  if (ownerError || owner !== true) return reply(res, 403, { message: 'Only the owner can send an invite.' });
  if (!maySend(env)) return reply(res, 200, { ok: true, sent: false });
  if (!env.SUPABASE_SERVICE_ROLE_KEY) return reply(res, 500, { message: 'That didn’t work. Let Tim know the invite isn’t set up yet.' });
  const admin = createClient(url, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: row } = await admin.from('coaches').select('user_id, email, display_first_name, role, active').eq('id', coachId).maybeSingle();
  if (!row?.email || row.role === 'owner' || !row.active) return reply(res, 404, { message: 'That coach isn’t here any more. Reload the page.' });
  const { error } = await admin.auth.admin.inviteUserByEmail(row.email, { redirectTo: `${portalOrigin(req.headers, env)}/auth/invite`, data: { first_name: row.display_first_name } });
  if (error) {
    const opened = /already|registered|exists/i.test(error.message || '');
    if (!opened) return reply(res, 502, { message: 'The invite didn’t go. Try again in a moment.' });
    // B224: used but never finished (no password, nothing agreed): a set-a-password link goes instead.
    const { data: got } = row.user_id ? await admin.auth.admin.getUserById(row.user_id).catch(() => ({ data: null })) : { data: null };
    if (got?.user && !hasAgreed(got.user)) {
      const asAnyone = createClient(url, anon, { auth: { persistSession: false, autoRefreshToken: false } });
      const { error: again } = await asAnyone.auth.resetPasswordForEmail(row.email, { redirectTo: `${portalOrigin(req.headers, env)}/auth/reset-password` });
      if (!again) return reply(res, 200, { ok: true, sent: true, email: row.email, how: 'password' });
      return reply(res, 502, { message: 'The invite didn’t go. Try again in a moment.' });
    }
    return reply(res, 409, { message: `${row.display_first_name ? `${row.display_first_name} has` : 'They have'} set up their account already. Ask them to sign in at the coaches’ page.` });
  }
  return reply(res, 200, { ok: true, sent: true, email: row.email });
}

// A Health Check partner sends an outside Health Check (fix list 2, part B; migration 075). Served by api/coach.js as
// /api/partner-health-check.
//
// POST { label, email, firstName }, with the partner's own sign-in (and its 6-digit code) as the Authorization header:
//   1. the link is made as the partner, by 075's partner_hc_create, so the database decides who may (a partner, signed
//      in with the code, for their own link only) and the link records them as its coach: their guest's answers go to
//      them alone (044);
//   2. only on the live site, the link and its code go to their contact in the Health Check email, from the partner by
//      first name (healthCheckLinkEmail; the one shared template). Nothing is sent from a preview or a developer's
//      machine (maySend); the answer then says emailed: false, and the page offers the link and code to send by hand.
//   3. once the email went, the link is marked emailed (132's hc_link_emailed), so the lists say "Sent" only then.
// The answer carries the link and the code once, for the partner to copy. Nothing is logged.
//
// Follow-up 14, item 5 (Tim, 7 Dec): the owner and the associate coaches send it too, from Guests' Send a tool, with
// { ..., as: 'coach' }: the link is made by 094's coach_hc_create instead (a coach signed in with the code), recorded
// with that coach as its coach, so the answers go to whoever sent it; the email and the answer are the same.
import { asCallerClient, emailFrom, sendOutcome, canSend, supabaseOf } from '../_coachEmails.js';
import { codeRefusal } from '../_coachCode.js';
import { maySend, oneAddress } from '../_guestEmails.js';
import { portalOrigin } from '../_portalOrigin.js';
import { healthCheckLinkEmail } from '../../src/lib/email/emails.js';

const reply = (res, status, body) => { res.status(status).setHeader('Cache-Control', 'no-store'); res.json(body); };
const clean = (v, max) => String(v ?? '').replace(/[\u0000-\u001F\u007F​-‏‪-‮⁠-⁤﻿]/g, '').replace(/\s+/g, ' ').trim().slice(0, max);

/** The refusal words for 075's errors, never the database's own. */
export function partnerRefusal(error, { asCoach = false } = {}) {
  const code = error?.code || '';
  if (code === '42501') return { status: 403, message: asCoach ? 'Only a coach can send these.' : 'Only a Health Check partner can send these.' };
  // A coach before 094 is on the database: the function isn't there yet.
  if (asCoach && (code === 'PGRST202' || code === '42883')) return { status: 503, message: 'Sending a Health Check needs an update to the database first.' };
  if (code === 'CC429') return { status: 429, message: 'That’s 50 links today, so try again tomorrow.' };
  if (code === '22023') return { status: 400, message: /email/i.test(error?.message || '') ? 'Type their email to carry on.' : 'Type the organisation’s name to carry on.' };
  return { status: 502, message: 'That didn’t work. Try again in a moment.' };
}

// FP1 (NEXT.md 9 Dec 18:22, as DocuSign's Resend; migration 179): POST { again: <link token> } sends a link nobody has
// started again: the same link with a new access code (179's hc_link_send_again, the sender's own link only), its 30
// days started again, emailed to the address on the link as a new one is, or handed back to copy when nothing is sent.
// 179's refusals: the same words as the page's own (SEND_AGAIN_REFUSED in src/lib/coach/guestLinkWords.js; the test
// tests/performance/fp1-send-again.test.mjs keeps the two equal), so the server and the stand-in say the same.
export const AGAIN_REFUSED = Object.freeze({
  started: 'They’ve started it already, so their link carries on as it is.',
  switched_off: 'This link is switched off.',
  invalid: 'That link isn’t one of yours.',
});

/** The signed-in sender's account id, from their own sign-in (only ever used for a read made as them). */
export function senderOf(token) {
  try {
    const part = String(token || '').split('.')[1] || '';
    const sub = JSON.parse(Buffer.from(part.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8'))?.sub;
    return typeof sub === 'string' && /^[0-9a-f-]{36}$/i.test(sub) ? sub : null;
  } catch { return null; }
}

/**
 * B363: the email a sender's guests reply to: their own "Email clients see" (094's coaches.email), read as the sender
 * (their own row only, under its rules), or null: a partner, a coach with none set, or a read that didn't answer.
 */
export async function replyToOf(asCaller, token) {
  const me = senderOf(token);
  if (!me) return null;
  try {
    const { data } = await asCaller.from('coaches').select('email').eq('user_id', me).eq('active', true).maybeSingle();
    const email = String(data?.email || '').trim();
    return email && oneAddress(email) ? email : null;
  } catch { return null; }
}

export async function sendLinkAgain({ env, origin, token, body, client = null, send = sendOutcome }) {
  const again = clean(body?.again, 200);
  if (!again) return { status: 400, body: { message: 'That didn’t work. Try again in a moment.' } };
  const noCode = codeRefusal(token, {});
  if (noCode) return noCode;
  const asCaller = client || asCallerClient(env, token);
  const { data, error } = await asCaller.rpc('hc_link_send_again', { p_token: again });
  if (error) {
    if (error.code === 'PGRST202' || error.code === '42883') return { status: 503, body: { message: 'Sending it again needs an update to the database first.' } };
    const r = partnerRefusal(error, { asCoach: body?.as === 'coach' });
    return { status: r.status, body: { message: r.message } };
  }
  if (!data?.ok) return { status: 409, body: { message: AGAIN_REFUSED[data?.error] || AGAIN_REFUSED.invalid } };
  const link = `${origin}${data.link_path}`;
  let emailed = false;
  if (maySend(env) && canSend(env) && oneAddress(String(data.email || ''))) {
    const doc = healthCheckLinkEmail({ firstName: clean(body?.firstName, 60), coachFirst: data.coach_name || '', link, code: data.access_code });
    // B363 (cycle 30): sent again, it replies where the first one did: the sender's "Email clients see" (094's
    // coaches.email, Settings › Your details), read as the sender, so a partner (who reads no coach row) has none.
    const replyTo = await replyToOf(asCaller, token);
    emailed = (await send(env, { to: data.email, ...emailFrom(doc), ...(replyTo ? { replyTo } : {}) })) === 'sent';
    if (emailed) await Promise.resolve(asCaller.rpc('hc_link_emailed', { p_token: data.token })).catch(() => null);
  }
  return { status: 200, body: { ok: true, link, code: data.access_code, emailed, email: data.email || null, label: data.label || null } };
}

export async function sendPartnerLink({ env, origin, token, body, client = null, send = sendOutcome }) {
  if (body?.again) return sendLinkAgain({ env, origin, token, body, client, send });
  const label = clean(body?.label, 120);
  const email = clean(body?.email, 254).toLowerCase();
  const firstName = clean(body?.firstName, 60);
  if (!label) return { status: 400, body: { message: 'Type the organisation’s name to carry on.' } };
  if (!oneAddress(email)) return { status: 400, body: { message: 'That email doesn’t look right. Check it and try again.' } };
  const noCode = codeRefusal(token, {});
  if (noCode) return noCode;
  const asCaller = client || asCallerClient(env, token);
  const asCoach = body?.as === 'coach';
  const { data, error } = await asCaller.rpc(asCoach ? 'coach_hc_create' : 'partner_hc_create', { p_label: label, p_email: email });
  if (error || !data?.token) {
    const r = partnerRefusal(error, { asCoach });
    return { status: r.status, body: { message: r.message } };
  }
  const link = `${origin}${data.link_path}`;
  let emailed = false;
  if (maySend(env) && canSend(env)) {
    const doc = healthCheckLinkEmail({ firstName, coachFirst: data.coach_name || '', link, code: data.access_code });
    // A coach's link replies to the email their clients see (094's reply_to; Settings, Your details).
    emailed = (await send(env, { to: email, ...emailFrom(doc), ...(asCoach && data.reply_to ? { replyTo: data.reply_to } : {}) })) === 'sent';
    // 132 (C5-10): the list says "Sent" only for a link whose email went. Before 132 the call is refused; the link
    // still reads "Link made", which is true.
    if (emailed) await Promise.resolve(asCaller.rpc('hc_link_emailed', { p_token: data.token })).catch(() => null);
  }
  return { status: 200, body: { ok: true, link, code: data.access_code, emailed } };
}

export default async function handler(req, res) {
  if (req.method !== 'POST') return reply(res, 405, { message: 'That didn’t work. Try again in a moment.' });
  const env = process.env;
  const { url, anon } = supabaseOf(env);
  const token = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  if (!url || !anon || !token) return reply(res, 401, { message: 'Sign in again to carry on.' });
  const out = await sendPartnerLink({ env, origin: portalOrigin(req.headers || {}, env), token, body: req.body || {} });
  return reply(res, out.status, out.body);
}

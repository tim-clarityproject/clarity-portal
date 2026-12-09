// Guest links: emails a guest a copy of the plan they just made (mock-up M9,
// the guest's end page: "A copy is on its way to …").
//   POST /api/guest-copy  { visit }
// and, with kind 'code', the 6-digit code that shows a guest their earlier
// answers when they open their link again after choosing Only you
// (migration 046; 035's guest_email_code_issue, asked with the server's
// key, which checks the visit, limits the codes and hands back the guest's
// own address and the code; neither is ever sent back to the browser):
//   POST /api/guest-copy  { visit, kind: 'code' }
// and, with kind 'email', the email the link was made for, so the start page
// fills it in without it ever being in the address (fix list 4, w: personal
// data never goes in a URL). Only for a link still open; read with the
// server's key from guest_links by the token's hash, as the database keeps it
// (035's _guest_hash). Whoever holds the link held the email in its address
// before; nothing more is given away. Never sends anything, so it answers on
// previews too:
//   POST /api/guest-copy  { token, kind: 'email' }
//   200 { ok: true, email } | { ok: false } (no such open link, or not set up)
// and, with kind 'hc-email' (B314, C7-T12 for the Strategic Alignment Health Check), the email a Health Check link was
// sent to (alignment_sessions.respondent_email, read with the server's key by the link's own token), so its start page
// shows it masked with "Not you?" as guest links do. Only for a link not switched off; never sends anything:
//   POST /api/guest-copy  { token, kind: 'hc-email' }
//   200 { ok: true, email } | { ok: false }
//   200 { ok: true, sent: true } | { ok: true, sent: false } (never sends here)
//   200 { ok: false, sent: false } nothing to send (a limit, or 046 not run)
//
// The browser never says who the email goes to, or what it says. It sends
// only its visit key; the database (migration 042, guest_copy_issue, asked
// with the server's key) checks the visit, counts the send (3 a link each
// hour, 10 a guest each day) and hands back the guest's own email and
// their own rows. Anything else in the request is ignored.
//
// It sends only from the live site (maySend): on a preview or a developer's
// machine it answers { ok: true, sent: false } without asking the database
// or the email provider anything, so a test there can never email a person.
//
// Answers: { ok, sent }. Errors are generic, the address is never sent back,
// and nothing is logged: no address, visit key or answer.
//   200 { ok: true,  sent: true }    the copy went
//   200 { ok: true,  sent: false }   this deployment never sends
//   200 { ok: false, sent: false }   not set up yet (no server key, or 035
//                                    and 042 haven't run), or nothing to send
//   400 the visit key is the wrong shape, or the visit has ended
//   429 the send limit
//   502 the database or the email provider didn't answer
//
// The link in the email starts with one of the portal's own addresses
// (_portalOrigin.js), never the request's host.
//
// Environment variables (Vercel): RESEND_API_KEY, GUEST_EMAIL_FROM (or
// ALIGNMENT_EMAIL_FROM), SUPABASE_SERVICE_ROLE_KEY, and the Supabase URL
// the app already has (SUPABASE_URL or VITE_SUPABASE_URL).

import { createHash } from 'node:crypto';
import { COPY_TOOLS, copyContent, guestCodeEmail, maySend, oneAddress, planCopyEmail } from '../_guestEmails.js';
import { portalOrigin } from '../_portalOrigin.js';
import { toolReturnSend } from '../_toolReturn.js';

const VISIT = /^[0-9a-f]{64}$/;

function reply(res, status, body) {
  res.setHeader('Cache-Control', 'no-store');
  res.status(status).json(body);
}

const config = () => ({
  url: process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL,
  key: process.env.SUPABASE_SERVICE_ROLE_KEY,
  resend: process.env.RESEND_API_KEY,
  from: process.env.GUEST_EMAIL_FROM || process.env.ALIGNMENT_EMAIL_FROM,
});

// Always with the server's key: both functions are closed to everyone else.
async function rpc(name, args) {
  const { url, key } = config();
  // A newer Supabase secret key (not a JWT) goes in apikey only.
  const headers = { 'Content-Type': 'application/json', apikey: key };
  if (key.startsWith('eyJ')) headers.Authorization = `Bearer ${key}`;
  const r = await fetch(`${url}/rest/v1/rpc/${name}`, { method: 'POST', headers, body: JSON.stringify(args) });
  if (!r.ok) {
    const e = new Error('rpc');
    e.status = r.status;
    throw e;
  }
  return r.json();
}

async function sendWithResend({ to, subject, html, text, attachments }) {
  const { resend, from } = config();
  const r = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${resend}` },
    body: JSON.stringify({ from, to: [to], subject, html, text, attachments }),
  });
  if (!r.ok) throw new Error('send');
}

// The count of this send is taken back, so the copy can be asked for again.
async function notSent(visit) {
  try { await rpc('guest_copy_failed', { p_visit: visit }); } catch { /* nothing more to do */ }
}

export default async function handler(req, res) {
  if (req.method !== 'POST') return reply(res, 405, { ok: false, sent: false, error: 'invalid' });

  const body = req.body && typeof req.body === 'object' ? req.body : {};
  if (body.kind === 'email') return linkEmail(res, body.token);
  if (body.kind === 'hc-email') return healthCheckEmail(res, body.token);
  if (body.kind === 'return' || body.kind === 'return-used' || body.kind === 'coach') return sendReturn(req, res, body);
  const { visit } = body;
  if (typeof visit !== 'string' || !VISIT.test(visit)) return reply(res, 400, { ok: false, sent: false, error: 'invalid' });

  // The first line of defence: only the live site ever sends.
  if (!maySend(process.env)) return reply(res, 200, { ok: true, sent: false });

  const { url, key, resend, from } = config();
  if (!url || !key || !resend || !from) return reply(res, 200, { ok: false, sent: false });

  if (body.kind === 'code') return sendCode(res, visit);

  let issue;
  try {
    issue = await rpc('guest_copy_issue', { p_visit: visit });
  } catch (e) {
    // 404: migration 042 hasn't run yet. 403: the visit has ended.
    if (e.status === 404) return reply(res, 200, { ok: false, sent: false });
    if (e.status === 403) return reply(res, 400, { ok: false, sent: false, error: 'invalid' });
    return reply(res, 502, { ok: false, sent: false });
  }
  if (!issue || issue.ok !== true) {
    if (issue?.error === 'limit') return reply(res, 429, { ok: false, sent: false, error: 'limit' });
    return reply(res, 200, { ok: false, sent: false });
  }

  // Who it goes to and what it says come from the database's answer only.
  // One address only: never a list, or a name beside an address.
  const to = oneAddress(issue.email);
  const content = COPY_TOOLS.includes(issue.tool) && Array.isArray(issue.rows) ? copyContent(issue.rows[0]) : null;
  if (!to || !content) {
    await notSent(visit);
    return reply(res, 200, { ok: false, sent: false });
  }

  try {
    await sendWithResend({
      to,
      ...planCopyEmail({
        // Only ever one of the portal's own addresses, never the request's host.
        origin: portalOrigin(req.headers),
        toolLabel: issue.tool_label,
        coachName: issue.coach_first_name,
        goal: content.goal,
        nextSteps: content.nextSteps,
      }),
    });
  } catch {
    await notSent(visit);
    return reply(res, 502, { ok: false, sent: false });
  }
  return reply(res, 200, { ok: true, sent: true });
}

// The code that shows a guest their earlier answers (046): to the guest's
// own address only, as the database gives it.
async function sendCode(res, visit) {
  let issue;
  try {
    issue = await rpc('guest_email_code_issue', { p_visit: visit });
  } catch (e) {
    if (e.status === 404) return reply(res, 200, { ok: false, sent: false });
    if (e.status === 403) return reply(res, 400, { ok: false, sent: false, error: 'invalid' });
    return reply(res, 502, { ok: false, sent: false });
  }
  const to = oneAddress(issue?.email);
  if (!issue || issue.ok !== true || !to || !/^[0-9]{6}$/.test(`${issue.code || ''}`)) return reply(res, 200, { ok: false, sent: false });
  try {
    await sendWithResend({ to, ...guestCodeEmail({ code: issue.code }) });
  } catch {
    return reply(res, 502, { ok: false, sent: false });
  }
  return reply(res, 200, { ok: true, sent: true });
}

// The email a link was made for (046's for_email), for the start page's box: only while the link is open.
// A Health Check link's token: 32 random bytes in URL-safe base64 (075, 094), 43 characters.
const HC_TOKEN = /^[A-Za-z0-9_-]{32,64}$/;
async function healthCheckEmail(res, token) {
  if (typeof token !== 'string' || !HC_TOKEN.test(token)) return reply(res, 400, { ok: false });
  const { url, key } = config();
  if (!url || !key) return reply(res, 200, { ok: false });
  const headers = { apikey: key };
  if (key.startsWith('eyJ')) headers.Authorization = `Bearer ${key}`;
  try {
    const r = await fetch(`${url}/rest/v1/alignment_sessions?select=respondent_email,link_disabled&token=eq.${encodeURIComponent(token)}&limit=1`, { headers });
    if (!r.ok) return reply(res, 200, { ok: false });
    const [s] = await r.json();
    const email = s && !s.link_disabled ? oneAddress(s.respondent_email) : null;
    return reply(res, 200, email ? { ok: true, email } : { ok: false });
  } catch {
    return reply(res, 200, { ok: false });
  }
}

async function linkEmail(res, token) {
  if (typeof token !== 'string' || !VISIT.test(token)) return reply(res, 400, { ok: false });
  const { url, key } = config();
  if (!url || !key) return reply(res, 200, { ok: false });
  const hash = createHash('sha256').update(token).digest('hex');
  const headers = { apikey: key };
  if (key.startsWith('eyJ')) headers.Authorization = `Bearer ${key}`;
  try {
    const r = await fetch(`${url}/rest/v1/guest_links?select=for_email,switched_off_at,expires_at&token_hash=eq.${hash}&limit=1`, { headers });
    if (!r.ok) return reply(res, 200, { ok: false });
    const [l] = await r.json();
    const open = l && !l.switched_off_at && l.expires_at && Date.parse(/[zZ]|[+-]\d\d:?\d\d$/.test(l.expires_at) ? l.expires_at : `${l.expires_at}Z`) > Date.now();
    const email = open ? oneAddress(l.for_email) : null;
    return reply(res, 200, email ? { ok: true, email } : { ok: false });
  } catch {
    return reply(res, 200, { ok: false });
  }
}

// The one-time link back to work saved from a coach's standing tool link (175; NEXT.md 9 Dec 17:55). The browser has
// already saved (tool_link_save) or asked for a new link (tool_link_send_new), which queues the email in the database;
// this takes it, once, and sends it from the live site only (a stand-in or preview leaves it recorded and unsent):
//   POST /api/guest-copy  { kind: 'return', view }        the browser's key for its saved work
//   POST /api/guest-copy  { kind: 'return-used', token }  a used one-time link asking for a new one
//   POST /api/guest-copy  { kind: 'coach', view }         a saved Health Check switched back to You and Tim (186)
// The emails themselves are api/_toolReturn.js's, shared with the local stand-in.
// The address is the one saved with the work, never one typed here.
async function sendReturn(req, res, body) {
  const secret = body.kind === 'return' || body.kind === 'coach' ? body.view : body.token;
  if (typeof secret !== 'string' || !VISIT.test(secret)) return reply(res, 400, { ok: false, sent: false, error: 'invalid' });
  if (!maySend(process.env)) return reply(res, 200, { ok: true, sent: false });
  const { url, key, resend, from } = config();
  if (!url || !key || !resend || !from) return reply(res, 200, { ok: false, sent: false });
  // A saved Health Check's email carries its results PDF (rule 22), made here from the answers the database handed back.
  const makePdf = async (data, savedAt) => {
    const { resultsPdf } = await import('../_alignmentEmails.js');
    return resultsPdf({ data, completedAt: savedAt, clientLabel: null, acceptLanguage: req.headers?.['accept-language'] || '' });
  };
  const out = await toolReturnSend({
    kind: body.kind, secret, rpc, origin: portalOrigin(req.headers), makePdf,
    send: (m) => sendWithResend({ to: m.to, subject: m.subject, html: m.html, text: m.text, attachments: m.attachments }),
  });
  return reply(res, out.status, out.body);
}

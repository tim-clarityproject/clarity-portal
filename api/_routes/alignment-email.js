// Strategic Alignment Health Check: sends the two emails.
//   POST /api/alignment-email  { token, email, code, kind: 'link' | 'complete' | 'code' }
//   POST /api/alignment-email  { token, kind: 'who' }  -> { ok: true, partner: boolean } (sends nothing)
//
// The browser never says who the email goes to:
//   'link'     -> always the session's own email address (from the database)
//   'complete' -> the answers only to the coach who made the link (migration
//                 036, alignment_recipients, with the server's key); the owner
//                 list (ALIGNMENT_NOTIFY_TO) gets a notice with no answers.
//                 An older link with no coach recorded sends the answers to
//                 the owner list, as before (completionRecipients).
// Every request is first checked in the database (alignment_email_check: link,
// email and access code, with the same lockout, plus the send limits). Errors
// are generic. Nothing is logged: no address, access code or token. The access
// code goes only into the person's own emails, never into the coach's answers
// email or the owner's notice (follow-up 1, 15 Nov).
//
// The link in each email starts with one of the portal's own addresses
// (_portalOrigin.js), never the request's host.
//
// A guest who chose Only you (migration 044): alignment_email_check answers
// 'private' for 'complete' before anything is marked as sent, so no email
// goes to the coach or the owner list; the answer is { ok: false, error:
// 'private' }. Their own 'link' email is unchanged.
//
// 'code' (migration 045): the guest chose Only you, so their access code has
// just changed. The new code goes to the address on the link only, and only
// the server can read it (alignment_new_code_to_send, the server's key); it is
// never returned to the browser. The page sends the code it had, which the
// function still accepts for this one purpose (to ask again), with the same
// lockout and at most 3 emails an hour.
// The coach's completion email never carries the access code (follow-up 1).
//
// It sends only from the live site (maySend, as api/_routes/guest-copy.js): on a
// preview or a developer's machine it answers { ok: true, sent: false }
// without asking the database or the email provider anything, so a test
// there can never email a person.
//
// 'link' (follow-up 5): a finished Health Check's email carries the results
// PDF, made here, light, from the answers alignment_email_check handed back
// for that session (the browser sends no answers; it may send its time zone,
// which only chooses the paper, with the browser's Accept-Language). If the
// PDF can't be made the email still goes, and then doesn't say a PDF is
// attached. An unfinished one has no PDF and says it can be carried on.
// Results never close (Tim, 25 Nov): the link and code open them at any time.
//
// 'who' (Thursday 3 Dec, part 3; Tim's 2 Dec decision that partners always see their guests' answers): whether the
// link is a Health Check partner's (alignment_sessions.partner_owned, read with the server's key through
// alignment_recipients), so the page offers a partner's guest no "Only you". It takes the link alone, as
// alignment_sender does for the partner's first name, answers only that one yes or no (never the address or the zone
// alignment_recipients also holds), sends nothing and works on a preview too.
//
// Environment variables (Vercel): RESEND_API_KEY, ALIGNMENT_EMAIL_FROM,
// ALIGNMENT_NOTIFY_TO, SUPABASE_SERVICE_ROLE_KEY (only to ask who made the
// link), and the Supabase URL and anon key the app already has
// (VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY, or SUPABASE_URL / SUPABASE_ANON_KEY).

import {
  linkEmail, completeEmail, newCodeEmail, completionSummary, completionRecipients, finishedEmail, ownerList, resultsPdf, ukDate, ukDateTime,
} from '../_alignmentEmails.js';
import { parseDbTimestamp } from '../../src/lib/dateFormatter.js';
import { portalOrigin } from '../_portalOrigin.js';
import { maySend } from '../_guestEmails.js';

const KINDS = ['link', 'complete', 'code'];

function reply(res, status, body) {
  res.setHeader('Cache-Control', 'no-store');
  res.status(status).json(body);
}

async function rpc(name, args, { server = false } = {}) {
  const url = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
  const key = server
    ? process.env.SUPABASE_SERVICE_ROLE_KEY
    : process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY;
  if (!url || !key) throw new Error('config');
  // A newer Supabase secret key (not a JWT) goes in apikey only.
  const headers = { 'Content-Type': 'application/json', apikey: key };
  if (key.startsWith('eyJ')) headers.Authorization = `Bearer ${key}`;
  const r = await fetch(`${url}/rest/v1/rpc/${name}`, { method: 'POST', headers, body: JSON.stringify(args) });
  if (!r.ok) throw new Error('rpc');
  return r.json();
}

// The coach's address for a coach's link (036), or null for an older link.
// A coach's link whose coach can't be found sends nothing, rather than
// sending the answers to anyone else.
// 075: a partner's link whose partner's account has gone (no coach recorded any more): its answers go to nobody, never
// to the owner list (the break-it tester).
// 076 (the Friday pack, part 1; Tim, 1 Dec): nothing ever goes to the owner from a partner who is switched off or gone,
// not even the finished notice. A switched-off partner's started guest still finishes, and the answers still go to the
// partner (`partnerOff`: the email server's word from alignment_recipients).
const PARTNER_GONE = Symbol('partner gone');
async function coachEmailFor(check, token) {
  if (check.has_coach !== true) {
    // No answer from the database: nothing is sent (the send is tried again), never the owner list on a guess, since
    // the link may be a gone partner's (the break-it tester, the Friday pack, part 1).
    const who = await rpc('alignment_recipients', { p_token: token }, { server: true });
    if (!who || (who.ok === false && who.error !== 'private')) throw new Error('recipients');
    return who && who.partner_owned === true ? { email: PARTNER_GONE, partnerOff: true } : { email: null, partnerOff: false, ownerZone: who?.owner_zone || null };
  }
  const who = await rpc('alignment_recipients', { p_token: token }, { server: true });
  const email = who && who.ok && typeof who.coach_email === 'string' ? who.coach_email.trim() : '';
  if (!email) throw new Error('recipients');
  // The readers' own time zones (076), for the days and times in their emails.
  return { email, partnerOff: who.partner_off === true, coachZone: who.coach_zone || null, ownerZone: who.owner_zone || null };
}

/** 'who': { ok: true, partner } for a link that exists, { ok: false } otherwise. */
export async function linkKind(res, token) {
  if (typeof token !== 'string' || token.length < 8 || token.length > 128) return reply(res, 400, { ok: false, error: 'invalid' });
  let who;
  try {
    who = await rpc('alignment_recipients', { p_token: token }, { server: true });
  } catch {
    return reply(res, 502, { ok: false, error: 'failed' });
  }
  if (!who || (who.ok === false && who.error !== 'private')) return reply(res, 400, { ok: false, error: 'invalid' });
  return reply(res, 200, { ok: true, partner: who.partner_owned === true });
}

async function sendWithResend({ to, subject, html, text, attachments }) {
  const key = process.env.RESEND_API_KEY;
  const from = process.env.ALIGNMENT_EMAIL_FROM;
  if (!key || !from || to.length === 0) throw new Error('config');
  const r = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
    body: JSON.stringify({ from, to, subject, html, text, attachments }),
  });
  if (!r.ok) throw new Error('send');
}

export default async function handler(req, res) {
  if (req.method !== 'POST') return reply(res, 405, { ok: false, error: 'invalid' });

  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const { token, email, code, kind } = body;
  if (kind === 'who') return linkKind(res, token);
  // Only to choose the PDF's paper (serverPaper): a zone name, or nothing.
  const timeZone = typeof body.timeZone === 'string' && /^[A-Za-z_+\-/0-9]{1,64}$/.test(body.timeZone) ? body.timeZone : null;
  if (
    typeof token !== 'string' || token.length < 8 || token.length > 128
    || typeof email !== 'string' || email.length > 254
    || typeof code !== 'string' || code.length > 12
    || !KINDS.includes(kind)
  ) {
    return reply(res, 400, { ok: false, error: 'invalid' });
  }

  // The first line of defence: only the live site ever sends.
  if (!maySend(process.env)) return reply(res, 200, { ok: true, sent: false });

  // The guest's new access code, to their own address only.
  if (kind === 'code') {
    let fresh;
    try {
      fresh = await rpc('alignment_new_code_to_send', { p_token: token, p_email: email, p_code: code }, { server: true });
    } catch {
      return reply(res, 502, { ok: false, error: 'failed' });
    }
    if (!fresh || !fresh.ok) {
      if (fresh?.error === 'limit') return reply(res, 429, { ok: false, error: 'limit' });
      return reply(res, 400, { ok: false, error: 'invalid' });
    }
    try {
      await sendWithResend({
        to: [fresh.respondent_email],
        ...newCodeEmail({ origin: portalOrigin(req.headers), token, clientLabel: fresh.client_label, email: fresh.respondent_email, code: fresh.code }),
      });
    } catch {
      return reply(res, 502, { ok: false, error: 'failed' });
    }
    return reply(res, 200, { ok: true, sent: true });
  }

  const args = { p_token: token, p_email: email, p_code: code, p_kind: kind };
  let check;
  try {
    check = await rpc('alignment_email_check', args);
  } catch {
    return reply(res, 502, { ok: false, error: 'failed' });
  }
  if (!check || !check.ok) {
    if (check?.error === 'limit') return reply(res, 429, { ok: false, error: 'limit' });
    if (check?.error === 'already') return reply(res, 200, { ok: false, error: 'already' });
    if (check?.error === 'private') return reply(res, 200, { ok: false, error: 'private' });
    return reply(res, 400, { ok: false, error: 'invalid' });
  }

  // Only ever one of the portal's own addresses, never the request's host
  // (a forged host gets the live address): a preview still sends preview links.
  const origin = portalOrigin(req.headers);

  try {
    if (kind === 'link') {
      const finished = check.status === 'complete';
      let pdf = null;
      if (finished) {
        try {
          pdf = await resultsPdf({ data: check.data, completedAt: check.completed_at, clientLabel: check.client_label, acceptLanguage: req.headers?.['accept-language'], timeZone });
        } catch { pdf = null; /* the email still goes, and says nothing of a PDF */ }
      }
      // The person's own email and the access code they just proved they hold (Tim, 10 Nov, 13:31).
      await sendWithResend({ to: [check.respondent_email], ...linkEmail({ origin, token, dateText: ukDate(new Date()), clientLabel: check.client_label, email: check.respondent_email, code, finished, pdf }) });
      return reply(res, 200, { ok: true, sent: true });
    }

    const data = check.data || {};
    const completed = check.completed_at || data.completedAt || new Date().toISOString();
    const { email: coachEmail, partnerOff, coachZone = null, ownerZone = null } = await coachEmailFor(check, token);
    // An older link's answers go to the owner list, read on the owner's clock.
    const answersZone = coachEmail ? coachZone : ownerZone;
    // A partner's link whose partner has gone: the answers go to nobody, and the owner hears nothing (076).
    if (coachEmail === PARTNER_GONE) return reply(res, 200, { ok: true, sent: true });
    const { answersTo, noticeTo } = completionRecipients({
      coachEmail,
      owners: partnerOff ? [] : ownerList(process.env.ALIGNMENT_NOTIFY_TO),
    });
    await sendWithResend({
      to: answersTo,
      ...completeEmail({
        origin,
        token,
        clientLabel: check.client_label,
        respondentEmail: check.respondent_email,
        madeTheLink: Boolean(coachEmail),
        completedText: ukDateTime(completed, answersZone),
        objective: data.objective || '',
        // the same headline and questions as the results page and the PDF
        summary: completionSummary(data, completed, answersZone),
      }),
    });
    // The owner's notice: only that it was finished. The coach already has the
    // answers, so a notice that doesn't go is not tried again.
    // Follow-up 17 (Tim, 7 Dec): an alert to the owner is in the portal only (099's coach_event_note, to every active
    // owner): "A Health Check for Harbour Rowing has finished". Before 099 (or if the database doesn't answer) the
    // email goes as it did, so the owner still hears.
    if (noticeTo.length) {
      let noted = false;
      try {
        noted = (await rpc('coach_event_note', { p_kind: 'other', p_title: `A Health Check for ${String(check.client_label || 'an organisation').slice(0, 100)} has finished`,
          p_detail: null, p_item_kind: 'health_check', p_item: null, p_coach: null }, { server: true })) > 0;
      } catch { noted = false; }
      if (!noted) {
        try {
          await sendWithResend({ to: noticeTo, ...finishedEmail({ clientLabel: check.client_label, dateText: ukDate(parseDbTimestamp(completed), ownerZone) }) });
        } catch { /* the coach's email went; nothing more to do */ }
      }
    }
    return reply(res, 200, { ok: true, sent: true });
  } catch {
    // Undo the record of this send so it can be tried again.
    try { await rpc('alignment_email_failed', args); } catch { /* nothing more to do */ }
    return reply(res, 502, { ok: false, error: 'failed' });
  }
}

// /api/complaint (legal final, 4 Dec 2026; the legal audit's M2): the "Make a complaint" form's server part. Anyone may
// use it, signed in or not (a guest, a Health Check respondent, someone who contacted us).
//
//   POST { name, email, words, website? }   website: a box people never see; anything in it is a robot, quietly ignored
//
// 1. Checks the shape: a name, one real email address, and words (at most 5,000 characters).
// 2. Only the live site sends (maySend). Anywhere else it answers { ok: true, sent: false, reason: 'preview' } and the
//    page says nothing was sent.
// 3. Asks 088's complaint_claim with a scrambled form of the email address and of where the request came from: three a
//    day from one address, ten from one place, a hundred in all. Nothing readable is kept.
// 4. Emails the complaint to CONTACT_EMAIL (src/content/legalContact.js, the one place it is written), replying to the
//    sender, then the acknowledgement to the sender, both through the shared template.
// Answers: 200 { ok: true, sent: true, acknowledged }; 400 the wrong shape; 429 { calm } over the limit; 502 { calm }
// when the complaint itself didn't send. Nothing is logged, and nothing technical goes back.
import { createHmac } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { canSend, supabaseOf } from '../_coachEmails.js';
import { maySend, oneAddress } from '../_guestEmails.js';
import { sendAs } from './coach-agreements.js';
import { CONTACT_EMAIL } from '../../src/content/legalContact.js';
import { COMPLAINT_MAX, complaintReceivedEmail, complaintToUsEmail } from '../../src/lib/email/complaintEmails.js';
import { clockWords, dayWords } from '../../src/lib/time/index.js';

const reply = (res, status, body) => { res.status(status).setHeader('Cache-Control', 'no-store'); res.json(body); };
export const COMPLAINT_WORDS = Object.freeze({
  wait: `You’ve sent a few complaints today already. Write to ${CONTACT_EMAIL} instead, and we’ll pick it up there.`,
  busy: `The form is taking a break. Write to ${CONTACT_EMAIL} instead, and we’ll pick it up there.`,
  failed: `That didn’t send. Try again in a moment, or write to ${CONTACT_EMAIL}.`,
});
const FROM_NAME = 'The Clarity Project';

/** The ask, checked, or null. */
export function complaintAsked(body) {
  const b = body && typeof body === 'object' && !Array.isArray(body) ? body : {};
  const name = typeof b.name === 'string' ? b.name.replace(/\s+/g, ' ').trim() : '';
  const email = oneAddress(typeof b.email === 'string' ? b.email : '');
  const words = typeof b.words === 'string' ? b.words.trim() : '';
  if (!name || name.length > 120 || !email || !words || words.length > COMPLAINT_MAX) return null;
  return { name, email, words, robot: typeof b.website === 'string' && b.website.trim() !== '' };
}

// Keyed with the server's own secret, so a known address can't be matched by hashing it (the functionality tester).
const scrambled = (what, env = process.env) => createHmac('sha256', String(env.SUPABASE_SERVICE_ROLE_KEY || 'clarity complaint')).update(String(what)).digest('hex');

/** One sender however they tag their address ("a+1@x" and "a+2@x" are a@x): the break-it tester. */
export const senderKey = (email) => String(email).toLowerCase().replace(/\+[^@]*@/, '@');

/** Where the request came from, as Vercel gives it (the first address it was forwarded for), or null. */
export function placeOf(headers = {}, env = process.env) {
  const raw = String(headers['x-forwarded-for'] || headers['x-real-ip'] || '').split(',')[0].trim();
  return raw ? scrambled(`complaint place ${raw}`, env) : null;
}

/** The sending itself, with the server's client and the sender passed in (so the tests need no network). */
export async function sendComplaint({ server, env, asked, place, send = sendAs, now = new Date() }) {
  const claim = await server.rpc('complaint_claim', { p_who: scrambled(`complaint who ${senderKey(asked.email)}`, env), p_place: place });
  if (claim.error) return { status: 502, body: { ok: false, calm: true, message: COMPLAINT_WORDS.failed } };
  if (claim.data === 'wait') return { status: 429, body: { ok: false, calm: true, message: COMPLAINT_WORDS.wait } };
  if (claim.data === 'busy') return { status: 429, body: { ok: false, calm: true, message: COMPLAINT_WORDS.busy } };
  // UK time (time-zones.md: only through src/lib/time): "Wed 2 Dec at 14:05 UK time".
  const when = `${dayWords(now, 'Europe/London', { now })} at ${clockWords(now, 'Europe/London')} UK time`;
  const toUs = await send(env, { to: CONTACT_EMAIL, doc: complaintToUsEmail({ ...asked, when }), fromName: FROM_NAME, replyTo: asked.email });
  if (toUs !== 'sent') return { status: 502, body: { ok: false, calm: true, message: COMPLAINT_WORDS.failed } };
  const ack = await send(env, { to: asked.email, doc: complaintReceivedEmail({ name: asked.name }), fromName: FROM_NAME, replyTo: CONTACT_EMAIL });
  return { status: 200, body: { ok: true, sent: true, acknowledged: ack === 'sent' } };
}

export default async function handler(req, res, env = process.env) {
  if (req.method !== 'POST') return reply(res, 405, { ok: false });
  const asked = complaintAsked(req.body);
  if (!asked) return reply(res, 400, { ok: false });
  // A robot filled the box people never see: it is told it went, and nothing is sent.
  if (asked.robot) return reply(res, 200, { ok: true, sent: true, acknowledged: true });
  // Only the live site sends (emails.md; sign-in.md): a preview or a developer's machine says so.
  if (!maySend(env) || !canSend(env)) return reply(res, 200, { ok: true, sent: false, reason: 'preview' });
  const { url } = supabaseOf(env);
  if (!url || !env.SUPABASE_SERVICE_ROLE_KEY) return reply(res, 502, { ok: false, calm: true, message: COMPLAINT_WORDS.failed });
  const server = createClient(url, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
  try {
    const out = await sendComplaint({ server, env, asked, place: placeOf(req.headers || {}, env) });
    return reply(res, out.status, out.body);
  } catch {
    return reply(res, 502, { ok: false, calm: true, message: COMPLAINT_WORDS.failed });
  }
}

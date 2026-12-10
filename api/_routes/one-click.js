// /api/one-click (M29, Tim approved 30 Nov 2026): the server's part of the one-click link pages, for a client with no
// sign-in. The link's token is in the body; nothing else proves who asks. The database checks every link first (073's
// link_server_view, link_sign, link_renew: alive, its client still the coach's, its thing still theirs), so the
// server's key is used only after it has said yes, and only for that link's own thing.
//
//   POST { kind: 'sign', token, name, image?, typed?, fingerprint, startNow?, choice?, healthConsent?, noRecording? }
//        signs by link (073's link_sign), keeps the signed PDF, and emails the client their signed copy
//   POST { kind: 'settle', token }      the first invoice's own Stripe page after signing (made and finalised once, as
//                                       agreement-settle does, without Stripe's own email): { url } or { settled: true }
//   POST { kind: 'pdf', token }         the signed agreement as a PDF
//   POST { kind: 'renew', token }       Send my new link: a new link for one that has run out, emailed only to the
//                                       address on file (never one typed in); a second ask within 10 minutes sends nothing
//   POST { kind: 'cancel_email', token }   after a cancel from a link: the calendar's own cancellation, when the portal
//                                       sent that session's invite (once)
//   POST { kind: 'session_email', token, sessionId, what: 'booked' | 'moved' }
//                                       the calendar invite for a session booked or moved from a link, to the link's
//                                       email, claimed once for each time (051's cal_reminder_claim), with the
//                                       session's own link to join, move or cancel
//
// Emails go only from the live site (maySend); elsewhere the ask still does its work and answers emailed: false.
// Shapes: src/lib/oneClick/asks.js.
import { createClient } from '@supabase/supabase-js';
import { canSend, emailFrom, sendWithResend, supabaseOf } from '../_coachEmails.js';
import { maySend, oneAddress } from '../_guestEmails.js';
import { portalOrigin } from '../_portalOrigin.js';
import { isZone } from '../../src/lib/time/index.js';
import { bookingConfirmedEmail, sessionCancelledEmail } from '../../src/lib/email/emails.js';
import { sessionIcs } from '../../src/lib/oneClick/ics.js';
import { agreementSignedEmail } from '../../src/lib/email/billingEmails.js';
import { newLinkEmail } from '../../src/lib/email/linkEmails.js';
import { selfFunded } from '../../src/lib/agreements/terms.js';
import { sendAs } from './coach-agreements.js';
import { sessionNotices } from '../_sessionNotices.js';

export const config = { maxDuration: 60 };
const reply = (res, status, body) => { res.status(status).setHeader('Cache-Control', 'no-store'); res.json(body); };
const DIDNT_WORK = 'That didn’t work. Try again in a moment.';
const NOT_WORKING = 'That link isn’t working. Ask your coach for a new one.';
const TOKEN = /^[0-9a-f]{64}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PNG = /^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/;
const calm = (status, message, more = {}) => Object.assign(new Error(message), { status, calm: true, more });

/** The ask, checked, or null. */
export function askedFor(body) {
  const b = body && typeof body === 'object' && !Array.isArray(body) ? body : {};
  if (!['sign', 'settle', 'pdf', 'renew', 'session_email', 'cancel_email'].includes(b.kind) || !TOKEN.test(String(b.token || ''))) return null;
  const out = { kind: b.kind, token: String(b.token) };
  if (b.kind === 'sign') {
    const image = typeof b.image === 'string' && b.image ? b.image : null;
    const typed = typeof b.typed === 'string' && b.typed.trim() ? b.typed.trim().slice(0, 160) : null;
    if ((image && !PNG.test(image)) || (image && image.length > 300000) || !image === !typed) return null;
    if (typeof b.name !== 'string' || b.name.length > 400 || typeof b.fingerprint !== 'string' || b.fingerprint.length > 64) return null;
    if (b.startNow != null && typeof b.startNow !== 'boolean') return null;
    // The two signing choices (086), each false unless ticked.
    if ((b.healthConsent != null && typeof b.healthConsent !== 'boolean') || (b.noRecording != null && typeof b.noRecording !== 'boolean')) return null;
    return { ...out, name: b.name, image, typed, fingerprint: b.fingerprint, startNow: b.startNow === true,
      choice: b.choice === 'plan' ? 'plan' : b.choice === 'upfront' ? 'upfront' : null, healthConsent: b.healthConsent === true, noRecording: b.noRecording === true };
  }
  if (b.kind === 'session_email') {
    if (!UUID.test(String(b.sessionId || '')) || !['booked', 'moved'].includes(b.what)) return null;
    return { ...out, sessionId: String(b.sessionId).toLowerCase(), what: b.what };
  }
  return out;
}

/** A database refusal in its own calm words (CC409, 22023, P0002, 42501), anything else as "didn't work". */
function refusalOf(error) {
  const code = String(error?.code || '');
  const message = typeof error?.message === 'string' && error.message.length < 200 ? error.message : '';
  if (['CC409', '22023', 'P0002', '42501'].includes(code) && message) return calm(code === 'P0002' ? 404 : code === '42501' ? 403 : code === 'CC409' ? 409 : 400, message);
  return new Error('db');
}

/** The asks, with the server's own client (after the database has checked the link). */
export function oneClickApi({ server, env = {}, origin = 'https://portal.theclarityproject.co.uk', send = sendAs, mail = sendWithResend, stripeFor = null,
  notices = () => sessionNotices({ server, env, origin }).run() }) {
  // Follow-up 15 (095): a session booked, moved or cancelled by link is told by its call's notice (the calendar invite,
  // the Zoom meeting and one email), like every other way of booking. Null before 095, when the older emails below go.
  const byNotices = async () => {
    if (!maySend(env) || !canSend(env)) return null;
    const ran = await notices().catch(() => ({ reason: 'db' }));
    return ran.reason === 'not_ready' ? null : ran;
  };
  const view = async (token, kind) => {
    const r = await server.rpc('link_server_view', { p_token: token });
    if (r.error) throw refusalOf(r.error);
    const l = r.data;
    if (!l || (kind && l.kind !== kind)) throw calm(404, NOT_WORKING);
    return l;
  };
  const coachOf = async (id) => (await server.from('coaches').select('id, display_first_name, full_name, email').eq('id', id).maybeSingle()).data || null;

  return {
    async sign(asked) {
      const r = await server.rpc('link_sign', { p_token: asked.token, p_name: asked.name, p_image: asked.image, p_typed: asked.typed,
        p_fingerprint: asked.fingerprint, p_start_now: asked.startNow, p_choice: asked.choice,
        p_health_consent: asked.healthConsent === true, p_no_recording: asked.noRecording === true });
      if (r.error) throw refusalOf(r.error);
      const d = r.data || {};
      let emailed = false;
      // Everything after signing is a courtesy: signing stands whatever happens next.
      try {
        const l = await view(asked.token, 'agreement');
        const { makeAndKeep } = await import('../_agreementPdf.js');
        const kept = await makeAndKeep(server, d.version_id).catch(() => null);
        const coach = await coachOf(l.coach_id);
        if (coach && maySend(env)) {
          const outcome = await send(env, { to: l.email, doc: agreementSignedEmail({ firstName: l.first_name, coachFirst: coach.display_first_name }),
            fromName: coach.display_first_name, replyTo: coach.email || null,
            files: kept?.pdf ? [{ filename: kept.file_name, content: kept.pdf }] : [] });
          emailed = outcome === 'sent';
        }
      } catch { /* signed already */ }
      // B492 (cycle 37): the engagement follows a signed package; the drafts the agreement now bills are redrafted.
      try {
        const { followSigned } = await import('../_signedEngagement.js');
        await followSigned(server, d.version_id, { stripe: stripeFor ? stripeFor(env) : null });
      } catch { /* signed already */ }
      return { signedAt: d.signed_at || null, versionId: d.version_id || null, selfFunded: d.self_funded === true, emailed };
    },

    async settle(asked) {
      const l = await view(asked.token, 'agreement');
      if (l.state === 'ended') throw calm(404, NOT_WORKING);
      const { data: v } = await server.from('agreement_versions').select('id, agreement_id, status, funded_by, terms').eq('id', l.target_id).maybeSingle();
      if (!v || v.status !== 'signed') throw calm(409, 'Sign your agreement first.');
      if (v.funded_by != null || !selfFunded({ ...(v.terms || {}), fundedBy: v.funded_by })) throw calm(409, 'There’s nothing for you to settle.');
      if (!stripeFor) throw calm(409, 'Settling isn’t ready here yet.', { reason: 'not_connected' });
      const { settleApi } = await import('./agreement-settle.js');
      const out = await settleApi({ server, stripe: stripeFor(env), env }).start({ id: v.id });
      if (out.settled) return { settled: true };
      const { data: inv } = await server.from('invoices').select('hosted_url').eq('id', out.invoiceId).maybeSingle();
      if (!/^https:\/\//.test(String(inv?.hosted_url || ''))) throw calm(502, DIDNT_WORK);
      return { url: inv.hosted_url };
    },

    async pdf(asked) {
      const l = await view(asked.token, 'agreement');
      if (l.state === 'ended') throw calm(404, NOT_WORKING);
      const { makeAndKeep } = await import('../_agreementPdf.js');
      const kept = await makeAndKeep(server, l.target_id);
      if (!kept?.pdf) throw calm(409, 'Your signed copy is being made. Try again in a moment.');
      return { pdf: kept.pdf, fileName: kept.file_name };
    },

    async renew(asked) {
      const r = await server.rpc('link_renew', { p_token: asked.token });
      if (r.error) throw refusalOf(r.error);
      const d = r.data || {};
      if (d.status === 'open') return { status: 'open' };
      if (d.status !== 'made' && d.status !== 'wait') throw calm(404, 'This link can’t be renewed. Ask your coach for a new one.');
      // Only an email that went is "sent"; one asked for again within 10 minutes is "recent" (the functionality tester,
      // 1 Dec). When the email doesn't go, the 10 minutes are let go so they can ask again straight away.
      if (d.status === 'wait') return { status: 'recent' };
      const release = () => (d.link_id ? server.from('one_click_links').update({ renewed_at: null }).eq('id', d.link_id) : null);
      if (!maySend(env)) { await release(); return { status: 'preview' }; }
      if (!TOKEN.test(String(d.token || ''))) { await release(); throw calm(502, 'That didn’t send. Try again in a moment.'); }
      const outcome = await send(env, { to: d.email, doc: newLinkEmail({ firstName: d.first_name, coachFirst: d.coach_first, kind: d.kind, link: `${origin}/l/${d.token}` }),
        fromName: d.coach_first, replyTo: d.coach_email || null });
      if (outcome !== 'sent') { await release(); throw calm(502, 'That didn’t send. Try again in a moment.'); }
      return { status: 'sent' };
    },

    async sessionEmail(asked) {
      const l = await view(asked.token);
      if (l.state !== 'open' || !['book', 'session'].includes(l.kind)) throw calm(404, NOT_WORKING);
      if (!maySend(env) || !canSend(env)) return { emailed: false };
      if (await byNotices()) {
        const { data: told } = await server.from('coach_cal_items').select('notice_sent_at').eq('session_id', asked.sessionId).maybeSingle();
        return { emailed: Boolean(told?.notice_sent_at) };
      }
      const { data: b } = await server.from('coach_bookings').select('id, item_id, session_id, profile_id, email, time_zone, starts_at, ends_at, status, source, created_at, moved_at')
        .eq('session_id', asked.sessionId).eq('status', 'booked').maybeSingle();
      if (!b || b.profile_id !== l.profile_id || !b.item_id || new Date(b.starts_at) <= new Date()) return { emailed: false };
      const moment = new Date(asked.what === 'moved' ? (b.moved_at || b.created_at) : b.created_at).toISOString();
      const claim = await server.rpc('cal_reminder_claim', { p_item: b.item_id, p_kind: 'custom', p_occurrence: moment, p_people: 1 });
      if (claim.error || claim.data !== true) return { emailed: false };
      const coach = await coachOf(l.coach_id);
      const { data: item } = await server.from('coach_cal_items').select('meeting_link, place_kind').eq('id', b.item_id).maybeSingle();
      const made = await server.rpc('link_make_for', { p_coach: l.coach_id, p_profile: l.profile_id, p_kind: 'session', p_target: asked.sessionId });
      const sessionLink = TOKEN.test(String(made.data?.token || '')) ? `${origin}/l/${made.data.token}` : `${origin}/coaching`;
      const doc = bookingConfirmedEmail({ callName: 'Coaching session', coach: coach?.display_first_name || null, at: b.starts_at,
        zone: isZone(b.time_zone) ? b.time_zone : 'Europe/London', minutes: Math.round((new Date(b.ends_at) - new Date(b.starts_at)) / 60000),
        placeKind: item?.place_kind || 'zoom', zoomLink: /^https:\/\/[^\s<>"]+$/.test(String(item?.meeting_link || '')) ? item.meeting_link : null,
        mineLink: sessionLink, moved: asked.what === 'moved' });
      const to = oneAddress(l.email);
      if (!to) return { emailed: false };
      // The calendar invite itself, attached (one event per session: a move updates it, a cancel removes it).
      let ics = null;
      try {
        ics = sessionIcs({ method: 'REQUEST', uid: asked.sessionId, startsAt: b.starts_at, endsAt: b.ends_at, title: `Coaching session with ${coach?.display_first_name || 'your coach'}`,
          organizer: { name: coach?.full_name || coach?.display_first_name || '', email: coach?.email }, attendee: { name: l.first_name || '', email: to },
          location: /^https:\/\//.test(String(item?.meeting_link || '')) ? item.meeting_link : '' });
      } catch { ics = null; }
      const message = emailFrom(doc);
      try {
        await mail(env, { to, ...message, attachments: [...(message.attachments || []), ...(ics ? [{ filename: 'invite.ics', content: Buffer.from(ics).toString('base64') }] : [])] });
      } catch { return { emailed: false }; }
      if (ics) await server.from('coach_sessions').update({ invite_sent_at: new Date().toISOString() }).eq('id', asked.sessionId);
      return { emailed: true };
    },

    /**
     * After a cancel from a link (or a move inside the notice, which cancels the old time): when the portal sent that
     * session's calendar invite, the calendar's own cancellation goes too, once, so the event goes from the client's
     * calendar. Answers whether it went, and whether there was an invite to cancel.
     */
    async cancelEmail(asked) {
      const l = await view(asked.token);
      const c = l.cancelled && typeof l.cancelled === 'object' ? l.cancelled : null;
      if (!c || !['session', 'book'].includes(l.kind)) return { emailed: false, inviteSent: false };
      if (!c.invite_sent) return { emailed: false, inviteSent: false };
      if (c.emailed_at) return { emailed: true, inviteSent: true };
      if (!maySend(env) || !canSend(env)) return { emailed: false, inviteSent: true };
      if (await byNotices()) return { emailed: true, inviteSent: true };
      // Claimed first, so two presses send one cancellation.
      const at = new Date().toISOString();
      const claim = await server.from('one_click_links').update({ cancelled: { ...c, emailed_at: at } }).eq('id', l.id).is('cancelled->>emailed_at', null).select('id');
      if (claim.error || !claim.data?.length) return { emailed: !claim.error, inviteSent: true };
      const coach = await coachOf(l.coach_id);
      const to = oneAddress(l.email);
      const startsAt = new Date(c.starts_at);
      const endsAt = new Date(startsAt.getTime() + (Number(c.minutes) || 60) * 60000);
      try {
        const ics = sessionIcs({ method: 'CANCEL', uid: c.session_id, startsAt, endsAt, title: `Coaching session with ${coach?.display_first_name || 'your coach'}`,
          organizer: { name: coach?.full_name || coach?.display_first_name || '', email: coach?.email }, attendee: { name: l.first_name || '', email: to } });
        const message = emailFrom(sessionCancelledEmail({ coach: coach?.display_first_name || null, at: startsAt, zone: isZone(l.time_zone) ? l.time_zone : 'Europe/London', late: c.late === true }));
        await mail(env, { to, ...message, attachments: [...(message.attachments || []), { filename: 'cancel.ics', content: Buffer.from(ics).toString('base64') }] });
      } catch {
        await server.from('one_click_links').update({ cancelled: c }).eq('id', l.id);
        return { emailed: false, inviteSent: true };
      }
      return { emailed: true, inviteSent: true };
    },
  };
}

export default async function handler(req, res, env = process.env) {
  if (req.method !== 'POST') return reply(res, 405, { ok: false, message: DIDNT_WORK });
  const asked = askedFor(req.body);
  if (!asked) return reply(res, 400, { ok: false, message: DIDNT_WORK });
  const { url } = supabaseOf(env);
  if (!url || !env.SUPABASE_SERVICE_ROLE_KEY) return reply(res, 200, { ok: false, reason: 'not_connected' });
  const server = createClient(url, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
  const { keyAllowed, stripeApi } = await import('../../src/lib/billing/stripe.js');
  // A live key only on the live site (the Friday pack, part 2).
  const stripeFor = keyAllowed(env.STRIPE_SECRET_KEY || '', env) ? (e) => stripeApi(e.STRIPE_SECRET_KEY, undefined, e) : null;
  const api = oneClickApi({ server, env, origin: portalOrigin(req.headers || {}, env), stripeFor });
  try {
    const run = { sign: () => api.sign(asked), settle: () => api.settle(asked), pdf: () => api.pdf(asked), renew: () => api.renew(asked),
      session_email: () => api.sessionEmail(asked), cancel_email: () => api.cancelEmail(asked) }[asked.kind];
    return reply(res, 200, { ok: true, ...(await run()) });
  } catch (e) {
    if (e?.calm) return reply(res, e.status || 409, { ok: false, calm: true, message: e.message, ...(e.more || {}) });
    return reply(res, 502, { ok: false, message: DIDNT_WORK });
  }
}

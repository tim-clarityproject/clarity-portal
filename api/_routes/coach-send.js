// Clarity Coach: the emails a coach sends by pressing a button (Phase 6a
// run 2). Nothing here sends by itself.
//   POST /api/coach-send  { kind: 'recap', sessionId }                a session's recap (M11 "After a call")
//   POST /api/coach-send  { kind: 'invite', profileId }               Invite to the portal
//   POST /api/coach-send  { kind: 'workshop_follow_up', workshopId }  a workshop's follow-up (and its survey)
//   POST /api/coach-send  { kind: 'tool_link', linkId }               a tool sent to someone (CM, 116: "Email it to Sam")
// with the coach's own sign-in as the Authorization header.
//
// Everything is read and done WITH THE CALLER'S OWN SIGN-IN, so the
// database's rules decide: the session, its ticked actions and who it goes
// to (session_recap_people); the client's profile (its coach alone reads
// it) and client_invite; the workshop and workshop_follow_up_claim. No
// server key is used, and the browser never says who an email goes to or
// what it says.
//
// It sends only from the live site (maySend): on a preview or a developer's
// machine it answers { sent: false, reason: 'preview' } before asking the
// database or the email provider anything, so a test there can never email
// a person, and nothing is claimed.
//
// Each goes once where once matters, decided by the database BEFORE the
// email provider is asked:
//   recap     session_recap_email_claim (050): true the first time for a
//             sent recap, false ever after.
//   follow-up workshop_follow_up_claim (050): it records the send and
//             returns who gets it, once; a second press returns nobody.
//   invite    goes each time the coach presses Invite (to someone with no
//             account yet): that press is the coach's own choice.
//
// Answers. Errors are generic, no address is ever sent back, and nothing is
// logged: no address, name or word of a recap.
//   200 { sent: true, people: 6 }           it went
//   200 { sent: false, reason: 'preview' }  this deployment never sends
//   200 { sent: false, reason }             'setup' (no email provider yet), 'nobody' (no address to send to),
//                                           'already' (it has gone before), 'not_sent' (the recap hasn't been sent),
//                                           'not_ready' (migration 050's function isn't there yet),
//                                           'has_account' (an invite to someone already in the portal),
//                                           'early' (a follow-up before the workshop has started)
//   400 the request is the wrong shape      401 not signed in
//   404 not this coach's to send            502 the database or the email provider didn't answer
//
// Environment variables (Vercel): RESEND_API_KEY, COACH_EMAIL_FROM (or
// GUEST_EMAIL_FROM, or ALIGNMENT_EMAIL_FROM), and the Supabase URL and anon
// key the app already has.
import { maySend, oneAddress } from '../_guestEmails.js';
import { codeRefusal } from '../_coachCode.js';
import { portalOrigin } from '../_portalOrigin.js';
import { UUID, asCallerClient, canSend, emailFrom, isMissingFunction, isMissingTable, onePerAddress, sendEach, supabaseOf } from '../_coachEmails.js';
import { clientInviteEmail, sessionRecapEmail, workshopFollowUpEmail } from '../../src/lib/email/emails.js';
import { offerTimesEmail, toolLinkEmail } from '../../src/lib/email/linkEmails.js';
import { toolEmailWords } from '../../src/lib/coach/toolEmailWords.js';
import { sendAs } from './coach-agreements.js';
import { dayWords, isZone } from '../../src/lib/time/index.js';

// A workshop's follow-up can go to a full room, two at a time.
export const config = { maxDuration: 60 };

const RECAP_PEOPLE_MAX = 60;
const WORKSHOP_PEOPLE_MAX = 2000;
const KINDS = { recap: 'sessionId', invite: 'profileId', workshop_follow_up: 'workshopId', tool_link: 'linkId', offer_times: 'linkId' };
const DIDNT_SEND = 'That didn’t send. Try again in a moment.';

/** A set-up link's token (064): 64 lower-case hex characters. */
export const INVITE_TOKEN = /^[0-9a-f]{64}$/;
/** The welcome email's set-up link: Create your account, carrying the link's own token. */
export const inviteLink = (origin, token) => `${origin}/auth/sign-up?invite=${token}`;

const reply = (res, status, body) => { res.status(status).setHeader('Cache-Control', 'no-store'); res.json(body); };

/** What Resend is given for one person: the subject, both versions and the inline image. */
// Draft-2's "Summary ready": the email says the summary is ready, and the recap and its actions are read on the
// client's Coaching page, never carried in the email (recap and actions are taken and left out).
// Someone with no portal account (a group member never invited) gets the recap and its actions in the email itself
// (follow-up 5, item 3): `inPortal` false.
export function recapEmail({ origin, coach, at = null, zone = null, dateText, now = new Date(), inPortal = true, recap = '', actions = [], firstName = '', link = null }) {
  return emailFrom(sessionRecapEmail({ origin, coach, at, zone, dateText, now, inPortal, recap, actions, firstName, link }));
}

/** Who a recap goes to: 064's session_recap_readers (with whether each reads it in the portal), else 050's people. */
async function recapReaders(asCaller, sessionId) {
  const readers = await asCaller.rpc('session_recap_readers', { p_session: sessionId });
  if (!readers.error || !isMissingFunction(readers.error)) return readers;
  const people = await asCaller.rpc('session_recap_people', { p_session: sessionId });
  return { ...people, data: (people.data || []).map((p) => ({ ...p, has_account: true })) };
}

/** The request's kind and the id it names, or null when it is the wrong shape. */
export function askedFor(body) {
  const b = body && typeof body === 'object' ? body : {};
  const field = Object.hasOwn(KINDS, b.kind) ? KINDS[b.kind] : null;
  const id = field ? b[field] : null;
  return field && typeof id === 'string' && UUID.test(id) ? { kind: b.kind, id } : null;
}

const coachName = async (asCaller, userId) => {
  const { data } = await asCaller.from('coaches').select('display_first_name').eq('user_id', userId).limit(1);
  return data?.[0]?.display_first_name || '';
};

/**
 * Each reader's summary link (Phase 6c), by their email: the session's own client, or a group's members with a profile.
 * Made as the coach (073's link_make, which reuses a live one); a client with summary links switched off gets none.
 */
async function summaryLinks(asCaller, session) {
  const out = new Map();
  let people = [];
  if (session.profile_id) {
    const { data } = await asCaller.from('client_profiles').select('id,email').eq('id', session.profile_id);
    people = data || [];
  } else if (session.group_id) {
    // A member's email is their row's, else their profile's, as session_recap_readers sends it (the functionality
    // tester, 2 Dec).
    const { data } = await asCaller.from('coach_group_members').select('profile_id,email,client_profiles(email)').eq('group_id', session.group_id);
    people = (data || []).filter((m) => m.profile_id).map((m) => ({ id: m.profile_id, email: m.email || m.client_profiles?.email || null }));
  }
  for (const p of people.slice(0, RECAP_PEOPLE_MAX)) {
    const { data, error } = await asCaller.rpc('link_make', { p_profile: p.id, p_kind: 'summary', p_target: null });
    const token = !error && typeof data?.token === 'string' && /^[A-Za-z0-9_-]{20,200}$/.test(data.token) ? data.token : null;
    if (token && p.email) out.set(String(p.email).trim().toLowerCase(), token);
  }
  return out;
}

// ---------------------------------------------------------------- a session's recap
async function sendRecap({ env, req, res, asCaller, userId, id }) {
  const { data: session, error: sessionError } = await asCaller.from('coach_sessions').select('id,profile_id,group_id,starts_at,recap,recap_sent_at').eq('id', id).maybeSingle();
  if (sessionError) return reply(res, 502, { sent: false, message: DIDNT_SEND });
  if (!session) return reply(res, 404, { sent: false, message: 'That session isn’t yours.' });
  if (!session.recap_sent_at) return reply(res, 200, { sent: false, reason: 'not_sent' });

  // Everything the email needs is read first, so nothing is claimed for an email that can't be made.
  const [{ data: people, error: peopleError }, { data: actions, error: actionsError }, coach, { data: profile }, { data: settings }] = await Promise.all([
    recapReaders(asCaller, session.id),
    asCaller.from('coach_session_actions').select('title,position').eq('session_id', session.id).eq('send', true).order('position', { ascending: true }).limit(60),
    coachName(asCaller, userId),
    session.profile_id ? asCaller.from('client_profiles').select('time_zone').eq('id', session.profile_id).maybeSingle() : Promise.resolve({ data: null }),
    asCaller.from('coach_settings').select('time_zone').limit(1),
  ]);
  if (peopleError || actionsError) return reply(res, 502, { sent: false, message: DIDNT_SEND });
  const to = onePerAddress(people, RECAP_PEOPLE_MAX);
  if (!to.length) return reply(res, 200, { sent: false, reason: 'nobody' });

  // Strictly once: the database says whether this is the first time (050), before anything is sent.
  const { data: first, error: claimError } = await asCaller.rpc('session_recap_email_claim', { p_session: session.id });
  if (claimError) return isMissingFunction(claimError) ? reply(res, 200, { sent: false, reason: 'not_ready' }) : reply(res, 502, { sent: false, message: DIDNT_SEND });
  if (first !== true) return reply(res, 200, { sent: false, reason: 'already' });

  // The session's day in words, on the reader's own calendar where it is known (a client's zone), otherwise the coach's.
  const zone = [profile?.time_zone, settings?.[0]?.time_zone, 'Europe/London'].find((z) => isZone(z));
  const made = {
    // Only ever one of the portal's own addresses, never the request's host.
    origin: portalOrigin(req.headers, env),
    coach,
    at: session.starts_at,
    zone,
    dateText: dayWords(session.starts_at, zone),
    recap: session.recap,
    actions: (actions || []).map((a) => a.title),
  };
  // Phase 6c: each reader's own summary link (073's one-click link, kind 'summary': it lasts while they're a client),
  // so the email opens their summary straight away. Matched to the reader by email: the session's client, or each
  // member of a group. None (summary links switched off, a member with no profile): the portal's Coaching page.
  const links = await summaryLinks(asCaller, session);
  const linkFor = (person) => links.get(String(person.email || '').trim().toLowerCase()) || null;
  // has_account is true only for someone who reads their summaries in the portal; anyone else gets it in the email.
  // In the email itself, each greeted by their first name (UI tester, follow-up 5).
  const went = await sendEach(env, to, (person) => (person.has_account === true ? recapEmail({ ...made, link: linkFor(person) })
    : recapEmail({ ...made, inPortal: false, link: linkFor(person), firstName: String(person.name || '').trim().split(/\s+/)[0] || '' })));
  if (!went) return reply(res, 502, { sent: false, message: DIDNT_SEND });
  return reply(res, 200, { sent: true, people: went });
}

// ---------------------------------------------------------------- Invite to the portal
async function sendInvite({ env, req, res, asCaller, userId, id }) {
  // The coach's own client only: the database's rules let nobody else read the profile.
  const { data: profile, error: profileError } = await asCaller.from('client_profiles').select('id,name,email,user_id,merged_into').eq('id', id).maybeSingle();
  if (profileError) return reply(res, 502, { sent: false, message: DIDNT_SEND });
  if (!profile || profile.merged_into) return reply(res, 404, { sent: false, message: 'That client isn’t yours.' });
  if (profile.user_id) return reply(res, 200, { sent: false, reason: 'has_account' });
  const to = oneAddress(profile.email).toLowerCase();
  if (!to) return reply(res, 200, { sent: false, reason: 'nobody' });

  // The invite is recorded first (only the client's own coach), so the person's Coaching page has it to accept by the
  // time the email arrives. 064's client_invite_link also makes the email's own set-up link, which ends after 7 days
  // ("The link works for 7 days."), and ends every older one: Send it again is this same press.
  const origin = portalOrigin(req.headers, env);
  let link = null;
  const { data: token, error: linkError } = await asCaller.rpc('client_invite_link', { p_profile: profile.id });
  if (linkError) {
    if (linkError.code === '42501') return reply(res, 404, { sent: false, message: 'That client isn’t yours.' });
    if (linkError.code === 'CC409') return reply(res, 200, { sent: false, reason: 'has_account' });
    if (!isMissingFunction(linkError)) return reply(res, 502, { sent: false, message: DIDNT_SEND });
    // Before 064: the invite as 049 records it, and the email's button opens Create your account.
    const { error: inviteError } = await asCaller.rpc('client_invite', { p_profile: profile.id });
    if (inviteError) {
      if (inviteError.code === '42501') return reply(res, 404, { sent: false, message: 'That client isn’t yours.' });
      return reply(res, isMissingFunction(inviteError) ? 200 : 502, isMissingFunction(inviteError) ? { sent: false, reason: 'not_ready' } : { sent: false, message: DIDNT_SEND });
    }
  } else if (typeof token === 'string' && INVITE_TOKEN.test(token)) {
    link = inviteLink(origin, token);
  }
  const email = emailFrom(clientInviteEmail({ origin, link, coach: await coachName(asCaller, userId), firstName: String(profile.name || '').trim().split(/\s+/)[0] || '' }));
  const went = await sendEach(env, [{ email: to }], () => email);
  if (!went) return reply(res, 502, { sent: false, message: DIDNT_SEND });
  // B54 (123): only now is the invite marked as emailed, so Getting started says Sent only once the email went. Before
  // 123 the function isn't there and the press alone reads as sent, as before; a refused mark never unsends the email.
  try { await asCaller.rpc('client_invite_emailed', { p_profile: profile.id }); } catch { /* the email went all the same */ }
  return reply(res, 200, { sent: true, people: 1 });
}

// ---------------------------------------------------------------- a tool sent to someone (CM; 116)
/** The coach's name as the email's sender: their full name, else their first name (coach-billing.js's senderName). */
const senderOf = (me) => String(me?.full_name || '').replace(/\s+/g, ' ').trim().slice(0, 120) || String(me?.display_first_name || '').trim();

/**
 * Emails a tool's link and code to the person it was made for (NEXT.md 8 Dec 00:35 answer 7). Everything is read as
 * the caller: 078's guest_link_copy gives the link, its code and the email it was made for only to the coach who made
 * it, while it's open; the email goes only to that address (the person's own, from their record), never one the page
 * sends. From the no-reply address named as the coach's full name, replying to the coach's email (094's coaches.email);
 * 116's guest_link_emailed records it once it went. Shared with the local stand-in (tests/coach/tool-email-standin.mjs),
 * which gives its own `send` that writes the email to a file. Answers { status, body }.
 */
export async function toolLinkSend({ asCaller, userId, linkId, origin, env = {}, send = sendAs }) {
  const { data: l, error } = await asCaller.rpc('guest_link_copy', { p_link: linkId });
  if (error) {
    if (error.code === '42501') return { status: 404, body: { sent: false, message: 'That link isn’t yours.' } };
    return { status: 502, body: { sent: false, message: DIDNT_SEND } };
  }
  if (!l?.ok) return { status: 200, body: { sent: false, reason: 'closed', message: 'That link has ended, so make a new one to send.' } };
  const to = oneAddress(l.for_email).toLowerCase();
  if (!to) return { status: 200, body: { sent: false, reason: 'nobody' } };
  const { data: me } = await asCaller.from('coaches').select('full_name, display_first_name, email').eq('user_id', userId).maybeSingle();
  const tool = toolEmailWords(l.tool);
  let doc;
  try {
    doc = toolLinkEmail({ firstName: l.for_name || '', coachName: senderOf(me), coachFirst: me?.display_first_name || '', toolLabel: tool?.label || l.tool_label || '',
      inSentence: tool?.inSentence || '', time: tool?.time || '', link: `${origin}${l.link_path}`, code: l.code, email: to });
  } catch {
    return { status: 502, body: { sent: false, message: DIDNT_SEND } };
  }
  const outcome = await send(env, { to, doc, fromName: senderOf(me), replyTo: me?.email || null });
  if (outcome === 'skipped') return { status: 200, body: { sent: false, reason: 'setup' } };
  if (outcome !== 'sent') return { status: 502, body: { sent: false, message: DIDNT_SEND } };
  await asCaller.rpc('guest_link_emailed', { p_link: linkId });
  return { status: 200, body: { sent: true, people: 1 } };
}

/**
 * Offer times by email (B202, cycle 24): the times a single-use link holds (158's `offered`), each a one-tap link to the
 * booking page with that time chosen (`/book/link/<key>?at=<instant>`), written in the reader's zone (`offer_zone`),
 * to the person it was made for (the link's own email, picked from a client or a lead, never typed). Read as the coach
 * (their own links only, 051's rules); the link books once, so the first booked releases the others.
 */
export async function offerTimesSend({ asCaller, userId, userEmail = null, linkId, origin, env = {}, send = sendAs }) {
  const { data: l, error } = await asCaller.from('coach_booking_links').select('id, key, for_name, for_email, minutes, offered, offer_zone, used_at, revoked_at').eq('id', linkId).maybeSingle();
  if (error) return isMissingTable(error) || /offered|offer_zone/.test(String(error.message || '')) ? { status: 200, body: { sent: false, reason: 'not_ready' } } : { status: 502, body: { sent: false, message: DIDNT_SEND } };
  if (!l) return { status: 404, body: { sent: false, message: 'That link isn’t yours.' } };
  if (l.used_at || l.revoked_at) return { status: 200, body: { sent: false, reason: 'closed', message: 'That link has been used or closed, so pick the times again.' } };
  const to = oneAddress(l.for_email).toLowerCase();
  if (!to) return { status: 200, body: { sent: false, reason: 'nobody' } };
  const offered = (Array.isArray(l.offered) ? l.offered : []).filter((t) => Date.parse(t) > Date.now());
  if (!offered.length) return { status: 200, body: { sent: false, reason: 'past', message: 'Those times have passed. Pick later ones.' } };
  const { data: me } = await asCaller.from('coaches').select('full_name, display_first_name, email').eq('user_id', userId).maybeSingle();
  let doc;
  try {
    doc = offerTimesEmail({ firstName: l.for_name || '', coachName: senderOf(me), coachFirst: me?.display_first_name || '', minutes: l.minutes,
      zone: isZone(l.offer_zone) ? l.offer_zone : 'Europe/London',
      times: offered.sort().map((at) => ({ at, href: `${origin}/book/link/${l.key}?at=${encodeURIComponent(new Date(at).toISOString())}` })) });
  } catch {
    return { status: 502, body: { sent: false, message: DIDNT_SEND } };
  }
  // Replies go to the coach: the email clients see, else the coach's own sign-in email (as B218's workshop email).
  const outcome = await send(env, { to, doc, fromName: senderOf(me), replyTo: me?.email || userEmail || null });
  if (outcome === 'skipped') return { status: 200, body: { sent: false, reason: 'setup' } };
  if (outcome !== 'sent') return { status: 502, body: { sent: false, message: DIDNT_SEND } };
  return { status: 200, body: { sent: true, people: 1 } };
}

async function sendOfferTimes({ env, req, res, asCaller, userId, userEmail, id }) {
  const out = await offerTimesSend({ asCaller, userId, userEmail, linkId: id, origin: portalOrigin(req.headers, env), env });
  return reply(res, out.status, out.body);
}

async function sendToolLink({ env, req, res, asCaller, userId, id }) {
  const out = await toolLinkSend({ asCaller, userId, linkId: id, origin: portalOrigin(req.headers, env), env });
  return reply(res, out.status, out.body);
}

// ---------------------------------------------------------------- a workshop's follow-up
async function sendFollowUp({ env, req, res, asCaller, id }) {
  // The coach's own workshop only (049's rules).
  const { data: workshop, error: workshopError } = await asCaller.from('workshops').select('id,title,follow_up').eq('id', id).maybeSingle();
  if (workshopError) return reply(res, 502, { sent: false, message: DIDNT_SEND });
  if (!workshop) return reply(res, 404, { sent: false, message: 'That workshop isn’t yours.' });

  // Once: the database records the send and returns who gets it; a second press returns nobody (050).
  const { data: gone, error: goneError } = await asCaller.from('workshop_sends').select('id').eq('workshop_id', workshop.id).eq('kind', 'follow_up').limit(1);
  if (goneError) return isMissingTable(goneError) ? reply(res, 200, { sent: false, reason: 'not_ready' }) : reply(res, 502, { sent: false, message: DIDNT_SEND });
  if (gone?.length) return reply(res, 200, { sent: false, reason: 'already' });
  const { data: people, error: claimError } = await asCaller.rpc('workshop_follow_up_claim', { p_workshop: workshop.id });
  if (claimError) {
    if (isMissingFunction(claimError)) return reply(res, 200, { sent: false, reason: 'not_ready' });
    if (claimError.code === '42501') return reply(res, 404, { sent: false, message: 'That workshop isn’t yours.' });
    if (claimError.code === '22023') return reply(res, 200, { sent: false, reason: 'early' });
    return reply(res, 502, { sent: false, message: DIDNT_SEND });
  }
  const to = onePerAddress(people, WORKSHOP_PEOPLE_MAX, (p) => p?.attendee_email);
  if (!to.length) return reply(res, 200, { sent: false, reason: (people || []).length ? 'nobody' : 'already' });

  const origin = portalOrigin(req.headers, env);
  const went = await sendEach(env, to, (person) => emailFrom(workshopFollowUpEmail({
    title: workshop.title,
    words: workshop.follow_up || '',
    // Each person's own survey link, only when the survey goes with it.
    surveyLink: person.kind === 'follow_up_survey' && UUID.test(String(person.survey_key || '')) ? `${origin}/workshop/survey/${person.survey_key}` : null,
  })));
  if (!went) return reply(res, 502, { sent: false, message: DIDNT_SEND });
  return reply(res, 200, { sent: true, people: went });
}

export default async function handler(req, res) {
  if (req.method !== 'POST') return reply(res, 405, { sent: false, message: 'That didn’t work. Try again in a moment.' });
  const env = process.env;
  const asked = askedFor(req.body);
  if (!asked) return reply(res, 400, { sent: false, message: 'That didn’t work. Try again in a moment.' });

  // The first line of defence: only the live site ever sends, or claims a send.
  if (!maySend(env)) return reply(res, 200, { sent: false, reason: 'preview' });

  const { url, anon } = supabaseOf(env);
  const token = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  if (!url || !anon || !token) return reply(res, 401, { sent: false, message: 'Sign in again to carry on.' });
  if (!canSend(env)) return reply(res, 200, { sent: false, reason: 'setup' });

  // Asked as the caller: the database's rules decide what is read.
  const asCaller = asCallerClient(env, token);
  const { data: who, error: whoError } = await asCaller.auth.getUser(token);
  if (whoError || !who?.user?.id) return reply(res, 401, { sent: false, message: 'Sign in again to carry on.' });
  // Only a sign-in that has given its 6-digit code (054).
  const noCode = codeRefusal(token, { sent: false });
  if (noCode) return reply(res, noCode.status, noCode.body);

  const ctx = { env, req, res, asCaller, userId: who.user.id, userEmail: who.user.email || null, id: asked.id };
  if (asked.kind === 'invite') return sendInvite(ctx);
  if (asked.kind === 'tool_link') return sendToolLink(ctx);
  if (asked.kind === 'offer_times') return sendOfferTimes(ctx);
  if (asked.kind === 'workshop_follow_up') return sendFollowUp(ctx);
  return sendRecap(ctx);
}

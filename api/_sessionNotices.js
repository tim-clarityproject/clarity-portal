// A booked, moved or cancelled call tells its client by itself (follow-up 15, Tim, 7 Dec 2026; migration 095).
//
// 095's triggers write a notice for every call (a client call, a Discovery call or a Connection call) booked, moved or
// cancelled, whichever way it was done: the coach's Add a session and Book a call, a session added from a client's
// page, the client's own booking page, a one-click link, the public booking page. This file tells them, from the live
// site only, and is asked:
//   - by /api/session-notice (api/_routes/session-notice.js): the pages ask just after a change, and 095's trigger
//     wakes it through pg_net for a booking made by a client or a visitor;
//   - every 15 minutes with the reminders (api/_routes/coach-reminders.js), so nothing waits longer.
//
// For each call, once (095's claim; the rules of which notices are told how are sessionNotice.js's noticeJobs):
//   1. Zoom: a call on Zoom gets its meeting, topic "Sam and Tim" (no Zoom invite: the calendar invite carries the
//      link); a move moves it; a cancel deletes it.
//   2. Google Calendar, when the coach has connected theirs: ONE event on the coach's own calendar with the client as a
//      guest, the Zoom link as its place and its conference details and a short description, sendUpdates=all so
//      Google emails the client the invitation (or the change, or the cancellation). Unticking "Tell Sam" when
//      cancelling sends Google's none. With no Google Calendar, the email carries an .ics invite instead (one UID a
//      call, so a move updates it and a cancel removes it).
//   3. One email of the portal's own (emails.js's sessionNoticeEmail), from the no-reply address named as the coach's
//      full name, replying to the coach.
// The call's row then keeps its Google event (so the calendar never lists the portal's own event a second time) and
// when the client was told (notice_starts_at: a move back to the same time tells nobody).
//
// Nothing is logged: no address, name, token or link.
import { createClient } from '@supabase/supabase-js';
import { maySend, oneAddress } from './_guestEmails.js';
import { canSend, isMissingFunction, supabaseOf } from './_coachEmails.js';
import { sendAs } from './_routes/coach-agreements.js';
import { syncMark } from '../src/lib/coach/calendar.js';
import { calendarLinks, eventDescription, eventTitle, linkCallWords, movedSince, noticeJobs, sessionEvent, whatOf, zoomTopic } from '../src/lib/coach/sessionNotice.js';
import { pollCallReason, sessionNoticeEmail, sessionsCancelledEmail } from '../src/lib/email/emails.js';
import { sessionIcs } from '../src/lib/oneClick/ics.js';
import { isZone } from '../src/lib/time/index.js';
import { recordServerError } from './_appErrors.js';

const GOOGLE_EVENTS = 'https://www.googleapis.com/calendar/v3/calendars/primary/events';
const isLink = (v) => /^https:\/\/[^\s<>"]+$/.test(String(v || '').trim());
const ms = (v) => new Date(v).getTime();
const retry = () => Object.assign(new Error('retry'), { retry: true });
// What the server made for a call and must keep on its row (cycle 4, B27): carried on the notice's result when the
// row's write is refused, so the retry (or a later move) uses the same Google event and Zoom meeting, never a second.
const KEPT = ['google_event_id', 'google_calendar_id', 'meeting_id', 'meeting_link', 'notice_starts_at', 'notice_sent_at'];
export const keptOf = (patch) => Object.fromEntries(KEPT.filter((k) => patch?.[k] != null).map((k) => [k, patch[k]]));
/** The newest pending patch among a job's notice rows (their results from an earlier refused write). */
export const pendingOf = (rows = []) => [...(rows || [])].filter((r) => r?.result?.pending && typeof r.result.pending === 'object')
  .sort((a, b) => ms(b.created_at) - ms(a.created_at))[0]?.result.pending || null;

/** Which outside services this server can use (no key is ever returned, only whether it is there). */
export function servicesOf(env) {
  return {
    google: Boolean(env.GOOGLE_CALENDAR_CLIENT_ID && env.GOOGLE_CALENDAR_CLIENT_SECRET),
    zoom: Boolean(env.ZOOM_ACCOUNT_ID && env.ZOOM_CLIENT_ID && env.ZOOM_CLIENT_SECRET),
  };
}

/** The server's own database client. */
export const serverClient = (env) => {
  const { url } = supabaseOf(env);
  return url && env.SUPABASE_SERVICE_ROLE_KEY ? createClient(url, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } }) : null;
};

/**
 * The notices' work, with everything it talks to given: `server` (the database, the server's key), `fetcher` (Google,
 * Zoom), `send` (one email: sendAs's shape), `now`, `origin` (the portal's own address, for the client's links).
 */
export function sessionNotices({ server, env = {}, fetcher = globalThis.fetch, send = sendAs, now = () => new Date(), origin = 'https://portal.theclarityproject.co.uk', recordError = (message) => recordServerError(env, { route: 'session-notice', message }) }) {
  const services = servicesOf(env);
  const tokens = new Map();

  // ---------------------------------------------------------------- Zoom (the company's Server-to-Server app)
  async function zoomToken() {
    if (!services.zoom) return null;
    if (tokens.has('zoom')) return tokens.get('zoom');
    const r = await fetcher(`https://zoom.us/oauth/token?grant_type=account_credentials&account_id=${encodeURIComponent(env.ZOOM_ACCOUNT_ID)}`, {
      method: 'POST', headers: { Authorization: `Basic ${Buffer.from(`${env.ZOOM_CLIENT_ID}:${env.ZOOM_CLIENT_SECRET}`).toString('base64')}` },
    });
    const j = r.ok ? await r.json() : null;
    if (!j?.access_token) throw retry();
    tokens.set('zoom', j.access_token);
    return j.access_token;
  }
  function zoomBody({ topic, item }) {
    const zone = isZone(item.time_zone) ? item.time_zone : 'Europe/London';
    const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: zone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' })
      .formatToParts(new Date(item.starts_at)).map((x) => [x.type, x.value]));
    return {
      topic, type: 2, timezone: zone, start_time: `${p.year}-${p.month}-${p.day}T${String(Number(p.hour) % 24).padStart(2, '0')}:${p.minute}:${p.second}`,
      duration: Math.min(1440, Math.max(15, Math.round((ms(item.ends_at) - ms(item.starts_at)) / 60000))),
      settings: { join_before_host: true, waiting_room: false, meeting_invitees: [] },
    };
  }
  async function zoomMake(item, topic) {
    const token = await zoomToken();
    if (!token) return null;
    const r = await fetcher('https://api.zoom.us/v2/users/me/meetings', { method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify(zoomBody({ topic, item })) });
    const m = r.ok ? await r.json() : null;
    if (!m?.id || !isLink(m.join_url)) throw retry();
    return { meeting_id: String(m.id), meeting_link: m.join_url };
  }
  async function zoomMove(item, topic) {
    const token = await zoomToken();
    if (!token) return null;
    const r = await fetcher(`https://api.zoom.us/v2/meetings/${encodeURIComponent(item.meeting_id)}`, { method: 'PATCH', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify(zoomBody({ topic, item })) });
    if (r.status === 404) return zoomMake(item, topic); // deleted in Zoom: a new one
    if (!r.ok) throw retry();
    return { meeting_id: item.meeting_id, meeting_link: item.meeting_link };
  }
  async function zoomGone(meetingId) {
    const token = await zoomToken();
    if (!token || !meetingId) return;
    const r = await fetcher(`https://api.zoom.us/v2/meetings/${encodeURIComponent(meetingId)}`, { method: 'DELETE', headers: { Authorization: `Bearer ${token}` } });
    if (!r.ok && r.status !== 404) throw retry();
  }

  // ---------------------------------------------------------------- Google Calendar (the coach's own account)
  async function googleToken(coachId) {
    if (!services.google) return null;
    if (tokens.has(coachId)) return tokens.get(coachId);
    const { data } = await server.from('coach_connections').select('secret,status').eq('coach_id', coachId).eq('service', 'google_calendar').maybeSingle();
    let token = null;
    if (data?.secret && data.status === 'on') {
      const r = await fetcher('https://oauth2.googleapis.com/token', {
        method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ client_id: env.GOOGLE_CALENDAR_CLIENT_ID, client_secret: env.GOOGLE_CALENDAR_CLIENT_SECRET, refresh_token: data.secret, grant_type: 'refresh_token' }).toString(),
      });
      const j = r.ok ? await r.json() : null;
      if (!j?.access_token) throw retry();
      token = j.access_token;
    }
    tokens.set(coachId, token);
    return token;
  }
  /** Makes or changes the call's one event: { event } with its id and etag. Google's conference details are tried first, then left out if refused. */
  async function googlePut(token, id, body, tell) {
    const updates = `sendUpdates=${tell ? 'all' : 'none'}`;
    const headers = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };
    const go = (b, conference) => fetcher(id ? `${GOOGLE_EVENTS}/${encodeURIComponent(id)}?${updates}${conference ? '&conferenceDataVersion=1' : ''}` : `${GOOGLE_EVENTS}?${updates}${conference ? '&conferenceDataVersion=1' : ''}`,
      { method: id ? 'PATCH' : 'POST', headers, body: JSON.stringify(b) });
    let r = await go(body, Boolean(body.conferenceData));
    if (r.status === 400 && body.conferenceData) { const { conferenceData, ...plain } = body; r = await go(plain, false); }
    if (id && (r.status === 404 || r.status === 410)) return googlePut(token, null, body, tell); // gone from Google: a new one
    const event = r.ok ? await r.json() : null;
    if (!event?.id) throw retry();
    return event;
  }
  async function googleGone(token, id, tell) {
    if (!token || !id) return;
    const r = await fetcher(`${GOOGLE_EVENTS}/${encodeURIComponent(id)}?sendUpdates=${tell ? 'all' : 'none'}`, { method: 'DELETE', headers: { Authorization: `Bearer ${token}` } });
    if (!r.ok && r.status !== 404 && r.status !== 410) throw retry();
  }

  // ---------------------------------------------------------------- who is told
  const one = async (q) => { const { data } = await q.maybeSingle(); return data || null; };
  /** The newest pending patch kept on any of a call's notices, finished ones too (the tries ran out, then it moved). */
  async function lastPending(itemId) {
    const { data } = await server.from('coach_session_notices').select('result, created_at').eq('item_id', itemId).order('created_at', { ascending: false }).limit(20);
    return pendingOf(data || []);
  }
  const coachOf = (id) => one(server.from('coaches').select('id, full_name, display_first_name, email').eq('id', id));
  async function manageLinkFor({ coachId, profileId, sessionId, booking }) {
    if (booking?.guest_key && booking.source !== 'client') return `${origin}/book/mine/${booking.guest_key}`;
    if (profileId && sessionId) {
      const made = await server.rpc('link_make_for', { p_coach: coachId, p_profile: profileId, p_kind: 'session', p_target: sessionId });
      if (/^[0-9a-f]{64}$/.test(String(made.data?.token || ''))) return `${origin}/l/${made.data.token}`;
    }
    return profileId ? `${origin}/coaching` : null;
  }
  /** The people a call tells: the client (or whoever booked it), then the people a poll asked (106: each on their own
   * clock), then anyone invited; one each. */
  function peopleOf({ client, booking, guests = [], itemZone, pollPeople = [] }) {
    const out = [];
    const seen = new Set();
    const add = (p) => { const email = oneAddress(p?.email).toLowerCase(); if (!email || seen.has(email)) return; seen.add(email); out.push({ ...p, email }); };
    if (client?.email) add({ name: client.name, email: client.email, cc: client.cc_email || null, zone: isZone(client.time_zone) ? client.time_zone : itemZone, frequentTraveller: client.frequent_traveller === true, brand: 'portal', prep: true });
    if (booking?.email) add({ name: booking.name, email: booking.email, zone: isZone(booking.time_zone) ? booking.time_zone : itemZone, brand: client ? 'portal' : 'project' });
    for (const p of pollPeople) add({ name: p.name, email: p.email, zone: isZone(p.time_zone) ? p.time_zone : itemZone, brand: 'project', poll: true });
    for (const g of guests) add({ name: g.name, email: g.email, zone: itemZone, brand: 'project' });
    return out;
  }
  async function callFacts(item) {
    const [client, booking, guests] = await Promise.all([
      // Every column, so 104's cc_email (an assistant copied in) comes when it is there and nothing breaks before.
      item.profile_id ? one(server.from('client_profiles').select('*').eq('id', item.profile_id)) : null,
      one(server.from('coach_bookings').select('name, email, time_zone, guest_key, source, call_type_id, link_id, late_cancel').eq('item_id', item.id).order('created_at', { ascending: false }).limit(1)),
      server.from('coach_cal_guests').select('name, email').eq('item_id', item.id).order('position').then((r) => r.data || []),
    ]);
    const callType = booking?.call_type_id ? await one(server.from('coach_call_types').select('name').eq('id', booking.call_type_id)) : null;
    // 125 (B86): a call booked through a single-use link is named as the link names it ("Sponsor call").
    const link = !callType && booking?.link_id ? await one(server.from('coach_booking_links').select('call_name, purpose').eq('id', booking.link_id)) : null;
    // 106: a poll's confirmed call tells everyone the poll asked, each on their own clock.
    const poll = await one(server.from('coach_polls').select('id, title').eq('confirmed_item_id', item.id).limit(1));
    const pollPeople = poll ? ((await server.from('coach_poll_people').select('name, email, time_zone').eq('poll_id', poll.id).order('position')).data || []) : [];
    return { client, booking, guests, callName: callType?.name || linkCallWords(link?.call_name || link?.purpose || ''), pollPeople };
  }

  async function email({ coach, people, kind, what, item, was, zoomLink, manageLink, invite, late = false }) {
    let sent = 0;
    const minutes = Math.round((ms(item.ends_at) - ms(item.starts_at)) / 60000);
    const title = eventTitle({ what, clientName: people[0]?.name, coachFirst: coach.display_first_name });
    const details = eventDescription({ what, coachName: coach.full_name || coach.display_first_name, minutes, joinUrl: zoomLink, place: item.location, placeKind: item.place_kind || 'zoom', coachFirst: coach.display_first_name, manageLink, whoCalls: item.who_calls || 'coach' });
    const links = kind === 'cancelled' ? null : calendarLinks({ title, startsAt: item.starts_at, endsAt: item.ends_at, details, location: zoomLink || item.location || '' });
    for (const person of people) {
      let ics = null;
      if (invite === 'attached' && coach.email) {
        try {
          ics = sessionIcs({ method: kind === 'cancelled' ? 'CANCEL' : 'REQUEST', uid: item.id, startsAt: item.starts_at, endsAt: item.ends_at, title,
            organizer: { name: coach.full_name || coach.display_first_name, email: coach.email }, attendee: { name: person.name, email: person.email },
            location: zoomLink || item.location || '', description: kind === 'cancelled' ? '' : details, now: now() });
        } catch { ics = null; }
      }
      const doc = sessionNoticeEmail({
        kind, brand: person.brand, what, coach: coach.display_first_name, at: item.starts_at, was, zone: person.zone, minutes, placeKind: item.place_kind || 'zoom',
        place: item.location, whoCalls: item.who_calls || 'coach', zoomLink, manageLink: person === people[0] ? manageLink : null, calendarLinks: links, invite: invite === 'attached' && !ics ? null : invite,
        frequentTraveller: person.frequentTraveller === true, late, prep: person.prep === true && kind === 'booked',
        reason: person.poll ? pollCallReason(coach.full_name || coach.display_first_name) : null,
      });
      const outcome = await send(env, { to: person.email, ...(person.cc ? { cc: person.cc } : {}), doc, fromName: coach.full_name || coach.display_first_name, replyTo: coach.email || null,
        files: ics ? [{ filename: kind === 'cancelled' ? 'cancel.ics' : 'invite.ics', content: Buffer.from(ics).toString('base64') }] : [] });
      if (outcome === 'sent') sent += 1;
    }
    return sent;
  }

  // ---------------------------------------------------------------- one call
  async function tellCall(job) {
    // Several sessions of one client cancelled together: each call's Zoom meeting and Google event go, then ONE email.
    if (job.kind === 'cancelled_many') {
      const s = job.snapshot || {};
      const coach = await coachOf(s.coach_id || job.coachId);
      const token = coach ? await googleToken(coach.id) : null;
      let google = false;
      for (const p of job.parts) {
        if (p.snapshot?.meeting_id) await zoomGone(p.snapshot.meeting_id);
        if (p.snapshot?.google_event_id && token) { await googleGone(token, p.snapshot.google_event_id, true); google = true; }
      }
      const ahead = job.parts.filter((p) => ms(p.snapshot?.starts_at) > now().getTime());
      if (!coach || !ahead.length) return { step: 'cancelled_many', emailed: 0 };
      const itemZone = isZone(s.time_zone) ? s.time_zone : 'Europe/London';
      const people = peopleOf({ client: s.client, booking: null, guests: [], itemZone });
      let emailed = 0;
      for (const person of people) {
        const doc = sessionsCancelledEmail({ brand: person.brand, what: whatOf(s.kind), coach: coach.display_first_name, ats: ahead.map((p) => p.snapshot.starts_at),
          zone: person.zone, invite: google ? 'google' : null, manageLink: s.profile_id ? `${origin}/coaching` : null });
        const outcome = await send(env, { to: person.email, doc, fromName: coach.full_name || coach.display_first_name, replyTo: coach.email || null, files: [] });
        if (outcome === 'sent') emailed += 1;
      }
      return { step: 'cancelled_many', emailed, sessions: ahead.length };
    }
    if (job.kind === 'cancelled') {
      // A call whose event or meeting was made but not kept on its row (B27) still has them taken away.
      const s = { ...(job.pending ? { google_event_id: job.pending.google_event_id, meeting_id: job.pending.meeting_id } : {}), ...Object.fromEntries(Object.entries(job.snapshot || {}).filter(([, v]) => v != null)) };
      const coach = await coachOf(s.coach_id || job.coachId);
      const token = coach ? await googleToken(coach.id) : null;
      if (s.meeting_id) await zoomGone(s.meeting_id);
      if (s.google_event_id && token) await googleGone(token, s.google_event_id, job.tell);
      if (!job.tell || !coach || ms(s.starts_at) <= now().getTime()) return { step: 'cancelled', emailed: 0 };
      const itemZone = isZone(s.time_zone) ? s.time_zone : 'Europe/London';
      const people = peopleOf({ client: s.client, booking: s.booking, guests: s.guests || [], itemZone, pollPeople: s.poll?.people || [] });
      const item = { id: job.itemId, starts_at: s.starts_at, ends_at: s.ends_at, time_zone: itemZone, place_kind: s.place_kind, location: s.location, who_calls: s.who_calls || null };
      const manageLink = s.profile_id ? `${origin}/coaching` : null;
      const emailed = await email({ coach, people, kind: 'cancelled', what: whatOf(s.kind), item, zoomLink: null, manageLink: s.booking?.source === 'page' || s.booking?.source === 'link' ? null : manageLink,
        invite: s.google_event_id && token ? 'google' : 'attached', late: s.booking?.late === true });
      return { step: 'cancelled', emailed };
    }

    let item = await one(server.from('coach_cal_items').select('*').eq('id', job.itemId));
    if (!item) return { step: 'gone' };
    if (ms(item.starts_at) <= now().getTime()) return { step: 'past' };
    // B27: what an earlier run made but couldn't keep on the row (a refused write) is this call's still: the same Google
    // event and Zoom meeting are moved, never a second made, and a client already emailed about this time isn't again.
    // Only this job's own pending says the client was already emailed; an older one only lends what the row lacks.
    const pending = job.pending || (!item.google_event_id || !item.meeting_id ? await lastPending(item.id) : null);
    const carried = {};
    if (pending) {
      const keys = ['google_event_id', 'google_calendar_id', ...((item.place_kind || 'zoom') === 'zoom' ? ['meeting_id', 'meeting_link'] : [])];
      for (const k of keys) if (!item[k] && pending[k]) carried[k] = pending[k];
      item = { ...item, ...carried };
    }
    const toldBefore = Boolean(job.pending?.notice_sent_at && job.pending.notice_starts_at && ms(job.pending.notice_starts_at) === ms(item.starts_at));
    // Cycle 37 (booking-0025): a call put back after a cancel reads what the client last knew from the cancel's own
    // snapshot (job.was), never the row the device put back, whose notice_starts_at may be an older copy.
    const told = (job.restored && job.was) || item.notice_starts_at || job.was;
    if (job.kind === 'moved' && told && !movedSince(told, item) && !job.from) return { step: 'same_time' };
    const coach = await coachOf(item.coach_id);
    if (!coach) return { step: 'no_coach' };
    const facts = await callFacts(item);
    const itemZone = isZone(item.time_zone) ? item.time_zone : 'Europe/London';
    const people = peopleOf({ ...facts, itemZone });
    const what = whatOf(item.kind, facts.callName);
    const clientName = people[0]?.name || item.title;
    const topic = zoomTopic({ clientName, coachFirst: coach.display_first_name });
    const patch = { ...carried };
    // A late move's new call takes over the old one's meeting and event.
    if (job.from) {
      if (!item.meeting_id && job.from.meeting_id) Object.assign(patch, { meeting_id: job.from.meeting_id, meeting_link: job.from.meeting_link || null });
      if (!item.google_event_id && job.from.google_event_id) patch.google_event_id = job.from.google_event_id;
      item = { ...item, ...patch };
    }

    // 1. Zoom
    if ((item.place_kind || 'zoom') === 'zoom') {
      const made = item.meeting_id ? (job.kind !== 'booked' ? await zoomMove(item, topic) : null) : (!item.meeting_link ? await zoomMake(item, topic) : null);
      if (made) { Object.assign(patch, made); item = { ...item, ...made }; }
    }
    // Item 61: only a Zoom call has a join link; a phone call carries its number, in person its place (item.location).
    const zoomLink = (item.place_kind || 'zoom') === 'zoom' && isLink(item.meeting_link) ? item.meeting_link.trim() : null;
    const manageLink = await manageLinkFor({ coachId: coach.id, profileId: item.profile_id, sessionId: item.session_id, booking: facts.booking });

    // 2. Google Calendar
    const token = await googleToken(coach.id);
    let invite = 'attached';
    if (token) {
      const body = sessionEvent({ item, people, what, coachName: coach.full_name || coach.display_first_name, coachFirst: coach.display_first_name, clientName, joinUrl: zoomLink, meetingId: item.meeting_id, manageLink });
      // Already told about this time (a retry after a refused write): Google changes the event quietly.
      const event = await googlePut(token, item.google_event_id, body, job.tell && !toldBefore);
      const after = { ...item, google_event_id: event.id };
      Object.assign(patch, { google_event_id: event.id, google_calendar_id: event.organizer?.email || item.google_calendar_id || null, google_etag: syncMark(event.etag, after, facts.guests.map((g) => ({ ...g, item_id: item.id }))), google_synced_at: now().toISOString() });
      invite = 'google';
    }

    // 3. The email
    const emailed = toldBefore ? 0 : job.tell && people.length ? await email({ coach, people, kind: job.kind, what, item, was: job.kind === 'moved' ? told : null, zoomLink, manageLink, invite }) : 0;
    Object.assign(patch, { notice_starts_at: item.starts_at, ...(emailed ? { notice_sent_at: now().toISOString() } : toldBefore ? { notice_sent_at: job.pending.notice_sent_at } : {}) });
    // B27: a refused write is recorded and the notice given back with what was made, so nothing is made twice.
    const wrote = await server.from('coach_cal_items').update(patch).eq('id', item.id);
    if (wrote?.error) {
      await recordError(`A call's Google event, Zoom meeting and notice weren't kept on its row (${String(wrote.error.code || 'refused').slice(0, 20)})`);
      throw Object.assign(new Error('write'), { retry: true, pending: keptOf(patch) });
    }
    return { step: job.kind, emailed, google: invite === 'google' };
  }

  return {
    /** Tells what is due: { done, reason? }. */
    async run({ limit = 10 } = {}) {
      // At least 50 at a time, so an agreement's cancelled sessions are claimed together and told in one email.
      const claimed = await server.rpc('session_notices_claim', { p_limit: Math.max(limit, 50) });
      if (claimed.error) return { done: 0, reason: isMissingFunction(claimed.error) ? 'not_ready' : 'db' };
      const rows = claimed.data || [];
      let done = 0;
      for (const job of noticeJobs(rows)) {
        job.coachId = rows.find((r) => job.ids.includes(r.id))?.coach_id;
        if (job.snapshot && (job.kind === 'cancelled' || job.kind === 'cancelled_many')) job.snapshot = { ...job.snapshot, coach_id: job.coachId };
        job.pending = pendingOf(rows.filter((r) => job.ids.includes(r.id)));
        let result;
        let again = false;
        try {
          result = await tellCall(job);
        } catch (e) {
          again = e?.retry === true;
          const pending = e?.pending && Object.keys(e.pending).length ? e.pending : job.pending;
          result = { step: 'stopped', ...(pending ? { pending } : {}) };
        }
        await server.rpc('session_notices_finish', { p_ids: job.ids, p_retry: again, p_result: result });
        done += 1;
      }
      return { done };
    },
  };
}

/** One run with the live site's own environment, or why not. */
export async function runSessionNotices(env, { origin, limit = 10 } = {}) {
  if (!maySend(env)) return { done: 0, reason: 'preview' };
  const server = serverClient(env);
  if (!server || !canSend(env)) return { done: 0, reason: 'setup' };
  return sessionNotices({ server, env, origin }).run({ limit });
}

// A workshop's registrants and a poll's people are told by the server (S12; FM14, FC11; cycle 4, 7 Dec 2026; 106).
//
// 106's triggers write a notice each time someone registers for a workshop (on its public page, or pasted in by the
// coach), joins its waiting list or is given a place, the workshop moves or is cancelled, or someone is asked in a poll.
// This file tells them, from the live site only, and is asked by the same three things as 095's session notices: the
// pages just after a change and 106's wake through pg_net (both /api/session-notice), and every 15 minutes with the
// reminders (api/_routes/coach-reminders.js).
//
// A workshop (Luma's pattern): ONE email each, from the no-reply address named as the coach's full name, replying to
// the coach (emails.js's workshopNoticeEmail): the day and times on the reader's own clock, the place or the join link,
// Add to Google Calendar and Outlook, an .ics invite attached (one UID a workshop, so a move updates it and a cancel
// removes it), and their own "Cancel my place" link. Someone on the waiting list has no invite until given a place.
// A poll (Doodle's pattern): each person asked gets their own link by email, the times on their clock
// (pollAskedEmail). Confirming a time is 095's: the poll's call is told as a call (api/_sessionNotices.js).
//
// Nothing is logged: no address, name, key or link.
import { maySend } from './_guestEmails.js';
import { canSend, fromAddress, isMissingFunction } from './_coachEmails.js';
import { sendAs } from './_routes/coach-agreements.js';
import { serverClient } from './_sessionNotices.js';
import { calendarLinks } from '../src/lib/coach/sessionNotice.js';
import { inviteJobs, joinLinkOf, workshopAudience, workshopIcsTitle, workshopMovedSince } from '../src/lib/coach/inviteNotice.js';
import { pollAskedEmail, workshopNoticeEmail } from '../src/lib/email/emails.js';
import { sessionIcs } from '../src/lib/oneClick/ics.js';
import { isZone } from '../src/lib/time/index.js';

const ms = (v) => new Date(v).getTime();
/** The portal's no-reply address alone ("no-reply@…"), from the sending address, or ''. */
export const noReplyAddress = (env) => { const raw = fromAddress(env); return (/<([^>]+)>/.exec(raw)?.[1] || raw).trim(); };
const HOME_ZONE = 'Europe/London';

/**
 * The notices' work, with everything it talks to given: `server` (the database, the server's key), `send` (one email:
 * sendAs's shape), `now`, `origin` (the portal's own address, for the people's own links).
 */
export function inviteNotices({ server, env = {}, send = sendAs, now = () => new Date(), origin = 'https://portal.theclarityproject.co.uk' }) {
  const one = async (q) => { const { data } = await q.maybeSingle(); return data || null; };
  const coachOf = (id) => one(server.from('coaches').select('id, user_id, full_name, display_first_name, email').eq('id', id));
  const fromOf = (coach) => coach.full_name || coach.display_first_name || 'The Clarity Project';
  // B218 (cycle 24; NEXT.md 9 Dec 07:22): replies go to the coach: "Email clients see", else their own sign-in email
  // (read once a run with the server's key), never the no-reply address.
  const signIn = new Map();
  async function replyToOf(coach) {
    if (coach.email) return coach.email;
    if (!coach.user_id) return null;
    if (!signIn.has(coach.user_id)) {
      let email = null;
      try { const { data } = await server.auth.admin.getUserById(coach.user_id); email = data?.user?.email || null; } catch { email = null; }
      signIn.set(coach.user_id, email);
    }
    return signIn.get(coach.user_id);
  }

  async function mail(coach, to, doc, files = []) {
    const outcome = await send(env, { to, doc, fromName: fromOf(coach), replyTo: await replyToOf(coach), files });
    return outcome === 'sent';
  }

  /** One person's workshop email: `kind` registered, waiting, moved or cancelled. */
  async function tellOne({ coach, w, a, kind, was = null, at = w.starts_at, endsAt = w.ends_at }) {
    const zone = isZone(a.time_zone) ? a.time_zone : isZone(w.time_zone) ? w.time_zone : HOME_ZONE;
    const waiting = a.status === 'waiting';
    const joinLink = joinLinkOf(w.place);
    const place = joinLink ? '' : (w.place || '');
    const title = workshopIcsTitle(w.title);
    const details = [joinLink ? `Join: ${joinLink}` : place ? `Where: ${place}` : ''].filter(Boolean).join('\n\n');
    let ics = null;
    // An invite goes to everyone with a place (never the waiting list). B146 (NEXT.md 8 Dec 15:22 §3.7): always, with the
    // no-reply address as its organiser when the coach has no "Email clients see", so "and a calendar invite" is true.
    const organiser = coach.email || noReplyAddress(env);
    if (!waiting && organiser && at && endsAt) {
      try {
        ics = sessionIcs({ method: kind === 'cancelled' || kind === 'place_cancelled' ? 'CANCEL' : 'REQUEST', uid: `ws-${w.id}`, startsAt: at, endsAt, title,
          organizer: { name: fromOf(coach), email: organiser }, attendee: { name: a.name || '', email: a.email },
          location: joinLink || place, description: kind === 'cancelled' || kind === 'place_cancelled' ? '' : details, now: now() });
      } catch { ics = null; }
    }
    const doc = workshopNoticeEmail({
      kind: kind === 'registered' && waiting ? 'waiting' : kind, waiting, title: w.title, at, endsAt, was, zone, place, joinLink,
      // Add to Google Calendar and Outlook: a workshop sends no Google invite of its own, so the links always go with a
      // place (7 Dec 15:40: only when no Google invite is sent), never with a cancel or the waiting list.
      calendarLinks: !waiting && kind !== 'cancelled' && kind !== 'place_cancelled' && at && endsAt ? calendarLinks({ title, startsAt: at, endsAt, details, location: joinLink || place }) : null,
      invite: ics ? 'attached' : null, cancelLink: a.survey_key ? `${origin}/workshop/place/${a.survey_key}` : null,
    });
    return mail(coach, a.email, doc, ics ? [{ filename: kind === 'cancelled' || kind === 'place_cancelled' ? 'cancel.ics' : 'invite.ics', content: Buffer.from(ics).toString('base64') }] : []);
  }

  async function tellWorkshop(job) {
    const w = await one(server.from('workshops').select('id, coach_id, title, starts_at, ends_at, time_zone, place, cancelled_at, notice_starts_at, notice_ends_at').eq('id', job.workshopId));
    if (!w) return { step: 'gone' };
    const coach = await coachOf(w.coach_id);
    if (!coach) return { step: 'no_coach' };
    const { data: rows } = await server.from('workshop_attendees').select('id, name, email, status, time_zone, survey_key').eq('workshop_id', w.id);
    const attendees = rows || [];
    const toldIds = [];
    let emailed = 0;
    // Cancelled (and not undone): everyone registered or waiting, once; nothing else of this job.
    if (job.cancelled && w.cancelled_at) {
      const at = job.cancelled.was || w.starts_at;
      if (!at || ms(at) <= now().getTime()) return { step: 'past' };
      for (const a of workshopAudience(attendees)) {
        if (await tellOne({ coach, w, a, kind: 'cancelled', at, endsAt: job.cancelled.wasEnds || w.ends_at })) { emailed += 1; toldIds.push(a.id); }
      }
      await markTold(toldIds);
      return { step: 'cancelled', emailed };
    }
    if (w.cancelled_at || !w.starts_at || ms(w.starts_at) <= now().getTime()) return { step: w.cancelled_at ? 'cancelled_already' : 'past' };
    // New registrations, the waiting list and places given: the latest of each person's, if it still holds.
    const fresh = new Set();
    for (const [id, what] of job.people) {
      const a = attendees.find((x) => x.id === id);
      if (!a || a.status !== what) continue; // left, or moved on, since
      // 173 (B286): a place the coach cancelled, still cancelled: that person alone hears, and never of a move too.
      if (what === 'cancelled') {
        if (await tellOne({ coach, w, a, kind: 'place_cancelled' })) emailed += 1;
        continue;
      }
      fresh.add(id);
      if (await tellOne({ coach, w, a, kind: what })) { emailed += 1; toldIds.push(a.id); }
    }
    // A move: everyone else registered or waiting, from the time they last knew (none when moved back).
    let moved = false;
    if (job.moved) {
      const told = { toldStarts: w.notice_starts_at || job.moved.was, toldEnds: w.notice_starts_at ? w.notice_ends_at : job.moved.wasEnds };
      if (workshopMovedSince(told, w)) {
        moved = true;
        for (const a of workshopAudience(attendees).filter((x) => !fresh.has(x.id))) {
          if (await tellOne({ coach, w, a, kind: 'moved', was: told.toldStarts })) { emailed += 1; toldIds.push(a.id); }
        }
      }
    }
    await server.from('workshops').update({ notice_starts_at: w.starts_at, notice_ends_at: w.ends_at }).eq('id', w.id);
    await markTold(toldIds);
    return { step: moved ? 'moved' : 'registered', emailed };
  }
  async function markTold(ids) {
    if (ids.length) await server.from('workshop_attendees').update({ told_at: now().toISOString() }).in('id', ids);
  }

  async function tellPoll(job) {
    const poll = await one(server.from('coach_polls').select('id, coach_id, title, minutes, time_zone, status').eq('id', job.pollId));
    if (!poll || poll.status !== 'open') return { step: poll ? 'settled' : 'gone' };
    const coach = await coachOf(poll.coach_id);
    if (!coach) return { step: 'no_coach' };
    const [{ data: people }, { data: options }] = await Promise.all([
      server.from('coach_poll_people').select('id, name, email, time_zone, vote_key, asked_at').in('id', job.people),
      server.from('coach_poll_options').select('starts_at').eq('poll_id', poll.id),
    ]);
    const starts = (options || []).map((o) => o.starts_at).filter((s) => ms(s) > now().getTime());
    if (!starts.length) return { step: 'no_times' };
    let emailed = 0;
    for (const p of people || []) {
      if (!p.email || p.asked_at) continue;
      const zone = isZone(p.time_zone) ? p.time_zone : isZone(poll.time_zone) ? poll.time_zone : HOME_ZONE;
      const doc = pollAskedEmail({ name: p.name, coach: coach.display_first_name || '', coachFull: fromOf(coach), title: poll.title, starts, minutes: poll.minutes, zone, link: `${origin}/poll/${p.vote_key}` });
      if (await mail(coach, p.email, doc)) {
        emailed += 1;
        await server.from('coach_poll_people').update({ asked_at: now().toISOString() }).eq('id', p.id);
      }
    }
    return { step: 'asked', emailed };
  }

  return {
    /** Tells what is due: { done, reason? }. */
    async run({ limit = 10 } = {}) {
      const claimed = await server.rpc('invite_notices_claim', { p_limit: limit });
      if (claimed.error) return { done: 0, reason: isMissingFunction(claimed.error) ? 'not_ready' : 'db' };
      let done = 0;
      for (const job of inviteJobs(claimed.data || [])) {
        let result;
        let again = false;
        try {
          result = job.kind === 'workshop' ? await tellWorkshop(job) : await tellPoll(job);
        } catch {
          again = true;
          result = { step: 'stopped' };
        }
        await server.rpc('invite_notices_finish', { p_ids: job.ids, p_retry: again, p_result: result });
        done += 1;
      }
      return { done };
    },
  };
}

/** One run with the live site's own environment, or why not. */
export async function runInviteNotices(env, { origin, limit = 10 } = {}) {
  if (!maySend(env)) return { done: 0, reason: 'preview' };
  const server = serverClient(env);
  if (!server || !canSend(env)) return { done: 0, reason: 'setup' };
  return inviteNotices({ server, env, origin }).run({ limit });
}

// The server's notices on the LOCAL STAND-IN (S12, cycle 4): tests/scale/stack.mjs calls this for POST /__notices, the
// stand-in's /api/session-notice. It runs the server's own code (api/_sessionNotices.js and api/_inviteNotices.js)
// against the stand-in's database with the server's key, exactly what the live site's route does, with Google, Zoom and
// the email provider stood in: each email the server would send is written to a JSON file (STANDIN_SENT, default
// <tmp>/clarity-standin-sent.json) with its subject, plain text and any .ics attached, for a suite to read back.
// Never anything hosted: the URL is the stand-in's own (127.0.0.1).
import { readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createClient } from '@supabase/supabase-js';
import { sessionNotices } from '../../api/_sessionNotices.js';
import { inviteNotices } from '../../api/_inviteNotices.js';
import { renderEmail } from '../../src/lib/email/template.js';

export const SENT_FILE = process.env.STANDIN_SENT || join(tmpdir(), 'clarity-standin-sent.json');
const readSent = () => { try { return JSON.parse(readFileSync(SENT_FILE, 'utf8')); } catch { return []; } };

// Google and Zoom stood in, as tests/coach/session-notices-e2e.mjs stands them in; kept for the stand-in's life.
const google = new Map();
let nextEvent = 1;
let nextMeeting = 5000;
async function fetcher(url, init = {}) {
  const u = String(url);
  const body = typeof init.body === 'string' && init.body.startsWith('{') ? JSON.parse(init.body) : null;
  const method = init.method || 'GET';
  const json = (j, status = 200) => ({ ok: status < 300, status, json: async () => j, text: async () => JSON.stringify(j) });
  if (u.startsWith('https://zoom.us/oauth')) return json({ access_token: 'z' });
  if (u.startsWith('https://oauth2.googleapis.com')) return json({ access_token: 'g' });
  if (u === 'https://api.zoom.us/v2/users/me/meetings') { nextMeeting += 1; return json({ id: nextMeeting, join_url: `https://zoom.us/j/${nextMeeting}` }); }
  if (u.startsWith('https://api.zoom.us/v2/meetings/')) return json({}, 204);
  const ev = /calendars\/primary\/events(?:\/([^?]+))?\?(.*)$/.exec(u);
  if (ev) {
    const id = ev[1] ? decodeURIComponent(ev[1]) : null;
    if (method === 'DELETE') { google.delete(id); return json({}, 204); }
    if (method === 'PATCH') { if (!google.has(id)) return json({}, 404); const e = { ...google.get(id), ...body }; google.set(id, e); return json(e); }
    const made = { ...body, id: `standin-ev${nextEvent++}`, etag: '"1"', organizer: { email: 'coach@example.invalid' }, sendUpdates: /sendUpdates=all/.test(ev[2]) ? 'all' : 'none' };
    google.set(made.id, made);
    return json(made);
  }
  return json({}, 404);
}
/** The Google events the stand-in holds (a suite reads the guests of a poll's call here). */
export const standInGoogle = () => [...google.values()];

// The server's env on the stand-in. NEXT.md 9 Dec 16:22 item 11: a from address, as the live site always has, so
// _inviteNotices.js attaches a workshop's .ics (B146) for a coach with no "Email clients see" too (sweep slice 2: without
// it noReplyAddress was empty and no invite was made). Nothing is ever sent: `send` below only writes the file.
export const standInEnv = ({ google: withGoogle = false } = {}) => ({
  COACH_EMAIL_FROM: 'The Clarity Project <no-reply@theclarityproject.co.uk>', ZOOM_ACCOUNT_ID: 'a', ZOOM_CLIENT_ID: 'b', ZOOM_CLIENT_SECRET: 'c',
  ...(withGoogle ? { GOOGLE_CALENDAR_CLIENT_ID: 'id', GOOGLE_CALENDAR_CLIENT_SECRET: 's' } : {}),
});

/**
 * One notices round, as /api/session-notice: { sessions, invites }. `google`: the coach's Google Calendar stood in as
 * connected (the session notices make an event with the guests); otherwise an .ics goes with each email.
 */
export async function noticesOnStandIn({ base, serviceKey, google: withGoogle = false, origin = 'https://portal.theclarityproject.co.uk' }) {
  const server = createClient(base, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const env = standInEnv({ google: withGoogle });
  const send = async (_env, m) => {
    const { subject, text } = renderEmail(m.doc);
    const files = (m.files || []).map((f) => ({ filename: f.filename, text: Buffer.from(String(f.content || ''), 'base64').toString('utf8') }));
    writeFileSync(SENT_FILE, JSON.stringify([...readSent(), { to: m.to, subject, text, fromName: m.fromName || null, replyTo: m.replyTo || null, files, at: new Date().toISOString() }], null, 1));
    return 'sent';
  };
  const sessions = await sessionNotices({ server, env, fetcher, send, origin }).run({ limit: 50 });
  const invites = await inviteNotices({ server, env, send, origin }).run({ limit: 50 });
  // The stand-in Google's events, with their guests (a poll's call: one event with everyone asked).
  const googleEvents = standInGoogle().map((e) => ({ id: e.id, summary: e.summary, start: e.start, attendees: (e.attendees || []).map((a) => a.email), sendUpdates: e.sendUpdates || null }));
  return { sessions, invites, googleEvents };
}

// A coaching session's calendar invite and its cancellation, as an .ics attached to the portal's own emails (Claude's
// call, 1 Dec: "If the portal sent the calendar invite, it also sends the calendar's own cancellation, so the event goes
// from the client's calendar"). One UID per session, so a move updates the same event and a cancel removes it; the
// sequence only ever rises (seconds since 2026), as calendars expect.

const stamp = (d) => new Date(d).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
const esc = (s) => String(s ?? '').replace(/\\/g, '\\\\').replace(/\r?\n/g, '\\n').replace(/([,;])/g, '\\$1');
const fold = (line) => { const out = []; let rest = line; while (rest.length > 73) { out.push(rest.slice(0, 73)); rest = ` ${rest.slice(73)}`; } out.push(rest); return out.join('\r\n'); };
const mailto = (email) => (/^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/.test(String(email || '')) ? `mailto:${String(email).toLowerCase()}` : null);

/** The invite's sequence at a moment: whole seconds since 1 Jan 2026, so a later change is always a higher number. */
export const sequenceAt = (when = new Date()) => Math.max(0, Math.floor((new Date(when).getTime() - Date.UTC(2026, 0, 1)) / 1000));

/**
 * @param {object} o
 * @param {'REQUEST'|'CANCEL'} o.method
 * @param {string} o.uid        the session's id
 * @param {string|Date} o.startsAt, o.endsAt
 * @param {string} o.title      "Coaching session with Tim"
 * @param {{ name?: string, email: string }} o.organizer  the coach
 * @param {{ name?: string, email: string }} o.attendee   the client
 */
export function sessionIcs({ method, uid, startsAt, endsAt, title, organizer, attendee, location = '', description = '', now = new Date() }) {
  if (!['REQUEST', 'CANCEL'].includes(method)) throw new Error('An invite is sent or cancelled.');
  const org = mailto(organizer?.email);
  const who = mailto(attendee?.email);
  if (!org || !who) throw new Error('An invite needs the coach’s and the client’s email addresses.');
  return `${[
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//The Clarity Project//The Clarity Portal//EN', 'CALSCALE:GREGORIAN', `METHOD:${method}`, 'BEGIN:VEVENT',
    `UID:${String(uid).replace(/[^A-Za-z0-9-]/g, '')}@theclarityportal`, `SEQUENCE:${sequenceAt(now)}`, `DTSTAMP:${stamp(now)}`,
    `DTSTART:${stamp(startsAt)}`, `DTEND:${stamp(endsAt)}`, `SUMMARY:${esc(title)}`,
    `ORGANIZER;CN=${esc(organizer?.name || 'Your coach')}:${org}`,
    `ATTENDEE;CN=${esc(attendee?.name || '')};ROLE=REQ-PARTICIPANT;PARTSTAT=${method === 'CANCEL' ? 'DECLINED' : 'NEEDS-ACTION'};RSVP=FALSE:${who}`,
    location ? `LOCATION:${esc(location)}` : null, description ? `DESCRIPTION:${esc(description)}` : null,
    `STATUS:${method === 'CANCEL' ? 'CANCELLED' : 'CONFIRMED'}`, 'END:VEVENT', 'END:VCALENDAR',
  ].filter(Boolean).map(fold).join('\r\n')}\r\n`;
}

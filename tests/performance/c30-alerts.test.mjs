// Cycle 30, alerts (sweep slice 0's coach-side bugs, BUILD-LIST B340 to B347 but B344). Lasting checks:
//   B341, B342  the coach portal's booking toast and 10-minute reminder read the coach's own zone, never the device's
//               (time-zones.md rule 12), even while the shown zone isn't set; the shown zone is never cleared between
//               two zones; under 1024px the next-call bar sticks under the header (a toast making room never hides it)
//   B347        Home's Upcoming reads every row in the reader's own 12 or 24 hours, a flight from another place too
//   B343        a lead's Book a call never picks a client by name
//   B340        a single-use link made from a lead carries the lead's id (184), and is saved without it before 184
//   B345        an invited coach who has set a password isn't "not set up yet" and isn't offered the invite again
//   B346        (not changed: NEXT.md 8 Dec 19:24 h7) a new one-off cost starts in the last group used, unpicked at first
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { whenWords } from '../../src/lib/coach/day.js';
import { clockOfInstant, setShownZone } from '../../src/lib/time/index.js';
import { homeUpcoming } from '../../src/lib/performance/homeCards.js';
import { bookClientOf, newLink } from '../../src/lib/coach/calendar.js';
import { invitePending, inviteStateWords } from '../../src/lib/coach/model.js';
import { lastOneOffGroup } from '../../src/lib/finance/outgoings.js';

const read = (f) => readFileSync(new URL(`../../${f}`, import.meta.url), 'utf8');

test('B341, B342: the toasts\' words read the coach\'s zone given, whatever zone is shown (a Tokyo device, a London coach)', () => {
  const at = '2026-12-09T14:30:00Z'; // 14:30 in London, 23:30 in Tokyo
  setShownZone('Asia/Tokyo'); // as the device's own, or nothing set at all
  try {
    assert.equal(clockOfInstant(new Date(at), 'Europe/London'), '14:30');
    assert.equal(whenWords(at, '2026-12-09', 'Europe/London'), 'Today, 14:30');
    assert.equal(whenWords('2026-12-21T12:00:00Z', '2026-12-09', 'Europe/London'), 'Mon 21 Dec, 12:00');
    // And the shown zone still answers with none given (every page that draws).
    assert.equal(whenWords(at, '2026-12-09'), 'Today, 23:30');
  } finally { setShownZone(null); }
});

test('B341, B342: CoachApp hands the coach\'s zone to both toasts and never clears the shown zone between two zones', () => {
  const src = read('src/pages/coach/CoachApp.jsx');
  assert.match(src, /callWhen\(at, todayKey, zone\)/, 'AlertToasts passes its zone to the booking words');
  assert.match(src, /clockOfInstant\(new Date\(c\.startsAt\), zone\)/, 'CallReminders reads the coach\'s zone');
  assert.match(src, /function CallReminders\(\{ calls, now \}\) \{\n  const \{ settings, whole \} = useCoachPortal\(\);\n[^\n]*\n  const zone = coachZoneOf\(settings, deviceZone\(\)\);/, 'CallReminders works the zone out from Settings');
  assert.match(src, /const zoneKnown = whole \|\| isZone\(settings\?\.time_zone\);/, 'the reminder waits for Settings\' zone');
  assert.match(src, /if \(!zoneKnown\) return;/);
  assert.doesNotMatch(src, /setShownZone\(coachZone\); return \(\) => \{ setShownZone\(null\); \}; \}, \[coachZone\]\)/, 'no null between two zones');
  assert.match(src, /useEffect\(\(\) => \(\) => \{ setShownZone\(null\); \}, \[\]\)/, 'cleared only when the portal closes');
  const css = read('src/pages/coach/coach.css');
  assert.match(css, /@media \(max-width: 1023px\) \{\n {2}\.ui-root \.ds-frame-main > \.cc-callbar \{ position: sticky; top: var\(--cc-callbar-top, 0px\);/, 'the bar sticks under the header on a phone');
});

test('B347: Upcoming reads a flight in the reader\'s own 12 or 24 hours, as every other row', () => {
  const today = '2026-12-09';
  const plans = [{ id: 't', flightOut: { from: { city: 'New York', zone: 'America/New_York' }, to: { city: 'Manchester', zone: 'Europe/London' }, leaves: '2026-12-23T17:30' } }];
  const sessions = [{ session_id: 's1', starts_at: '2026-12-10T09:00:00Z', coach_first_name: 'Rowan' }];
  const uk = homeUpcoming({ today, zone: 'Europe/London', sessions, travelPlans: plans });
  assert.equal(uk.find((r) => r.name === 'Flight to Manchester')?.value, 'Wed 23 Dec, 17:30', 'a UK reader: 24 hours, on New York\'s own clock');
  assert.match(uk.find((r) => r.key === 'session:s1')?.value || '', /, 09:00$/);
  const us = homeUpcoming({ today, zone: 'America/Chicago', sessions, travelPlans: [{ id: 'u', flightOut: { from: { city: 'London', zone: 'Europe/London' }, to: { city: 'Chicago', zone: 'America/Chicago' }, leaves: '2026-12-23T09:05' } }] });
  assert.equal(us.find((r) => r.name === 'Flight to Chicago')?.value, 'Wed 23 Dec, 9:05 am', 'a Chicago reader: 12 hours, on London\'s own clock');
  assert.match(us.find((r) => r.key === 'session:s1')?.value || '', /, 3:00 am$/);
  // No zone on the flight: its own clock, still in the reader's hours.
  const bare = homeUpcoming({ today, zone: 'America/Chicago', travelPlans: [{ id: 'b', flightOut: { from: { city: 'Somewhere' }, to: { city: 'Elsewhere' }, leaves: '2026-12-23T17:30' } }] });
  assert.equal(bare.find((r) => r.name === 'Flight to Elsewhere')?.value, 'Wed 23 Dec, 5:30 pm');
});

test('B343: a lead\'s Book a call never picks a client by name; a typed title only when one client has it', () => {
  const clients = [{ id: 'c1', name: 'Nathan Cole' }, { id: 'c2', name: 'Priya Shah' }, { id: 'c3', name: 'Priya Shah' }];
  assert.equal(bookClientOf({ title: 'Nathan Cole', kind: 'chemistry', email: 'n@example.invalid', leadId: 'l1' }, clients), null);
  assert.equal(bookClientOf({ clientId: 'c2' }, clients)?.id, 'c2');
  assert.equal(bookClientOf({ title: 'nathan cole ' }, clients)?.id, 'c1');
  assert.equal(bookClientOf({ title: 'Priya Shah' }, clients), null, 'two clients share the name: none picked');
  assert.equal(bookClientOf(null, clients), null);
  const lead = read('src/pages/coach/LeadPage.jsx');
  assert.match(lead, /navigate\('\/coach\/calendar\/book', \{ state: \{ title: bookName, kind: 'chemistry', email: lead\.email \|\| '', leadId: lead\.id \} \}\)/);
  assert.match(read('src/pages/coach/BookCall.jsx'), /const client = bookClientOf\(start, data\.clients\);/);
});

test('B340: a single-use link from a lead carries the lead\'s id, and never a lead_id otherwise', () => {
  const base = { id: 'k', key: 'kk', coachId: 'c', purpose: 'Discovery call', forName: 'Mateo Test' };
  assert.equal(newLink({ ...base, leadId: 'lead-2' }).lead_id, 'lead-2');
  assert.equal('lead_id' in newLink(base), false, 'no column 184 adds unless there is a lead');
  const lead = read('src/pages/coach/LeadPage.jsx');
  assert.match(lead, /purpose: 'discovery', leadId: lead\.id/);
  const book = read('src/pages/coach/BookCall.jsx');
  assert.match(book, /async function saveLink\(userId, link\)/);
  assert.match(book, /PGRST204\|42703/, 'saved without the lead before 184');
  const sql = read('supabase/migrations/184_lead_link_by_id.sql');
  assert.match(sql, /where l\.id = \(t ->> 'lead_id'\)::uuid and l\.coach_id = v_coach/);
  assert.match(sql, /select public\.record_migration\(184, '184_lead_link_by_id'\);\s*$/);
});

test('B345: a coach with a password and no authenticator is neither "not set up yet" nor offered the invite again', () => {
  const day = (at) => String(at).slice(0, 10);
  const invited = { invited_at: '2026-12-07T10:00:00Z', set_up_at: null, agreed_at: null };
  assert.equal(inviteStateWords(invited, day, '2026-12-09'), 'Invited Mon 7 Dec, not set up yet');
  assert.equal(invitePending(invited), true);
  const password = { ...invited, agreed_at: '2026-12-08T11:00:00Z' };
  assert.equal(inviteStateWords(password, day, '2026-12-09'), 'Password set Tue 8 Dec. Authenticator not on yet.'); // NEXT.md 10 Dec 00:22, answer 11
  assert.equal(invitePending(password), false);
  const done = { ...password, set_up_at: '2026-12-08T12:00:00Z' };
  assert.equal(inviteStateWords(done, day, '2026-12-09'), 'Set up Tue 8 Dec');
  assert.equal(invitePending(done), false);
});

test('B346 (kept, NEXT.md 8 Dec 19:24 h7): the first one-off cost starts unpicked, a later one in the last group used', () => {
  assert.equal(lastOneOffGroup([]), '');
  assert.equal(lastOneOffGroup([{ every: 'month', group_name: 'Software' }]), '', 'a recurring outgoing never picks it');
  assert.equal(lastOneOffGroup([{ every: 'once', group_name: 'Training and supervision', created_at: '2026-12-01' }]), 'Training and supervision');
});

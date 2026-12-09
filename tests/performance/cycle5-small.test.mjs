// Cycle 5's small bugs (helper h6-small, 8 Dec 2026): B54 an invite says Sent only once its email went (123), B56
// Settings › Notifications' slips, B61 a guest link that was only made is never "Sent", B28 the device's Zoom and Google
// stand-ins leave the server's calls alone as the real ones do. B57 is tests/performance/data-export-reads.test.mjs,
// B59 tests/performance/place-search.test.mjs, S18's two halves are tests/partner/partner.mjs (FP3: no refused request on a partner's pages) and
// tests/dataExport/data-export.mjs part 7 (FK18: none during Download my data).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { INVITE_DIDNT_GO, inviteDidntGo, inviteLinkWords, inviteRow, inviteWent } from '../../src/lib/coach/inviteLink.js';
import { gettingStarted } from '../../src/lib/coach/model.js';
import { guestLinkState, healthCheckState } from '../../src/lib/coach/guestLinkWords.js';
import { settingsSectionLine } from '../../src/content/pageLines/coach.js';
import { zoomOnce } from '../../src/lib/coach/connect/sync.js';

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');
const zone = 'Europe/London';
const now = new Date('2026-12-08T12:00:00Z');
const base = { id: 'p1', email: 'amelia.thorne@example.com', name: 'Amelia Thorne' };

test('B54: pressed but not emailed reads "The invite email didn’t go." with Send the invite, never Sent', () => {
  const pressed = { ...base, invited_at: '2026-12-08 09:00:00', invite_emailed_at: null };
  assert.equal(inviteWent(pressed), false);
  assert.equal(inviteDidntGo(pressed), true);
  assert.deepEqual(inviteRow(pressed, { zone, now }), { state: null, good: false, small: INVITE_DIDNT_GO, action: 'send' });
  assert.equal(inviteLinkWords(pressed, { zone, now }), null);
  assert.equal(gettingStarted(pressed).rows.find((r) => r.key === 'invited').done, false);
});

test('B54: once the server says it went, Sent with the day, the link’s end and Send it again', () => {
  const went = { ...base, invited_at: '2026-12-08 09:00:00', invite_emailed_at: '2026-12-08 09:00:02' };
  assert.equal(inviteWent(went), true);
  const r = inviteRow(went, { zone, now });
  assert.equal(r.state, 'Sent Tue 8 Dec');
  assert.equal(r.action, 'again');
  assert.equal(gettingStarted(went).rows.find((x) => x.key === 'invited').done, true);
});

test('B54: a newer press whose email didn’t go is said, though an older one went (its link has ended)', () => {
  const again = { ...base, invited_at: '2026-12-08 11:00:00', invite_emailed_at: '2026-12-01 09:00:02' };
  assert.equal(inviteWent(again), false);
  assert.equal(inviteRow(again, { zone, now }).small, INVITE_DIDNT_GO);
});

test('B54: before 123 (no invite_emailed_at at all) a press still reads as sent, as before; joined is always Sent', () => {
  assert.equal(inviteRow({ ...base, invited_at: '2026-12-08 09:00:00' }, { zone, now }).state, 'Sent Tue 8 Dec');
  assert.equal(inviteRow({ ...base, invited_at: '2026-12-08 09:00:00', invite_emailed_at: null, user_id: 'u' }, { zone, now }).state, 'Sent Tue 8 Dec');
  assert.equal(inviteRow({ ...base }, { zone, now }).small, 'Not sent yet');
});

test('B54: the server marks the invite only after the email went; no page ever saves the mark', () => {
  const route = read('api/_routes/coach-send.js');
  const send = route.slice(route.indexOf('async function sendInvite'), route.indexOf('// ---------------------------------------------------------------- a workshop'));
  assert.ok(send.indexOf("rpc('client_invite_emailed'") > send.indexOf('if (!went) return reply'), 'marked after the provider said yes');
  assert.match(read('src/lib/coach/store.js'), /client_profiles: \['user_id', 'account_deleted_at', 'invite_emailed_at'(, '[a-z_]+')*\]/);
  // The row is read again after the server has answered, so the page says what is true.
  const actions = read('src/lib/coach/actions.js');
  const invite = actions.slice(actions.indexOf('export async function inviteClient'), actions.indexOf('/** What the coach reads after pressing Send the follow-up'));
  assert.ok(invite.indexOf('loadCoach') > invite.indexOf("coachSend({ kind: 'invite'"));
  const mig = read('supabase/migrations/123_invite_emailed.sql');
  assert.match(mig, /select public\.record_migration\(123, '123_invite_emailed'\);\s*$/);
  assert.match(read('supabase/MIGRATION_LOG.md'), /123_invite_emailed/);
  assert.match(read('docs/rules/go-live.md'), /123_invite_emailed/);
});

test('B61: a guest link the Portal only made reads "Link made …", never "Sent"', () => {
  const link = { created_at: '2026-12-08 09:00:00', expires_at: '2027-03-08 09:00:00' };
  assert.equal(guestLinkState(link, { zone, now }), 'Link made Tue 8 Dec. Not opened yet.');
  assert.equal(healthCheckState({ created_at: '2026-12-08 09:00:00', status: 'not_started' }, { zone }), 'Link made Tue 8 Dec. Not opened yet.');
  assert.doesNotMatch(read('src/lib/coach/guestLinkWords.js'), /`Sent \$\{when/);
});

test('B56: Notifications has its own page line, picked quiet hours, and no empty first row on a phone', () => {
  assert.equal(settingsSectionLine('Notifications'), 'Choose what the bell tells you about, and when it stays quiet.');
  assert.notEqual(settingsSectionLine('Notifications'), 'Your notifications settings are here.');
  const settings = read('src/pages/coach/Settings.jsx');
  const notif = settings.slice(settings.indexOf('function Notifications()'), settings.indexOf('// ---------------------------------------------------------------- the calendar'));
  assert.match(notif, /editor=\{quietEditor\}/);
  assert.doesNotMatch(notif, /textEditor|placeholder: '21:00 to 07:00'/, 'quiet hours are picked, never typed (rule 2)');
  assert.match(settings, /<TimePick label=\{QUIET_WORDS\.from\}/);
  assert.match(read('src/pages/coach/coach.css'), /\.cc-setpane\.ds-card > \.ds-switchrow:first-child:not\(#_\) \{ border-top: 0; padding-top: 0; \}/);
});

test('B28: the device’s stand-ins leave the calls the server tells about alone, as the real Google and Zoom do', async () => {
  const sync = read('src/pages/coach/calSync.jsx');
  assert.doesNotMatch(sync, /owns: w\.realGoogle \|\| w\.realZoom \? owns/);
  assert.doesNotMatch(sync, /owns: w\.realZoom \? owns/);
  assert.match(sync, /calendarOf: \(event\) => calendarOfEvent\(event, calendars\), owns \}\)/);
  assert.match(sync, /sent: meta\.zoomSent, owns \}\)/);
  // A stand-in Zoom asked to make meetings: the server's call is left alone, another call still gets its meeting.
  const made = [];
  const zoom = { real: false, createMeeting: async (m) => { made.push(m.topic); return { id: `m${made.length}`, joinUrl: `https://zoom.us/j/${made.length}` }; }, updateMeeting: async () => {}, deleteMeeting: async () => {} };
  const call = { id: 'a', kind: 'client_call', title: 'Amelia Thorne', starts_at: '2026-12-10T10:00:00Z', ends_at: '2026-12-10T11:00:00Z', place_kind: 'zoom', time_zone: zone };
  const other = { ...call, id: 'b', title: 'Team sync' };
  const res = await zoomOnce({ zoom, items: [call, other], owns: (i) => i.id === 'a' });
  assert.ok(!made.includes('Amelia Thorne'), 'no meeting of its own for the server’s call');
  assert.ok(res.save.every(([, row]) => row.id !== 'a'), 'the server’s call is never written back');
});

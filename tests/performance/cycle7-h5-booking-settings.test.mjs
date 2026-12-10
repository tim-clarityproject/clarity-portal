// Cycle 7, h5: the coach's booking, settings and Today bugs from sweep slice 1 (B110 to B119, B123). Invented names only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as cal from '../../src/lib/coach/calendar.js';
import { narrowOptions } from '../../src/components/design/narrowOptions.js';
import { memberChoices, membersToAdd, MEMBER_WORDS, NEW_MEMBER } from '../../src/lib/coach/groupMembers.js';
import { eventTitle, inTitle } from '../../src/lib/coach/events.js';
import { CHOICE_WORDS, choiceRows, choicesToSave } from '../../src/lib/coach/fieldChoices.js';
import { PEOPLE } from '../../src/content/pageLines/coach.js';

const src = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');

test('B110: every booking number is picked from a short list inside 051’s bounds, and a saved value outside it is kept', () => {
  const bounds = Object.fromEntries([...cal.BOOKING_LIMIT_ROWS, ...cal.CALL_TYPE_ROWS].map((r) => [r.key, r]));
  for (const [key, list] of Object.entries(cal.LIMIT_CHOICES)) {
    const b = bounds[key];
    assert.ok(b, `${key} has bounds`);
    for (const n of list) assert.ok(n >= b.min && n <= b.max, `${key} ${n} is inside ${b.min} to ${b.max}`);
    assert.ok(list.length <= 12, `${key} is a short list`);
  }
  // 24 to 48 hours is one pick, never 24 presses.
  const notice = cal.limitOptions('notice', 24);
  assert.ok(notice.some((o) => o.value === '48' && o.label === '48 hours'));
  assert.equal(notice.find((o) => o.value === '168').label, '1 week');
  assert.equal(notice.find((o) => o.value === '72').label, '3 days');
  assert.equal(notice.find((o) => o.value === '0').label, 'No notice');
  // The sweep's own 27 hours stays where it falls.
  const odd = cal.limitOptions('notice', 27).map((o) => o.value);
  assert.ok(odd.includes('27') && odd.indexOf('27') === odd.indexOf('24') + 1);
  assert.equal(cal.limitWords('gap', 0), 'No gap');
  assert.equal(cal.limitWords('minutes', 90), '1 hour 30 minutes');
  assert.equal(cal.limitWords('per_day', 1), '1 call');
  // The page no longer draws a counter for these.
  const page = src('src/pages/coach/BookingSettings.jsx');
  assert.doesNotMatch(page, /<Stepper/);
  assert.match(page, /limitOptions\(row\.key/);
  assert.match(page, /limitOptions\(r\.key/);
});

test('B111: the limits say which bookings they hold for', () => {
  const labels = cal.BOOKING_LIMIT_ROWS.map((r) => r.label);
  assert.ok(labels.includes('Notice for a coaching session'));
  assert.ok(labels.includes('Coaching sessions open this far ahead'));
  // Since 10 Dec 09:22 answer 3 (two help lines): one sentence on the page, which bookings each holds for behind its ⓘ.
  const meanings = cal.BOOKING_HELP.limits.explain.terms.flatMap((t) => [].concat(t.meaning)).join(' ');
  assert.match(meanings, /coaching sessions clients book or move/);
  assert.match(meanings, /Each booking page below has its own/);
  assert.match(src('src/pages/coach/BookingSettings.jsx'), /<Help part="limits" \/>/);
});

test('B112: past the cut-off the coach’s email is a way to reach them, with the session in the message', () => {
  assert.equal(cal.cutoffEmailWords('Rowan'), 'Email Rowan');
  assert.equal(cal.cutoffEmailWords(null), 'Email your coach');
  const to = cal.cutoffMailto('rowan.ashby-kerr@example.com', 'Rowan', 'Wed 9 Dec, 14:00');
  assert.match(to, /^mailto:rowan\.ashby-kerr@example\.com\?subject=My%20coaching%20session&body=/);
  assert.match(decodeURIComponent(to), /Hi Rowan, I need to change my session on Wed 9 Dec, 14:00/);
  assert.equal(cal.cutoffMailto('', 'Rowan', 'x'), null);
  assert.equal(cal.cutoffMailto('not an email', 'Rowan', 'x'), null);
  const page = src('src/pages/coaching/CoachingSessions.jsx');
  assert.match(page, /loadMyCoachEmail/);
  assert.match(page, /data-cutoff-email/);
  assert.match(src('supabase/migrations/142_my_coach_email.sql'), /record_migration\(142, '142_my_coach_email'\)/);
});

test('B113: the guided close books the final review in one tap and names the client once', () => {
  const page = src('src/pages/coach/ClosePage.jsx');
  assert.match(page, /navigate\('\/coach\/calendar\/book', \{ state: \{ clientId: profile\.id \} \}\)/);
  assert.match(page, /meta=\{\[closeLine\(engagement, todayKey(, planned)?\)\]/); // B373 (cycle 31) adds the planned end
});

test('B114: a long list narrows as letters are typed, accents and case forgiven, Someone else kept last', () => {
  const who = cal.bookWhoChoices({
    clients: [{ id: 'a', name: 'Saoirse Ní Bhraonáin', status: 'active' }, { id: 'b', name: 'Ava Lindqvist', status: 'active' }, { id: 'c', name: 'Tobias Wrenfield-Achebe', status: 'active' }],
    groups: [{ id: 'g', name: 'Harbour Rowing leadership squad' }],
  });
  assert.deepEqual(narrowOptions(who, 'ni bhra').map((o) => o.label), ['Saoirse Ní Bhraonáin', 'Someone else']);
  assert.deepEqual(narrowOptions(who, 'AVA').map((o) => o.label), ['Ava Lindqvist', 'Someone else']);
  assert.deepEqual(narrowOptions(who, 'rowing squad').map((o) => o.label), ['Harbour Rowing leadership squad', 'Someone else'], 'every typed word, in any order of the name');
  assert.deepEqual(narrowOptions([{ value: 'x', label: 'Kestrel', hint: 'Group' }], 'group').map((o) => o.value), ['x'], 'an option’s grey line is searched too');
  assert.deepEqual(narrowOptions(who, 'zz').map((o) => o.label), ['Someone else']);
  assert.equal(narrowOptions(who, '').length, who.length);
  // Every long people picker on the coach side searches.
  for (const [file, words] of [['src/pages/coach/BookCall.jsx', 'Search clients and groups'], ['src/pages/coach/todoParts.jsx', 'Search clients and leads'],
    ['src/pages/coach/Todos.jsx', 'Search clients'], ['src/pages/coach/TodoListPage.jsx', 'Search clients'], ['src/pages/coach/Settings.jsx', 'Search clients']]) {
    assert.ok(src(file).includes(`search="${words}"`), `${file} searches`);
  }
  assert.match(src('src/components/design/Dropdown.jsx'), /narrowOptions\(options, query\)/);
});

test('B115: Add members opens on the clients, takes several at once and keeps Someone new last', () => {
  const free = [{ id: 'n', name: 'Nina Castellane', email: 'nina@example.com' }, { id: 'm', name: 'Marcus Oyelowo-Brandt', email: 'marcus@example.com' }, { id: 'e', name: 'Elena Prześlak', email: null }];
  const all = memberChoices(free, '');
  assert.deepEqual(all.map((o) => o.label), ['Elena Prześlak', 'Marcus Oyelowo-Brandt', 'Nina Castellane', MEMBER_WORDS.someoneNew]);
  assert.deepEqual(memberChoices(free, 'przes').map((o) => o.value), ['e', NEW_MEMBER]);
  assert.deepEqual(memberChoices(free, 'przes', ['n']).map((o) => o.value), ['e', 'n', NEW_MEMBER], 'a ticked client stays in view');
  let i = 0; const newId = () => `id${++i}`;
  const three = membersToAdd({ picked: ['n', 'm', 'e'], counts: 'own', clients: free, members: [], groupId: 'g', newId });
  assert.equal(three.problem, null);
  assert.deepEqual(three.rows.map((r) => [r.profile_id, r.counts_against, r.group_id]), [['n', 'own', 'g'], ['m', 'own', 'g'], ['e', 'own', 'g']]);
  assert.equal(MEMBER_WORDS.button(3), 'Add 3 members');
  assert.equal(MEMBER_WORDS.button(1), 'Add member');
  assert.equal(membersToAdd({ picked: [], clients: free, groupId: 'g', newId }).problem, MEMBER_WORDS.pick);
  const someone = membersToAdd({ picked: [NEW_MEMBER, 'n'], name: '  Priya  Ramaswamy ', email: 'Priya@Example.com', clients: free, members: [], groupId: 'g', newId });
  assert.deepEqual(someone.rows.map((r) => [r.name, r.email, r.profile_id, r.counts_against]), [['Nina Castellane', 'nina@example.com', 'n', 'group'], ['Priya Ramaswamy', 'priya@example.com', null, 'group']]);
  assert.equal(membersToAdd({ picked: [NEW_MEMBER], name: '', clients: free, groupId: 'g', newId }).problem, MEMBER_WORDS.name);
  assert.equal(membersToAdd({ picked: [NEW_MEMBER], name: 'Priya', email: 'nope', clients: free, groupId: 'g', newId }).problem, MEMBER_WORDS.email);
  assert.equal(membersToAdd({ picked: ['n'], clients: free, members: [{ profile_id: 'n' }], groupId: 'g', newId }).problem, 'Nina Castellane is already in this group.');
  assert.doesNotMatch(src('src/pages/coach/GroupPage.jsx'), /Someone who isn’t a client' \}, \.\.\./);
});

test('B116: a booking alert says what was booked, with its article, and when', () => {
  const when = (at) => inTitle(at === '2026-12-11T09:30:00Z' ? 'Fri 11 Dec, 09:30' : 'Tomorrow, 10:00');
  const n = { kind: 'booking', item_kind: 'booking', item_id: 'b1', title: 'Saoirse Ní Bhraonáin booked Discovery call' };
  assert.equal(eventTitle(n, { bookings: [{ id: 'b1', starts_at: '2026-12-11T09:30:00Z' }], when }), 'Saoirse Ní Bhraonáin booked a Discovery call for Fri 11 Dec, 09:30');
  assert.equal(eventTitle(n, { bookings: [], when }), 'Saoirse Ní Bhraonáin booked a Discovery call', 'no booking on the device yet: the article only');
  assert.equal(eventTitle({ ...n, title: 'Ivo booked Onboarding call' }, { when }), 'Ivo booked an Onboarding call');
  const s = { kind: 'booking', item_kind: 'session', item_id: 's1', title: 'Ava Lindqvist booked a session' };
  assert.equal(eventTitle(s, { sessions: [{ id: 's1', starts_at: '2026-12-09T10:00:00Z' }], when }), 'Ava Lindqvist booked a session for tomorrow, 10:00');
  assert.equal(eventTitle({ kind: 'booking', title: 'Ava Lindqvist moved a session' }, { when }), 'Ava Lindqvist moved their session', 'B370: no booking on the device: no time');
  assert.equal(eventTitle({ kind: 'paid', title: 'Harbour Rowing settled invoice CLARITY-0142' }, { when }), 'Harbour Rowing settled invoice CLARITY-0142');
  assert.match(src('src/pages/coach/EventsCard.jsx'), /eventTitle\(n, \{ bookings, sessions, callTypes/);
  assert.match(src('src/pages/coach/CoachApp.jsx'), /eventTitle\(n, \{ bookings, sessions, callTypes/);
});

test('B117: an associate’s empty Clients names who passes clients to her', () => {
  assert.equal(PEOPLE.noClientsAssociate('Rowan'), 'Your clients will appear here once Rowan passes one to you, or you add one.');
  assert.equal(PEOPLE.noClientsAssociate(undefined), 'Your clients will appear here once the practice passes one to you, or you add one.');
  assert.match(src('src/pages/coach/Clients.jsx'), /PEOPLE\.noClientsAssociate\(/);
});

test('B119: a Choice field’s options are rows, one box each, and save as they show', () => {
  assert.deepEqual(choiceRows({ optionsText: '' }), ['', ''], 'a new list starts with two rows');
  assert.deepEqual(choiceRows({ optionsText: 'Rowing\nRugby\nMotor racing' }), ['Rowing', 'Rugby', 'Motor racing'], 'an older field opens as rows');
  assert.deepEqual(choiceRows({ choices: ['Rowing'], optionsText: 'x\ny' }), ['Rowing']);
  assert.deepEqual(choicesToSave(['Rowing ', '', 'Rugby', 'Sales, marketing and growth']), { options: ['Rowing', 'Rugby', 'Sales, marketing and growth'], problem: null }, 'a comma stays inside its row');
  assert.equal(choicesToSave(['Rowing', '']).problem, CHOICE_WORDS.tooFew);
  assert.equal(choicesToSave(['Rowing', 'rowing']).problem, '“rowing” is there twice. Take one away to carry on.');
  const page = src('src/pages/coach/Settings.jsx');
  assert.doesNotMatch(page, /one on each line/);
  assert.match(page, /CHOICE_WORDS\.add/);
});

test('B123: the associate’s This week has no leads row and never repeats its own name', () => {
  assert.match(src('src/pages/coach/todayParts.jsx'), /\{cap\.spokenShort\}/);
  assert.match(src('src/pages/coach/todayParts.jsx'), /\{leads && <Row/);
  assert.match(src('src/pages/coach/Today.jsx'), /leads=\{isOwner\}/);
});

// Fathom (cycle 28; NEXT.md 9 Dec 17:22, "Answers to cycle 26's For Claude list" item 8):
//   - the line about who was on the call (the waiting row and "Which client was it?") never lists the coach's own names
//     or addresses (the bug);
//   - every address of the coach's counts as theirs: "Email clients see", the sign-in, each Google calendar's address;
//   - only the visible "Remember dan@… for Dan?" saves an email: 168's _fathom_remember keeps the title's pattern only,
//     and the coach's own addresses are refused and taken out (the database half: supabase/168_…_test.sql).
// Test people: Rowan Ashby-Kerr (c01, London) and Joaquín Ferrer (c04, Chicago), invented clients.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { coachAddresses, inviteesLine, rememberOffer } from '../../src/lib/coach/fathomMatch.js';

const ROWAN = { emails: ['hello.rowan@example.invalid', 'rowan@example.invalid', 'rowan.calendar@example.invalid'], firstName: 'Rowan', fullName: 'Dr Rowan Ashby-Kerr' };
const clients = [{ id: 'dan', name: 'Dan Merrow', email: 'dan@example.invalid' }, { id: 'rowanb', name: 'Rowan Blake', email: 'rowan.blake@example.invalid' }];
const call = (invitees) => ({ id: 'r1', title: 'Dan & Rowan - Performance Call 4', starts_at: '2026-12-08T16:24:00Z', invitees, status: 'waiting' });

test('every address of the coach\'s: "Email clients see", the sign-in and the Google calendars, lower case, once', () => {
  assert.deepEqual(coachAddresses({ coach: { email: 'Hello.Rowan@example.invalid' }, signInEmail: 'rowan@example.invalid',
    googleCalendars: [{ google_id: 'rowan.calendar@example.invalid' }, { google_id: 'en.uk#holiday@group.v.calendar.google.com' }, { google_id: 'not an address' }, { google_id: 'ROWAN@example.invalid' }] }),
  ['hello.rowan@example.invalid', 'rowan@example.invalid', 'rowan.calendar@example.invalid', 'en.uk#holiday@group.v.calendar.google.com']);
  assert.deepEqual(coachAddresses({}), []);
});

test('who was on the call never lists the coach\'s own names or addresses', () => {
  // Tim's real shape (invented names): "Dan, Dr, Tim" read "Dan" only.
  assert.equal(inviteesLine(call([
    { name: 'Dan', email: 'dan.home@example.invalid' },
    { name: 'Dr', email: 'dr.rowan.office@example.invalid' },
    { name: 'Rowan', email: 'rowan@example.invalid' },
  ]), ROWAN, { clients }), 'Dan');
  // The coach's calendar address with no name, the full name with the title, the sign-in in capitals.
  assert.equal(inviteesLine(call([
    { name: '', email: 'rowan.calendar@example.invalid' },
    { name: 'Dr Rowan Ashby-Kerr', email: 'r.ashby@other.invalid' },
    { name: '', email: 'ROWAN@example.invalid' },
    { name: 'Priya Nair', email: 'priya@example.invalid' },
  ]), ROWAN, { clients }), 'Priya Nair');
  // A client who shares the coach's first name stays: their email is a client's.
  assert.equal(inviteesLine(call([{ name: 'Rowan', email: 'rowan.blake@example.invalid' }, { name: 'Rowan', email: 'rowan@example.invalid' }]), ROWAN, { clients }), 'Rowan');
  // A stranger with no name shows by address; at most three; nothing when only the coach was there.
  assert.equal(inviteesLine(call([{ name: '', email: 'teo@example.invalid' }]), ROWAN, { clients }), 'teo@example.invalid');
  assert.equal(inviteesLine(call([{ name: 'A', email: 'a@x.invalid' }, { name: 'B', email: 'b@x.invalid' }, { name: 'C', email: 'c@x.invalid' }, { name: 'D', email: 'd@x.invalid' }]), ROWAN), 'A, B, C');
  assert.equal(inviteesLine(call([{ name: 'Dr', email: 'dr.rowan.office@example.invalid' }, { name: 'Rowan', email: 'rowan@example.invalid' }]), ROWAN, { clients }), '');
  assert.equal(inviteesLine(null, ROWAN), '');
});

test('Joaquín in Chicago: his calendar\'s address and his accented name are his', () => {
  const JOAQUIN = { emails: coachAddresses({ coach: { email: 'joaquin@example.invalid' }, signInEmail: 'joaquin@example.invalid', googleCalendars: [{ google_id: 'joaquin.cal@example.invalid' }] }), firstName: 'Joaquín', fullName: 'Joaquín Ferrer' };
  assert.equal(inviteesLine(call([
    { name: 'Joaquin Ferrer', email: 'jf@elsewhere.invalid' },
    { name: '', email: 'joaquin.cal@example.invalid' },
    { name: 'Marisol', email: 'marisol.work@example.invalid' },
  ]), JOAQUIN), 'Marisol');
});

test('Remember is never offered for a Google calendar\'s address of the coach\'s', () => {
  const rec = { ...call([{ name: '', email: 'rowan.calendar@example.invalid' }, { name: 'Dan', email: 'dan.home@example.invalid' }]), matched_by: 'coach', status: 'attached' };
  const offer = rememberOffer(rec, clients[0], { clients, coachEmails: ROWAN.emails, coachFirstName: 'Rowan', coachFullName: 'Dr Rowan Ashby-Kerr' });
  assert.equal(offer, 'dan.home@example.invalid');
  const onlyCal = { ...rec, invitees: [{ name: '', email: 'rowan.calendar@example.invalid' }] };
  assert.equal(rememberOffer(onlyCal, clients[0], { clients, coachEmails: ROWAN.emails }), null);
});

test('the page uses them: the line and the offer read every address of the coach\'s', () => {
  const page = readFileSync(new URL('../../src/pages/coach/FathomWaiting.jsx', import.meta.url), 'utf8');
  assert.match(page, /const who = \(r\) => inviteesLine\(/);
  assert.doesNotMatch(page, /\(r\.invitees \|\| \[\]\)\.map\(\(i\) => i\.name \|\| i\.email\)/, 'the old line listed every invitee');
  assert.equal((page.match(/coachAddresses\(\{ coach, signInEmail: user\?\.email, googleCalendars \}\)/g) || []).length, 2);
  assert.doesNotMatch(page, /coachEmails: \[coach\?\.email\]\.filter\(Boolean\)/);
});

test('168: emails are remembered only when the coach says so, and never the coach\'s own', () => {
  const sql = readFileSync(new URL('../../supabase/migrations/168_fathom_remember_only_when_asked.sql', import.meta.url), 'utf8');
  const remember = sql.slice(sql.indexOf('create or replace function public._fathom_remember'), sql.indexOf('revoke all on function public._fathom_remember'));
  assert.doesNotMatch(remember, /'email'/, '_fathom_remember writes no email rule');
  assert.match(remember, /'title'/);
  assert.match(sql, /create trigger fathom_match_rules_not_coach before insert or update on public\.fathom_match_rules/);
  assert.match(sql, /select public\._fathom_forget_coach_own\(null\);/);
  assert.match(sql, /select public\.record_migration\(168, '168_fathom_remember_only_when_asked'\);\s*$/);
});

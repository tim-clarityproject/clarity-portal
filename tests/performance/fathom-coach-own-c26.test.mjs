// Fathom (cycle 26; NEXT.md 9 Dec 10:35 and 10:40 item 3; migration 164): the coach's own invitees never count as the
// client, and the two real shapes from live (invented names) behave as decided: Eddy's (three invitees with emails, "Dr"
// and "Tim" the coach's, "testing" a known client's email) suggests by email only that client; Dan's (no email known,
// title "Dan & Tim - …") suggests Dan by the title only, never chosen for the coach. After Choose client, "Remember
// <email> for Dan?" offers the address Fathom saw. The database half is supabase/164_fathom_extra_emails_test.sql; the
// screens tests/fathom/c26-remember.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { FATHOM_WORDS, fathomSuggestions, isCoachOwn, nameKey, rememberOffer, someoneNew } from '../../src/lib/coach/fathomMatch.js';

const COACH = { emails: ['tim@clarity.invalid'], firstName: 'Tim', fullName: 'Tim Dutton' };
const ctxOf = (extra = {}) => ({ clients, leads: [], coachFirstName: 'Tim', coachFullName: 'Tim Dutton', coachEmails: COACH.emails, ...extra });
const clients = [
  { id: 'dan', name: 'Dan Merrow', email: 'dan@work.invalid' },
  { id: 'eddy', name: 'Eddy Vantroy', email: 'eddy@family.invalid' },
  { id: 'timh', name: 'Tim Hale', email: 'timh@example.invalid' },
];
// The coach's own on Tim's calls: "Dr" (Dr Tim Dutton, another address of his) and "Tim" (his sign-in).
const coachPeople = [{ name: 'Dr Tim Dutton', email: 'tim.dutton@gmail.invalid' }, { name: 'Tim', email: 'tim@clarity.invalid' }];
const eddyShape = { id: 'r-eddy', title: 'Eddy & Tim - Leadership Call 3', starts_at: '2026-12-08T15:06:00Z', invitees: [...coachPeople, { name: 'testing', email: 'eddy@family.invalid' }], status: 'waiting' };
const danShape = { id: 'r-dan', title: 'Dan & Tim - High-Performance Call 6', starts_at: '2026-12-08T16:24:00Z', invitees: [...coachPeople, { name: 'Dan', email: 'dan.m@home.invalid' }], status: 'waiting' };

test('the coach\'s own invitees: any address of theirs, or their name, or a title alone', () => {
  assert.equal(nameKey('Dr Tim Dutton'), 'tim dutton');
  assert.equal(nameKey('Dr.'), '');
  assert.equal(isCoachOwn({ name: 'Dr Tim Dutton', email: 'tim.dutton@gmail.invalid' }, COACH), true);
  assert.equal(isCoachOwn({ name: 'Dr', email: 'x@y.invalid' }, COACH), true);
  assert.equal(isCoachOwn({ name: 'Tim', email: 'tim@clarity.invalid' }, COACH), true);
  assert.equal(isCoachOwn({ name: '', email: 'TIM@clarity.invalid' }, COACH), true, 'his address, whatever the name');
  assert.equal(isCoachOwn({ name: 'testing', email: 'eddy@family.invalid' }, COACH), false);
  // A client also called Tim, by his own email, is never taken for the coach.
  assert.equal(isCoachOwn({ name: 'Tim', email: 'timh@example.invalid' }, COACH, new Set(['timh@example.invalid'])), false);
});

test('Eddy\'s shape: suggested by his email alone (the name "testing" never matters); the coach is never suggested', () => {
  const s = fathomSuggestions(eddyShape, ctxOf());
  assert.equal(s[0].id, 'eddy');
  assert.equal(s[0].why, 'their email is on the call');
  assert.ok(!s.some((x) => x.id === 'timh'), 'the coach\'s "Tim" never suggests Tim Hale');
});

test('Dan\'s shape: no email known, so Dan is only a suggestion by the title, and Someone new is Dan, not the coach', () => {
  const s = fathomSuggestions(danShape, ctxOf());
  assert.equal(s[0]?.id, 'dan');
  assert.match(s[0].why, /^named (in the title|on the call)$/, 'a name: a suggestion only');
  assert.ok(!s.some((x) => x.id === 'timh'));
  assert.deepEqual(someoneNew(danShape, COACH.emails, COACH), { name: 'Dan', email: 'dan.m@home.invalid' }, 'never "Dr" with Tim\'s other address');
});

test('after Choose client: "Remember dan.m@home.invalid for Dan?"; never the coach\'s, another client\'s or one already his', () => {
  const chosen = { ...danShape, status: 'attached', matched_by: 'coach', profile_id: 'dan' };
  const opts = { clients, coachEmails: COACH.emails, coachFirstName: 'Tim', coachFullName: 'Tim Dutton' };
  assert.equal(rememberOffer(chosen, clients[0], opts), 'dan.m@home.invalid');
  assert.equal(FATHOM_WORDS.remember('dan.m@home.invalid', 'Dan'), 'Remember dan.m@home.invalid for Dan?');
  assert.equal(rememberOffer(chosen, { ...clients[0], fathom_emails: ['dan.m@home.invalid'] }, opts), null, 'already remembered');
  assert.equal(rememberOffer({ ...chosen, matched_by: 'email' }, clients[0], opts), null, 'only after the coach chose');
  assert.equal(rememberOffer({ ...chosen, invitees: coachPeople }, clients[0], opts), null, 'only the coach on it: nothing to ask');
  assert.equal(rememberOffer({ ...chosen, invitees: [...coachPeople, { name: 'testing', email: 'eddy@family.invalid' }] }, clients[0], opts), null, 'another client\'s');
});

test('a remembered email is a match by email in the suggestions too', () => {
  const s = fathomSuggestions({ ...danShape, title: 'Weekly catch-up' }, ctxOf({ clients: [{ ...clients[0], fathom_emails: ['dan.m@home.invalid'] }, ...clients.slice(1)] }));
  assert.equal(s[0]?.id, 'dan');
  assert.equal(s[0].why, 'their email is on the call');
});

test('164 keeps the extra emails for matching only and the device never sends them', () => {
  const sql = readFileSync(new URL('../../supabase/migrations/164_fathom_extra_emails.sql', import.meta.url), 'utf8');
  assert.match(sql, /select public\.record_migration\(164, '164_fathom_extra_emails'\);/);
  assert.match(sql, /never to send anything/);
  const store = readFileSync(new URL('../../src/lib/coach/store.js', import.meta.url), 'utf8');
  assert.match(store, /client_profiles: \[[^\]]*'fathom_emails'/);
  // Nothing that sends reads them.
  for (const f of ['../../src/lib/email/emails.js', '../../src/lib/email/template.js']) {
    assert.doesNotMatch(readFileSync(new URL(f, import.meta.url), 'utf8'), /fathom_emails/);
  }
});

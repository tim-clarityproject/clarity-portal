// Cycle 32 (setup helper): B383, agreement emails from the coach's full name (follow-up 14), and NEXT.md 10 Dec 00:22
// answer 11's Agree words: "Its signing link has run out. Make your change, then send it again." and the sponsor
// reminder's subject "Reminder: coaching agreement for {org}" (DocuSign's form). Invented names only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { fakeDb } from './_fakeDb.mjs';

const { agreementSender, agreementsApi, askedFor, SPONSOR_LINK_GONE } = await import('../../api/_routes/coach-agreements.js');
const { sponsorSignReminderEmail, sponsorSignEmail } = await import('../../src/lib/email/agreementEmails.js');

test('B383: the sender is the coach\'s full name, then the agreement\'s coach name, then the first name', () => {
  assert.equal(agreementSender({ full_name: 'Dr Alex  Morgan', display_first_name: 'Alex' }, { coachName: 'Alex' }), 'Dr Alex Morgan');
  assert.equal(agreementSender({ full_name: null, display_first_name: 'Alex' }, { coachName: 'Alex Morgan' }), 'Alex Morgan');
  assert.equal(agreementSender({ full_name: '  ', display_first_name: 'Alex' }, {}), 'Alex');
  assert.equal(agreementSender({}, null), '');
});

test('Agree words: the run-out link line and the sponsor reminder\'s subject', () => {
  assert.equal(SPONSOR_LINK_GONE, 'Its signing link has run out. Make your change, then send it again.');
  const r = sponsorSignReminderEmail({ sponsorFirst: 'Margaret', orgName: 'Harbour Rowing', coachFirst: 'Rowan', link: 'https://example.com/sign/x' });
  assert.equal(r.subject, 'Reminder: coaching agreement for Harbour Rowing');
  // The first email to the sponsor keeps its own subject.
  const first = sponsorSignEmail({ sponsorFirst: 'Margaret', orgName: 'Harbour Rowing', names: ['Sam Reid'], coachFirst: 'Rowan', link: 'https://example.com/sign/x' });
  assert.equal(first.subject, 'Coaching agreement for Harbour Rowing');
});

test('B383: a reminder pressed by a coach whose agreement names only "Rowan" still goes from the full name', async () => {
  const hashOf = (t) => createHash('sha256').update(t).digest('hex');
  const RC = { id: 'c0000000-0000-4000-8000-0000000000c1', user_id: 'u1', display_first_name: 'Rowan', full_name: 'Rowan Ashby-Kerr', email: 'rowan@example.com' };
  const ORG = { id: 'e0000000-0000-4000-8000-0000000000e1', name: 'Harbour Rowing' };
  const AG = { id: 'a0000000-0000-4000-8000-0000000000a2', coach_id: RC.id, profile_id: null, organisation_id: ORG.id, kind: 'sponsor', status: 'sent', current_version: 1 };
  const V = { id: 'd0000000-0000-4000-8000-0000000000d2', coach_id: RC.id, agreement_id: AG.id, version: 1, status: 'sent', client_signed_at: null, sponsor_signed_at: null,
    sent_at: '2026-12-07T10:00:00Z', terms: { kind: 'team', fundedBy: 'Harbour Rowing', coachName: 'Rowan' } };
  const TOKEN = 'd'.repeat(64);
  const db = fakeDb({ agreements: [AG], agreement_versions: [V], agreement_reminders: [], coaches: [RC], coach_settings: [{ coach_id: RC.id, time_zone: 'Europe/London' }],
    organisations: [ORG], client_profiles: [],
    sponsor_sign_links: [{ id: 'f0000000-0000-4000-8000-0000000000f1', coach_id: RC.id, agreement_id: AG.id, version_id: V.id, token_hash: hashOf(TOKEN), token: TOKEN,
      sponsor_name: 'Margaret Hale', sponsor_email: 'margaret.hale@example.com', expires_at: '2027-01-06T10:00:00Z', ended_at: null, created_at: '2026-12-07T10:00:00Z' }] });
  const sent = [];
  const api = agreementsApi({ db, server: db, coach: RC, env: { VERCEL_ENV: 'production', RESEND_API_KEY: 'stood-in', COACH_EMAIL_FROM: 'portal@example.com' },
    now: () => new Date('2026-12-09T21:10:00Z'), send: async (_e, m) => { sent.push(m); return 'sent'; } });
  await api.sendReminder(askedFor({ kind: 'send_sign_reminder', versionId: V.id, reminder: 'sign_3', press: true }));
  assert.equal(sent.length, 1);
  assert.equal(sent[0].fromName, 'Rowan Ashby-Kerr');
  assert.equal(sent[0].doc.subject, 'Reminder: coaching agreement for Harbour Rowing');
});

test('c27-agree\'s cause: a per-session agreement with no price yet says so on the check, never "C$0/session"', async () => {
  const { feeLine } = await import('../../src/lib/agreements/questions.js');
  const { checkTerms } = await import('../../src/lib/agreements/terms.js');
  const t = { kind: 'retainer', currency: 'CAD', coaching: 'Coaching, session by session', startsOn: '2026-12-14', retainer: { perSession: true, invoice: 'delivered', feeMinor: null, sessions: 'Sessions of 60 minutes' } };
  assert.equal(feeLine(t, 'Hannah'), 'No session price yet, invoiced after each session');
  assert.ok(checkTerms(t).includes('Add the price of a session.'), 'Sign and send is refused until it has one');
  assert.match(feeLine({ ...t, retainer: { ...t.retainer, feeMinor: 78000 } }, 'Hannah'), /^C\$780\/session, invoiced after each session/);
});

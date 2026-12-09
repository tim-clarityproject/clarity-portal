// B224 (cycle 25; NEXT.md 9 Dec 09:22 item 2): a coach's invite link is checked only at Set my password, so a mail
// scanner or a reload can't use it up, and Send the invite again works until a password is set (Google Workspace's and
// Slack's invites). The browser check is tests/agree/c25-invite-link.mjs (run-suites c25-invite-link); 162's own SQL
// test is supabase/162_invite_preview_test.sql. These hold the shape in the source so it can't quietly go back.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');

test('an invite link waits for the person to act: never handed in as the page opens', () => {
  const s = read('src/lib/signIn/linkSession.js');
  assert.match(s, /HANDED_IN_ON_ACTION = Object\.freeze\(\['invite'\]\)/);
  // The 'waiting' state comes before any hand-in in useLinkSession.
  const run = s.slice(s.indexOf('export function useLinkSession'));
  assert.ok(run.indexOf("if (inviteTokenOf(landing)) return stop('waiting');") > 0);
  assert.ok(run.indexOf("if (inviteTokenOf(landing)) return stop('waiting');") < run.indexOf('await verifyLanding()'), 'waiting is decided before any hand-in');
  // A failed hand-in of an invite may be tried again (no answer this time); other links stay spent.
  assert.match(s, /if \(HANDED_IN_ON_ACTION\.includes\(LANDING\.type\)\) verifying = null;/);
});

test('the invite page hands the link in only from Set my password and Continue with Google', () => {
  const s = read('src/pages/signin/Invite.jsx');
  const calls = s.split('handInInvite()').length - 1;
  assert.equal(calls, 2, 'once in submit, once in google');
  const submit = s.slice(s.indexOf('const submit = async'), s.indexOf('const google = async'));
  const google = s.slice(s.indexOf('const google = async'), s.indexOf('const at = (place)'));
  assert.ok(submit.includes('handInInvite()') && google.includes('handInInvite()'));
  // Checks that need no link come first: a short password or no tick never spends it.
  assert.ok(submit.indexOf('tooShort(password)') < submit.indexOf('handInInvite()'));
  assert.ok(submit.indexOf('if (!ticked)') < submit.indexOf('handInInvite()'));
  // It greets them from the token without spending it (162).
  assert.match(s, /supabase\.rpc\('invite_preview', \{ p_token_hash: token \}\)/);
});

test('Send the invite again works until a password is set', () => {
  const s = read('api/_routes/coach-invite.js');
  const resend = s.slice(s.indexOf('async function resendInvite'));
  // An invite whose link was used but who never finished gets Supabase's set-a-password email instead of a refusal.
  assert.match(resend, /!hasAgreed\(got\.user\)/);
  assert.match(resend, /resetPasswordForEmail\(row\.email, \{ redirectTo: `\$\{portalOrigin\(req\.headers, env\)\}\/auth\/reset-password` \}\)/);
  assert.doesNotMatch(resend, /opened the invite already/);
  assert.match(resend, /set up their account already\. Ask them to sign in at the coaches’ page\./);
});

test('162: the preview is safe to run twice, asks nothing but the token and records itself', () => {
  const m = read('supabase/migrations/162_invite_preview.sql');
  assert.match(m, /create or replace function public\.invite_preview\(p_token_hash text\)/);
  assert.match(m, /u\.invited_at is not null and u\.email_confirmed_at is null/);
  assert.match(m, /grant execute on function public\.invite_preview\(text\) to anon, authenticated;/);
  assert.match(m, /select public\.record_migration\(162, '162_invite_preview'\);\s*$/);
});

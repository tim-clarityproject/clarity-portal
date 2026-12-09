// C54's bugs (cycle 8; sweep slice 2): the invite page speaks to an invited coach as a coach (B138), the invite goes
// straight on to the coach portal's stops (B139), Settings, Coaches says invited or set up with Send the invite again
// (B140), one Full name box with the first name from its first word (FC14), and on a phone "Open in my authenticator"
// above the QR code (FC20). Walked in a browser by tests/coach/c54-invite-coach.mjs on the stand-in.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { inviteLine } from '../../src/lib/signIn/words.js';
import { firstName, invitePending, inviteStateWords } from '../../src/lib/coach/model.js';
import { COACH_AUTH_WORDS } from '../../src/lib/signIn/coachAuth.js';

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');

test('B138: the invite page’s line names the owner and the role, and a client keeps theirs', () => {
  assert.equal(inviteLine({ role: 'coach', ownerFirst: 'Tim' }), 'Tim has added you as a coach.');
  assert.equal(inviteLine({ role: 'partner', ownerFirst: 'Tim' }), 'Tim has added you as a Health Check partner.');
  assert.equal(inviteLine({ role: 'coach' }), 'You’ve been added as a coach.');
  assert.equal(inviteLine({ role: null, coachFirst: 'Tim' }), 'Tim has set up your account.');
  assert.equal(inviteLine({}), 'Your coach has set up your account.');
  assert.doesNotMatch(inviteLine({ role: 'coach', ownerFirst: 'Tim' }), /your coach/i);
});

test('B139: Set my password (and Google) send an invited coach on to the coach portal', () => {
  const page = read('src/pages/signin/Invite.jsx');
  // B224 (cycle 25): the role is the one read after the link is handed in (or before, once signed in), so `role`.
  assert.equal((page.match(/if \(role\) rememberNext\('\/coach'\);/g) || []).length, 2, 'both ways in');
  assert.ok(page.indexOf("rememberNext('/coach');\n      return enter(") > 0, 'before entering, so the stops lead there');
});

test('B140: invited, then set up, in the coach’s own day words; Send the invite again only while pending', () => {
  const dayOf = (at) => String(at).slice(0, 10);
  assert.equal(inviteStateWords({ invited_at: '2026-12-08T10:00:00Z', set_up_at: null }, dayOf, '2026-12-09'), 'Invited Tue 8 Dec, not set up yet');
  assert.equal(inviteStateWords({ invited_at: '2026-12-08T10:00:00Z', set_up_at: '2026-12-09T08:00:00Z' }, dayOf, '2026-12-09'), 'Set up Wed 9 Dec');
  assert.equal(inviteStateWords({ invited_at: null, set_up_at: null }, dayOf, '2026-12-09'), null);
  assert.equal(inviteStateWords(undefined, dayOf, '2026-12-09'), null);
  assert.equal(invitePending({ invited_at: '2026-12-08T10:00:00Z', set_up_at: null }), true);
  assert.equal(invitePending({ invited_at: '2026-12-08T10:00:00Z', set_up_at: '2026-12-09T08:00:00Z' }), false);
  const route = read('api/_routes/coach-invite.js');
  assert.match(route, /req\.body\?\.kind === 'resend'/);
  assert.match(route, /Only the owner can send an invite\./);
  assert.ok(route.indexOf('if (!maySend(env)) return reply(res, 200, { ok: true, sent: false });', route.indexOf('async function resendInvite')) > 0, 'never sent from a preview');
  assert.match(read('src/pages/coach/Settings.jsx'), /invitePending\(inviteStates\[c\.coach_id\]\)/);
});

test('FC14: one Full name box; the first name is its first word until edited', () => {
  assert.equal(firstName('Inès Okafor-Lindqvist'), 'Inès');
  const page = read('src/pages/coach/Settings.jsx');
  const panel = page.slice(page.indexOf('<SlidePanel draftKey="coach:new"'));
  assert.equal((panel.slice(0, panel.indexOf('</SlidePanel>')).match(/label="First name"/g) || []).length, 1, 'shown only once Edit is pressed');
  assert.ok(panel.indexOf('label="Full name"') < panel.indexOf('label="First name"'));
  assert.match(panel, /form\.firstEdited \? \{\} : \{ firstName: firstName\(fullName\) \}/);
});

test('FC20: on a phone, the authenticator’s own address above the QR code', () => {
  assert.equal(COACH_AUTH_WORDS.setUp.openInApp, 'Open in my authenticator');
  const page = read('src/pages/signin/CoachAuth.jsx');
  assert.ok(page.indexOf('si-otp-open') < page.indexOf('<QrCode value='), 'above the QR');
  assert.match(read('src/components/signin/signin.css'), /@media \(max-width: 600px\) \{\s*\.ui-root \.si-alt:has\(> \.si-otp-open\) \{ display: flex; \}/);
});

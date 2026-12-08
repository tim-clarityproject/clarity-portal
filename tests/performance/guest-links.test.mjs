// Guest links for any tool, from the coach portal (the Friday pack, part 3; migration 078): the words the coach's
// screens give, kept apart from the database's asks. Days are on the coach's own clock (time-zones.md rule 12).
process.env.TZ = 'Asia/Tokyo'; // the device, somewhere else

import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { setShownZone } from '../../src/lib/time/index.js';
import { GUEST_WORDS, SENDABLE_TOOLS, emailItHref, emailLooksRight, linkAndCodeText, guestLinkState, guestLinkUrl, guestPerson, guestShareText, toolOf } from '../../src/lib/coach/guestLinkWords.js';
import { coachFrameMenu, coachTitle } from '../../src/lib/coach/navigation.js';

afterEach(() => setShownZone(null));

const NOW = new Date('2026-12-02T12:00:00Z');
const base = { link_id: 'l1', tool: 'give-feedback', tool_label: 'Give difficult feedback', created_at: '2026-12-01 09:00:00', expires_at: '2027-03-01 09:00:00', ended_at: null, first_used_at: null, finished_at: null, shared: true };

test('only tools with a guest page can be sent, each with its time', () => {
  assert.deepEqual(SENDABLE_TOOLS.map((t) => t.tool), ['grow', 'give-feedback', 'prepare-conversation', 'performance-plan']);
  assert.deepEqual(SENDABLE_TOOLS.map((t) => t.label), ['Get unstuck', 'Give difficult feedback', 'Prepare for a difficult conversation', 'Individual Performance Plan']);
  for (const t of SENDABLE_TOOLS) assert.match(t.time, /~\d+ minutes/);
  assert.equal(toolOf('prepare-conversation')?.label, 'Prepare for a difficult conversation', 'sendable since 079 (the Friday pack, part 4)');
});

test('a link’s state line, one sentence for each stage', () => {
  setShownZone('Europe/London');
  assert.equal(guestLinkState(base, { now: NOW }), 'Link made Tue 1 Dec. Not opened yet.');
  assert.equal(guestLinkState({ ...base, first_used_at: '2026-12-01 10:00:00' }, { now: NOW }), 'Started, not finished yet.');
  assert.equal(guestLinkState({ ...base, first_used_at: '2026-12-01 10:00:00', finished_at: '2026-12-02 10:00:00' }, { now: NOW }), 'Finished Wed 2 Dec.');
  assert.equal(guestLinkState({ ...base, finished_at: '2026-12-02 10:00:00', shared: false }, { now: NOW }), 'Finished, kept to themselves.');
  assert.equal(guestLinkState({ ...base, ended_at: '2026-12-02 10:00:00' }, { now: NOW }), 'Ended.');
  assert.equal(guestLinkState({ ...base, expires_at: '2026-12-02 11:00:00' }, { now: NOW }), 'The link has run out.');
});

test('days are on the coach’s own clock, never the device’s or UTC’s', () => {
  const late = { ...base, created_at: '2026-12-01 23:30:00' }; // 23:30 UTC on Tue 1 Dec
  setShownZone('Europe/London');
  assert.equal(guestLinkState(late, { now: NOW }), 'Link made Tue 1 Dec. Not opened yet.');
  setShownZone('America/New_York');
  assert.equal(guestLinkState(late, { now: NOW }), 'Link made Tue 1 Dec. Not opened yet.');
  assert.equal(guestLinkState(late, { now: NOW, zone: 'Asia/Tokyo' }), 'Link made Wed 2 Dec. Not opened yet.');
  // Another year shows its year.
  setShownZone('Europe/London');
  assert.equal(guestLinkState({ ...base, created_at: '2025-12-01 09:00:00', expires_at: '2027-12-01 09:00:00' }, { now: NOW }), 'Link made Mon 1 Dec 2025. Not opened yet.');
});

test('the link’s address never carries their email (fix list 4, w)', () => {
  assert.equal(guestLinkUrl('/guest/abc', 'https://portal.test/'), 'https://portal.test/guest/abc');
  assert.equal(guestLinkUrl('/guest/abc', 'https://portal.test'), 'https://portal.test/guest/abc');
});

test('one Copy copies everything: the tool, who it is from, the link and the code (Tim, 7 Dec, 20:18)', () => {
  const words = guestShareText({ tool: 'grow', url: 'https://portal.test/guest/abc', code: 'TGW7W4', coachName: 'Dr Tim Dutton', coachFirst: 'Tim' });
  assert.equal(words, 'Get unstuck, from Dr Tim Dutton: https://portal.test/guest/abc Your access code: TGW7W4');
  assert.equal(guestShareText({ tool: 'give-feedback', url: 'u', code: 'C', coachFirst: 'Tim' }), 'Give difficult feedback, from Tim: u Your access code: C');
  assert.equal(guestShareText({ tool: 'grow', url: 'u', code: 'C' }), 'Get unstuck: u Your access code: C');
  assert.equal(linkAndCodeText({ toolLabel: 'Strategic Alignment Health Check', url: 'u', code: 'C' }), 'Strategic Alignment Health Check: u Your access code: C');
  // A line break in a name never breaks the message.
  assert.ok(!/\n/.test(guestShareText({ tool: 'grow', url: 'u', code: 'C', coachName: 'Tim\nDutton' })));
  assert.equal(GUEST_WORDS.copyBoth, 'Copy link and code');
  assert.equal(GUEST_WORDS.copiedBoth, 'Copied the link and access code.');
  assert.equal(GUEST_WORDS.emailIt('Sam'), 'Email it to Sam');
  assert.equal(GUEST_WORDS.codeOnce, undefined, 'no explaining line beside the one Copy');
  const href = emailItHref({ email: 'sam@example.com', subject: 'Get unstuck', body: words });
  assert.ok(href.startsWith('mailto:sam%40example.com?subject=Get%20unstuck&body=') && decodeURIComponent(href.split('body=')[1]) === words);
});

test('the person a link is for, and emails that can be one', () => {
  assert.equal(guestPerson({ for_name: 'Sam', for_email: 'x@y.z' }), 'Sam');
  assert.equal(guestPerson({ for_name: null, for_email: 'x@y.z' }), 'x@y.z');
  assert.equal(guestPerson({ for_name: '  ', for_email: 'x@y.z' }), 'x@y.z');
  // A link made before 078 with no email opens for anyone with it and its code: never "Someone".
  assert.equal(guestPerson({}), 'Anyone with the link');
  assert.ok(emailLooksRight('sam@example.invalid'));
  assert.ok(!emailLooksRight('sam@'));
  assert.ok(!emailLooksRight(' '));
});

test('the words: page line one sentence, no who-sees words, sentence case', () => {
  assert.match(GUEST_WORDS.line, /^[^.]+\.$/);
  assert.ok(!/\b(who can (see|read)|shared with|only you can)\b/i.test(GUEST_WORDS.line));
  assert.equal(GUEST_WORDS.endLine('Sam'), 'Sam will need a new one to open it.');
  assert.equal(GUEST_WORDS.noneFor('Sam'), 'No tool has been sent to Sam yet.');
});

test('Guests sits in the menu after the people, for the owner and an associate, with its own title', () => {
  const owner = coachFrameMenu({ isOwner: true, pathname: '/coach/guests' });
  assert.deepEqual(owner.groups[1].map((r) => r.name), ['Clients', 'Leads', 'Network', 'Guests']);
  assert.equal(owner.groups[1].find((r) => r.key === 'guests').current, true);
  const associate = coachFrameMenu({ isOwner: false, pathname: '/coach' });
  assert.deepEqual(associate.groups[1].map((r) => r.name), ['Clients', 'Guests']);
  assert.equal(coachTitle('/coach/guests'), 'Guests, Clarity Coach');
});

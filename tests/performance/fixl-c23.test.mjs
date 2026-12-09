// Cycle 23 (fixl): C22-FG1 the guest's first name into Create my free account, C22-HC-EMAIL Email my link on a preview,
// B188 a poll's page in the visitor's own zone, and the runner's two new suites.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { signUpState, visitFrom } from '../../src/lib/guest/rules.js';
import { pollStartZone } from '../../src/lib/coach/pollZone.js';
import { HC_PREVIEW_LINE } from '../../src/health-check/words.js';

const read = (f) => readFileSync(new URL(`../../${f}`, import.meta.url), 'utf8');

test('C22-FG1: guest_open’s first_name rides into Create my free account with the email', () => {
  const v = visitFrom({ visit: 'k', tool: 'grow', coach_name: 'Alex', first_name: ' Wren ' }, 'wren@example.com');
  assert.equal(v.firstName, 'Wren');
  assert.deepEqual(signUpState(v), { email: 'wren@example.com', firstName: 'Wren' });
  const none = visitFrom({ visit: 'k', tool: 'grow' }, 'tamsin@example.com');
  assert.equal(none.firstName, '');
  assert.deepEqual(signUpState(none), { email: 'tamsin@example.com' });
  assert.equal(visitFrom({ visit: 'k', first_name: 42 }, 'x@example.com').firstName, '');
});

test('C22-FG1: the guest page sends signUpState and Create my account reads the first name from the router’s state', () => {
  const guest = read('src/pages/guest/GuestLink.jsx');
  assert.doesNotMatch(guest, /state: \{ email: visit\.email \}/);
  assert.match(guest, /navigate\('\/auth\/sign-up', \{ state: signUpState\(visit\) \}\)/);
  assert.match(read('src/pages/signin/CreateAccount.jsx'), /location\.state\?\.firstName/);
});

test('C22-HC-EMAIL: Email my link on a preview says nothing is sent, never silence', () => {
  assert.equal(HC_PREVIEW_LINE, 'Nothing is sent from a preview.');
  const page = read('src/health-check/HealthCheckPage.jsx');
  assert.match(page, /r\.sent === false\) \{ setLinkMail\(\{ status: 'preview' \}\)/);
  assert.match(page, /linkMail\.status === 'preview' && <p className="hc-keep-note" role="status">\{HC_PREVIEW_LINE\}/);
});

test('B188: a poll opens in the person’s own zone, else the device’s, never the coach’s', () => {
  // 154: person_zone says whether the person has a zone of their own.
  assert.equal(pollStartZone({ person_zone: 'America/Chicago', time_zone: 'America/Chicago' }, 'Asia/Tokyo'), 'America/Chicago');
  assert.equal(pollStartZone({ person_zone: null, time_zone: 'Europe/London' }, 'America/Chicago'), 'America/Chicago');
  assert.equal(pollStartZone({ person_zone: null, time_zone: 'Europe/London' }, null), 'Europe/London');
  // Before 154: time_zone, as before.
  assert.equal(pollStartZone({ time_zone: 'Europe/London' }, 'America/Chicago'), 'Europe/London');
  assert.equal(pollStartZone(null, 'America/Chicago'), 'America/Chicago');
});

test('B188: the confirmed poll page offers the zone choice, on the column’s left edge', () => {
  const page = read('src/pages/coach/BookingPublic.jsx');
  const confirmed = page.slice(page.indexOf("p.status === 'confirmed' && p.confirmed"), page.indexOf("if (p.status !== 'open')"));
  assert.match(confirmed, /<ZoneSearch label="Your time zone"/);
  assert.doesNotMatch(confirmed, /<Frame message>/);
  assert.match(page, /setZone\(pollStartZone\(p\.data, deviceZone\(\)(, rememberedPollZone\(\))?\)\)/);
  assert.match(read('supabase/migrations/154_guest_first_name_poll_zone.sql'), /'person_zone', pp\.time_zone/);
});

test('B187: journal-two-tabs reads the app’s day, never the calendar date', () => {
  const t = read('tests/polish/journal-two-tabs.mjs');
  assert.match(t, /const today = getAppDay\(\);/);
  assert.doesNotMatch(t, /getDate\(\)/);
});

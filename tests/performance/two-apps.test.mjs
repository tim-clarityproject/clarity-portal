// Two Home Screen apps, one sign-in (APP2; Tim, 7 Dec 17:46, NEXT.md 17:50).
//
// The manifests: The Clarity Portal starts at /welcome, Clarity Coach at /coach, each with its own id, name, icons and
// scope; index.html swaps in the coach's manifest, icon and Apple title on every /coach address. Where a sign-in lands
// is decided by the app it started in (src/lib/signIn/startedIn.js), and the client side never asks the authenticator
// code (signInStop in src/lib/signIn/flow.js). The browser half is tests/signin/two-apps.mjs.
//
//   node --import ./tests/scores/register.mjs --test tests/performance/two-apps.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { appOfSignInPage, landingForApp, readStartedIn, STARTED_IN_MS } from '../../src/lib/signIn/startedIn.js';
import { signInStop } from '../../src/lib/signIn/flow.js';
import { safeNext } from '../../src/lib/signIn/addresses.js';

const client = JSON.parse(readFileSync('public/manifest.webmanifest', 'utf8'));
const coach = JSON.parse(readFileSync('public/coach-app/manifest.webmanifest', 'utf8'));

test('The Clarity Portal opens at /welcome; Clarity Coach at /coach', () => {
  assert.equal(client.name, 'The Clarity Portal');
  assert.equal(client.start_url, '/welcome');
  assert.equal(coach.name, 'Clarity Coach');
  assert.equal(coach.start_url, '/coach');
  assert.equal(coach.scope, '/coach');
  assert.notEqual(client.id, coach.id, 'two apps, two ids');
  // The client's pages live at many top-level addresses (/daily-plan, /my-account, ...): a /welcome scope would push
  // every one of them out of the app into Safari's sheet, so the scope stays "/" (CLAUDE.md, Works on a flight).
  assert.equal(client.scope, '/');
  assert.ok(client.start_url.startsWith(client.scope) && coach.start_url.startsWith(coach.scope));
});

test('each app has its own icons, and they exist', () => {
  const a = client.icons.map((i) => i.src);
  const b = coach.icons.map((i) => i.src);
  assert.equal(a.filter((s) => b.includes(s)).length, 0, 'no icon shared');
  for (const src of [...a, ...b]) assert.ok(existsSync(`public${src}`), src);
  assert.notDeepEqual(readFileSync('public/coach-app/icon-512.png'), readFileSync('public/icons/icon-512.png'));
});

test('index.html gives /coach addresses the coach app\'s manifest, icon and Apple title', () => {
  const html = readFileSync('index.html', 'utf8');
  assert.match(html, /<link rel="manifest" href="\/manifest\.webmanifest"/);
  assert.match(html, /'\/coach-app\/manifest\.webmanifest'/);
  assert.match(html, /'\/coach-app\/apple-touch-icon\.png'/);
  assert.match(html, /'Clarity Coach'/);
});

test('a sign-in lands by the app it started in, never by role', () => {
  assert.equal(appOfSignInPage(false), 'client');
  assert.equal(appOfSignInPage(true), 'coach');
  assert.equal(landingForApp('client'), '/welcome');
  assert.equal(landingForApp('coach'), '/coach');
  assert.equal(landingForApp(null), '/welcome', 'nothing known: Home');
  assert.ok(safeNext(landingForApp('coach')), 'the coach landing is a place to land');
});

test('the device copy carries Google\'s round trip for 20 minutes, then counts no more', () => {
  const now = Date.parse('2026-12-07T20:00:00Z');
  assert.equal(readStartedIn(JSON.stringify({ app: 'coach', at: now - 60_000 }), now), 'coach');
  assert.equal(readStartedIn(JSON.stringify({ app: 'client', at: now - STARTED_IN_MS + 1 }), now), 'client');
  assert.equal(readStartedIn(JSON.stringify({ app: 'coach', at: now - STARTED_IN_MS - 1 }), now), null);
  assert.equal(readStartedIn(JSON.stringify({ app: 'coach', at: now + 60_000 }), now), null, 'a time ahead never counts');
  assert.equal(readStartedIn(JSON.stringify({ app: 'owner', at: now }), now), null);
  assert.equal(readStartedIn('not json', now), null);
  assert.equal(readStartedIn(null, now), null);
});

const coachUser = { id: 'u1', factors: [{ factor_type: 'totp', status: 'verified' }], app_metadata: { provider: 'email' }, user_metadata: {} };
const askedAal = { auth: { mfa: { getAuthenticatorAssuranceLevel: async () => ({ data: { currentLevel: 'aal1', nextLevel: 'aal2' } }) } } };

test('the client side never asks the authenticator code, even for a coach at aal1', async () => {
  assert.equal(await signInStop(askedAal, coachUser, { coach: false }), null);
});

test('moving between the sides inside the app keeps each side\'s own manifest (appHead.js)', async () => {
  const { appHeadFor, setAppHead } = await import('../../src/lib/appHead.js');
  assert.equal(appHeadFor('/coach').manifest, coachManifestHref);
  assert.equal(appHeadFor('/coach/clients/1').title, 'Clarity Coach');
  assert.equal(appHeadFor('/coach/sign-in').title, 'Clarity Coach');
  assert.equal(appHeadFor('/coaching').manifest, '/manifest.webmanifest', 'a client page that starts with "coach" is the client\'s');
  assert.equal(appHeadFor('/welcome').title, 'Clarity');
  const attrs = { manifest: '/manifest.webmanifest', touch: '/apple-touch-icon.png?v=3', title: 'Clarity' };
  const el = (key, attr) => ({ getAttribute: (a) => (a === attr ? attrs[key] : null), setAttribute: (a, v) => { if (a === attr) attrs[key] = v; } });
  const doc = { head: { querySelector: (sel) => (/manifest/.test(sel) ? el('manifest', 'href') : /touch/.test(sel) ? el('touch', 'href') : el('title', 'content')) } };
  setAppHead('/coach', doc);
  assert.deepEqual(attrs, { manifest: '/coach-app/manifest.webmanifest', touch: '/coach-app/apple-touch-icon.png', title: 'Clarity Coach' });
  setAppHead('/welcome', doc);
  assert.deepEqual(attrs, { manifest: '/manifest.webmanifest', touch: '/apple-touch-icon.png?v=3', title: 'Clarity' });
});
const coachManifestHref = '/coach-app/manifest.webmanifest';

// NEXT.md 7 Dec, 20:35, items 1 and 2: the client app's scope stays "/" (a /welcome scope would push its other pages
// into Safari's sheet), so it must never open on a /coach page: not from its start, and not from a sign-in that began
// there, whatever the person's role. The browser half is coach-auth-flows' `apps` part.
test('the client app never opens on a /coach page from its start or from sign-in', async () => {
  assert.ok(!client.start_url.startsWith('/coach'), client.start_url);
  assert.ok(!landingForApp('client').startsWith('/coach'));
  assert.ok(!landingForApp(appOfSignInPage(false)).startsWith('/coach'), 'a sign-in from the client side lands on the client side');
  // A coach at aal1 is never sent anywhere by the client side's stop, let alone the coach portal.
  assert.equal(await signInStop(askedAal, coachUser, { coach: false }), null);
  // The coach app keeps its own start and scope.
  assert.ok(coach.start_url.startsWith('/coach') && coach.scope === '/coach');
});

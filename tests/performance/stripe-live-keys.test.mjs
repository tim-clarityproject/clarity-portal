// Stripe's live keys on the live site only (the Friday pack, part 2; Tim, 1 Dec 2026). A live secret key (sk_live_…)
// and a live publishable key (pk_live_…) are used only by a Vercel production deployment of the project whose
// production address is the portal's own; previews and a developer's machine take test keys only, and a live key there
// is refused with a plain reason and never used, never even sent to Stripe. Every key here is an invented string that
// only looks like one.
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { isLiveSite, keyAllowed, keyMode, LIVE_HOST, publishableKeyFor, stripeApi, stripeKeyCheck } from '../../src/lib/billing/stripe.js';
import { interpret } from '../../src/lib/agreements/asks.js';
import billingHandler from '../../api/_routes/coach-billing.js';
import settleHandler from '../../api/_routes/agreement-settle.js';

const SK_TEST = 'sk_test_inventedNOTREAL0001';
const SK_LIVE = 'sk_live_inventedNOTREAL0001';
const PK_TEST = 'pk_test_inventedNOTREAL0001';
const PK_LIVE = 'pk_live_inventedNOTREAL0001';
const LIVE = { VERCEL_ENV: 'production', VERCEL_PROJECT_PRODUCTION_URL: LIVE_HOST };
const PREVIEW = { VERCEL_ENV: 'preview', VERCEL_PROJECT_PRODUCTION_URL: LIVE_HOST, VERCEL_URL: 'clarity-portal-abc123-theclarityproject.vercel.app' };
const LOCAL = {};

test('the live site is Vercel\'s production deployment of the portal\'s own address, and nothing else', () => {
  assert.equal(isLiveSite(LIVE), true);
  assert.equal(isLiveSite({ ...LIVE, VERCEL_PROJECT_PRODUCTION_URL: `https://${LIVE_HOST}/` }), true, 'written with its scheme');
  assert.equal(isLiveSite(PREVIEW), false, 'a preview');
  assert.equal(isLiveSite(LOCAL), false, 'a developer\'s machine');
  assert.equal(isLiveSite({ VERCEL_ENV: 'production' }), false, 'production with no address');
  assert.equal(isLiveSite({ VERCEL_ENV: 'production', VERCEL_PROJECT_PRODUCTION_URL: 'clarity-portal.vercel.app' }), false, 'another project\'s production');
  assert.equal(isLiveSite({ VERCEL_ENV: 'production', VERCEL_PROJECT_PRODUCTION_URL: `${LIVE_HOST}.evil.example` }), false);
  assert.equal(isLiveSite({ VERCEL_ENV: 'development', VERCEL_PROJECT_PRODUCTION_URL: LIVE_HOST }), false, 'vercel dev');
  assert.equal(isLiveSite(null), false);
});

test('a key\'s mode is read from its shape alone', () => {
  assert.equal(keyMode(SK_TEST), 'test');
  assert.equal(keyMode(SK_LIVE), 'live');
  for (const k of ['', 'sk_live_', 'sk_live_short', 'rk_live_inventedNOTREAL0001', PK_LIVE, 'sk_live_invented NOTREAL0001', 'sk_test_live_', null, undefined, 42]) assert.equal(keyMode(k), null, String(k));
  // Pasted with a space or a line break round it: the same key (the break-it tester).
  assert.equal(keyMode(` ${SK_LIVE}`), 'live');
  assert.equal(keyMode(`${SK_LIVE}\n`), 'live');
  assert.equal(publishableKeyFor({ ...LIVE, STRIPE_SECRET_KEY: `${SK_LIVE}\n`, STRIPE_PUBLISHABLE_KEY: `${PK_LIVE}\n` }), PK_LIVE, 'handed out trimmed');
});

test('a test key works everywhere; a live key only on the live site, refused elsewhere with its own reason', () => {
  for (const env of [LIVE, PREVIEW, LOCAL]) assert.deepEqual(stripeKeyCheck({ ...env, STRIPE_SECRET_KEY: SK_TEST }), { ok: true, mode: 'test' });
  assert.deepEqual(stripeKeyCheck({ ...LIVE, STRIPE_SECRET_KEY: SK_LIVE }), { ok: true, mode: 'live' });
  assert.deepEqual(stripeKeyCheck({ ...PREVIEW, STRIPE_SECRET_KEY: SK_LIVE }), { ok: false, reason: 'live_key_here' });
  assert.deepEqual(stripeKeyCheck({ ...LOCAL, STRIPE_SECRET_KEY: SK_LIVE }), { ok: false, reason: 'live_key_here' });
  assert.deepEqual(stripeKeyCheck({ ...LIVE }), { ok: false, reason: 'not_connected' });
  assert.deepEqual(stripeKeyCheck({ ...LIVE, STRIPE_SECRET_KEY: 'not a key' }), { ok: false, reason: 'not_connected' });
  assert.equal(keyAllowed(SK_LIVE), false, 'no environment given: never live');
  assert.equal(keyAllowed(SK_LIVE, LIVE), true);
  assert.equal(keyAllowed(SK_TEST), true);
});

test('the page\'s publishable key is in the secret key\'s mode: a live one only on the live site', () => {
  assert.equal(publishableKeyFor({ ...LIVE, STRIPE_SECRET_KEY: SK_LIVE, STRIPE_PUBLISHABLE_KEY: PK_LIVE }), PK_LIVE);
  assert.equal(publishableKeyFor({ ...PREVIEW, STRIPE_SECRET_KEY: SK_LIVE, STRIPE_PUBLISHABLE_KEY: PK_LIVE }), null, 'never handed to a preview');
  assert.equal(publishableKeyFor({ ...PREVIEW, STRIPE_SECRET_KEY: SK_TEST, STRIPE_PUBLISHABLE_KEY: PK_LIVE }), null, 'a live page key beside a test secret');
  assert.equal(publishableKeyFor({ ...LIVE, STRIPE_SECRET_KEY: SK_TEST, STRIPE_PUBLISHABLE_KEY: PK_LIVE }), null, 'the two never mix, on the live site either');
  assert.equal(publishableKeyFor({ ...LIVE, STRIPE_SECRET_KEY: SK_LIVE, STRIPE_PUBLISHABLE_KEY: PK_TEST }), null);
  assert.equal(publishableKeyFor({ ...PREVIEW, STRIPE_SECRET_KEY: SK_TEST, STRIPE_PUBLISHABLE_KEY: PK_TEST }), PK_TEST);
  assert.equal(publishableKeyFor({ ...LOCAL, STRIPE_PUBLISHABLE_KEY: PK_TEST }), null, 'no secret key');
});

test('the Stripe adapter itself never sends a live key off the live site', async () => {
  const seen = [];
  const fetcher = async (url, init) => { seen.push([url, init.headers.Authorization]); return { ok: true, json: async () => ({ id: 'cus_invented' }) }; };
  assert.throws(() => stripeApi(SK_LIVE, fetcher, PREVIEW), /isn’t the live site/);
  assert.throws(() => stripeApi(SK_LIVE, fetcher), /isn’t the live site/, 'no environment: refused');
  assert.equal(seen.length, 0, 'nothing asked of Stripe');
  const live = stripeApi(SK_LIVE, fetcher, LIVE);
  await live.customer({ name: 'Invented' });
  assert.equal(seen.length, 1);
  assert.equal(seen[0][1], `Bearer ${SK_LIVE}`, 'on the live site the live key is used');
  await stripeApi(`${SK_LIVE}\n`, fetcher, LIVE).customer({ name: 'Invented' });
  assert.equal(seen.at(-1)[1], `Bearer ${SK_LIVE}`, 'used trimmed');
  const testApi = stripeApi(SK_TEST, fetcher, PREVIEW);
  await testApi.customer({ name: 'Invented' });
  assert.equal(seen.at(-1)[1], `Bearer ${SK_TEST}`);
});

test('the page says it plainly, without the key', () => {
  const said = interpret(200, { ok: false, reason: 'live_key_here' });
  assert.equal(said.ok, false);
  assert.match(said.message, /can’t use a live Stripe key/);
  assert.match(said.message, /Do this on the live site\.$/, 'and what to do');
  const client = interpret(200, { ok: false, reason: 'live_key_here' }, 'client');
  assert.equal(client.message, 'Settling isn’t ready here yet, so nothing was taken. Try again later, or ask your coach.');
  assert.ok(!/key|Stripe/.test(client.message), 'a client is never told about keys');
  assert.ok(!/sk_|pk_/.test(said.message));
});

// ---------------------------------------------------------------- the handlers, with nothing reachable
let realFetch;
let asked;
beforeEach(() => { realFetch = globalThis.fetch; asked = []; globalThis.fetch = async (url) => { asked.push(String(url)); throw new Error('nothing is reachable in this test'); }; });
afterEach(() => { globalThis.fetch = realFetch; });
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const TOKEN = `${b64({ alg: 'none' })}.${b64({ sub: '00000000-0000-4000-8000-000000000001', aal: 'aal2', role: 'authenticated' })}.invented`;
const BASE = { SUPABASE_URL: 'https://database.example.invalid', SUPABASE_ANON_KEY: 'anon-placeholder', SUPABASE_SERVICE_ROLE_KEY: 'service-placeholder' };
const run = async (handler, body, env) => {
  const res = { statusCode: 0, body: null, setHeader() {}, status(c) { this.statusCode = c; return this; }, json(b) { this.body = b; return this; } };
  await handler({ method: 'POST', headers: { authorization: `Bearer ${TOKEN}`, host: 'preview.example.invalid' }, body }, res, env);
  return res;
};

test('a coach\'s Send on a preview with a live key: refused, plainly, and nothing reaches Stripe or the database', async () => {
  const res = await run(billingHandler, { kind: 'send', invoiceId: '00000000-0000-4000-8000-0000000000aa' }, { ...BASE, ...PREVIEW, STRIPE_SECRET_KEY: SK_LIVE });
  assert.equal(res.statusCode, 200);
  assert.deepEqual(res.body, { ok: false, reason: 'live_key_here' });
  assert.equal(asked.length, 0, 'not even the database was asked');
});

test('a client\'s Settle on a developer\'s machine with a live key: refused before anything is asked', async () => {
  const res = await run(settleHandler, { kind: 'start', versionId: '00000000-0000-4000-8000-0000000000bb' }, { ...BASE, ...LOCAL, STRIPE_SECRET_KEY: SK_LIVE, STRIPE_PUBLISHABLE_KEY: PK_LIVE });
  assert.deepEqual(res.body, { ok: false, reason: 'live_key_here' });
  assert.equal(asked.length, 0);
});

test('on the live site the same live key is let through to the next step (it then asks who is signed in)', async () => {
  const res = await run(billingHandler, { kind: 'send', invoiceId: '00000000-0000-4000-8000-0000000000aa' }, { ...BASE, ...LIVE, STRIPE_SECRET_KEY: SK_LIVE });
  assert.notEqual(res.body?.reason, 'live_key_here');
  assert.ok(asked.some((u) => u.startsWith(BASE.SUPABASE_URL)), 'it went on to ask the database');
  assert.ok(!asked.some((u) => u.includes('stripe.com')), 'and never Stripe before it knows who asked');
});

test('Settle with a secret key but no page key in its mode: nothing is made in Stripe (the functionality tester)', async () => {
  for (const env of [{ ...LIVE, STRIPE_SECRET_KEY: SK_LIVE, STRIPE_PUBLISHABLE_KEY: PK_TEST }, { ...PREVIEW, STRIPE_SECRET_KEY: SK_TEST, STRIPE_PUBLISHABLE_KEY: PK_LIVE }, { ...PREVIEW, STRIPE_SECRET_KEY: SK_TEST }]) {
    asked = [];
    const res = await run(settleHandler, { kind: 'start', versionId: '00000000-0000-4000-8000-0000000000bb' }, { ...BASE, ...env });
    assert.deepEqual(res.body, { ok: false, reason: 'not_connected' });
    assert.equal(asked.length, 0, 'neither the database nor Stripe was asked');
  }
});

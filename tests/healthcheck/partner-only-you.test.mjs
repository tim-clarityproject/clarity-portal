// Partners and "Only you" (Thursday 3 Dec, part 3; Tim's 2 Dec decision that a Health Check partner always sees their
// guests' answers): the choice logic, the eye's one sentence, and the server's 'who' answer (the real handler with the
// database stood in for, so nothing is sent and no address leaves it).
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { maySendChoice, offersOnlyYou, partnerLine } from '../../src/lib/guest/sharing.js';
import handler from '../../api/_routes/alignment-email.js';

test('a partner’s link offers no Only you; Tim’s link and an unknown one keep it', () => {
  assert.equal(offersOnlyYou(true), false);
  assert.equal(offersOnlyYou(false), true);
  assert.equal(offersOnlyYou(null), true);
  assert.equal(offersOnlyYou(undefined), true);
});

test('a partner’s link never sends Only you; everything else sends as before', () => {
  assert.equal(maySendChoice(true, false), false);
  assert.equal(maySendChoice(true, true), true);
  assert.equal(maySendChoice(false, false), true);
  assert.equal(maySendChoice(false, true), true);
  assert.equal(maySendChoice(null, false), true);
});

test('the eye’s one sentence names the partner, or says it without a name', () => {
  assert.equal(partnerLine('Adie'), 'Your answers go to Adie, who sent you this link.');
  assert.equal(partnerLine('  Adie  ', true), 'Your answers go to Adie, who sent you this link.');
  assert.equal(partnerLine(null), 'Your answers go to the person who sent you this link.');
  assert.equal(partnerLine(''), 'Your answers go to the person who sent you this link.');
  // An Only you saved before this is said as it stands, never as going to the partner.
  assert.equal(partnerLine('Adie', false), 'Only you can see your answers.');
  for (const line of [partnerLine('Adie'), partnerLine(null), partnerLine('Adie', false)]) {
    assert.match(line, /^[A-Z].*\.$/, 'one full sentence');
    assert.ok(line.length <= 60, 'a pop-up line is about 60 characters at most');
    assert.doesNotMatch(line, /Edit|Change/);
  }
});

// ---- the server's 'who' answer
const ENV = { SUPABASE_URL: 'https://database.example.invalid', SUPABASE_ANON_KEY: 'anon-placeholder', SUPABASE_SERVICE_ROLE_KEY: 'service-placeholder' };
let saved;
let realFetch;
let asked;
beforeEach(() => {
  saved = {};
  for (const k of [...Object.keys(ENV), 'VITE_SUPABASE_URL', 'VITE_SUPABASE_ANON_KEY', 'VERCEL_ENV']) saved[k] = process.env[k];
  Object.assign(process.env, ENV);
  delete process.env.VERCEL_ENV; // not the live site: 'who' answers anyway, as it sends nothing
  realFetch = globalThis.fetch;
  asked = [];
});
afterEach(() => {
  globalThis.fetch = realFetch;
  for (const [k, v] of Object.entries(saved)) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
});
function standIn(answer) {
  globalThis.fetch = async (url, init) => {
    asked.push({ url: String(url), key: init.headers.apikey });
    if (String(url).endsWith('/rest/v1/rpc/alignment_recipients')) {
      return { ok: true, json: async () => answer };
    }
    throw new Error(`unexpected ${url}`);
  };
}
async function ask(body) {
  let status = 0;
  let sent = null;
  const res = { setHeader() {}, status(s) { status = s; return this; }, json(b) { sent = b; } };
  await handler({ method: 'POST', body }, res);
  return { status, body: sent };
}

test('who: a partner’s link answers partner true, and nothing but that', async () => {
  standIn({ ok: true, coach_email: 'partner@example.invalid', partner_owned: true, partner_off: false, coach_zone: 'Europe/London' });
  const r = await ask({ token: 'a'.repeat(32), kind: 'who' });
  assert.equal(r.status, 200);
  assert.deepEqual(r.body, { ok: true, partner: true });
  assert.equal(asked.length, 1);
  assert.equal(asked[0].key, 'service-placeholder', 'read with the server’s key');
});

test('who: Tim’s link, and one whose guest chose Only you, answer partner false', async () => {
  standIn({ ok: true, coach_email: 'owner@example.invalid', partner_owned: false });
  assert.deepEqual((await ask({ token: 'b'.repeat(32), kind: 'who' })).body, { ok: true, partner: false });
  standIn({ ok: false, error: 'private', partner_owned: false, partner_off: false });
  assert.deepEqual((await ask({ token: 'b'.repeat(32), kind: 'who' })).body, { ok: true, partner: false });
});

test('who: a private partner link still says partner; an unknown link or a bad token says nothing', async () => {
  standIn({ ok: false, error: 'private', partner_owned: true, partner_off: false });
  assert.deepEqual((await ask({ token: 'c'.repeat(32), kind: 'who' })).body, { ok: true, partner: true });
  standIn({ ok: false, error: 'invalid' });
  assert.equal((await ask({ token: 'd'.repeat(32), kind: 'who' })).body.ok, false);
  standIn({ ok: true, partner_owned: true });
  asked = [];
  const bad = await ask({ token: 'short', kind: 'who' });
  assert.equal(bad.status, 400);
  assert.equal(asked.length, 0, 'a bad token asks the database nothing');
});

test('who: no answer from the database is a quiet failure', async () => {
  globalThis.fetch = async () => ({ ok: false, json: async () => ({}) });
  const r = await ask({ token: 'e'.repeat(32), kind: 'who' });
  assert.equal(r.status, 502);
  assert.equal(r.body.ok, false);
});
